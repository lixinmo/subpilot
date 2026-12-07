import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AnimatedCollapsible,
  RotatingChevron,
  SlidingSegmentedBar,
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from '../components/AnimatedPrimitives';
import { CustomerArchiveEditorModal } from '../components/CustomerArchiveEditorModal';
import { CustomerConflictModal } from '../components/CustomerConflictModal';
import { DropdownOption, DropdownSelect } from '../components/DropdownSelect';
import {
  LedgerRecordEditorModal,
  LedgerRecordEditorTarget,
} from '../components/LedgerRecordEditorModal';
import {
  PRODUCT_CATALOG,
  SERVICE_CATALOG,
  THEME,
} from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountServiceSlot,
  AIAccount,
  CustomerArchiveRecord,
  CustomerIdentityFields,
  CustomerSubscription,
} from '../types/models';
import {
  buildUnifiedCustomerProfiles,
  UnifiedCustomerProfile,
} from '../utils/customerIdentity';
import {
  formatMoney,
  formatMultiCurrencyTotals,
  getCustomerUsedTimeInfo,
  getRenewalStatus,
  inferInitialCycleStartDate,
  isAccountBoundService,
  shiftMonthsFromDateString,
  toDateString,
} from '../utils/formatters';

type CustomerScopeFilter = 'active_only' | 'within_months' | 'all';

interface CustomersScreenProps {
  onAddCustomerWithPrefill: (
    account: AIAccount,
    service: AccountServiceSlot,
    prefill: CustomerIdentityFields,
    prefillArchiveId?: string
  ) => void;
  onEditCustomer: (
    account: AIAccount,
    service: AccountServiceSlot,
    customer: CustomerSubscription
  ) => void;
  onTransferCustomer: (
    account: AIAccount,
    service: AccountServiceSlot,
    customer: CustomerSubscription
  ) => void;
  onOffboardCustomer: (
    account: AIAccount,
    service: AccountServiceSlot,
    customer: CustomerSubscription
  ) => void;
}

