import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  CURRENCY_CATALOG,
  getChannelMeta,
  IoniconName,
  PLATFORM_CATALOG,
  PRODUCT_CATALOG,
  SERVICE_CATALOG,
  THEME,
} from '../constants/catalog';
import {
  AccountOffboardCustomerPlan,
  useWorkbench,
} from '../state/useWorkbenchStore';
import {
  AccountServiceSlot,
  AIAccount,
  CustomerSubscription,
  ExpenseRefundDestination,
  PaymentPlatform,
} from '../types/models';
import { getCustomerDisplayName } from '../utils/customerIdentity';
import {
  calculateCustomerEarlyOffboardRefund,
  calculateEarlyOffboardRefund,
  diffDaysBetweenDates,
  formatMoney,
  getEffectiveCustomerRenewalDate,
  isAccountBoundService,
  isValidDateString,
  parseDateString,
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

interface AccountOffboardModalProps {
  visible: boolean;
  account: AIAccount | null;
  onClose: () => void;
}

type CustPlanChoice =
  | 'batch_transfer'
  | 'per_customer_transfer'
  | 'batch_normal_offboard'
  | 'batch_early_offboard';

const PLAN_OPTIONS: {
  id: CustPlanChoice;
  title: string;
  sub: string;
  icon: IoniconName;
}[] = [
  {
    id: 'batch_transfer',
    title: '一键全员平移',
    sub: '移至同一同产品号',
    icon: 'swap-horizontal-outline',
  },
  {
    id: 'per_customer_transfer',
    title: '逐个平移换车',
    sub: '每人单独选目标号',
    icon: 'git-branch-outline',
  },
  {
    id: 'batch_normal_offboard',
    title: '一并正常下车',
    sub: '完结账单·不退费',
    icon: 'checkmark-done-circle-outline',
  },
  {
    id: 'batch_early_offboard',
    title: '一并退费下车',
    sub: '逐个确认应退金额',
    icon: 'calculator-outline',
  },
];

export const AccountOffboardModal: React.FC<AccountOffboardModalProps> = ({
  visible,
  account,
  onClose,
}) => {
  const {
    accounts,
    ledgerEntries,
    platformSummaries,
    currencySettings,
    getAvailablePlatformCredit,
    offboardAccount,
  } = useWorkbench();

  const [mode, setMode] = useState<'early' | 'normal'>('early');
  const [refundDestination, setRefundDestination] =
    useState<ExpenseRefundDestination>('platform_balance');
  const [offboardDate, setOffboardDate] = useState(toDateString(new Date()));
  const [customPlatRefundText, setCustomPlatRefundText] = useState('');

  // 当原账号未绑平台号时，允许在退出退费时补充选择/输入退入的平台账号
  const [fallbackPlatType, setFallbackPlatType] =
    useState<PaymentPlatform>('apple_id');
  const [fallbackPlatAccount, setFallbackPlatAccount] = useState('');

  // 在车客户安置状态
  const [custPlanChoice, setCustPlanChoice] =
    useState<CustPlanChoice>('batch_transfer');
  const [batchTargetAccId, setBatchTargetAccId] = useState('');
  const [perCustTargetMap, setPerCustTargetMap] = useState<
    Record<string, string>
  >({});
  const [perCustRefundTextMap, setPerCustRefundTextMap] = useState<
    Record<string, string>
  >({});
  const [perCustRefundConfirmed, setPerCustRefundConfirmed] = useState<
    Record<string, boolean>
  >({});
  const [errorMsg, setErrorMsg] = useState('');

  const activeCustomerItems = useMemo(() => {
    if (!account) return [];
    const list: {
      key: string;
      service: AccountServiceSlot;
      customer: CustomerSubscription;
    }[] = [];
    for (const svc of account.services) {
      for (const cust of svc.customers) {
        list.push({
          key: `${svc.id}::${cust.id}`,
          service: svc,
          customer: cust,
        });
      }
    }
    return list;
  }, [account]);

  const sameProductOtherAccounts = useMemo(() => {
    if (!account) return [];
    return accounts
      .filter((a) => a.product === account.product && a.id !== account.id)
      .sort(
        (a, b) =>
          parseDateString(b.renewalDate).getTime() -
          parseDateString(a.renewalDate).getTime()
      );
  }, [accounts, account]);

  useEffect(() => {
    if (!visible || !account) return;
    const todayStr = toDateString(new Date());
    const rem = diffDaysBetweenDates(todayStr, account.renewalDate);
    setMode(rem > 0 ? 'early' : 'normal');
    setRefundDestination(
      account.platformType === 'google_play'
        ? 'payment_card'
        : 'platform_balance'
    );
    setOffboardDate(todayStr);
    setCustomPlatRefundText('');
    setFallbackPlatType(account.platformType);
    setFallbackPlatAccount(account.platformAccount);
    setErrorMsg('');

    const hasTarget = sameProductOtherAccounts.length > 0;
    setCustPlanChoice(
      hasTarget
        ? 'batch_transfer'
        : rem > 0
        ? 'batch_early_offboard'
        : 'batch_normal_offboard'
    );
    const defaultTargetId = sameProductOtherAccounts[0]?.id ?? '';
    setBatchTargetAccId(defaultTargetId);

    const initPerTarget: Record<string, string> = {};
    const initRefundText: Record<string, string> = {};
    const initConfirmed: Record<string, boolean> = {};
    for (const item of activeCustomerItems) {
      initPerTarget[item.key] = defaultTargetId;
      initRefundText[item.key] = '';
      initConfirmed[item.key] = false;
    }
    setPerCustTargetMap(initPerTarget);
    setPerCustRefundTextMap(initRefundText);
    setPerCustRefundConfirmed(initConfirmed);
  }, [visible, account?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 当退出日期变化时，重置未手动锁定的逐客退费确认状态以便重新核对折算值
  const handleChangeOffboardDate = (nextDate: string) => {
    setOffboardDate(nextDate);
    setPerCustRefundConfirmed({});
    setErrorMsg('');
  };

  const existingAccBill = useMemo(() => {
    if (!account?.activeLedgerEntryId) return null;
    return (
      ledgerEntries.find((e) => e.id === account.activeLedgerEntryId) ?? null
    );
  }, [account, ledgerEntries]);

  const baseAccPrice = existingAccBill
    ? existingAccBill.originalAmount ?? existingAccBill.amount
    : account?.price ?? 0;

  const accCalc = useMemo(() => {
    if (!account) {
      return {
        remainingDays: 0,
        cycleDays: 30,
        suggestedRefund: 0,
        netIncome: 0,
      };
    }
    return calculateEarlyOffboardRefund({
      price: baseAccPrice,
      offboardDate,
      expiryDate: account.renewalDate,
      startDate: existingAccBill?.date,
    });
  }, [account, baseAccPrice, offboardDate, existingAccBill]);

  // 预计算每位在车客户的建议退费信息
  const customerRefundPreviewList = useMemo(() => {
    if (!account) return [];
    return activeCustomerItems.map(({ key, service, customer }) => {
      const existingBill = customer.activeLedgerEntryId
        ? ledgerEntries.find((e) => e.id === customer.activeLedgerEntryId) ??
          null
        : null;
      const origPrice = existingBill
        ? existingBill.originalAmount ?? existingBill.amount
        : customer.price;
      const bound = isAccountBoundService(service.type);
      const effExpiry = getEffectiveCustomerRenewalDate(
        customer,
        service.type,
        account.renewalDate
      );
      const cCalc = calculateCustomerEarlyOffboardRefund({
        price: origPrice,
        offboardDate,
        expiryDate: effExpiry,
        serviceType: service.type,
        customerStartDate: customer.startDate,
        activeBillDate: existingBill?.date,
        activeBillCategory: existingBill?.category,
        activeBillSubtitle: existingBill?.subtitle,
      });

      const rawInput = perCustRefundTextMap[key] ?? '';
      const numericRefund =
        rawInput.trim() === ''
          ? cCalc.canAutoProrate
            ? cCalc.suggestedRefund
            : NaN
          : Number(rawInput);

      return {
        key,
        service,
        customer,
        origPrice,
        bound,
        canAutoProrate: cCalc.canAutoProrate,
        cycleStartDate: cCalc.cycleStartDate,
        usedDays: cCalc.usedDays,
        effExpiry,
        remainingDays: cCalc.remainingDays,
        cycleDays: cCalc.cycleDays,
        suggestedRefund: cCalc.suggestedRefund,
        rawInput,
        numericRefund,
        isConfirmed: Boolean(perCustRefundConfirmed[key]),
      };
    });
  }, [
    account,
    activeCustomerItems,
    ledgerEntries,
    offboardDate,
    perCustRefundTextMap,
    perCustRefundConfirmed,
  ]);

  const buildAccountDropdownOptions = (
    svcType: AccountServiceSlot['type']
  ): DropdownOption<string>[] => {
    const todayStr = toDateString(new Date());
    return sameProductOtherAccounts.map((cand) => {
      const chMeta = getChannelMeta(cand.subscriptionChannel, cand.product);
      const matchedSvc = cand.services.find((s) => s.type === svcType);
      let badgeText = '可移入';
      let badgeBg = '#ECFDF5';
      let badgeColor = '#059669';

      if (matchedSvc?.type === 'antigravity_family') {
        const cap = matchedSvc.carSize ?? 5;
        const occ = matchedSvc.customers.length;
        const free = cap - occ;
        if (free > 0) {
          badgeText = `空${free}席 (${occ}/${cap})`;
        } else {
          badgeText = `已满 ${occ}/${cap}席`;
          badgeBg = '#FEF3C7';
          badgeColor = '#B45309';
        }
      } else if (matchedSvc && isAccountBoundService(matchedSvc.type)) {
        const occ = matchedSvc.customers.length;
        const sold = isServiceCycleAlreadySold(matchedSvc, todayStr);
        if (occ === 0 && !sold) {
          badgeText = '空闲';
        } else {
          badgeText = `占${occ}客`;
          badgeBg = '#EEF2FF';
          badgeColor = '#4F46E5';
        }
      } else if (matchedSvc) {
        badgeText = `${matchedSvc.customers.length}客`;
        badgeBg = '#EEF2FF';
        badgeColor = '#4F46E5';
      }

      return {
        value: cand.id,
        label: cand.alias || cand.accountEmail,
        subtitle: `${cand.alias ? `${cand.accountEmail} · ` : ''}续费 ${cand.renewalDate}`,
        searchKeywords: `${cand.alias ?? ''} ${cand.accountEmail}`,
        logo: chMeta.logo,
        badgeText,
        badgeBg,
        badgeColor,
      };
    });
  };

  if (!account) return null;

  const prodMeta = PRODUCT_CATALOG[account.product];
  const chMeta = getChannelMeta(account.subscriptionChannel, account.product);
  const effPlatType = account.platformAccount.trim()
    ? account.platformType
    : fallbackPlatType;
  const effPlatAccount = account.platformAccount.trim()
    ? account.platformAccount.trim()
    : fallbackPlatAccount.trim();
  const platMeta = PLATFORM_CATALOG[effPlatType];
  const currSymbol = CURRENCY_CATALOG[account.currency]?.symbol ?? '¥';

  const currentPlatAvailable = effPlatAccount
    ? getAvailablePlatformCredit(effPlatType, effPlatAccount, account.currency)
    : 0;
  const currentPlatSummary = platformSummaries.find(
    (p) =>
      p.platformType === effPlatType &&
      p.platformAccount.toLowerCase() === effPlatAccount.toLowerCase()
  );
  const prevTotalRefunded =
    currentPlatSummary?.balances.find((b) => b.currency === account.currency)
      ?.totalRefunded ?? 0;

  const actualPlatRefund =
    mode === 'normal'
      ? 0
      : customPlatRefundText.trim() === ''
      ? accCalc.suggestedRefund
      : Number(customPlatRefundText);
  const validPlatRefund =
    !Number.isNaN(actualPlatRefund) && actualPlatRefund >= 0
      ? Number(actualPlatRefund.toFixed(2))
      : 0;

  const confirmedEarlyCustCount = customerRefundPreviewList.filter(
    (x) => x.isConfirmed
  ).length;

  const handleConfirmAllSuggestedCustRefunds = () => {
    triggerSelectionHaptic();
    const nextConfirmed = { ...perCustRefundConfirmed };
    for (const item of customerRefundPreviewList) {
      if (!Number.isNaN(item.numericRefund) && item.numericRefund >= 0) {
        nextConfirmed[item.key] = true;
      }
    }
    setPerCustRefundConfirmed(nextConfirmed);
    setErrorMsg('');
  };

  const handleSubmit = async () => {
    if (!isValidDateString(offboardDate)) {
      setErrorMsg('请选择有效的退出日期');
      return;
    }

    if (mode === 'early') {
      if (Number.isNaN(actualPlatRefund) || actualPlatRefund < 0) {
        setErrorMsg('请输入有效的退回金额数字');
        return;
      }
      if (
        refundDestination === 'platform_balance' &&
        validPlatRefund > 0 &&
        !effPlatAccount
      ) {
        setErrorMsg('请填写接收退费余额的对应平台账号');
        return;
      }
    }

    let finalCustomerPlan: AccountOffboardCustomerPlan = { mode: 'none' };

    if (activeCustomerItems.length > 0) {
      if (custPlanChoice === 'batch_transfer') {
        if (!batchTargetAccId) {
          setErrorMsg(
            `当前无其他可移入的 ${prodMeta.name} 账号，请先新建目标账号或改选下车结算方式`
          );
          return;
        }
        finalCustomerPlan = {
          mode: 'batch_transfer',
          targetAccountId: batchTargetAccId,
        };
      } else if (custPlanChoice === 'per_customer_transfer') {
        if (sameProductOtherAccounts.length === 0) {
          setErrorMsg(
            `当前无其他可移入的 ${prodMeta.name} 账号，请先新建目标账号或改选下车结算方式`
          );
          return;
        }
        const transfers: {
          sourceServiceId: string;
          customerId: string;
          targetAccountId: string;
        }[] = [];
        for (const item of activeCustomerItems) {
          const destId = perCustTargetMap[item.key];
          if (!destId) {
            setErrorMsg(
              `请为客户「${getCustomerDisplayName(item.customer)}」选择移入目标账号`
            );
            return;
          }
          transfers.push({
            sourceServiceId: item.service.id,
            customerId: item.customer.id,
            targetAccountId: destId,
          });
        }
        finalCustomerPlan = {
          mode: 'per_customer_transfer',
          transfers,
        };
      } else if (custPlanChoice === 'batch_normal_offboard') {
        finalCustomerPlan = { mode: 'batch_normal_offboard' };
      } else if (custPlanChoice === 'batch_early_offboard') {
        const refunds: {
          sourceServiceId: string;
          customerId: string;
          refundAmount: number;
        }[] = [];
        for (const item of customerRefundPreviewList) {
          const cName = getCustomerDisplayName(item.customer);
          if (Number.isNaN(item.numericRefund) || item.numericRefund < 0) {
            setErrorMsg(`请为客户「${cName}」填写有效的退费金额（不退请填 0）`);
            return;
          }
          if (!item.isConfirmed) {
            setErrorMsg(
              `请点击确认客户「${cName}」的退费金额（需逐个核对确认）`
            );
            return;
          }
          refunds.push({
            sourceServiceId: item.service.id,
            customerId: item.customer.id,
            refundAmount: Number(item.numericRefund.toFixed(2)),
          });
        }
        finalCustomerPlan = {
          mode: 'batch_early_offboard',
          refunds,
        };
      }
    }

    triggerImpactHaptic();
    await offboardAccount({
      accountId: account.id,
      mode,
      offboardDate,
      refundDestination,
      refundToPlatformAmount: mode === 'early' ? validPlatRefund : 0,
      overridePlatformType: effPlatType,
      overridePlatformAccount: effPlatAccount,
      customerPlan: finalCustomerPlan,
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
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              <Ionicons name="log-out-outline" size={19} color="#D97706" />
              <Text style={styles.title}>AI 账号退出与平台退费结算</Text>
            </View>
            <Text numberOfLines={1} style={styles.subtitle}>
              {account.alias || account.accountEmail} · {prodMeta.name}{' '}
              {account.tier}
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
        {/* 一、AI 账号退出模式 */}
        <SlidingSegmentedBar<'early' | 'normal'>
          value={mode}
          onChange={(next) => {
            setMode(next);
            setCustomPlatRefundText('');
            setErrorMsg('');
          }}
          accentColor={mode === 'early' ? '#D97706' : '#059669'}
          options={[
            {
              value: 'early',
              label: '中途退订(有剩余退款)',
              iconName: 'arrow-undo-circle-outline',
            },
            {
              value: 'normal',
              label: '正常到期退出(无退款)',
              iconName: 'checkmark-done-circle-outline',
            },
          ]}
        />

        {mode === 'early' ? (
          <>
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                账号退出/退订日期（默认今天，按剩余天数自动折算）
              </Text>
              <DatePickerField
                value={offboardDate}
                onChange={handleChangeOffboardDate}
                accentColor="#D97706"
                mode="event"
                customBadge={
                  accCalc.remainingDays > 0
                    ? {
                        label: `剩余${accCalc.remainingDays}天`,
                        textColor: '#B45309',
                        bgColor: '#FEF3C7',
                        borderColor: '#FDE68A',
                      }
                    : {
                        label: '剩余0天',
                        textColor: '#64748B',
                        bgColor: '#F1F5F9',
                        borderColor: '#E2E8F0',
                      }
                }
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>退款去向</Text>
              <SlidingSegmentedBar<ExpenseRefundDestination>
                value={refundDestination}
                onChange={(dest) => {
                  setRefundDestination(dest);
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

            <View style={styles.earlyCalcCard}>
              <View style={styles.summaryLine}>
                <Text style={styles.summaryLabel}>本期账面订阅价</Text>
                <Text style={styles.summaryValue}>
                  {formatMoney(baseAccPrice, account.currency)} · 原到期{' '}
                  {account.renewalDate}
                </Text>
              </View>

              {existingAccBill &&
                typeof existingAccBill.platformCreditUsed === 'number' &&
                existingAccBill.platformCreditUsed > 0 && (
                  <View style={styles.summaryLine}>
                    <Text style={styles.summaryLabel}>本期投入构成</Text>
                    <Text style={styles.subBreakdownText}>
                      新充 {formatMoney(existingAccBill.amount, account.currency)}{' '}
                      + 余额抵扣{' '}
                      {formatMoney(
                        existingAccBill.platformCreditUsed,
                        account.currency
                      )}
                    </Text>
                  </View>
                )}

              <View style={styles.summaryLine}>
                <Text style={styles.summaryLabel}>剩余未使用天数</Text>
                <Text style={styles.remainHighlight}>
                  剩余 {accCalc.remainingDays} 天（按 {accCalc.cycleDays} 天折算）
                </Text>
              </View>

              {/* 退入目标平台号展示（仅退回平台余额池时需绑定） */}
              {refundDestination === 'platform_balance' ? (
                account.platformAccount.trim() ? (
                  <View style={styles.platTargetBox}>
                    <Image
                      source={platMeta.logo}
                      style={styles.platLogo}
                      resizeMode="contain"
                    />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={styles.platTargetTitle}>
                        退入平台号：{effPlatAccount}
                      </Text>
                      <Text style={styles.platTargetSub}>
                        历史累计已退{' '}
                        {formatMoney(prevTotalRefunded, account.currency)} · 当前可用{' '}
                        {formatMoney(currentPlatAvailable, account.currency)}
                      </Text>
                    </View>
                  </View>
                ) : (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.refundInputLabel}>
                      补填接收退费的 {platMeta.shortLabel} 平台账号 *
                    </Text>
                    <TextInput
                      value={fallbackPlatAccount}
                      onChangeText={setFallbackPlatAccount}
                      placeholder={platMeta.accountHint}
                      placeholderTextColor={THEME.textMuted}
                      autoCapitalize="none"
                      style={styles.fallbackInput}
                    />
                  </View>
                )
              ) : null}

              <View style={styles.refundInputBlock}>
                <View style={styles.summaryLine}>
                  <Text style={styles.refundInputLabel}>
                    {refundDestination === 'platform_balance'
                      ? `退回平台账号金额 (${account.currency})`
                      : `退回付款信用卡${account.paymentCard ? ` (💳${account.paymentCard})` : ''}金额 (${account.currency})`}
                  </Text>
                  <Text style={styles.refundSuggestHint}>
                    按比例建议退：{currSymbol}
                    {accCalc.suggestedRefund}
                  </Text>
                </View>
                <View style={styles.refundInputWrap}>
                  <Text style={styles.currencyPrefix}>+{currSymbol}</Text>
                  <TextInput
                    value={customPlatRefundText}
                    onChangeText={(txt) => {
                      setCustomPlatRefundText(txt);
                      setErrorMsg('');
                    }}
                    keyboardType="decimal-pad"
                    placeholder={`${accCalc.suggestedRefund}`}
                    placeholderTextColor="#64748B"
                    style={styles.refundInput}
                  />
                  {customPlatRefundText.trim() === '' ? (
                    <View style={styles.autoTag}>
                      <Text style={styles.autoTagText}>自动折算</Text>
                    </View>
                  ) : (
                    <Pressable
                      hitSlop={8}
                      onPress={() => setCustomPlatRefundText('')}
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

              <View style={styles.divider} />

              <View style={styles.summaryLine}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.netTitle}>
                    {refundDestination === 'platform_balance'
                      ? `退入「${effPlatAccount || platMeta.shortLabel}」余额池`
                      : `原路退回信用卡${account.paymentCard ? ` (💳${account.paymentCard})` : ''}`}
                  </Text>
                  <Text style={styles.netSubHint}>
                    {refundDestination === 'platform_balance'
                      ? '原支出保留实付投入不变并标注退回平台；下次续费/新开号时手动勾选抵扣，避免重复算投入'
                      : `不进平台余额池，直接冲减该笔支出单计入总账的实付净额（冲减后净支 -${formatMoney(
                          Math.max(
                            0,
                            Number(
                              (
                                (existingAccBill
                                  ? Math.max(
                                      0,
                                      baseAccPrice -
                                        (existingAccBill.platformCreditUsed ?? 0)
                                    )
                                  : baseAccPrice) - validPlatRefund
                              ).toFixed(2)
                            )
                          ),
                          account.currency
                        )}）`}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.netAmountAmber}>
                    +{formatMoney(validPlatRefund, account.currency)}
                  </Text>
                  {account.currency !== 'CNY' && (
                    <Text style={styles.rmbSub}>
                      {formatMoney(validPlatRefund, account.currency, {
                        ...currencySettings,
                        displayInCNY: true,
                      })}
                    </Text>
                  )}
                </View>
              </View>
            </View>
          </>
        ) : (
          <View style={styles.summaryCardGreen}>
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>账号退出记录日期（默认今天）</Text>
              <DatePickerField
                value={offboardDate}
                onChange={handleChangeOffboardDate}
                accentColor="#059669"
                mode="event"
              />
            </View>
            <View style={styles.summaryLine}>
              <Text style={styles.summaryLabel}>原定到期日</Text>
              <Text style={styles.summaryValue}>{account.renewalDate}</Text>
            </View>
            <View style={styles.summaryLine}>
              <Text style={styles.summaryLabel}>本期订阅总价</Text>
              <Text style={styles.summaryValue}>
                {formatMoney(baseAccPrice, account.currency, currencySettings)}
              </Text>
            </View>
            <View style={styles.summaryLine}>
              <Text style={styles.summaryLabel}>退回平台余额</Text>
              <Text style={styles.summaryValue}>{currSymbol}0</Text>
            </View>
            <View style={styles.divider} />
            <Text style={styles.netSubHint}>
              确认后将当期「使用中」支出账单结转为「已完结」，并将该 AI 账号移出在用列表。
            </Text>
          </View>
        )}

        {/* 平台 ↔ AI账号 + 途径 退出绑定留存说明条 */}
        {effPlatAccount ? (
          <View style={styles.bindingRecordNotice}>
            <View style={styles.bindingNoticeHeader}>
              <Ionicons name="link-outline" size={15} color="#4F46E5" />
              <Text style={styles.bindingNoticeTitle}>
                自动记录「平台 ↔ AI账号 + 途径」绑定信息
              </Text>
            </View>
            <Text style={styles.bindingNoticeDesc}>
              退出日 {offboardDate}：{platMeta.shortLabel} ({effPlatAccount}) ↔{' '}
              {account.accountEmail} · {chMeta.label}。后续可判断绑定是否仍在、一键按原平台原途径重开，或手动设为作废。
            </Text>
          </View>
        ) : null}

        {/* 二、车上在车客户安置方案（有在车客户时展示） */}
        {activeCustomerItems.length > 0 && (
          <View style={styles.customerPlanSection}>
            <View style={styles.custPlanHeader}>
              <View style={styles.titleRow}>
                <Ionicons name="people" size={16} color="#4F46E5" />
                <Text style={styles.custPlanTitle}>
                  在车客户安置方案（当前车上共 {activeCustomerItems.length} 项）
                </Text>
              </View>
            </View>

            {/* 2x2 模式选择网格，适配 375pt 窄屏绝不截断 */}
            <View style={styles.planGrid}>
              {PLAN_OPTIONS.map((opt) => {
                const selected = custPlanChoice === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => {
                      triggerSelectionHaptic();
                      setCustPlanChoice(opt.id);
                      setErrorMsg('');
                    }}
                    style={[
                      styles.planOptionTile,
                      selected && styles.planOptionTileSelected,
                    ]}
                  >
                    <View style={styles.planTileTop}>
                      <Ionicons
                        name={opt.icon}
                        size={15}
                        color={selected ? '#4F46E5' : THEME.textSecondary}
                      />
                      <Text
                        style={[
                          styles.planTileTitle,
                          selected && { color: '#3730A3' },
                        ]}
                      >
                        {opt.title}
                      </Text>
                    </View>
                    <Text style={styles.planTileSub}>{opt.sub}</Text>
                  </Pressable>
                );
              })}
            </View>

            {/* 模式 1：一键全员平移 */}
            {custPlanChoice === 'batch_transfer' && (
              <View style={styles.planDetailBox}>
                {sameProductOtherAccounts.length === 0 ? (
                  <Text style={styles.warnHintText}>
                    当前暂无其他 {prodMeta.name} 在用账号可供平移，请先新建目标账号，或改选下方「正常下车 / 退费下车」。
                  </Text>
                ) : (
                  <>
                    <Text style={styles.label}>
                      将全部 {activeCustomerItems.length} 项在车服务一并平移至：
                    </Text>
                    <DropdownSelect<string>
                      searchable
                      searchPlaceholder="搜索目标账号..."
                      value={batchTargetAccId}
                      options={buildAccountDropdownOptions(
                        account.product === 'chatgpt'
                          ? 'gpt_rental'
                          : 'antigravity_family'
                      )}
                      menuTitle={`选择接手客户的 ${prodMeta.name} 账号`}
                      minMenuWidth={285}
                      accentColor="#4F46E5"
                      onChange={setBatchTargetAccId}
                    />
                    <Text style={styles.planFootHint}>
                      全部客户将自动移入目标账号的同类型服务槽位，原收款单自动同步归属新号，不重复记账。
                    </Text>
                  </>
                )}
              </View>
            )}

            {/* 模式 2：逐个平移换车 */}
            {custPlanChoice === 'per_customer_transfer' && (
              <View style={styles.planDetailBox}>
                {sameProductOtherAccounts.length === 0 ? (
                  <Text style={styles.warnHintText}>
                    当前暂无其他 {prodMeta.name} 在用账号可供平移，请先新建目标账号，或改选下车结算。
                  </Text>
                ) : (
                  <View style={styles.perCustStack}>
                    {activeCustomerItems.map(({ key, service, customer }) => {
                      const sm = SERVICE_CATALOG[service.type];
                      return (
                        <View key={key} style={styles.perCustCard}>
                          <View style={styles.perCustTop}>
                            <Text
                              numberOfLines={1}
                              style={styles.perCustName}
                            >
                              {getCustomerDisplayName(customer)}
                            </Text>
                            <View
                              style={[
                                styles.miniSvcChip,
                                { backgroundColor: sm.badgeBg },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.miniSvcChipText,
                                  { color: sm.badgeColor },
                                ]}
                              >
                                {sm.shortName}
                              </Text>
                            </View>
                          </View>
                          <DropdownSelect<string>
                            compact
                            searchable
                            searchPlaceholder="搜索目标账号..."
                            value={perCustTargetMap[key] ?? ''}
                            options={buildAccountDropdownOptions(service.type)}
                            menuTitle={`为「${getCustomerDisplayName(customer)}」选择目标账号`}
                            minMenuWidth={280}
                            accentColor="#4F46E5"
                            onChange={(val) =>
                              setPerCustTargetMap((prev) => ({
                                ...prev,
                                [key]: val,
                              }))
                            }
                          />
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            )}

            {/* 模式 3：一并正常下车 */}
            {custPlanChoice === 'batch_normal_offboard' && (
              <View style={styles.planDetailBox}>
                <Text style={styles.planFootHint}>
                  车上全部 {activeCustomerItems.length} 位客户将按正常完结下车（退费 0），原服务中收款账单自动结转为「已完结」并归入客户历史记录。
                </Text>
              </View>
            )}

            {/* 模式 4：一并提前退费下车（逐个确认退费金额） */}
            {custPlanChoice === 'batch_early_offboard' && (
              <View style={styles.planDetailBox}>
                <View style={styles.summaryLine}>
                  <Text style={styles.label}>
                    逐个确认退费金额（已确认 {confirmedEarlyCustCount}/
                    {customerRefundPreviewList.length}）
                  </Text>
                  {confirmedEarlyCustCount <
                    customerRefundPreviewList.length && (
                    <Pressable
                      hitSlop={6}
                      onPress={handleConfirmAllSuggestedCustRefunds}
                    >
                      <Text style={styles.confirmAllLink}>
                        按当前金额全部确认
                      </Text>
                    </Pressable>
                  )}
                </View>

                <View style={styles.perCustStack}>
                  {customerRefundPreviewList.map((item) => {
                    const sm = SERVICE_CATALOG[item.service.type];
                    const cSym =
                      CURRENCY_CATALOG[item.customer.currency]?.symbol ?? '¥';
                    const validNum =
                      !Number.isNaN(item.numericRefund) &&
                      item.numericRefund >= 0;

                    return (
                      <View
                        key={item.key}
                        style={[
                          styles.perCustCard,
                          item.isConfirmed && styles.perCustCardConfirmed,
                        ]}
                      >
                        <View style={styles.perCustTop}>
                          <View style={styles.perCustNameWrap}>
                            <Text
                              numberOfLines={1}
                              style={styles.perCustName}
                            >
                              {getCustomerDisplayName(item.customer)}
                            </Text>
                            <View
                              style={[
                                styles.miniSvcChip,
                                { backgroundColor: sm.badgeBg },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.miniSvcChipText,
                                  { color: sm.badgeColor },
                                ]}
                              >
                                {sm.shortName}
                              </Text>
                            </View>
                          </View>
                          <Text style={styles.origCustPriceText}>
                            原收 +
                            {formatMoney(
                              item.origPrice,
                              item.customer.currency
                            )}
                          </Text>
                        </View>

                        <Text style={styles.custCalcHint}>
                          {!item.canAutoProrate
                            ? '随号配额服务(未填订阅日) · 请输入协商退费金额（不退填 0）'
                            : `起算 ${item.cycleStartDate.slice(5)} · 已用 ${item.usedDays}天 · 剩 ${item.remainingDays}/30天 · 建议退 ${cSym}${item.suggestedRefund}`}
                        </Text>

                        <View style={styles.custRefundActionRow}>
                          <View style={styles.custRefundInputBox}>
                            <Text style={styles.custMinusPrefix}>-{cSym}</Text>
                            <TextInput
                              value={item.rawInput}
                              onChangeText={(txt) => {
                                setPerCustRefundTextMap((prev) => ({
                                  ...prev,
                                  [item.key]: txt,
                                }));
                                setPerCustRefundConfirmed((prev) => ({
                                  ...prev,
                                  [item.key]: false,
                                }));
                                setErrorMsg('');
                              }}
                              keyboardType="decimal-pad"
                              placeholder={
                                !item.canAutoProrate
                                  ? '输入退费'
                                  : `${item.suggestedRefund}`
                              }
                              placeholderTextColor="#64748B"
                              style={styles.custRefundInput}
                            />
                          </View>

                          <Pressable
                            onPress={() => {
                              if (!validNum) {
                                setErrorMsg(
                                  `请先为「${getCustomerDisplayName(item.customer)}」输入有效金额`
                                );
                                return;
                              }
                              triggerSelectionHaptic();
                              setPerCustRefundConfirmed((prev) => ({
                                ...prev,
                                [item.key]: !prev[item.key],
                              }));
                              setErrorMsg('');
                            }}
                            style={[
                              styles.confirmCustBtn,
                              item.isConfirmed && styles.confirmCustBtnDone,
                            ]}
                          >
                            <Ionicons
                              name={
                                item.isConfirmed
                                  ? 'checkmark-circle'
                                  : 'ellipse-outline'
                              }
                              size={14}
                              color={item.isConfirmed ? '#FFFFFF' : '#B45309'}
                            />
                            <Text
                              style={[
                                styles.confirmCustBtnText,
                                item.isConfirmed && { color: '#FFFFFF' },
                              ]}
                            >
                              {item.isConfirmed ? '已确认' : '确认退费'}
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            )}
          </View>
        )}

        {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

        <Pressable
          onPress={handleSubmit}
          style={[
            styles.submitBtn,
            { backgroundColor: mode === 'early' ? '#D97706' : '#059669' },
          ]}
        >
          <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
          <Text style={styles.submitBtnText}>
            {mode === 'early'
              ? `确认退出 · 退回平台 +${formatMoney(validPlatRefund, account.currency)}`
              : '确认正常到期退出 · 完结当期账单'}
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
    fontSize: 17,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: THEME.textSecondary,
    marginTop: 2,
  },
  body: {
    paddingVertical: 14,
    gap: 13,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  earlyCalcCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 15,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 10,
  },
  summaryCardGreen: {
    backgroundColor: '#F0FDF4',
    borderRadius: 15,
    padding: 14,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    gap: 9,
  },
  summaryLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  summaryLabel: {
    fontSize: 12.5,
    color: THEME.textSecondary,
    fontWeight: '600',
  },
  summaryValue: {
    fontSize: 13,
    color: THEME.textPrimary,
    fontWeight: '700',
  },
  subBreakdownText: {
    fontSize: 11.5,
    color: '#047857',
    fontWeight: '700',
  },
  remainHighlight: {
    fontSize: 12.5,
    color: '#B45309',
    fontWeight: '800',
  },
  platTargetBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 8.5,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  platLogo: {
    width: 20,
    height: 20,
    borderRadius: 5,
  },
  platTargetTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  platTargetSub: {
    fontSize: 11,
    color: THEME.textSecondary,
    marginTop: 1,
  },
  fallbackInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FCD34D',
    paddingHorizontal: 11,
    paddingVertical: 8.5,
    fontSize: 13.5,
    color: THEME.textPrimary,
  },
  refundInputBlock: {
    gap: 6,
  },
  refundInputLabel: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#92400E',
  },
  refundSuggestHint: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#B45309',
  },
  refundInputWrap: {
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
  currencyPrefix: {
    fontSize: 14,
    fontWeight: '800',
    color: '#059669',
  },
  refundInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '800',
    color: THEME.textPrimary,
    paddingVertical: 8,
  },
  autoTag: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  autoTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#B45309',
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.08)',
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
    lineHeight: 15.5,
  },
  netAmountAmber: {
    fontSize: 17,
    fontWeight: '900',
    color: '#059669',
  },
  rmbSub: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textMuted,
    marginTop: 1,
  },
  bindingRecordNotice: {
    backgroundColor: '#EEF2FF',
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    gap: 4,
  },
  bindingNoticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  bindingNoticeTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#3730A3',
  },
  bindingNoticeDesc: {
    fontSize: 11,
    color: '#4338CA',
    lineHeight: 16,
  },
  customerPlanSection: {
    backgroundColor: '#FAFBFD',
    borderRadius: 15,
    padding: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 11,
  },
  custPlanHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  custPlanTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  planGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  planOptionTile: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 3,
  },
  planOptionTileSelected: {
    backgroundColor: '#EEF2FF',
    borderColor: '#6366F1',
  },
  planTileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  planTileTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  planTileSub: {
    fontSize: 10.5,
    color: THEME.textMuted,
    fontWeight: '600',
  },
  planDetailBox: {
    gap: 8,
  },
  warnHintText: {
    fontSize: 12,
    color: '#B45309',
    backgroundColor: '#FFFBEB',
    padding: 10,
    borderRadius: 10,
    lineHeight: 17,
    fontWeight: '600',
  },
  planFootHint: {
    fontSize: 11.5,
    color: THEME.textSecondary,
    lineHeight: 16.5,
  },
  confirmAllLink: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#4F46E5',
  },
  perCustStack: {
    gap: 8,
  },
  perCustCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  perCustCardConfirmed: {
    borderColor: '#10B981',
    backgroundColor: '#F0FDF4',
  },
  perCustTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  perCustNameWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  perCustName: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  miniSvcChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  miniSvcChipText: {
    fontSize: 10,
    fontWeight: '800',
  },
  origCustPriceText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#059669',
  },
  custCalcHint: {
    fontSize: 11,
    color: THEME.textSecondary,
  },
  custRefundActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  custRefundInputBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 9,
    minHeight: 37,
    gap: 3,
  },
  custMinusPrefix: {
    fontSize: 13,
    fontWeight: '800',
    color: '#E11D48',
  },
  custRefundInput: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '800',
    color: THEME.textPrimary,
    paddingVertical: 6,
  },
  confirmCustBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  confirmCustBtnDone: {
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
  confirmCustBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#92400E',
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
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 13,
    paddingVertical: 13.5,
    paddingHorizontal: 12,
    marginTop: 2,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
  },
});
