import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CAR_SIZE_OPTIONS,
  FLOW_MODE_OPTIONS,
  PLATFORM_CATALOG,
  PRODUCT_CATALOG,
  SERVICE_CATALOG,
  THEME,
} from '../constants/catalog';
import { FocusedContextInfo, useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountServiceSlot,
  AIAccount,
  CarSize,
  CustomerSubscription,
} from '../types/models';
import {
  countAccountCustomers,
  formatMoney,
  getRenewalStatus,
} from '../utils/formatters';
import {
  AnimatedCollapsible,
  CascadeCardEntrance,
  RotatingChevron,
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from './AnimatedPrimitives';

interface AccountPerspectiveListProps {
  accounts: AIAccount[];
  expandedIds: Record<string, boolean>;
  onToggleCard: (id: string, focusInfo: FocusedContextInfo) => void;
  onEditAccount: (account: AIAccount) => void;
  onAddCustomer: (account: AIAccount, service: AccountServiceSlot) => void;
  onEditCustomer: (
    account: AIAccount,
    service: AccountServiceSlot,
    customer: CustomerSubscription
  ) => void;
}

export const AccountPerspectiveList: React.FC<AccountPerspectiveListProps> = ({
  accounts,
  expandedIds,
  onToggleCard,
  onEditAccount,
  onAddCustomer,
  onEditCustomer,
}) => {
  const {
    focusedGroup,
    urgencyFilter,
    platformSummaries,
    currencySettings,
    toggleDisplayCurrency,
    quickRenewAccount,
    quickRenewCustomer,
    updateServiceCarSize,
    updateServiceFlowMode,
  } = useWorkbench();

  const triggerKey = `account-${accounts.length}-${urgencyFilter}`;

  if (accounts.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Ionicons name="layers-outline" size={34} color={THEME.textMuted} />
        <Text style={styles.emptyTitle}>当前筛选下暂无账号</Text>
        <Text style={styles.emptyDesc}>
          可点击右上角「+ 新账号」添加 Gemini 或 ChatGPT 账号，或切换上方筛选条件
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.listGap}>
      {accounts.map((account, index) => {
        const productMeta = PRODUCT_CATALOG[account.product];
        const platformMeta = PLATFORM_CATALOG[account.platformType];
        const renewal = getRenewalStatus(account.renewalDate);
        const expanded = Boolean(expandedIds[account.id]);
        const isFocused = focusedGroup?.id === account.id;

        const sharedPlatSummary = platformSummaries.find(
          (p) =>
            p.platformType === account.platformType &&
            p.platformAccount.toLowerCase() ===
              account.platformAccount.trim().toLowerCase()
        );
        const sharedCount = sharedPlatSummary?.accountCount ?? 1;

        const totalCustomers = countAccountCustomers(account);
        const urgentCustomersCount = account.services.reduce(
          (sum, svc) =>
            sum +
            svc.customers.filter((c) => getRenewalStatus(c.renewalDate).isUrgent)
              .length,
          0
        );

        const focusPayload: FocusedContextInfo = {
          id: account.id,
          title: account.alias || account.accountEmail,
          subtitle: `${productMeta.name} ${account.tier} · ${renewal.shortLabel}`,
          accentColor: productMeta.accent,
          accountCount: 1,
          customerCount: totalCustomers,
          urgentAccountCount: renewal.isUrgent ? 1 : 0,
          urgentCustomerCount: urgentCustomersCount,
        };

        return (
          <CascadeCardEntrance
            key={account.id}
            index={index}
            triggerKey={triggerKey}
          >
            <View
              style={[
                styles.card,
                isFocused && {
                  borderColor: productMeta.accent,
                  shadowOpacity: 0.11,
                },
              ]}
            >
              <View
                style={[
                  styles.leftBar,
                  { backgroundColor: productMeta.accent },
                  isFocused && { width: 5 },
                ]}
              />

              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  onToggleCard(account.id, focusPayload);
                }}
                style={styles.cardHeader}
              >
                <View style={styles.headerTopRow}>
                  <View style={styles.productBadges}>
                    <View
                      style={[
                        styles.productTag,
                        { backgroundColor: productMeta.accentSoft },
                      ]}
                    >
                      <Text
                        style={[
                          styles.productTagText,
                          { color: productMeta.accent },
                        ]}
                      >
                        {productMeta.name}
                      </Text>
                    </View>
                    <View style={styles.tierTag}>
                      <Text style={styles.tierTagText}>{account.tier}</Text>
                    </View>

                    {/* 点击金额直接切换原币 / 人民币(≈¥) */}
                    <Pressable
                      hitSlop={6}
                      onPress={(e) => {
                        e.stopPropagation();
                        toggleDisplayCurrency();
                      }}
                      style={styles.tappablePriceChip}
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

                  <View style={styles.headerRightRow}>
                    <View
                      style={[
                        styles.renewalBadge,
                        {
                          backgroundColor: renewal.bgColor,
                          borderColor: renewal.borderColor,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.renewalBadgeText,
                          { color: renewal.textColor },
                        ]}
                      >
                        {renewal.label}
                      </Text>
                    </View>
                    <RotatingChevron expanded={expanded} />
                  </View>
                </View>

                <View style={styles.identityRow}>
                  <Text numberOfLines={1} style={styles.accountPrimaryTitle}>
                    {account.alias
                      ? `${account.alias} · ${account.accountEmail}`
                      : account.accountEmail}
                  </Text>
                  <Text style={styles.dateExactText}>
                    续费日 {account.renewalDate}
                  </Text>
                </View>

                {/* 充值渠道 + 平台账号条（若一平台绑多号，自动展示共绑数量） */}
                <View style={styles.channelBar}>
                  <View
                    style={[
                      styles.platformChip,
                      { backgroundColor: platformMeta.bg },
                    ]}
                  >
                    <Ionicons
                      name={platformMeta.iconName}
                      size={12}
                      color={platformMeta.tint}
                    />
                    <Text
                      style={[
                        styles.platformChipText,
                        { color: platformMeta.tint },
                      ]}
                    >
                      {platformMeta.shortLabel}
                    </Text>
                  </View>

                  <Ionicons
                    name="arrow-forward"
                    size={11}
                    color={THEME.textMuted}
                  />

                  <View style={styles.routeChip}>
                    <Text style={styles.routeChipText}>
                      途径: {account.subscriptionChannel}
                    </Text>
                  </View>

                  <Text numberOfLines={1} style={styles.platformAccText}>
                    {account.platformAccount}
                    {sharedCount > 1 ? ` (共供${sharedCount}号)` : ''}
                  </Text>
                </View>

                {!expanded && (
                  <View style={styles.collapsedFooter}>
                    <View style={styles.collapsedSvcRow}>
                      {account.services.map((svc) => {
                        const sMeta = SERVICE_CATALOG[svc.type];
                        const label =
                          svc.type === 'antigravity_family'
                            ? `反重力 ${svc.customers.length}/${svc.carSize ?? 5}人车`
                            : svc.type === 'flow'
                            ? `Flow(${svc.flowMode === 'login' ? '登号' : '家庭组'}) ${svc.customers.length}`
                            : `${sMeta.shortName} ${svc.customers.length}`;
                        return (
                          <View key={svc.id} style={styles.miniSummaryChip}>
                            <Text style={styles.miniSummaryText}>{label}</Text>
                          </View>
                        );
                      })}
                    </View>
                    {urgentCustomersCount > 0 && (
                      <Text style={styles.urgentMiniHint}>
                        {urgentCustomersCount}位待续
                      </Text>
                    )}
                  </View>
                )}
              </Pressable>

              <AnimatedCollapsible expanded={expanded}>
                <View style={styles.expandedBody}>
                  <View style={styles.accountActionRow}>
                    <Pressable
                      onPress={() => {
                        triggerSelectionHaptic();
                        onEditAccount(account);
                      }}
                      style={styles.secondaryActionBtn}
                    >
                      <Ionicons
                        name="create-outline"
                        size={14}
                        color={THEME.textPrimary}
                      />
                      <Text style={styles.secondaryActionText}>
                        设置续费/类别/渠道
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        triggerImpactHaptic();
                        quickRenewAccount(account.id, 1);
                      }}
                      style={[
                        styles.quickRenewAccBtn,
                        { backgroundColor: productMeta.accentSoft },
                      ]}
                    >
                      <Ionicons
                        name="refresh-outline"
                        size={13.5}
                        color={productMeta.accent}
                      />
                      <Text
                        style={[
                          styles.quickRenewAccText,
                          { color: productMeta.accent },
                        ]}
                      >
                        账号顺延+1月
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.servicesStack}>
                    {account.services.map((svc) => {
                      const sMeta = SERVICE_CATALOG[svc.type];
                      const visibleCustomers =
                        urgencyFilter === 'urgent_customer'
                          ? svc.customers.filter(
                              (c) => getRenewalStatus(c.renewalDate).isUrgent
                            )
                          : svc.customers;

                      return (
                        <View key={svc.id} style={styles.serviceBlock}>
                          <View style={styles.serviceHeader}>
                            <View style={styles.serviceTitleWrap}>
                              <View
                                style={[
                                  styles.serviceBadge,
                                  { backgroundColor: sMeta.badgeBg },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.serviceBadgeText,
                                    { color: sMeta.badgeColor },
                                  ]}
                                >
                                  {sMeta.name}
                                </Text>
                              </View>

                              {svc.type === 'antigravity_family' && (
                                <View style={styles.seatDotsWrap}>
                                  {Array.from({
                                    length: svc.carSize ?? 5,
                                  }).map((_, idx) => {
                                    const occupied = idx < svc.customers.length;
                                    return (
                                      <View
                                        key={idx}
                                        style={[
                                          styles.seatDot,
                                          occupied
                                            ? {
                                                backgroundColor:
                                                  sMeta.badgeColor,
                                              }
                                            : styles.seatDotEmpty,
                                        ]}
                                      />
                                    );
                                  })}
                                  <Text style={styles.seatRatioText}>
                                    {svc.customers.length}/{svc.carSize ?? 5}席
                                  </Text>
                                </View>
                              )}
                            </View>

                            <Pressable
                              onPress={() => {
                                triggerSelectionHaptic();
                                onAddCustomer(account, svc);
                              }}
                              style={styles.addCustomerBtn}
                            >
                              <Ionicons
                                name="add"
                                size={14}
                                color={productMeta.accent}
                              />
                              <Text
                                style={[
                                  styles.addCustomerText,
                                  { color: productMeta.accent },
                                ]}
                              >
                                加客户
                              </Text>
                            </Pressable>
                          </View>

                          {svc.type === 'antigravity_family' && (
                            <View style={styles.inlineConfigRow}>
                              <Text style={styles.inlineConfigLabel}>
                                车型容量:
                              </Text>
                              <View style={styles.inlinePillsWrap}>
                                {CAR_SIZE_OPTIONS.map((opt) => {
                                  const active =
                                    (svc.carSize ?? 5) === opt.value;
                                  return (
                                    <Pressable
                                      key={opt.value}
                                      onPress={() => {
                                        triggerSelectionHaptic();
                                        updateServiceCarSize(
                                          account.id,
                                          svc.id,
                                          opt.value as CarSize
                                        );
                                      }}
                                      style={[
                                        styles.inlineOptionPill,
                                        active && {
                                          backgroundColor: sMeta.badgeColor,
                                          borderColor: sMeta.badgeColor,
                                        },
                                      ]}
                                    >
                                      <Text
                                        style={[
                                          styles.inlineOptionText,
                                          active &&
                                            styles.inlineOptionTextActive,
                                        ]}
                                      >
                                        {opt.label}
                                      </Text>
                                    </Pressable>
                                  );
                                })}
                              </View>
                            </View>
                          )}

                          {svc.type === 'flow' && (
                            <View style={styles.inlineConfigRow}>
                              <Text style={styles.inlineConfigLabel}>
                                交付方式:
                              </Text>
                              <View style={styles.inlinePillsWrap}>
                                {FLOW_MODE_OPTIONS.map((opt) => {
                                  const active =
                                    (svc.flowMode ?? 'family_invite') ===
                                    opt.value;
                                  return (
                                    <Pressable
                                      key={opt.value}
                                      onPress={() => {
                                        triggerSelectionHaptic();
                                        updateServiceFlowMode(
                                          account.id,
                                          svc.id,
                                          opt.value
                                        );
                                      }}
                                      style={[
                                        styles.inlineOptionPill,
                                        active && {
                                          backgroundColor: sMeta.badgeColor,
                                          borderColor: sMeta.badgeColor,
                                        },
                                      ]}
                                    >
                                      <Text
                                        style={[
                                          styles.inlineOptionText,
                                          active &&
                                            styles.inlineOptionTextActive,
                                        ]}
                                      >
                                        {opt.label}
                                      </Text>
                                    </Pressable>
                                  );
                                })}
                              </View>
                            </View>
                          )}

                          {visibleCustomers.length === 0 ? (
                            <Text style={styles.emptyCustomerHint}>
                              {urgencyFilter === 'urgent_customer'
                                ? '该服务下无 7 天内临期客户'
                                : '暂未挂载客户，点击右上「+ 加客户」录入'}
                            </Text>
                          ) : (
                            <View style={styles.customerList}>
                              {visibleCustomers.map((cust) => {
                                const cStatus = getRenewalStatus(
                                  cust.renewalDate
                                );
                                return (
                                  <Pressable
                                    key={cust.id}
                                    onPress={() => {
                                      triggerSelectionHaptic();
                                      onEditCustomer(account, svc, cust);
                                    }}
                                    style={styles.customerRow}
                                  >
                                    <View style={styles.customerLeft}>
                                      <View style={styles.customerNameLine}>
                                        <Text
                                          numberOfLines={1}
                                          style={styles.customerName}
                                        >
                                          {cust.name}
                                        </Text>
                                        {svc.type === 'flow' &&
                                          cust.flowMode && (
                                            <View style={styles.custSubBadge}>
                                              <Text
                                                style={styles.custSubBadgeText}
                                              >
                                                {cust.flowMode === 'login'
                                                  ? '登号'
                                                  : '拉家庭组'}
                                              </Text>
                                            </View>
                                          )}
                                      </View>
                                      <Text
                                        numberOfLines={1}
                                        style={styles.customerMetaText}
                                      >
                                        到期 {cust.renewalDate}
                                        {cust.note ? ` · ${cust.note}` : ''}
                                      </Text>
                                    </View>

                                    <View style={styles.customerRight}>
                                      <Pressable
                                        hitSlop={6}
                                        onPress={(e) => {
                                          e.stopPropagation();
                                          toggleDisplayCurrency();
                                        }}
                                      >
                                        <Text style={styles.customerPrice}>
                                          {formatMoney(
                                            cust.price,
                                            cust.currency,
                                            currencySettings
                                          )}
                                        </Text>
                                      </Pressable>
                                      <View
                                        style={[
                                          styles.custUrgencyPill,
                                          { backgroundColor: cStatus.bgColor },
                                        ]}
                                      >
                                        <Text
                                          style={[
                                            styles.custUrgencyText,
                                            { color: cStatus.textColor },
                                          ]}
                                        >
                                          {cStatus.shortLabel}
                                        </Text>
                                      </View>
                                      <Pressable
                                        hitSlop={6}
                                        onPress={(e) => {
                                          e.stopPropagation();
                                          triggerImpactHaptic();
                                          quickRenewCustomer(
                                            account.id,
                                            svc.id,
                                            cust.id,
                                            1
                                          );
                                        }}
                                        style={styles.plusMonthChip}
                                      >
                                        <Text style={styles.plusMonthText}>
                                          +1月
                                        </Text>
                                      </Pressable>
                                    </View>
                                  </Pressable>
                                );
                              })}
                            </View>
                          )}
                        </View>
                      );
                    })}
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
  listGap: {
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
    lineHeight: 18,
  },
  card: {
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
  leftBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3.5,
  },
  cardHeader: {
    paddingLeft: 15,
    paddingRight: 13,
    paddingTop: 13,
    paddingBottom: 12,
    gap: 8,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  productBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  productTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  productTagText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  tierTag: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 7.5,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tierTagText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  tappablePriceChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 7.5,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  pricePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  headerRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  renewalBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  renewalBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  accountPrimaryTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: THEME.textPrimary,
    flex: 1,
  },
  dateExactText: {
    fontSize: 11.5,
    color: THEME.textMuted,
    fontWeight: '500',
  },
  channelBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  platformChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6.5,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  platformChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  routeChip: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 6.5,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  routeChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.textPrimary,
  },
  platformAccText: {
    fontSize: 11,
    color: THEME.textSecondary,
    flex: 1,
    textAlign: 'right',
    fontWeight: '600',
  },
  collapsedFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
    gap: 6,
  },
  collapsedSvcRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    flex: 1,
  },
  miniSummaryChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  miniSummaryText: {
    fontSize: 10.5,
    color: '#475569',
    fontWeight: '600',
  },
  urgentMiniHint: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.danger,
  },
  expandedBody: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingHorizontal: 14,
    paddingTop: 11,
    paddingBottom: 14,
    gap: 11,
  },
  accountActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  secondaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 7.5,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  secondaryActionText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textPrimary,
  },
  quickRenewAccBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7.5,
    borderRadius: 10,
  },
  quickRenewAccText: {
    fontSize: 12,
    fontWeight: '700',
  },
  servicesStack: {
    gap: 9,
  },
  serviceBlock: {
    backgroundColor: '#FAFBFD',
    borderRadius: 13,
    padding: 10.5,
    borderWidth: 1,
    borderColor: '#EDF2F7',
    gap: 8,
  },
  serviceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  serviceTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  serviceBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 7,
  },
  serviceBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  seatDotsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
  },
  seatDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  seatDotEmpty: {
    backgroundColor: '#E2E8F0',
  },
  seatRatioText: {
    fontSize: 11,
    color: THEME.textSecondary,
    fontWeight: '600',
    marginLeft: 3,
  },
  addCustomerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  addCustomerText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  inlineConfigRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  inlineConfigLabel: {
    fontSize: 11,
    color: THEME.textMuted,
    fontWeight: '600',
  },
  inlinePillsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    flex: 1,
  },
  inlineOptionPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  inlineOptionText: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  inlineOptionTextActive: {
    color: '#FFFFFF',
  },
  emptyCustomerHint: {
    fontSize: 11.5,
    color: THEME.textMuted,
    paddingVertical: 4,
  },
  customerList: {
    gap: 6,
  },
  customerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 8.5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#EEF2F6',
    gap: 8,
  },
  customerLeft: {
    flex: 1,
    gap: 2,
  },
  customerNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  customerName: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  custSubBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  custSubBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#2563EB',
  },
  customerMetaText: {
    fontSize: 11,
    color: THEME.textMuted,
  },
  customerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  customerPrice: {
    fontSize: 12.5,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  custUrgencyPill: {
    paddingHorizontal: 6.5,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  custUrgencyText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  plusMonthChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6.5,
    paddingVertical: 3.5,
    borderRadius: 6,
  },
  plusMonthText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#334155',
  },
});
