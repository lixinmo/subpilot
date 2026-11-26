import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PERSPECTIVE_TABS, PRODUCT_CATALOG } from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import { AIAccount, CustomerSubscription } from '../types/models';
import {
  formatMultiCurrencyTotals,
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
    focusedGroup,
    setFocusedGroup,
    currencySettings,
    toggleDisplayCurrency,
  } = useWorkbench();

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const focusPillAnim = useRef(new Animated.Value(focusedGroup ? 1 : 0)).current;

  const linkageSignature = `${productFilter}-${perspective}-${urgencyFilter}-${focusedGroup?.id ?? 'none'}-${currencySettings.displayInCNY}`;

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
    if (productFilter === 'gemini') return PRODUCT_CATALOG.gemini.accent;
    if (productFilter === 'chatgpt') return PRODUCT_CATALOG.chatgpt.accent;
    return '#6366F1';
  }, [focusedGroup, productFilter]);

  const summary = useMemo(() => {
    const allCustomers: {
      customer: CustomerSubscription;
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
          allCustomers.push({ customer: c, account: acc });
        }
      }
    }

    let urgentCustomers = 0;
    let nearestCustomerDays: number | null = null;
    let nearestCustomerLabel = '暂无客户';

    for (const item of allCustomers) {
      const st = getRenewalStatus(item.customer.renewalDate);
      if (st.isUrgent) urgentCustomers += 1;
      if (nearestCustomerDays === null || st.daysLeft < nearestCustomerDays) {
        nearestCustomerDays = st.daysLeft;
        nearestCustomerLabel = `${item.customer.name} · ${st.shortLabel}`;
      }
    }

    const costText = formatMultiCurrencyTotals(
      filteredAccounts.map((a) => ({ price: a.price, currency: a.currency })),
      currencySettings
    );
    const revenueText = formatMultiCurrencyTotals(
      allCustomers.map((x) => ({
        price: x.customer.price,
        currency: x.customer.currency,
      })),
      currencySettings
    );

    return {
      accountCount: filteredAccounts.length,
      customerCount: allCustomers.length,
      urgentAccounts,
      urgentCustomers,
      nearestAccountLabel,
      nearestCustomerLabel,
      costText,
      revenueText,
    };
  }, [filteredAccounts, currencySettings]);

  const perspectiveMeta =
    PERSPECTIVE_TABS.find((t) => t.id === perspective) ?? PERSPECTIVE_TABS[0];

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
          <View style={[styles.scopeDot, { backgroundColor: activeAccent }]} />
          <Text style={styles.scopeText}>
            {productFilter === 'all'
              ? '全部产品'
              : PRODUCT_CATALOG[productFilter].name}{' '}
            · {perspectiveMeta.label}视角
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
            {perspectiveMeta.subtitle}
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
            <Ionicons
              name={
                urgencyFilter === 'urgent_account' ? 'funnel' : 'calendar-outline'
              }
              size={13}
              color={displayUrgentAccount > 0 ? '#FBBF24' : '#94A3B8'}
            />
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
            <Ionicons
              name={
                urgencyFilter === 'urgent_customer' ? 'funnel' : 'people-outline'
              }
              size={13}
              color={displayUrgentCustomer > 0 ? '#FDA4AF' : '#94A3B8'}
            />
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
            <Text style={styles.metricFraction}>/ {displayCustomerCount} 组</Text>
          </View>
          <Text numberOfLines={1} style={styles.metricFoot}>
            {summary.nearestCustomerLabel}
          </Text>
        </Pressable>
      </View>

      {/* 底部收支条：点击任意金额立即切换「外币原币 / 折合人民币¥」 */}
      <View style={styles.financeStrip}>
        <Pressable
          onPress={toggleDisplayCurrency}
          style={styles.financeItem}
        >
          <View style={styles.financeLabelRow}>
            <Text style={styles.financeLabel}>账号成本(点金额切¥)</Text>
            <Ionicons name="swap-horizontal" size={11} color="#94A3B8" />
          </View>
          <Text numberOfLines={1} style={styles.financeCostValue}>
            {summary.costText}
          </Text>
        </Pressable>

        <View style={styles.financeDivider} />

        <Pressable
          onPress={toggleDisplayCurrency}
          style={styles.financeItem}
        >
          <Text style={styles.financeLabel}>客户收款合计</Text>
          <Text numberOfLines={1} style={styles.financeRevValue}>
            {summary.revenueText}
          </Text>
        </Pressable>

        <Pressable
          hitSlop={8}
          onPress={() => {
            triggerSelectionHaptic();
            onOpenExchangeRates();
          }}
          style={[
            styles.rateModeBtn,
            currencySettings.displayInCNY && styles.rateModeBtnActive,
          ]}
        >
          <Ionicons
            name="options-outline"
            size={12}
            color={currencySettings.displayInCNY ? '#C7D2FE' : '#94A3B8'}
          />
          <Text
            style={[
              styles.rateModeText,
              currencySettings.displayInCNY && { color: '#E0E7FF' },
            ]}
          >
            {currencySettings.displayInCNY ? '折合¥' : '原币'}
          </Text>
        </Pressable>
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
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 999,
  },
  scopeDot: {
    width: 7,
    height: 7,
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
    marginBottom: 12,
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
    fontSize: 12,
    fontWeight: '600',
  },
  metricFoot: {
    color: '#94A3B8',
    fontSize: 11,
  },
  financeStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 11,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  financeItem: {
    flex: 1,
  },
  financeLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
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
    marginBottom: 2,
  },
  financeCostValue: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '700',
  },
  financeRevValue: {
    color: '#34D399',
    fontSize: 13,
    fontWeight: '700',
  },
  rateModeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    marginLeft: 8,
    paddingHorizontal: 8,
    paddingVertical: 5.5,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  rateModeBtnActive: {
    backgroundColor: 'rgba(99, 102, 241, 0.28)',
    borderColor: 'rgba(165, 180, 252, 0.45)',
  },
  rateModeText: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '700',
  },
});
