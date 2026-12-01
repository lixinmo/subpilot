import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  AnimatedCollapsible,
  RotatingChevron,
  SlidingSegmentedBar,
  triggerSelectionHaptic,
} from '../components/AnimatedPrimitives';
import {
  PRODUCT_CATALOG,
  SERVICE_CATALOG,
  THEME,
} from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountServiceSlot,
  AIAccount,
  ProductFilter,
} from '../types/models';
import { analyzeAccountVacancies } from '../utils/vacancyHelper';

type VacancyCategoryFilter =
  | 'all'
  | 'flow_colab'
  | 'antigravity'
  | 'gpt'
  | 'weak_web';

interface VacancyScreenProps {
  onAddCustomer: (account: AIAccount, service: AccountServiceSlot) => void;
  onEditAccount: (account: AIAccount) => void;
}

export const VacancyScreen: React.FC<VacancyScreenProps> = ({
  onAddCustomer,
  onEditAccount,
}) => {
  const { accounts, productFilter, setProductFilter } = useWorkbench();
  const [catFilter, setCatFilter] = useState<VacancyCategoryFilter>('all');
  const [weakSectionExpanded, setWeakSectionExpanded] = useState(true);

  const { strongVacancies, weakWebReminders } = useMemo(
    () => analyzeAccountVacancies(accounts, productFilter),
    [accounts, productFilter]
  );

  const flowColabCount = strongVacancies.filter(
    (v) => v.kind === 'flow_unsold' || v.kind === 'colab_unsold'
  ).length;
  const agSeatCount = strongVacancies
    .filter((v) => v.kind === 'antigravity_seat')
    .reduce((sum, v) => sum + v.emptyCount, 0);
  const gptUnsoldCount = strongVacancies.filter(
    (v) => v.kind === 'gpt_unsold'
  ).length;

  const visibleStrong = useMemo(() => {
    if (catFilter === 'weak_web') return [];
    if (catFilter === 'flow_colab') {
      return strongVacancies.filter(
        (v) => v.kind === 'flow_unsold' || v.kind === 'colab_unsold'
      );
    }
    if (catFilter === 'antigravity') {
      return strongVacancies.filter((v) => v.kind === 'antigravity_seat');
    }
    if (catFilter === 'gpt') {
      return strongVacancies.filter((v) => v.kind === 'gpt_unsold');
    }
    return strongVacancies;
  }, [strongVacancies, catFilter]);

  const showWeakSection =
    weakWebReminders.length > 0 &&
    (catFilter === 'all' || catFilter === 'weak_web');

  const filterChips: {
    id: VacancyCategoryFilter;
    label: string;
    count: number;
    muted?: boolean;
  }[] = [
    { id: 'all', label: '全部待售', count: strongVacancies.length },
    { id: 'flow_colab', label: 'Flow / colab未售', count: flowColabCount },
    { id: 'antigravity', label: '反重力缺席', count: agSeatCount },
    ...(productFilter !== 'gemini' && gptUnsoldCount > 0
      ? [{ id: 'gpt' as const, label: 'GPT未租', count: gptUnsoldCount }]
      : []),
    {
      id: 'weak_web',
      label: '家庭组网页端(弱)',
      count: weakWebReminders.length,
      muted: true,
    },
  ];

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.scrollContent}
    >
      {/* 顶部空位总览卡（仅把重点待售计入核心提醒，家庭组网页端余量单独弱化统计） */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View style={styles.heroBadge}>
            <Ionicons name="megaphone-outline" size={14} color="#FBBF24" />
            <Text style={styles.heroBadgeText}>待售空位与余量雷达</Text>
          </View>
          <Text style={styles.heroSubText}>按账号过期倒计时优先排序</Text>
        </View>

        <View style={styles.heroMetricsRow}>
          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              setCatFilter(catFilter === 'flow_colab' ? 'all' : 'flow_colab');
            }}
            style={[
              styles.heroTile,
              catFilter === 'flow_colab' && styles.heroTileActive,
            ]}
          >
            <Text style={styles.heroTileLabel}>Flow / colab 未售</Text>
            <Text
              style={[
                styles.heroTileNum,
                flowColabCount > 0 && { color: '#FCD34D' },
              ]}
            >
              {flowColabCount}
            </Text>
            <Text style={styles.heroTileHint}>随账号时间过期</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              setCatFilter(
                catFilter === 'antigravity' ? 'all' : 'antigravity'
              );
            }}
            style={[
              styles.heroTile,
              catFilter === 'antigravity' && styles.heroTileActive,
            ]}
          >
            <Text style={styles.heroTileLabel}>反重力空缺车位</Text>
            <Text
              style={[
                styles.heroTileNum,
                agSeatCount > 0 && { color: '#C4B5FD' },
              ]}
            >
              {agSeatCount}
            </Text>
            <Text style={styles.heroTileHint}>未达预设 n 人车</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              setCatFilter(catFilter === 'weak_web' ? 'all' : 'weak_web');
            }}
            style={[
              styles.heroTileMuted,
              catFilter === 'weak_web' && styles.heroTileMutedActive,
            ]}
          >
            <Text style={styles.heroTileMutedLabel}>网页端余量(弱)</Text>
            <Text style={styles.heroTileMutedNum}>
              {weakWebReminders.reduce(
                (sum, x) => sum + x.remainingFamilySpots,
                0
              )}
            </Text>
            <Text style={styles.heroTileHint}>6人家庭组余位</Text>
          </Pressable>
        </View>
      </View>

      {/* 产品过滤 + 细分筛选胶囊 */}
      <SlidingSegmentedBar<ProductFilter>
        compact
        value={productFilter}
        onChange={setProductFilter}
        options={[
          { value: 'all', label: '全部产品', iconName: 'apps-outline' },
          {
            value: 'gemini',
            label: 'Gemini',
            logo: PRODUCT_CATALOG.gemini.logo,
          },
          {
            value: 'chatgpt',
            label: 'ChatGPT',
            logo: PRODUCT_CATALOG.chatgpt.logo,
          },
        ]}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsScroll}
      >
        {filterChips.map((c) => {
          const active = catFilter === c.id;
          return (
            <Pressable
              key={c.id}
              onPress={() => {
                triggerSelectionHaptic();
                setCatFilter(c.id);
              }}
              style={[
                styles.filterChip,
                c.muted && styles.filterChipMuted,
                active &&
                  (c.muted
                    ? styles.filterChipMutedActive
                    : styles.filterChipActive),
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  c.muted && styles.filterChipTextMuted,
                  active &&
                    (c.muted
                      ? styles.filterChipTextMutedActive
                      : styles.filterChipTextActive),
                ]}
              >
                {c.label} ({c.count})
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* 一、重点待售空位（强提醒：Flow/colab未售过期倒计时 + 反重力未满车缺席 + GPT未租） */}
      {catFilter !== 'weak_web' && (
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.strongDot} />
            <Text style={styles.sectionStrongTitle}>
              重点待售空位 ({visibleStrong.length})
            </Text>
          </View>

          {visibleStrong.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons
                name="checkmark-done-circle-outline"
                size={30}
                color={THEME.success}
              />
              <Text style={styles.emptyTitle}>重点服务席位已全部售满</Text>
              <Text style={styles.emptySub}>
                当前筛选下没有闲置的 Flow、colab 或反重力车位
              </Text>
            </View>
          ) : (
            <View style={styles.cardStack}>
              {visibleStrong.map((item) => {
                const { account, service, renewalStatus } = item;
                const prodMeta = PRODUCT_CATALOG[account.product];
                const svcMeta = SERVICE_CATALOG[service.type];
                const isAccountExpiryCritical =
                  item.kind === 'flow_unsold' || item.kind === 'colab_unsold';

                return (
                  <View key={item.id} style={styles.strongCard}>
                    <View
                      style={[
                        styles.strongLeftBar,
                        { backgroundColor: svcMeta.badgeColor },
                      ]}
                    />

                    <View style={styles.strongTopRow}>
                      <View style={styles.strongBadges}>
                        <View
                          style={[
                            styles.svcPill,
                            { backgroundColor: svcMeta.badgeBg },
                          ]}
                        >
                          {svcMeta.logo ? (
                            <Image
                              source={svcMeta.logo}
                              style={styles.svcLogo}
                              resizeMode="contain"
                            />
                          ) : (
                            <Ionicons
                              name={svcMeta.iconName}
                              size={13}
                              color={svcMeta.badgeColor}
                            />
                          )}
                          <Text
                            style={[
                              styles.svcPillText,
                              { color: svcMeta.badgeColor },
                            ]}
                          >
                            {svcMeta.shortName}
                          </Text>
                        </View>

                        {item.kind === 'antigravity_seat' ? (
                          <View style={styles.vacancyCountBadgePurple}>
                            <Text style={styles.vacancyCountTextPurple}>
                              差 {item.emptyCount} 席 ({item.occupiedCount}/
                              {item.capacityCount})
                            </Text>
                          </View>
                        ) : (
                          <View style={styles.vacancyCountBadgeAmber}>
                            <Text style={styles.vacancyCountTextAmber}>
                              未售
                              {service.type === 'flow'
                                ? `·${service.flowMode === 'login' ? '登号' : '家庭组'}`
                                : ''}
                            </Text>
                          </View>
                        )}
                      </View>

                      {/* 突出显示还有多久过期 */}
                      <View
                        style={[
                          styles.expiryCountdownPill,
                          {
                            backgroundColor: renewalStatus.bgColor,
                            borderColor: renewalStatus.borderColor,
                          },
                        ]}
                      >
                        <Ionicons
                          name="hourglass-outline"
                          size={11.5}
                          color={renewalStatus.textColor}
                        />
                        <Text
                          style={[
                            styles.expiryCountdownText,
                            { color: renewalStatus.textColor },
                          ]}
                        >
                          {renewalStatus.daysLeft > 0
                            ? `剩 ${renewalStatus.daysLeft} 天`
                            : renewalStatus.shortLabel}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.strongBottomRow}>
                      <Pressable
                        onPress={() => {
                          triggerSelectionHaptic();
                          onEditAccount(account);
                        }}
                        style={styles.accInfoCol}
                      >
                        <View style={styles.accTitleInline}>
                          <Image
                            source={prodMeta.logo}
                            style={styles.svcLogo}
                            resizeMode="contain"
                          />
                          <Text numberOfLines={1} style={styles.accTitleText}>
                            {account.alias || account.accountEmail}
                          </Text>
                          <View style={styles.accTierMiniPill}>
                            <Text style={styles.accTierMiniText}>
                              {account.tier}
                            </Text>
                          </View>
                        </View>
                        <Text numberOfLines={1} style={styles.accSubText}>
                          {account.alias ? `${account.accountEmail} · ` : ''}到期{' '}
                          {account.renewalDate}
                          {isAccountExpiryCritical ? ' (随号)' : ''}
                        </Text>

                        {item.kind === 'antigravity_seat' && (
                          <View style={styles.seatDotsRow}>
                            {Array.from({ length: item.capacityCount }).map(
                              (_, idx) => (
                                <View
                                  key={idx}
                                  style={[
                                    styles.seatDot,
                                    idx < item.occupiedCount
                                      ? styles.seatDotFilled
                                      : styles.seatDotVacant,
                                  ]}
                                />
                              )
                            )}
                          </View>
                        )}
                      </Pressable>

                      <Pressable
                        onPress={() => {
                          triggerSelectionHaptic();
                          onAddCustomer(account, service);
                        }}
                        style={[
                          styles.sellActionBtn,
                          { backgroundColor: prodMeta.accent },
                        ]}
                      >
                        <Ionicons
                          name="person-add-outline"
                          size={13.5}
                          color="#FFFFFF"
                        />
                        <Text style={styles.sellActionText}>录客上车</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      )}

      {/* 二、弱提醒专区（当前 6 人家庭组仍有空位可加入 Gemini 网页端，视觉明显区分弱化） */}
      {showWeakSection && (
        <View style={styles.weakSectionContainer}>
          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              setWeakSectionExpanded((prev) => !prev);
            }}
            style={styles.weakSectionHeader}
          >
            <View style={styles.weakHeaderLeft}>
              <Ionicons
                name="information-circle-outline"
                size={15}
                color="#64748B"
              />
              <Text style={styles.weakHeaderTitle}>
                弱提醒 · 家庭组还能加网页端 ({weakWebReminders.length} 个账号有余位)
              </Text>
            </View>
            <RotatingChevron
              expanded={weakSectionExpanded}
              color="#94A3B8"
              size={15}
            />
          </Pressable>

          <AnimatedCollapsible expanded={weakSectionExpanded}>
            <View style={styles.weakListWrap}>
              <Text style={styles.weakRuleHint}>
                按 Google 家庭组 6 人上限核算（自己 1 + 反重力成员 + Flow拉家庭组成员 + 已加网页端），以下账号仍有家庭组空位可顺带加入网页端：
              </Text>

              {weakWebReminders.map((w) => (
                <View key={w.id} style={styles.weakCard}>
                  <View style={styles.weakLeft}>
                    <View style={styles.weakTitleLine}>
                      <Text numberOfLines={1} style={styles.weakAccTitle}>
                        {w.account.alias || w.account.accountEmail}
                      </Text>
                      <View style={styles.weakSpotBadge}>
                        <Text style={styles.weakSpotBadgeText}>
                          家庭组余 {w.remainingFamilySpots} 位 ({w.usedFamilySpots}
                          /6)
                        </Text>
                      </View>
                    </View>

                    <Text numberOfLines={2} style={styles.weakBreakdownText}>
                      构成：{w.breakdownText}
                      {w.netExtraAfterReserved < w.remainingFamilySpots
                        ? `（扣除未满预留车位后净富余 ${w.netExtraAfterReserved} 位）`
                        : '（车位已满配后纯富余）'}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => {
                      triggerSelectionHaptic();
                      onAddCustomer(w.account, w.geminiAppService);
                    }}
                    style={styles.weakAddBtn}
                  >
                    <Text style={styles.weakAddBtnText}>+ 网页端</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          </AnimatedCollapsible>
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 15,
    paddingTop: 2,
    paddingBottom: 34,
    gap: 11,
  },
  heroCard: {
    backgroundColor: '#111827',
    borderRadius: 20,
    padding: 15,
    gap: 11,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroBadgeText: {
    color: '#FDE68A',
    fontSize: 12,
    fontWeight: '700',
  },
  heroSubText: {
    color: '#94A3B8',
    fontSize: 11,
  },
  heroMetricsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  heroTile: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 13,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  heroTileActive: {
    borderColor: '#F59E0B',
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
  },
  heroTileLabel: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '600',
  },
  heroTileNum: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '800',
    marginVertical: 2,
  },
  heroTileHint: {
    color: '#94A3B8',
    fontSize: 10,
  },
  heroTileMuted: {
    flex: 0.92,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 13,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(148, 163, 184, 0.25)',
  },
  heroTileMutedActive: {
    borderColor: '#94A3B8',
    backgroundColor: 'rgba(148, 163, 184, 0.14)',
  },
  heroTileMutedLabel: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
  },
  heroTileMutedNum: {
    color: '#CBD5E1',
    fontSize: 21,
    fontWeight: '700',
    marginVertical: 2,
  },
  chipsScroll: {
    gap: 7,
    paddingVertical: 2,
  },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: THEME.border,
  },
  filterChipActive: {
    backgroundColor: '#0F172A',
    borderColor: '#0F172A',
  },
  filterChipMuted: {
    backgroundColor: '#F8FAFC',
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
  },
  filterChipMutedActive: {
    backgroundColor: '#475569',
    borderColor: '#475569',
    borderStyle: 'solid',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  filterChipTextMuted: {
    color: THEME.textMuted,
    fontWeight: '600',
  },
  filterChipTextMutedActive: {
    color: '#FFFFFF',
  },
  sectionBlock: {
    gap: 9,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  strongDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#F59E0B',
  },
  sectionStrongTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 26,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  emptySub: {
    fontSize: 12,
    color: THEME.textMuted,
  },
  cardStack: {
    gap: 9,
  },
  strongCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingLeft: 14,
    paddingRight: 12,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: THEME.border,
    position: 'relative',
    overflow: 'hidden',
    gap: 9,
  },
  strongLeftBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
  },
  strongTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    flexWrap: 'wrap',
  },
  strongBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  svcPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 7,
  },
  svcLogo: {
    width: 13,
    height: 13,
    borderRadius: 3,
  },
  svcPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  vacancyCountBadgePurple: {
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingHorizontal: 7.5,
    paddingVertical: 3,
    borderRadius: 7,
  },
  vacancyCountTextPurple: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#6D28D9',
  },
  vacancyCountBadgeAmber: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 7.5,
    paddingVertical: 3,
    borderRadius: 7,
  },
  vacancyCountTextAmber: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#B45309',
  },
  expiryCountdownPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8.5,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  expiryCountdownText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  strongBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  accInfoCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  accTitleInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5.5,
  },
  accTitleText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  accTierMiniPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 5,
    flexShrink: 0,
  },
  accTierMiniText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#334155',
  },
  accSubText: {
    fontSize: 11.5,
    color: THEME.textSecondary,
  },
  seatDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  seatDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  seatDotFilled: {
    backgroundColor: '#6D28D9',
  },
  seatDotVacant: {
    backgroundColor: '#F5F3FF',
    borderWidth: 1.5,
    borderColor: '#A78BFA',
  },
  sellActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
    flexShrink: 0,
  },
  sellActionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  weakSectionContainer: {
    marginTop: 6,
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    overflow: 'hidden',
  },
  weakSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  weakHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  weakHeaderTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#64748B',
  },
  weakListWrap: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 9,
  },
  weakRuleHint: {
    fontSize: 11,
    color: '#94A3B8',
    lineHeight: 15.5,
  },
  weakCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  weakLeft: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  weakTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  weakAccTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#334155',
    flexShrink: 1,
  },
  weakSpotBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6.5,
    paddingVertical: 2,
    borderRadius: 6,
  },
  weakSpotBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#475569',
  },
  weakBreakdownText: {
    fontSize: 11,
    color: '#94A3B8',
    lineHeight: 15,
  },
  weakAddBtn: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    flexShrink: 0,
  },
  weakAddBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#475569',
  },
});
