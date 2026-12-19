import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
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
  CURRENCY_CATALOG,
  CUSTOMER_CURRENCY_OPTIONS,
  PRODUCT_CATALOG,
  SERVICE_CATALOG,
  THEME,
} from '../constants/catalog';
import {
  syncSubtitlePeriodRange,
  useWorkbench,
} from '../state/useWorkbenchStore';
import {
  AccountServiceSlot,
  AIAccount,
  AIProductId,
  CurrencyCode,
  CustomerHistoryRecord,
  CustomerSubscription,
  ExpenseRefundDestination,
  LedgerEntry,
  LedgerEntryType,
  LedgerServiceStatus,
  ServiceType,
} from '../types/models';
import { getCustomerDisplayName } from '../utils/customerIdentity';
import {
  diffDaysBetweenDates,
  formatMoney,
  getEffectiveCustomerRenewalDate,
  inferInitialCycleStartDate,
  isAccountBoundService,
  isValidDateString,
  toDateString,
} from '../utils/formatters';
import {
  SlidingSegmentedBar,
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from './AnimatedPrimitives';
import { DatePickerField } from './DatePickerField';
import { DropdownOption, DropdownSelect } from './DropdownSelect';
import { SwipeableBottomSheet } from './SwipeableBottomSheet';

export type LedgerRecordEditorTarget =
  | { kind: 'ledger'; entry: LedgerEntry }
  | { kind: 'history'; record: CustomerHistoryRecord };

interface LedgerRecordEditorModalProps {
  visible: boolean;
  target: LedgerRecordEditorTarget | null;
  onClose: () => void;
}

const ALL_SERVICE_TYPES: ServiceType[] = [
  'colab',
  'flow',
  'antigravity_family',
  'gemini_app',
  'gpt_rental',
];

export const LedgerRecordEditorModal: React.FC<
  LedgerRecordEditorModalProps
> = ({ visible, target, onClose }) => {
  const {
    accounts,
    ledgerEntries,
    customerHistory,
    currencySettings,
    updateLedgerEntry,
    updateCustomerHistoryRecord,
    deleteCustomerHistoryRecord,
  } = useWorkbench();

  const todayStr = toDateString(new Date());

  // 表单状态
  const [entryType, setEntryType] = useState<LedgerEntryType>('income');
  const [startDate, setStartDate] = useState(todayStr);
  const [hasEndDate, setHasEndDate] = useState(true);
  const [endDate, setEndDate] = useState(todayStr);

  const [settlementMode, setSettlementMode] = useState<'normal' | 'early'>(
    'normal'
  );
  const [origAmountText, setOrigAmountText] = useState('');
  const [refundAmountText, setRefundAmountText] = useState('');
  const [refundDate, setRefundDate] = useState(todayStr);
  const [creditUsedText, setCreditUsedText] = useState('');
  const [expRefundDest, setExpRefundDest] =
    useState<ExpenseRefundDestination>('platform_balance');
  const [platRefundText, setPlatRefundText] = useState('');
  const [platRefundDate, setPlatRefundDate] = useState(todayStr);
  const [currency, setCurrency] = useState<CurrencyCode>('CNY');

  const [productChoice, setProductChoice] = useState<'none' | AIProductId>(
    'none'
  );
  const [serviceChoice, setServiceChoice] = useState<'none' | ServiceType>(
    'none'
  );

  const [titleText, setTitleText] = useState('');
  const [subtitleText, setSubtitleText] = useState('');
  const [subtitleTouched, setSubtitleTouched] = useState(false);
  const [customerNote, setCustomerNote] = useState('');

  const [syncAccountRenewal, setSyncAccountRenewal] = useState(true);
  const [recreateMissingLedger, setRecreateMissingLedger] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [alsoDeleteLinkedLedger, setAlsoDeleteLinkedLedger] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // 解析关联实体上下文
  const contextInfo = useMemo(() => {
    if (!target) return null;

    if (target.kind === 'history') {
      const rec = target.record;
      const linkedLedger = rec.ledgerEntryId
        ? ledgerEntries.find((e) => e.id === rec.ledgerEntryId) ?? null
        : null;
      return {
        mode: 'history' as const,
        isManual: false,
        isCustomerIncome: true,
        isAccountExpense: false,
        isInProgress: false,
        liveAccount: accounts.find((a) => a.id === rec.accountId) ?? null,
        liveService: null as AccountServiceSlot | null,
        liveCustomer: null as CustomerSubscription | null,
        linkedHistory: rec,
        linkedLedger,
      };
    }

    const entry = target.entry;
    const isManual =
      entry.category === 'manual_income' || entry.category === 'manual_expense';
    const isCustomerIncome = entry.type === 'income' && !isManual;
    const isAccountExpense = entry.type === 'expense' && !isManual;

    const liveAccount = entry.accountId
      ? accounts.find((a) => a.id === entry.accountId) ?? null
      : null;

    let liveService: AccountServiceSlot | null = null;
    let liveCustomer: CustomerSubscription | null = null;
    if (isCustomerIncome) {
      for (const acc of accounts) {
        for (const svc of acc.services) {
          const hit = svc.customers.find(
            (c) =>
              c.activeLedgerEntryId === entry.id ||
              (!c.activeLedgerEntryId &&
                entry.serviceStatus === 'in_progress' &&
                c.id === entry.customerId)
          );
          if (hit) {
            liveService = svc;
            liveCustomer = hit;
            break;
          }
        }
        if (liveCustomer) break;
      }
    }

    const linkedHistory = isCustomerIncome
      ? customerHistory.find(
          (h) =>
            h.ledgerEntryId === entry.id ||
            (!h.ledgerEntryId &&
              entry.serviceStatus !== 'in_progress' &&
              entry.customerId &&
              h.originalCustomerId === entry.customerId &&
              customerHistory.filter(
                (x) => x.originalCustomerId === entry.customerId
              ).length === 1)
        ) ?? null
      : null;

    return {
      mode: 'ledger' as const,
      isManual,
      isCustomerIncome,
      isAccountExpense,
      isInProgress: entry.serviceStatus === 'in_progress',
      liveAccount,
      liveService,
      liveCustomer,
      linkedHistory,
      linkedLedger: entry,
    };
  }, [target, accounts, ledgerEntries, customerHistory]);

  // 初始化表单字段
  useEffect(() => {
    if (!visible || !target || !contextInfo) return;
    setErrorMsg('');
    setConfirmDelete(false);
    setSubtitleTouched(false);
    setSyncAccountRenewal(true);
    setRecreateMissingLedger(false);
    setAlsoDeleteLinkedLedger(true);

    if (target.kind === 'history') {
      const rec = target.record;
      const linked = contextInfo.linkedLedger;
      const resolvedStart =
        rec.startDate ||
        linked?.date ||
        inferInitialCycleStartDate({
          startDate: rec.startDate,
          expiryDate: rec.plannedExpiryDate,
          isAccountBound: isAccountBoundService(rec.serviceType),
        });
      const resolvedEnd =
        rec.effectiveEndDate ||
        linked?.periodEndDate ||
        rec.offboardDate ||
        rec.plannedExpiryDate;

      setEntryType('income');
      setStartDate(resolvedStart);
      setHasEndDate(true);
      setEndDate(resolvedEnd);
      setSettlementMode(rec.offboardMode);
      setOrigAmountText(String(rec.originalPrice));
      setRefundAmountText(rec.refundAmount > 0 ? String(rec.refundAmount) : '');
      setRefundDate(linked?.refundDate || resolvedEnd);
      setCurrency(rec.currency);
      setProductChoice(rec.product);
      setServiceChoice(rec.serviceType);
      setCustomerNote(rec.note ?? linked?.customerSnapshot?.note ?? '');
      setTitleText(linked?.title ?? `${rec.name} · 上车收款`);
      setSubtitleText(
        linked?.subtitle ??
          `${SERVICE_CATALOG[rec.serviceType].name} · ${resolvedStart} → ${resolvedEnd} (${rec.accountAlias || rec.accountEmail})`
      );
      return;
    }

    const entry = target.entry;
    setEntryType(entry.type);
    setStartDate(entry.date || todayStr);

    let initEnd = entry.periodEndDate;
    if (!initEnd && contextInfo.liveCustomer && contextInfo.liveService && contextInfo.liveAccount) {
      initEnd = getEffectiveCustomerRenewalDate(
        contextInfo.liveCustomer,
        contextInfo.liveService.type,
        contextInfo.liveAccount.renewalDate
      );
    } else if (!initEnd && contextInfo.linkedHistory) {
      initEnd =
        contextInfo.linkedHistory.effectiveEndDate ||
        contextInfo.linkedHistory.offboardDate;
    }

    if (initEnd && isValidDateString(initEnd)) {
      setHasEndDate(true);
      setEndDate(initEnd);
    } else {
      setHasEndDate(!contextInfo.isManual);
      setEndDate(entry.date || todayStr);
    }

    const hasRefund =
      entry.serviceStatus === 'early_ended' ||
      (entry.type === 'income' && (entry.refundAmount ?? 0) > 0);
    setSettlementMode(hasRefund ? 'early' : 'normal');

    const orig = entry.originalAmount ?? entry.amount;
    setOrigAmountText(String(orig));
    setRefundAmountText(
      (entry.refundAmount ?? 0) > 0 ? String(entry.refundAmount) : ''
    );
    setRefundDate(entry.refundDate || initEnd || entry.date || todayStr);
    setCreditUsedText(
      (entry.platformCreditUsed ?? 0) > 0
        ? String(entry.platformCreditUsed)
        : ''
    );
    const hasCardRef = (entry.cardRefundAmount ?? 0) > 0;
    const hasPlatRef = (entry.platformRefundAmount ?? 0) > 0;
    setExpRefundDest(
      hasCardRef
        ? 'payment_card'
        : hasPlatRef
        ? 'platform_balance'
        : entry.platformType === 'google_play'
        ? 'payment_card'
        : 'platform_balance'
    );
    setPlatRefundText(
      hasCardRef
        ? String(entry.cardRefundAmount)
        : hasPlatRef
        ? String(entry.platformRefundAmount)
        : ''
    );
    setPlatRefundDate(
      entry.cardRefundDate ||
        entry.platformRefundDate ||
        initEnd ||
        entry.date ||
        todayStr
    );
    setCurrency(entry.currency);

    setProductChoice(entry.product ?? 'none');
    setServiceChoice(
      entry.serviceType ?? contextInfo.linkedHistory?.serviceType ?? 'none'
    );
    setTitleText(entry.title);
    setSubtitleText(entry.subtitle ?? '');
    setCustomerNote(
      contextInfo.liveCustomer?.note ??
        entry.customerSnapshot?.note ??
        contextInfo.linkedHistory?.note ??
        ''
    );
  }, [visible, target, contextInfo, todayStr]);

  // 当未手动改动副标题时，日期或项目变化自动同步副标题中的 YYYY-MM-DD → YYYY-MM-DD
  const previewSubtitle = useMemo(() => {
    if (subtitleTouched) return subtitleText;
    if (!hasEndDate || !isValidDateString(startDate) || !isValidDateString(endDate)) {
      return subtitleText;
    }
    const svcName =
      serviceChoice !== 'none' ? SERVICE_CATALOG[serviceChoice].name : undefined;
    const accLabel =
      target?.kind === 'history'
        ? target.record.accountAlias || target.record.accountEmail
        : target?.entry.accountAlias ||
          target?.entry.accountEmail ||
          target?.entry.accountLabel;
    return (
      syncSubtitlePeriodRange(subtitleText, {
        startDate,
        endDate,
        serviceName: svcName,
        accountLabel: accLabel,
      }) ?? ''
    );
  }, [
    subtitleTouched,
    subtitleText,
    hasEndDate,
    startDate,
    endDate,
    serviceChoice,
    target,
  ]);

  const serviceOptions = useMemo<DropdownOption<'none' | ServiceType>[]>(() => {
    const base: DropdownOption<'none' | ServiceType>[] = ALL_SERVICE_TYPES.map(
      (st) => {
        const sm = SERVICE_CATALOG[st];
        const pm = PRODUCT_CATALOG[sm.product];
        return {
          value: st,
          label: sm.name,
          subtitle: `${pm.name} · ${sm.description}`,
          logo: sm.logo ?? pm.logo,
          iconName: sm.iconName,
          iconColor: sm.badgeColor,
          iconBg: sm.badgeBg,
        };
      }
    );
    if (contextInfo?.isManual) {
      return [
        {
          value: 'none',
          label: '不限 / 通用项目',
          subtitle: '不绑定特定 AI 子服务',
          iconName: 'apps-outline',
        },
        ...base,
      ];
    }
    return base;
  }, [contextInfo?.isManual]);

  const currencyOptions = useMemo<DropdownOption<CurrencyCode>[]>(() => {
    const codes =
      entryType === 'income'
        ? CUSTOMER_CURRENCY_OPTIONS
        : ACCOUNT_CURRENCY_OPTIONS;
    return codes.map((c) => {
      const m = CURRENCY_CATALOG[c];
      return {
        value: c,
        label: `${m.symbol} ${m.name}`,
        subtitle: c,
        emoji: m.flag,
      };
    });
  }, [entryType]);

  if (!target || !contextInfo) return null;

  const spanDays =
    hasEndDate && isValidDateString(startDate) && isValidDateString(endDate)
      ? diffDaysBetweenDates(startDate, endDate)
      : null;

  const parsedOrig = Number(origAmountText);
  const safeOrigPreview =
    !Number.isNaN(parsedOrig) && parsedOrig >= 0 ? parsedOrig : 0;
  const parsedRefund =
    settlementMode === 'early' && refundAmountText.trim() !== ''
      ? Number(refundAmountText)
      : 0;
  const safeRefundPreview =
    !Number.isNaN(parsedRefund) && parsedRefund >= 0 ? parsedRefund : 0;
  const netIncomePreview = Math.max(
    0,
    Number((safeOrigPreview - safeRefundPreview).toFixed(2))
  );

  const parsedCredit =
    creditUsedText.trim() !== '' ? Number(creditUsedText) : 0;
  const safeCreditPreview =
    !Number.isNaN(parsedCredit) && parsedCredit > 0
      ? Math.min(safeOrigPreview, parsedCredit)
      : 0;
  const newRechargePreview = Math.max(
    0,
    Number((safeOrigPreview - safeCreditPreview).toFixed(2))
  );

  const isActiveAccountExpense =
    contextInfo.isAccountExpense &&
    contextInfo.liveAccount?.activeLedgerEntryId ===
      (target.kind === 'ledger' ? target.entry.id : '');

  const handleSave = async () => {
    setErrorMsg('');
    if (!isValidDateString(startDate)) {
      setErrorMsg('请选择有效的开始/发生日期');
      return;
    }
    if (hasEndDate && !isValidDateString(endDate)) {
      setErrorMsg('请选择有效的结束/到期日期');
      return;
    }
    if (
      hasEndDate &&
      isValidDateString(startDate) &&
      isValidDateString(endDate) &&
      endDate < startDate
    ) {
      setErrorMsg('结束日期不能早于开始/上车日期');
      return;
    }

    const origNum = Number(origAmountText);
    if (origAmountText.trim() === '' || Number.isNaN(origNum) || origNum < 0) {
      setErrorMsg('请输入有效的金额数字（≥ 0）');
      return;
    }

    if (target.kind === 'history') {
      let refNum = 0;
      if (settlementMode === 'early') {
        refNum =
          refundAmountText.trim() === '' ? 0 : Number(refundAmountText);
        if (Number.isNaN(refNum) || refNum < 0) {
          setErrorMsg('请输入有效的退费金额');
          return;
        }
      }
      const chosenSvc: ServiceType =
        serviceChoice !== 'none' ? serviceChoice : target.record.serviceType;

      triggerImpactHaptic();
      await updateCustomerHistoryRecord(target.record.id, {
        startDate,
        endDate,
        offboardMode: settlementMode,
        originalPrice: origNum,
        refundAmount: settlementMode === 'early' ? refNum : 0,
        currency,
        serviceType: chosenSvc,
        note: customerNote,
        recreateMissingLedger:
          !contextInfo.linkedLedger && recreateMissingLedger,
      });
      onClose();
      return;
    }

    // kind === 'ledger'
    const entry = target.entry;
    if (!titleText.trim()) {
      setErrorMsg('请填写账单标题摘要');
      return;
    }

    let refNum = 0;
    if (entryType === 'income' && settlementMode === 'early') {
      refNum = refundAmountText.trim() === '' ? 0 : Number(refundAmountText);
      if (Number.isNaN(refNum) || refNum < 0) {
        setErrorMsg('请输入有效的退费金额');
        return;
      }
      if (!isValidDateString(refundDate)) {
        setErrorMsg('请选择有效的退费日期');
        return;
      }
    }

    let credNum = 0;
    let expRefNum = 0;
    if (entryType === 'expense') {
      if (creditUsedText.trim() !== '') {
        credNum = Number(creditUsedText);
        if (Number.isNaN(credNum) || credNum < 0) {
          setErrorMsg('请输入有效的余额抵扣金额');
          return;
        }
      }
      if (platRefundText.trim() !== '') {
        expRefNum = Number(platRefundText);
        if (Number.isNaN(expRefNum) || expRefNum < 0) {
          setErrorMsg('请输入有效的退订退款金额');
          return;
        }
      }
    }
    const platRefNum =
      entryType === 'expense' && expRefundDest === 'platform_balance'
        ? expRefNum
        : 0;
    const cardRefNum =
      entryType === 'expense' && expRefundDest === 'payment_card'
        ? expRefNum
        : 0;

    let nextServiceStatus: LedgerServiceStatus | undefined =
      entry.serviceStatus;
    if (!contextInfo.isInProgress && entryType === 'income' && !contextInfo.isManual) {
      nextServiceStatus =
        settlementMode === 'early' && refNum > 0 ? 'early_ended' : 'completed';
    }

    triggerImpactHaptic();
    await updateLedgerEntry(entry.id, {
      type: contextInfo.isManual ? entryType : entry.type,
      serviceStatus: nextServiceStatus,
      date: startDate,
      periodEndDate: hasEndDate ? endDate : undefined,
      originalAmount: origNum,
      refundAmount:
        entryType === 'income'
          ? settlementMode === 'early'
            ? refNum
            : 0
          : undefined,
      refundDate:
        entryType === 'income' && settlementMode === 'early' && refNum > 0
          ? refundDate
          : undefined,
      platformCreditUsed: entryType === 'expense' ? credNum : undefined,
      platformRefundAmount: entryType === 'expense' ? platRefNum : undefined,
      platformRefundDate:
        entryType === 'expense' && platRefNum > 0 ? platRefundDate : undefined,
      cardRefundAmount: entryType === 'expense' ? cardRefNum : undefined,
      cardRefundDate:
        entryType === 'expense' && cardRefNum > 0 ? platRefundDate : undefined,
      currency,
      product:
        productChoice === 'none'
          ? serviceChoice !== 'none'
            ? SERVICE_CATALOG[serviceChoice].product
            : undefined
          : productChoice,
      serviceType: serviceChoice === 'none' ? undefined : serviceChoice,
      title: titleText.trim(),
      subtitle: previewSubtitle.trim() || undefined,
      customerNote: contextInfo.isCustomerIncome ? customerNote : undefined,
      syncActiveAccountRenewal: syncAccountRenewal,
    });
    onClose();
  };

  return (
    <SwipeableBottomSheet
      visible={visible}
      onClose={onClose}
      maxHeightPct="92%"
      header={
        <View style={styles.header}>
          <View style={styles.headerTitleWrap}>
            <View
              style={[
                styles.headerIcon,
                entryType === 'income' ? styles.iconInc : styles.iconExp,
              ]}
            >
              <Ionicons
                name="create-outline"
                size={18}
                color={entryType === 'income' ? '#059669' : '#E11D48'}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle}>
                {target.kind === 'history'
                  ? '修改历史完结记录'
                  : contextInfo.isCustomerIncome
                  ? '修改客户收款账单'
                  : contextInfo.isAccountExpense
                  ? '修改账号成本账单'
                  : '修改手动收支记录'}
              </Text>
              <Text numberOfLines={1} style={styles.headerSub}>
                {target.kind === 'history'
                  ? `${target.record.name} · ${target.record.accountAlias || target.record.accountEmail}`
                  : target.entry.title}
              </Text>
            </View>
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
        {/* 联动状态说明条 */}
        {target.kind === 'history' ? (
          contextInfo.linkedLedger ? (
            <View style={styles.syncBannerGreen}>
              <Ionicons name="sync-circle" size={16} color="#059669" />
              <Text style={styles.syncBannerGreenText}>
                已与收支账本双向联动：修改起止日期、金额或备注将自动同步更新对应账本流水
              </Text>
            </View>
          ) : (
            <View style={styles.syncToggleCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.syncToggleTitle}>
                  同步补入收支账本流水
                </Text>
                <Text style={styles.syncToggleDesc}>
                  该历史记录当前无关联账单，开启后保存时将在账本补建对应完结收款单
                </Text>
              </View>
              <Switch
                value={recreateMissingLedger}
                onValueChange={setRecreateMissingLedger}
              />
            </View>
          )
        ) : contextInfo.liveCustomer ? (
          <View style={styles.syncBannerIndigo}>
            <Ionicons name="sync-circle" size={16} color="#4F46E5" />
            <Text style={styles.syncBannerIndigoText}>
              已关联当前在车客户「
              {getCustomerDisplayName(contextInfo.liveCustomer)}
              」：修改上车日期、金额或备注将同步更新工作台与客户档案
            </Text>
          </View>
        ) : contextInfo.linkedHistory ? (
          <View style={styles.syncBannerGreen}>
            <Ionicons name="sync-circle" size={16} color="#059669" />
            <Text style={styles.syncBannerGreenText}>
              已关联客户档案「{contextInfo.linkedHistory.name}
              」历史完结记录：修改周期日期或金额将双向同步更新
            </Text>
          </View>
        ) : isActiveAccountExpense ? (
          <View style={styles.syncBannerIndigo}>
            <Ionicons name="sync-circle" size={16} color="#4F46E5" />
            <Text style={styles.syncBannerIndigoText}>
              已关联在用 AI 账号「
              {contextInfo.liveAccount?.alias ||
                contextInfo.liveAccount?.accountEmail}
              」：修改总价与币种将同步更新账号信息
            </Text>
          </View>
        ) : null}

        {/* 手动记账：收/支切换 */}
        {contextInfo.isManual && (
          <SlidingSegmentedBar<LedgerEntryType>
            value={entryType}
            onChange={setEntryType}
            accentColor={entryType === 'income' ? '#059669' : '#E11D48'}
            options={[
              {
                value: 'income',
                label: '收入记录',
                iconName: 'add-circle-outline',
              },
              {
                value: 'expense',
                label: '支出记录',
                iconName: 'remove-circle-outline',
              },
            ]}
          />
        )}

        {/* 服务项目归属 */}
        {(contextInfo.isCustomerIncome || contextInfo.isManual) && (
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>
              {contextInfo.isManual
                ? '归属服务项目（选填，便于账本项目筛选）'
                : '所属服务项目'}
            </Text>
            <DropdownSelect<'none' | ServiceType>
              value={serviceChoice}
              options={serviceOptions}
              disabled={Boolean(contextInfo.liveCustomer)}
              menuTitle="选择所属服务项目"
              accentColor="#4F46E5"
              onChange={(val) => {
                setServiceChoice(val);
                if (val !== 'none') {
                  setProductChoice(SERVICE_CATALOG[val].product);
                }
              }}
            />
            {contextInfo.liveCustomer && (
              <Text style={styles.hintText}>
                注：客户当前仍在车服务中，如需更换服务槽位请在工作台使用「平移」
              </Text>
            )}
          </View>
        )}

        {contextInfo.isManual && (
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>归属产品分类</Text>
            <SlidingSegmentedBar<'none' | AIProductId>
              compact
              value={productChoice}
              onChange={setProductChoice}
              options={[
                { value: 'none', label: '通用/不限' },
                { value: 'gemini', label: 'Gemini' },
                { value: 'chatgpt', label: 'ChatGPT' },
              ]}
            />
          </View>
        )}

        {/* 核心：开始日期 → 结束日期 */}
        <View style={styles.periodCard}>
          <View style={styles.periodCardHeader}>
            <View style={styles.periodTitleRow}>
              <Ionicons name="calendar-outline" size={15} color="#0F172A" />
              <Text style={styles.periodCardTitle}>
                {contextInfo.isCustomerIncome
                  ? '服务起止日期（上车时间 → 结束时间）'
                  : contextInfo.isAccountExpense
                  ? '计费周期日期（扣款日 → 到期日）'
                  : '发生与周期日期'}
              </Text>
            </View>
            {spanDays !== null && spanDays >= 0 && (
              <View style={styles.spanBadge}>
                <Text style={styles.spanBadgeText}>共 {spanDays} 天</Text>
              </View>
            )}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>
              {contextInfo.isCustomerIncome
                ? '开始 / 上车日期 *（账本归属日期）'
                : contextInfo.isAccountExpense
                ? '记账 / 开号续费日期 *'
                : '发生 / 开始日期 *'}
            </Text>
            <DatePickerField
              value={startDate}
              onChange={setStartDate}
              accentColor={entryType === 'income' ? '#059669' : '#E11D48'}
              mode="event"
            />
          </View>

          {contextInfo.isManual && !hasEndDate ? (
            <Pressable
              onPress={() => {
                triggerSelectionHaptic();
                setHasEndDate(true);
                setEndDate(startDate);
              }}
              style={styles.enableEndBtn}
            >
              <Ionicons name="add-circle-outline" size={14} color="#4F46E5" />
              <Text style={styles.enableEndText}>
                补充周期结束日期（选填）
              </Text>
            </Pressable>
          ) : (
            <View style={styles.fieldGroup}>
              <View style={styles.labelWithAction}>
                <Text style={styles.label}>
                  {target.kind === 'history' || !contextInfo.isInProgress
                    ? '结束 / 下车截止日期 *'
                    : '本期到期 / 截止日期 *'}
                </Text>
                {contextInfo.isManual && (
                  <Pressable
                    hitSlop={6}
                    onPress={() => {
                      triggerSelectionHaptic();
                      setHasEndDate(false);
                    }}
                  >
                    <Text style={styles.clearLink}>清除结束日期</Text>
                  </Pressable>
                )}
              </View>
              <DatePickerField
                value={endDate}
                onChange={(next) => {
                  setEndDate(next);
                  if (settlementMode === 'early' && refundDate === endDate) {
                    setRefundDate(next);
                  }
                }}
                accentColor="#4F46E5"
                mode={contextInfo.isInProgress ? 'expiry' : 'event'}
              />
              {contextInfo.liveCustomer &&
                contextInfo.liveService &&
                isAccountBoundService(contextInfo.liveService.type) && (
                  <Text style={styles.hintText}>
                    提示：{SERVICE_CATALOG[contextInfo.liveService.type].name}{' '}
                    在车期间默认随所属 AI 账号刷新日 (
                    {contextInfo.liveAccount?.renewalDate}) 到期
                  </Text>
                )}
            </View>
          )}

          {isActiveAccountExpense && (
            <View style={styles.inlineSwitchRow}>
              <Text style={styles.inlineSwitchText}>
                同步将该到期日更新至在用 AI 账号续费日
              </Text>
              <Switch
                value={syncAccountRenewal}
                onValueChange={setSyncAccountRenewal}
              />
            </View>
          )}
        </View>

        {/* 已完结客户单：正常完结 vs 退费下车 */}
        {contextInfo.isCustomerIncome && !contextInfo.isInProgress && (
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>完结结算方式</Text>
            <SlidingSegmentedBar<'normal' | 'early'>
              compact
              value={settlementMode}
              onChange={setSettlementMode}
              accentColor={settlementMode === 'normal' ? '#059669' : '#D97706'}
              options={[
                {
                  value: 'normal',
                  label: '正常完结（无退费）',
                  iconName: 'checkmark-done-circle-outline',
                },
                {
                  value: 'early',
                  label: '退费下车（扣减退费）',
                  iconName: 'calculator-outline',
                },
              ]}
            />
          </View>
        )}

        {/* 金额与币种 */}
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>
            {contextInfo.isCustomerIncome
              ? settlementMode === 'early'
                ? '原收款金额与币种 *'
                : '收款金额与币种 *'
              : contextInfo.isAccountExpense
              ? '本期账面订阅总价与币种 *'
              : '金额与币种 *'}
          </Text>
          <View style={styles.twoCols}>
            <View style={{ flex: 1.15 }}>
              <TextInput
                value={origAmountText}
                onChangeText={setOrigAmountText}
                keyboardType="decimal-pad"
                placeholder="请输入金额"
                placeholderTextColor={THEME.textMuted}
                style={styles.input}
              />
            </View>
            <View style={{ flex: 1 }}>
              <DropdownSelect<CurrencyCode>
                value={currency}
                options={currencyOptions}
                menuTitle="选择币种"
                onChange={setCurrency}
              />
            </View>
          </View>
        </View>

        {/* 客户退费明细（提前下车时） */}
        {contextInfo.isCustomerIncome &&
          !contextInfo.isInProgress &&
          settlementMode === 'early' && (
            <View style={styles.refundCard}>
              <View style={styles.twoCols}>
                <View style={[styles.fieldGroup, { flex: 1 }]}>
                  <Text style={styles.label}>退还客户金额 ({currency})</Text>
                  <TextInput
                    value={refundAmountText}
                    onChangeText={setRefundAmountText}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    placeholderTextColor={THEME.textMuted}
                    style={styles.inputWhite}
                  />
                </View>
                <View style={[styles.fieldGroup, { flex: 1 }]}>
                  <Text style={styles.label}>实际净收预览</Text>
                  <View style={styles.netPreviewBox}>
                    <Text style={styles.netPreviewVal}>
                      +{formatMoney(netIncomePreview, currency, currencySettings)}
                    </Text>
                  </View>
                </View>
              </View>
              {target.kind === 'ledger' && (
                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>退费发生日期</Text>
                  <DatePickerField
                    value={refundDate}
                    onChange={setRefundDate}
                    accentColor="#D97706"
                    mode="event"
                  />
                </View>
              )}
            </View>
          )}

        {/* AI 账号支出专属：退回余额抵扣 / 退回平台余额 */}
        {contextInfo.isAccountExpense &&
          target.kind === 'ledger' &&
          ((target.entry.platformCreditUsed ?? 0) > 0 ||
            creditUsedText.trim() !== '') && (
            <View style={styles.fieldGroup}>
              <View style={styles.labelWithAction}>
                <Text style={styles.label}>
                  平台退回余额抵扣 ({currency})
                </Text>
                <Text style={styles.hintHighlight}>
                  新充实付：
                  {formatMoney(newRechargePreview, currency, currencySettings)}
                </Text>
              </View>
              <TextInput
                value={creditUsedText}
                onChangeText={setCreditUsedText}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={THEME.textMuted}
                style={styles.input}
              />
            </View>
          )}

        {contextInfo.isAccountExpense &&
          target.kind === 'ledger' &&
          ((target.entry.platformRefundAmount ?? 0) > 0 ||
            (target.entry.cardRefundAmount ?? 0) > 0 ||
            target.entry.serviceStatus === 'early_ended' ||
            target.entry.category === 'account_offboard_early' ||
            platRefundText.trim() !== '') && (
            <View style={styles.refundCard}>
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>退订退款去向</Text>
                <SlidingSegmentedBar<ExpenseRefundDestination>
                  value={expRefundDest}
                  onChange={setExpRefundDest}
                  accentColor={
                    expRefundDest === 'platform_balance' ? '#D97706' : '#0284C7'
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
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>
                  {expRefundDest === 'platform_balance'
                    ? `退回平台余额池金额 (${currency})`
                    : `退回付款信用卡金额 (${currency} · 直接冲减实付支出)`}
                </Text>
                <TextInput
                  value={platRefundText}
                  onChangeText={setPlatRefundText}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={THEME.textMuted}
                  style={styles.inputWhite}
                />
              </View>
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>退订退款日期</Text>
                <DatePickerField
                  value={platRefundDate}
                  onChange={setPlatRefundDate}
                  accentColor="#D97706"
                  mode="event"
                />
              </View>
            </View>
          )}

        {/* 客户备注（同步至客户记录） */}
        {contextInfo.isCustomerIncome && (
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>本次服务客户备注（选填，双向同步）</Text>
            <TextInput
              value={customerNote}
              onChangeText={setCustomerNote}
              placeholder="选填，如：老客算力包 / 朋友介绍"
              placeholderTextColor={THEME.textMuted}
              style={styles.input}
            />
          </View>
        )}

        {/* 账单摘要标题与副标题（账本模式下可直接微调） */}
        {target.kind === 'ledger' && (
          <View style={styles.rawFieldsBox}>
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>账单标题摘要 *</Text>
              <TextInput
                value={titleText}
                onChangeText={setTitleText}
                placeholder="账单摘要标题"
                placeholderTextColor={THEME.textMuted}
                style={styles.inputWhite}
              />
            </View>
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                补充说明 / 周期展示（改日期会自动同步）
              </Text>
              <TextInput
                value={previewSubtitle}
                onChangeText={(txt) => {
                  setSubtitleTouched(true);
                  setSubtitleText(txt);
                }}
                placeholder="选填补充说明"
                placeholderTextColor={THEME.textMuted}
                style={styles.inputWhite}
              />
            </View>
          </View>
        )}

        {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

        <Pressable
          onPress={handleSave}
          style={[
            styles.saveBtn,
            {
              backgroundColor: entryType === 'income' ? '#059669' : '#4F46E5',
            },
          ]}
        >
          <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
          <Text style={styles.saveBtnText}>
            {target.kind === 'history' ||
            contextInfo.liveCustomer ||
            contextInfo.linkedHistory
              ? '保存修改（账本与客户档案同步生效）'
              : '保存账单修改'}
          </Text>
        </Pressable>

        {/* 历史完结记录支持删除 */}
        {target.kind === 'history' && (
          <View style={styles.deleteSection}>
            {contextInfo.linkedLedger && (
              <View style={styles.inlineSwitchRow}>
                <Text style={styles.inlineSwitchText}>
                  删除时同步移除关联的账本收款流水
                </Text>
                <Switch
                  value={alsoDeleteLinkedLedger}
                  onValueChange={setAlsoDeleteLinkedLedger}
                />
              </View>
            )}
            <Pressable
              onPress={async () => {
                triggerSelectionHaptic();
                if (!confirmDelete) {
                  setConfirmDelete(true);
                  return;
                }
                await deleteCustomerHistoryRecord(target.record.id, {
                  alsoDeleteLedgerEntry: alsoDeleteLinkedLedger,
                });
                onClose();
              }}
              style={[
                styles.deleteBtn,
                confirmDelete && { backgroundColor: THEME.danger },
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
                  ? '再次点击确认删除此条历史记录'
                  : '删除此条历史完结记录'}
              </Text>
            </Pressable>
          </View>
        )}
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
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
    minWidth: 0,
  },
  headerIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconInc: {
    backgroundColor: '#ECFDF5',
  },
  iconExp: {
    backgroundColor: '#FFF1F2',
  },
  headerTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  headerSub: {
    fontSize: 11.5,
    color: THEME.textSecondary,
    marginTop: 1.5,
  },
  body: {
    paddingVertical: 13,
    gap: 12,
  },
  syncBannerGreen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8.5,
  },
  syncBannerGreenText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#065F46',
    lineHeight: 16.5,
  },
  syncBannerIndigo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8.5,
  },
  syncBannerIndigoText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#3730A3',
    lineHeight: 16.5,
  },
  syncToggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  syncToggleTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  syncToggleDesc: {
    fontSize: 11,
    color: THEME.textSecondary,
    marginTop: 2,
    lineHeight: 15,
  },
  periodCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 11.5,
    gap: 10,
  },
  periodCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  periodTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  periodCardTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  spanBadge: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    paddingHorizontal: 7.5,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  spanBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#4F46E5',
  },
  fieldGroup: {
    gap: 5.5,
  },
  labelWithAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  clearLink: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#E11D48',
  },
  hintText: {
    fontSize: 11,
    color: THEME.textMuted,
    lineHeight: 15.5,
  },
  hintHighlight: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#059669',
  },
  twoCols: {
    flexDirection: 'row',
    gap: 9,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 9.5,
    fontSize: 13.5,
    fontWeight: '600',
    color: THEME.textPrimary,
    minHeight: 42,
  },
  inputWhite: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 9.5,
    fontSize: 13.5,
    fontWeight: '600',
    color: THEME.textPrimary,
    minHeight: 42,
  },
  enableEndBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#C7D2FE',
    borderRadius: 10,
    paddingVertical: 8.5,
  },
  enableEndText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4F46E5',
  },
  inlineSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 2,
  },
  inlineSwitchText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  refundCard: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 13,
    padding: 11,
    gap: 9,
  },
  netPreviewBox: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 11,
    minHeight: 42,
    paddingHorizontal: 11,
    justifyContent: 'center',
  },
  netPreviewVal: {
    fontSize: 14,
    fontWeight: '900',
    color: '#059669',
  },
  rawFieldsBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 13,
    padding: 11,
    gap: 9,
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
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 13,
    paddingVertical: 13.5,
    marginTop: 2,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  deleteSection: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
    gap: 8,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
  },
  deleteBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.danger,
  },
});
