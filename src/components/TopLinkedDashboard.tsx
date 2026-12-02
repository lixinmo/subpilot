import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PERSPECTIVE_TABS, PRODUCT_CATALOG } from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountServiceSlot,
  AIAccount,
  CustomerSubscription,
} from '../types/models';
import {
  countMergedCustomersForStats,
  getCustomerDisplayName,
} from '../utils/customerIdentity';
import {
  formatMultiCurrencyTotals,
  getEffectiveCustomerRenewalDate,
  getRenewalStatus,
} from '../utils/formatters';
import { triggerSelectionHaptic } from './AnimatedPrimitives';

interface TopLinkedDashboardProps {
  filteredAccounts: AIAccount[];
  onOpenExchangeRates: () => void;
}

export const TopLinkedDashboard: React.FC<TopLinkedDashboardProps> = ({
  filteredAccounts,
  onOpenExchangeRates,
}) => {
  const {
    productFilter,
    perspective,
    urgencyFilter,
    setUrgencyFilter,
    urgentAccountPerspective,
    urgentCustomerView,
    focusedGroup,
    setFocusedGroup,
    currencySettings,
    toggleDisplayCurrency,
    dashboardFinanceScope,
    toggleDashboardFinanceScope,
    ledgerEntries,
    setActiveTab,
  } = useWorkbench();

  const effectiveProductFilter = productFilter;

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const focusPillAnim = useRef(new Animated.Value(focusedGroup ? 1 : 0)).current;

  const linkageSignature = `${effectiveProductFilter}-${perspective}-${urgencyFilter}-${urgentAccountPerspective}-${urgentCustomerView}-${focusedGroup?.id ?? 'none'}-${currencySettings.displayInCNY}-${dashboardFinanceScope}`;

  useEffect(() => {
    pulseAnim.setValue(0.972);
    Animated.spring(pulseAnim, {
      toValue: 1,
      damping: 16,
      stiffness: 260,
      mass: 0.7,
      useNativeDriver: true,
    }).start();
  }, [linkageSignature, pulseAnim]);

  useEffect(() => {
    Animated.spring(focusPillAnim, {
      toValue: focusedGroup ? 1 : 0,
      damping: 20,
      stiffness: 240,
      mass: 0.75,
      useNativeDriver: true,
    }).start();
  }, [focusedGroup, focusPillAnim]);

  const activeAccent = useMemo(() => {
    if (focusedGroup?.accentColor) return focusedGroup.accentColor;
    if (urgencyFilter === 'urgent_account') return '#F59E0B';
    if (urgencyFilter === 'urgent_customer') return '#FB7185';
    if (effectiveProductFilter === 'gemini') return PRODUCT_CATALOG.gemini.accent;
    if (effectiveProductFilter === 'chatgpt') return PRODUCT_CATALOG.chatgpt.accent;
    return '#6366F1';
  }, [focusedGroup, urgencyFilter, effectiveProductFilter]);

  const summary = useMemo(() => {
    const allCustomerRefs: {
      customer: CustomerSubscription;
      service: AccountServiceSlot;
      account: AIAccount;
    }[] = [];

    let urgentAccounts = 0;
    let nearestAccountDays: number | null = null;
    let nearestAccountLabel = '暂无账号';

    for (const acc of filteredAccounts) {
      const st = getRenewalStatus(acc.renewalDate);
      if (st.isUrgent) urgentAccounts += 1;
      if (nearestAccountDays === null || st.daysLeft < nearestAccountDays) {
        nearestAccountDays = st.daysLeft;
        nearestAccountLabel = `${acc.alias || acc.accountEmail.split('@')[0]} · ${st.shortLabel}`;
      }
      for (const svc of acc.services) {
        for (const c of svc.customers) {
          allCustomerRefs.push({ customer: c, service: svc, account: acc });
        }
      }
    }

    // 同一客户跨服务归并统计（微信号/手机号/备注/谷歌号任一相同视为同一客户）
    const mergedStats = countMergedCustomersForStats(allCustomerRefs);

    let nearestCustomerDays: number | null = null;
    let nearestCustomerLabel = '暂无在车客户';

    for (const item of allCustomerRefs) {
      const effDate = getEffectiveCustomerRenewalDate(
        item.customer,
        item.service.type,
        item.account.renewalDate
      );
      const st = getRenewalStatus(effDate);
      if (nearestCustomerDays === null || st.daysLeft < nearestCustomerDays) {
        nearestCustomerDays = st.daysLeft;
        nearestCustomerLabel = `${getCustomerDisplayName(item.customer)} · ${st.shortLabel}`;
      }
    }

    const currentCostText = formatMultiCurrencyTotals(
      filteredAccounts.map((a) => ({ price: a.price, currency: a.currency })),
      currencySettings
    );
    const currentRevenueText = formatMultiCurrencyTotals(
      allCustomerRefs.map((x) => ({
        price: x.customer.price,
        currency: x.customer.currency,
      })),
      currencySettings
    );

    const matchedLedger =
      effectiveProductFilter === 'all'
        ? ledgerEntries
        : ledgerEntries.filter(
            (e) => !e.product || e.product === effectiveProductFilter
          );

    const ledgerCostText = formatMultiCurrencyTotals(
      matchedLedger
        .filter((e) => e.type === 'expense')
        .map((e) => ({ price: e.amount, currency: e.currency })),
      currencySettings
    );
    const ledgerRevenueText = formatMultiCurrencyTotals(
      matchedLedger
        .filter((e) => e.type === 'income')
        .map((e) => ({ price: e.amount, currency: e.currency })),
      currencySettings
    );

    return {
      accountCount: filteredAccounts.length,
      customerCount: mergedStats.uniqueCustomerCount,
      subscriptionCount: mergedStats.subscriptionCount,
      urgentAccounts,
      urgentCustomers: mergedStats.uniqueUrgentCustomerCount,
      nearestAccountLabel,
      nearestCustomerLabel,
      currentCostText,
      currentRevenueText,
      ledgerCostText,
      ledgerRevenueText,
    };
  }, [
    filteredAccounts,
    currencySettings,
    ledgerEntries,
    effectiveProductFilter,
  ]);

  const effectivePerspectiveId =
    urgencyFilter === 'urgent_account' ? urgentAccountPerspective : perspective;

  const perspectiveMeta =
    PERSPECTIVE_TABS.find((t) => t.id === effectivePerspectiveId) ??
    PERSPECTIVE_TABS[0];

  const displayAccountCount = focusedGroup
    ? focusedGroup.accountCount
    : summary.accountCount;
  const displayCustomerCount = focusedGroup
    ? focusedGroup.customerCount
    : summary.customerCount;
  const displayUrgentAccount = focusedGroup
    ? focusedGroup.urgentAccountCount
    : summary.urgentAccounts;
  const displayUrgentCustomer = focusedGroup
    ? focusedGroup.urgentCustomerCount
    : summary.urgentCustomers;

  const isCurrentScope = dashboardFinanceScope === 'current';

  const urgentCustomerModeLabel =
    urgentCustomerView === 'by_expiry'
      ? '按到期时间'
      : urgentCustomerView === 'by_account'
      ? '按AI账号'
      : '按服务';

  return (
    <Animated.View
      style={[
        styles.card,
        {
          borderColor: focusedGroup ? `${activeAccent}66` : '#1E293B',
          transform: [{ scale: pulseAnim }],
        },
      ]}
    >
      <View style={[styles.accentTopBar, { backgroundColor: activeAccent }]} />

      <View style={styles.topRow}>
        <View style={styles.scopeBadge}>
          {effectiveProductFilter === 'all' ? (
            <Ionicons
              name={urgencyFilter === 'urgent_account' ? 'time' : 'apps'}
              size={13}
              color={activeAccent}
            />
          ) : (
            <Image
              source={PRODUCT_CATALOG[effectiveProductFilter].logo}
              style={styles.scopeLogo}
              resizeMode="contain"
            />
          )}
          <Text style={styles.scopeText}>
            {urgencyFilter === 'urgent_account'
              ? `${
                  effectiveProductFilter === 'all'
                    ? '全部产品'
                    : PRODUCT_CATALOG[effectiveProductFilter].name
                } · 账号待续费`
              : urgencyFilter === 'urgent_customer'
              ? `${
                  effectiveProductFilter === 'all'
                    ? '全部产品'
                    : PRODUCT_CATALOG[effectiveProductFilter].name
                } · 客户待续费`
              : `${
                  effectiveProductFilter === 'all'
                    ? '全部产品'
                    : PRODUCT_CATALOG[effectiveProductFilter].name
                } · ${perspectiveMeta.label}视角`}
          </Text>
        </View>

        {focusedGroup ? (
          <Animated.View
            style={[
              styles.focusChip,
              {
                borderColor: `${activeAccent}88`,
                opacity: focusPillAnim,
                transform: [{ scale: focusPillAnim }],
              },
            ]}
          >
            <Pressable
              onPress={() => {
                triggerSelectionHaptic();
                setFocusedGroup(null);
              }}
              style={styles.focusChipInner}
            >
              <Ionicons name="link-outline" size={12} color="#C7D2FE" />
              <Text numberOfLines={1} style={styles.focusChipText}>
                联动: {focusedGroup.title}
              </Text>
              <Ionicons name="close-circle" size={14} color="#94A3B8" />
            </Pressable>
          </Animated.View>
        ) : (
          <Text numberOfLines={1} style={styles.subtleHint}>
            {urgencyFilter === 'urgent_account'
              ? urgentAccountPerspective === 'by_account'
                ? 'AI账号 · 按续费时间排序'
                : '按平台号 · 聚焦7天待扣总额'
              : urgencyFilter === 'urgent_customer'
              ? `7天内临期过滤 · ${urgentCustomerModeLabel}`
              : perspectiveMeta.subtitle}
          </Text>
        )}
      </View>

      {/* 核心联动指标双卡 */}
      <View style={styles.metricsRow}>
        <Pressable
          onPress={() => {
            triggerSelectionHaptic();
            setUrgencyFilter(
              urgencyFilter === 'urgent_account' ? 'all' : 'urgent_account'
            );
          }}
          style={[
            styles.metricTile,
            urgencyFilter === 'urgent_account' && styles.metricTileActiveAmber,
          ]}
        >
          <View style={styles.metricTitleRow}>
            <Text style={styles.metricLabel}>账号待续费</Text>
            {urgencyFilter === 'urgent_account' ? (
              <View style={styles.activeTileExitPillAmber}>
                <Text style={styles.activeTileExitTextAmber}>已选 · 点退出</Text>
                <Ionicons name="close-circle" size={11.5} color="#FCD34D" />
              </View>
            ) : (
              <Ionicons
                name="calendar-outline"
                size={14}
                color={displayUrgentAccount > 0 ? '#FBBF24' : '#94A3B8'}
              />
            )}
          </View>
          <View style={styles.metricValueRow}>
            <Text
              style={[
                styles.metricBigNumber,
                displayUrgentAccount > 0 && { color: '#FCD34D' },
              ]}
            >
              {displayUrgentAccount}
            </Text>
            <Text style={styles.metricFraction}>/ {displayAccountCount} 个</Text>
          </View>
          <Text numberOfLines={1} style={styles.metricFoot}>
            {focusedGroup ? focusedGroup.subtitle : summary.nearestAccountLabel}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            triggerSelectionHaptic();
            setUrgencyFilter(
              urgencyFilter === 'urgent_customer' ? 'all' : 'urgent_customer'
            );
          }}
          style={[
            styles.metricTile,
            urgencyFilter === 'urgent_customer' && styles.metricTileActiveRose,
          ]}
        >
          <View style={styles.metricTitleRow}>
            <Text style={styles.metricLabel}>客户待续费</Text>
            {urgencyFilter === 'urgent_customer' ? (
              <View style={styles.activeTileExitPillRose}>
                <Text style={styles.activeTileExitTextRose}>已选 · 点退出</Text>
                <Ionicons name="close-circle" size={11.5} color="#FDA4AF" />
              </View>
            ) : (
              <Ionicons
                name="people-outline"
                size={14}
                color={displayUrgentCustomer > 0 ? '#FDA4AF' : '#94A3B8'}
              />
            )}
          </View>
          <View style={styles.metricValueRow}>
            <Text
              style={[
                styles.metricBigNumber,
                displayUrgentCustomer > 0 && { color: '#FDA4AF' },
              ]}
            >
              {displayUrgentCustomer}
            </Text>
            <Text style={styles.metricFraction}>
              / {displayCustomerCount} 位
              {!focusedGroup &&
              summary.subscriptionCount > summary.customerCount
                ? `(${summary.subscriptionCount}项)`
                : ''}
            </Text>
          </View>
          <Text numberOfLines={1} style={styles.metricFoot}>
            {summary.nearestCustomerLabel}
          </Text>
        </Pressable>
      </View>

      {/* 底部快速总览收支条：支持一键切换「当期在车 / 账本总计」、点金额切换「原币 / 人民币¥」、以及跳转账本与设置汇率 */}
      <View style={styles.financeContainer}>
        <View style={styles.financeTopBar}>
          <Pressable
            hitSlop={6}
            onPress={toggleDashboardFinanceScope}
            style={[
              styles.scopeSwitchChip,
              !isCurrentScope && styles.scopeSwitchChipLedger,
            ]}
          >
            <Ionicons
              name="swap-vertical"
              size={11}
              color={isCurrentScope ? '#A5B4FC' : '#6EE7B7'}
            />
            <Text
              style={[
                styles.scopeSwitchText,
                !isCurrentScope && { color: '#A7F3D0' },
              ]}
            >
              {isCurrentScope ? '当期在车 · 切总账' : '账本累计 · 切当期'}
            </Text>
          </Pressable>

          <View style={styles.financeTopRight}>
            <Pressable
              hitSlop={6}
              onPress={() => setActiveTab('ledger')}
              style={styles.miniTopLink}
            >
              <Ionicons name="receipt-outline" size={11.5} color="#C7D2FE" />
              <Text style={styles.miniTopLinkText}>查账本</Text>
            </Pressable>

            <Pressable
              hitSlop={6}
              onPress={() => {
                triggerSelectionHaptic();
                onOpenExchangeRates();
              }}
              style={[
                styles.miniTopLink,
                currencySettings.displayInCNY && styles.miniTopLinkActive,
              ]}
            >
              <Ionicons
                name="sync-outline"
                size={11.5}
                color={currencySettings.displayInCNY ? '#E0E7FF' : '#CBD5E1'}
              />
              <Text style={styles.miniTopLinkText}>
                {currencySettings.displayInCNY ? '折合¥·汇率' : '原币·汇率'}
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.financeValuesRow}>
          <Pressable onPress={toggleDisplayCurrency} style={styles.financeItem}>
            <View style={styles.financeLabelRow}>
              <Ionicons name="card-outline" size={11} color="#94A3B8" />
              <Text style={styles.financeLabel}>
                {isCurrentScope ? '当期成本 (点切¥)' : '累计总支出 (点切¥)'}
              </Text>
            </View>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.74}
              style={styles.financeCostValue}
            >
              {isCurrentScope ? summary.currentCostText : summary.ledgerCostText}
            </Text>
          </Pressable>

          <View style={styles.financeDivider} />

          <Pressable onPress={toggleDisplayCurrency} style={styles.financeItem}>
            <View style={styles.financeLabelRow}>
              <Ionicons name="cash-outline" size={11} color="#6EE7B7" />
              <Text style={styles.financeLabel}>
                {isCurrentScope ? '当期在车收款' : '累计总收入'}
              </Text>
            </View>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.74}
              style={styles.financeRevValue}
            >
              {isCurrentScope
                ? summary.currentRevenueText
                : summary.ledgerRevenueText}
            </Text>
          </Pressable>
        </View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#111827',
    borderRadius: 20,
    padding: 15,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 5,
  },
  accentTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3.5,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12,
  },
  scopeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.09)',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 999,
  },
  scopeLogo: {
    width: 14,
    height: 14,
    borderRadius: 3.5,
  },
  scopeText: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700',
  },
  subtleHint: {
    color: '#94A3B8',
    fontSize: 11.5,
    flexShrink: 1,
  },
  focusChip: {
    maxWidth: '56%',
    backgroundColor: 'rgba(99, 102, 241, 0.2)',
    borderRadius: 999,
    borderWidth: 1,
  },
  focusChipInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  focusChipText: {
    color: '#E0E7FF',
    fontSize: 11.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 11,
  },
  metricTile: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.055)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  metricTileActiveAmber: {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderColor: '#F59E0B',
  },
  metricTileActiveRose: {
    backgroundColor: 'rgba(244, 63, 94, 0.16)',
    borderColor: '#FB7185',
  },
  metricTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  metricLabel: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
  },
  activeTileExitPillAmber: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    backgroundColor: 'rgba(245, 158, 11, 0.24)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
  },
  activeTileExitTextAmber: {
    color: '#FDE68A',
    fontSize: 9.5,
    fontWeight: '700',
  },
  activeTileExitPillRose: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    backgroundColor: 'rgba(244, 63, 94, 0.24)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
  },
  activeTileExitTextRose: {
    color: '#FECDD3',
    fontSize: 9.5,
    fontWeight: '700',
  },
  metricValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    marginBottom: 3,
  },
  metricBigNumber: {
    color: '#FFFFFF',
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  metricFraction: {
    color: '#94A3B8',
    fontSize: 11.5,
    fontWeight: '600',
  },
  metricFoot: {
    color: '#94A3B8',
    fontSize: 11,
  },
  financeContainer: {
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    borderRadius: 12,
    paddingVertical: 8.5,
    paddingHorizontal: 11,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    gap: 7,
  },
  financeTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  scopeSwitchChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(99, 102, 241, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(165, 180, 252, 0.3)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  scopeSwitchChipLedger: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    borderColor: 'rgba(110, 231, 183, 0.35)',
  },
  scopeSwitchText: {
    color: '#C7D2FE',
    fontSize: 10.5,
    fontWeight: '700',
  },
  financeTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniTopLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
  },
  miniTopLinkActive: {
    backgroundColor: 'rgba(99, 102, 241, 0.28)',
    borderColor: 'rgba(165, 180, 252, 0.45)',
  },
  miniTopLinkText: {
    color: '#E2E8F0',
    fontSize: 10.5,
    fontWeight: '700',
  },
  financeValuesRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  financeItem: {
    flex: 1,
    minWidth: 0,
  },
  financeLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    marginBottom: 2,
  },
  financeDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255,255,255,0.1)',
    marginHorizontal: 10,
  },
  financeLabel: {
    color: '#94A3B8',
    fontSize: 10.5,
  },
  financeCostValue: {
    color: '#E2E8F0',
    fontSize: 13.5,
    fontWeight: '700',
  },
  financeRevValue: {
    color: '#34D399',
    fontSize: 13.5,
    fontWeight: '700',
  },
});
