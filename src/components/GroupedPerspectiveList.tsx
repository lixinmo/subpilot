import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  ALL_PLATFORM_CHANNELS,
  PLATFORM_CATALOG,
  PRODUCT_CATALOG,
  SERVICE_CATALOG,
  THEME,
} from '../constants/catalog';
import { FocusedContextInfo, useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountPresetDraft,
  AccountServiceSlot,
  AIAccount,
  AIProductId,
  CustomerSubscription,
  PaymentPlatform,
  ServiceType,
  ViewPerspective,
} from '../types/models';
import {
  formatMoney,
  formatMultiCurrencyTotals,
  getRenewalStatus,
} from '../utils/formatters';
import {
  AnimatedCollapsible,
  CascadeCardEntrance,
  RotatingChevron,
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from './AnimatedPrimitives';

interface CustomerItemWithRef {
  customer: CustomerSubscription;
  account: AIAccount;
  service: AccountServiceSlot;
}

interface PerspectiveGroupBucket {
  id: string;
  title: string;
  subtitle: string;
  badgeText: string;
  accentColor: string;
  accentSoft: string;
  accounts: AIAccount[];
  platformInfo?: {
    platformType: PaymentPlatform;
    platformAccount: string;
  };
  serviceRefs?: { account: AIAccount; service: AccountServiceSlot }[];
  customers: CustomerItemWithRef[];
}

interface GroupedPerspectiveListProps {
  perspective: Exclude<ViewPerspective, 'by_account'>;
  accounts: AIAccount[];
  expandedIds: Record<string, boolean>;
  onToggleGroup: (id: string, focusInfo: FocusedContextInfo) => void;
  onEditAccount: (account: AIAccount) => void;
  onCreateAccountWithPreset: (preset: AccountPresetDraft) => void;
  onAddCustomer: (account: AIAccount, service: AccountServiceSlot) => void;
  onEditCustomer: (
    account: AIAccount,
    service: AccountServiceSlot,
    customer: CustomerSubscription
  ) => void;
}

export const GroupedPerspectiveList: React.FC<GroupedPerspectiveListProps> = ({
  perspective,
  accounts,
  expandedIds,
  onToggleGroup,
  onEditAccount,
  onCreateAccountWithPreset,
  onAddCustomer,
  onEditCustomer,
}) => {
  const {
    focusedGroup,
    urgencyFilter,
    currencySettings,
    toggleDisplayCurrency,
    quickRenewCustomer,
  } = useWorkbench();

  const buckets = useMemo<PerspectiveGroupBucket[]>(() => {
    const sortAccountsByRenewal = (list: AIAccount[]) =>
      [...list].sort((a, b) => a.renewalDate.localeCompare(b.renewalDate));

    const sortCustomersByRenewal = (list: CustomerItemWithRef[]) =>
      [...list].sort((a, b) =>
        a.customer.renewalDate.localeCompare(b.customer.renewalDate)
      );

    if (perspective === 'by_product') {
      const productOrder: AIProductId[] = ['gemini', 'chatgpt'];
      return productOrder
        .map((pid) => {
          const pMeta = PRODUCT_CATALOG[pid];
          const matchedAccounts = sortAccountsByRenewal(
            accounts.filter((a) => a.product === pid)
          );
          const custs: CustomerItemWithRef[] = [];
          for (const acc of matchedAccounts) {
            for (const svc of acc.services) {
              for (const c of svc.customers) {
                custs.push({ customer: c, account: acc, service: svc });
              }
            }
          }
          return {
            id: `prod_${pid}`,
            title: pMeta.name,
            subtitle: `${matchedAccounts.length} 个订阅账号 · ${custs.length} 组客户`,
            badgeText: pMeta.shortTag,
            accentColor: pMeta.accent,
            accentSoft: pMeta.accentSoft,
            accounts: matchedAccounts,
            customers: sortCustomersByRenewal(custs),
          };
        })
        .filter((b) => b.accounts.length > 0);
    }

    if (perspective === 'by_service') {
      const serviceOrder: ServiceType[] = [
        'antigravity_family',
        'flow',
        'colab',
        'gemini_app',
        'gpt_rental',
      ];
      return serviceOrder
        .map((sType) => {
          const sMeta = SERVICE_CATALOG[sType];
          const matchedAccounts: AIAccount[] = [];
          const svcRefs: { account: AIAccount; service: AccountServiceSlot }[] =
            [];
          const custs: CustomerItemWithRef[] = [];

          for (const acc of accounts) {
            for (const svc of acc.services) {
              if (svc.type === sType) {
                matchedAccounts.push(acc);
                svcRefs.push({ account: acc, service: svc });
                for (const c of svc.customers) {
                  custs.push({ customer: c, account: acc, service: svc });
                }
              }
            }
          }

          return {
            id: `svc_${sType}`,
            title: sMeta.name,
            subtitle: `${sMeta.description} · ${custs.length} 组客户`,
            badgeText: PRODUCT_CATALOG[sMeta.product].name,
            accentColor: sMeta.badgeColor,
            accentSoft: sMeta.badgeBg,
            accounts: sortAccountsByRenewal(matchedAccounts),
            serviceRefs: svcRefs,
            customers: sortCustomersByRenewal(custs),
          };
        })
        .filter((b) => b.accounts.length > 0);
    }

    // perspective === 'by_platform' (按平台账号聚合，支持1个平台账号对应多个ChatGPT与多途径Gemini)
    const map = new Map<string, AIAccount[]>();
    for (const acc of accounts) {
      const normalized = (acc.platformAccount.trim() || '未命名平台账号').toLowerCase();
      const key = `${acc.platformType}::${normalized}`;
      const prev = map.get(key) ?? [];
      prev.push(acc);
      map.set(key, prev);
    }

    return Array.from(map.entries()).map(([key, groupAccounts]) => {
      const first = groupAccounts[0];
      const platMeta = PLATFORM_CATALOG[first.platformType];
      const sortedAccs = sortAccountsByRenewal(groupAccounts);
      const custs: CustomerItemWithRef[] = [];
      for (const acc of sortedAccs) {
        for (const svc of acc.services) {
          for (const c of svc.customers) {
            custs.push({ customer: c, account: acc, service: svc });
          }
        }
      }
      const totalBilling = formatMultiCurrencyTotals(
        sortedAccs.map((a) => ({ price: a.price, currency: a.currency })),
        currencySettings
      );

      return {
        id: `plat_${key}`,
        title: first.platformAccount.trim() || '未填写平台账号',
        subtitle: `供 ${sortedAccs.length} 个AI账号 · 扣费 ${totalBilling}`,
        badgeText: platMeta.shortLabel,
        accentColor: platMeta.tint,
        accentSoft: platMeta.bg,
        accounts: sortedAccs,
        platformInfo: {
          platformType: first.platformType,
          platformAccount: first.platformAccount.trim(),
        },
        customers: sortCustomersByRenewal(custs),
      };
    });
  }, [perspective, accounts, currencySettings]);

  const triggerKey = `${perspective}-${buckets.length}-${urgencyFilter}`;

  if (buckets.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Ionicons name="folder-open-outline" size={32} color={THEME.textMuted} />
        <Text style={styles.emptyText}>当前分类下暂无匹配记录</Text>
      </View>
    );
  }

  return (
    <View style={styles.stack}>
      {buckets.map((bucket, index) => {
        const expanded = Boolean(expandedIds[bucket.id]);
        const isFocused = focusedGroup?.id === bucket.id;

        const urgentAccountCount = bucket.accounts.filter(
          (a) => getRenewalStatus(a.renewalDate).isUrgent
        ).length;
        const urgentCustomerCount = bucket.customers.filter(
          (x) => getRenewalStatus(x.customer.renewalDate).isUrgent
        ).length;

        const visibleAccounts =
          urgencyFilter === 'urgent_account'
            ? bucket.accounts.filter(
                (a) => getRenewalStatus(a.renewalDate).isUrgent
              )
            : bucket.accounts;

        const visibleCustomers =
          urgencyFilter === 'urgent_customer'
            ? bucket.customers.filter(
                (x) => getRenewalStatus(x.customer.renewalDate).isUrgent
              )
            : bucket.customers;

        const revenueSum = formatMultiCurrencyTotals(
          bucket.customers.map((x) => ({
            price: x.customer.price,
            currency: x.customer.currency,
          })),
          currencySettings
        );

        const focusPayload: FocusedContextInfo = {
          id: bucket.id,
          title: bucket.title,
          subtitle: bucket.subtitle,
          accentColor: bucket.accentColor,
          accountCount: bucket.accounts.length,
          customerCount: bucket.customers.length,
          urgentAccountCount,
          urgentCustomerCount,
        };

        return (
          <CascadeCardEntrance
            key={bucket.id}
            index={index}
            triggerKey={triggerKey}
          >
            <View
              style={[
                styles.groupCard,
                isFocused && { borderColor: bucket.accentColor },
              ]}
            >
              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  onToggleGroup(bucket.id, focusPayload);
                }}
                style={styles.groupHeader}
              >
                <View style={styles.groupHeaderTop}>
                  <View style={styles.titleRow}>
                    <View
                      style={[
                        styles.groupBadge,
                        { backgroundColor: bucket.accentSoft },
                      ]}
                    >
                      <Text
                        style={[
                          styles.groupBadgeText,
                          { color: bucket.accentColor },
                        ]}
                      >
                        {bucket.badgeText}
                      </Text>
                    </View>
                    <Text numberOfLines={1} style={styles.groupTitle}>
                      {bucket.title}
                    </Text>
                  </View>

                  <View style={styles.headerRight}>
                    {(urgentAccountCount > 0 || urgentCustomerCount > 0) && (
                      <View style={styles.urgentSummaryChip}>
                        <Text style={styles.urgentSummaryText}>
                          {urgentAccountCount > 0
                            ? `${urgentAccountCount}号`
                            : ''}
                          {urgentAccountCount > 0 && urgentCustomerCount > 0
                            ? '·'
                            : ''}
                          {urgentCustomerCount > 0
                            ? `${urgentCustomerCount}客临期`
                            : '临期'}
                        </Text>
                      </View>
                    )}
                    <RotatingChevron expanded={expanded} />
                  </View>
                </View>

                <View style={styles.groupSubRow}>
                  <Pressable
                    hitSlop={4}
                    onPress={(e) => {
                      e.stopPropagation();
                      toggleDisplayCurrency();
                    }}
                    style={{ flex: 1 }}
                  >
                    <Text numberOfLines={1} style={styles.groupSubtitle}>
                      {bucket.subtitle}
                    </Text>
                  </Pressable>
                  <Pressable
                    hitSlop={6}
                    onPress={(e) => {
                      e.stopPropagation();
                      toggleDisplayCurrency();
                    }}
                  >
                    <Text style={styles.groupRevenueText}>
                      收款 {revenueSum}
                    </Text>
                  </Pressable>
                </View>
              </Pressable>

              <AnimatedCollapsible expanded={expanded}>
                <View style={styles.groupBody}>
                  {/* 按平台账号视角专属：该平台账号下 5 大订阅途径（ChatGPT + Gemini 4途径）占用矩阵与一键加号 */}
                  {bucket.platformInfo && (
                    <View style={styles.channelMatrixBox}>
                      <View style={styles.matrixHeaderRow}>
                        <Text style={styles.matrixTitle}>
                          此平台账号已开途径 / 空闲可开途径（点空闲直接新增）
                        </Text>
                      </View>
                      <View style={styles.matrixChipsWrap}>
                        {ALL_PLATFORM_CHANNELS.map((slot) => {
                          const count = bucket.accounts.filter(
                            (a) =>
                              a.product === slot.product &&
                              a.subscriptionChannel === slot.channel
                          ).length;
                          const prodMeta = PRODUCT_CATALOG[slot.product];
                          const occupied = count > 0;

                          return (
                            <Pressable
                              key={`${slot.product}_${slot.channel}`}
                              onPress={() => {
                                triggerSelectionHaptic();
                                onCreateAccountWithPreset({
                                  product: slot.product,
                                  platformType:
                                    bucket.platformInfo!.platformType,
                                  platformAccount:
                                    bucket.platformInfo!.platformAccount,
                                  subscriptionChannel: slot.channel,
                                });
                              }}
                              style={[
                                styles.matrixChip,
                                occupied
                                  ? {
                                      backgroundColor: prodMeta.accentSoft,
                                      borderColor: prodMeta.accentBorder,
                                    }
                                  : styles.matrixChipIdle,
                              ]}
                            >
                              <Ionicons
                                name={
                                  occupied ? 'checkmark-circle' : 'add-circle-outline'
                                }
                                size={12.5}
                                color={occupied ? prodMeta.accent : '#64748B'}
                              />
                              <Text
                                style={[
                                  styles.matrixChipText,
                                  occupied
                                    ? { color: prodMeta.accent }
                                    : { color: '#64748B' },
                                ]}
                              >
                                {slot.shortLabel}
                                {count > 1
                                  ? ` (${count}号)`
                                  : occupied
                                  ? ' (已开)'
                                  : ' 空闲'}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  )}

                  {/* 轨道一：AI产品账号续费时间 */}
                  <View style={styles.sectionBox}>
                    <View style={styles.sectionTitleRow}>
                      <Ionicons
                        name="key-outline"
                        size={13.5}
                        color={THEME.textSecondary}
                      />
                      <Text style={styles.sectionTitle}>
                        AI账号续费时间 ({visibleAccounts.length})
                      </Text>
                    </View>

                    {visibleAccounts.length === 0 ? (
                      <Text style={styles.emptyHint}>无临期续费账号</Text>
                    ) : (
                      <View style={styles.rowsGap}>
                        {visibleAccounts.map((acc) => {
                          const st = getRenewalStatus(acc.renewalDate);
                          const pMeta = PRODUCT_CATALOG[acc.product];
                          const matchedSvc = bucket.serviceRefs?.find(
                            (r) => r.account.id === acc.id
                          )?.service;

                          return (
                            <Pressable
                              key={acc.id}
                              onPress={() => {
                                triggerSelectionHaptic();
                                onEditAccount(acc);
                              }}
                              style={styles.timelineRow}
                            >
                              <View style={styles.rowLeft}>
                                <View style={styles.rowTitleLine}>
                                  <View
                                    style={[
                                      styles.miniProdDot,
                                      { backgroundColor: pMeta.accent },
                                    ]}
                                  />
                                  <Text
                                    numberOfLines={1}
                                    style={styles.rowMainText}
                                  >
                                    {acc.alias || acc.accountEmail}
                                  </Text>
                                  <Text style={styles.rowTierPill}>
                                    {acc.tier}
                                  </Text>
                                </View>
                                <Text
                                  numberOfLines={1}
                                  style={styles.rowSubText}
                                >
                                  续费 {acc.renewalDate} · 途径:{' '}
                                  {acc.subscriptionChannel} (
                                  {PLATFORM_CATALOG[acc.platformType].shortLabel})
                                  {matchedSvc?.type === 'antigravity_family'
                                    ? ` · ${matchedSvc.customers.length}/${matchedSvc.carSize ?? 5}人车`
                                    : matchedSvc?.type === 'flow'
                                    ? ` · ${matchedSvc.flowMode === 'login' ? '登号' : '拉家庭组'}`
                                    : ''}
                                </Text>
                              </View>

                              <View style={styles.rowRight}>
                                <Pressable
                                  hitSlop={6}
                                  onPress={(e) => {
                                    e.stopPropagation();
                                    toggleDisplayCurrency();
                                  }}
                                >
                                  <Text style={styles.rowPriceText}>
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
                                {matchedSvc && (
                                  <Pressable
                                    hitSlop={6}
                                    onPress={(e) => {
                                      e.stopPropagation();
                                      triggerSelectionHaptic();
                                      onAddCustomer(acc, matchedSvc);
                                    }}
                                    style={styles.miniAddBtn}
                                  >
                                    <Ionicons
                                      name="person-add-outline"
                                      size={12}
                                      color={bucket.accentColor}
                                    />
                                  </Pressable>
                                )}
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                  </View>

                  {/* 轨道二：客户/客户群续费时间 */}
                  <View style={styles.sectionBox}>
                    <View style={styles.sectionTitleRow}>
                      <Ionicons
                        name="people-outline"
                        size={14}
                        color={THEME.textSecondary}
                      />
                      <Text style={styles.sectionTitle}>
                        客户续费时间 ({visibleCustomers.length})
                      </Text>
                    </View>

                    {visibleCustomers.length === 0 ? (
                      <Text style={styles.emptyHint}>暂无匹配的客户续费记录</Text>
                    ) : (
                      <View style={styles.rowsGap}>
                        {visibleCustomers.map(({ customer, account, service }) => {
                          const cSt = getRenewalStatus(customer.renewalDate);
                          const svcMeta = SERVICE_CATALOG[service.type];
                          return (
                            <Pressable
                              key={customer.id}
                              onPress={() => {
                                triggerSelectionHaptic();
                                onEditCustomer(account, service, customer);
                              }}
                              style={styles.timelineRow}
                            >
                              <View style={styles.rowLeft}>
                                <View style={styles.rowTitleLine}>
                                  <Text
                                    numberOfLines={1}
                                    style={styles.rowMainText}
                                  >
                                    {customer.name}
                                  </Text>
                                  {perspective !== 'by_service' && (
                                    <View
                                      style={[
                                        styles.miniSvcTag,
                                        { backgroundColor: svcMeta.badgeBg },
                                      ]}
                                    >
                                      <Text
                                        style={[
                                          styles.miniSvcTagText,
                                          { color: svcMeta.badgeColor },
                                        ]}
                                      >
                                        {svcMeta.shortName}
                                      </Text>
                                    </View>
                                  )}
                                </View>
                                <Text
                                  numberOfLines={1}
                                  style={styles.rowSubText}
                                >
                                  到期 {customer.renewalDate} · 归属{' '}
                                  {account.alias ||
                                    account.accountEmail.split('@')[0]}
                                </Text>
                              </View>

                              <View style={styles.rowRight}>
                                <Pressable
                                  hitSlop={6}
                                  onPress={(e) => {
                                    e.stopPropagation();
                                    toggleDisplayCurrency();
                                  }}
                                >
                                  <Text style={styles.rowPriceText}>
                                    {formatMoney(
                                      customer.price,
                                      customer.currency,
                                      currencySettings
                                    )}
                                  </Text>
                                </Pressable>
                                <View
                                  style={[
                                    styles.statusChip,
                                    { backgroundColor: cSt.bgColor },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.statusChipText,
                                      { color: cSt.textColor },
                                    ]}
                                  >
                                    {cSt.shortLabel}
                                  </Text>
                                </View>
                                <Pressable
                                  hitSlop={6}
                                  onPress={(e) => {
                                    e.stopPropagation();
                                    triggerImpactHaptic();
                                    quickRenewCustomer(
                                      account.id,
                                      service.id,
                                      customer.id,
                                      1
                                    );
                                  }}
                                  style={styles.plusOneBtn}
                                >
                                  <Text style={styles.plusOneText}>+1月</Text>
                                </Pressable>
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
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
  emptyText: {
    fontSize: 13.5,
    color: THEME.textMuted,
    fontWeight: '600',
  },
  groupCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: THEME.border,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  groupHeader: {
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 6,
  },
  groupHeaderTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  groupBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 7,
  },
  groupBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  groupTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: THEME.textPrimary,
    flex: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  urgentSummaryChip: {
    backgroundColor: '#FFF1F2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#FECDD3',
  },
  urgentSummaryText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.danger,
  },
  groupSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  groupSubtitle: {
    fontSize: 12,
    color: THEME.textSecondary,
  },
  groupRevenueText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.success,
  },
  groupBody: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingHorizontal: 13,
    paddingVertical: 12,
    gap: 12,
    backgroundColor: '#FAFBFD',
  },
  channelMatrixBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 7,
  },
  matrixHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  matrixTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  matrixChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  matrixChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8.5,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  matrixChipIdle: {
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
    borderStyle: 'dashed',
  },
  matrixChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  sectionBox: {
    gap: 7,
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
  emptyHint: {
    fontSize: 12,
    color: THEME.textMuted,
    paddingVertical: 4,
  },
  rowsGap: {
    gap: 6,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    paddingHorizontal: 10.5,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  rowLeft: {
    flex: 1,
    gap: 2.5,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniProdDot: {
    width: 6.5,
    height: 6.5,
    borderRadius: 3.5,
  },
  rowMainText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  rowTierPill: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#334155',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  miniSvcTag: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  miniSvcTagText: {
    fontSize: 10,
    fontWeight: '700',
  },
  rowSubText: {
    fontSize: 11,
    color: THEME.textMuted,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowPriceText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  statusChip: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  statusChipText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  miniAddBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  plusOneBtn: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6.5,
    paddingVertical: 3.5,
    borderRadius: 6,
  },
  plusOneText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#334155',
  },
});
