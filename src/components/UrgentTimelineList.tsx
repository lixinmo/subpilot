import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  getTierIconName,
  PRODUCT_CATALOG,
  SERVICE_CATALOG,
  THEME,
} from '../constants/catalog';
import { FocusedContextInfo, useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountServiceSlot,
  AIAccount,
  CustomerSubscription,
  ProductFilter,
  ServiceType,
} from '../types/models';
import {
  countMergedCustomersForStats,
  getCustomerDisplayName,
  getCustomerIdentitySummary,
} from '../utils/customerIdentity';
import {
  formatMoney,
  formatMultiCurrencyTotals,
  getCustomerUsedTimeInfo,
  getEffectiveCustomerRenewalDate,
  getRenewalStatus,
  isAccountBoundService,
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

const SERVICE_ORDER: ServiceType[] = [
  'antigravity_family',
  'flow',
  'colab',
  'gemini_app',
  'gpt_rental',
];

export interface UrgentCustomerItem {
  customer: CustomerSubscription;
  service: AccountServiceSlot;
  account: AIAccount;
  effectiveExpiry: string;
  status: RenewalStatus;
  ts: number;
}

export interface UrgentCustomerAccountCluster {
  id: string;
  account: AIAccount;
  items: UrgentCustomerItem[];
  nearestStatus: RenewalStatus;
  nearestTs: number;
}

export interface UrgentCustomerServiceCluster {
  id: string;
  serviceType: ServiceType;
  items: UrgentCustomerItem[];
  distinctAccountCount: number;
  nearestStatus: RenewalStatus;
  nearestTs: number;
}

/**
 * 严格筛选出 7 天内待续费（含今日到期与已逾期）的顾客服务记录，其余一律不显示；
 * 默认按到期日期严格升序排列。
 */
export function collectUrgentCustomerItems(
  accounts: AIAccount[],
  productFilter: ProductFilter
): UrgentCustomerItem[] {
  const scopedAccounts =
    productFilter === 'all'
      ? accounts
      : accounts.filter((a) => a.product === productFilter);

  const list: UrgentCustomerItem[] = [];

  for (const acc of scopedAccounts) {
    for (const svc of acc.services) {
      for (const cust of svc.customers) {
        const effDate = getEffectiveCustomerRenewalDate(
          cust,
          svc.type,
          acc.renewalDate
        );
        const st = getRenewalStatus(effDate);
        if (st.isUrgent) {
          list.push({
            customer: cust,
            service: svc,
            account: acc,
            effectiveExpiry: effDate,
            status: st,
            ts: parseDateString(effDate).getTime(),
          });
        }
      }
    }
  }

  return list.sort((a, b) => {
    if (a.ts !== b.ts) return a.ts - b.ts;
    const svcDiff =
      SERVICE_ORDER.indexOf(a.service.type) -
      SERVICE_ORDER.indexOf(b.service.type);
    if (svcDiff !== 0) return svcDiff;
    const accDiff = (a.account.alias || a.account.accountEmail).localeCompare(
      b.account.alias || b.account.accountEmail
    );
    if (accDiff !== 0) return accDiff;
    return getCustomerDisplayName(a.customer).localeCompare(
      getCustomerDisplayName(b.customer)
    );
  });
}

/**
 * 按 AI 账号聚类 7 天内待续费顾客服务：
 * - 组内按到期时间升序；同时间的，优先聚集并前置相同服务的记录
 * - 组间按各 AI 账号下最早待续费客户时间升序
 */
export function buildUrgentCustomerAccountClusters(
  items: UrgentCustomerItem[]
): UrgentCustomerAccountCluster[] {
  const map = new Map<string, { account: AIAccount; items: UrgentCustomerItem[] }>();

  for (const item of items) {
    const existing = map.get(item.account.id);
    if (existing) {
      existing.items.push(item);
    } else {
      map.set(item.account.id, {
        account: item.account,
        items: [item],
      });
    }
  }

  const clusters: UrgentCustomerAccountCluster[] = [];

  for (const entry of map.values()) {
    const sameDateServiceFreq = new Map<string, number>();
    for (const item of entry.items) {
      const k = `${item.effectiveExpiry}::${item.service.type}`;
      sameDateServiceFreq.set(k, (sameDateServiceFreq.get(k) ?? 0) + 1);
    }

    const sortedItems = [...entry.items].sort((a, b) => {
      if (a.ts !== b.ts) return a.ts - b.ts;
      const freqA =
        sameDateServiceFreq.get(`${a.effectiveExpiry}::${a.service.type}`) ?? 1;
      const freqB =
        sameDateServiceFreq.get(`${b.effectiveExpiry}::${b.service.type}`) ?? 1;
      if (freqB !== freqA) return freqB - freqA;

      const svcOrderDiff =
        SERVICE_ORDER.indexOf(a.service.type) -
        SERVICE_ORDER.indexOf(b.service.type);
      if (svcOrderDiff !== 0) return svcOrderDiff;

      const svcIdDiff = a.service.id.localeCompare(b.service.id);
      if (svcIdDiff !== 0) return svcIdDiff;

      return getCustomerDisplayName(a.customer).localeCompare(
        getCustomerDisplayName(b.customer)
      );
    });

    clusters.push({
      id: `urg_cust_acc_${entry.account.id}`,
      account: entry.account,
      items: sortedItems,
      nearestStatus: sortedItems[0].status,
      nearestTs: sortedItems[0].ts,
    });
  }

  return clusters.sort((a, b) => {
    if (a.nearestTs !== b.nearestTs) return a.nearestTs - b.nearestTs;
    if (b.items.length !== a.items.length) return b.items.length - a.items.length;
    return (a.account.alias || a.account.accountEmail).localeCompare(
      b.account.alias || b.account.accountEmail
    );
  });
}

/**
 * 按服务聚类 7 天内待续费顾客服务：
 * - 组内按到期时间升序；同时间的，优先聚集并前置相同 AI 账号的记录
 * - 组间按该服务下最早待续费客户时间升序
 */
export function buildUrgentCustomerServiceClusters(
  items: UrgentCustomerItem[]
): UrgentCustomerServiceCluster[] {
  const map = new Map<ServiceType, UrgentCustomerItem[]>();

  for (const item of items) {
    const existing = map.get(item.service.type);
    if (existing) {
      existing.push(item);
    } else {
      map.set(item.service.type, [item]);
    }
  }

  const clusters: UrgentCustomerServiceCluster[] = [];

  for (const [serviceType, rawItems] of map.entries()) {
    const sameDateAccountFreq = new Map<string, number>();
    const accountIdSet = new Set<string>();

    for (const item of rawItems) {
      accountIdSet.add(item.account.id);
      const k = `${item.effectiveExpiry}::${item.account.id}`;
      sameDateAccountFreq.set(k, (sameDateAccountFreq.get(k) ?? 0) + 1);
    }

    const sortedItems = [...rawItems].sort((a, b) => {
      if (a.ts !== b.ts) return a.ts - b.ts;
      const freqA =
        sameDateAccountFreq.get(`${a.effectiveExpiry}::${a.account.id}`) ?? 1;
      const freqB =
        sameDateAccountFreq.get(`${b.effectiveExpiry}::${b.account.id}`) ?? 1;
      if (freqB !== freqA) return freqB - freqA;

      const accNameDiff = (
        a.account.alias || a.account.accountEmail
      ).localeCompare(b.account.alias || b.account.accountEmail);
      if (accNameDiff !== 0) return accNameDiff;

      const accIdDiff = a.account.id.localeCompare(b.account.id);
      if (accIdDiff !== 0) return accIdDiff;

      return getCustomerDisplayName(a.customer).localeCompare(
        getCustomerDisplayName(b.customer)
      );
    });

    clusters.push({
      id: `urg_cust_svc_${serviceType}`,
      serviceType,
      items: sortedItems,
      distinctAccountCount: accountIdSet.size,
      nearestStatus: sortedItems[0].status,
      nearestTs: sortedItems[0].ts,
    });
  }

  return clusters.sort((a, b) => {
    if (a.nearestTs !== b.nearestTs) return a.nearestTs - b.nearestTs;
    if (b.items.length !== a.items.length) return b.items.length - a.items.length;
    return (
      SERVICE_ORDER.indexOf(a.serviceType) -
      SERVICE_ORDER.indexOf(b.serviceType)
    );
  });
}

interface UrgentTimelineListProps {
  accounts: AIAccount[];
  expandedIds: Record<string, boolean>;
  onToggleGroup: (id: string, focusInfo: FocusedContextInfo) => void;
  onEditAccount: (account: AIAccount) => void;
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

export const UrgentTimelineList: React.FC<UrgentTimelineListProps> = ({
  accounts,
  expandedIds,
  onToggleGroup,
  onEditAccount,
  onEditCustomer,
  onTransferCustomer,
  onOffboardCustomer,
}) => {
  const {
    productFilter,
    urgentCustomerView,
    focusedGroup,
    currencySettings,
    toggleDisplayCurrency,
    quickRenewCustomer,
  } = useWorkbench();

  const sortedUrgentCustomers = useMemo(
    () => collectUrgentCustomerItems(accounts, productFilter),
    [accounts, productFilter]
  );

  const accountClusters = useMemo(
    () => buildUrgentCustomerAccountClusters(sortedUrgentCustomers),
    [sortedUrgentCustomers]
  );

  const serviceClusters = useMemo(
    () => buildUrgentCustomerServiceClusters(sortedUrgentCustomers),
    [sortedUrgentCustomers]
  );

  if (sortedUrgentCustomers.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Ionicons
          name="checkmark-done-circle-outline"
          size={34}
          color={THEME.success}
        />
        <Text style={styles.emptyTitle}>暂无 7 天内待续费客户服务</Text>
        <Text style={styles.emptyDesc}>
          当前产品筛选下所有在车客户服务剩余时长均大于 7 天
        </Text>
      </View>
    );
  }

  // 1. 按到期时间：每项服务独立，按续费时间升序
  if (urgentCustomerView === 'by_expiry') {
    return (
      <View style={styles.stack}>
        {sortedUrgentCustomers.map(
          ({ customer, service, account, effectiveExpiry, status }, index) => {
            const prodMeta = PRODUCT_CATALOG[account.product];
            const svcMeta = SERVICE_CATALOG[service.type];
            const bound = isAccountBoundService(service.type);
            const usedInfo = bound
              ? getCustomerUsedTimeInfo(customer.startDate)
              : null;
            const idSummary = getCustomerIdentitySummary(customer);

            return (
              <CascadeCardEntrance
                key={customer.id}
                index={index}
                triggerKey={`urg-cust-exp-${productFilter}-${sortedUrgentCustomers.length}`}
              >
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    onEditCustomer(account, service, customer);
                  }}
                  style={styles.card}
                >
                  <View
                    style={[
                      styles.leftAccent,
                      { backgroundColor: status.textColor },
                    ]}
                  />

                  <View style={styles.topRow}>
                    <View style={styles.orderAndDateRow}>
                      <View
                        style={[
                          styles.urgencyBadge,
                          {
                            backgroundColor: status.bgColor,
                            borderColor: status.borderColor,
                          },
                        ]}
                      >
                        <Ionicons
                          name={
                            status.urgency === 'overdue'
                              ? 'alert-circle'
                              : 'time-outline'
                          }
                          size={12}
                          color={status.textColor}
                        />
                        <Text
                          style={[
                            styles.urgencyBadgeText,
                            { color: status.textColor },
                          ]}
                        >
                          {status.label}
                        </Text>
                      </View>
                      <Text numberOfLines={1} style={styles.exactDateText}>
                        {bound
                          ? `随号到期 ${effectiveExpiry}`
                          : `到期 ${effectiveExpiry}`}
                        {usedInfo ? ` · ${usedInfo.label}` : ''}
                      </Text>
                    </View>

                    <Pressable
                      hitSlop={6}
                      onPress={(e) => {
                        e.stopPropagation();
                        toggleDisplayCurrency();
                      }}
                    >
                      <Text style={styles.custPriceText}>
                        {formatMoney(
                          customer.price,
                          customer.currency,
                          currencySettings
                        )}
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.titleLine}>
                    <Ionicons
                      name="person-circle-outline"
                      size={15.5}
                      color={svcMeta.badgeColor}
                    />
                    <Text numberOfLines={1} style={styles.mainTitle}>
                      {getCustomerDisplayName(customer)}
                    </Text>
                    <View
                      style={[
                        styles.svcPillWithLogo,
                        { backgroundColor: svcMeta.badgeBg },
                      ]}
                    >
                      <Image
                        source={prodMeta.logo}
                        style={styles.svcMiniLogo}
                        resizeMode="contain"
                      />
                      <Text
                        style={[
                          styles.svcPillText,
                          { color: svcMeta.badgeColor },
                        ]}
                      >
                        {svcMeta.shortName}
                        {service.type === 'flow' && customer.flowMode
                          ? `·${
                              customer.flowMode === 'login' ? '登号' : '家庭组'
                            }`
                          : ''}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.innerBottomLine}>
                    <Text numberOfLines={1} style={styles.innerRowSub}>
                      归属：{account.alias || account.accountEmail}
                      {idSummary ? ` · ${idSummary}` : ''}
                    </Text>

                    <View style={styles.custBtns}>
                      <Pressable
                        hitSlop={5}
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
                        style={styles.plusBtn}
                      >
                        <Text style={styles.plusBtnText}>+1月</Text>
                      </Pressable>
                      <Pressable
                        hitSlop={5}
                        onPress={(e) => {
                          e.stopPropagation();
                          triggerSelectionHaptic();
                          onTransferCustomer(account, service, customer);
                        }}
                        style={styles.miniTransferBtn}
                      >
                        <Text style={styles.miniTransferBtnText}>平移</Text>
                      </Pressable>
                      <Pressable
                        hitSlop={5}
                        onPress={(e) => {
                          e.stopPropagation();
                          triggerSelectionHaptic();
                          onOffboardCustomer(account, service, customer);
                        }}
                        style={styles.offboardBtn}
                      >
                        <Text style={styles.offboardBtnText}>下车</Text>
                      </Pressable>
                    </View>
                  </View>
                </Pressable>
              </CascadeCardEntrance>
            );
          }
        )}
      </View>
    );
  }

  // 2. 按 AI 账号聚类：内部按时间排序，同时间优先聚集相同服务
  if (urgentCustomerView === 'by_account') {
    return (
      <View style={styles.clusterStack}>
        {accountClusters.map((cluster, index) => {
          const { account, items, nearestStatus } = cluster;
          const prodMeta = PRODUCT_CATALOG[account.product];
          const accRenewal = getRenewalStatus(account.renewalDate);
          const expanded = Boolean(expandedIds[cluster.id]);
          const isFocused = focusedGroup?.id === cluster.id;

          const mergedStats = countMergedCustomersForStats(items);
          const urgentRevText = formatMultiCurrencyTotals(
            items.map((x) => ({
              price: x.customer.price,
              currency: x.customer.currency,
            })),
            currencySettings
          );

          const focusPayload: FocusedContextInfo = {
            id: cluster.id,
            title: account.alias || account.accountEmail,
            subtitle: `${items.length}项待续客户 · 最近 ${nearestStatus.shortLabel}`,
            accentColor: nearestStatus.textColor,
            accountCount: 1,
            customerCount: mergedStats.uniqueCustomerCount,
            urgentAccountCount: accRenewal.isUrgent ? 1 : 0,
            urgentCustomerCount: mergedStats.uniqueUrgentCustomerCount,
          };

          return (
            <CascadeCardEntrance
              key={cluster.id}
              index={index}
              triggerKey={`urg-cust-acc-${productFilter}-${accountClusters.length}`}
            >
              <View
                style={[
                  styles.clusterCard,
                  isFocused && {
                    borderColor: nearestStatus.textColor,
                    shadowOpacity: 0.1,
                  },
                ]}
              >
                <View
                  style={[
                    styles.leftAccent,
                    { backgroundColor: nearestStatus.textColor },
                    isFocused && { width: 5 },
                  ]}
                />

                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    onToggleGroup(cluster.id, focusPayload);
                  }}
                  style={styles.clusterHeader}
                >
                  <View style={styles.clusterHeaderTop}>
                    <View style={styles.clusterTitleRow}>
                      <View
                        style={[
                          styles.prodLogoBadge,
                          { backgroundColor: prodMeta.accentSoft },
                        ]}
                      >
                        <Image
                          source={prodMeta.logo}
                          style={styles.logoSm}
                          resizeMode="contain"
                        />
                      </View>

                      <Text numberOfLines={1} style={styles.clusterTitle}>
                        {account.alias || account.accountEmail}
                      </Text>

                      <View style={styles.tierChip}>
                        <Ionicons
                          name={getTierIconName(account.tier)}
                          size={9.5}
                          color="#FDE047"
                        />
                        <Text style={styles.tierChipText}>{account.tier}</Text>
                      </View>
                    </View>

                    <View style={styles.clusterHeaderRight}>
                      <Pressable
                        hitSlop={6}
                        onPress={(e) => {
                          e.stopPropagation();
                          triggerSelectionHaptic();
                          onEditAccount(account);
                        }}
                        style={styles.accInspectBtn}
                      >
                        <Ionicons
                          name="options-outline"
                          size={13}
                          color={THEME.textSecondary}
                        />
                      </Pressable>

                      <View
                        style={[
                          styles.urgencyBadge,
                          {
                            backgroundColor: nearestStatus.bgColor,
                            borderColor: nearestStatus.borderColor,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.urgencyBadgeText,
                            { color: nearestStatus.textColor },
                          ]}
                        >
                          {items.length}项 · {nearestStatus.shortLabel}
                        </Text>
                      </View>

                      <RotatingChevron expanded={expanded} />
                    </View>
                  </View>

                  <View style={styles.clusterSubRow}>
                    <Text numberOfLines={1} style={styles.clusterSubText}>
                      {account.alias ? `${account.accountEmail} · ` : ''}账号续费{' '}
                      {account.renewalDate} ({accRenewal.shortLabel})
                    </Text>

                    <Pressable
                      hitSlop={6}
                      onPress={(e) => {
                        e.stopPropagation();
                        toggleDisplayCurrency();
                      }}
                    >
                      <Text style={styles.clusterRevenueText}>
                        待续 {urgentRevText}
                      </Text>
                    </Pressable>
                  </View>
                </Pressable>

                <AnimatedCollapsible expanded={expanded}>
                  <View style={styles.clusterBody}>
                    {items.map(
                      ({ customer, service, effectiveExpiry, status }) => {
                        const svcMeta = SERVICE_CATALOG[service.type];
                        const bound = isAccountBoundService(service.type);
                        const usedInfo = bound
                          ? getCustomerUsedTimeInfo(customer.startDate)
                          : null;
                        const idSummary = getCustomerIdentitySummary(customer);

                        return (
                          <Pressable
                            key={customer.id}
                            onPress={() => {
                              triggerSelectionHaptic();
                              onEditCustomer(account, service, customer);
                            }}
                            style={styles.innerRow}
                          >
                            <View style={styles.innerTopLine}>
                              <View style={styles.innerTitleLeft}>
                                <View
                                  style={[
                                    styles.svcPill,
                                    { backgroundColor: svcMeta.badgeBg },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.svcPillText,
                                      { color: svcMeta.badgeColor },
                                    ]}
                                  >
                                    {svcMeta.shortName}
                                    {service.type === 'flow' &&
                                    customer.flowMode
                                      ? `·${
                                          customer.flowMode === 'login'
                                            ? '登号'
                                            : '家庭组'
                                        }`
                                      : ''}
                                  </Text>
                                </View>

                                <Text
                                  numberOfLines={1}
                                  style={styles.innerRowName}
                                >
                                  {getCustomerDisplayName(customer)}
                                </Text>
                              </View>

                              <View style={styles.innerTopRight}>
                                <Pressable
                                  hitSlop={6}
                                  onPress={(e) => {
                                    e.stopPropagation();
                                    toggleDisplayCurrency();
                                  }}
                                >
                                  <Text style={styles.innerPriceText}>
                                    {formatMoney(
                                      customer.price,
                                      customer.currency,
                                      currencySettings
                                    )}
                                  </Text>
                                </Pressable>

                                <View
                                  style={[
                                    styles.miniStatusChip,
                                    { backgroundColor: status.bgColor },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.miniStatusText,
                                      { color: status.textColor },
                                    ]}
                                  >
                                    {status.shortLabel}
                                  </Text>
                                </View>
                              </View>
                            </View>

                            <View style={styles.innerBottomLine}>
                              <Text
                                numberOfLines={1}
                                style={styles.innerRowSub}
                              >
                                <Text
                                  style={[
                                    styles.innerDateEmph,
                                    { color: status.textColor },
                                  ]}
                                >
                                  {bound
                                    ? `随号 ${effectiveExpiry}`
                                    : `到期 ${effectiveExpiry}`}
                                </Text>
                                {usedInfo ? ` · ${usedInfo.label}` : ''}
                                {idSummary ? ` · ${idSummary}` : ''}
                              </Text>

                              <View style={styles.innerActionBtns}>
                                <Pressable
                                  hitSlop={5}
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
                                  style={styles.miniPlusBtn}
                                >
                                  <Text style={styles.miniPlusBtnText}>
                                    +1月
                                  </Text>
                                </Pressable>

                                <Pressable
                                  hitSlop={5}
                                  onPress={(e) => {
                                    e.stopPropagation();
                                    triggerSelectionHaptic();
                                    onTransferCustomer(
                                      account,
                                      service,
                                      customer
                                    );
                                  }}
                                  style={styles.miniTransferBtn}
                                >
                                  <Text style={styles.miniTransferBtnText}>
                                    平移
                                  </Text>
                                </Pressable>

                                <Pressable
                                  hitSlop={5}
                                  onPress={(e) => {
                                    e.stopPropagation();
                                    triggerSelectionHaptic();
                                    onOffboardCustomer(
                                      account,
                                      service,
                                      customer
                                    );
                                  }}
                                  style={styles.miniOffboardBtn}
                                >
                                  <Text style={styles.miniOffboardBtnText}>
                                    下车
                                  </Text>
                                </Pressable>
                              </View>
                            </View>
                          </Pressable>
                        );
                      }
                    )}
                  </View>
                </AnimatedCollapsible>
              </View>
            </CascadeCardEntrance>
          );
        })}
      </View>
    );
  }

  // 3. 按服务聚类：内部按时间排序，同时间优先聚集相同 AI 账号
  return (
    <View style={styles.clusterStack}>
      {serviceClusters.map((cluster, index) => {
        const { serviceType, items, distinctAccountCount, nearestStatus } =
          cluster;
        const svcMeta = SERVICE_CATALOG[serviceType];
        const prodMeta = PRODUCT_CATALOG[svcMeta.product];
        const expanded = Boolean(expandedIds[cluster.id]);
        const isFocused = focusedGroup?.id === cluster.id;

        const mergedStats = countMergedCustomersForStats(items);
        const urgentRevText = formatMultiCurrencyTotals(
          items.map((x) => ({
            price: x.customer.price,
            currency: x.customer.currency,
          })),
          currencySettings
        );

        const focusPayload: FocusedContextInfo = {
          id: cluster.id,
          title: `${prodMeta.name} · ${svcMeta.name}`,
          subtitle: `${items.length}项待续客户 · 涉及${distinctAccountCount}个AI账号`,
          accentColor: svcMeta.badgeColor,
          accountCount: distinctAccountCount,
          customerCount: mergedStats.uniqueCustomerCount,
          urgentAccountCount: items.filter(
            (x) => getRenewalStatus(x.account.renewalDate).isUrgent
          ).length,
          urgentCustomerCount: mergedStats.uniqueUrgentCustomerCount,
        };

        return (
          <CascadeCardEntrance
            key={cluster.id}
            index={index}
            triggerKey={`urg-cust-svc-${productFilter}-${serviceClusters.length}`}
          >
            <View
              style={[
                styles.clusterCard,
                isFocused && {
                  borderColor: svcMeta.badgeColor,
                  shadowOpacity: 0.1,
                },
              ]}
            >
              <View
                style={[
                  styles.leftAccent,
                  { backgroundColor: svcMeta.badgeColor },
                  isFocused && { width: 5 },
                ]}
              />

              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  onToggleGroup(cluster.id, focusPayload);
                }}
                style={styles.clusterHeader}
              >
                <View style={styles.clusterHeaderTop}>
                  <View style={styles.clusterTitleRow}>
                    <View
                      style={[
                        styles.prodLogoBadge,
                        { backgroundColor: svcMeta.badgeBg },
                      ]}
                    >
                      {svcMeta.logo ? (
                        <Image
                          source={svcMeta.logo}
                          style={styles.logoSm}
                          resizeMode="contain"
                        />
                      ) : (
                        <Ionicons
                          name={svcMeta.iconName}
                          size={14}
                          color={svcMeta.badgeColor}
                        />
                      )}
                    </View>

                    <Text numberOfLines={1} style={styles.clusterTitle}>
                      {svcMeta.name}
                    </Text>
                  </View>

                  <View style={styles.clusterHeaderRight}>
                    <View
                      style={[
                        styles.urgencyBadge,
                        {
                          backgroundColor: nearestStatus.bgColor,
                          borderColor: nearestStatus.borderColor,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.urgencyBadgeText,
                          { color: nearestStatus.textColor },
                        ]}
                      >
                        {items.length}项 · {nearestStatus.shortLabel}
                      </Text>
                    </View>

                    <RotatingChevron expanded={expanded} />
                  </View>
                </View>

                <View style={styles.clusterSubRow}>
                  <Text numberOfLines={1} style={styles.clusterSubText}>
                    涉及 {distinctAccountCount} 个AI号 · 共{' '}
                    {mergedStats.uniqueCustomerCount} 位临期客户
                  </Text>

                  <Pressable
                    hitSlop={6}
                    onPress={(e) => {
                      e.stopPropagation();
                      toggleDisplayCurrency();
                    }}
                  >
                    <Text style={styles.clusterRevenueText}>
                      待续 {urgentRevText}
                    </Text>
                  </Pressable>
                </View>
              </Pressable>

              <AnimatedCollapsible expanded={expanded}>
                <View style={styles.clusterBody}>
                  {items.map(
                    ({
                      customer,
                      service,
                      account,
                      effectiveExpiry,
                      status,
                    }) => {
                      const bound = isAccountBoundService(service.type);
                      const usedInfo = bound
                        ? getCustomerUsedTimeInfo(customer.startDate)
                        : null;
                      const idSummary = getCustomerIdentitySummary(customer);
                      const accProdMeta = PRODUCT_CATALOG[account.product];
                      const accLabel =
                        account.alias || account.accountEmail.split('@')[0];

                      return (
                        <Pressable
                          key={customer.id}
                          onPress={() => {
                            triggerSelectionHaptic();
                            onEditCustomer(account, service, customer);
                          }}
                          style={styles.innerRow}
                        >
                          <View style={styles.innerTopLine}>
                            <View style={styles.innerTitleLeft}>
                              <View
                                style={[
                                  styles.accBelongPill,
                                  { backgroundColor: accProdMeta.accentSoft },
                                ]}
                              >
                                <Ionicons
                                  name="key-outline"
                                  size={10.5}
                                  color={accProdMeta.accent}
                                />
                                <Text
                                  numberOfLines={1}
                                  style={[
                                    styles.accBelongText,
                                    { color: accProdMeta.accent },
                                  ]}
                                >
                                  {accLabel}
                                </Text>
                              </View>

                              <Text
                                numberOfLines={1}
                                style={styles.innerRowName}
                              >
                                {getCustomerDisplayName(customer)}
                              </Text>

                              {service.type === 'flow' && customer.flowMode && (
                                <View style={styles.flowModeMiniTag}>
                                  <Text style={styles.flowModeMiniText}>
                                    {customer.flowMode === 'login'
                                      ? '登号'
                                      : '家庭组'}
                                  </Text>
                                </View>
                              )}
                            </View>

                            <View style={styles.innerTopRight}>
                              <Pressable
                                hitSlop={6}
                                onPress={(e) => {
                                  e.stopPropagation();
                                  toggleDisplayCurrency();
                                }}
                              >
                                <Text style={styles.innerPriceText}>
                                  {formatMoney(
                                    customer.price,
                                    customer.currency,
                                    currencySettings
                                  )}
                                </Text>
                              </Pressable>

                              <View
                                style={[
                                  styles.miniStatusChip,
                                  { backgroundColor: status.bgColor },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.miniStatusText,
                                    { color: status.textColor },
                                  ]}
                                >
                                  {status.shortLabel}
                                </Text>
                              </View>
                            </View>
                          </View>

                          <View style={styles.innerBottomLine}>
                            <Text numberOfLines={1} style={styles.innerRowSub}>
                              <Text
                                style={[
                                  styles.innerDateEmph,
                                  { color: status.textColor },
                                ]}
                              >
                                {bound
                                  ? `随号 ${effectiveExpiry}`
                                  : `到期 ${effectiveExpiry}`}
                              </Text>
                              {usedInfo ? ` · ${usedInfo.label}` : ''}
                              {idSummary ? ` · ${idSummary}` : ''}
                            </Text>

                            <View style={styles.innerActionBtns}>
                              <Pressable
                                hitSlop={5}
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
                                style={styles.miniPlusBtn}
                              >
                                <Text style={styles.miniPlusBtnText}>+1月</Text>
                              </Pressable>

                              <Pressable
                                hitSlop={5}
                                onPress={(e) => {
                                  e.stopPropagation();
                                  triggerSelectionHaptic();
                                  onTransferCustomer(
                                    account,
                                    service,
                                    customer
                                  );
                                }}
                                style={styles.miniTransferBtn}
                              >
                                <Text style={styles.miniTransferBtnText}>
                                  平移
                                </Text>
                              </Pressable>

                              <Pressable
                                hitSlop={5}
                                onPress={(e) => {
                                  e.stopPropagation();
                                  triggerSelectionHaptic();
                                  onOffboardCustomer(
                                    account,
                                    service,
                                    customer
                                  );
                                }}
                                style={styles.miniOffboardBtn}
                              >
                                <Text style={styles.miniOffboardBtnText}>
                                  下车
                                </Text>
                              </Pressable>
                            </View>
                          </View>
                        </Pressable>
                      );
                    }
                  )}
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
    gap: 10,
  },
  clusterStack: {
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
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingLeft: 14,
    paddingRight: 12,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: THEME.border,
    position: 'relative',
    overflow: 'hidden',
    gap: 8,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  leftAccent: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  orderAndDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  urgencyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  urgencyBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  exactDateText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: THEME.textSecondary,
    flexShrink: 1,
  },
  custPriceText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  midRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  accMainCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  logoSm: {
    width: 13.5,
    height: 13.5,
    borderRadius: 3,
  },
  mainTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  tierChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    backgroundColor: '#0F172A',
    paddingHorizontal: 5.5,
    paddingVertical: 2,
    borderRadius: 5,
    flexShrink: 0,
  },
  tierChipText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '700',
  },
  svcPillWithLogo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    flexShrink: 0,
  },
  svcMiniLogo: {
    width: 11.5,
    height: 11.5,
    borderRadius: 2.5,
  },
  svcPill: {
    paddingHorizontal: 6.5,
    paddingVertical: 2,
    borderRadius: 5,
    flexShrink: 0,
  },
  svcPillText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  subMeta: {
    fontSize: 11.5,
    color: THEME.textMuted,
  },
  custBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5.5,
    flexShrink: 0,
  },
  plusBtn: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 7,
  },
  plusBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#4F46E5',
  },
  offboardBtn: {
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    paddingHorizontal: 8,
    paddingVertical: 4.5,
    borderRadius: 7,
  },
  offboardBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#0F766E',
  },
  clusterCard: {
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
  clusterHeader: {
    paddingLeft: 14,
    paddingRight: 13,
    paddingVertical: 12,
    gap: 6,
  },
  clusterHeaderTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  clusterTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6.5,
    flex: 1,
    minWidth: 0,
  },
  prodLogoBadge: {
    width: 23,
    height: 23,
    borderRadius: 6.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  clusterTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  clusterHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  accInspectBtn: {
    width: 24,
    height: 24,
    borderRadius: 6.5,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clusterSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  clusterSubText: {
    fontSize: 11.5,
    color: THEME.textSecondary,
    flex: 1,
  },
  clusterRevenueText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.success,
  },
  clusterBody: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6.5,
    backgroundColor: '#FAFBFD',
  },
  innerRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 5,
  },
  innerTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  innerTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  innerTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  innerBottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  innerActionBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  innerRowName: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  innerRowSub: {
    fontSize: 11,
    color: THEME.textMuted,
    flex: 1,
  },
  innerDateEmph: {
    fontWeight: '700',
  },
  accBelongPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    maxWidth: 132,
    flexShrink: 0,
  },
  accBelongText: {
    fontSize: 10.5,
    fontWeight: '800',
    flexShrink: 1,
  },
  flowModeMiniTag: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 4.5,
    flexShrink: 0,
  },
  flowModeMiniText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#2563EB',
  },
  innerPriceText: {
    fontSize: 12,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  miniStatusChip: {
    paddingHorizontal: 5.5,
    paddingVertical: 2,
    borderRadius: 5.5,
  },
  miniStatusText: {
    fontSize: 10,
    fontWeight: '800',
  },
  miniPlusBtn: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 6,
    paddingVertical: 3.5,
    borderRadius: 6,
  },
  miniPlusBtnText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#4F46E5',
  },
  miniTransferBtn: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  miniTransferBtnText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#334155',
  },
  miniOffboardBtn: {
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  miniOffboardBtnText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#0F766E',
  },
});
