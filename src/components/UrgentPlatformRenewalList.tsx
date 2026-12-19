import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CURRENCY_CATALOG,
  getChannelMeta,
  PLATFORM_CATALOG,
  PRODUCT_CATALOG,
  THEME,
} from '../constants/catalog';
import { FocusedContextInfo, useWorkbench } from '../state/useWorkbenchStore';
import { AIAccount, PaymentPlatform } from '../types/models';
import { countMergedCustomersForStats } from '../utils/customerIdentity';
import {
  countAccountCustomers,
  formatMoney,
  formatMultiCurrencyTotals,
  getRenewalStatus,
  parseDateString,
  RenewalStatus,
} from '../utils/formatters';
import {
  AnimatedCollapsible,
  CascadeCardEntrance,
  RotatingChevron,
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from './AnimatedPrimitives';

export interface PlatformRenewalBucket {
  id: string;
  key: string;
  platformType: PaymentPlatform;
  platformAccount: string;
  displayTitle: string;
  accounts: AIAccount[];
  urgentAccounts: AIAccount[];
  nearestAccount: AIAccount;
  nearestStatus: RenewalStatus;
  nearestTs: number;
}

/**
 * 将所有 AI 账号按平台号聚合，并严格按照该平台号下「最近需要续费」的时间升序排列
 */
export function buildPlatformRenewalBuckets(
  accounts: AIAccount[]
): PlatformRenewalBucket[] {
  const map = new Map<
    string,
    {
      platformType: PaymentPlatform;
      platformAccount: string;
      accounts: AIAccount[];
    }
  >();

  for (const acc of accounts) {
    const cleanName = acc.platformAccount.trim();
    const key = `${acc.platformType}::${(
      cleanName || '__unbound__'
    ).toLowerCase()}`;
    const existing = map.get(key);
    if (existing) {
      existing.accounts.push(acc);
    } else {
      map.set(key, {
        platformType: acc.platformType,
        platformAccount: cleanName,
        accounts: [acc],
      });
    }
  }

  const buckets: PlatformRenewalBucket[] = [];
  for (const [key, entry] of map.entries()) {
    if (entry.accounts.length === 0) continue;

    const sortedAccounts = [...entry.accounts].sort((a, b) => {
      const diff =
        parseDateString(a.renewalDate).getTime() -
        parseDateString(b.renewalDate).getTime();
      if (diff !== 0) return diff;
      return (a.alias || a.accountEmail).localeCompare(
        b.alias || b.accountEmail
      );
    });

    const urgentAccounts = sortedAccounts.filter(
      (a) => getRenewalStatus(a.renewalDate).isUrgent
    );
    const nearestAccount = sortedAccounts[0];
    const nearestStatus = getRenewalStatus(nearestAccount.renewalDate);
    const nearestTs = parseDateString(nearestAccount.renewalDate).getTime();
    const displayTitle = entry.platformAccount || '未绑定平台账号';

    buckets.push({
      id: `urg_plat_${key}`,
      key,
      platformType: entry.platformType,
      platformAccount: entry.platformAccount,
      displayTitle,
      accounts: sortedAccounts,
      urgentAccounts,
      nearestAccount,
      nearestStatus,
      nearestTs,
    });
  }

  return buckets.sort((a, b) => {
    if (a.nearestTs !== b.nearestTs) return a.nearestTs - b.nearestTs;
    if (b.urgentAccounts.length !== a.urgentAccounts.length) {
      return b.urgentAccounts.length - a.urgentAccounts.length;
    }
    if (b.accounts.length !== a.accounts.length) {
      return b.accounts.length - a.accounts.length;
    }
    return a.displayTitle.localeCompare(b.displayTitle);
  });
}

interface UrgentPlatformRenewalListProps {
  accounts: AIAccount[];
  expandedIds: Record<string, boolean>;
  onToggleGroup: (id: string, focusInfo: FocusedContextInfo) => void;
  onEditAccount: (account: AIAccount) => void;
  onRenewAccountWithCheck: (account: AIAccount) => void;
  onResubscribeAccount: (account: AIAccount) => void;
  onOffboardAccount: (account: AIAccount) => void;
  onInspectPlatformBalance?: (
    platformType: PaymentPlatform,
    platformAccount: string
  ) => void;
}

export const UrgentPlatformRenewalList: React.FC<
  UrgentPlatformRenewalListProps
> = ({
  accounts,
  expandedIds,
  onToggleGroup,
  onEditAccount,
  onRenewAccountWithCheck,
  onResubscribeAccount,
  onOffboardAccount,
  onInspectPlatformBalance,
}) => {
  const {
    productFilter,
    focusedGroup,
    platformSummaries,
    currencySettings,
    toggleDisplayCurrency,
  } = useWorkbench();

  const buckets = useMemo(
    () => buildPlatformRenewalBuckets(accounts),
    [accounts]
  );

  if (buckets.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Ionicons name="wallet-outline" size={34} color={THEME.textMuted} />
        <Text style={styles.emptyTitle}>当前产品筛选下暂无关联平台号</Text>
        <Text style={styles.emptyDesc}>
          可切换上方「全部产品 / Gemini / ChatGPT」或点击右上角「+ 新账号」添加
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.stack}>
      {buckets.map((bucket, index) => {
        const platMeta = PLATFORM_CATALOG[bucket.platformType];
        const expanded = Boolean(expandedIds[bucket.id]);
        const isFocused = focusedGroup?.id === bucket.id;
        const hasUrgent = bucket.urgentAccounts.length > 0;
        const isOverdue = bucket.nearestStatus.urgency === 'overdue';

        const sevenDayTotalText = hasUrgent
          ? formatMultiCurrencyTotals(
              bucket.urgentAccounts.map((a) => ({
                price: a.price,
                currency: a.currency,
              })),
              currencySettings
            )
          : currencySettings.displayInCNY
          ? '¥0'
          : `${
              CURRENCY_CATALOG[bucket.nearestAccount.currency]?.symbol ?? '¥'
            }0`;

        const cycleTotalText = formatMultiCurrencyTotals(
          bucket.accounts.map((a) => ({
            price: a.price,
            currency: a.currency,
          })),
          currencySettings
        );

        const platCustomerRefs = bucket.accounts.flatMap((acc) =>
          acc.services.flatMap((svc) =>
            svc.customers.map((customer) => ({
              customer,
              service: svc,
              account: acc,
            }))
          )
        );
        const mergedStats = countMergedCustomersForStats(platCustomerRefs);
        const matchedPlatSummary = bucket.platformAccount
          ? platformSummaries.find(
              (p) =>
                p.platformType === bucket.platformType &&
                p.platformAccount.toLowerCase() ===
                  bucket.platformAccount.toLowerCase()
            )
          : undefined;
        const availBalances =
          matchedPlatSummary?.balances.filter((b) => b.available > 0) ?? [];

        const accentBarColor = hasUrgent
          ? bucket.nearestStatus.textColor
          : platMeta.tint;

        const focusPayload: FocusedContextInfo = {
          id: bucket.id,
          title: `${platMeta.shortLabel} · ${bucket.displayTitle}`,
          subtitle: hasUrgent
            ? `7天内待扣 ${sevenDayTotalText} · 最近 ${bucket.nearestStatus.shortLabel}`
            : `7天内无扣款 · 最近 ${bucket.nearestStatus.shortLabel}`,
          accentColor: accentBarColor,
          accountCount: bucket.accounts.length,
          customerCount: mergedStats.uniqueCustomerCount,
          urgentAccountCount: bucket.urgentAccounts.length,
          urgentCustomerCount: mergedStats.uniqueUrgentCustomerCount,
        };

        return (
          <CascadeCardEntrance
            key={bucket.id}
            index={index}
            triggerKey={`urg-plat-${productFilter}-${buckets.length}`}
          >
            <View
              style={[
                styles.card,
                isFocused && {
                  borderColor: accentBarColor,
                  shadowOpacity: 0.1,
                },
              ]}
            >
              <View
                style={[
                  styles.leftBar,
                  { backgroundColor: accentBarColor },
                  isFocused && { width: 5 },
                ]}
              />

              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  onToggleGroup(bucket.id, focusPayload);
                }}
                style={styles.cardHeader}
              >
                {/* 第一行：平台纯 Logo 图标 + 平台号完整名称 + 最近需续费倒计时 */}
                <View style={styles.headerTopRow}>
                  <View style={styles.titleRow}>
                    <View
                      style={[
                        styles.platformLogoBadge,
                        {
                          backgroundColor: platMeta.bg,
                          borderColor: platMeta.border,
                        },
                      ]}
                    >
                      <Image
                        source={platMeta.logo}
                        style={styles.platformLogo}
                        resizeMode="contain"
                      />
                    </View>
                    <Text numberOfLines={1} style={styles.platformTitle}>
                      {bucket.displayTitle}
                    </Text>
                  </View>

                  <View style={styles.headerRight}>
                    <View
                      style={[
                        styles.nearestBadge,
                        {
                          backgroundColor: bucket.nearestStatus.bgColor,
                          borderColor: bucket.nearestStatus.borderColor,
                        },
                      ]}
                    >
                      <Ionicons
                        name={
                          isOverdue
                            ? 'alert-circle'
                            : hasUrgent
                            ? 'time-outline'
                            : 'calendar-outline'
                        }
                        size={11.5}
                        color={bucket.nearestStatus.textColor}
                      />
                      <Text
                        style={[
                          styles.nearestBadgeText,
                          { color: bucket.nearestStatus.textColor },
                        ]}
                      >
                        最近 {bucket.nearestStatus.shortLabel}
                      </Text>
                    </View>
                    <RotatingChevron expanded={expanded} />
                  </View>
                </View>

                {/* 核心聚焦条：该平台号 7 天内待扣费总额 */}
                <View
                  style={[
                    styles.deductionFocusBox,
                    hasUrgent
                      ? isOverdue
                        ? styles.deductionFocusOverdue
                        : styles.deductionFocusUrgent
                      : styles.deductionFocusCalm,
                  ]}
                >
                  <View style={styles.deductionLeft}>
                    <View style={styles.deductionLabelRow}>
                      <Ionicons
                        name={hasUrgent ? 'flash' : 'shield-checkmark-outline'}
                        size={12.5}
                        color={
                          hasUrgent
                            ? bucket.nearestStatus.textColor
                            : THEME.textSecondary
                        }
                      />
                      <Text
                        style={[
                          styles.deductionLabel,
                          hasUrgent && {
                            color: isOverdue ? '#9F1239' : '#92400E',
                          },
                        ]}
                      >
                        7天内待扣费总额
                      </Text>
                      <View
                        style={[
                          styles.urgentCountPill,
                          hasUrgent
                            ? {
                                backgroundColor: isOverdue
                                  ? '#FFE4E6'
                                  : '#FDE68A',
                              }
                            : { backgroundColor: '#E2E8F0' },
                        ]}
                      >
                        <Text
                          style={[
                            styles.urgentCountPillText,
                            {
                              color: hasUrgent
                                ? isOverdue
                                  ? '#BE123C'
                                  : '#92400E'
                                : '#475569',
                            },
                          ]}
                        >
                          {bucket.urgentAccounts.length}/{bucket.accounts.length}号
                        </Text>
                      </View>
                    </View>

                    <Text numberOfLines={1} style={styles.deductionSubMeta}>
                      最早 {bucket.nearestAccount.renewalDate} · 关联{' '}
                      {bucket.accounts.length} 号 · 周期共 {cycleTotalText}
                      {bucket.platformType === 'google_play' &&
                      matchedPlatSummary &&
                      matchedPlatSummary.paymentCards.length > 0
                        ? ` · 💳${matchedPlatSummary.paymentCards.join('/')}`
                        : ''}
                    </Text>
                    {availBalances.length > 0 && bucket.platformAccount ? (
                      <Pressable
                        hitSlop={5}
                        onPress={(e) => {
                          e.stopPropagation();
                          triggerSelectionHaptic();
                          onInspectPlatformBalance?.(
                            bucket.platformType,
                            bucket.platformAccount
                          );
                        }}
                        style={styles.availCreditInlineBtn}
                      >
                        <Ionicons
                          name="wallet-outline"
                          size={11}
                          color="#059669"
                        />
                        <Text style={styles.availCreditInlineText}>
                          平台可用退回余额{' '}
                          {availBalances
                            .map((b) =>
                              formatMoney(
                                b.available,
                                b.currency,
                                currencySettings
                              )
                            )
                            .join('+')}{' '}
                          (续费可抵扣)
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>

                  <Pressable
                    hitSlop={6}
                    onPress={(e) => {
                      e.stopPropagation();
                      toggleDisplayCurrency();
                    }}
                    style={styles.deductionAmountWrap}
                  >
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.78}
                      style={[
                        styles.deductionAmountText,
                        hasUrgent
                          ? { color: bucket.nearestStatus.textColor }
                          : { color: '#64748B' },
                      ]}
                    >
                      {sevenDayTotalText}
                    </Text>
                    <Text style={styles.currencyHintText}>
                      {hasUrgent ? '点切币种' : '7天内无扣款'}
                    </Text>
                  </Pressable>
                </View>
              </Pressable>

              {/* 点击展开：该平台号下关联的所有 AI 账号，及其续费时间和金额 */}
              <AnimatedCollapsible expanded={expanded}>
                <View style={styles.expandedBody}>
                  <View style={styles.sectionTitleRow}>
                    <Ionicons
                      name="key-outline"
                      size={13.5}
                      color={THEME.textSecondary}
                    />
                    <Text style={styles.sectionTitle}>
                      关联的全部 AI 账号 ({bucket.accounts.length}) · 按续费时间排序
                    </Text>
                  </View>

                  <View style={styles.accountRowsGap}>
                    {bucket.accounts.map((acc) => {
                      const st = getRenewalStatus(acc.renewalDate);
                      const prodMeta = PRODUCT_CATALOG[acc.product];
                      const chMeta = getChannelMeta(
                        acc.subscriptionChannel,
                        acc.product
                      );
                      const custCount = countAccountCustomers(acc);

                      return (
                        <Pressable
                          key={acc.id}
                          onPress={() => {
                            triggerSelectionHaptic();
                            onEditAccount(acc);
                          }}
                          style={[
                            styles.accountRow,
                            st.isUrgent && {
                              borderColor: st.borderColor,
                              backgroundColor:
                                st.urgency === 'overdue'
                                  ? '#FFFBFB'
                                  : '#FFFEFA',
                            },
                          ]}
                        >
                          <View style={styles.accTopLine}>
                            <View style={styles.accTitleLine}>
                              <Image
                                source={chMeta.logo}
                                style={styles.channelLogo}
                                resizeMode="contain"
                              />
                              <Text
                                numberOfLines={1}
                                style={styles.accMainText}
                              >
                                {acc.alias || acc.accountEmail}
                              </Text>
                              <View style={styles.tierPill}>
                                <Text style={styles.tierPillText}>
                                  {acc.tier}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.accTopRight}>
                              <Pressable
                                hitSlop={6}
                                onPress={(e) => {
                                  e.stopPropagation();
                                  toggleDisplayCurrency();
                                }}
                                style={styles.accPricePill}
                              >
                                <Text style={styles.accPriceText}>
                                  {formatMoney(
                                    acc.price,
                                    acc.currency,
                                    currencySettings
                                  )}
                                </Text>
                              </Pressable>

                              <View
                                style={[
                                  styles.statusChip,
                                  { backgroundColor: st.bgColor },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.statusChipText,
                                    { color: st.textColor },
                                  ]}
                                >
                                  {st.shortLabel}
                                </Text>
                              </View>
                            </View>
                          </View>

                          <View style={styles.accBottomLine}>
                            <Text numberOfLines={1} style={styles.accSubText}>
                              <Text
                                style={[
                                  styles.accDateHighlight,
                                  st.isUrgent && { color: st.textColor },
                                ]}
                              >
                                续费 {acc.renewalDate}
                              </Text>
                              {acc.platformType === 'google_play' &&
                              acc.paymentCard
                                ? ` · 💳${acc.paymentCard}`
                                : ''}
                              {acc.alias ? ` · ${acc.accountEmail}` : ''} · 在车{' '}
                              {custCount} 客
                            </Text>

                            <View style={styles.accActionBtns}>
                              <Pressable
                                hitSlop={5}
                                onPress={(e) => {
                                  e.stopPropagation();
                                  triggerImpactHaptic();
                                  onRenewAccountWithCheck(acc);
                                }}
                                style={[
                                  styles.quickRenewBtn,
                                  { backgroundColor: prodMeta.accentSoft },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.quickRenewBtnText,
                                    { color: prodMeta.accent },
                                  ]}
                                >
                                  +1月
                                </Text>
                              </Pressable>
                              <Pressable
                                hitSlop={5}
                                onPress={(e) => {
                                  e.stopPropagation();
                                  triggerSelectionHaptic();
                                  onResubscribeAccount(acc);
                                }}
                                style={styles.resubAccBtn}
                              >
                                <Text style={styles.resubAccBtnText}>重订</Text>
                              </Pressable>
                              <Pressable
                                hitSlop={5}
                                onPress={(e) => {
                                  e.stopPropagation();
                                  triggerSelectionHaptic();
                                  onOffboardAccount(acc);
                                }}
                                style={styles.exitAccBtn}
                              >
                                <Text style={styles.exitAccBtnText}>退出</Text>
                              </Pressable>
                            </View>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </AnimatedCollapsible>
            </View>
          </CascadeCardEntrance>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  stack: {
    gap: 12,
  },
  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  emptyDesc: {
    fontSize: 12.5,
    color: THEME.textMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: THEME.border,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  leftBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
  },
  cardHeader: {
    paddingLeft: 14,
    paddingRight: 13,
    paddingVertical: 12,
    gap: 9,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  platformLogoBadge: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  platformLogo: {
    width: 14.5,
    height: 14.5,
    borderRadius: 3.5,
  },
  platformTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: THEME.textPrimary,
    flex: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  nearestBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  nearestBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  deductionFocusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderWidth: 1,
    gap: 10,
  },
  deductionFocusUrgent: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  deductionFocusOverdue: {
    backgroundColor: '#FFF1F2',
    borderColor: '#FECDD3',
  },
  deductionFocusCalm: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  deductionLeft: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  deductionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  deductionLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  urgentCountPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
  },
  urgentCountPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  deductionSubMeta: {
    fontSize: 11,
    color: THEME.textSecondary,
  },
  deductionAmountWrap: {
    alignItems: 'flex-end',
    flexShrink: 1,
    maxWidth: '46%',
  },
  deductionAmountText: {
    fontSize: 16.5,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  currencyHintText: {
    fontSize: 9.5,
    color: THEME.textMuted,
    marginTop: 1,
  },
  expandedBody: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 8,
    backgroundColor: '#FAFBFD',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  accountRowsGap: {
    gap: 6.5,
  },
  accountRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 8.5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 5,
  },
  accTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  accTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5.5,
    flex: 1,
    minWidth: 0,
  },
  channelLogo: {
    width: 15,
    height: 15,
    borderRadius: 3.5,
    flexShrink: 0,
  },
  accMainText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  tierPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 5,
    flexShrink: 0,
  },
  tierPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#334155',
  },
  accTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  accBottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  accDateHighlight: {
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  accSubText: {
    fontSize: 11,
    color: THEME.textMuted,
    flex: 1,
  },
  accPricePill: {
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  accPriceText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  statusChip: {
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  statusChipText: {
    fontSize: 10,
    fontWeight: '800',
  },
  quickRenewBtn: {
    paddingHorizontal: 6.5,
    paddingVertical: 3.5,
    borderRadius: 6,
  },
  quickRenewBtnText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  accActionBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  resubAccBtn: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    paddingHorizontal: 6.5,
    paddingVertical: 3,
    borderRadius: 6,
  },
  resubAccBtnText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#4338CA',
  },
  exitAccBtn: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 6.5,
    paddingVertical: 3,
    borderRadius: 6,
  },
  exitAccBtnText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#B45309',
  },
  availCreditInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 3.5,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 6.5,
    paddingVertical: 2,
    borderRadius: 6,
    marginTop: 2,
  },
  availCreditInlineText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#065F46',
  },
});
