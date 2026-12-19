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
  CHANNEL_CATALOG,
  CURRENCY_CATALOG,
  getChannelMeta,
  getFloatingDefaultAccountPrice,
  normalizeProductTier,
  normalizeSubscriptionChannel,
  PLATFORM_CATALOG,
  PRODUCT_CATALOG,
  THEME,
} from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import {
  AIAccount,
  CurrencyCode,
  ExpenseRefundDestination,
  PaymentPlatform,
  PlatformChannelBindingRecord,
  SubscriptionChannel,
} from '../types/models';
import {
  addMonthsToDateString,
  calculateEarlyOffboardRefund,
  diffDaysBetweenDates,
  formatMoney,
  getElapsedDaysSinceExit,
  isValidDateString,
  resolveExitedBindingCycleInfo,
  toDateString,
} from '../utils/formatters';
import { isServiceCycleAlreadySold } from '../utils/vacancyHelper';
import {
  SlidingSegmentedBar,
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from './AnimatedPrimitives';
import { DatePickerField } from './DatePickerField';
import { DropdownOption, DropdownSelect } from './DropdownSelect';
import { SwipeableBottomSheet } from './SwipeableBottomSheet';

interface AccountResubscribeModalProps {
  visible: boolean;
  account: AIAccount | null;
  onClose: () => void;
}

const NEW_PLATFORM_ACCOUNT_KEY = '__new_platform_account__';
const CUSTOM_TIER_KEY = '__custom_tier__';

export const AccountResubscribeModal: React.FC<
  AccountResubscribeModalProps
> = ({ visible, account, onClose }) => {
  const {
    accounts,
    ledgerEntries,
    platformSummaries,
    platformChannelBindings,
    savedPaymentCards,
    currencySettings,
    getAvailablePlatformCredit,
    resubscribeAccount,
  } = useWorkbench();

  // 一、旧订阅退订结算状态
  const [rebindDate, setRebindDate] = useState(toDateString(new Date()));
  const [oldMode, setOldMode] = useState<'early' | 'normal'>('early');
  const [refundDestination, setRefundDestination] =
    useState<ExpenseRefundDestination>('platform_balance');
  const [oldRefundText, setOldRefundText] = useState('');
  const [fallbackOldPlatAccount, setFallbackOldPlatAccount] = useState('');

  // 二、新订阅重开参数状态
  const [newPlatType, setNewPlatType] = useState<PaymentPlatform>('apple_id');
  const [newPlatAccount, setNewPlatAccount] = useState('');
  const [newPlatMode, setNewPlatMode] = useState<'existing' | 'new'>('existing');
  const [newPaymentCard, setNewPaymentCard] = useState('');
  const [newChannel, setNewChannel] =
    useState<SubscriptionChannel>('Google One');
  const [newTier, setNewTier] = useState('Ultra 20x');
  const [isCustomTier, setIsCustomTier] = useState(false);
  const [newCurrency, setNewCurrency] = useState<CurrencyCode>('TRY');
  const [newPriceText, setNewPriceText] = useState('');
  const [months, setMonths] = useState(1);
  const [newRenewalDate, setNewRenewalDate] = useState(
    addMonthsToDateString(toDateString(new Date()), 1)
  );
  const [manualRenewalEdited, setManualRenewalEdited] = useState(false);
  const [useNewCredit, setUseNewCredit] = useState(false);
  const [customNewCreditText, setCustomNewCreditText] = useState('');
  const [creditToggleTouched, setCreditToggleTouched] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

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
    if (!visible || !account) return;
    const todayStr = toDateString(new Date());
    const rem = diffDaysBetweenDates(todayStr, account.renewalDate);
    const defaultDest: ExpenseRefundDestination =
      account.platformType === 'google_play'
        ? 'payment_card'
        : 'platform_balance';

    setRebindDate(todayStr);
    setOldMode(rem > 0 ? 'early' : 'normal');
    setRefundDestination(defaultDest);
    setOldRefundText('');
    setFallbackOldPlatAccount(account.platformAccount);

    const normTier = normalizeProductTier(account.tier, account.product);
    const presets = PRODUCT_CATALOG[account.product].presetTiers;
    setNewPlatType(account.platformType);
    setNewPlatAccount(account.platformAccount);
    setNewPlatMode(account.platformAccount.trim() ? 'existing' : 'new');
    setNewPaymentCard(
      account.platformType === 'google_play' ? account.paymentCard ?? '' : ''
    );
    setNewChannel(
      normalizeSubscriptionChannel(account.subscriptionChannel, account.product)
    );
    setNewTier(normTier);
    setIsCustomTier(!presets.includes(normTier));
    setNewCurrency(account.currency);
    setNewPriceText('');
    setMonths(1);
    setNewRenewalDate(addMonthsToDateString(todayStr, 1));
    setManualRenewalEdited(false);

    const existingPoolAvail = account.platformAccount.trim()
      ? getAvailablePlatformCredit(
          account.platformType,
          account.platformAccount,
          account.currency
        )
      : 0;
    const willHavePoolCredit =
      existingPoolAvail > 0 ||
      (rem > 0 && defaultDest === 'platform_balance');
    setUseNewCredit(willHavePoolCredit);
    setCreditToggleTouched(false);
    setCustomNewCreditText('');
    setErrorMsg('');
  }, [visible, account?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const existingAccBill = useMemo(() => {
    if (!account?.activeLedgerEntryId) return null;
    return (
      ledgerEntries.find((e) => e.id === account.activeLedgerEntryId) ?? null
    );
  }, [account, ledgerEntries]);

  const baseOldPrice = existingAccBill
    ? existingAccBill.originalAmount ?? existingAccBill.amount
    : account?.price ?? 0;

  const oldCashPaid = existingAccBill
    ? Math.max(
        0,
        Number(
          (baseOldPrice - (existingAccBill.platformCreditUsed ?? 0)).toFixed(2)
        )
      )
    : baseOldPrice;

  const oldCalc = useMemo(() => {
    if (!account) {
      return {
        remainingDays: 0,
        cycleDays: 30,
        suggestedRefund: 0,
        netIncome: 0,
      };
    }
    return calculateEarlyOffboardRefund({
      price: baseOldPrice,
      offboardDate: rebindDate,
      expiryDate: account.renewalDate,
      startDate: existingAccBill?.date,
    });
  }, [account, baseOldPrice, rebindDate, existingAccBill]);

  const totalOnCarCustomers = useMemo(() => {
    if (!account) return 0;
    return account.services.reduce((sum, s) => sum + s.customers.length, 0);
  }, [account]);

  const geminiCycleResetNotes = useMemo(() => {
    if (!account || account.product !== 'gemini') return null;
    const usedDays = Math.max(0, oldCalc.cycleDays - oldCalc.remainingDays);
    const keepRatioPct =
      oldCalc.cycleDays > 0
        ? Math.min(100, Math.max(0, Math.round((usedDays / oldCalc.cycleDays) * 100)))
        : 0;
    const colabSvc = account.services.find((s) => s.type === 'colab');
    const flowSvc = account.services.find((s) => s.type === 'flow');
    const reopenedVacancyNames: string[] = [];
    if (
      colabSvc &&
      colabSvc.customers.length === 0 &&
      isServiceCycleAlreadySold(colabSvc, rebindDate)
    ) {
      reopenedVacancyNames.push('Colab');
    }
    if (
      flowSvc &&
      flowSvc.customers.length === 0 &&
      isServiceCycleAlreadySold(flowSvc, rebindDate)
    ) {
      reopenedVacancyNames.push('Flow');
    }
    return {
      usedDays,
      cycleDays: oldCalc.cycleDays,
      keepRatioPct,
      reopenedVacancyNames,
    };
  }, [account, oldCalc, rebindDate]);

  // 新平台下的可选已有平台号下拉项
  const platformAccountOptions = useMemo<DropdownOption<string>[]>(() => {
    const matched = platformSummaries.filter(
      (p) => p.platformType === newPlatType
    );
    const list: DropdownOption<string>[] = matched.map((p) => {
      const availStr = p.balances
        .filter((b) => b.available > 0)
        .map((b) => formatMoney(b.available, b.currency))
        .join('+');
      return {
        value: p.platformAccount,
        label: p.platformAccount,
        subtitle: availStr
          ? `已绑 ${p.accountCount} 号 · 退余 ${availStr}`
          : `已绑 ${p.accountCount} 个在用账号`,
        logo: PLATFORM_CATALOG[newPlatType].logo,
        badgeText: availStr ? '有退余' : `${p.accountCount}号`,
        badgeBg: availStr ? '#ECFDF5' : '#EEF2FF',
        badgeColor: availStr ? '#059669' : '#4F46E5',
      };
    });
    list.push({
      value: NEW_PLATFORM_ACCOUNT_KEY,
      label: `+ 输入新的 ${PLATFORM_CATALOG[newPlatType].shortLabel} 账号`,
      iconName: 'add-circle-outline',
      iconColor: '#4F46E5',
    });
    return list;
  }, [platformSummaries, newPlatType]);

  // 目标新平台下的途径选项
  const channelOptions = useMemo<DropdownOption<SubscriptionChannel>[]>(() => {
    if (!account) return [];
    const prodMeta = PRODUCT_CATALOG[account.product];
    const cleanNewPlatLower = newPlatAccount.trim().toLowerCase();

    return prodMeta.channels.map((ch) => {
      const cm = getChannelMeta(ch, account.product);
      const isSameAsCurrent =
        newPlatType === account.platformType &&
        cleanNewPlatLower === account.platformAccount.trim().toLowerCase() &&
        ch === account.subscriptionChannel;

      let otherActiveCount = 0;
      let latestExitedBind: PlatformChannelBindingRecord | null = null;
      if (cleanNewPlatLower) {
        for (const a of accounts) {
          if (a.id === account.id) continue;
          if (
            a.platformType === newPlatType &&
            a.platformAccount.trim().toLowerCase() === cleanNewPlatLower &&
            a.product === account.product &&
            normalizeSubscriptionChannel(a.subscriptionChannel, a.product) ===
              ch
          ) {
            otherActiveCount += 1;
          }
        }
        for (const b of platformChannelBindings) {
          if (b.status !== 'active') continue;
          if (
            b.platformType === newPlatType &&
            b.platformAccount.trim().toLowerCase() === cleanNewPlatLower &&
            b.product === account.product &&
            b.subscriptionChannel === ch
          ) {
            if (!latestExitedBind || b.exitDate > latestExitedBind.exitDate) {
              latestExitedBind = b;
            }
          }
        }
      }

      const elapsed = latestExitedBind
        ? getElapsedDaysSinceExit(latestExitedBind.exitDate)
        : null;
      const oldCycle = latestExitedBind
        ? resolveExitedBindingCycleInfo(latestExitedBind, ledgerEntries)
        : null;

      return {
        value: ch,
        label: cm.label,
        subtitle:
          otherActiveCount === 0 && latestExitedBind && oldCycle
            ? `旧绑 ${latestExitedBind.accountEmail} (${oldCycle.compactLabel})`
            : CHANNEL_CATALOG[ch].subtitle,
        logo: cm.logo,
        badgeText: isSameAsCurrent
          ? '当前原途径'
          : otherActiveCount > 0
          ? `已开${otherActiveCount}号`
          : latestExitedBind && elapsed
          ? `旧绑·${elapsed.shortLabel}`
          : '空闲可开',
        badgeBg: isSameAsCurrent
          ? '#E0E7FF'
          : otherActiveCount > 0
          ? '#EEF2FF'
          : latestExitedBind
          ? '#FEF3C7'
          : '#ECFDF5',
        badgeColor: isSameAsCurrent
          ? '#4338CA'
          : otherActiveCount > 0
          ? '#4F46E5'
          : latestExitedBind
          ? '#B45309'
          : '#059669',
      };
    });
  }, [
    account,
    accounts,
    newPlatType,
    newPlatAccount,
    platformChannelBindings,
    ledgerEntries,
  ]);

  const currencyOptions = useMemo<DropdownOption<CurrencyCode>[]>(
    () =>
      ACCOUNT_CURRENCY_OPTIONS.map((c) => {
        const m = CURRENCY_CATALOG[c];
        return {
          value: c,
          label: `${m.symbol} ${m.name} (${c})`,
          emoji: m.flag,
        };
      }),
    []
  );

  // 新订阅悬浮默认价格计算：若仍与原平台+原币种+原档位完全一致，优先用原订阅价格兜底；否则优先用目标组合悬浮默认价
  const defaultNewPrice = useMemo(() => {
    if (!account) return 0;
    const floatPrice = getFloatingDefaultAccountPrice({
      platformType: newPlatType,
      currency: newCurrency,
      product: account.product,
      tier: newTier,
    });
    const sameComboAsOld =
      newPlatType === account.platformType &&
      newCurrency === account.currency &&
      normalizeProductTier(account.tier, account.product) === newTier;
    if (sameComboAsOld) {
      return account.price;
    }
    return floatPrice ?? account.price;
  }, [account, newPlatType, newCurrency, newTier]);

  if (!account) return null;

  const prodMeta = PRODUCT_CATALOG[account.product];
  const oldPlatMeta = PLATFORM_CATALOG[account.platformType];
  const newPlatMeta = PLATFORM_CATALOG[newPlatType];
  const oldCurrSymbol = CURRENCY_CATALOG[account.currency]?.symbol ?? '¥';
  const newCurrSymbol = CURRENCY_CATALOG[newCurrency]?.symbol ?? '¥';

  const effOldPlatAccount = account.platformAccount.trim()
    ? account.platformAccount.trim()
    : fallbackOldPlatAccount.trim();

  const parsedOldRefund =
    oldMode === 'normal'
      ? 0
      : oldRefundText.trim() === ''
      ? oldCalc.suggestedRefund
      : Number(oldRefundText);
  const validOldRefund =
    !Number.isNaN(parsedOldRefund) && parsedOldRefund >= 0
      ? Number(parsedOldRefund.toFixed(2))
      : 0;

  const oldNetCardExpenseAfter = Math.max(
    0,
    Number((oldCashPaid - validOldRefund).toFixed(2))
  );

  const parsedNewPrice =
    newPriceText.trim() === '' ? defaultNewPrice : Number(newPriceText);
  const validNewPrice =
    !Number.isNaN(parsedNewPrice) && parsedNewPrice >= 0
      ? Number(parsedNewPrice.toFixed(2))
      : 0;

  // 新平台账号可用退回余额（若同平台号同币种且旧单退回平台余额池，自动叠加本次刚退回金额）
  const cleanNewPlat = newPlatAccount.trim();
  const baseNewPlatCredit = cleanNewPlat
    ? getAvailablePlatformCredit(newPlatType, cleanNewPlat, newCurrency)
    : 0;
  const isSamePlatPool =
    oldMode === 'early' &&
    refundDestination === 'platform_balance' &&
    validOldRefund > 0 &&
    cleanNewPlat !== '' &&
    effOldPlatAccount !== '' &&
    newPlatType === account.platformType &&
    cleanNewPlat.toLowerCase() === effOldPlatAccount.toLowerCase() &&
    newCurrency === account.currency;

  const totalAvailNewCredit = Number(
    (baseNewPlatCredit + (isSamePlatPool ? validOldRefund : 0)).toFixed(2)
  );
  const maxNewDeductible = Number(
    Math.min(validNewPrice, totalAvailNewCredit).toFixed(2)
  );

  const parsedCustomNewCredit =
    customNewCreditText.trim() === ''
      ? maxNewDeductible
      : Number(customNewCreditText);
  const effectiveNewCreditUsed =
    !useNewCredit || totalAvailNewCredit <= 0
      ? 0
      : !Number.isNaN(parsedCustomNewCredit) && parsedCustomNewCredit >= 0
      ? Number(Math.min(maxNewDeductible, parsedCustomNewCredit).toFixed(2))
      : 0;
  const newRechargeExpense = Math.max(
    0,
    Number((validNewPrice - effectiveNewCreditUsed).toFixed(2))
  );

  const handleChangeRebindDate = (nextDate: string) => {
    setRebindDate(nextDate);
    if (!manualRenewalEdited) {
      setNewRenewalDate(addMonthsToDateString(nextDate, months));
    }
    setErrorMsg('');
  };

  const handleSwitchNewPlatformType = (nextType: PaymentPlatform) => {
    triggerSelectionHaptic();
    setNewPlatType(nextType);
    const sameTypePlatforms = platformSummaries.filter(
      (p) => p.platformType === nextType
    );
    const nextPlatAcc =
      nextType === account.platformType && account.platformAccount.trim()
        ? account.platformAccount.trim()
        : sameTypePlatforms[0]?.platformAccount ?? '';
    setNewPlatAccount(nextPlatAcc);
    setNewPlatMode(nextPlatAcc ? 'existing' : 'new');

    const defs = inferPlatformDefaults(nextType, nextPlatAcc);
    const nextCurr: CurrencyCode =
      nextType === account.platformType
        ? account.currency
        : defs.inferredCurrency ?? (nextType === 'google_play' ? 'BOB' : 'TRY');
    setNewCurrency(nextCurr);
    setNewPaymentCard(nextType === 'google_play' ? defs.inferredCard : '');
    setNewPriceText('');

    if (!creditToggleTouched) {
      const targetAvail = nextPlatAcc
        ? getAvailablePlatformCredit(nextType, nextPlatAcc, nextCurr)
        : 0;
      const samePool =
        oldMode === 'early' &&
        refundDestination === 'platform_balance' &&
        nextType === account.platformType &&
        nextPlatAcc.toLowerCase() === effOldPlatAccount.toLowerCase() &&
        nextCurr === account.currency;
      setUseNewCredit(targetAvail > 0 || samePool);
    }
    setErrorMsg('');
  };

  const handleSelectPlatformAccount = (val: string) => {
    if (val === NEW_PLATFORM_ACCOUNT_KEY) {
      setNewPlatMode('new');
      setNewPlatAccount('');
      return;
    }
    setNewPlatMode('existing');
    setNewPlatAccount(val);
    const defs = inferPlatformDefaults(newPlatType, val);
    if (defs.inferredCurrency && val.toLowerCase() !== account.platformAccount.trim().toLowerCase()) {
      setNewCurrency(defs.inferredCurrency);
      setNewPriceText('');
    }
    if (newPlatType === 'google_play' && defs.inferredCard) {
      setNewPaymentCard(defs.inferredCard);
    }
    if (!creditToggleTouched) {
      const checkCurr =
        defs.inferredCurrency &&
        val.toLowerCase() !== account.platformAccount.trim().toLowerCase()
          ? defs.inferredCurrency
          : newCurrency;
      const avail = getAvailablePlatformCredit(newPlatType, val, checkCurr);
      const samePool =
        oldMode === 'early' &&
        refundDestination === 'platform_balance' &&
        newPlatType === account.platformType &&
        val.toLowerCase() === effOldPlatAccount.toLowerCase() &&
        checkCurr === account.currency;
      setUseNewCredit(avail > 0 || samePool);
    }
    setErrorMsg('');
  };

  const handleSelectMonths = (m: number) => {
    triggerSelectionHaptic();
    setMonths(m);
    setNewRenewalDate(addMonthsToDateString(rebindDate, m));
    setManualRenewalEdited(false);
    setErrorMsg('');
  };

  const handleSubmit = async () => {
    if (!isValidDateString(rebindDate)) {
      setErrorMsg('请选择有效的退订/重订起算日期');
      return;
    }
    if (!isValidDateString(newRenewalDate)) {
      setErrorMsg('请选择有效的新订阅到期日期');
      return;
    }
    if (newRenewalDate < rebindDate) {
      setErrorMsg('新订阅到期日不能早于重订起算日');
      return;
    }

    if (oldMode === 'early') {
      if (Number.isNaN(parsedOldRefund) || parsedOldRefund < 0) {
        setErrorMsg('请输入有效的旧订阅退回金额（无退款请填 0）');
        return;
      }
      if (
        refundDestination === 'platform_balance' &&
        validOldRefund > 0 &&
        !effOldPlatAccount
      ) {
        setErrorMsg('退回平台余额池时，请补填接收退余的原平台账号');
        return;
      }
    }

    if (!cleanNewPlat) {
      setErrorMsg(`请填写或选择新订阅绑定的 ${newPlatMeta.shortLabel} 平台账号`);
      return;
    }
    if (!newTier.trim()) {
      setErrorMsg('请输入有效的新订阅档位名称');
      return;
    }
    if (Number.isNaN(parsedNewPrice) || parsedNewPrice < 0) {
      setErrorMsg('请输入有效的新订阅成本价格');
      return;
    }
    if (useNewCredit && customNewCreditText.trim() !== '') {
      const cVal = Number(customNewCreditText);
      if (Number.isNaN(cVal) || cVal < 0) {
        setErrorMsg('请输入有效的平台退余抵扣金额');
        return;
      }
      if (cVal > maxNewDeductible + 0.001) {
        setErrorMsg(
          `抵扣金额不能超过可用上限 ${formatMoney(maxNewDeductible, newCurrency)}`
        );
        return;
      }
    }

    triggerImpactHaptic();
    await resubscribeAccount({
      accountId: account.id,
      rebindDate,
      oldSettlementMode: oldMode,
      refundDestination,
      oldRefundAmount: oldMode === 'early' ? validOldRefund : 0,
      oldOverridePlatformType: account.platformType,
      oldOverridePlatformAccount: effOldPlatAccount,
      newPlatformType: newPlatType,
      newPlatformAccount: cleanNewPlat,
      newPaymentCard:
        newPlatType === 'google_play' ? newPaymentCard.trim() : undefined,
      newSubscriptionChannel: newChannel,
      newTier: newTier.trim(),
      newPrice: validNewPrice,
      newCurrency,
      newRenewalDate,
      newPlatformCreditUsed: effectiveNewCreditUsed,
    });
    onClose();
  };

  const presetTiers = prodMeta.presetTiers;

  return (
    <SwipeableBottomSheet
      visible={visible}
      onClose={onClose}
      maxHeightPct="93%"
      header={
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              <Ionicons name="repeat" size={20} color="#4F46E5" />
              <Text style={styles.title}>原位退订重订（车上客户保留）</Text>
            </View>
            <Text numberOfLines={1} style={styles.subtitle}>
              {account.alias || account.accountEmail} · {prodMeta.name}{' '}
              {account.tier} · 在车 {totalOnCarCustomers} 项不变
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
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
      >
        {/* 顶部：在车客户保留 + Gemini Colab/Flow 点数规则说明 */}
        <View style={styles.keepCarBanner}>
          <View style={styles.keepCarHeader}>
            <Ionicons name="shield-checkmark" size={15.5} color="#4338CA" />
            <Text style={styles.keepCarTitle}>
              在车 {totalOnCarCustomers} 项客户原位保留 · 1次剩余退款 + 1次新开订阅
            </Text>
          </View>
          {geminiCycleResetNotes ? (
            <View style={styles.pointsRulesList}>
              <Text style={styles.pointsRuleItem}>
                • <Text style={styles.pointsBold}>Colab</Text>：旧期存续{' '}
                {geminiCycleResetNotes.usedDays}/{geminiCycleResetNotes.cycleDays}{' '}
                天（约保留 {geminiCycleResetNotes.keepRatioPct}% 额度，用超则为
                0），重开后<Text style={styles.pointsBold}>累加新 1 个月点数</Text>
                （各享 3 个月有效期）
              </Text>
              <Text style={styles.pointsRuleItem}>
                • <Text style={styles.pointsBold}>Flow</Text>：清除旧周期剩余点数，重开后
                <Text style={styles.pointsBold}>重置发放新 1 个月点数</Text>
                （有效期 1 个月至 {newRenewalDate}）
              </Text>
              {geminiCycleResetNotes.reopenedVacancyNames.length > 0 && (
                <Text style={styles.pointsVacancyRecover}>
                  ✓ 当前无客占用的{' '}
                  {geminiCycleResetNotes.reopenedVacancyNames.join(' / ')}{' '}
                  将自动解除「旧期已售完」标记并恢复待售空位提醒
                </Text>
              )}
            </View>
          ) : (
            <Text style={styles.pointsRuleItem}>
              车上所有客户续费日期与收款账单保持不变，仅结算旧订阅成本并开启新一期订阅账单。
            </Text>
          )}
        </View>

        {/* 退订并重订发生日期 */}
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>
            退订并重开日期（旧单截止结算日 = 新单起算日）
          </Text>
          <DatePickerField
            value={rebindDate}
            onChange={handleChangeRebindDate}
            accentColor="#4F46E5"
            mode="event"
            customBadge={
              oldCalc.remainingDays > 0
                ? {
                    label: `旧单剩${oldCalc.remainingDays}天`,
                    textColor: '#B45309',
                    bgColor: '#FEF3C7',
                    borderColor: '#FDE68A',
                  }
                : {
                    label: '旧单已到期',
                    textColor: '#64748B',
                    bgColor: '#F1F5F9',
                    borderColor: '#E2E8F0',
                  }
            }
          />
        </View>

        {/* ================= 一、旧订阅退订结算 ================= */}
        <View style={styles.sectionBoxAmber}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionBadgeAmber}>
              <Text style={styles.sectionBadgeAmberText}>第 1 步</Text>
            </View>
            <Text style={styles.sectionTitleAmber}>原订阅退订与剩余退款</Text>
          </View>

          <SlidingSegmentedBar<'early' | 'normal'>
            value={oldMode}
            onChange={(next) => {
              setOldMode(next);
              setOldRefundText('');
              setErrorMsg('');
            }}
            accentColor={oldMode === 'early' ? '#D97706' : '#059669'}
            options={[
              {
                value: 'early',
                label: '中途退订(有剩余退款)',
                iconName: 'arrow-undo-circle-outline',
              },
              {
                value: 'normal',
                label: '无退款直接完结旧单',
                iconName: 'checkmark-done-circle-outline',
              },
            ]}
          />

          {oldMode === 'early' ? (
            <>
              <View style={styles.fieldGroup}>
                <Text style={styles.subFieldLabel}>退款去向</Text>
                <SlidingSegmentedBar<ExpenseRefundDestination>
                  value={refundDestination}
                  onChange={(dest) => {
                    setRefundDestination(dest);
                    if (!creditToggleTouched) {
                      const willPool =
                        dest === 'platform_balance' &&
                        newPlatType === account.platformType &&
                        cleanNewPlat.toLowerCase() ===
                          effOldPlatAccount.toLowerCase() &&
                        newCurrency === account.currency;
                      setUseNewCredit(baseNewPlatCredit > 0 || willPool);
                    }
                    setErrorMsg('');
                  }}
                  accentColor={
                    refundDestination === 'platform_balance'
                      ? '#D97706'
                      : '#0284C7'
                  }
                  options={[
                    {
                      value: 'platform_balance',
                      label: '退回平台余额池',
                      iconName: 'wallet-outline',
                    },
                    {
                      value: 'payment_card',
                      label: '退回付款信用卡',
                      iconName: 'card-outline',
                    },
                  ]}
                />
              </View>

              <View style={styles.oldSummaryRows}>
                <View style={styles.kvLine}>
                  <Text style={styles.kvKey}>原订阅平台与账面价</Text>
                  <View style={styles.inlineLogoVal}>
                    <Image
                      source={oldPlatMeta.logo}
                      style={styles.tinyLogo}
                      resizeMode="contain"
                    />
                    <Text numberOfLines={1} style={styles.kvVal}>
                      {formatMoney(baseOldPrice, account.currency)} · 原到期{' '}
                      {account.renewalDate}
                    </Text>
                  </View>
                </View>

                <View style={styles.kvLine}>
                  <Text style={styles.kvKey}>按剩余天数折算</Text>
                  <Text style={styles.amberHighlightText}>
                    剩 {oldCalc.remainingDays}/{oldCalc.cycleDays} 天 · 建议退{' '}
                    {formatMoney(oldCalc.suggestedRefund, account.currency)}
                  </Text>
                </View>
              </View>

              {refundDestination === 'platform_balance' &&
              !account.platformAccount.trim() ? (
                <View style={styles.fieldGroup}>
                  <Text style={styles.subFieldLabel}>
                    补填接收退回余额的 {oldPlatMeta.shortLabel} 平台账号 *
                  </Text>
                  <TextInput
                    value={fallbackOldPlatAccount}
                    onChangeText={setFallbackOldPlatAccount}
                    placeholder={oldPlatMeta.accountHint}
                    placeholderTextColor={THEME.textMuted}
                    autoCapitalize="none"
                    style={styles.whiteInput}
                  />
                </View>
              ) : null}

              <View style={styles.fieldGroup}>
                <View style={styles.kvLine}>
                  <Text style={styles.subFieldLabel}>
                    {refundDestination === 'platform_balance'
                      ? `退回「${effOldPlatAccount || oldPlatMeta.shortLabel}」余额 (${account.currency})`
                      : `退回信用卡${account.paymentCard ? ` (💳${account.paymentCard})` : ''}金额 (${account.currency})`}
                  </Text>
                  <Text style={styles.suggestHint}>
                    建议 {oldCurrSymbol}
                    {oldCalc.suggestedRefund}
                  </Text>
                </View>
                <View style={styles.moneyInputWrapAmber}>
                  <Text style={styles.moneyPrefixAmber}>+{oldCurrSymbol}</Text>
                  <TextInput
                    value={oldRefundText}
                    onChangeText={(txt) => {
                      setOldRefundText(txt);
                      setErrorMsg('');
                    }}
                    keyboardType="decimal-pad"
                    placeholder={`${oldCalc.suggestedRefund}`}
                    placeholderTextColor="#94A3B8"
                    style={styles.moneyInput}
                  />
                  {oldRefundText.trim() === '' ? (
                    <View style={styles.autoBadgeAmber}>
                      <Text style={styles.autoBadgeAmberText}>自动折算</Text>
                    </View>
                  ) : (
                    <Pressable
                      hitSlop={8}
                      onPress={() => setOldRefundText('')}
                    >
                      <Ionicons
                        name="close-circle"
                        size={16}
                        color={THEME.textMuted}
                      />
                    </Pressable>
                  )}
                </View>
                <Text style={styles.destRuleHint}>
                  {refundDestination === 'platform_balance'
                    ? '口径：原支出保留实付不变，退款转入该平台余额池；若下方新订阅同平台同币种可当场直接抵扣。'
                    : `口径：直接退回付款卡，不进平台余额池；旧支出单实付净额冲减为 -${formatMoney(oldNetCardExpenseAfter, account.currency)}。`}
                </Text>
              </View>
            </>
          ) : (
            <Text style={styles.destRuleHint}>
              旧订阅当期账单将按 {rebindDate} 无退款完结（已完结），不产生退余或退卡记录。
            </Text>
          )}
        </View>

        {/* ================= 二、新订阅重开配置 ================= */}
        <View style={styles.sectionBoxIndigo}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionBadgeIndigo}>
              <Text style={styles.sectionBadgeIndigoText}>第 2 步</Text>
            </View>
            <Text style={styles.sectionTitleIndigo}>
              新订阅重开配置（可原平台或换平台/改价）
            </Text>
          </View>

          {/* 扣款平台切换 */}
          <View style={styles.fieldGroup}>
            <Text style={styles.subFieldLabel}>新订阅扣款平台</Text>
            <View style={styles.platSwitchRow}>
              {(['apple_id', 'google_play'] as PaymentPlatform[]).map((pt) => {
                const pm = PLATFORM_CATALOG[pt];
                const active = newPlatType === pt;
                return (
                  <Pressable
                    key={pt}
                    onPress={() => handleSwitchNewPlatformType(pt)}
                    style={[
                      styles.platChoiceBtn,
                      active && {
                        backgroundColor: pm.bg,
                        borderColor: pm.tint,
                      },
                    ]}
                  >
                    <Image
                      source={pm.logo}
                      style={styles.platChoiceLogo}
                      resizeMode="contain"
                    />
                    <Text
                      style={[
                        styles.platChoiceText,
                        active && { color: pm.tint, fontWeight: '800' },
                      ]}
                    >
                      {pm.shortLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* 平台账号选择或新建 */}
          <View style={styles.fieldGroup}>
            <View style={styles.kvLine}>
              <Text style={styles.subFieldLabel}>
                绑定 {newPlatMeta.shortLabel} 平台账号 *
              </Text>
              {platformSummaries.some((p) => p.platformType === newPlatType) && (
                <Pressable
                  hitSlop={6}
                  onPress={() => {
                    triggerSelectionHaptic();
                    setNewPlatMode((m) => (m === 'existing' ? 'new' : 'existing'));
                  }}
                >
                  <Text style={styles.switchModeLink}>
                    {newPlatMode === 'existing' ? '+ 手填新平台号' : '选已有平台号'}
                  </Text>
                </Pressable>
              )}
            </View>

            {newPlatMode === 'existing' &&
            platformSummaries.some((p) => p.platformType === newPlatType) ? (
              <DropdownSelect<string>
                value={newPlatAccount}
                options={platformAccountOptions}
                onChange={handleSelectPlatformAccount}
                placeholder={`选择 ${newPlatMeta.shortLabel} 账号`}
                searchable
                searchPlaceholder="搜索平台账号..."
                menuTitle={`选择 ${newPlatMeta.shortLabel} 平台账号`}
              />
            ) : (
              <TextInput
                value={newPlatAccount}
                onChangeText={(txt) => {
                  setNewPlatAccount(txt);
                  setErrorMsg('');
                }}
                placeholder={newPlatMeta.accountHint}
                placeholderTextColor={THEME.textMuted}
                autoCapitalize="none"
                style={styles.whiteInput}
              />
            )}
          </View>

          {/* Google Play 专属付款信用卡 */}
          {newPlatType === 'google_play' && (
            <View style={styles.fieldGroup}>
              <Text style={styles.subFieldLabel}>
                付款信用卡（选填，便于追踪退卡与扣款归属）
              </Text>
              <TextInput
                value={newPaymentCard}
                onChangeText={setNewPaymentCard}
                placeholder="例如：招行 Visa 4242 / 中行万事达"
                placeholderTextColor={THEME.textMuted}
                style={styles.whiteInput}
              />
              {savedPaymentCards.length > 0 && (
                <View style={styles.quickPillsWrap}>
                  {savedPaymentCards.slice(0, 5).map((card) => {
                    const selected = newPaymentCard.trim() === card;
                    return (
                      <Pressable
                        key={card}
                        onPress={() => {
                          triggerSelectionHaptic();
                          setNewPaymentCard(selected ? '' : card);
                        }}
                        style={[
                          styles.cardQuickChip,
                          selected && styles.cardQuickChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.cardQuickChipText,
                            selected && styles.cardQuickChipTextActive,
                          ]}
                        >
                          💳 {card}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {/* 订阅途径 */}
          {account.product === 'gemini' && (
            <View style={styles.fieldGroup}>
              <Text style={styles.subFieldLabel}>新订阅途径</Text>
              <DropdownSelect<SubscriptionChannel>
                value={newChannel}
                options={channelOptions}
                onChange={(ch) => {
                  setNewChannel(ch);
                  setErrorMsg('');
                }}
                menuTitle="选择新订阅官方途径"
              />
            </View>
          )}

          {/* 产品档位 */}
          <View style={styles.fieldGroup}>
            <Text style={styles.subFieldLabel}>产品档位</Text>
            <View style={styles.quickPillsWrap}>
              {presetTiers.map((t) => {
                const selected = !isCustomTier && newTier === t;
                return (
                  <Pressable
                    key={t}
                    onPress={() => {
                      triggerSelectionHaptic();
                      setIsCustomTier(false);
                      setNewTier(t);
                      setNewPriceText('');
                    }}
                    style={[
                      styles.tierChip,
                      selected && {
                        backgroundColor: prodMeta.accentSoft,
                        borderColor: prodMeta.accent,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.tierChipText,
                        selected && {
                          color: prodMeta.accent,
                          fontWeight: '800',
                        },
                      ]}
                    >
                      {t}
                    </Text>
                  </Pressable>
                );
              })}
              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  setIsCustomTier(true);
                  if (presetTiers.includes(newTier)) {
                    setNewTier('');
                  }
                }}
                style={[
                  styles.tierChip,
                  isCustomTier && {
                    backgroundColor: prodMeta.accentSoft,
                    borderColor: prodMeta.accent,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.tierChipText,
                    isCustomTier && {
                      color: prodMeta.accent,
                      fontWeight: '800',
                    },
                  ]}
                >
                  {CUSTOM_TIER_KEY ? '自定义' : '自定义'}
                </Text>
              </Pressable>
            </View>
            {isCustomTier && (
              <TextInput
                value={newTier}
                onChangeText={setNewTier}
                placeholder="输入自定义档位名称"
                placeholderTextColor={THEME.textMuted}
                style={styles.whiteInput}
              />
            )}
          </View>

          {/* 新币种与新订阅价格 */}
          <View style={styles.priceCurrencyRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.subFieldLabel}>充值币种</Text>
              <DropdownSelect<CurrencyCode>
                value={newCurrency}
                options={currencyOptions}
                onChange={(c) => {
                  setNewCurrency(c);
                  setNewPriceText('');
                }}
                menuTitle="选择新订阅币种"
              />
            </View>
            <View style={{ flex: 1.15 }}>
              <Text style={styles.subFieldLabel}>
                新订阅价格（留空用 {newCurrSymbol}
                {defaultNewPrice}）
              </Text>
              <View style={styles.priceInputBox}>
                <Text style={styles.pricePrefix}>{newCurrSymbol}</Text>
                <TextInput
                  value={newPriceText}
                  onChangeText={(txt) => {
                    setNewPriceText(txt);
                    setErrorMsg('');
                  }}
                  keyboardType="decimal-pad"
                  placeholder={`${defaultNewPrice}`}
                  placeholderTextColor="#94A3B8"
                  style={styles.moneyInput}
                />
              </View>
            </View>
          </View>

          {/* 新订阅周期与到期日 */}
          <View style={styles.fieldGroup}>
            <Text style={styles.subFieldLabel}>新订阅周期与下次续费到期日</Text>
            <View style={styles.monthsRow}>
              {[1, 2, 3].map((m) => {
                const selected = !manualRenewalEdited && months === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => handleSelectMonths(m)}
                    style={[
                      styles.monthChip,
                      selected && {
                        backgroundColor: prodMeta.accentSoft,
                        borderColor: prodMeta.accent,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.monthChipText,
                        selected && {
                          color: prodMeta.accent,
                          fontWeight: '800',
                        },
                      ]}
                    >
                      +{m} 个月
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <DatePickerField
              value={newRenewalDate}
              onChange={(d) => {
                setNewRenewalDate(d);
                setManualRenewalEdited(true);
                setErrorMsg('');
              }}
              accentColor={prodMeta.accent}
            />
          </View>

          {/* 平台退回余额联动抵扣面板 */}
          {totalAvailNewCredit > 0 && (
            <View
              style={[
                styles.creditPoolCard,
                useNewCredit && styles.creditPoolCardActive,
              ]}
            >
              <View style={styles.creditPoolHeader}>
                <View style={styles.platInfoRow}>
                  <Image
                    source={newPlatMeta.logo}
                    style={styles.platChoiceLogo}
                    resizeMode="contain"
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.creditTitle}>
                      使用平台退回余额当场抵扣
                    </Text>
                    <Text style={styles.creditSub}>
                      可用 {formatMoney(totalAvailNewCredit, newCurrency)}
                      {isSamePlatPool
                        ? `（含本次刚退回 +${formatMoney(validOldRefund, account.currency)}）`
                        : ''}
                    </Text>
                  </View>
                </View>
                <Switch
                  value={useNewCredit}
                  onValueChange={(next) => {
                    triggerSelectionHaptic();
                    setUseNewCredit(next);
                    setCreditToggleTouched(true);
                    setErrorMsg('');
                  }}
                />
              </View>

              {useNewCredit && (
                <View style={styles.fieldGroup}>
                  <View style={styles.kvLine}>
                    <Text style={styles.creditInputLabel}>
                      本次抵扣金额 ({newCurrency})
                    </Text>
                    <Text style={styles.creditMaxHint}>
                      最多可抵 {formatMoney(maxNewDeductible, newCurrency)}
                    </Text>
                  </View>
                  <View style={styles.creditInputWrap}>
                    <Text style={styles.creditCurrPrefix}>{newCurrSymbol}</Text>
                    <TextInput
                      value={customNewCreditText}
                      onChangeText={(txt) => {
                        setCustomNewCreditText(txt);
                        setErrorMsg('');
                      }}
                      keyboardType="decimal-pad"
                      placeholder={`${maxNewDeductible}`}
                      placeholderTextColor="#64748B"
                      style={styles.moneyInput}
                    />
                    {customNewCreditText.trim() === '' ? (
                      <View style={styles.autoTagGreen}>
                        <Text style={styles.autoTagGreenText}>自动抵满</Text>
                      </View>
                    ) : (
                      <Pressable
                        hitSlop={8}
                        onPress={() => setCustomNewCreditText('')}
                      >
                        <Ionicons
                          name="close-circle"
                          size={16}
                          color={THEME.textMuted}
                        />
                      </Pressable>
                    )}
                  </View>
                </View>
              )}
            </View>
          )}
        </View>

        {/* ================= 三、账本联动记账预览 ================= */}
        <View style={styles.previewCard}>
          <Text style={styles.previewHeaderTitle}>本次账本记账预览</Text>

          <View style={styles.kvLine}>
            <Text style={styles.kvKey}>① 旧订阅结转</Text>
            <Text style={styles.kvVal}>
              {oldMode === 'normal' || validOldRefund <= 0
                ? '无退款完结'
                : refundDestination === 'platform_balance'
                ? `退入平台池 +${formatMoney(validOldRefund, account.currency)}`
                : `退回信用卡 +${formatMoney(validOldRefund, account.currency)} (旧单净支 -${formatMoney(oldNetCardExpenseAfter, account.currency)})`}
            </Text>
          </View>

          <View style={styles.kvLine}>
            <Text style={styles.kvKey}>② 新订阅周期</Text>
            <Text style={styles.kvVal}>
              {rebindDate} → {newRenewalDate}
            </Text>
          </View>

          <View style={styles.kvLine}>
            <Text style={styles.kvKey}>新订阅账面总价</Text>
            <Text style={styles.kvVal}>
              {formatMoney(validNewPrice, newCurrency)}
            </Text>
          </View>

          {effectiveNewCreditUsed > 0 && (
            <View style={styles.kvLine}>
              <Text style={styles.kvKey}>平台退余抵扣（不重复计支出）</Text>
              <Text style={[styles.kvVal, { color: '#059669' }]}>
                -{formatMoney(effectiveNewCreditUsed, newCurrency)}
              </Text>
            </View>
          )}

          <View style={styles.divider} />

          <View style={styles.kvLine}>
            <View style={{ flex: 1 }}>
              <Text style={styles.netTitle}>新订阅记入总账新充支出</Text>
              <Text style={styles.netSubHint}>
                车上 {totalOnCarCustomers} 项客户保留在原车不产生额外流水
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.netExpenseValue}>
                -{formatMoney(newRechargeExpense, newCurrency)}
              </Text>
              {newCurrency !== 'CNY' && (
                <Text style={styles.rmbSubText}>
                  {formatMoney(newRechargeExpense, newCurrency, {
                    ...currencySettings,
                    displayInCNY: true,
                  })}
                </Text>
              )}
            </View>
          </View>
        </View>

        {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

        <Pressable
          onPress={handleSubmit}
          style={[styles.confirmBtn, { backgroundColor: '#4F46E5' }]}
        >
          <Ionicons name="repeat" size={18} color="#FFFFFF" />
          <Text style={styles.confirmBtnText}>
            确认退订重订 · 新单记支出 -
            {formatMoney(newRechargeExpense, newCurrency)}
          </Text>
        </Pressable>
      </ScrollView>
    </SwipeableBottomSheet>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  title: {
    fontSize: 16.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: THEME.textSecondary,
    marginTop: 2,
  },
  body: {
    paddingVertical: 13,
    gap: 13,
  },
  keepCarBanner: {
    backgroundColor: '#EEF2FF',
    borderRadius: 13,
    padding: 11.5,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    gap: 6,
  },
  keepCarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  keepCarTitle: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '800',
    color: '#3730A3',
  },
  pointsRulesList: {
    gap: 4,
  },
  pointsRuleItem: {
    fontSize: 11.5,
    lineHeight: 16.5,
    color: '#4338CA',
  },
  pointsBold: {
    fontWeight: '800',
    color: '#312E81',
  },
  pointsVacancyRecover: {
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '700',
    color: '#047857',
    marginTop: 2,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  subFieldLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#475569',
  },
  sectionBoxAmber: {
    backgroundColor: '#FFFBEB',
    borderRadius: 15,
    padding: 12.5,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 11,
  },
  sectionBoxIndigo: {
    backgroundColor: '#F8FAFC',
    borderRadius: 15,
    padding: 12.5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 11,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  sectionBadgeAmber: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 6.5,
    paddingVertical: 2,
    borderRadius: 6,
  },
  sectionBadgeAmberText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#B45309',
  },
  sectionTitleAmber: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#92400E',
  },
  sectionBadgeIndigo: {
    backgroundColor: '#E0E7FF',
    borderWidth: 1,
    borderColor: '#6366F1',
    paddingHorizontal: 6.5,
    paddingVertical: 2,
    borderRadius: 6,
  },
  sectionBadgeIndigoText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#4338CA',
  },
  sectionTitleIndigo: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '800',
    color: '#1E293B',
  },
  oldSummaryRows: {
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    padding: 10,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 6,
  },
  kvLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  kvKey: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  kvVal: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textPrimary,
    flexShrink: 1,
    textAlign: 'right',
  },
  inlineLogoVal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  tinyLogo: {
    width: 15,
    height: 15,
    borderRadius: 3.5,
  },
  amberHighlightText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#B45309',
  },
  suggestHint: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#B45309',
  },
  moneyInputWrapAmber: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#FCD34D',
    paddingHorizontal: 11,
    minHeight: 42,
    gap: 4,
  },
  moneyPrefixAmber: {
    fontSize: 14,
    fontWeight: '800',
    color: '#D97706',
  },
  moneyInput: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '800',
    color: THEME.textPrimary,
    paddingVertical: 8,
  },
  autoBadgeAmber: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  autoBadgeAmberText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#92400E',
  },
  destRuleHint: {
    fontSize: 11,
    lineHeight: 15.5,
    color: '#78350F',
  },
  whiteInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 11,
    paddingVertical: 9.5,
    fontSize: 13.5,
    fontWeight: '600',
    color: THEME.textPrimary,
  },
  platSwitchRow: {
    flexDirection: 'row',
    gap: 8,
  },
  platChoiceBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 9.5,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  platChoiceLogo: {
    width: 19,
    height: 19,
    borderRadius: 4.5,
  },
  platChoiceText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  switchModeLink: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#4F46E5',
  },
  quickPillsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  cardQuickChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  cardQuickChipActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  cardQuickChipText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#475569',
  },
  cardQuickChipTextActive: {
    color: '#047857',
    fontWeight: '800',
  },
  tierChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  tierChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  priceCurrencyRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  priceInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 10,
    minHeight: 42,
    gap: 3,
    marginTop: 6,
  },
  pricePrefix: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#475569',
  },
  monthsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  monthChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
  },
  monthChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  creditPoolCard: {
    backgroundColor: '#F0FDF4',
    borderRadius: 13,
    padding: 11.5,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    gap: 10,
  },
  creditPoolCardActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  creditPoolHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  platInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  creditTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#065F46',
  },
  creditSub: {
    fontSize: 11,
    fontWeight: '600',
    color: '#047857',
    marginTop: 1.5,
  },
  creditInputLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#065F46',
  },
  creditMaxHint: {
    fontSize: 11,
    fontWeight: '700',
    color: '#059669',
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
  creditCurrPrefix: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#059669',
  },
  autoTagGreen: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  autoTagGreenText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#065F46',
  },
  previewCard: {
    backgroundColor: '#FAFBFD',
    borderRadius: 15,
    padding: 13.5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  previewHeaderTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#334155',
    marginBottom: 2,
  },
  divider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 2,
  },
  netTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  netSubHint: {
    fontSize: 11,
    color: THEME.textSecondary,
    marginTop: 2,
  },
  netExpenseValue: {
    fontSize: 17,
    fontWeight: '900',
    color: '#E11D48',
  },
  rmbSubText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textMuted,
    marginTop: 1,
  },
  errorText: {
    color: THEME.danger,
    backgroundColor: THEME.dangerSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    fontSize: 12.5,
    fontWeight: '600',
  },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 13,
    paddingVertical: 13.5,
    paddingHorizontal: 12,
    marginTop: 2,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
    flexShrink: 1,
  },
});
