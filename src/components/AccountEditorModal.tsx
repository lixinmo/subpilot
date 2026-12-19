import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ACCOUNT_CURRENCY_OPTIONS,
  CAR_SIZE_OPTIONS,
  CHANNEL_CATALOG,
  CURRENCY_CATALOG,
  FLOW_MODE_OPTIONS,
  getFloatingDefaultAccountPrice,
  getTierIconName,
  normalizeProductTier,
  normalizeSubscriptionChannel,
  PLATFORM_CATALOG,
  PRODUCT_CATALOG,
  THEME,
} from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountPresetDraft,
  AIAccount,
  AIProductId,
  CarSize,
  CurrencyCode,
  FlowAccessMode,
  PaymentPlatform,
  PlatformChannelBindingRecord,
  SubscriptionChannel,
} from '../types/models';
import {
  addMonthsToDateString,
  createDefaultServicesForProduct,
  formatMoney,
  getElapsedDaysSinceExit,
  inferInitialCycleStartDate,
  isValidDateString,
  resolveExitedBindingCycleInfo,
  toDateString,
} from '../utils/formatters';
import { triggerSelectionHaptic } from './AnimatedPrimitives';
import { DatePickerField } from './DatePickerField';
import { DropdownOption, DropdownSelect } from './DropdownSelect';
import { PlatformDeleteTarget } from './PlatformDeleteModal';
import { SwipeableBottomSheet } from './SwipeableBottomSheet';

interface AccountEditorModalProps {
  visible: boolean;
  editingAccount: AIAccount | null;
  presetDraft?: AccountPresetDraft | null;
  onClose: () => void;
  onRequestDeletePlatformAccount?: (target: PlatformDeleteTarget) => void;
  onRequestResubscribeAccount?: (account: AIAccount) => void;
  onRequestOffboardAccount?: (account: AIAccount) => void;
}

const NEW_PLATFORM_ACCOUNT_KEY = '__new_platform_account__';
const CUSTOM_TIER_KEY = '__custom_tier__';

