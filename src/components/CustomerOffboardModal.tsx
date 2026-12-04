import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  CURRENCY_CATALOG,
  PRODUCT_CATALOG,
  SERVICE_CATALOG,
  THEME,
} from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountServiceSlot,
  AIAccount,
  CustomerSubscription,
} from '../types/models';
import { getCustomerDisplayName } from '../utils/customerIdentity';
import {
  calculateCustomerEarlyOffboardRefund,
  formatMoney,
  getEffectiveCustomerRenewalDate,
  isAccountBoundService,
  isValidDateString,
  toDateString,
} from '../utils/formatters';
import {
  SlidingSegmentedBar,
  triggerImpactHaptic,
} from './AnimatedPrimitives';
import { DatePickerField } from './DatePickerField';
import { SwipeableBottomSheet } from './SwipeableBottomSheet';

export interface CustomerOffboardTarget {
  account: AIAccount;
  service: AccountServiceSlot;
  customer: CustomerSubscription;
}

interface CustomerOffboardModalProps {
  visible: boolean;
  target: CustomerOffboardTarget | null;
  onClose: () => void;
}

export const CustomerOffboardModal: React.FC<CustomerOffboardModalProps> = ({
  visible,
  target,
  onClose,
}) => {
  const { offboardCustomer, ledgerEntries, currencySettings } = useWorkbench();

  const [mode, setMode] = useState<'normal' | 'early'>('normal');
  const [offboardDate, setOffboardDate] = useState(toDateString(new Date()));
  const [customRefundText, setCustomRefundText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!visible || !target) return;
    setMode('normal');
    setOffboardDate(toDateString(new Date()));
    setCustomRefundText('');
    setErrorMsg('');
  }, [visible, target]);

  const existingBill = useMemo(() => {
    if (!target?.customer.activeLedgerEntryId) return null;
    return (
      ledgerEntries.find(
        (e) => e.id === target.customer.activeLedgerEntryId
      ) ?? null
    );
  }, [target, ledgerEntries]);

  const baseOriginalPrice = existingBill
    ? existingBill.originalAmount ?? existingBill.amount
    : target?.customer.price ?? 0;

  const isBoundQuotaService = target
    ? isAccountBoundService(target.service.type)
    : false;

  const calc = useMemo(() => {
    if (!target) {
      const today = toDateString(new Date());
      return {
        expiryDate: today,
        canAutoProrate: false,
        cycleStartDate: today,
        usedDays: 0,
        remainingDays: 0,
        cycleDays: 30,
        suggestedRefund: 0,
        netIncome: 0,
      };
    }
    const { account, service, customer } = target;
    const expiryDate = getEffectiveCustomerRenewalDate(
      customer,
      service.type,
      account.renewalDate
    );
    const res = calculateCustomerEarlyOffboardRefund({
      price: baseOriginalPrice,
      offboardDate,
      expiryDate,
      serviceType: service.type,
      customerStartDate: customer.startDate,
      activeBillDate: existingBill?.date,
      activeBillCategory: existingBill?.category,
      activeBillSubtitle: existingBill?.subtitle,
    });
    return { expiryDate, ...res };
  }, [target, offboardDate, baseOriginalPrice, existingBill]);

  if (!target) return null;

  const { account, service, customer } = target;
  const prodMeta = PRODUCT_CATALOG[account.product];
  const svcMeta = SERVICE_CATALOG[service.type];
  const custName = getCustomerDisplayName(customer);
  const currencySymbol = CURRENCY_CATALOG[customer.currency]?.symbol ?? '¥';

  // 常规月付及已填订阅日的 colab / Flow 未手填时默认按「30天本周期 - 实际已用天数」自动折算；未填订阅日的 colab / Flow 由用户手填退费金额
  const actualRefund =
    mode === 'normal'
      ? 0
      : !calc.canAutoProrate
      ? customRefundText.trim() === ''
        ? NaN
        : Number(customRefundText)
      : customRefundText.trim() === ''
      ? calc.suggestedRefund
      : Number(customRefundText);

  const validRefund =
    !Number.isNaN(actualRefund) && actualRefund >= 0 ? actualRefund : 0;
  const finalNetIncome = Math.max(
    0,
    Number((baseOriginalPrice - validRefund).toFixed(2))
  );

  const handleConfirmOffboard = async () => {
    if (!isValidDateString(offboardDate)) {
      setErrorMsg('请选择有效的下车日期');
      return;
    }
    if (mode === 'early') {
      if (!calc.canAutoProrate && customRefundText.trim() === '') {
        setErrorMsg('请填写退费金额');
        return;
      }
      if (Number.isNaN(actualRefund) || actualRefund < 0) {
        setErrorMsg('请输入有效的退费金额数字');
        return;
      }
    }

    triggerImpactHaptic();
    await offboardCustomer({
      accountId: account.id,
      serviceId: service.id,
      customerId: customer.id,
      mode,
      offboardDate,
      refundAmount: mode === 'early' ? validRefund : 0,
    });
    onClose();
  };

  return (
    <SwipeableBottomSheet
      visible={visible}
      onClose={onClose}
      maxHeightPct="88%"
      header={
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              <Ionicons name="exit-outline" size={19} color="#0F766E" />
              <Text style={styles.title}>客户下车与账单结算</Text>
            </View>
            <Text numberOfLines={1} style={styles.subtitle}>
              {custName} · {prodMeta.name} {svcMeta.name} (
              {account.alias || account.accountEmail})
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
        <SlidingSegmentedBar<'normal' | 'early'>
          value={mode}
          onChange={(next) => {
            setMode(next);
            setCustomRefundText('');
            setErrorMsg('');
          }}
          accentColor={mode === 'normal' ? '#059669' : '#D97706'}
          options={
            isBoundQuotaService
              ? [
                  {
                    value: 'normal',
                    label: '正常下车',
                    iconName: 'checkmark-done-circle-outline',
                  },
                  {
                    value: 'early',
                    label: '退费下车',
                    iconName: 'calculator-outline',
                  },
                ]
              : [
                  {
                    value: 'normal',
                    label: '正常下车（到期）',
                    iconName: 'checkmark-done-circle-outline',
                  },
                  {
                    value: 'early',
                    label: '提前下车（原单附退费）',
                    iconName: 'calculator-outline',
                  },
                ]
          }
        />

        {mode === 'normal' ? (
          <>
            {isBoundQuotaService && (
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>
                  下车截止日期（默认今天，本周期至 {account.renewalDate}{' '}
                  刷新前不再提醒空位）
                </Text>
                <DatePickerField
                  value={offboardDate}
                  onChange={setOffboardDate}
                  accentColor="#059669"
                  mode="event"
                />
              </View>
            )}

            <View style={styles.summaryCardGreen}>
              <View style={styles.summaryLine}>
                <Text style={styles.summaryLabel}>
                  {isBoundQuotaService ? '服务截止日（下车日）' : '服务到期日'}
                </Text>
                <Text style={styles.summaryValue}>
                  {isBoundQuotaService ? offboardDate : calc.expiryDate}
                </Text>
              </View>
              <View style={styles.summaryLine}>
                <Text style={styles.summaryLabel}>本期已收金额</Text>
                <Text style={styles.summaryValue}>
                  {formatMoney(
                    baseOriginalPrice,
                    customer.currency,
                    currencySettings
                  )}
                </Text>
              </View>
              <View style={styles.summaryLine}>
                <Text style={styles.summaryLabel}>应退金额</Text>
                <Text style={styles.summaryValue}>{currencySymbol}0</Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.summaryLine}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.netTitle}>
                    {existingBill
                      ? `原账单 (${existingBill.date}) 状态流转`
                      : '本期未补录，自动补记完结账单'}
                  </Text>
                  <Text style={styles.netSubHint}>
                    {existingBill
                      ? '由「服务中」结转为「已完结」，不会重复多记一笔'
                      : '将在账本补建本笔已完结收款'}
                  </Text>
                </View>
                <Text style={styles.netAmountGreen}>
                  {existingBill
                    ? '已完结'
                    : `+${formatMoney(baseOriginalPrice, customer.currency, currencySettings)}`}
                </Text>
              </View>
            </View>
          </>
        ) : (
          <>
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                下车日期（默认今天，可点击日历修改）
              </Text>
              <DatePickerField
                value={offboardDate}
                onChange={setOffboardDate}
                accentColor="#D97706"
                mode="event"
                customBadge={
                  calc.canAutoProrate
                    ? calc.remainingDays > 0
                      ? {
                          label: `剩余${calc.remainingDays}天`,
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
                    : undefined
                }
              />
            </View>

            <View style={styles.earlyCalcCard}>
              <View style={styles.summaryLine}>
                <Text style={styles.summaryLabel}>
                  {existingBill
                    ? `原账单 (${existingBill.date}) 收款`
                    : '本期原收款'}
                </Text>
                <Text style={styles.summaryValue}>
                  +{formatMoney(baseOriginalPrice, customer.currency)}
                  {!isBoundQuotaService
                    ? ` · 到期 ${calc.expiryDate}`
                    : calc.canAutoProrate
                    ? ` · 起算 ${calc.cycleStartDate}`
                    : ''}
                </Text>
              </View>

              {calc.canAutoProrate && (
                <View style={styles.summaryLine}>
                  <Text style={styles.summaryLabel}>
                    30天周期折算 ({calc.cycleStartDate.slice(5)}起)
                  </Text>
                  <Text style={styles.remainHighlight}>
                    已用 {calc.usedDays} 天 · 剩 {calc.remainingDays}/30 天
                  </Text>
                </View>
              )}

              <View style={styles.refundInputBlock}>
                <View style={styles.summaryLine}>
                  <Text style={styles.refundInputLabel}>
                    {!calc.canAutoProrate
                      ? `输入退费金额 (${customer.currency}) *`
                      : `原账单附加退费 (-${customer.currency})`}
                  </Text>
                  {calc.canAutoProrate && (
                    <Text style={styles.refundSuggestHint}>
                      建议退：{currencySymbol}
                      {calc.suggestedRefund}
                    </Text>
                  )}
                </View>
                <View style={styles.refundInputWrap}>
                  <Text style={styles.currencyPrefix}>-{currencySymbol}</Text>
                  <TextInput
                    value={customRefundText}
                    onChangeText={setCustomRefundText}
                    keyboardType="decimal-pad"
                    placeholder={
                      !calc.canAutoProrate
                        ? '请填写退费金额'
                        : `${calc.suggestedRefund}`
                    }
                    placeholderTextColor={
                      !calc.canAutoProrate ? THEME.textMuted : '#64748B'
                    }
                    style={styles.refundInput}
                  />
                  {calc.canAutoProrate && customRefundText.trim() === '' ? (
                    <View style={styles.autoTag}>
                      <Text style={styles.autoTagText}>自动折算</Text>
                    </View>
                  ) : customRefundText.trim() !== '' ? (
                    <Pressable
                      hitSlop={8}
                      onPress={() => setCustomRefundText('')}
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

              <View style={styles.divider} />
              <View style={styles.summaryLine}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.netTitle}>原账单最终实收净额</Text>
                  <Text style={styles.netSubHint}>
                    原账单显示「+
                    {formatMoney(baseOriginalPrice, customer.currency)} / 退费 -
                    {formatMoney(validRefund, customer.currency)}」
                  </Text>
                </View>
                <Text style={styles.netAmountAmber}>
                  +
                  {formatMoney(
                    finalNetIncome,
                    customer.currency,
                    currencySettings
                  )}
                </Text>
              </View>
            </View>
          </>
        )}

        {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

        <Pressable
          onPress={handleConfirmOffboard}
          style={[
            styles.confirmBtn,
            { backgroundColor: mode === 'normal' ? '#059669' : '#D97706' },
          ]}
        >
          <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
          <Text style={styles.confirmBtnText}>
            {mode === 'normal'
              ? '确认正常下车 · 完结本期账单'
              : `确认退费下车 · 在原账单增加退费 -${formatMoney(validRefund, customer.currency)}`}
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
  summaryCardGreen: {
    backgroundColor: '#F0FDF4',
    borderRadius: 15,
    padding: 14,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    gap: 9,
  },
  earlyCalcCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 15,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 10,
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
  remainHighlight: {
    fontSize: 12.5,
    color: '#B45309',
    fontWeight: '800',
  },
  refundInputBlock: {
    gap: 6,
    marginTop: 2,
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
    color: '#E11D48',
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
  },
  netAmountGreen: {
    fontSize: 16,
    fontWeight: '900',
    color: '#059669',
  },
  netAmountAmber: {
    fontSize: 18,
    fontWeight: '900',
    color: '#B45309',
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
    gap: 6,
    borderRadius: 13,
    paddingVertical: 13.5,
    paddingHorizontal: 12,
    marginTop: 2,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
});