export const CustomersScreen: React.FC<CustomersScreenProps> = ({
  onAddCustomerWithPrefill,
  onEditCustomer,
  onTransferCustomer,
  onOffboardCustomer,
}) => {
  const {
    accounts,
    customerHistory,
    ledgerEntries,
    customerArchives,
    customerConflictScan,
    currencySettings,
    toggleDisplayCurrency,
    quickRenewCustomer,
  } = useWorkbench();

  const [searchQuery, setSearchQuery] = useState('');
  const [scope, setScope] = useState<CustomerScopeFilter>('active_only');
  const [withinMonths, setWithinMonths] = useState<number>(3);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // 客户档案编辑 / 新建状态
  const [archiveEditorOpen, setArchiveEditorOpen] = useState(false);
  const [editingArchive, setEditingArchive] =
    useState<CustomerArchiveRecord | null>(null);
  const [archiveSeedDraft, setArchiveSeedDraft] = useState<{
    wechatNickname?: string;
    wechatId?: string;
    phone?: string;
    notes?: string[];
    googleEmails?: string[];
  } | null>(null);
  const [editingArchiveActiveCount, setEditingArchiveActiveCount] = useState(0);

  // 本地冲突检查中心状态
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [focusConflictArchiveId, setFocusConflictArchiveId] = useState<
    string | null
  >(null);

  // 历史已完结记录编辑弹窗状态（与收支账本双向联动）
  const [historyEditorTarget, setHistoryEditorTarget] =
    useState<LedgerRecordEditorTarget | null>(null);

  const ledgerById = useMemo(
    () => new Map(ledgerEntries.map((e) => [e.id, e])),
    [ledgerEntries]
  );

  const allProfiles = useMemo(
    () =>
      buildUnifiedCustomerProfiles({
        customerArchives,
        accounts,
        customerHistory,
        ledgerEntries,
      }),
    [customerArchives, accounts, customerHistory, ledgerEntries]
  );

  const conflictCountByArchiveId = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of customerConflictScan.conflicts) {
      if (c.archiveId) {
        map.set(c.archiveId, (map.get(c.archiveId) ?? 0) + 1);
      }
      if (c.secondaryArchiveId) {
        map.set(
          c.secondaryArchiveId,
          (map.get(c.secondaryArchiveId) ?? 0) + 1
        );
      }
    }
    return map;
  }, [customerConflictScan.conflicts]);

  const slotDropdownOptions = useMemo<DropdownOption<string>[]>(() => {
    const opts: DropdownOption<string>[] = [];
    for (const acc of accounts) {
      const pm = PRODUCT_CATALOG[acc.product];
      for (const svc of acc.services) {
        const sm = SERVICE_CATALOG[svc.type];
        opts.push({
          value: `${acc.id}::${svc.id}`,
          label: `${acc.alias || acc.accountEmail} → ${sm.name}`,
          subtitle: `${pm.name} ${acc.tier} · 到期 ${acc.renewalDate}`,
          logo: sm.logo ?? pm.logo,
          badgeText:
            svc.type === 'antigravity_family'
              ? `${svc.customers.length}/${svc.carSize ?? 5}席`
              : `${svc.customers.length}客`,
        });
      }
    }
    return opts;
  }, [accounts]);

  const filteredProfiles = useMemo(() => {
    const todayStr = toDateString(new Date());
    const cutoffDateStr = shiftMonthsFromDateString(
      todayStr,
      -Math.max(1, withinMonths)
    );
    const trimmedQ = searchQuery.trim().toLowerCase();

    return allProfiles.filter((p) => {
      // 若用户输入了搜索词，即使在“当前在车”页签下也允许搜出匹配的客户档案（或按当前范围）
      if (!trimmedQ) {
        if (scope === 'active_only') {
          if (p.activeServices.length === 0) return false;
        } else if (scope === 'within_months') {
          const hasCurrent = p.activeServices.length > 0;
          const withinWindow =
            Boolean(p.lastServiceExpiryDate) &&
            p.lastServiceExpiryDate! >= cutoffDateStr;
          if (!hasCurrent && !withinWindow) return false;
        }
      } else {
        if (scope === 'active_only' && p.activeServices.length === 0) {
          // 保持筛选语义明确，提示用户可切至全部客户查看非在车档案
          return false;
        }
        if (scope === 'within_months') {
          const hasCurrent = p.activeServices.length > 0;
          const withinWindow =
            Boolean(p.lastServiceExpiryDate) &&
            p.lastServiceExpiryDate! >= cutoffDateStr;
          if (!hasCurrent && !withinWindow) return false;
        }
      }

      if (trimmedQ) {
        const tokens = trimmedQ.split(/\s+/).filter(Boolean);
        for (const tk of tokens) {
          if (!p.searchIndexText.includes(tk)) {
            return false;
          }
        }
      }

      return true;
    });
  }, [allProfiles, scope, withinMonths, searchQuery]);

  const summaryStats = useMemo(() => {
    const activeCount = allProfiles.filter(
      (p) => p.activeServices.length > 0
    ).length;
    const urgentCustCount = allProfiles.filter(
      (p) => p.urgentServices.length > 0
    ).length;
    const multiServiceCustCount = allProfiles.filter(
      (p) => p.activeServices.length > 1
    ).length;
    return {
      totalProfiles: allProfiles.length,
      activeCount,
      urgentCustCount,
      multiServiceCustCount,
    };
  }, [allProfiles]);

  const handleShareRenewalNotice = async (prof: UnifiedCustomerProfile) => {
    const targets =
      prof.urgentServices.length > 0
        ? prof.urgentServices
        : prof.activeServices;
    if (targets.length === 0) return;

    const lines = targets.map((t) => {
      const sm = SERVICE_CATALOG[t.service.type];
      const pm = PRODUCT_CATALOG[t.account.product];
      const st = getRenewalStatus(t.effectiveExpiryDate);
      return `· ${pm.name} ${sm.name}：${t.effectiveExpiryDate} 到期（${st.label}），续费 ${formatMoney(t.customer.price, t.customer.currency)}`;
    });

    const msg = `您好 ${prof.displayName}，您的订阅服务即将到期提醒：\n${lines.join('\n')}\n如需继续使用请告知续费，感谢支持！`;
    try {
      await Share.share({ message: msg });
    } catch {
      // ignore cancel
    }
  };

  const openEditProfileModal = (prof: UnifiedCustomerProfile) => {
    triggerSelectionHaptic();
    if (prof.archive) {
      setEditingArchive(prof.archive);
      setArchiveSeedDraft(null);
    } else {
      setEditingArchive(null);
      setArchiveSeedDraft({
        wechatNickname: prof.wechatNicknames[0],
        wechatId: prof.wechatIds[0],
        phone: prof.phones[0],
        notes: prof.notes,
        googleEmails: prof.googleEmails,
      });
    }
    setEditingArchiveActiveCount(prof.activeServices.length);
    setArchiveEditorOpen(true);
  };

  const totalConflictCount = customerConflictScan.conflicts.length;

  return (
    <>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* 顶部客户统计概览 */}
        <View style={styles.heroCard}>
          <View style={styles.heroMetricItem}>
            <Text style={styles.heroMetricNum}>{summaryStats.activeCount}</Text>
            <Text style={styles.heroMetricLabel}>当前在车客户</Text>
          </View>
          <View style={styles.heroDivider} />
          <View style={styles.heroMetricItem}>
            <Text
              style={[
                styles.heroMetricNum,
                summaryStats.urgentCustCount > 0 && { color: '#FDA4AF' },
              ]}
            >
              {summaryStats.urgentCustCount}
            </Text>
            <Text style={styles.heroMetricLabel}>7天内待续费</Text>
          </View>
          <View style={styles.heroDivider} />
          <View style={styles.heroMetricItem}>
            <Text style={[styles.heroMetricNum, { color: '#A5B4FC' }]}>
              {summaryStats.multiServiceCustCount}
            </Text>
            <Text style={styles.heroMetricLabel}>跨服务合并同客</Text>
          </View>
          <View style={styles.heroDivider} />
          <View style={styles.heroMetricItem}>
            <Text style={styles.heroMetricNum}>
              {summaryStats.totalProfiles}
            </Text>
            <Text style={styles.heroMetricLabel}>累计客户档案</Text>
          </View>
        </View>

        {/* 本地已有信息冲突横幅提醒 */}
        {totalConflictCount > 0 && (
          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              setFocusConflictArchiveId(null);
              setConflictModalOpen(true);
            }}
            style={styles.conflictAlertBanner}
          >
            <View style={styles.conflictAlertIcon}>
              <Ionicons name="warning" size={16} color="#B45309" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.conflictAlertTitle}>
                检测到 {totalConflictCount} 项客户资料冲突待确认
              </Text>
              <Text style={styles.conflictAlertSub}>
                含强绑定（微信号/手机号）不一致，或服务备注/谷歌号尚未录入客户档案，点此人工核对
              </Text>
            </View>
            <View style={styles.conflictAlertBtn}>
              <Text style={styles.conflictAlertBtnText}>去处理</Text>
            </View>
          </Pressable>
        )}

        {/* 检索框 + 冲突检查 & 新建客户档案工具栏 */}
        <View style={styles.toolbarRow}>
          <View style={[styles.searchBar, { flex: 1 }]}>
            <Ionicons name="search-outline" size={16} color={THEME.textMuted} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="搜昵称 / 微信号 / 手机 / 备注 / 谷歌号"
              placeholderTextColor={THEME.textMuted}
              autoCapitalize="none"
              style={styles.searchInput}
            />
            {searchQuery.length > 0 && (
              <Pressable hitSlop={8} onPress={() => setSearchQuery('')}>
                <Ionicons
                  name="close-circle"
                  size={17}
                  color={THEME.textMuted}
                />
              </Pressable>
            )}
          </View>

          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              setFocusConflictArchiveId(null);
              setConflictModalOpen(true);
            }}
            style={[
              styles.checkConflictBtn,
              totalConflictCount > 0 && styles.checkConflictBtnWarn,
            ]}
          >
            <Ionicons
              name={
                totalConflictCount > 0
                  ? 'shield-half-outline'
                  : 'shield-checkmark-outline'
              }
              size={14}
              color={totalConflictCount > 0 ? '#B45309' : '#059669'}
            />
            <Text
              style={[
                styles.checkConflictBtnText,
                totalConflictCount > 0
                  ? { color: '#B45309' }
                  : { color: '#059669' },
              ]}
            >
              {totalConflictCount > 0
                ? `冲突(${totalConflictCount})`
                : '冲突检查'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              setEditingArchive(null);
              setArchiveSeedDraft(null);
              setEditingArchiveActiveCount(0);
              setArchiveEditorOpen(true);
            }}
            style={styles.newArchiveBtn}
          >
            <Ionicons name="person-add-outline" size={13.5} color="#FFFFFF" />
            <Text style={styles.newArchiveBtnText}>建档案</Text>
          </Pressable>
        </View>

        {/* 范围切换：当前在车 / n个月内有服务(按最后到期计) / 全部客户 */}
        <SlidingSegmentedBar<CustomerScopeFilter>
          compact
          value={scope}
          onChange={setScope}
          options={[
            {
              value: 'active_only',
              label: '当前在车',
              badge: summaryStats.activeCount,
              iconName: 'person-outline',
            },
            {
              value: 'within_months',
              label: `${withinMonths}个月内有服务`,
              iconName: 'time-outline',
            },
            {
              value: 'all',
              label: '全部客户档案',
              badge: summaryStats.totalProfiles,
              iconName: 'people-outline',
            },
          ]}
        />

        {scope === 'within_months' && (
          <View style={styles.monthAdjustBar}>
            <Text style={styles.monthAdjustLabel}>
              按最后一次服务到期距今 ≤ {withinMonths} 个月：
            </Text>
            <View style={styles.monthQuickPills}>
              {[1, 2, 3, 6, 12].map((m) => {
                const selected = withinMonths === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => {
                      triggerSelectionHaptic();
                      setWithinMonths(m);
                    }}
                    style={[
                      styles.monthPill,
                      selected && styles.monthPillSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.monthPillText,
                        selected && styles.monthPillTextSelected,
                      ]}
                    >
                      {m}月
                    </Text>
                  </Pressable>
                );
              })}
              <View style={styles.stepperWrap}>
                <Pressable
                  hitSlop={6}
                  onPress={() => {
                    triggerSelectionHaptic();
                    setWithinMonths((prev) => Math.max(1, prev - 1));
                  }}
                  style={styles.stepBtn}
                >
                  <Ionicons name="remove" size={13} color={THEME.textPrimary} />
                </Pressable>
                <Text style={styles.stepValue}>{withinMonths}月</Text>
                <Pressable
                  hitSlop={6}
                  onPress={() => {
                    triggerSelectionHaptic();
                    setWithinMonths((prev) => Math.min(60, prev + 1));
                  }}
                  style={styles.stepBtn}
                >
                  <Ionicons name="add" size={13} color={THEME.textPrimary} />
                </Pressable>
              </View>
            </View>
          </View>
        )}

        {/* 客户档案列表 */}
        {filteredProfiles.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="people-outline" size={34} color={THEME.textMuted} />
            <Text style={styles.emptyTitle}>未找到匹配的客户</Text>
            <Text style={styles.emptyDesc}>
              {searchQuery.trim() || scope !== 'all'
                ? '可切换至「全部客户档案」范围查看历史下车或刚建立尚未上车的客户档案'
                : '当前暂无客户档案记录，可点击右上角「建档案」添加'}
            </Text>
          </View>
        ) : (
          <View style={styles.listGap}>
            {filteredProfiles.map((prof, idx) => {
              const isExpanded =
                expandedIds[prof.profileId] !== undefined
                  ? expandedIds[prof.profileId]
                  : idx < 2;
              const totalPaidText = formatMultiCurrencyTotals(
                prof.totalPayments,
                currencySettings
              );
              const settledPaidText = formatMultiCurrencyTotals(
                prof.settledPayments,
                currencySettings
              );
              const pendingRenewalText = formatMultiCurrencyTotals(
                prof.pendingRenewalPayments,
                currencySettings
              );
              const cardConflicts = prof.archive
                ? conflictCountByArchiveId.get(prof.archive.id) ?? 0
                : 0;

              // 历史记录仅展示已完结项（排除当前服务中未完结账单，且不与已下车归档重复）
              const activeLedgerIds = new Set(
                prof.activeServices
                  .map((s) => s.customer.activeLedgerEntryId)
                  .filter((id): id is string => Boolean(id))
              );
              const completedExtraLedgerEntries = prof.ledgerEntries.filter(
                (e) =>
                  e.serviceStatus !== 'in_progress' &&
                  !activeLedgerIds.has(e.id) &&
                  !prof.historyServices.some((h) => h.ledgerEntryId === e.id)
              );

              return (
                <View key={prof.profileId} style={styles.custCard}>
                  <Pressable
                    onPress={() => {
                      triggerSelectionHaptic();
                      setExpandedIds((prev) => ({
                        ...prev,
                        [prof.profileId]: !isExpanded,
                      }));
                    }}
                    style={styles.cardHeader}
                  >
                    <View style={styles.headerTopRow}>
                      <View style={styles.nameRow}>
                        <View
                          style={[
                            styles.avatarBadge,
                            prof.activeServices.length === 0 &&
                              styles.avatarBadgeInactive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.avatarLetter,
                              prof.activeServices.length === 0 && {
                                color: '#64748B',
                              },
                            ]}
                          >
                            {prof.displayName.slice(0, 1).toUpperCase()}
                          </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={styles.titleWithTags}>
                            <Text numberOfLines={1} style={styles.custTitle}>
                              {prof.displayName}
                            </Text>
                            {prof.activeServices.length > 0 ? (
                              <View style={styles.activeTag}>
                                <Text style={styles.activeTagText}>
                                  在车 {prof.activeServices.length} 项
                                </Text>
                              </View>
                            ) : (
                              <View style={styles.inactiveTag}>
                                <Text style={styles.inactiveTagText}>
                                  无在车服务
                                </Text>
                              </View>
                            )}
                            {prof.urgentServices.length > 0 && (
                              <View style={styles.urgentTag}>
                                <Text style={styles.urgentTagText}>
                                  待续 {prof.urgentServices.length} 项
                                </Text>
                              </View>
                            )}
                            {cardConflicts > 0 && (
                              <Pressable
                                hitSlop={6}
                                onPress={(e) => {
                                  e.stopPropagation();
                                  triggerSelectionHaptic();
                                  setFocusConflictArchiveId(
                                    prof.archive?.id ?? null
                                  );
                                  setConflictModalOpen(true);
                                }}
                                style={styles.conflictMiniBadge}
                              >
                                <Text style={styles.conflictMiniBadgeText}>
                                  冲突 {cardConflicts}
                                </Text>
                              </Pressable>
                            )}
                          </View>

                          <Text
                            numberOfLines={1}
                            style={styles.subIdentityLine}
                          >
                            {[
                              prof.wechatIds[0] ? `微:${prof.wechatIds[0]}` : '',
                              prof.phones[0] || '',
                              prof.googleEmails.length > 0
                                ? `${prof.googleEmails.length}个谷歌号`
                                : '',
                              prof.notes.length > 0
                                ? `${prof.notes.length}条备注`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ') ||
                              `最后服务到期: ${
                                prof.lastServiceExpiryDate ?? '尚未上车'
                              }`}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.headerRightCol}>
                        <Pressable
                          hitSlop={6}
                          onPress={(e) => {
                            e.stopPropagation();
                            toggleDisplayCurrency();
                          }}
                        >
                          <Text style={styles.totalPayLabel}>累计总付款</Text>
                          <Text style={styles.totalPayValue}>
                            {totalPaidText}
                          </Text>
                        </Pressable>
                      </View>
                      <RotatingChevron expanded={isExpanded} />
                    </View>
                  </Pressable>

                  <AnimatedCollapsible expanded={isExpanded}>
                    <View style={styles.cardBody}>
                      {/* 1. 客户档案资料栏 + 补充/修改档案按钮 */}
                      <View style={styles.archiveBlock}>
                        <View style={styles.archiveBlockHeader}>
                          <Text
                            numberOfLines={1}
                            style={styles.archiveBlockTitle}
                          >
                            客户档案资料
                          </Text>
                          <Pressable
                            onPress={() => openEditProfileModal(prof)}
                            style={styles.editArchiveBtn}
                          >
                            <Ionicons
                              name="create-outline"
                              size={13}
                              color="#4F46E5"
                            />
                            <Text style={styles.editArchiveBtnText}>
                              补充/修改资料
                            </Text>
                          </Pressable>
                        </View>

                        <View style={styles.infoGrid}>
                          {prof.wechatNicknames[0] && (
                            <View style={styles.infoPill}>
                              <Text style={styles.infoKey}>昵称:</Text>
                              <Text selectable style={styles.infoVal}>
                                {prof.wechatNicknames[0]}
                              </Text>
                            </View>
                          )}
                          {prof.wechatIds[0] && (
                            <View style={styles.infoPill}>
                              <Text style={styles.infoKey}>微信号:</Text>
                              <Text selectable style={styles.infoVal}>
                                {prof.wechatIds[0]}
                              </Text>
                            </View>
                          )}
                          {prof.phones[0] && (
                            <View style={styles.infoPill}>
                              <Text style={styles.infoKey}>手机:</Text>
                              <Text selectable style={styles.infoVal}>
                                {prof.phones[0]}
                              </Text>
                            </View>
                          )}
                          {prof.notes.map((nt) => (
                            <View key={nt} style={styles.notePill}>
                              <Ionicons
                                name="pricetag-outline"
                                size={10.5}
                                color="#0F766E"
                              />
                              <Text selectable style={styles.notePillText}>
                                {nt}
                              </Text>
                            </View>
                          ))}
                          {prof.googleEmails.map((em) => (
                            <View key={em} style={styles.googleEmailPill}>
                              <Ionicons
                                name="logo-google"
                                size={11}
                                color="#4F46E5"
                              />
                              <Text selectable style={styles.googleEmailText}>
                                {em}
                              </Text>
                            </View>
                          ))}
                        </View>
                      </View>

                      {/* 2. 财务与待续费摘要条 */}
                      <View style={styles.financeSummaryRow}>
                        <View style={styles.finCell}>
                          <Text style={styles.finCellLabel}>累计总付款</Text>
                          <Text style={styles.finCellValGreen}>
                            {totalPaidText}
                          </Text>
                        </View>
                        <View style={styles.finCell}>
                          <Text style={styles.finCellLabel}>账本已入账</Text>
                          <Text style={styles.finCellVal}>
                            {settledPaidText}
                          </Text>
                        </View>
                        <View style={styles.finCell}>
                          <Text style={styles.finCellLabel}>7天内待续费</Text>
                          <Text
                            style={[
                              styles.finCellVal,
                              prof.urgentServices.length > 0 && {
                                color: THEME.danger,
                              },
                            ]}
                          >
                            {prof.urgentServices.length > 0
                              ? pendingRenewalText
                              : '¥0 (无临期)'}
                          </Text>
                        </View>
                        <View style={styles.finCell}>
                          <Text style={styles.finCellLabel}>最后服务到期</Text>
                          <Text style={styles.finCellVal}>
                            {prof.lastServiceExpiryDate ?? '-'}
                          </Text>
                        </View>
                      </View>

                      {/* 3. 当前在车服务列表 */}
                      <View style={styles.subSection}>
                        <View style={styles.subSectionHeader}>
                          <Text style={styles.subSectionTitle}>
                            当前服务 ({prof.activeServices.length})
                          </Text>
                          <View style={styles.subHeaderActions}>
                            {prof.activeServices.length > 0 && (
                              <Pressable
                                onPress={() => handleShareRenewalNotice(prof)}
                                style={styles.shareNoticeBtn}
                              >
                                <Ionicons
                                  name="paper-plane-outline"
                                  size={11.5}
                                  color="#4F46E5"
                                />
                                <Text style={styles.shareNoticeText}>
                                  发续费提醒
                                </Text>
                              </Pressable>
                            )}
                            {slotDropdownOptions.length > 0 && (
                              <DropdownSelect<string>
                                compact
                                searchable
                                searchPlaceholder="搜索账号或服务..."
                                value=""
                                options={slotDropdownOptions}
                                customTriggerLabel="+ 加购服务"
                                menuTitle={`为「${prof.displayName}」新挂载一项服务`}
                                minMenuWidth={285}
                                onChange={(composite) => {
                                  const [accId, svcId] = composite.split('::');
                                  const acc = accounts.find(
                                    (a) => a.id === accId
                                  );
                                  const svc = acc?.services.find(
                                    (s) => s.id === svcId
                                  );
                                  if (acc && svc) {
                                    // 仅预填单值身份字段并关联客户档案，多条备注与多个谷歌号在弹窗内供按需点选（非必选）
                                    onAddCustomerWithPrefill(
                                      acc,
                                      svc,
                                      {
                                        wechatNickname:
                                          prof.archive?.wechatNickname ??
                                          prof.wechatNicknames[0],
                                        wechatId:
                                          prof.archive?.wechatId ??
                                          prof.wechatIds[0],
                                        phone:
                                          prof.archive?.phone ?? prof.phones[0],
                                      },
                                      prof.archive?.id
                                    );
                                  }
                                }}
                              />
                            )}
                          </View>
                        </View>

                        {prof.activeServices.length === 0 ? (
                          <Text style={styles.emptySubHint}>
                            当前无在车服务（可点击右上「+ 加购服务」上车）
                          </Text>
                        ) : (
                          <View style={styles.svcRows}>
                            {prof.activeServices.map((ref) => {
                              const sm = SERVICE_CATALOG[ref.service.type];
                              const pm = PRODUCT_CATALOG[ref.account.product];
                              const st = getRenewalStatus(
                                ref.effectiveExpiryDate
                              );
                              const bound = isAccountBoundService(
                                ref.service.type
                              );
                              const used = bound
                                ? getCustomerUsedTimeInfo(ref.customer.startDate)
                                : null;

                              return (
                                <Pressable
                                  key={ref.customer.id}
                                  onPress={() =>
                                    onEditCustomer(
                                      ref.account,
                                      ref.service,
                                      ref.customer
                                    )
                                  }
                                  style={styles.svcItemRow}
                                >
                                  <View style={styles.svcItemTop}>
                                    <View style={styles.svcItemLeftTitle}>
                                      <View
                                        style={[
                                          styles.miniSvcBadge,
                                          { backgroundColor: sm.badgeBg },
                                        ]}
                                      >
                                        <Image
                                          source={pm.logo}
                                          style={styles.miniProdLogo}
                                          resizeMode="contain"
                                        />
                                        <Text
                                          style={[
                                            styles.miniSvcBadgeText,
                                            { color: sm.badgeColor },
                                          ]}
                                        >
                                          {sm.shortName}
                                        </Text>
                                      </View>
                                      <Text
                                        numberOfLines={1}
                                        style={styles.svcAccName}
                                      >
                                        {ref.account.alias ||
                                          ref.account.accountEmail}
                                      </Text>
                                    </View>

                                    <View style={styles.svcTopRight}>
                                      <Text style={styles.svcPriceText}>
                                        {formatMoney(
                                          ref.customer.price,
                                          ref.customer.currency,
                                          currencySettings
                                        )}
                                      </Text>
                                      <View
                                        style={[
                                          styles.svcStatusPill,
                                          { backgroundColor: st.bgColor },
                                        ]}
                                      >
                                        <Text
                                          style={[
                                            styles.svcStatusPillText,
                                            { color: st.textColor },
                                          ]}
                                        >
                                          {st.shortLabel}
                                        </Text>
                                      </View>
                                    </View>
                                  </View>

                                  <View style={styles.svcItemBottom}>
                                    <Text
                                      numberOfLines={1}
                                      style={styles.svcDateText}
                                    >
                                      {bound
                                        ? ref.customer.startDate
                                          ? `${ref.customer.startDate.slice(5)}起 · 随号${ref.effectiveExpiryDate.slice(5)}${
                                              used ? ` (${used.label})` : ''
                                            }`
                                          : `随号 ${ref.effectiveExpiryDate}`
                                        : ref.customer.startDate
                                        ? `${ref.customer.startDate} → ${ref.effectiveExpiryDate}`
                                        : `到期 ${ref.effectiveExpiryDate}`}
                                      {ref.account.alias
                                        ? ` · ${ref.account.accountEmail}`
                                        : ''}
                                    </Text>

                                    <View style={styles.svcRightActions}>
                                      <Pressable
                                        onPress={(e) => {
                                          e.stopPropagation();
                                          triggerImpactHaptic();
                                          quickRenewCustomer(
                                            ref.account.id,
                                            ref.service.id,
                                            ref.customer.id,
                                            1
                                          );
                                        }}
                                        style={styles.plusBtn}
                                      >
                                        <Text style={styles.plusBtnText}>
                                          +1月
                                        </Text>
                                      </Pressable>
                                      <Pressable
                                        onPress={(e) => {
                                          e.stopPropagation();
                                          triggerSelectionHaptic();
                                          onTransferCustomer(
                                            ref.account,
                                            ref.service,
                                            ref.customer
                                          );
                                        }}
                                        style={styles.transferBtn}
                                      >
                                        <Text style={styles.transferBtnText}>
                                          平移
                                        </Text>
                                      </Pressable>
                                      <Pressable
                                        onPress={(e) => {
                                          e.stopPropagation();
                                          triggerSelectionHaptic();
                                          onOffboardCustomer(
                                            ref.account,
                                            ref.service,
                                            ref.customer
                                          );
                                        }}
                                        style={styles.offBtn}
                                      >
                                        <Text style={styles.offBtnText}>下车</Text>
                                      </Pressable>
                                    </View>
                                  </View>
                                </Pressable>
                              );
                            })}
                          </View>
                        )}
                      </View>

                      {/* 4. 历史已完结服务与往期续费记录（不重复展示当前服务中项目） */}
                      {(prof.historyServices.length > 0 ||
                        completedExtraLedgerEntries.length > 0) && (
                        <View style={styles.subSection}>
                          <Text style={styles.subSectionTitle}>
                            历史已完结记录 (已下车 {prof.historyServices.length}{' '}
                            项
                            {completedExtraLedgerEntries.length > 0
                              ? ` · 往期完结账单 ${completedExtraLedgerEntries.length} 笔`
                              : ''}
                            )
                          </Text>

                          <View style={styles.svcRows}>
                            {prof.historyServices.map((h) => {
                              const sm = SERVICE_CATALOG[h.serviceType];
                              const pm = PRODUCT_CATALOG[h.product];
                              const linkedEntry = h.ledgerEntryId
                                ? ledgerById.get(h.ledgerEntryId)
                                : undefined;
                              const resolvedStart =
                                h.startDate ||
                                linkedEntry?.date ||
                                inferInitialCycleStartDate({
                                  startDate: h.startDate,
                                  expiryDate: h.plannedExpiryDate,
                                  isAccountBound: isAccountBoundService(
                                    h.serviceType
                                  ),
                                });
                              const resolvedEnd =
                                h.effectiveEndDate ||
                                linkedEntry?.periodEndDate ||
                                h.offboardDate ||
                                h.plannedExpiryDate;

                              return (
                                <Pressable
                                  key={h.id}
                                  onPress={() => {
                                    triggerSelectionHaptic();
                                    setHistoryEditorTarget({
                                      kind: 'history',
                                      record: h,
                                    });
                                  }}
                                  style={({ pressed }) => [
                                    styles.historyRow,
                                    pressed && { backgroundColor: '#F1F5F9' },
                                  ]}
                                >
                                  <View style={styles.historyTopLine}>
                                    <View style={styles.historyLeftTitle}>
                                      <View
                                        style={[
                                          styles.miniSvcBadge,
                                          { backgroundColor: sm.badgeBg },
                                        ]}
                                      >
                                        <Image
                                          source={pm.logo}
                                          style={styles.miniProdLogo}
                                          resizeMode="contain"
                                        />
                                        <Text
                                          style={[
                                            styles.miniSvcBadgeText,
                                            { color: sm.badgeColor },
                                          ]}
                                        >
                                          {sm.shortName}
                                        </Text>
                                      </View>
                                      <Text
                                        numberOfLines={1}
                                        style={styles.historyTitle}
                                      >
                                        {h.accountAlias || h.accountEmail}
                                      </Text>
                                      <View
                                        style={[
                                          styles.historyModePill,
                                          h.offboardMode === 'early'
                                            ? styles.historyModePillAmber
                                            : styles.historyModePillGray,
                                        ]}
                                      >
                                        <Text
                                          style={[
                                            styles.historyModePillText,
                                            h.offboardMode === 'early'
                                              ? { color: '#B45309' }
                                              : { color: '#64748B' },
                                          ]}
                                        >
                                          {h.offboardMode === 'early'
                                            ? '退费下车'
                                            : '正常完结'}
                                        </Text>
                                      </View>
                                    </View>

                                    <View style={styles.historyRightGroup}>
                                      <Text style={styles.historyPrice}>
                                        实付{' '}
                                        {formatMoney(
                                          h.netPrice,
                                          h.currency,
                                          currencySettings
                                        )}
                                      </Text>
                                      <View style={styles.historyEditBadge}>
                                        <Ionicons
                                          name="create-outline"
                                          size={12.5}
                                          color="#4F46E5"
                                        />
                                        <Text style={styles.historyEditText}>
                                          修改
                                        </Text>
                                      </View>
                                    </View>
                                  </View>

                                  <Text style={styles.historyMeta}>
                                    周期：{resolvedStart} → {resolvedEnd}
                                    {h.offboardMode === 'early' &&
                                    h.refundAmount > 0
                                      ? ` · 原收 +${formatMoney(
                                          h.originalPrice,
                                          h.currency,
                                          currencySettings
                                        )} / 退 -${formatMoney(
                                          h.refundAmount,
                                          h.currency,
                                          currencySettings
                                        )}`
                                      : ''}
                                    {h.note ? ` · ${h.note}` : ''}
                                  </Text>
                                </Pressable>
                              );
                            })}

                            {completedExtraLedgerEntries.map((e) => {
                              const sm = e.serviceType
                                ? SERVICE_CATALOG[e.serviceType]
                                : undefined;
                              const pm = e.product
                                ? PRODUCT_CATALOG[e.product]
                                : undefined;
                              const subRangeMatch = e.subtitle?.match(
                                /(\d{4}-\d{2}-\d{2})\s*→\s*(\d{4}-\d{2}-\d{2})/
                              );
                              const startStr = subRangeMatch
                                ? subRangeMatch[1]
                                : e.date;
                              const endStr =
                                e.periodEndDate ||
                                (subRangeMatch ? subRangeMatch[2] : undefined);
                              const hasEarlyRef =
                                typeof e.refundAmount === 'number' &&
                                e.refundAmount > 0;

                              return (
                                <Pressable
                                  key={e.id}
                                  onPress={() => {
                                    triggerSelectionHaptic();
                                    setHistoryEditorTarget({
                                      kind: 'ledger',
                                      entry: e,
                                    });
                                  }}
                                  style={({ pressed }) => [
                                    styles.historyRow,
                                    pressed && { backgroundColor: '#F1F5F9' },
                                  ]}
                                >
                                  <View style={styles.historyTopLine}>
                                    <View style={styles.historyLeftTitle}>
                                      {sm && pm ? (
                                        <View
                                          style={[
                                            styles.miniSvcBadge,
                                            { backgroundColor: sm.badgeBg },
                                          ]}
                                        >
                                          <Image
                                            source={pm.logo}
                                            style={styles.miniProdLogo}
                                            resizeMode="contain"
                                          />
                                          <Text
                                            style={[
                                              styles.miniSvcBadgeText,
                                              { color: sm.badgeColor },
                                            ]}
                                          >
                                            {sm.shortName}
                                          </Text>
                                        </View>
                                      ) : null}
                                      <Text
                                        numberOfLines={1}
                                        style={styles.historyTitle}
                                      >
                                        {e.accountAlias ||
                                          e.accountEmail ||
                                          e.title}
                                      </Text>
                                      <View
                                        style={[
                                          styles.historyModePill,
                                          hasEarlyRef
                                            ? styles.historyModePillAmber
                                            : styles.historyModePillGray,
                                        ]}
                                      >
                                        <Text
                                          style={[
                                            styles.historyModePillText,
                                            hasEarlyRef
                                              ? { color: '#B45309' }
                                              : { color: '#64748B' },
                                          ]}
                                        >
                                          {hasEarlyRef ? '退费完结' : '往期完结'}
                                        </Text>
                                      </View>
                                    </View>

                                    <View style={styles.historyRightGroup}>
                                      <Text style={styles.historyPrice}>
                                        +
                                        {formatMoney(
                                          e.amount,
                                          e.currency,
                                          currencySettings
                                        )}
                                      </Text>
                                      <View style={styles.historyEditBadge}>
                                        <Ionicons
                                          name="create-outline"
                                          size={12.5}
                                          color="#4F46E5"
                                        />
                                        <Text style={styles.historyEditText}>
                                          修改
                                        </Text>
                                      </View>
                                    </View>
                                  </View>

                                  <Text style={styles.historyMeta}>
                                    {endStr
                                      ? `周期：${startStr} → ${endStr}`
                                      : `日期：${startStr}`}
                                    {hasEarlyRef
                                      ? ` · 原收 +${formatMoney(
                                          e.originalAmount ?? e.amount,
                                          e.currency,
                                          currencySettings
                                        )} / 退 -${formatMoney(
                                          e.refundAmount!,
                                          e.currency,
                                          currencySettings
                                        )}`
                                      : ''}
                                    {e.customerSnapshot?.note
                                      ? ` · ${e.customerSnapshot.note}`
                                      : !endStr && e.subtitle
                                      ? ` · ${e.subtitle}`
                                      : ''}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        </View>
                      )}
                    </View>
                  </AnimatedCollapsible>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* 客户档案编辑 / 新建弹窗 */}
      <CustomerArchiveEditorModal
        visible={archiveEditorOpen}
        editingArchive={editingArchive}
        seedDraft={archiveSeedDraft}
        activeServiceCount={editingArchiveActiveCount}
        onClose={() => {
          setArchiveEditorOpen(false);
          setEditingArchive(null);
          setArchiveSeedDraft(null);
        }}
      />

      {/* 本地数据冲突核对中心弹窗 */}
      <CustomerConflictModal
        visible={conflictModalOpen}
        focusArchiveId={focusConflictArchiveId}
        onClose={() => {
          setConflictModalOpen(false);
          setFocusConflictArchiveId(null);
        }}
        onInspectServiceCustomer={(acc, svc, cust) => {
          onEditCustomer(acc, svc, cust);
        }}
        onInspectArchive={(arch) => {
          const activeCnt =
            allProfiles.find((p) => p.archive?.id === arch.id)?.activeServices
              .length ?? 0;
          setEditingArchive(arch);
          setArchiveSeedDraft(null);
          setEditingArchiveActiveCount(activeCnt);
          setArchiveEditorOpen(true);
        }}
      />

      {/* 历史完结记录与往期账单修改弹窗（双向同步收支账本） */}
      <LedgerRecordEditorModal
        visible={Boolean(historyEditorTarget)}
        target={historyEditorTarget}
        onClose={() => setHistoryEditorTarget(null)}
      />
    </>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 15,
    paddingTop: 2,
    paddingBottom: 34,
    gap: 10,
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111827',
    borderRadius: 18,
    paddingVertical: 13,
    paddingHorizontal: 10,
  },
  heroMetricItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  heroMetricNum: {
    fontSize: 18,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  heroMetricLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#94A3B8',
  },
  heroDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  conflictAlertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: '#FFFBEB',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  conflictAlertIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  conflictAlertTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#92400E',
  },
  conflictAlertSub: {
    fontSize: 11,
    color: '#B45309',
    marginTop: 1.5,
    lineHeight: 15,
  },
  conflictAlertBtn: {
    backgroundColor: '#D97706',
    paddingHorizontal: 9,
    paddingVertical: 5.5,
    borderRadius: 8,
  },
  conflictAlertBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8.5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchInput: {
    flex: 1,
    fontSize: 12.5,
    color: THEME.textPrimary,
    paddingVertical: 0,
  },
  checkConflictBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    borderRadius: 11,
    paddingHorizontal: 9,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  checkConflictBtnWarn: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  checkConflictBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  newArchiveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    backgroundColor: '#4F46E5',
    borderRadius: 11,
    paddingHorizontal: 9.5,
    paddingVertical: 9,
  },
  newArchiveBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  monthAdjustBar: {
    backgroundColor: '#FFFFFF',
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 7,
  },
  monthAdjustLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  monthQuickPills: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  monthPill: {
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  monthPillSelected: {
    backgroundColor: '#4F46E5',
  },
  monthPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  monthPillTextSelected: {
    color: '#FFFFFF',
  },
  stepperWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 'auto',
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  stepBtn: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: {
    fontSize: 11.5,
    fontWeight: '800',
    color: THEME.textPrimary,
    minWidth: 28,
    textAlign: 'center',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingVertical: 38,
    paddingHorizontal: 22,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  emptyDesc: {
    fontSize: 12,
    color: THEME.textMuted,
    textAlign: 'center',
    lineHeight: 17,
  },
  listGap: {
    gap: 10,
  },
  custCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  cardHeader: {
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  nameRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minWidth: 0,
  },
  avatarBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBadgeInactive: {
    backgroundColor: '#F1F5F9',
  },
  avatarLetter: {
    fontSize: 15,
    fontWeight: '900',
    color: '#4F46E5',
  },
  titleWithTags: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  custTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  activeTag: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  activeTagText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#059669',
  },
  inactiveTag: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  inactiveTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
  },
  urgentTag: {
    backgroundColor: '#FFF1F2',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  urgentTagText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#E11D48',
  },
  conflictMiniBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  conflictMiniBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#B45309',
  },
  subIdentityLine: {
    fontSize: 11.5,
    color: THEME.textMuted,
    marginTop: 2,
  },
  headerRightCol: {
    alignItems: 'flex-end',
    marginRight: 2,
  },
  totalPayLabel: {
    fontSize: 10,
    color: THEME.textMuted,
    fontWeight: '600',
    textAlign: 'right',
  },
  totalPayValue: {
    fontSize: 13.5,
    fontWeight: '900',
    color: '#059669',
    marginTop: 1,
  },
  cardBody: {
    paddingHorizontal: 13,
    paddingBottom: 13,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 10,
  },
  archiveBlock: {
    backgroundColor: '#FAFBFD',
    borderRadius: 12,
    padding: 9.5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 7,
  },
  archiveBlockHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  archiveBlockTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  editArchiveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 0,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8.5,
    paddingVertical: 4.5,
    borderRadius: 7,
  },
  editArchiveBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#4F46E5',
  },
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  infoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  infoKey: {
    fontSize: 11,
    color: THEME.textMuted,
    fontWeight: '600',
  },
  infoVal: {
    fontSize: 11.5,
    color: THEME.textPrimary,
    fontWeight: '700',
  },
  notePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    backgroundColor: '#F0FDFA',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#CCFBF1',
  },
  notePillText: {
    fontSize: 11.5,
    color: '#0F766E',
    fontWeight: '700',
  },
  googleEmailPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
  },
  googleEmailText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#4338CA',
  },
  financeSummaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: '#F8FAFC',
    borderRadius: 11,
    paddingVertical: 8,
    paddingHorizontal: 10,
    rowGap: 8,
    columnGap: 10,
  },
  finCell: {
    width: '47%',
    flexGrow: 1,
    gap: 2,
  },
  finCellLabel: {
    fontSize: 10,
    color: THEME.textMuted,
    fontWeight: '600',
  },
  finCellVal: {
    fontSize: 11.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  finCellValGreen: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#059669',
  },
  subSection: {
    gap: 6,
  },
  subSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  subSectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: THEME.textSecondary,
  },
  subHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  shareNoticeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 4.5,
    borderRadius: 8,
  },
  shareNoticeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4F46E5',
  },
  emptySubHint: {
    fontSize: 11.5,
    color: THEME.textMuted,
    paddingVertical: 4,
  },
  svcRows: {
    gap: 6,
  },
  svcItemRow: {
    gap: 5,
    backgroundColor: '#F8FAFC',
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 8.5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  svcItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  svcItemLeftTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  miniSvcBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    flexShrink: 0,
  },
  miniProdLogo: {
    width: 11.5,
    height: 11.5,
    borderRadius: 2.5,
  },
  miniSvcBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  svcAccName: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  svcTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  svcStatusPill: {
    paddingHorizontal: 5.5,
    paddingVertical: 2,
    borderRadius: 5.5,
  },
  svcStatusPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  svcItemBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  svcDateText: {
    fontSize: 11,
    color: THEME.textSecondary,
    flex: 1,
  },
  svcRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  svcPriceText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#059669',
  },
  plusBtn: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 7.5,
    paddingVertical: 4.5,
    borderRadius: 7,
  },
  plusBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  transferBtn: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 7.5,
    paddingVertical: 4.5,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  transferBtnText: {
    color: '#4F46E5',
    fontSize: 11,
    fontWeight: '800',
  },
  offBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 7.5,
    paddingVertical: 4.5,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  offBtnText: {
    color: THEME.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  historyRow: {
    gap: 4.5,
    backgroundColor: '#FAFBFD',
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 8.5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  historyTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  historyLeftTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5.5,
    flex: 1,
    minWidth: 0,
  },
  historyTitle: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  historyModePill: {
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 5,
    flexShrink: 0,
  },
  historyModePillGray: {
    backgroundColor: '#F1F5F9',
  },
  historyModePillAmber: {
    backgroundColor: '#FFFBEB',
  },
  historyModePillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  historyRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  historyEditBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    paddingHorizontal: 6.5,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  historyEditText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#4F46E5',
  },
  historyMeta: {
    fontSize: 11,
    color: THEME.textSecondary,
    lineHeight: 15.5,
  },
  historyPrice: {
    fontSize: 12,
    fontWeight: '800',
    color: '#059669',
  },
});
