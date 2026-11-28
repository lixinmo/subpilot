import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  PERSPECTIVE_TABS,
  PRODUCT_CATALOG,
  THEME,
} from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import { ProductFilter, ViewPerspective } from '../types/models';
import {
  SegmentedOption,
  SlidingSegmentedBar,
  triggerSelectionHaptic,
} from './AnimatedPrimitives';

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
    setUrgencyFilter,
  } = useWorkbench();

  const geminiCount = accounts.filter((a) => a.product === 'gemini').length;
  const gptCount = accounts.filter((a) => a.product === 'chatgpt').length;

  const productOptions: SegmentedOption<ProductFilter>[] = [
    {
      value: 'all',
      label: '全部产品',
      badge: accounts.length,
      iconName: 'apps-outline',
    },
    {
      value: 'gemini',
      label: 'Gemini',
      badge: geminiCount,
      logo: PRODUCT_CATALOG.gemini.logo,
    },
    {
      value: 'chatgpt',
      label: 'ChatGPT',
      badge: gptCount,
      logo: PRODUCT_CATALOG.chatgpt.logo,
    },
  ];

  const perspectiveOptions: SegmentedOption<ViewPerspective>[] =
    PERSPECTIVE_TABS.map((t) => ({
      value: t.id,
      label: t.label,
      iconName: t.iconName,
    }));

  const activeAccent =
    productFilter === 'gemini'
      ? PRODUCT_CATALOG.gemini.accent
      : productFilter === 'chatgpt'
      ? PRODUCT_CATALOG.chatgpt.accent
      : undefined;

  return (
    <View style={styles.wrapper}>
      {/* 第一行：按 AI 产品筛选（带官方高清 Logo） */}
      <SlidingSegmentedBar
        options={productOptions}
        value={productFilter}
        onChange={setProductFilter}
        accentColor={activeAccent}
      />

      {/* 第二行：日常按 3 大维度分类查看；点击待续费过滤时自动切换为全局先后时间轴 */}
      {urgencyFilter === 'all' && (
        <SlidingSegmentedBar
          options={perspectiveOptions}
          value={perspective}
          onChange={setPerspective}
          accentColor={activeAccent}
          compact
        />
      )}

      {/* 第三行：临期先后顺序提示 + 一键展开/收起全部 */}
      <View style={styles.toolbarRow}>
        <View style={styles.leftPills}>
          {urgencyFilter !== 'all' ? (
            <Pressable
              onPress={() => {
                triggerSelectionHaptic();
                setUrgencyFilter('all');
              }}
              style={styles.activeUrgencyChip}
            >
              <Ionicons name="time-outline" size={13.5} color="#B45309" />
              <Text style={styles.activeUrgencyText}>
                {urgencyFilter === 'urgent_account'
                  ? '7天内待续费账号 · 按到期先后排列'
                  : '7天内待续费客户 · 按到期先后排列'}
              </Text>
              <Ionicons name="close-circle" size={14} color="#B45309" />
            </Pressable>
          ) : (
            <View style={styles.tipRow}>
              <Ionicons
                name="sparkles-outline"
                size={12}
                color={THEME.textMuted}
              />
              <Text numberOfLines={1} style={styles.tipText}>
                点卡片展开详情并与顶部面板联动聚焦
              </Text>
            </View>
          )}
        </View>

        {urgencyFilter === 'all' && (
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
  activeUrgencyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  activeUrgencyText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#B45309',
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