export const AccountEditorModal: React.FC<AccountEditorModalProps> = ({
  visible,
  editingAccount,
  presetDraft,
  onClose,
  onRequestDeletePlatformAccount,
  onRequestResubscribeAccount,
  onRequestOffboardAccount,
}) => {
  const {
    accounts,
    productFilter,
    upsertAccount,
    deleteAccount,
    deletePlatformAccount,
    getAvailablePlatformCredit,
    platformChannelBindings,
    ledgerEntries,
    setPlatformChannelBindingStatus,
    platformSummaries,
    savedPaymentCards,
    currencySettings,
  } = useWorkbench();

  const [product, setProduct] = useState<AIProductId>('gemini');
  const [accountEmail, setAccountEmail] = useState('');
  const [alias, setAlias] = useState('');
  const [platformType, setPlatformType] = useState<PaymentPlatform>('apple_id');
  const [platformAccount, setPlatformAccount] = useState('');
  const [platformAccountMode, setPlatformAccountMode] = useState<
    'existing' | 'new'
  >('existing');
  const [paymentCard, setPaymentCard] = useState('');
  const [cardManuallyEdited, setCardManuallyEdited] = useState(false);
  const [channel, setChannel] = useState<SubscriptionChannel>('Google One');
  const [tier, setTier] = useState('Pro');
  const [isCustomTier, setIsCustomTier] = useState(false);

  // 金额输入框默认留空以支持悬浮默认值（点进去无旧值，无需退格删除即可直接输入）
  const [priceText, setPriceText] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('TRY');
  const [currencyManuallySet, setCurrencyManuallySet] = useState(false);

  const [renewalDate, setRenewalDate] = useState(
    addMonthsToDateString(toDateString(new Date()), 1)
  );
  const [carSize, setCarSize] = useState<CarSize>(5);
  const [flowMode, setFlowMode] = useState<FlowAccessMode>('family_invite');
  const [recordInitialExpense, setRecordInitialExpense] = useState(true);
  const [usePlatformCredit, setUsePlatformCredit] = useState(false);
  const [customCreditText, setCustomCreditText] = useState('');
  const [reopenBindingId, setReopenBindingId] = useState<string | undefined>(
    undefined
  );

  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [inlinePlatDeleteConfirm, setInlinePlatDeleteConfirm] =
    useState<PlatformDeleteTarget | null>(null);

  const inferPlatformDefaults = (
    pType: PaymentPlatform,
    pAccount: string
  ): { inferredCurrency?: CurrencyCode; inferredCard: string } => {
    const clean = pAccount.trim().toLowerCase();
    if (!clean) {
      return { inferredCard: '' };
    }
    const matchedAcc = accounts.find(
      (a) =>
        a.platformType === pType &&
        a.platformAccount.trim().toLowerCase() === clean
    );
    const matchedBind = platformChannelBindings.find(
      (b) =>
        b.platformType === pType &&
        b.platformAccount.trim().toLowerCase() === clean
    );
    const matchedSummary = platformSummaries.find(
      (s) =>
        s.platformType === pType &&
        s.platformAccount.trim().toLowerCase() === clean
    );
    const inferredCurrency =
      matchedAcc?.currency ??
      matchedBind?.currency ??
      matchedSummary?.balances[0]?.currency;
    const inferredCard =
      pType === 'google_play'
        ? matchedAcc?.paymentCard ??
          matchedBind?.paymentCard ??
          matchedSummary?.paymentCards[0] ??
          ''
        : '';
    return { inferredCurrency, inferredCard };
  };

  useEffect(() => {
    if (!visible) return;
    setErrorMsg('');
    setConfirmDelete(false);
    setInlinePlatDeleteConfirm(null);

    if (editingAccount) {
      const normProd = editingAccount.product;
      const normTier = normalizeProductTier(editingAccount.tier, normProd);
      const presets = PRODUCT_CATALOG[normProd].presetTiers;
      setProduct(normProd);
      setAccountEmail(editingAccount.accountEmail);
      setAlias(editingAccount.alias ?? '');
      setPlatformType(editingAccount.platformType);
      setPlatformAccount(editingAccount.platformAccount);
      setPlatformAccountMode(
        editingAccount.platformAccount.trim() ? 'existing' : 'new'
      );
      setPaymentCard(
        editingAccount.platformType === 'google_play'
          ? editingAccount.paymentCard ?? ''
          : ''
      );
      setCardManuallyEdited(true);
      setChannel(
        normalizeSubscriptionChannel(
          editingAccount.subscriptionChannel,
          normProd
        )
      );
      setTier(normTier);
      setIsCustomTier(!presets.includes(normTier));
      setCurrency(editingAccount.currency);
      setCurrencyManuallySet(true);

      // 若已有价格恰好等于当前组合的悬浮默认值，则输入框置空以保持“悬浮默认”免退格体验
      const matchedDefault = getFloatingDefaultAccountPrice({
        platformType: editingAccount.platformType,
        currency: editingAccount.currency,
        product: normProd,
        tier: normTier,
      });
      if (
        matchedDefault !== undefined &&
        Math.abs(editingAccount.price - matchedDefault) < 0.001
      ) {
        setPriceText('');
      } else {
        setPriceText(String(editingAccount.price));
      }

      setRenewalDate(editingAccount.renewalDate);
      const ag = editingAccount.services.find(
        (s) => s.type === 'antigravity_family'
      );
      const fl = editingAccount.services.find((s) => s.type === 'flow');
      setCarSize(ag?.carSize ?? 5);
      setFlowMode(fl?.flowMode ?? 'family_invite');
      setRecordInitialExpense(false);
      setUsePlatformCredit(false);
      setCustomCreditText('');
      setReopenBindingId(undefined);
    } else if (presetDraft) {
      const platDefs = inferPlatformDefaults(
        presetDraft.platformType,
        presetDraft.platformAccount
      );
      const resolvedCurr: CurrencyCode =
        presetDraft.currency ??
        platDefs.inferredCurrency ??
        (presetDraft.platformType === 'google_play' ? 'BOB' : 'TRY');
      const defaultTier =
        presetDraft.product === 'gemini' ? 'Ultra 20x' : 'Plus';
      const resolvedTier = normalizeProductTier(
        presetDraft.tier ??
          (presetDraft.platformType === 'google_play' &&
          presetDraft.product === 'chatgpt'
            ? 'Pro 20x'
            : defaultTier),
        presetDraft.product
      );
      const presets = PRODUCT_CATALOG[presetDraft.product].presetTiers;
      const initAvail = presetDraft.platformAccount.trim()
        ? getAvailablePlatformCredit(
            presetDraft.platformType,
            presetDraft.platformAccount,
            resolvedCurr
          )
        : 0;

      const matchedFloat = getFloatingDefaultAccountPrice({
        platformType: presetDraft.platformType,
        currency: resolvedCurr,
        product: presetDraft.product,
        tier: resolvedTier,
      });
      const initPriceText =
        presetDraft.price !== undefined &&
        (matchedFloat === undefined ||
          Math.abs(presetDraft.price - matchedFloat) >= 0.001)
          ? String(presetDraft.price)
          : '';

      setProduct(presetDraft.product);
      setAccountEmail(presetDraft.accountEmail ?? '');
      setAlias(presetDraft.alias ?? '');
      setPlatformType(presetDraft.platformType);
      setPlatformAccount(presetDraft.platformAccount);
      setPlatformAccountMode(
        presetDraft.platformAccount.trim() ? 'existing' : 'new'
      );
      setPaymentCard(
        presetDraft.platformType === 'google_play'
          ? presetDraft.paymentCard ?? platDefs.inferredCard
          : ''
      );
      setCardManuallyEdited(Boolean(presetDraft.paymentCard));
      setChannel(presetDraft.subscriptionChannel);
      setTier(resolvedTier);
      setIsCustomTier(!presets.includes(resolvedTier));
      setPriceText(initPriceText);
      setCurrency(resolvedCurr);
      setCurrencyManuallySet(Boolean(presetDraft.currency));
      setRenewalDate(addMonthsToDateString(toDateString(new Date()), 1));
      setCarSize(5);
      setFlowMode('family_invite');
      setRecordInitialExpense(true);
      setUsePlatformCredit(
        Boolean(presetDraft.preferUsePlatformCredit && initAvail > 0)
      );
      setCustomCreditText('');
      setReopenBindingId(presetDraft.reopenBindingId);
    } else {
      const initProd: AIProductId =
        productFilter === 'chatgpt' ? 'chatgpt' : 'gemini';
      const defaultPlat = platformSummaries[0];
      const initPlatType = defaultPlat?.platformType ?? 'apple_id';
      const platDefs = defaultPlat
        ? inferPlatformDefaults(defaultPlat.platformType, defaultPlat.platformAccount)
        : { inferredCard: '' };
      const initCurrency: CurrencyCode =
        platDefs.inferredCurrency ??
        (initPlatType === 'google_play' ? 'BOB' : 'TRY');
      setProduct(initProd);
      setAccountEmail('');
      setAlias('');
      setPlatformType(initPlatType);
      setPlatformAccount(defaultPlat?.platformAccount ?? '');
      setPlatformAccountMode(defaultPlat ? 'existing' : 'new');
      setPaymentCard(platDefs.inferredCard);
      setCardManuallyEdited(false);
      setChannel(initProd === 'chatgpt' ? 'ChatGPT' : 'Google One');
      setTier(
        initProd === 'gemini'
          ? 'Ultra 20x'
          : initPlatType === 'google_play'
          ? 'Pro 20x'
          : 'Plus'
      );
      setIsCustomTier(false);
      setPriceText('');
      setCurrency(initCurrency);
      setCurrencyManuallySet(false);
      setRenewalDate(addMonthsToDateString(toDateString(new Date()), 1));
      setCarSize(5);
      setFlowMode('family_invite');
      setRecordInitialExpense(true);
      setUsePlatformCredit(false);
      setCustomCreditText('');
      setReopenBindingId(undefined);
    }
  }, [visible, editingAccount, presetDraft, productFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  // 计算当前组合是否命中 4 项悬浮默认金额（需求 10）
  const floatingDefaultPrice = useMemo(
    () =>
      getFloatingDefaultAccountPrice({
        platformType,
        currency,
        product,
        tier,
      }),
    [platformType, currency, product, tier]
  );

  // 统计当前平台 + 对应账号下，8大途径各自已绑在用数量
  const boundCountByChannel = useMemo(() => {
    const clean = platformAccount.trim().toLowerCase();
    const counts: Record<string, number> = {};
    if (!clean) return counts;
    for (const acc of accounts) {
      if (editingAccount && acc.id === editingAccount.id) continue;
      if (
        acc.platformType === platformType &&
        acc.platformAccount.trim().toLowerCase() === clean
      ) {
        const normCh = normalizeSubscriptionChannel(
          acc.subscriptionChannel,
          acc.product
        );
        const key = `${acc.product}::${normCh}`;
        counts[key] = (counts[key] ?? 0) + 1;
      }
    }
    return counts;
  }, [accounts, editingAccount, platformAccount, platformType]);

  // 统计当前平台 + 对应账号下，仍处于「有效(未作废)」状态的已退出历史绑定
  const activeExitedBindingByChannel = useMemo(() => {
    const clean = platformAccount.trim().toLowerCase();
    const map: Record<string, PlatformChannelBindingRecord> = {};
    if (!clean) return map;
    for (const b of platformChannelBindings) {
      if (b.status !== 'active') continue;
      if (
        b.platformType === platformType &&
        b.platformAccount.trim().toLowerCase() === clean
      ) {
        const key = `${b.product}::${b.subscriptionChannel}`;
        if (!map[key] || b.exitDate > map[key].exitDate) {
          map[key] = b;
        }
      }
    }
    return map;
  }, [platformChannelBindings, platformType, platformAccount]);

  const activeExitedBindings = useMemo(
    () =>
      platformChannelBindings
        .filter((b) => b.status === 'active')
        .sort((a, b) => {
          const d = b.exitDate.localeCompare(a.exitDate);
          if (d !== 0) return d;
          return b.createdAt.localeCompare(a.createdAt);
        }),
    [platformChannelBindings]
  );

  const applyBindingToForm = (b: PlatformChannelBindingRecord) => {
    triggerSelectionHaptic();
    const normTier = normalizeProductTier(b.tier, b.product);
    const presets = PRODUCT_CATALOG[b.product].presetTiers;
    const matchedFloat = getFloatingDefaultAccountPrice({
      platformType: b.platformType,
      currency: b.currency,
      product: b.product,
      tier: normTier,
    });
    const nextPriceText =
      matchedFloat !== undefined && Math.abs(b.price - matchedFloat) < 0.001
        ? ''
        : String(b.price);

    setReopenBindingId(b.id);
    setProduct(b.product);
    setTier(normTier);
    setIsCustomTier(!presets.includes(normTier));
    setAccountEmail(b.accountEmail);
    setAlias(b.accountAlias ?? '');
    setPlatformType(b.platformType);
    setPlatformAccount(b.platformAccount);
    setPlatformAccountMode('existing');
    const platDefs = inferPlatformDefaults(b.platformType, b.platformAccount);
    setPaymentCard(
      b.platformType === 'google_play'
        ? b.paymentCard ?? platDefs.inferredCard
        : ''
    );
    setCardManuallyEdited(Boolean(b.paymentCard));
    setChannel(b.subscriptionChannel);
    setCurrency(b.currency);
    setCurrencyManuallySet(true);
    setPriceText(nextPriceText);
    setErrorMsg('');
  };

  const reopenQuickPickOptions = useMemo<DropdownOption<string>[]>(
    () =>
      activeExitedBindings.map((b) => {
        const pm = PLATFORM_CATALOG[b.platformType];
        const cm = CHANNEL_CATALOG[b.subscriptionChannel];
        const elapsed = getElapsedDaysSinceExit(b.exitDate);
        const cycle = resolveExitedBindingCycleInfo(b, ledgerEntries);
        return {
          value: b.id,
          label: b.accountAlias
            ? `${b.accountAlias} (${b.accountEmail})`
            : b.accountEmail,
          subtitle: `应走：${pm.shortLabel} (${b.platformAccount}) → ${cm.label} · ${cycle.compactLabel}`,
          searchKeywords: `${b.accountEmail} ${b.accountAlias ?? ''} ${b.platformAccount} ${cm.label}`,
          logo: cm.logo,
          badgeText: elapsed.shortLabel,
          badgeBg: '#FEF3C7',
          badgeColor: '#B45309',
        };
      }),
    [activeExitedBindings, ledgerEntries]
  );

  // 当用户输入某个曾退出的 AI 账号邮箱时，实时反查其历史绑定的平台与途径
  const matchedBindingByTypedEmail = useMemo(() => {
    if (editingAccount) return null;
    const cleanEmail = accountEmail.trim().toLowerCase();
    if (!cleanEmail) return null;
    return (
      activeExitedBindings.find(
        (b) => b.accountEmail.trim().toLowerCase() === cleanEmail
      ) ?? null
    );
  }, [editingAccount, accountEmail, activeExitedBindings]);

  const handleSwitchProduct = (nextProd: AIProductId) => {
    if (editingAccount) return;
    setProduct(nextProd);
    const meta = PRODUCT_CATALOG[nextProd];
    const cleanFreeChannel =
      meta.channels.find(
        (ch) =>
          !(boundCountByChannel[`${nextProd}::${ch}`] > 0) &&
          !activeExitedBindingByChannel[`${nextProd}::${ch}`]
      ) ??
      meta.channels.find(
        (ch) => !(boundCountByChannel[`${nextProd}::${ch}`] > 0)
      ) ??
      meta.channels[0];
    setChannel(cleanFreeChannel);
    if (nextProd === 'gemini') {
      setTier('Ultra 20x');
    } else {
      setTier(platformType === 'google_play' ? 'Pro 20x' : 'Plus');
    }
    setIsCustomTier(false);
  };

  const handleChangePlatformType = (nextPlat: PaymentPlatform) => {
    setPlatformType(nextPlat);
    let nextPlatAccount = platformAccount;
    if (platformAccountMode === 'existing') {
      const cleanCurr = platformAccount.trim().toLowerCase();
      const sameEmailOnNext = platformSummaries.find(
        (p) =>
          p.platformType === nextPlat &&
          p.platformAccount.toLowerCase() === cleanCurr
      );
      if (sameEmailOnNext) {
        nextPlatAccount = sameEmailOnNext.platformAccount;
        setPlatformAccount(nextPlatAccount);
        setPlatformAccountMode('existing');
      } else {
        const firstOnNext = platformSummaries.find(
          (p) => p.platformType === nextPlat
        );
        if (firstOnNext && !editingAccount) {
          nextPlatAccount = firstOnNext.platformAccount;
          setPlatformAccount(nextPlatAccount);
          setPlatformAccountMode('existing');
        } else {
          setPlatformAccountMode('new');
          if (!editingAccount) {
            nextPlatAccount = '';
            setPlatformAccount('');
          }
        }
      }
    }
    const defs = inferPlatformDefaults(nextPlat, nextPlatAccount);
    if (!currencyManuallySet && !editingAccount) {
      setCurrency(
        defs.inferredCurrency ?? (nextPlat === 'google_play' ? 'BOB' : 'TRY')
      );
    }
    if (!cardManuallyEdited && !editingAccount) {
      setPaymentCard(nextPlat === 'google_play' ? defs.inferredCard : '');
    }
  };

  const productOptions: DropdownOption<AIProductId>[] = [
    {
      value: 'gemini',
      label: 'Gemini',
      subtitle: '支持 8 大途径 · 反重力/Flow/colab/网页端',
      logo: PRODUCT_CATALOG.gemini.logo,
      badgeText: 'Google AI',
      badgeBg: PRODUCT_CATALOG.gemini.accentSoft,
      badgeColor: PRODUCT_CATALOG.gemini.accent,
    },
    {
      value: 'chatgpt',
      label: 'ChatGPT',
      subtitle: 'OpenAI 官方订阅 · GPT 租号服务',
      logo: PRODUCT_CATALOG.chatgpt.logo,
      badgeText: 'OpenAI',
      badgeBg: PRODUCT_CATALOG.chatgpt.accentSoft,
      badgeColor: PRODUCT_CATALOG.chatgpt.accent,
    },
  ];

  const platformTypeOptions: DropdownOption<PaymentPlatform>[] = [
    {
      value: 'apple_id',
      label: PLATFORM_CATALOG.apple_id.label,
      subtitle: 'iOS App Store 订阅扣款平台',
      logo: PLATFORM_CATALOG.apple_id.logo,
    },
    {
      value: 'google_play',
      label: PLATFORM_CATALOG.google_play.label,
      subtitle: 'Android Google Play 订阅扣款平台',
      logo: PLATFORM_CATALOG.google_play.logo,
    },
  ];

  const platformAccountDropdownOptions = useMemo<
    DropdownOption<string>[]
  >(() => {
    const samePlat = platformSummaries.filter(
      (p) => p.platformType === platformType
    );
    const otherPlat = platformSummaries.filter(
      (p) => p.platformType !== platformType
    );

    const ordered = [...samePlat, ...otherPlat];
    const opts: DropdownOption<string>[] = ordered.map((item, idx) => {
      const pm = PLATFORM_CATALOG[item.platformType];
      const isFirstOther =
        idx === samePlat.length && samePlat.length > 0 && otherPlat.length > 0;
      const availBalText = item.balances
        .filter((b) => b.available > 0)
        .map((b) => formatMoney(b.available, b.currency))
        .join('+');
      const cardText =
        item.platformType === 'google_play' && item.paymentCards.length > 0
          ? ` · 💳${item.paymentCards.join('/')}`
          : '';
      return {
        value: item.key,
        label: item.platformAccount,
        subtitle: `${pm.label} · 已关联 ${item.accountCount} 个订阅${cardText}${
          availBalText ? ` · 退回余额 ${availBalText}` : ''
        }`,
        logo: pm.logo,
        badgeText: availBalText
          ? `余 ${availBalText}`
          : `${pm.shortLabel} · ${item.accountCount}号`,
        badgeBg: availBalText ? '#ECFDF5' : pm.bg,
        badgeColor: availBalText ? '#059669' : pm.tint,
        dividerBefore: isFirstOther,
        deletable: true,
      };
    });

    const currPm = PLATFORM_CATALOG[platformType];
    opts.push({
      value: NEW_PLATFORM_ACCOUNT_KEY,
      label: `+ 新增 ${currPm.shortLabel} 平台账号...`,
      subtitle: '可录入新邮箱，或为已有邮箱开通另一平台独立账号',
      iconName: 'add-circle-outline',
      iconColor: '#4F46E5',
      iconBg: '#EEF2FF',
      dividerBefore: opts.length > 0,
    });

    return opts;
  }, [platformSummaries, platformType]);

  const currentPlatformSummary = useMemo(() => {
    if (platformAccountMode === 'new') return null;
    const key = `${platformType}::${platformAccount.trim().toLowerCase()}`;
    return platformSummaries.find((p) => p.key === key) ?? null;
  }, [platformAccountMode, platformType, platformAccount, platformSummaries]);

  const currentPlatformCompositeKey = currentPlatformSummary
    ? currentPlatformSummary.key
    : NEW_PLATFORM_ACCOUNT_KEY;

  const sameEmailOnOtherPlatform = useMemo(() => {
    const clean = platformAccount.trim().toLowerCase();
    if (!clean) return null;
    return (
      platformSummaries.find(
        (p) =>
          p.platformType !== platformType &&
          p.platformAccount.toLowerCase() === clean
      ) ?? null
    );
  }, [platformAccount, platformType, platformSummaries]);

  const productMeta = PRODUCT_CATALOG[product];

  const channelDropdownOptions = useMemo<
    DropdownOption<SubscriptionChannel>[]
  >(() => {
    return productMeta.channels.map((ch) => {
      const cm = CHANNEL_CATALOG[ch];
      const usedCount = boundCountByChannel[`${product}::${ch}`] ?? 0;
      const oldBind = activeExitedBindingByChannel[`${product}::${ch}`];
      const elapsed = oldBind ? getElapsedDaysSinceExit(oldBind.exitDate) : null;
      const oldCycle = oldBind
        ? resolveExitedBindingCycleInfo(oldBind, ledgerEntries)
        : null;

      return {
        value: ch,
        label: cm.label,
        subtitle:
          usedCount === 0 && oldBind && oldCycle
            ? `原绑 ${oldBind.accountEmail} (${oldCycle.compactLabel})`
            : cm.subtitle,
        logo: cm.logo,
        badgeText:
          usedCount > 0
            ? `已绑 ${usedCount} 号`
            : oldBind && elapsed
            ? `旧绑·${elapsed.shortLabel}`
            : '空闲',
        badgeBg:
          usedCount > 0 ? '#EEF2FF' : oldBind ? '#FEF3C7' : '#ECFDF5',
        badgeColor:
          usedCount > 0 ? '#4F46E5' : oldBind ? '#B45309' : '#059669',
      };
    });
  }, [
    productMeta.channels,
    boundCountByChannel,
    activeExitedBindingByChannel,
    product,
    ledgerEntries,
  ]);

  const activeBindingOnSelectedChannel = useMemo(
    () => activeExitedBindingByChannel[`${product}::${channel}`] ?? null,
    [activeExitedBindingByChannel, product, channel]
  );

  const tierDropdownOptions = useMemo<DropdownOption<string>[]>(() => {
    const list: DropdownOption<string>[] = productMeta.presetTiers.map((t) => ({
      value: t,
      label: t,
      iconName: getTierIconName(t),
      iconColor: productMeta.accent,
      iconBg: productMeta.accentSoft,
    }));
    list.push({
      value: CUSTOM_TIER_KEY,
      label: '自定义其他类别...',
      iconName: 'create-outline',
      iconColor: THEME.textSecondary,
      dividerBefore: true,
    });
    return list;
  }, [productMeta]);

  const currencyDropdownOptions = useMemo<DropdownOption<CurrencyCode>[]>(
    () =>
      ACCOUNT_CURRENCY_OPTIONS.map((code) => {
        const m = CURRENCY_CATALOG[code];
        return {
          value: code,
          label: `${m.symbol} ${m.name}`,
          subtitle: code,
          emoji: m.flag,
        };
      }),
    []
  );

  const carSizeOptions: DropdownOption<CarSize>[] = useMemo(
    () =>
      CAR_SIZE_OPTIONS.map((o) => ({
        value: o.value,
        label: o.label,
        iconName: o.iconName,
        iconColor: '#6D28D9',
        iconBg: '#F5F3FF',
      })),
    []
  );

  const flowModeOptions: DropdownOption<FlowAccessMode>[] = useMemo(
    () =>
      FLOW_MODE_OPTIONS.map((o) => ({
        value: o.value,
        label: o.label,
        iconName: o.iconName,
        iconColor: '#2563EB',
        iconBg: '#EFF6FF',
      })),
    []
  );

  const triggerPlatformAccountDelete = (target: PlatformDeleteTarget) => {
    if (onRequestDeletePlatformAccount) {
      onClose();
      setTimeout(() => {
        onRequestDeletePlatformAccount(target);
      }, 220);
      return;
    }
    setInlinePlatDeleteConfirm(target);
  };

  const handleExecuteInlinePlatDelete = async (
    mode: 'delete_accounts' | 'unbind_only'
  ) => {
    if (!inlinePlatDeleteConfirm) return;
    const deleted = inlinePlatDeleteConfirm;
    await deletePlatformAccount(
      deleted.platformType,
      deleted.platformAccount,
      mode
    );
    setInlinePlatDeleteConfirm(null);
    if (
      platformType === deleted.platformType &&
      platformAccount.trim().toLowerCase() ===
        deleted.platformAccount.toLowerCase()
    ) {
      setPlatformAccount('');
      setPlatformAccountMode('new');
    }
  };

  const effectiveNumericPrice = useMemo(() => {
    const trimmed = priceText.trim();
    if (trimmed === '') {
      return floatingDefaultPrice;
    }
    const parsed = Number(trimmed);
    return Number.isNaN(parsed) ? NaN : parsed;
  }, [priceText, floatingDefaultPrice]);

  const availablePlatformCredit = useMemo(() => {
    const clean = platformAccount.trim();
    if (!clean) return 0;
    return getAvailablePlatformCredit(platformType, clean, currency);
  }, [platformType, platformAccount, currency, getAvailablePlatformCredit]);

  const maxDeductibleCredit = useMemo(() => {
    if (
      effectiveNumericPrice === undefined ||
      Number.isNaN(effectiveNumericPrice) ||
      effectiveNumericPrice <= 0
    ) {
      return 0;
    }
    return Number(
      Math.min(effectiveNumericPrice, availablePlatformCredit).toFixed(2)
    );
  }, [effectiveNumericPrice, availablePlatformCredit]);

  const parsedCustomCredit =
    customCreditText.trim() === ''
      ? maxDeductibleCredit
      : Number(customCreditText);

  const effectiveCreditUsed =
    !editingAccount &&
    recordInitialExpense &&
    usePlatformCredit &&
    availablePlatformCredit > 0 &&
    !Number.isNaN(parsedCustomCredit) &&
    parsedCustomCredit >= 0
      ? Number(Math.min(maxDeductibleCredit, parsedCustomCredit).toFixed(2))
      : 0;

  const newRechargeExpensePreview =
    effectiveNumericPrice !== undefined && !Number.isNaN(effectiveNumericPrice)
      ? Math.max(
          0,
          Number((effectiveNumericPrice - effectiveCreditUsed).toFixed(2))
        )
      : 0;

  const handleSave = async () => {
    if (!accountEmail.trim()) {
      setErrorMsg('请填写 AI 产品账号（如邮箱或账号标识）');
      return;
    }
    if (!platformAccount.trim()) {
      setErrorMsg(
        `请选择或输入对应的 ${PLATFORM_CATALOG[platformType].shortLabel} 平台账号`
      );
      return;
    }
    if (!tier.trim()) {
      setErrorMsg('请选择或输入产品类别（如 Pro / Ultra 5x / Ultra 20x）');
      return;
    }
    if (!isValidDateString(renewalDate)) {
      setErrorMsg('请选择有效的续费日期');
      return;
    }

    if (effectiveNumericPrice === undefined) {
      setErrorMsg('当前组合无预设默认价，请手动填写账号充值金额');
      return;
    }
    if (Number.isNaN(effectiveNumericPrice) || effectiveNumericPrice < 0) {
      setErrorMsg('请填写有效的订阅价格数字');
      return;
    }

    if (
      !editingAccount &&
      recordInitialExpense &&
      usePlatformCredit &&
      customCreditText.trim() !== ''
    ) {
      const cVal = Number(customCreditText);
      if (Number.isNaN(cVal) || cVal < 0) {
        setErrorMsg('请填写有效的退回余额抵扣数字');
        return;
      }
      if (cVal > maxDeductibleCredit + 0.001) {
        setErrorMsg(
          `退回余额抵扣不能超过上限 ${formatMoney(maxDeductibleCredit, currency)}`
        );
        return;
      }
    }

    let services = editingAccount
      ? editingAccount.services
      : createDefaultServicesForProduct(product);

    if (product === 'gemini') {
      services = services.map((s) => {
        if (s.type === 'antigravity_family') return { ...s, carSize };
        if (s.type === 'flow') return { ...s, flowMode };
        return s;
      });
    }

    await upsertAccount(
      {
        id: editingAccount?.id,
        product,
        accountEmail: accountEmail.trim(),
        alias: alias.trim() || undefined,
        platformType,
        platformAccount: platformAccount.trim(),
        paymentCard:
          platformType === 'google_play'
            ? paymentCard.trim() || undefined
            : undefined,
        subscriptionChannel: channel,
        tier: tier.trim(),
        renewalDate: renewalDate.trim(),
        price: effectiveNumericPrice,
        currency,
        services,
      },
      {
        recordInitialExpense: !editingAccount && recordInitialExpense,
        platformCreditUsed: effectiveCreditUsed,
        reopenBindingId: !editingAccount ? reopenBindingId : undefined,
      }
    );

    onClose();
  };

  const showRmbPreview =
    currency !== 'CNY' &&
    effectiveNumericPrice !== undefined &&
    !Number.isNaN(effectiveNumericPrice) &&
    effectiveNumericPrice > 0;
  const activePlatformMeta = PLATFORM_CATALOG[platformType];

  return (
    <SwipeableBottomSheet
      visible={visible}
      onClose={onClose}
      maxHeightPct="92%"
      header={
        <View style={styles.sheetHeader}>
          <View style={styles.sheetTitleRow}>
            <Image
              source={productMeta.logo}
              style={styles.headerLogo}
              resizeMode="contain"
            />
            <Text style={styles.sheetTitle}>
              {editingAccount ? '设置 AI 产品账号' : '新增 AI 产品账号'}
            </Text>
          </View>
          <Pressable onPress={onClose} hitSlop={8}>
            <Ionicons name="close-circle" size={24} color={THEME.textMuted} />
          </Pressable>
        </View>
      }
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.formBody}
        keyboardShouldPersistTaps="handled"
      >
        {/* 0. 从历史已退出绑定一键原路重开快捷栏 */}
        {!editingAccount && reopenQuickPickOptions.length > 0 && (
          <DropdownSelect<string>
            compact
            searchable
            searchPlaceholder="搜原AI账号 / 别名 / 平台号 / 途径..."
            value={reopenBindingId ?? ''}
            options={reopenQuickPickOptions}
            customTriggerLabel={
              reopenBindingId
                ? '已带入历史绑定（原平台+原途径已自动对准）'
                : `从历史退出绑定原路重开（${reopenQuickPickOptions.length}条有效）`
            }
            menuTitle="选择曾退出的 AI 账号自动对准原扣款平台与订阅途径"
            minMenuWidth={305}
            accentColor="#4F46E5"
            onChange={(bid) => {
              const hit = activeExitedBindings.find((x) => x.id === bid);
              if (hit) applyBindingToForm(hit);
            }}
          />
        )}

        {/* 1. AI 产品 + 产品类别 */}
        <View style={styles.twoCols}>
          <View style={[styles.fieldGroup, { flex: 1.05 }]}>
            <Text style={styles.label}>
              AI 产品 {editingAccount ? '(已锁定)' : '*'}
            </Text>
            <DropdownSelect<AIProductId>
              value={product}
              options={productOptions}
              disabled={Boolean(editingAccount)}
              menuTitle="选择 AI 产品"
              minMenuWidth={260}
              accentColor={productMeta.accent}
              onChange={handleSwitchProduct}
            />
          </View>

          <View style={[styles.fieldGroup, { flex: 1 }]}>
            <Text style={styles.label}>产品类别 *</Text>
            <DropdownSelect<string>
              value={isCustomTier ? CUSTOM_TIER_KEY : tier}
              options={tierDropdownOptions}
              customTriggerLabel={
                isCustomTier ? tier || '自定义类别' : undefined
              }
              menuTitle={`选择 ${productMeta.name} 产品类别`}
              minMenuWidth={210}
              accentColor={productMeta.accent}
              onChange={(val) => {
                if (val === CUSTOM_TIER_KEY) {
                  setIsCustomTier(true);
                  setTier('');
                } else {
                  setIsCustomTier(false);
                  setTier(val);
                }
              }}
            />
          </View>
        </View>

        {isCustomTier && (
          <TextInput
            value={tier}
            onChangeText={setTier}
            placeholder="输入自定义产品类别名称（如 Enterprise / Team）"
            placeholderTextColor={THEME.textMuted}
            style={styles.input}
          />
        )}

        {/* 2. AI 产品账号与别名 */}
        <View style={styles.twoCols}>
          <View style={[styles.fieldGroup, { flex: 1.35 }]}>
            <Text style={styles.label}>AI 登录账号 *</Text>
            <TextInput
              value={accountEmail}
              onChangeText={(txt) => {
                setAccountEmail(txt);
                setReopenBindingId(undefined);
              }}
              placeholder="如 gemini02@gmail.com"
              placeholderTextColor={THEME.textMuted}
              autoCapitalize="none"
              keyboardType="email-address"
              style={styles.input}
            />
          </View>
          <View style={[styles.fieldGroup, { flex: 1 }]}>
            <Text style={styles.label}>车队/备注别名</Text>
            <TextInput
              value={alias}
              onChangeText={setAlias}
              placeholder="如 土区2号车"
              placeholderTextColor={THEME.textMuted}
              style={styles.input}
            />
          </View>
        </View>

        {/* 输入旧 AI 账号时自动提示其原绑定的平台与途径 */}
        {!editingAccount && matchedBindingByTypedEmail ? (
          matchedBindingByTypedEmail.platformType !== platformType ||
          matchedBindingByTypedEmail.platformAccount.trim().toLowerCase() !==
            platformAccount.trim().toLowerCase() ||
          matchedBindingByTypedEmail.subscriptionChannel !== channel ? (
            <View style={styles.reopenMatchCard}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.reopenMatchTitle}>
                  该账号曾绑定于：
                  {PLATFORM_CATALOG[matchedBindingByTypedEmail.platformType].shortLabel} ·{' '}
                  {matchedBindingByTypedEmail.platformAccount} →{' '}
                  {CHANNEL_CATALOG[matchedBindingByTypedEmail.subscriptionChannel].label}
                </Text>
                <Text style={styles.reopenMatchSub}>
                  {
                    resolveExitedBindingCycleInfo(
                      matchedBindingByTypedEmail,
                      ledgerEntries
                    ).periodLabel
                  }
                  （{getElapsedDaysSinceExit(matchedBindingByTypedEmail.exitDate).shortLabel}
                  ），重开建议走原平台与原途径
                </Text>
              </View>
              <View style={styles.reopenMatchBtns}>
                <Pressable
                  onPress={() => applyBindingToForm(matchedBindingByTypedEmail)}
                  style={styles.reopenAlignBtn}
                >
                  <Text style={styles.reopenAlignBtnText}>切回原路由</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    setPlatformChannelBindingStatus(
                      matchedBindingByTypedEmail.id,
                      'voided'
                    );
                  }}
                  style={styles.voidMiniBtn}
                >
                  <Text style={styles.voidMiniBtnText}>设作废</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.reopenAlignedStrip}>
              <Ionicons name="checkmark-circle" size={14} color="#059669" />
              <Text style={styles.reopenAlignedText}>
                已对准该账号原退出绑定（
                {
                  resolveExitedBindingCycleInfo(
                    matchedBindingByTypedEmail,
                    ledgerEntries
                  ).periodLabel
                }
                ），保存后自动转回在用状态
              </Text>
            </View>
          )
        ) : null}

        {/* 3. 充值平台 + 对应平台账号（带下拉删除与内联删除能力） */}
        <View style={styles.platformCardBox}>
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>充值扣款平台 *</Text>
            <DropdownSelect<PaymentPlatform>
              value={platformType}
              options={platformTypeOptions}
              menuTitle="选择充值扣款平台"
              minMenuWidth={260}
              accentColor={activePlatformMeta.tint}
              onChange={handleChangePlatformType}
            />
          </View>

          <View style={styles.fieldGroup}>
            <View style={styles.priceLabelRow}>
              <Text style={styles.label}>对应平台账号 *</Text>
              <View style={styles.platHeaderLinks}>
                {currentPlatformSummary && (
                  <Pressable
                    hitSlop={6}
                    onPress={() => {
                      triggerSelectionHaptic();
                      setInlinePlatDeleteConfirm({
                        platformType: currentPlatformSummary.platformType,
                        platformAccount: currentPlatformSummary.platformAccount,
                        accountCount: currentPlatformSummary.accountCount,
                      });
                    }}
                  >
                    <Text style={styles.deletePlatLink}>删除此平台号</Text>
                  </Pressable>
                )}
                {platformSummaries.length > 0 && (
                  <Pressable
                    hitSlop={6}
                    onPress={() => {
                      triggerSelectionHaptic();
                      setInlinePlatDeleteConfirm(null);
                      if (platformAccountMode === 'new') {
                        const fallback =
                          platformSummaries.find(
                            (p) => p.platformType === platformType
                          ) ?? platformSummaries[0];
                        if (fallback) {
                          setPlatformType(fallback.platformType);
                          setPlatformAccount(fallback.platformAccount);
                          setPlatformAccountMode('existing');
                        }
                      } else {
                        setPlatformAccountMode('new');
                        setPlatformAccount('');
                      }
                    }}
                  >
                    <Text style={styles.modeSwitchLink}>
                      {platformAccountMode === 'new'
                        ? '选已有账号'
                        : '+ 新增账号'}
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>

            <DropdownSelect<string>
              value={currentPlatformCompositeKey}
              options={platformAccountDropdownOptions}
              menuTitle="选择平台账号（点右侧垃圾桶可直接删除平台号）"
              minMenuWidth={308}
              accentColor={activePlatformMeta.tint}
              onDeleteOption={(selectedKey) => {
                const found = platformSummaries.find(
                  (p) => p.key === selectedKey
                );
                if (found) {
                  setInlinePlatDeleteConfirm({
                    platformType: found.platformType,
                    platformAccount: found.platformAccount,
                    accountCount: found.accountCount,
                  });
                }
              }}
              onChange={(selectedKey) => {
                setInlinePlatDeleteConfirm(null);
                if (selectedKey === NEW_PLATFORM_ACCOUNT_KEY) {
                  setPlatformAccountMode('new');
                  setPlatformAccount('');
                  if (!cardManuallyEdited && !editingAccount) {
                    setPaymentCard('');
                  }
                  return;
                }
                const found = platformSummaries.find(
                  (p) => p.key === selectedKey
                );
                if (found) {
                  setPlatformAccountMode('existing');
                  setPlatformType(found.platformType);
                  setPlatformAccount(found.platformAccount);
                  const defs = inferPlatformDefaults(
                    found.platformType,
                    found.platformAccount
                  );
                  if (!currencyManuallySet && !editingAccount) {
                    setCurrency(
                      defs.inferredCurrency ??
                        (found.platformType === 'google_play' ? 'BOB' : 'TRY')
                    );
                  }
                  if (!cardManuallyEdited && !editingAccount) {
                    setPaymentCard(
                      found.platformType === 'google_play'
                        ? defs.inferredCard
                        : ''
                    );
                  }
                }
              }}
            />

            {/* 内联确认删除平台账号提示框 */}
            {inlinePlatDeleteConfirm && (
              <View style={styles.inlineDeleteBox}>
                <Text style={styles.inlineDeleteTitle}>
                  删除「
                  {
                    PLATFORM_CATALOG[inlinePlatDeleteConfirm.platformType]
                      .shortLabel
                  }{' '}
                  · {inlinePlatDeleteConfirm.platformAccount}」？
                </Text>
                <View style={styles.inlineDeleteActions}>
                  {inlinePlatDeleteConfirm.accountCount > 0 ? (
                    <>
                      <Pressable
                        onPress={() =>
                          handleExecuteInlinePlatDelete('delete_accounts')
                        }
                        style={styles.inlineDangerBtn}
                      >
                        <Text style={styles.inlineDangerBtnText}>
                          连同 {inlinePlatDeleteConfirm.accountCount} 个AI号全删
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          handleExecuteInlinePlatDelete('unbind_only')
                        }
                        style={styles.inlineUnbindBtn}
                      >
                        <Text style={styles.inlineUnbindBtnText}>
                          仅删平台号
                        </Text>
                      </Pressable>
                    </>
                  ) : (
                    <Pressable
                      onPress={() =>
                        handleExecuteInlinePlatDelete('unbind_only')
                      }
                      style={styles.inlineDangerBtn}
                    >
                      <Text style={styles.inlineDangerBtnText}>
                        确认删除平台号
                      </Text>
                    </Pressable>
                  )}
                  <Pressable
                    onPress={() => setInlinePlatDeleteConfirm(null)}
                    style={styles.inlineCancelBtn}
                  >
                    <Text style={styles.inlineCancelText}>取消</Text>
                  </Pressable>
                </View>
              </View>
            )}

            {currentPlatformCompositeKey === NEW_PLATFORM_ACCOUNT_KEY && (
              <View style={styles.newPlatInputWrap}>
                <View
                  style={[
                    styles.newPlatTag,
                    {
                      backgroundColor: activePlatformMeta.bg,
                      borderColor: activePlatformMeta.border,
                    },
                  ]}
                >
                  <Image
                    source={activePlatformMeta.logo}
                    style={styles.newPlatLogo}
                    resizeMode="contain"
                  />
                  <Text
                    style={[
                      styles.newPlatTagText,
                      { color: activePlatformMeta.tint },
                    ]}
                  >
                    {activePlatformMeta.shortLabel}
                  </Text>
                </View>
                <TextInput
                  value={platformAccount}
                  onChangeText={setPlatformAccount}
                  placeholder={activePlatformMeta.accountHint}
                  placeholderTextColor={THEME.textMuted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={styles.newPlatTextInput}
                />
              </View>
            )}

            {currentPlatformCompositeKey === NEW_PLATFORM_ACCOUNT_KEY &&
              sameEmailOnOtherPlatform && (
                <View style={styles.crossPlatHint}>
                  <Ionicons
                    name="information-circle"
                    size={14}
                    color="#0369A1"
                  />
                  <Text style={styles.crossPlatHintText}>
                    该邮箱已在{' '}
                    {
                      PLATFORM_CATALOG[sameEmailOnOtherPlatform.platformType]
                        .shortLabel
                    }{' '}
                    存在，保存后将作为独立的「{activePlatformMeta.shortLabel}
                    」平台账号区分管理
                  </Text>
                </View>
              )}
          </View>

          {/* 3.5 Google Play 专属：记录由哪张信用卡充值扣款 */}
          {platformType === 'google_play' && (
            <View style={styles.fieldGroup}>
              <View style={styles.priceLabelRow}>
                <Text style={styles.label}>充值信用卡 (Google Play 渠道)</Text>
                <Text style={styles.cardOptionalHint}>
                  记录该账号由哪张卡扣款
                </Text>
              </View>

              <View style={styles.cardInputWrap}>
                <Ionicons name="card-outline" size={16} color="#047857" />
                <TextInput
                  value={paymentCard}
                  onChangeText={(txt) => {
                    setCardManuallyEdited(true);
                    setPaymentCard(txt);
                  }}
                  placeholder="如 招行Visa 8848 / 工行万事达 1234"
                  placeholderTextColor={THEME.textMuted}
                  style={styles.cardTextInput}
                />
                {paymentCard.trim() !== '' && (
                  <Pressable
                    hitSlop={8}
                    onPress={() => {
                      triggerSelectionHaptic();
                      setCardManuallyEdited(true);
                      setPaymentCard('');
                    }}
                  >
                    <Ionicons
                      name="close-circle"
                      size={16}
                      color={THEME.textMuted}
                    />
                  </Pressable>
                )}
              </View>

              {savedPaymentCards.length > 0 && (
                <View style={styles.savedCardChipsWrap}>
                  {savedPaymentCards.map((cName) => {
                    const active =
                      paymentCard.trim().toLowerCase() === cName.toLowerCase();
                    return (
                      <Pressable
                        key={cName}
                        onPress={() => {
                          triggerSelectionHaptic();
                          setCardManuallyEdited(true);
                          setPaymentCard(cName);
                        }}
                        style={[
                          styles.savedCardChip,
                          active && styles.savedCardChipActive,
                        ]}
                      >
                        <Ionicons
                          name={active ? 'checkmark-circle' : 'card-outline'}
                          size={11.5}
                          color={active ? '#047857' : THEME.textSecondary}
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.savedCardChipText,
                            active && styles.savedCardChipTextActive,
                          ]}
                        >
                          {cName}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {/* 4. 订阅途径 */}
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>
              订阅途径{' '}
              {product === 'gemini'
                ? '(8 大官方途径下拉选择)'
                : '(ChatGPT 官方途径)'}{' '}
              *
            </Text>
            <DropdownSelect<SubscriptionChannel>
              value={channel}
              options={channelDropdownOptions}
              menuTitle={
                product === 'gemini'
                  ? '选择 Gemini 订阅途径（共 8 个）'
                  : '选择 ChatGPT 订阅途径'
              }
              minMenuWidth={290}
              accentColor={productMeta.accent}
              onChange={(nextCh) => setChannel(nextCh)}
            />

            {/* 当所选途径存在尚未作废的旧 AI 账号历史绑定时，提醒绑定占用并提供一键原号重开或设作废 */}
            {!editingAccount &&
              activeBindingOnSelectedChannel &&
              accountEmail.trim().toLowerCase() !==
                activeBindingOnSelectedChannel.accountEmail
                  .trim()
                  .toLowerCase() && (
                <View style={styles.channelOldBindAlert}>
                  <View style={styles.channelOldBindTop}>
                    <Ionicons
                      name="alert-circle-outline"
                      size={14}
                      color="#B45309"
                    />
                    <Text style={styles.channelOldBindTitle}>
                      该途径仍有旧绑定：
                      {activeBindingOnSelectedChannel.accountAlias
                        ? `${activeBindingOnSelectedChannel.accountAlias} (${activeBindingOnSelectedChannel.accountEmail})`
                        : activeBindingOnSelectedChannel.accountEmail}
                    </Text>
                  </View>
                  <Text style={styles.channelOldBindSub}>
                    {
                      resolveExitedBindingCycleInfo(
                        activeBindingOnSelectedChannel,
                        ledgerEntries
                      ).periodLabel
                    }
                    （
                    {
                      getElapsedDaysSinceExit(
                        activeBindingOnSelectedChannel.exitDate
                      ).shortLabel
                    }
                    ）。若绑定仍在，新号可能无法通过此途径订阅。
                  </Text>
                  <View style={styles.channelOldBindActions}>
                    <Pressable
                      onPress={() =>
                        applyBindingToForm(activeBindingOnSelectedChannel)
                      }
                      style={styles.channelUseOldBtn}
                    >
                      <Text style={styles.channelUseOldBtnText}>
                        带入原AI号重开
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        triggerSelectionHaptic();
                        setPlatformChannelBindingStatus(
                          activeBindingOnSelectedChannel.id,
                          'voided'
                        );
                      }}
                      style={styles.channelVoidBtn}
                    >
                      <Text style={styles.channelVoidBtnText}>
                        手动设此绑定作废
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}
          </View>
        </View>

        {/* 5. 订阅价格与币种（支持悬浮默认值：不填按默认保存，点入直接重写无需退格） */}
        <View style={styles.fieldGroup}>
          <View style={styles.priceLabelRow}>
            <Text style={styles.label}>账号充值价格与币种 *</Text>
            {showRmbPreview && effectiveNumericPrice !== undefined && (
              <Text style={styles.rmbPreviewText}>
                {priceText.trim() === '' ? '默认折合人民币 ' : '折合人民币 '}
                {formatMoney(effectiveNumericPrice, currency, {
                  ...currencySettings,
                  displayInCNY: true,
                })}
              </Text>
            )}
          </View>

          <View style={styles.twoCols}>
            <View style={{ flex: 1.15 }}>
              <View style={styles.priceInputWrap}>
                <TextInput
                  value={priceText}
                  onChangeText={setPriceText}
                  keyboardType="decimal-pad"
                  placeholder={
                    floatingDefaultPrice !== undefined
                      ? `${floatingDefaultPrice}`
                      : '请输入金额'
                  }
                  placeholderTextColor={
                    floatingDefaultPrice !== undefined ? '#64748B' : THEME.textMuted
                  }
                  style={styles.priceInputInner}
                />
                {priceText.trim() === '' &&
                floatingDefaultPrice !== undefined ? (
                  <View pointerEvents="none" style={styles.floatingDefaultPill}>
                    <Text style={styles.floatingDefaultText}>默认</Text>
                  </View>
                ) : priceText.trim() !== '' ? (
                  <Pressable
                    hitSlop={8}
                    onPress={() => setPriceText('')}
                    style={styles.clearPriceBtn}
                  >
                    <Ionicons
                      name="close-circle"
                      size={16}
                      color={THEME.textMuted}
                    />
                  </Pressable>
                ) : null}
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <DropdownSelect<CurrencyCode>
                value={currency}
                options={currencyDropdownOptions}
                menuTitle="选择充值结算币种"
                minMenuWidth={210}
                accentColor={productMeta.accent}
                onChange={(nextCurr) => {
                  setCurrencyManuallySet(true);
                  setCurrency(nextCurr);
                }}
              />
            </View>
          </View>
          {floatingDefaultPrice !== undefined && priceText.trim() === '' && (
            <Text style={styles.floatingHintText}>
              已匹配预设金额 {CURRENCY_CATALOG[currency].symbol}
              {floatingDefaultPrice}，不填直接保存即生效；点击输入框可直接输入其他金额
            </Text>
          )}
        </View>

        {/* 6. 账号续费时间 */}
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>
            账号续费时间（点击展开日历或左右微调）*
          </Text>
          <DatePickerField
            value={renewalDate}
            onChange={setRenewalDate}
            accentColor={productMeta.accent}
          />
        </View>

        {/* 7. Gemini 服务规格配置 */}
        {product === 'gemini' && (
          <View style={styles.geminiServiceCard}>
            <View style={styles.geminiCardHeader}>
              <Ionicons
                name="settings-outline"
                size={14}
                color={productMeta.accent}
              />
              <Text style={styles.geminiServiceCardTitle}>
                Gemini 服务规格默认设置
              </Text>
            </View>

            <View style={styles.twoCols}>
              <View style={[styles.fieldGroup, { flex: 1 }]}>
                <Text style={styles.subLabel}>反重力家庭组容量</Text>
                <DropdownSelect<CarSize>
                  value={carSize}
                  options={carSizeOptions}
                  menuTitle="选择反重力家庭组车位"
                  minMenuWidth={170}
                  accentColor="#6D28D9"
                  onChange={setCarSize}
                />
              </View>

              <View style={[styles.fieldGroup, { flex: 1 }]}>
                <Text style={styles.subLabel}>Flow 默认交付方式</Text>
                <DropdownSelect<FlowAccessMode>
                  value={flowMode}
                  options={flowModeOptions}
                  menuTitle="选择 Flow 默认交付方式"
                  minMenuWidth={180}
                  accentColor="#2563EB"
                  onChange={setFlowMode}
                />
              </View>
            </View>
          </View>
        )}

        {/* 新建账号默认同步生成当期「使用中」成本账单 */}
        {!editingAccount && (
          <View style={styles.ledgerToggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.ledgerToggleTitle}>
                同步记入本期开号成本（状态：使用中）
              </Text>
              <Text style={styles.ledgerToggleSub}>
                记账日：{inferInitialCycleStartDate({ expiryDate: renewalDate })}（由到期日自动推算；后续点顺延+1月自动结转）
              </Text>
            </View>
            <Switch
              value={recordInitialExpense}
              onValueChange={setRecordInitialExpense}
            />
          </View>
        )}

        {/* 新建账号时：若所选平台存在退回余额，支持手动勾选转为本次开号投入抵扣 */}
        {!editingAccount &&
          recordInitialExpense &&
          availablePlatformCredit > 0 && (
            <View style={styles.creditOffsetCard}>
              <View style={styles.creditOffsetHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.creditOffsetTitle}>
                    使用平台退回余额转充抵扣
                  </Text>
                  <Text style={styles.creditOffsetSub}>
                    {platformAccount.trim()} 可用退回余额{' '}
                    {formatMoney(availablePlatformCredit, currency)}
                  </Text>
                </View>
                <Switch
                  value={usePlatformCredit}
                  onValueChange={(next) => {
                    triggerSelectionHaptic();
                    setUsePlatformCredit(next);
                    setErrorMsg('');
                  }}
                />
              </View>

              {usePlatformCredit && (
                <>
                  <View style={styles.creditInputWrap}>
                    <Text style={styles.creditSymText}>
                      {CURRENCY_CATALOG[currency].symbol}
                    </Text>
                    <TextInput
                      value={customCreditText}
                      onChangeText={(txt) => {
                        setCustomCreditText(txt);
                        setErrorMsg('');
                      }}
                      keyboardType="decimal-pad"
                      placeholder={`${maxDeductibleCredit}`}
                      placeholderTextColor="#64748B"
                      style={styles.creditTextInput}
                    />
                    {customCreditText.trim() === '' ? (
                      <View style={styles.creditAutoTag}>
                        <Text style={styles.creditAutoTagText}>
                          自动抵扣上限
                        </Text>
                      </View>
                    ) : (
                      <Pressable
                        hitSlop={8}
                        onPress={() => setCustomCreditText('')}
                      >
                        <Ionicons
                          name="close-circle"
                          size={16}
                          color={THEME.textMuted}
                        />
                      </Pressable>
                    )}
                  </View>
                  <Text style={styles.creditPreviewText}>
                    账本记账拆分：退回余额抵扣{' '}
                    {formatMoney(effectiveCreditUsed, currency)}（不重复算投入） +
                    新充值投入 -{formatMoney(newRechargeExpensePreview, currency)}
                  </Text>
                </>
              )}
            </View>
          )}

        {errorMsg ? <Text style={styles.errorBanner}>{errorMsg}</Text> : null}

        <Pressable
          onPress={handleSave}
          style={[
            styles.primarySaveBtn,
            { backgroundColor: productMeta.accent },
          ]}
        >
          <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
          <Text style={styles.primarySaveText}>
            {editingAccount
              ? '保存账号设置'
              : effectiveCreditUsed > 0
              ? `创建账号 · 记新充投入 -${formatMoney(newRechargeExpensePreview, currency)}`
              : '创建账号并生成服务槽位'}
          </Text>
        </Pressable>

        {editingAccount && (
          <View style={styles.editBottomActions}>
            {onRequestResubscribeAccount && (
              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  const targetAcc = editingAccount;
                  onClose();
                  setTimeout(() => {
                    onRequestResubscribeAccount(targetAcc);
                  }, 210);
                }}
                style={styles.resubscribeAccBtn}
              >
                <Ionicons name="repeat" size={16} color="#4338CA" />
                <Text style={styles.resubscribeAccBtnText}>
                  办理原位退订重订（车上客户保留 · 旧单退余/退卡 + 新开订阅）
                </Text>
              </Pressable>
            )}

            {onRequestOffboardAccount && (
              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  const targetAcc = editingAccount;
                  onClose();
                  setTimeout(() => {
                    onRequestOffboardAccount(targetAcc);
                  }, 210);
                }}
                style={styles.offboardAccBtn}
              >
                <Ionicons name="log-out-outline" size={16} color="#B45309" />
                <Text style={styles.offboardAccBtnText}>
                  办理账号退出结算（退回平台或信用卡 / 客户换车）
                </Text>
              </Pressable>
            )}

            <Pressable
              onPress={async () => {
                triggerSelectionHaptic();
                if (!confirmDelete) {
                  setConfirmDelete(true);
                  return;
                }
                await deleteAccount(editingAccount.id);
                onClose();
              }}
              style={[
                styles.deleteBtn,
                confirmDelete && styles.deleteBtnConfirm,
              ]}
            >
              <Ionicons
                name="trash-outline"
                size={15}
                color={confirmDelete ? '#FFFFFF' : THEME.danger}
              />
              <Text
                style={[
                  styles.deleteBtnText,
                  confirmDelete && { color: '#FFFFFF' },
                ]}
              >
                {confirmDelete
                  ? '再次点击确认直接删除该账号及下属客户'
                  : '误录直接删除此账号（不计退回平台余额）'}
              </Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </SwipeableBottomSheet>
  );
};

const styles = StyleSheet.create({
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  sheetTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerLogo: {
    width: 22,
    height: 22,
    borderRadius: 5,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  formBody: {
    paddingVertical: 14,
    gap: 13,
  },
  fieldGroup: {
    gap: 6,
  },
  twoCols: {
    flexDirection: 'row',
    gap: 10,
  },
  priceLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  platHeaderLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  deletePlatLink: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.danger,
  },
  modeSwitchLink: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#4F46E5',
  },
  rmbPreviewText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4F46E5',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  subLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 9.5,
    minHeight: 42,
    fontSize: 13.5,
    color: THEME.textPrimary,
  },
  priceInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 11,
    paddingLeft: 12,
    paddingRight: 8,
    minHeight: 42,
  },
  priceInputInner: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: THEME.textPrimary,
    paddingVertical: 9,
  },
  floatingDefaultPill: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 6.5,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  floatingDefaultText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#4F46E5',
  },
  clearPriceBtn: {
    padding: 2,
  },
  floatingHintText: {
    fontSize: 11,
    color: THEME.textMuted,
    lineHeight: 15,
  },
  platformCardBox: {
    backgroundColor: '#FAFBFD',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 11,
  },
  inlineDeleteBox: {
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    borderRadius: 11,
    padding: 10,
    gap: 8,
  },
  inlineDeleteTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#9F1239',
  },
  inlineDeleteActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  inlineDangerBtn: {
    backgroundColor: THEME.danger,
    paddingHorizontal: 10,
    paddingVertical: 6.5,
    borderRadius: 8,
  },
  inlineDangerBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  inlineUnbindBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FDA4AF',
    paddingHorizontal: 10,
    paddingVertical: 6.5,
    borderRadius: 8,
  },
  inlineUnbindBtnText: {
    color: '#9F1239',
    fontSize: 11.5,
    fontWeight: '700',
  },
  inlineCancelBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6.5,
  },
  inlineCancelText: {
    color: THEME.textSecondary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  newPlatInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 11,
    paddingLeft: 8,
    paddingRight: 11,
    paddingVertical: 5,
    marginTop: 2,
  },
  newPlatTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    paddingHorizontal: 7.5,
    paddingVertical: 4.5,
    borderRadius: 7,
    borderWidth: 1,
  },
  newPlatLogo: {
    width: 14,
    height: 14,
    borderRadius: 3,
  },
  newPlatTagText: {
    fontSize: 11,
    fontWeight: '700',
  },
  newPlatTextInput: {
    flex: 1,
    fontSize: 13.5,
    color: THEME.textPrimary,
    paddingVertical: 5,
  },
  crossPlatHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 6.5,
  },
  crossPlatHintText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    color: '#0369A1',
    lineHeight: 15.5,
  },
  cardOptionalHint: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.textMuted,
  },
  cardInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 11,
    paddingHorizontal: 11,
    minHeight: 42,
  },
  cardTextInput: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: THEME.textPrimary,
    paddingVertical: 8,
  },
  savedCardChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  savedCardChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    maxWidth: '100%',
  },
  savedCardChipActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#34D399',
  },
  savedCardChipText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  savedCardChipTextActive: {
    color: '#065F46',
    fontWeight: '800',
  },
  geminiServiceCard: {
    backgroundColor: '#FAFBFD',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  geminiCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  geminiServiceCardTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  ledgerToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  ledgerToggleTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  ledgerToggleSub: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 1.5,
  },
  creditOffsetCard: {
    backgroundColor: '#ECFDF5',
    borderRadius: 13,
    padding: 12,
    borderWidth: 1,
    borderColor: '#6EE7B7',
    gap: 8,
  },
  creditOffsetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  creditOffsetTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#065F46',
  },
  creditOffsetSub: {
    fontSize: 11,
    fontWeight: '600',
    color: '#047857',
    marginTop: 1.5,
  },
  creditInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#6EE7B7',
    paddingHorizontal: 10,
    minHeight: 40,
    gap: 4,
  },
  creditSymText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#059669',
  },
  creditTextInput: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '800',
    color: THEME.textPrimary,
    paddingVertical: 6,
  },
  creditAutoTag: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 6.5,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  creditAutoTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#065F46',
  },
  creditPreviewText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#065F46',
    lineHeight: 15.5,
  },
  editBottomActions: {
    gap: 8,
    marginTop: 2,
  },
  resubscribeAccBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    borderRadius: 12,
    paddingVertical: 11.5,
    paddingHorizontal: 10,
  },
  resubscribeAccBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#4338CA',
    flexShrink: 1,
  },
  offboardAccBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: 12,
    paddingVertical: 11.5,
    paddingHorizontal: 10,
  },
  offboardAccBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#B45309',
  },
  errorBanner: {
    color: THEME.danger,
    backgroundColor: THEME.dangerSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    fontSize: 12.5,
    fontWeight: '600',
  },
  primarySaveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 13,
    paddingVertical: 13,
    marginTop: 2,
  },
  primarySaveText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 12,
    paddingVertical: 11,
    backgroundColor: THEME.dangerSoft,
  },
  deleteBtnConfirm: {
    backgroundColor: THEME.danger,
  },
  deleteBtnText: {
    color: THEME.danger,
    fontSize: 13,
    fontWeight: '700',
  },
  reopenMatchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  reopenMatchTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#3730A3',
  },
  reopenMatchSub: {
    fontSize: 10.5,
    color: '#4338CA',
  },
  reopenMatchBtns: {
    alignItems: 'flex-end',
    gap: 5,
  },
  reopenAlignBtn: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
  },
  reopenAlignBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  voidMiniBtn: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  voidMiniBtnText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  reopenAlignedStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  reopenAlignedText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: '#065F46',
  },
  channelOldBindAlert: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 11,
    padding: 10,
    gap: 5,
    marginTop: 3,
  },
  channelOldBindTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  channelOldBindTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
    color: '#92400E',
  },
  channelOldBindSub: {
    fontSize: 11,
    color: '#B45309',
    lineHeight: 15.5,
  },
  channelOldBindActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  channelUseOldBtn: {
    backgroundColor: '#D97706',
    paddingHorizontal: 9,
    paddingVertical: 5.5,
    borderRadius: 7,
  },
  channelUseOldBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  channelVoidBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FCD34D',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
  },
  channelVoidBtnText: {
    color: '#92400E',
    fontSize: 11,
    fontWeight: '700',
  },
});
