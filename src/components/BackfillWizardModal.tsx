import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  getChannelMeta,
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
  buildBillingPeriodsFromFirstStart,
  countAccountCustomers,
  formatMoney,
  getEffectiveCustomerRenewalDate,
  getRenewalStatus,
  inferInitialCycleStartDate,
  isAccountBoundService,
  shiftMonthsFromDateString,
} from '../utils/formatters';
import {
  SlidingSegmentedBar,
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from './AnimatedPrimitives';
import { DatePickerField } from './DatePickerField';
import { SwipeableBottomSheet } from './SwipeableBottomSheet';

export interface UnbilledCustomerItem {
  key: string;
  account: AIAccount;
  service: AccountServiceSlot;
  customer: CustomerSubscription;
  effectiveExpiry: string;
  defaultFirstStart: string;
}

export interface UnbilledAccountItem {
  account: AIAccount;
  defaultFirstStart: string;
}

interface BackfillWizardModalProps {
  visible: boolean;
  unbilledCustomers: UnbilledCustomerItem[];
  unbilledAccounts: UnbilledAccountItem[];
  onClose: () => void;
}

export const BackfillWizardModal: React.FC<BackfillWizardModalProps> = ({
  visible,
  unbilledCustomers,
  unbilledAccounts,
  onClose,
}) => {
  const { commitInteractiveBackfill, currencySettings } = useWorkbench();

  const [tab, setTab] = useState<'customers' | 'accounts'>('customers');
  const [selectedCustKeys, setSelectedCustKeys] = useState<
    Record<string, boolean>
  >({});
  const [custStartDates, setCustStartDates] = useState<Record<string, string>>(
    {}
  );

  const [selectedAccIds, setSelectedAccIds] = useState<Record<string, boolean>>(
    {}
  );
  const [accStartDates, setAccStartDates] = useState<Record<string, string>>(
    {}
  );

  useEffect(() => {
    if (!visible) return;
    setTab(unbilledCustomers.length > 0 ? 'customers' : 'accounts');

    const cSel: Record<string, boolean> = {};
    const cDates: Record<string, string> = {};
    for (const item of unbilledCustomers) {
      cSel[item.key] = true;
      cDates[item.key] = item.defaultFirstStart;
    }
    setSelectedCustKeys(cSel);
    setCustStartDates(cDates);

    const aSel: Record<string, boolean> = {};
    const aDates: Record<string, string> = {};
    for (const item of unbilledAccounts) {
      aSel[item.account.id] = true;
      aDates[item.account.id] = item.defaultFirstStart;
    }
    setSelectedAccIds(aSel);
    setAccStartDates(aDates);
  }, [visible, unbilledCustomers, unbilledAccounts]);

  const previewSummary = useMemo(() => {
    let checkedCustCount = 0;
    let checkedAccCount = 0;
    let totalGeneratedBills = 0;

    for (const item of unbilledCustomers) {
      if (!selectedCustKeys[item.key]) continue;
      checkedCustCount += 1;
      const start = custStartDates[item.key] || item.defaultFirstStart;
      const periods = buildBillingPeriodsFromFirstStart(
        start,
        item.effectiveExpiry
      );
      totalGeneratedBills += periods.length;
    }

    for (const item of unbilledAccounts) {
      if (!selectedAccIds[item.account.id]) continue;
      checkedAccCount += 1;
      const start = accStartDates[item.account.id] || item.defaultFirstStart;
      const periods = buildBillingPeriodsFromFirstStart(
        start,
        item.account.renewalDate
      );
      totalGeneratedBills += periods.length;
    }

    return {
      checkedCustCount,
      checkedAccCount,
      totalGeneratedBills,
    };
  }, [
    unbilledCustomers,
    unbilledAccounts,
    selectedCustKeys,
    custStartDates,
    selectedAccIds,
    accStartDates,
  ]);

  const handleConfirmSubmit = async () => {
    triggerImpactHaptic();
    const accountsToBackfill = unbilledAccounts
      .filter((x) => selectedAccIds[x.account.id])
      .map((x) => ({
        accountId: x.account.id,
        firstStartDate: accStartDates[x.account.id] || x.defaultFirstStart,
      }));

    const customersToBackfill = unbilledCustomers
      .filter((x) => selectedCustKeys[x.key])
      .map((x) => {
        const chosen = custStartDates[x.key] || x.defaultFirstStart;
        const modified = chosen !== x.defaultFirstStart;
        return {
          accountId: x.account.id,
          serviceId: x.service.id,
          customerId: x.customer.id,
          firstStartDate: chosen,
          syncStartDateToCustomer: modified || Boolean(x.customer.startDate),
        };
      });

    await commitInteractiveBackfill({
      accountsToBackfill,
      customersToBackfill,
    });
    onClose();
  };

  return (
    <SwipeableBottomSheet
      visible={visible}
      onClose={onClose}
      maxHeightPct="92%"
      header={
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>核对首次订阅日并一键补账</Text>
            <Text style={styles.subtitle}>
              不修改默认以当前期为第 1 期；若更早上车/开号，改首次订阅日会自动连补历史期
            </Text>
          </View>
          <Pressable onPress={onClose} hitSlop={8}>
            <Ionicons name="close-circle" size={24} color={THEME.textMuted} />
          </Pressable>
        </View>
      }
    >
      <View style={styles.topTabsWrap}>
        <SlidingSegmentedBar<'customers' | 'accounts'>
          compact
          value={tab}
          onChange={setTab}
          options={[
            {
              value: 'customers',
              label: '在车客户补账',
              badge: unbilledCustomers.length,
              iconName: 'people-outline',
            },
            {
              value: 'accounts',
              label: '在用AI账号补账',
              badge: unbilledAccounts.length,
              iconName: 'id-card-outline',
            },
          ]}
        />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollBody}
        keyboardShouldPersistTaps="handled"
      >
        {tab === 'customers' ? (
          unbilledCustomers.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons
                name="checkmark-circle-outline"
                size={28}
                color={THEME.success}
              />
              <Text style={styles.emptyText}>所有在车客户均已补入账本</Text>
            </View>
          ) : (
            unbilledCustomers.map((item) => {
              const checked = Boolean(selectedCustKeys[item.key]);
              const chosenDate =
                custStartDates[item.key] || item.defaultFirstStart;
              const isDefaultDate = chosenDate === item.defaultFirstStart;
              const periods = buildBillingPeriodsFromFirstStart(
                chosenDate,
                item.effectiveExpiry
              );
              const prodMeta = PRODUCT_CATALOG[item.account.product];
              const svcMeta = SERVICE_CATALOG[item.service.type];
              const st = getRenewalStatus(item.effectiveExpiry);
              const idSummary = getCustomerIdentitySummary(item.customer);
              const bound = isAccountBoundService(item.service.type);

              return (
                <View
                  key={item.key}
                  style={[styles.itemCard, !checked && styles.itemCardDimmed]}
                >
                  {/* 客户详情参照区 */}
                  <Pressable
                    onPress={() => {
                      triggerSelectionHaptic();
                      setSelectedCustKeys((prev) => ({
                        ...prev,
                        [item.key]: !checked,
                      }));
                    }}
                    style={styles.refHeader}
                  >
                    <Ionicons
                      name={checked ? 'checkbox' : 'square-outline'}
                      size={20}
                      color={checked ? '#4F46E5' : '#94A3B8'}
                    />
                    <View style={{ flex: 1, gap: 3 }}>
                      <View style={styles.refTitleLine}>
                        <Text numberOfLines={1} style={styles.refMainTitle}>
                          {getCustomerDisplayName(item.customer)}
                        </Text>
                        <View
                          style={[
                            styles.svcBadge,
                            { backgroundColor: svcMeta.badgeBg },
                          ]}
                        >
                          <Text
                            style={[
                              styles.svcBadgeText,
                              { color: svcMeta.badgeColor },
                            ]}
                          >
                            {prodMeta.name} · {svcMeta.name}
                            {item.service.type === 'flow'
                              ? `(${(item.customer.flowMode ?? item.service.flowMode) === 'login' ? '登号' : '家庭组'})`
                              : ''}
                          </Text>
                        </View>
                      </View>

                      <Text numberOfLines={2} style={styles.refMetaText}>
                        归属账号：
                        {item.account.alias || item.account.accountEmail}
                        {idSummary ? ` · ${idSummary}` : ''}
                      </Text>

                      <View style={styles.refStatusRow}>
                        <Text style={styles.refHighlightText}>
                          {bound ? '随号到期' : '当前到期'}：{item.effectiveExpiry}{' '}
                          ({st.label})
                        </Text>
                        <Text style={styles.refPriceText}>
                          单期收款：
                          {formatMoney(
                            item.customer.price,
                            item.customer.currency,
                            currencySettings
                          )}
                        </Text>
                      </View>
                    </View>
                  </Pressable>

                  {/* 首次订阅日期核对与快捷推算 */}
                  {checked && (
                    <View style={styles.dateEditSection}>
                      <View style={styles.dateLabelRow}>
                        <Text style={styles.dateFieldLabel}>
                          首次订阅日{' '}
                          {isDefaultDate ? '(默认当期为第1期)' : '(已手动调整)'}
                        </Text>
                        <View style={styles.quickShiftBtns}>
                          <Pressable
                            hitSlop={4}
                            onPress={() => {
                              triggerSelectionHaptic();
                              setCustStartDates((prev) => ({
                                ...prev,
                                [item.key]: shiftMonthsFromDateString(
                                  chosenDate,
                                  -1
                                ),
                              }));
                            }}
                            style={styles.shiftPill}
                          >
                            <Text style={styles.shiftPillText}>往前推1期</Text>
                          </Pressable>
                          {!isDefaultDate && (
                            <Pressable
                              hitSlop={4}
                              onPress={() => {
                                triggerSelectionHaptic();
                                setCustStartDates((prev) => ({
                                  ...prev,
                                  [item.key]: item.defaultFirstStart,
                                }));
                              }}
                              style={styles.resetPill}
                            >
                              <Text style={styles.resetPillText}>恢复默认</Text>
                            </Pressable>
                          )}
                        </View>
                      </View>

                      <DatePickerField
                        value={chosenDate}
                        onChange={(nextD) =>
                          setCustStartDates((prev) => ({
                            ...prev,
                            [item.key]: nextD,
                          }))
                        }
                        accentColor={prodMeta.accent}
                        mode="event"
                      />

                      <View style={styles.previewBannerGreen}>
                        <Ionicons
                          name="receipt-outline"
                          size={13}
                          color="#059669"
                        />
                        <Text style={styles.previewBannerTextGreen}>
                          将生成 {periods.length} 期收入（合计 +
                          {formatMoney(
                            item.customer.price * periods.length,
                            item.customer.currency,
                            currencySettings
                          )}
                          ）：
                          {periods
                            .map(
                              (p) =>
                                `${p.billDate.slice(5)}(${p.isCurrentPeriod ? '服务中' : '已完结'})`
                            )
                            .join(' → ')}
                        </Text>
                      </View>
                    </View>
                  )}
                </View>
              );
            })
          )
        ) : unbilledAccounts.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons
              name="checkmark-circle-outline"
              size={28}
              color={THEME.success}
            />
            <Text style={styles.emptyText}>所有在用 AI 账号均已补入账本</Text>
          </View>
        ) : (
          unbilledAccounts.map((item) => {
            const { account } = item;
            const checked = Boolean(selectedAccIds[account.id]);
            const chosenDate =
              accStartDates[account.id] || item.defaultFirstStart;
            const isDefaultDate = chosenDate === item.defaultFirstStart;
            const periods = buildBillingPeriodsFromFirstStart(
              chosenDate,
              account.renewalDate
            );
            const prodMeta = PRODUCT_CATALOG[account.product];
            const platMeta = PLATFORM_CATALOG[account.platformType];
            const chMeta = getChannelMeta(
              account.subscriptionChannel,
              account.product
            );
            const st = getRenewalStatus(account.renewalDate);
            const custCount = countAccountCustomers(account);

            return (
              <View
                key={account.id}
                style={[styles.itemCard, !checked && styles.itemCardDimmed]}
              >
                {/* AI 账号详情参照区 */}
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    setSelectedAccIds((prev) => ({
                      ...prev,
                      [account.id]: !checked,
                    }));
                  }}
                  style={styles.refHeader}
                >
                  <Ionicons
                    name={checked ? 'checkbox' : 'square-outline'}
                    size={20}
                    color={checked ? '#4F46E5' : '#94A3B8'}
                  />
                  <View style={{ flex: 1, gap: 3 }}>
                    <View style={styles.refTitleLine}>
                      <Image
                        source={prodMeta.logo}
                        style={styles.miniLogo}
                        resizeMode="contain"
                      />
                      <Text numberOfLines={1} style={styles.refMainTitle}>
                        {account.alias || account.accountEmail}
                      </Text>
                      <View style={styles.tierBadge}>
                        <Text style={styles.tierBadgeText}>{account.tier}</Text>
                      </View>
                    </View>

                    {account.alias ? (
                      <Text numberOfLines={1} style={styles.refMetaText}>
                        {account.accountEmail}
                      </Text>
                    ) : null}

                    <View style={styles.refRouteLine}>
                      <Image
                        source={platMeta.logo}
                        style={styles.miniLogo}
                        resizeMode="contain"
                      />
                      <Text numberOfLines={1} style={styles.refRouteAccountText}>
                        {account.platformAccount || '未绑平台号'}
                      </Text>
                      <Ionicons
                        name="arrow-forward"
                        size={10.5}
                        color={THEME.textMuted}
                      />
                      <Image
                        source={chMeta.logo}
                        style={styles.miniLogo}
                        resizeMode="contain"
                      />
                      <Text style={styles.refMetaText}>· 在车 {custCount} 客</Text>
                    </View>

                    <View style={styles.refStatusRow}>
                      <Text style={styles.refHighlightText}>
                        账号到期：{account.renewalDate} ({st.label})
                      </Text>
                      <Text style={styles.refExpenseText}>
                        单期成本：
                        {formatMoney(account.price, account.currency)}{' '}
                        {account.currency !== 'CNY'
                          ? `(${formatMoney(account.price, account.currency, {
                              ...currencySettings,
                              displayInCNY: true,
                            })})`
                          : ''}
                      </Text>
                    </View>
                  </View>
                </Pressable>

                {/* 账号首次订阅日核对与快捷推算 */}
                {checked && (
                  <View style={styles.dateEditSection}>
                    <View style={styles.dateLabelRow}>
                      <Text style={styles.dateFieldLabel}>
                        首次开号/订阅日{' '}
                        {isDefaultDate ? '(默认当期为第1期)' : '(已手动调整)'}
                      </Text>
                      <View style={styles.quickShiftBtns}>
                        <Pressable
                          hitSlop={4}
                          onPress={() => {
                            triggerSelectionHaptic();
                            setAccStartDates((prev) => ({
                              ...prev,
                              [account.id]: shiftMonthsFromDateString(
                                chosenDate,
                                -1
                              ),
                            }));
                          }}
                          style={styles.shiftPill}
                        >
                          <Text style={styles.shiftPillText}>往前推1期</Text>
                        </Pressable>
                        {!isDefaultDate && (
                          <Pressable
                            hitSlop={4}
                            onPress={() => {
                              triggerSelectionHaptic();
                              setAccStartDates((prev) => ({
                                ...prev,
                                [account.id]: item.defaultFirstStart,
                              }));
                            }}
                            style={styles.resetPill}
                          >
                            <Text style={styles.resetPillText}>恢复默认</Text>
                          </Pressable>
                        )}
                      </View>
                    </View>

                    <DatePickerField
                      value={chosenDate}
                      onChange={(nextD) =>
                        setAccStartDates((prev) => ({
                          ...prev,
                          [account.id]: nextD,
                        }))
                      }
                      accentColor={prodMeta.accent}
                      mode="event"
                    />

                    <View style={styles.previewBannerRose}>
                      <Ionicons
                        name="card-outline"
                        size={13}
                        color="#BE123C"
                      />
                      <Text style={styles.previewBannerTextRose}>
                        将生成 {periods.length} 期成本（合计 -
                        {formatMoney(
                          Number((account.price * periods.length).toFixed(2)),
                          account.currency,
                          currencySettings
                        )}
                        ）：
                        {periods
                          .map(
                            (p) =>
                              `${p.billDate.slice(5)}(${p.isCurrentPeriod ? '使用中' : '已完结'})`
                          )
                          .join(' → ')}
                      </Text>
                    </View>
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>

      <View style={styles.footerBar}>
        <Pressable
          disabled={previewSummary.totalGeneratedBills === 0}
          onPress={handleConfirmSubmit}
          style={[
            styles.submitBtn,
            previewSummary.totalGeneratedBills === 0 && { opacity: 0.45 },
          ]}
        >
          <Ionicons name="checkmark-done-circle" size={18} color="#FFFFFF" />
          <Text style={styles.submitBtnText}>
            确认补录已选（{previewSummary.checkedCustCount}客 +{' '}
            {previewSummary.checkedAccCount}号，共{' '}
            {previewSummary.totalGeneratedBills} 笔账单）
          </Text>
        </Pressable>
      </View>
    </SwipeableBottomSheet>
  );
};

export function collectUnbilledItems(
  accounts: AIAccount[],
  existingLedgerIds: Set<string>,
  loggedAccountIds: Set<string>,
  loggedCustomerIds: Set<string>
): {
  unbilledCustomers: UnbilledCustomerItem[];
  unbilledAccounts: UnbilledAccountItem[];
} {
  const unbilledAccounts: UnbilledAccountItem[] = [];
  const unbilledCustomers: UnbilledCustomerItem[] = [];

  for (const acc of accounts) {
    const hasAccBill =
      (acc.activeLedgerEntryId &&
        existingLedgerIds.has(acc.activeLedgerEntryId)) ||
      loggedAccountIds.has(acc.id);
    if (acc.price > 0 && !hasAccBill) {
      unbilledAccounts.push({
        account: acc,
        defaultFirstStart: inferInitialCycleStartDate({
          expiryDate: acc.renewalDate,
        }),
      });
    }

    for (const svc of acc.services) {
      const bound = isAccountBoundService(svc.type);
      for (const cust of svc.customers) {
        const hasCustBill =
          (cust.activeLedgerEntryId &&
            existingLedgerIds.has(cust.activeLedgerEntryId)) ||
          loggedCustomerIds.has(cust.id);
        if (cust.price > 0 && !hasCustBill) {
          const effExpiry = getEffectiveCustomerRenewalDate(
            cust,
            svc.type,
            acc.renewalDate
          );
          unbilledCustomers.push({
            key: `${acc.id}::${svc.id}::${cust.id}`,
            account: acc,
            service: svc,
            customer: cust,
            effectiveExpiry: effExpiry,
            defaultFirstStart: inferInitialCycleStartDate({
              startDate: cust.startDate,
              expiryDate: effExpiry,
              isAccountBound: bound,
            }),
          });
        }
      }
    }
  }

  return { unbilledCustomers, unbilledAccounts };
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  title: {
    fontSize: 16.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  subtitle: {
    fontSize: 11,
    color: THEME.textSecondary,
    marginTop: 2,
    lineHeight: 15.5,
  },
  topTabsWrap: {
    paddingTop: 10,
    paddingBottom: 6,
  },
  scrollBody: {
    paddingVertical: 8,
    gap: 10,
  },
  emptyBox: {
    padding: 28,
    alignItems: 'center',
    gap: 6,
  },
  emptyText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  itemCard: {
    backgroundColor: '#FAFBFD',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 11,
    gap: 10,
  },
  itemCardDimmed: {
    opacity: 0.55,
  },
  refHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  refTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  miniLogo: {
    width: 14,
    height: 14,
    borderRadius: 3.5,
  },
  refMainTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  svcBadge: {
    paddingHorizontal: 6.5,
    paddingVertical: 2,
    borderRadius: 5,
  },
  svcBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  tierBadge: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  tierBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  refMetaText: {
    fontSize: 11.5,
    color: THEME.textSecondary,
    lineHeight: 16,
  },
  refRouteLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  refRouteAccountText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  refStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 1,
  },
  refHighlightText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#334155',
  },
  refPriceText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#059669',
  },
  refExpenseText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#BE123C',
  },
  dateEditSection: {
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    padding: 9.5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 7,
  },
  dateLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    flexWrap: 'wrap',
  },
  dateFieldLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  quickShiftBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  shiftPill: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 6,
  },
  shiftPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4F46E5',
  },
  resetPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 7.5,
    paddingVertical: 3.5,
    borderRadius: 6,
  },
  resetPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  previewBannerGreen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
  },
  previewBannerTextGreen: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: '#065F46',
    lineHeight: 15.5,
  },
  previewBannerRose: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFF1F2',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
  },
  previewBannerTextRose: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: '#9F1239',
    lineHeight: 15.5,
  },
  footerBar: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#4F46E5',
    borderRadius: 13,
    paddingVertical: 13,
    paddingHorizontal: 12,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
});
