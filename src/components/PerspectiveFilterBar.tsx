import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  PERSPECTIVE_TABS,
  PRODUCT_CATALOG,
  THEME,
} from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import {
  ProductFilter,
  UrgentAccountPerspective,
  UrgentCustomerViewMode,
  ViewPerspective,
} from '../types/models';
import { getRenewalStatus } from '../utils/formatters';
import {
  SegmentedOption,
  SlidingSegmentedBar,
  triggerSelectionHaptic,
} from './AnimatedPrimitives';
import { buildPlatformRenewalBuckets } from './UrgentPlatformRenewalList';
import { collectUrgentCustomerItems } from './UrgentTimelineList';

interface PerspectiveFilterBarProps {
  allExpanded: boolean;
  onToggleExpandAll: () => void;
}

export const PerspectiveFilterBar: React.FC<PerspectiveFilterBarProps> = ({
  allExpanded,
  onToggleExpandAll,
}) => {
  const {
    accounts,
    productFilter,
    setProductFilter,
    perspective,
    setPerspective,
    urgencyFilter,
    urgentAccountPerspective,
    setUrgentAccountPerspective,
    urgentCustomerView,
    setUrgentCustomerView,
  } = useWorkbench();

  const geminiAccounts = useMemo(
    () => accounts.filter((a) => a.product === 'gemini'),
    [accounts]
  );
  const gptAccounts = useMemo(
    () => accounts.filter((a) => a.product === 'chatgpt'),
    [accounts]
  );

  const scopedAccountsForUrgentAcc = useMemo(
    () =>
      productFilter === 'all'
        ? accounts
        : productFilter === 'gemini'
        ? geminiAccounts
        : gptAccounts,
    [accounts, geminiAccounts, gptAccounts, productFilter]
  );

  const urgentAccountProductBadges = useMemo(() => {
    const fmt = (list: typeof accounts) => {
      const urg = list.filter((a) => getRenewalStatus(a.renewalDate).isUrgent)
        .length;
      return urg > 0 ? `${urg}/${list.length}` : list.length;
    };
    return {
      all: fmt(accounts),
      gemini: fmt(geminiAccounts),
      chatgpt: fmt(gptAccounts),
    };
  }, [accounts, geminiAccounts, gptAccounts]);

  const urgentAccountStats = useMemo(() => {
    const urgentAccCount = scopedAccountsForUrgentAcc.filter(
      (a) => getRenewalStatus(a.renewalDate).isUrgent
    ).length;
    const platBuckets = buildPlatformRenewalBuckets(scopedAccountsForUrgentAcc);
    const urgentPlatCount = platBuckets.filter(
      (b) => b.urgentAccounts.length > 0
    ).length;
    return {
      urgentAccCount,
      totalAccCount: scopedAccountsForUrgentAcc.length,
      urgentPlatCount,
      totalPlatCount: platBuckets.length,
    };
  }, [scopedAccountsForUrgentAcc]);

  const urgentCustomerCounts = useMemo(
    () => ({
      all: collectUrgentCustomerItems(accounts, 'all').length,
      gemini: collectUrgentCustomerItems(accounts, 'gemini').length,
      chatgpt: collectUrgentCustomerItems(accounts, 'chatgpt').length,
    }),
    [accounts]
  );

  const isUrgentAccountMode = urgencyFilter === 'urgent_account';
  const isUrgentCustomerMode = urgencyFilter === 'urgent_customer';

  const productOptions: SegmentedOption<ProductFilter>[] = [
    {
      value: 'all',
      label: '全部产品',
      badge: isUrgentCustomerMode
        ? urgentCustomerCounts.all
        : isUrgentAccountMode
        ? urgentAccountProductBadges.all
        : accounts.length,
      iconName: 'apps-outline',
    },
    {
      value: 'gemini',
      label: 'Gemini',
      badge: isUrgentCustomerMode
        ? urgentCustomerCounts.gemini
        : isUrgentAccountMode
        ? urgentAccountProductBadges.gemini
        : geminiAccounts.length,
      logo: PRODUCT_CATALOG.gemini.logo,
    },
    {
      value: 'chatgpt',
      label: 'ChatGPT',
      badge: isUrgentCustomerMode
        ? urgentCustomerCounts.chatgpt
        : isUrgentAccountMode
        ? urgentAccountProductBadges.chatgpt
        : gptAccounts.length,
      logo: PRODUCT_CATALOG.chatgpt.logo,
    },
  ];

  const urgentAccountOptions: SegmentedOption<UrgentAccountPerspective>[] = [
    {
      value: 'by_account',
      label: 'AI账号',
      badge:
        urgentAccountStats.urgentAccCount > 0
          ? `${urgentAccountStats.urgentAccCount}/${urgentAccountStats.totalAccCount}`
          : urgentAccountStats.totalAccCount,
      iconName: 'id-card-outline',
    },
    {
      value: 'by_platform',
      label: '按平台号',
      badge:
        urgentAccountStats.urgentPlatCount > 0
          ? `${urgentAccountStats.urgentPlatCount}/${urgentAccountStats.totalPlatCount}`
          : urgentAccountStats.totalPlatCount,
      iconName: 'wallet-outline',
    },
  ];

  const urgentCustomerOptions: SegmentedOption<UrgentCustomerViewMode>[] = [
    {
      value: 'by_expiry',
      label: '按到期时间',
      iconName: 'time-outline',
    },
    {
      value: 'by_account',
      label: '按AI账号',
      iconName: 'id-card-outline',
    },
    {
      value: 'by_service',
      label: '按服务',
      iconName: 'grid-outline',
    },
  ];

  const perspectiveOptions: SegmentedOption<ViewPerspective>[] =
    PERSPECTIVE_TABS.map((t) => ({
      value: t.id,
      label: t.label,
      iconName: t.iconName,
    }));

  const productBarAccent =
    productFilter === 'gemini'
      ? PRODUCT_CATALOG.gemini.accent
      : productFilter === 'chatgpt'
      ? PRODUCT_CATALOG.chatgpt.accent
      : urgencyFilter === 'urgent_account'
      ? '#D97706'
      : urgencyFilter === 'urgent_customer'
      ? '#E11D48'
      : undefined;

  const secondRowAccent =
    urgencyFilter === 'urgent_account'
      ? '#D97706'
      : urgencyFilter === 'urgent_customer'
      ? '#E11D48'
      : productBarAccent;

  const showExpandAll =
    urgencyFilter === 'all' ||
    urgencyFilter === 'urgent_account' ||
    (urgencyFilter === 'urgent_customer' && urgentCustomerView !== 'by_expiry');

  const tipMessage =
    urgencyFilter === 'urgent_account'
      ? urgentAccountPerspective === 'by_account'
        ? '按续费时间排序 AI 账号 · 点卡片展开服务与客户'
        : '按最近续费平台号排序 · 点卡片展开关联 AI 账号'
      : urgencyFilter === 'urgent_customer'
      ? urgentCustomerView === 'by_expiry'
        ? '仅展示 7 天内待续费客户服务 · 每项独立按到期先后排序'
        : urgentCustomerView === 'by_account'
        ? '仅展示 7 天内待续费客户 · 按AI账号聚类，同日优先同服务'
        : '仅展示 7 天内待续费客户 · 按服务聚类，同日优先同AI账号'
      : '点卡片展开详情并与顶部面板联动聚焦';

  return (
    <View style={styles.wrapper}>
      {/* 第一行：统一保留 全部产品 / Gemini / ChatGPT 筛选，角标随当前模式动态联动 */}
      <SlidingSegmentedBar
        key="product-filter-tabs"
        options={productOptions}
        value={productFilter}
        onChange={setProductFilter}
        accentColor={productBarAccent}
      />

      {/* 第二行：账号待续费（AI账号/按平台号）、客户待续费（3种排序聚类）或日常3大分类 */}
      {urgencyFilter === 'urgent_account' ? (
        <SlidingSegmentedBar
          key="urgent-account-tabs"
          options={urgentAccountOptions}
          value={urgentAccountPerspective}
          onChange={setUrgentAccountPerspective}
          accentColor={secondRowAccent}
          compact
        />
      ) : urgencyFilter === 'urgent_customer' ? (
        <SlidingSegmentedBar
          key="urgent-customer-view-tabs"
          options={urgentCustomerOptions}
          value={urgentCustomerView}
          onChange={setUrgentCustomerView}
          accentColor={secondRowAccent}
          compact
        />
      ) : (
        <SlidingSegmentedBar
          key="normal-perspective-tabs"
          options={perspectiveOptions}
          value={perspective}
          onChange={setPerspective}
          accentColor={secondRowAccent}
          compact
        />
      )}

      {/* 底部工具条：清晰说明提示（无误触退出陷阱） + 一键展开/收起全部 */}
      <View style={styles.toolbarRow}>
        <View style={styles.leftPills}>
          <View style={styles.tipRow}>
            <Ionicons
              name={
                urgencyFilter === 'all' ? 'sparkles-outline' : 'funnel-outline'
              }
              size={12}
              color={
                urgencyFilter === 'urgent_account'
                  ? '#B45309'
                  : urgencyFilter === 'urgent_customer'
                  ? '#BE123C'
                  : THEME.textMuted
              }
            />
            <Text
              numberOfLines={1}
              style={[
                styles.tipText,
                urgencyFilter === 'urgent_account' && {
                  color: '#B45309',
                  fontWeight: '600',
                },
                urgencyFilter === 'urgent_customer' && {
                  color: '#BE123C',
                  fontWeight: '600',
                },
              ]}
            >
              {tipMessage}
            </Text>
          </View>
        </View>

        {showExpandAll && (
          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              onToggleExpandAll();
            }}
            style={styles.expandBtn}
          >
            <Ionicons
              name={allExpanded ? 'contract-outline' : 'expand-outline'}
              size={13.5}
              color={THEME.textSecondary}
            />
            <Text style={styles.expandBtnText}>
              {allExpanded ? '全部收起' : '全部展开'}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    gap: 9,
    marginTop: 12,
    marginBottom: 10,
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    marginTop: 1,
  },
  leftPills: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
  },
  tipText: {
    fontSize: 11.5,
    color: THEME.textMuted,
    flexShrink: 1,
  },
  expandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: THEME.border,
  },
  expandBtnText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
});
