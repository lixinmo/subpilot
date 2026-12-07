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
  ACCOUNT_CURRENCY_OPTIONS,
  ALL_PLATFORM_CHANNELS,
  CHANNEL_CATALOG,
  CURRENCY_CATALOG,
  getChannelMeta,
  PLATFORM_CATALOG,
  THEME,
} from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountPresetDraft,
  AIAccount,
  AIProductId,
  CurrencyCode,
  PaymentPlatform,
  SubscriptionChannel,
} from '../types/models';
import {
  formatMoney,
  getElapsedDaysSinceExit,
  isValidDateString,
  parseDateString,
  resolveExitedBindingCycleInfo,
  toDateString,
} from '../utils/formatters';
import {
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from './AnimatedPrimitives';
import { DatePickerField } from './DatePickerField';
import { DropdownOption, DropdownSelect } from './DropdownSelect';
import { SwipeableBottomSheet } from './SwipeableBottomSheet';

export interface PlatformBalanceTarget {
  platformType: PaymentPlatform;
  platformAccount: string;
}

interface PlatformBalanceModalProps {
  visible: boolean;
  target: PlatformBalanceTarget | null;
  onClose: () => void;
  onRequestRenewWithCredit?: (account: AIAccount) => void;
  onRequestCreateAccountWithCredit?: (preset: AccountPresetDraft) => void;
}

export const PlatformBalanceModal: React.FC<PlatformBalanceModalProps> = ({
  visible,
  target,
  onClose,
  onRequestRenewWithCredit,
  onRequestCreateAccountWithCredit,
}) => {
  const {
    accounts,
    platformSummaries,
    platformBalanceRecords,
    ledgerEntries,
    currencySettings,
    toggleDisplayCurrency,
    addManualPlatformRefund,
    deletePlatformBalanceRecord,
    setPlatformChannelBindingStatus,
    deletePlatformChannelBinding,
  } = useWorkbench();

  const [manualOpen, setManualOpen] = useState(false);
  const [manualAmountText, setManualAmountText] = useState('');
  const [manualCurrency, setManualCurrency] = useState<CurrencyCode>('TRY');
  const [manualDate, setManualDate] = useState(toDateString(new Date()));
  const [manualNote, setManualNote] = useState('');
  const [manualError, setManualError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !target) return;
    setManualOpen(false);
    setManualAmountText('');
    setManualCurrency(target.platformType === 'google_play' ? 'BOB' : 'TRY');
    setManualDate(toDateString(new Date()));
    setManualNote('');
    setManualError('');
    setConfirmDeleteId(null);
  }, [visible, target]);

  const platSummary = useMemo(() => {
    if (!target) return null;
    const clean = target.platformAccount.trim().toLowerCase();
    return (
      platformSummaries.find(
        (p) =>
          p.platformType === target.platformType &&
          p.platformAccount.toLowerCase() === clean
      ) ?? null
    );
  }, [target, platformSummaries]);

  const boundAccounts = useMemo(() => {
    if (!target) return [];
    const clean = target.platformAccount.trim().toLowerCase();
    return accounts
      .filter(
        (a) =>
          a.platformType === target.platformType &&
          a.platformAccount.trim().toLowerCase() === clean
      )
      .sort(
        (a, b) =>
          parseDateString(a.renewalDate).getTime() -
          parseDateString(b.renewalDate).getTime()
      );
  }, [accounts, target]);

  const records = useMemo(() => {
    if (!target) return [];
    const clean = target.platformAccount.trim().toLowerCase();
    return platformBalanceRecords
      .filter(
        (r) =>
          r.platformType === target.platformType &&
          r.platformAccount.trim().toLowerCase() === clean
      )
      .sort((a, b) => {
        const dDiff = b.date.localeCompare(a.date);
        if (dDiff !== 0) return dDiff;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [platformBalanceRecords, target]);

  const renewAccountOptions = useMemo<DropdownOption<string>[]>(
    () =>
      boundAccounts.map((acc) => {
        const ch = getChannelMeta(acc.subscriptionChannel, acc.product);
        return {
          value: acc.id,
          label: acc.alias || acc.accountEmail,
          subtitle: `${acc.tier} · 续费日 ${acc.renewalDate} · ${formatMoney(acc.price, acc.currency)}`,
          logo: ch.logo,
          badgeText: '去抵扣续费',
          badgeBg: '#ECFDF5',
          badgeColor: '#059669',
        };
      }),
    [boundAccounts]
  );

  const exitedBindings = platSummary?.exitedBindings ?? [];

  const newChannelOptions = useMemo<DropdownOption<string>[]>(
    () =>
      ALL_PLATFORM_CHANNELS.map((slot) => {
        const count = boundAccounts.filter(
          (a) =>
            a.product === slot.product && a.subscriptionChannel === slot.channel
        ).length;
        const oldBind = exitedBindings.find(
          (b) =>
            b.status === 'active' &&
            b.product === slot.product &&
            b.subscriptionChannel === slot.channel
        );
        const elapsed = oldBind
          ? getElapsedDaysSinceExit(oldBind.exitDate)
          : null;
        const oldCycle = oldBind
          ? resolveExitedBindingCycleInfo(oldBind, ledgerEntries)
          : null;
        const ch = CHANNEL_CATALOG[slot.channel];
        return {
          value: `${slot.product}::${slot.channel}`,
          label: ch.label,
          subtitle:
            count === 0 && oldBind && oldCycle
              ? `原绑 ${oldBind.accountEmail} (${oldCycle.compactLabel})`
              : ch.subtitle,
          logo: ch.logo,
          badgeText:
            count > 0
              ? `已开${count}号`
              : oldBind && elapsed
              ? `旧绑·${elapsed.shortLabel}`
              : '空闲可开',
            badgeBg: count > 0 ? '#EEF2FF' : oldBind ? '#FEF3C7' : '#ECFDF5',
            badgeColor: count > 0 ? '#4F46E5' : oldBind ? '#B45309' : '#059669',
          };
        }),
      [boundAccounts, exitedBindings, ledgerEntries]
    );

  const currencyOptions = useMemo<DropdownOption<CurrencyCode>[]>(
    () =>
      ACCOUNT_CURRENCY_OPTIONS.map((c) => {
        const m = CURRENCY_CATALOG[c];
        return {
          value: c,
          label: `${m.symbol} ${m.name}`,
          emoji: m.flag,
        };
      }),
    []
  );

  if (!target) return null;

  const platMeta = PLATFORM_CATALOG[target.platformType];
  const balances = platSummary?.balances ?? [];
  const hasAvailable = balances.some((b) => b.available > 0);

  const handleSaveManualRefund = async () => {
    const amt = Number(manualAmountText);
    if (manualAmountText.trim() === '' || Number.isNaN(amt) || amt <= 0) {
      setManualError('请输入大于 0 的退回余额');
      return;
    }
    if (!isValidDateString(manualDate)) {
      setManualError('请选择有效日期');
      return;
    }
    triggerImpactHaptic();
    await addManualPlatformRefund({
      platformType: target.platformType,
      platformAccount: target.platformAccount,
      currency: manualCurrency,
      amount: amt,
      date: manualDate,
      note: manualNote.trim() || '手动补录平台退回余额',
    });
    setManualOpen(false);
    setManualAmountText('');
    setManualNote('');
    setManualError('');
  };

  return (
    <SwipeableBottomSheet
      visible={visible}
      onClose={onClose}
      maxHeightPct="90%"
      header={
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Image
              source={platMeta.logo}
              style={styles.platLogo}
              resizeMode="contain"
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>平台退回余额与转充明细</Text>
              <Text numberOfLines={1} style={styles.subtitle}>
                {platMeta.label} · {target.platformAccount}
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
        {/* 1. 余额总览卡片 */}
        <Pressable onPress={toggleDisplayCurrency} style={styles.heroCard}>
          <View style={styles.heroTopLine}>
            <Text style={styles.heroLabel}>
              该平台退回余额池（点此切换原币 / 折合¥）
            </Text>
            <View style={styles.currTogglePill}>
              <Text style={styles.currToggleText}>
                {currencySettings.displayInCNY ? '折合¥' : '原币'}
              </Text>
            </View>
          </View>

          {balances.length === 0 ? (
            <Text style={styles.zeroBalanceText}>
              当前暂无退回余额记录（AI账号按比例退出后将自动归入此处）
            </Text>
          ) : (
            <View style={styles.currencyRowsStack}>
              {balances.map((b) => (
                <View key={b.currency} style={styles.currencyStatBox}>
                  <View style={styles.statCell}>
                    <Text style={styles.statCellLabel}>当前待用余额</Text>
                    <Text style={styles.statCellAvail}>
                      {formatMoney(b.available, b.currency, currencySettings)}
                    </Text>
                  </View>
                  <View style={styles.statDivider} />
                  <View style={styles.statCell}>
                    <Text style={styles.statCellLabel}>累计共退回</Text>
                    <Text style={styles.statCellVal}>
                      {formatMoney(
                        b.totalRefunded,
                        b.currency,
                        currencySettings
                      )}
                    </Text>
                  </View>
                  <View style={styles.statDivider} />
                  <View style={styles.statCell}>
                    <Text style={styles.statCellLabel}>已转充抵扣</Text>
                    <Text style={styles.statCellUsed}>
                      {formatMoney(b.totalUsed, b.currency, currencySettings)}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          )}
        </Pressable>

        {/* 2. 将退回余额手动转为充值：用于续费现有号 / 新开账号 */}
        <View style={styles.actionCard}>
          <Text style={styles.sectionTitle}>
            将平台退回余额作为投入使用（不重复计算总支出）
          </Text>
          <View style={styles.actionBtnsRow}>
            {boundAccounts.length === 1 && onRequestRenewWithCredit ? (
              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  const acc = boundAccounts[0];
                  onClose();
                  setTimeout(() => {
                    onRequestRenewWithCredit(acc);
                  }, 210);
                }}
                style={[
                  styles.primaryActionBtn,
                  !hasAvailable && styles.actionBtnMuted,
                ]}
              >
                <Ionicons name="refresh-outline" size={14} color="#065F46" />
                <Text style={styles.primaryActionText}>给现有账号续费抵扣</Text>
              </Pressable>
            ) : boundAccounts.length > 1 && onRequestRenewWithCredit ? (
              <View style={{ flex: 1 }}>
                <DropdownSelect<string>
                  compact
                  value=""
                  options={renewAccountOptions}
                  customTriggerLabel="给现有账号续费抵扣"
                  menuTitle="选择要使用退回余额续费的 AI 账号"
                  minMenuWidth={280}
                  accentColor="#059669"
                  onChange={(accId) => {
                    const found = boundAccounts.find((a) => a.id === accId);
                    if (!found) return;
                    onClose();
                    setTimeout(() => {
                      onRequestRenewWithCredit(found);
                    }, 210);
                  }}
                />
              </View>
            ) : null}

            {onRequestCreateAccountWithCredit && (
              <View style={{ flex: 1 }}>
                <DropdownSelect<string>
                  compact
                  value=""
                  options={newChannelOptions}
                  customTriggerLabel="+ 新开账号并抵扣"
                  menuTitle="选择途径在此平台新开 AI 账号并抵扣余额"
                  minMenuWidth={275}
                  accentColor="#4F46E5"
                  onChange={(composite) => {
                    const [prod, ch] = composite.split('::') as [
                      AIProductId,
                      SubscriptionChannel,
                    ];
                    onClose();
                    setTimeout(() => {
                      onRequestCreateAccountWithCredit({
                        product: prod,
                        platformType: target.platformType,
                        platformAccount: target.platformAccount,
                        subscriptionChannel: ch,
                        preferUsePlatformCredit: true,
                      });
                    }, 210);
                  }}
                />
              </View>
            )}
          </View>

          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              setManualOpen((prev) => !prev);
            }}
            style={styles.manualToggleBtn}
          >
            <Ionicons
              name={manualOpen ? 'chevron-up' : 'add-circle-outline'}
              size={14}
              color="#4F46E5"
            />
            <Text style={styles.manualToggleText}>
              {manualOpen
                ? '收起手动补录面板'
                : '手动补录历史平台退回余额（如之前退在礼品卡内的存量余额）'}
            </Text>
          </Pressable>

          {manualOpen && (
            <View style={styles.manualFormBox}>
              <View style={styles.twoCols}>
                <View style={{ flex: 1.15 }}>
                  <TextInput
                    value={manualAmountText}
                    onChangeText={(txt) => {
                      setManualAmountText(txt);
                      setManualError('');
                    }}
                    keyboardType="decimal-pad"
                    placeholder="补录退回金额"
                    placeholderTextColor={THEME.textMuted}
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <DropdownSelect<CurrencyCode>
                    value={manualCurrency}
                    options={currencyOptions}
                    menuTitle="选择币种"
                    minMenuWidth={200}
                    onChange={setManualCurrency}
                  />
                </View>
              </View>

              <DatePickerField
                value={manualDate}
                onChange={setManualDate}
                accentColor="#059669"
                mode="event"
              />

              <TextInput
                value={manualNote}
                onChangeText={setManualNote}
                placeholder="备注说明（选填，如：上月封号退回余款）"
                placeholderTextColor={THEME.textMuted}
                style={styles.input}
              />

              {manualError ? (
                <Text style={styles.errorText}>{manualError}</Text>
              ) : null}

              <Pressable
                onPress={handleSaveManualRefund}
                style={styles.manualSaveBtn}
              >
                <Text style={styles.manualSaveBtnText}>确认记入平台余额池</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* 2.5 该平台历史退出「AI号 + 途径」绑定记录 */}
        {exitedBindings.length > 0 && (
          <View style={styles.recordsSection}>
            <Text style={styles.sectionTitle}>
              该平台历史退出绑定留存 (有效{' '}
              {exitedBindings.filter((b) => b.status === 'active').length} / 共{' '}
              {exitedBindings.length})
            </Text>
            <View style={styles.recordsStack}>
              {exitedBindings.map((bind) => {
                const isVoided = bind.status === 'voided';
                const chMeta = getChannelMeta(
                  bind.subscriptionChannel,
                  bind.product
                );
                const elapsed = getElapsedDaysSinceExit(bind.exitDate);
                const cycle = resolveExitedBindingCycleInfo(
                  bind,
                  ledgerEntries
                );
                return (
                  <View
                    key={bind.id}
                    style={[
                      styles.bindCardRow,
                      isVoided && styles.voidedRecordRow,
                    ]}
                  >
                    <View style={styles.bindTopRow}>
                      <View style={styles.bindLeftTitle}>
                        <Image
                          source={chMeta.logo}
                          style={[
                            styles.bindChLogo,
                            isVoided && { opacity: 0.45 },
                          ]}
                          resizeMode="contain"
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.recTitle,
                            isVoided && styles.voidedTitleText,
                          ]}
                        >
                          {bind.accountAlias || bind.accountEmail}
                        </Text>
                        <Text style={styles.bindTierChip}>{bind.tier}</Text>
                      </View>
                      <View
                        style={[
                          styles.recTypePill,
                          isVoided ? styles.pillVoid : styles.pillBindActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.recTypePillText,
                            { color: isVoided ? '#64748B' : '#92400E' },
                          ]}
                        >
                          {isVoided
                            ? '已作废'
                            : `绑定中·${elapsed.shortLabel}`}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.bindBottomRow}>
                      <Text style={[styles.recSub, { flex: 1 }]}>
                        {cycle.periodLabel} · {chMeta.label}
                        {bind.platformType === 'google_play' && bind.paymentCard
                          ? ` · 💳${bind.paymentCard}`
                          : ''}
                        {bind.accountAlias ? ` · ${bind.accountEmail}` : ''}
                      </Text>

                      <View style={styles.bindRightBtns}>
                        {!isVoided ? (
                          <>
                            {onRequestCreateAccountWithCredit && (
                              <Pressable
                                hitSlop={5}
                                onPress={() => {
                                  triggerSelectionHaptic();
                                  onClose();
                                  setTimeout(() => {
                                    onRequestCreateAccountWithCredit({
                                      product: bind.product,
                                      platformType: bind.platformType,
                                      platformAccount: bind.platformAccount,
                                      subscriptionChannel:
                                        bind.subscriptionChannel,
                                      accountEmail: bind.accountEmail,
                                      alias: bind.accountAlias,
                                      tier: bind.tier,
                                      price: bind.price,
                                      currency: bind.currency,
                                      paymentCard: bind.paymentCard,
                                      reopenBindingId: bind.id,
                                      preferUsePlatformCredit: hasAvailable,
                                    });
                                  }, 210);
                                }}
                                style={styles.bindReopenBtn}
                              >
                                <Text style={styles.bindReopenBtnText}>
                                  原路重开
                                </Text>
                              </Pressable>
                            )}
                            <Pressable
                              hitSlop={5}
                              onPress={() => {
                                triggerSelectionHaptic();
                                setPlatformChannelBindingStatus(
                                  bind.id,
                                  'voided'
                                );
                              }}
                              style={styles.bindVoidBtn}
                            >
                              <Text style={styles.bindVoidBtnText}>设作废</Text>
                            </Pressable>
                          </>
                        ) : (
                          <>
                            <Pressable
                              hitSlop={5}
                              onPress={() => {
                                triggerSelectionHaptic();
                                setPlatformChannelBindingStatus(
                                  bind.id,
                                  'active'
                                );
                              }}
                            >
                              <Text style={styles.restoreLink}>恢复</Text>
                            </Pressable>
                            <Pressable
                              hitSlop={5}
                              onPress={() => {
                                triggerSelectionHaptic();
                                deletePlatformChannelBinding(bind.id);
                              }}
                            >
                              <Text style={styles.delRecordLink}>删除</Text>
                            </Pressable>
                          </>
                        )}
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {/* 3. 退回与转充抵扣历史明细 */}
        <View style={styles.recordsSection}>
          <Text style={styles.sectionTitle}>
            退入与转充抵扣流水 ({records.length}笔)
          </Text>
          {records.length === 0 ? (
            <Text style={styles.emptyRecordsText}>暂无平台余额变动流水</Text>
          ) : (
            <View style={styles.recordsStack}>
              {records.map((rec) => {
                const isRefundIn = rec.type === 'refund_in';
                const confirming = confirmDeleteId === rec.id;
                return (
                  <View key={rec.id} style={styles.recordRow}>
                    <View
                      style={[
                        styles.recIconCircle,
                        isRefundIn ? styles.recIconIn : styles.recIconUse,
                      ]}
                    >
                      <Ionicons
                        name={isRefundIn ? 'arrow-undo-outline' : 'flash-outline'}
                        size={14}
                        color={isRefundIn ? '#059669' : '#4F46E5'}
                      />
                    </View>
                    <View style={styles.recTextCol}>
                      <View style={styles.recTopLine}>
                        <Text numberOfLines={1} style={styles.recTitle}>
                          {rec.note ||
                            (isRefundIn ? 'AI账号退回平台' : '转充抵扣使用')}
                        </Text>
                        <View
                          style={[
                            styles.recTypePill,
                            isRefundIn ? styles.pillIn : styles.pillUse,
                          ]}
                        >
                          <Text
                            style={[
                              styles.recTypePillText,
                              { color: isRefundIn ? '#065F46' : '#3730A3' },
                            ]}
                          >
                            {isRefundIn ? '退入余额' : '转充抵扣'}
                          </Text>
                        </View>
                      </View>
                      <Text numberOfLines={1} style={styles.recSub}>
                        {rec.date}
                        {rec.accountEmail ? ` · ${rec.accountEmail}` : ''}
                        {rec.tier ? ` (${rec.tier})` : ''}
                      </Text>
                    </View>

                    <View style={styles.recRight}>
                      <Text
                        style={[
                          styles.recAmount,
                          { color: isRefundIn ? '#059669' : '#4F46E5' },
                        ]}
                      >
                        {isRefundIn ? '+' : '-'}
                        {formatMoney(rec.amount, rec.currency, currencySettings)}
                      </Text>
                      {rec.source === 'manual_refund' && (
                        <Pressable
                          hitSlop={6}
                          onPress={async () => {
                            triggerSelectionHaptic();
                            if (!confirming) {
                              setConfirmDeleteId(rec.id);
                              return;
                            }
                            await deletePlatformBalanceRecord(rec.id);
                            setConfirmDeleteId(null);
                          }}
                        >
                          <Text style={styles.delRecordLink}>
                            {confirming ? '点此确认删' : '删除'}
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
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
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
  },
  platLogo: {
    width: 24,
    height: 24,
    borderRadius: 6,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: THEME.textSecondary,
    marginTop: 1.5,
  },
  body: {
    paddingVertical: 14,
    gap: 13,
  },
  heroCard: {
    backgroundColor: '#0F172A',
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  heroTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  heroLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#94A3B8',
  },
  currTogglePill: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  currToggleText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#E2E8F0',
  },
  zeroBalanceText: {
    fontSize: 12.5,
    color: '#CBD5E1',
    lineHeight: 18,
  },
  currencyRowsStack: {
    gap: 8,
  },
  currencyStatBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  statDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  statCellLabel: {
    fontSize: 10.5,
    color: '#94A3B8',
    fontWeight: '600',
  },
  statCellAvail: {
    fontSize: 15,
    fontWeight: '900',
    color: '#34D399',
  },
  statCellVal: {
    fontSize: 14,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  statCellUsed: {
    fontSize: 14,
    fontWeight: '800',
    color: '#A5B4FC',
  },
  actionCard: {
    backgroundColor: '#FAFBFD',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 9,
  },
  sectionTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  actionBtnsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#D1FAE5',
    borderWidth: 1,
    borderColor: '#6EE7B7',
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 8,
  },
  actionBtnMuted: {
    opacity: 0.75,
  },
  primaryActionText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#065F46',
  },
  manualToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingTop: 2,
  },
  manualToggleText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#4F46E5',
  },
  manualFormBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  twoCols: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8.5,
    minHeight: 40,
    fontSize: 13,
    color: THEME.textPrimary,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.danger,
  },
  manualSaveBtn: {
    backgroundColor: '#059669',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  manualSaveBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  recordsSection: {
    gap: 8,
  },
  emptyRecordsText: {
    fontSize: 12,
    color: THEME.textMuted,
    paddingVertical: 8,
  },
  recordsStack: {
    gap: 8,
  },
  recordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9.5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  recIconCircle: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recIconIn: {
    backgroundColor: '#ECFDF5',
  },
  recIconUse: {
    backgroundColor: '#EEF2FF',
  },
  recTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  recTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  recTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  recTypePill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  pillIn: {
    backgroundColor: '#D1FAE5',
  },
  pillUse: {
    backgroundColor: '#E0E7FF',
  },
  recTypePillText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  recSub: {
    fontSize: 11,
    color: THEME.textSecondary,
  },
  recRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  recAmount: {
    fontSize: 13.5,
    fontWeight: '900',
  },
  delRecordLink: {
    fontSize: 10.5,
    fontWeight: '700',
    color: THEME.danger,
  },
  voidedRecordRow: {
    backgroundColor: '#F8FAFC',
    borderStyle: 'dashed',
  },
  voidedTitleText: {
    color: '#94A3B8',
    textDecorationLine: 'line-through',
  },
  bindChLogo: {
    width: 18,
    height: 18,
    borderRadius: 4.5,
  },
  bindCardRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9.5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 5,
  },
  bindTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bindLeftTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  bindTierChip: {
    fontSize: 10,
    fontWeight: '800',
    color: THEME.textSecondary,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  bindBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pillBindActive: {
    backgroundColor: '#FEF3C7',
  },
  pillVoid: {
    backgroundColor: '#F1F5F9',
  },
  bindRightBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  bindReopenBtn: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    paddingHorizontal: 6.5,
    paddingVertical: 3.5,
    borderRadius: 6,
  },
  bindReopenBtnText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#4F46E5',
  },
  bindVoidBtn: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 6,
    paddingVertical: 3.5,
    borderRadius: 6,
  },
  bindVoidBtnText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#B45309',
  },
  restoreLink: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#475569',
  },
});
