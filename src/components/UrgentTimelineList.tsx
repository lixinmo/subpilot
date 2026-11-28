import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  getChannelMeta,
  getTierIconName,
  PLATFORM_CATALOG,
  PRODUCT_CATALOG,
  SERVICE_CATALOG,
  THEME,
} from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountServiceSlot,
  AIAccount,
  CustomerSubscription,
} from '../types/models';
import {
  getCustomerDisplayName,
  getCustomerIdentitySummary,
} from '../utils/customerIdentity';
import {
  countAccountCustomers,
  formatMoney,
  getCustomerUsedTimeInfo,
  getEffectiveCustomerRenewalDate,
  getRenewalStatus,
  isAccountBoundService,
  parseDateString,
} from '../utils/formatters';
import {
  CascadeCardEntrance,
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from './AnimatedPrimitives';

interface UrgentTimelineListProps {
  mode: 'urgent_account' | 'urgent_customer';
  accounts: AIAccount[];
  onEditAccount: (account: AIAccount) => void;
  onEditCustomer: (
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
  mode,
  accounts,
  onEditAccount,
  onEditCustomer,
  onOffboardCustomer,
}) => {
  const {
    productFilter,
    currencySettings,
    toggleDisplayCurrency,
    quickRenewAccount,
    quickRenewCustomer,
  } = useWorkbench();

  const scopedAccounts = useMemo(
    () =>
      productFilter === 'all'
        ? accounts
        : accounts.filter((a) => a.product === productFilter),
    [accounts, productFilter]
  );

  // 按到期日期严格升序（逾期最久 -> 今日到期 -> 剩1天 -> ... -> 剩7天）
  const sortedUrgentAccounts = useMemo(() => {
    return scopedAccounts
      .map((acc) => ({
        account: acc,
        status: getRenewalStatus(acc.renewalDate),
        ts: parseDateString(acc.renewalDate).getTime(),
      }))
      .filter((x) => x.status.isUrgent)
      .sort((a, b) => {
        if (a.ts !== b.ts) return a.ts - b.ts;
        return (a.account.alias || a.account.accountEmail).localeCompare(
          b.account.alias || b.account.accountEmail
        );
      });
  }, [scopedAccounts]);

  const sortedUrgentCustomers = useMemo(() => {
    const list: {
      customer: CustomerSubscription;
      service: AccountServiceSlot;
      account: AIAccount;
      effectiveExpiry: string;
      status: ReturnType<typeof getRenewalStatus>;
      ts: number;
    }[] = [];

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
      return getCustomerDisplayName(a.customer).localeCompare(
        getCustomerDisplayName(b.customer)
      );
    });
  }, [scopedAccounts]);

  if (mode === 'urgent_account') {
    if (sortedUrgentAccounts.length === 0) {
      return (
        <View style={styles.emptyBox}>
          <Ionicons
            name="checkmark-done-circle-outline"
            size={34}
            color={THEME.success}
          />
          <Text style={styles.emptyTitle}>暂无 7 天内待续费账号</Text>
          <Text style={styles.emptyDesc}>
            当前筛选下所有 AI 账号续费时间均大于 7 天
          </Text>
        </View>
      );
    }

    return (
      <View style={styles.stack}>
        {sortedUrgentAccounts.map(({ account, status }, index) => {
          const prodMeta = PRODUCT_CATALOG[account.product];
          const platMeta = PLATFORM_CATALOG[account.platformType];
          const chMeta = getChannelMeta(
            account.subscriptionChannel,
            account.product
          );
          const custCount = countAccountCustomers(account);

          return (
            <CascadeCardEntrance
              key={account.id}
              index={index}
              triggerKey={`urg-acc-${sortedUrgentAccounts.length}`}
            >
              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  onEditAccount(account);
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
                    <Text style={styles.exactDateText}>
                      到期 {account.renewalDate}
                    </Text>
                  </View>

                  <Pressable
                    hitSlop={6}
                    onPress={(e) => {
                      e.stopPropagation();
                      toggleDisplayCurrency();
                    }}
                    style={styles.pricePill}
                  >
                    <Text style={styles.pricePillText}>
                      {formatMoney(
                        account.price,
                        account.currency,
                        currencySettings
                      )}
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.midRow}>
                  <View style={styles.accMainCol}>
                    <View style={styles.titleLine}>
                      <Image
                        source={prodMeta.logo}
                        style={styles.logoSm}
                        resizeMode="contain"
                      />
                      <Text numberOfLines={1} style={styles.mainTitle}>
                        {account.alias
                          ? `${account.alias} · ${account.accountEmail}`
                          : account.accountEmail}
                      </Text>
                      <View style={styles.tierChip}>
                        <Ionicons
                          name={getTierIconName(account.tier)}
                          size={10}
                          color="#FDE047"
                        />
                        <Text style={styles.tierChipText}>{account.tier}</Text>
                      </View>
                    </View>

                    <Text numberOfLines={1} style={styles.subMeta}>
                      {platMeta.shortLabel} → {chMeta.label} (
                      {account.platformAccount || '未绑平台号'}) · 在车{' '}
                      {custCount} 客
                    </Text>
                  </View>

                  <Pressable
                    hitSlop={6}
                    onPress={(e) => {
                      e.stopPropagation();
                      triggerImpactHaptic();
                      quickRenewAccount(account.id, 1);
                    }}
                    style={[
                      styles.renewActionBtn,
                      { backgroundColor: prodMeta.accentSoft },
                    ]}
                  >
                    <Ionicons
                      name="refresh"
                      size={13}
                      color={prodMeta.accent}
                    />
                    <Text
                      style={[
                        styles.renewActionText,
                        { color: prodMeta.accent },
                      ]}
                    >
                      顺延+1月
                    </Text>
                  </Pressable>
                </View>
              </Pressable>
            </CascadeCardEntrance>
          );
        })}
      </View>
    );
  }

  // mode === 'urgent_customer'：跨账号拉平并严格按客户到期先后顺序排列
  if (sortedUrgentCustomers.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Ionicons
          name="checkmark-done-circle-outline"
          size={34}
          color={THEME.success}
        />
        <Text style={styles.emptyTitle}>暂无 7 天内待续费客户</Text>
        <Text style={styles.emptyDesc}>
          当前筛选下所有在车客户剩余时长均大于 7 天
        </Text>
      </View>
    );
  }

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
              triggerKey={`urg-cust-${sortedUrgentCustomers.length}`}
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
                    <Text style={styles.exactDateText}>
                      {bound ? `随号到期 ${effectiveExpiry}` : `到期 ${effectiveExpiry}`}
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

                <View style={styles.midRow}>
                  <View style={styles.accMainCol}>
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
                          {prodMeta.name} · {svcMeta.shortName}
                        </Text>
                      </View>
                    </View>

                    <Text numberOfLines={1} style={styles.subMeta}>
                      归属：{account.alias || account.accountEmail}
                      {idSummary ? ` · ${idSummary}` : ''}
                    </Text>
                  </View>

                  <View style={styles.custBtns}>
                    <Pressable
                      hitSlop={5}
                      onPress={(e) => {
                        e.stopPropagation();
                        triggerImpactHaptic();
                        quickRenewCustomer(account.id, service.id, customer.id, 1);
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
};

const styles = StyleSheet.create({
  stack: {
    gap: 10,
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
  pricePill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  pricePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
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
    width: 14,
    height: 14,
    borderRadius: 3.5,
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
    gap: 3,
    backgroundColor: '#0F172A',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  tierChipText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  svcPill: {
    paddingHorizontal: 6.5,
    paddingVertical: 2,
    borderRadius: 5,
  },
  svcPillText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  subMeta: {
    fontSize: 11.5,
    color: THEME.textMuted,
  },
  renewActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    flexShrink: 0,
  },
  renewActionText: {
    fontSize: 11.5,
    fontWeight: '800',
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
});
