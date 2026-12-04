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
  CURRENCY_CATALOG,
  PLATFORM_CATALOG,
  PRODUCT_CATALOG,
  THEME,
} from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import { AIAccount } from '../types/models';
import { addMonthsToDateString, formatMoney } from '../utils/formatters';
import {
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from './AnimatedPrimitives';
import { SwipeableBottomSheet } from './SwipeableBottomSheet';

export interface AccountRenewTarget {
  account: AIAccount;
  /** 从平台退回余额面板直接发起续费时，默认开启余额抵扣开关 */
  preferUsePlatformCredit?: boolean;
}

interface AccountRenewModalProps {
  visible: boolean;
  target: AccountRenewTarget | null;
  onClose: () => void;
}

export const AccountRenewModal: React.FC<AccountRenewModalProps> = ({
  visible,
  target,
  onClose,
}) => {
  const {
    quickRenewAccount,
    getAvailablePlatformCredit,
    currencySettings,
  } = useWorkbench();

  const [months, setMonths] = useState(1);
  const [useCredit, setUseCredit] = useState(false);
  const [customCreditText, setCustomCreditText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const availableCredit = useMemo(() => {
    if (!target) return 0;
    return getAvailablePlatformCredit(
      target.account.platformType,
      target.account.platformAccount,
      target.account.currency
    );
  }, [target, getAvailablePlatformCredit]);

  useEffect(() => {
    if (!visible || !target) return;
    setMonths(1);
    setCustomCreditText('');
    setErrorMsg('');
    const initAvail = getAvailablePlatformCredit(
      target.account.platformType,
      target.account.platformAccount,
      target.account.currency
    );
    setUseCredit(Boolean(target.preferUsePlatformCredit && initAvail > 0));
  }, [visible, target, getAvailablePlatformCredit]);

  if (!target) return null;

  const { account } = target;
  const prodMeta = PRODUCT_CATALOG[account.product];
  const platMeta = PLATFORM_CATALOG[account.platformType];
  const currSymbol = CURRENCY_CATALOG[account.currency]?.symbol ?? '¥';

  const totalCost = Number((account.price * months).toFixed(2));
  const nextRenewalDate = addMonthsToDateString(account.renewalDate, months);
  const maxDeductible = Number(
    Math.min(totalCost, availableCredit).toFixed(2)
  );

  const parsedCustomCredit =
    customCreditText.trim() === '' ? maxDeductible : Number(customCreditText);

  const effectiveCreditUsed =
    !useCredit || availableCredit <= 0
      ? 0
      : !Number.isNaN(parsedCustomCredit) && parsedCustomCredit >= 0
      ? Number(Math.min(maxDeductible, parsedCustomCredit).toFixed(2))
      : 0;

  const newRechargeAmount = Math.max(
    0,
    Number((totalCost - effectiveCreditUsed).toFixed(2))
  );
  const remainingCreditAfter = Math.max(
    0,
    Number((availableCredit - effectiveCreditUsed).toFixed(2))
  );

  const handleConfirmRenew = async () => {
    if (useCredit && customCreditText.trim() !== '') {
      const val = Number(customCreditText);
      if (Number.isNaN(val) || val < 0) {
        setErrorMsg('请输入有效的抵扣金额数字');
        return;
      }
      if (val > maxDeductible + 0.001) {
        setErrorMsg(
          `抵扣金额不能超过上限 ${formatMoney(maxDeductible, account.currency)}`
        );
        return;
      }
    }

    triggerImpactHaptic();
    await quickRenewAccount(account.id, months, {
      platformCreditUsed: effectiveCreditUsed,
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
              <Ionicons
                name="refresh-circle-outline"
                size={20}
                color={prodMeta.accent}
              />
              <Text style={styles.title}>AI 账号续期与平台余额抵扣</Text>
            </View>
            <Text numberOfLines={1} style={styles.subtitle}>
              {account.alias || account.accountEmail} · {prodMeta.name}{' '}
              {account.tier}
              {account.platformType === 'google_play' && account.paymentCard
                ? ` · 💳${account.paymentCard}`
                : ''}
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
        {/* 1. 续期月数选择 */}
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>顺延月数</Text>
          <View style={styles.monthsRow}>
            {[1, 2, 3].map((m) => {
              const selected = months === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => {
                    triggerSelectionHaptic();
                    setMonths(m);
                  }}
                  style={[
                    styles.monthPill,
                    selected && {
                      backgroundColor: prodMeta.accentSoft,
                      borderColor: prodMeta.accent,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.monthPillText,
                      selected && { color: prodMeta.accent, fontWeight: '800' },
                    ]}
                  >
                    顺延 +{m} 个月
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* 2. 平台退回余额手动抵扣面板 */}
        {availableCredit > 0 ? (
          <View
            style={[
              styles.creditPoolCard,
              useCredit && styles.creditPoolCardActive,
            ]}
          >
            <View style={styles.creditPoolHeader}>
              <View style={styles.platInfoRow}>
                <Image
                  source={platMeta.logo}
                  style={styles.platLogo}
                  resizeMode="contain"
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.creditTitle}>
                    使用平台退回余额转充抵扣
                  </Text>
                  <Text numberOfLines={1} style={styles.creditSub}>
                    {account.platformAccount} · 可用退回余额{' '}
                    {formatMoney(availableCredit, account.currency)}
                  </Text>
                </View>
              </View>
              <Switch
                value={useCredit}
                onValueChange={(next) => {
                  triggerSelectionHaptic();
                  setUseCredit(next);
                  setErrorMsg('');
                }}
              />
            </View>

            {useCredit && (
              <View style={styles.creditInputBlock}>
                <View style={styles.kvLine}>
                  <Text style={styles.creditInputLabel}>
                    本次转充抵扣金额 ({account.currency})
                  </Text>
                  <Text style={styles.creditMaxHint}>
                    最多可抵 {formatMoney(maxDeductible, account.currency)}
                  </Text>
                </View>
                <View style={styles.creditInputWrap}>
                  <Text style={styles.currPrefix}>{currSymbol}</Text>
                  <TextInput
                    value={customCreditText}
                    onChangeText={(txt) => {
                      setCustomCreditText(txt);
                      setErrorMsg('');
                    }}
                    keyboardType="decimal-pad"
                    placeholder={`${maxDeductible}`}
                    placeholderTextColor="#64748B"
                    style={styles.creditInput}
                  />
                  {customCreditText.trim() === '' ? (
                    <View style={styles.autoTag}>
                      <Text style={styles.autoTagText}>自动抵扣上限</Text>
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
              </View>
            )}
          </View>
        ) : (
          <View style={styles.noCreditStrip}>
            <Image
              source={platMeta.logo}
              style={styles.platLogoSmall}
              resizeMode="contain"
            />
            <Text numberOfLines={1} style={styles.noCreditText}>
              {account.platformAccount || '当前平台'} 暂无待抵扣退回余额，全额按新充值记账
            </Text>
          </View>
        )}

        {/* 3. 本期记账拆分明细预览 */}
        <View style={styles.breakdownCard}>
          <View style={styles.kvLine}>
            <Text style={styles.kvKey}>顺延周期</Text>
            <Text style={styles.kvVal}>
              {account.renewalDate} → {nextRenewalDate}
            </Text>
          </View>

          <View style={styles.kvLine}>
            <Text style={styles.kvKey}>本期账面订阅总价</Text>
            <Text style={styles.kvVal}>
              {formatMoney(totalCost, account.currency)}
            </Text>
          </View>

          <View style={styles.kvLine}>
            <Text style={styles.kvKey}>
              退回余额抵扣（不重复计入总支出）
            </Text>
            <Text
              style={[
                styles.kvVal,
                effectiveCreditUsed > 0 && { color: '#059669' },
              ]}
            >
              {formatMoney(effectiveCreditUsed, account.currency)}
            </Text>
          </View>

          {availableCredit > 0 && (
            <View style={styles.kvLine}>
              <Text style={styles.kvKey}>抵扣后平台剩余退回余额</Text>
              <Text style={styles.kvVal}>
                {formatMoney(remainingCreditAfter, account.currency)}
              </Text>
            </View>
          )}

          <View style={styles.divider} />

          <View style={styles.kvLine}>
            <View style={{ flex: 1 }}>
              <Text style={styles.netTitle}>本次新充值实付投入（计入总支出）</Text>
              <Text style={styles.netSubHint}>
                {effectiveCreditUsed > 0
                  ? `账本将清晰标注「余额抵扣 ${formatMoney(effectiveCreditUsed, account.currency)} + 新充值 ${formatMoney(newRechargeAmount, account.currency)}」`
                  : '上一期使用中账单将自动结转为「已完结」'}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.netExpenseValue}>
                -{formatMoney(newRechargeAmount, account.currency)}
              </Text>
              {account.currency !== 'CNY' && (
                <Text style={styles.rmbSubText}>
                  {formatMoney(newRechargeAmount, account.currency, {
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
          onPress={handleConfirmRenew}
          style={[styles.confirmBtn, { backgroundColor: prodMeta.accent }]}
        >
          <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
          <Text style={styles.confirmBtnText}>
            {effectiveCreditUsed > 0
              ? `确认续期 · 抵扣 ${formatMoney(effectiveCreditUsed, account.currency)} / 记新充 -${formatMoney(newRechargeAmount, account.currency)}`
              : `确认顺延 +${months}月 · 记新充投入 -${formatMoney(newRechargeAmount, account.currency)}`}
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
  monthsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  monthPill: {
    flex: 1,
    paddingVertical: 9.5,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
  },
  monthPillText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  creditPoolCard: {
    backgroundColor: '#F0FDF4',
    borderRadius: 15,
    padding: 13,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    gap: 11,
  },
  creditPoolCardActive: {
    borderColor: '#10B981',
    backgroundColor: '#ECFDF5',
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
    minWidth: 0,
  },
  platLogo: {
    width: 22,
    height: 22,
    borderRadius: 5,
  },
  platLogoSmall: {
    width: 16,
    height: 16,
    borderRadius: 4,
  },
  creditTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#065F46',
  },
  creditSub: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#047857',
    marginTop: 1.5,
  },
  creditInputBlock: {
    gap: 6,
  },
  creditInputLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#065F46',
  },
  creditMaxHint: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#059669',
  },
  creditInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#6EE7B7',
    paddingHorizontal: 11,
    minHeight: 42,
    gap: 4,
  },
  currPrefix: {
    fontSize: 14,
    fontWeight: '800',
    color: '#059669',
  },
  creditInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '800',
    color: THEME.textPrimary,
    paddingVertical: 8,
  },
  autoTag: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  autoTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#065F46',
  },
  noCreditStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#F8FAFC',
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 8.5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  noCreditText: {
    flex: 1,
    fontSize: 11.5,
    color: THEME.textSecondary,
    fontWeight: '600',
  },
  breakdownCard: {
    backgroundColor: '#FAFBFD',
    borderRadius: 15,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 9,
  },
  kvLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  kvKey: {
    fontSize: 12,
    color: THEME.textSecondary,
    fontWeight: '600',
  },
  kvVal: {
    fontSize: 12.5,
    color: THEME.textPrimary,
    fontWeight: '700',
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
    lineHeight: 15.5,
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
    flexShrink: 1,
  },
});
