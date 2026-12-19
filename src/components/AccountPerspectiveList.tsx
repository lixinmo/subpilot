import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CAR_SIZE_OPTIONS,
  FLOW_MODE_OPTIONS,
  getChannelMeta,
  getTierIconName,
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
  CarSize,
  CustomerSubscription,
  FlowAccessMode,
  PaymentPlatform,
} from '../types/models';
import {
  countMergedCustomersForStats,
  getCustomerDisplayName,
  getCustomerIdentitySummary,
} from '../utils/customerIdentity';
import {
  formatMoney,
  getCustomerUsedTimeInfo,
  getEffectiveCustomerRenewalDate,
  getElapsedDaysSinceExit,
  getRenewalStatus,
  isAccountBoundService,
  parseDateString,
  resolveExitedBindingCycleInfo,
  toDateString,
} from '../utils/formatters';
import { isServiceCycleAlreadySold } from '../utils/vacancyHelper';
import {
  AnimatedCollapsible,
  CascadeCardEntrance,
  RotatingChevron,
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from './AnimatedPrimitives';
import { DropdownOption, DropdownSelect } from './DropdownSelect';

interface AccountPerspectiveListProps {
  accounts: AIAccount[];
  expandedIds: Record<string, boolean>;
  onToggleCard: (id: string, focusInfo: FocusedContextInfo) => void;
  onEditAccount: (account: AIAccount) => void;
  onRenewAccountWithCheck: (account: AIAccount) => void;
  onResubscribeAccount: (account: AIAccount) => void;
  onOffboardAccount: (account: AIAccount) => void;
  onReopenFromBinding?: (preset: AccountPresetDraft) => void;
  onInspectPlatformBalance?: (
    platformType: PaymentPlatform,
    platformAccount: string
  ) => void;
  onAddCustomer: (account: AIAccount, service: AccountServiceSlot) => void;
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

const CAR_DROPDOWN_OPTIONS: DropdownOption<CarSize>[] = CAR_SIZE_OPTIONS.map(
  (o) => ({
    value: o.value,
    label: o.label,
    iconName: o.iconName,
    iconColor: '#6D28D9',
  })
);

const FLOW_DROPDOWN_OPTIONS: DropdownOption<FlowAccessMode>[] =
  FLOW_MODE_OPTIONS.map((o) => ({
    value: o.value,
    label: o.label,
    iconName: o.iconName,
    iconColor: '#2563EB',
  }));

export const AccountPerspectiveList: React.FC<AccountPerspectiveListProps> = ({
  accounts,
  expandedIds,
  onToggleCard,
  onEditAccount,
  onRenewAccountWithCheck,
  onResubscribeAccount,
  onOffboardAccount,
  onReopenFromBinding,
  onInspectPlatformBalance,
  onAddCustomer,
  onEditCustomer,
  onTransferCustomer,
  onOffboardCustomer,
}) => {
  const {
    focusedGroup,
    urgencyFilter,
    productFilter,
    platformSummaries,
    platformChannelBindings,
    ledgerEntries,
    getAvailablePlatformCredit,
    setPlatformChannelBindingStatus,
    deletePlatformChannelBinding,
    currencySettings,
    toggleDisplayCurrency,
    quickRenewCustomer,
    updateServiceCarSize,
    updateServiceFlowMode,
  } = useWorkbench();

  const [bindingsExpanded, setBindingsExpanded] = useState(true);

  const scopedExitedBindings = useMemo(() => {
    if (urgencyFilter !== 'all') return [];
    const base =
      productFilter === 'all'
        ? platformChannelBindings
        : platformChannelBindings.filter((b) => b.product === productFilter);
    return [...base].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
      const d = b.exitDate.localeCompare(a.exitDate);
      if (d !== 0) return d;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [urgencyFilter, productFilter, platformChannelBindings]);

  const triggerKey = `account-${accounts.length}-${urgencyFilter}`;

  if (accounts.length === 0 && scopedExitedBindings.length === 0) {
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
        const channelMeta = getChannelMeta(
          account.subscriptionChannel,
          account.product
        );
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

        const accCustomerRefs = account.services.flatMap((svc) =>
          svc.customers.map((c) => ({ customer: c, service: svc, account }))
        );
        const mergedStats = countMergedCustomersForStats(accCustomerRefs);

        const leftAccentColor =
          urgencyFilter === 'urgent_account' && renewal.isUrgent
            ? renewal.textColor
            : productMeta.accent;

        const focusPayload: FocusedContextInfo = {
          id: account.id,
          title: account.alias || account.accountEmail,
          subtitle: `${productMeta.name} ${account.tier} · ${renewal.shortLabel}`,
          accentColor: leftAccentColor,
          accountCount: 1,
          customerCount: mergedStats.uniqueCustomerCount,
          urgentAccountCount: renewal.isUrgent ? 1 : 0,
          urgentCustomerCount: mergedStats.uniqueUrgentCustomerCount,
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
                  borderColor: leftAccentColor,
                  shadowOpacity: 0.11,
                },
              ]}
            >
              <View
                style={[
                  styles.leftBar,
                  { backgroundColor: leftAccentColor },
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
                        styles.productLogoBadge,
                        {
                          backgroundColor: productMeta.accentSoft,
                          borderColor: productMeta.accentBorder,
                        },
                      ]}
                    >
                      <Image
                        source={productMeta.logo}
                        style={styles.productTagLogo}
                        resizeMode="contain"
                      />
                    </View>

                    <View style={styles.tierTag}>
                      <Ionicons
                        name={getTierIconName(account.tier)}
                        size={10.5}
                        color="#FDE047"
                      />
                      <Text style={styles.tierTagText}>{account.tier}</Text>
                    </View>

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
                      <Ionicons
                        name={
                          renewal.urgency === 'overdue'
                            ? 'alert-circle'
                            : renewal.urgency === 'soon'
                            ? 'time-outline'
                            : 'calendar-outline'
                        }
                        size={11.5}
                        color={renewal.textColor}
                      />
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

                <View style={styles.identityBlock}>
                  <View style={styles.identityRow}>
                    <View style={styles.identityLeft}>
                      <Ionicons
                        name="person-circle-outline"
                        size={15.5}
                        color={productMeta.accent}
                      />
                      <Text
                        numberOfLines={1}
                        style={styles.accountPrimaryTitle}
                      >
                        {account.alias || account.accountEmail}
                      </Text>
                    </View>
                    <View style={styles.datePillInline}>
                      <Ionicons
                        name="calendar-clear-outline"
                        size={11}
                        color={THEME.textMuted}
                      />
                      <Text style={styles.dateExactText}>
                        {account.renewalDate}
                      </Text>
                    </View>
                  </View>
                  {account.alias ? (
                    <Text numberOfLines={1} style={styles.accountSubEmailText}>
                      {account.accountEmail}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.channelBar}>
                  <View style={styles.channelTopLine}>
                    <View style={styles.platformSide}>
                      <View
                        style={[
                          styles.platformLogoBadge,
                          {
                            backgroundColor: platformMeta.bg,
                            borderColor: platformMeta.border,
                          },
                        ]}
                      >
                        <Image
                          source={platformMeta.logo}
                          style={styles.channelLogo}
                          resizeMode="contain"
                        />
                      </View>

                      <Text numberOfLines={1} style={styles.platformAccText}>
                        {account.platformAccount || '未绑平台号'}
                      </Text>

                      {account.platformAccount && sharedCount > 1 ? (
                        <View style={styles.sharedCountBadge}>
                          <Text style={styles.sharedCountText}>
                            {sharedCount}号
                          </Text>
                        </View>
                      ) : null}

                      {account.platformAccount &&
                      sharedPlatSummary &&
                      sharedPlatSummary.balances.some((b) => b.available > 0) ? (
                        <Pressable
                          hitSlop={6}
                          onPress={(e) => {
                            e.stopPropagation();
                            triggerSelectionHaptic();
                            onInspectPlatformBalance?.(
                              account.platformType,
                              account.platformAccount
                            );
                          }}
                          style={styles.platAvailBadge}
                        >
                          <Text style={styles.platAvailBadgeText}>
                            退余{' '}
                            {sharedPlatSummary.balances
                              .filter((b) => b.available > 0)
                              .map((b) =>
                                formatMoney(
                                  b.available,
                                  b.currency,
                                  currencySettings
                                )
                              )
                              .join('+')}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>

                    <View style={styles.channelRightSide}>
                      <Ionicons
                        name="arrow-forward"
                        size={11}
                        color={THEME.textMuted}
                      />
                      <View style={styles.routeLogoBadge}>
                        <Image
                          source={channelMeta.logo}
                          style={styles.channelLogo}
                          resizeMode="contain"
                        />
                      </View>
                    </View>
                  </View>

                  {account.platformType === 'google_play' &&
                  account.paymentCard ? (
                    <View style={styles.paymentCardBarRow}>
                      <Ionicons
                        name="card-outline"
                        size={11.5}
                        color="#047857"
                      />
                      <Text
                        numberOfLines={1}
                        style={styles.paymentCardBarText}
                      >
                        充值卡：{account.paymentCard}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {!expanded && (
                  <View style={styles.collapsedFooter}>
                    <View style={styles.collapsedSvcRow}>
                      {account.services.map((svc) => {
                        const sMeta = SERVICE_CATALOG[svc.type];
                        const cycleDone =
                          svc.customers.length === 0 &&
                          isServiceCycleAlreadySold(svc);
                        const label =
                          svc.type === 'antigravity_family'
                            ? `反重力 ${svc.customers.length}/${svc.carSize ?? 5}`
                            : svc.type === 'flow'
                            ? cycleDone
                              ? 'Flow 本期已完结'
                              : `Flow·${svc.flowMode === 'login' ? '登号' : '家庭组'} ${svc.customers.length}`
                            : cycleDone
                            ? `${sMeta.shortName} 本期已完结`
                            : `${sMeta.shortName} ${svc.customers.length}`;
                        return (
                          <View key={svc.id} style={styles.miniSummaryChip}>
                            {sMeta.logo ? (
                              <Image
                                source={sMeta.logo}
                                style={styles.miniSummaryLogo}
                                resizeMode="contain"
                              />
                            ) : (
                              <Ionicons
                                name={sMeta.iconName}
                                size={10.5}
                                color={sMeta.badgeColor}
                              />
                            )}
                            <Text style={styles.miniSummaryText}>{label}</Text>
                          </View>
                        );
                      })}
                    </View>
                    {mergedStats.uniqueUrgentCustomerCount > 0 && (
                      <Text style={styles.urgentMiniHint}>
                        {mergedStats.uniqueUrgentCustomerCount}位待续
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
                        name="options-outline"
                        size={13.5}
                        color={THEME.textPrimary}
                      />
                      <Text style={styles.secondaryActionText}>设置</Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        triggerImpactHaptic();
                        onRenewAccountWithCheck(account);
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
                        顺延+1月
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        triggerSelectionHaptic();
                        onResubscribeAccount(account);
                      }}
                      style={styles.resubscribeAccActionBtn}
                    >
                      <Ionicons name="repeat" size={13.5} color="#4338CA" />
                      <Text style={styles.resubscribeAccActionText}>
                        退订重订
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        triggerSelectionHaptic();
                        onOffboardAccount(account);
                      }}
                      style={styles.offboardAccActionBtn}
                    >
                      <Ionicons
                        name="log-out-outline"
                        size={13.5}
                        color="#B45309"
                      />
                      <Text style={styles.offboardAccActionText}>退出</Text>
                    </Pressable>
                  </View>

                  <View style={styles.servicesStack}>
                    {account.services.map((svc) => {
                      const sMeta = SERVICE_CATALOG[svc.type];
                      const boundToAccount = isAccountBoundService(svc.type);
                      const sortedSvcCustomers = [...svc.customers].sort(
                        (a, b) =>
                          parseDateString(
                            getEffectiveCustomerRenewalDate(
                              a,
                              svc.type,
                              account.renewalDate
                            )
                          ).getTime() -
                          parseDateString(
                            getEffectiveCustomerRenewalDate(
                              b,
                              svc.type,
                              account.renewalDate
                            )
                          ).getTime()
                      );
                      const visibleCustomers =
                        urgencyFilter === 'urgent_customer'
                          ? sortedSvcCustomers.filter(
                              (c) =>
                                getRenewalStatus(
                                  getEffectiveCustomerRenewalDate(
                                    c,
                                    svc.type,
                                    account.renewalDate
                                  )
                                ).isUrgent
                            )
                          : sortedSvcCustomers;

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
                                {sMeta.logo ? (
                                  <Image
                                    source={sMeta.logo}
                                    style={styles.serviceBadgeLogo}
                                    resizeMode="contain"
                                  />
                                ) : (
                                  <Ionicons
                                    name={sMeta.iconName}
                                    size={12.5}
                                    color={sMeta.badgeColor}
                                  />
                                )}
                                <Text
                                  style={[
                                    styles.serviceBadgeText,
                                    { color: sMeta.badgeColor },
                                  ]}
                                >
                                  {sMeta.name}
                                </Text>
                              </View>

                              {boundToAccount && (
                                <Text style={styles.boundTagText}>
                                  随号剩 {renewal.daysLeft >= 0 ? `${renewal.daysLeft}天` : renewal.shortLabel}
                                </Text>
                              )}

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

                            <View style={styles.serviceHeaderActions}>
                              {svc.type === 'antigravity_family' && (
                                <DropdownSelect<CarSize>
                                  compact
                                  value={(svc.carSize ?? 5) as CarSize}
                                  options={CAR_DROPDOWN_OPTIONS}
                                  accentColor={sMeta.badgeColor}
                                  minMenuWidth={150}
                                  menuTitle="选择车型容量"
                                  onChange={(nextSize) =>
                                    updateServiceCarSize(
                                      account.id,
                                      svc.id,
                                      nextSize
                                    )
                                  }
                                />
                              )}

                              {svc.type === 'flow' && (
                                <DropdownSelect<FlowAccessMode>
                                  compact
                                  value={svc.flowMode ?? 'family_invite'}
                                  options={FLOW_DROPDOWN_OPTIONS}
                                  accentColor={sMeta.badgeColor}
                                  minMenuWidth={160}
                                  menuTitle="选择默认交付方式"
                                  onChange={(nextMode) =>
                                    updateServiceFlowMode(
                                      account.id,
                                      svc.id,
                                      nextMode
                                    )
                                  }
                                />
                              )}

                              <Pressable
                                onPress={() => {
                                  triggerSelectionHaptic();
                                  onAddCustomer(account, svc);
                                }}
                                style={styles.addCustomerBtn}
                              >
                                <Ionicons
                                  name="person-add-outline"
                                  size={12.5}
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
                          </View>

                          {visibleCustomers.length === 0 ? (
                            <Text style={styles.emptyCustomerHint}>
                              {urgencyFilter === 'urgent_customer'
                                ? '该服务下无 7 天内临期客户'
                                : isServiceCycleAlreadySold(
                                    svc,
                                    toDateString(new Date())
                                  )
                                ? `本周期已售出完结（${svc.soldUntilDate} 订阅日刷新后再提醒待售）`
                                : '暂未挂载客户，点击右上「加客户」录入'}
                            </Text>
                          ) : (
                            <View style={styles.customerList}>
                              {visibleCustomers.map((cust) => {
                                const effExpiry =
                                  getEffectiveCustomerRenewalDate(
                                    cust,
                                    svc.type,
                                    account.renewalDate
                                  );
                                const cStatus = getRenewalStatus(effExpiry);
                                const usedInfo = boundToAccount
                                  ? getCustomerUsedTimeInfo(cust.startDate)
                                  : null;
                                const idSummary =
                                  getCustomerIdentitySummary(cust);

                                const metaParts: string[] = [];
                                if (boundToAccount) {
                                  metaParts.push(`随号 ${effExpiry}`);
                                  if (usedInfo) {
                                    metaParts.push(usedInfo.label);
                                  }
                                } else {
                                  metaParts.push(`到期 ${cust.renewalDate}`);
                                }
                                if (idSummary) {
                                  metaParts.push(idSummary);
                                }

                                return (
                                  <Pressable
                                    key={cust.id}
                                    onPress={() => {
                                      triggerSelectionHaptic();
                                      onEditCustomer(account, svc, cust);
                                    }}
                                    style={styles.customerRow}
                                  >
                                    <View style={styles.customerTopLine}>
                                      <View style={styles.customerNameLine}>
                                        <Ionicons
                                          name="person-outline"
                                          size={12.5}
                                          color={sMeta.badgeColor}
                                        />
                                        <Text
                                          numberOfLines={1}
                                          style={styles.customerName}
                                        >
                                          {getCustomerDisplayName(cust)}
                                        </Text>
                                        {svc.type === 'flow' &&
                                          cust.flowMode && (
                                            <View style={styles.custSubBadge}>
                                              <Text
                                                style={styles.custSubBadgeText}
                                              >
                                                {cust.flowMode === 'login'
                                                  ? '登号'
                                                  : '家庭组'}
                                              </Text>
                                            </View>
                                          )}
                                      </View>

                                      <View style={styles.customerTopRight}>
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
                                      </View>
                                    </View>

                                    <View style={styles.customerBottomLine}>
                                      <Text
                                        numberOfLines={1}
                                        style={styles.customerMetaText}
                                      >
                                        {metaParts.join(' · ')}
                                      </Text>

                                      <View style={styles.customerActionBtns}>
                                        <Pressable
                                          hitSlop={5}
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
                                        <Pressable
                                          hitSlop={5}
                                          onPress={(e) => {
                                            e.stopPropagation();
                                            triggerSelectionHaptic();
                                            onTransferCustomer(
                                              account,
                                              svc,
                                              cust
                                            );
                                          }}
                                          style={styles.transferChip}
                                        >
                                          <Text style={styles.transferChipText}>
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
                                              svc,
                                              cust
                                            );
                                          }}
                                          style={styles.offboardChip}
                                        >
                                          <Text style={styles.offboardChipText}>
                                            下车
                                          </Text>
                                        </Pressable>
                                      </View>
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

      {/* 底部：已退出 AI 账号的「平台 ↔ AI号 + 途径」历史绑定留存卡片 */}
      {scopedExitedBindings.length > 0 && (
        <View style={styles.exitedBindSectionCard}>
          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              setBindingsExpanded((prev) => !prev);
            }}
            style={styles.exitedBindHeader}
          >
            <View style={styles.exitedBindTitleWrap}>
              <View style={styles.exitedBindIconBox}>
                <Ionicons name="link-outline" size={14} color="#B45309" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.exitedBindTitle}>
                  已退出账号 · 平台途径绑定留存 (有效{' '}
                  {
                    scopedExitedBindings.filter((b) => b.status === 'active')
                      .length
                  }{' '}
                  / 共 {scopedExitedBindings.length})
                </Text>
                <Text numberOfLines={1} style={styles.exitedBindSub}>
                  记录末期订阅起止周期与平台途径，方便判断绑定是否仍在、一键重开或设作废
                </Text>
              </View>
            </View>
            <RotatingChevron expanded={bindingsExpanded} />
          </Pressable>

          <AnimatedCollapsible expanded={bindingsExpanded}>
            <View style={styles.exitedBindRows}>
              {scopedExitedBindings.map((bind) => {
                const isVoided = bind.status === 'voided';
                const pm = PLATFORM_CATALOG[bind.platformType];
                const prodM = PRODUCT_CATALOG[bind.product];
                const chM = getChannelMeta(
                  bind.subscriptionChannel,
                  bind.product
                );
                const elapsed = getElapsedDaysSinceExit(bind.exitDate);
                const cycle = resolveExitedBindingCycleInfo(
                  bind,
                  ledgerEntries
                );
                const hasAvailCredit =
                  getAvailablePlatformCredit(
                    bind.platformType,
                    bind.platformAccount,
                    bind.currency
                  ) > 0;

                return (
                  <View
                    key={bind.id}
                    style={[
                      styles.exitedBindItem,
                      isVoided && styles.exitedBindItemVoided,
                    ]}
                  >
                    <View style={styles.customerTopLine}>
                      <View style={styles.customerNameLine}>
                        <Image
                          source={prodM.logo}
                          style={[
                            styles.miniSummaryLogo,
                            { width: 14, height: 14 },
                            isVoided && { opacity: 0.45 },
                          ]}
                          resizeMode="contain"
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.customerName,
                            isVoided && styles.exitedVoidedText,
                          ]}
                        >
                          {bind.accountAlias || bind.accountEmail}
                        </Text>
                        <Text style={styles.exitedTierChip}>{bind.tier}</Text>
                      </View>

                      <View
                        style={[
                          styles.custUrgencyPill,
                          {
                            backgroundColor: isVoided ? '#F1F5F9' : '#FEF3C7',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.custUrgencyText,
                            { color: isVoided ? '#64748B' : '#B45309' },
                          ]}
                        >
                          {isVoided ? '已作废' : `绑定中·${elapsed.shortLabel}`}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.exitedRouteRow}>
                      <Image
                        source={pm.logo}
                        style={styles.miniSummaryLogo}
                        resizeMode="contain"
                      />
                      <Text numberOfLines={1} style={styles.exitedRouteText}>
                        {bind.platformAccount}
                      </Text>
                      <Ionicons
                        name="arrow-forward"
                        size={10}
                        color={THEME.textMuted}
                      />
                      <Image
                        source={chM.logo}
                        style={styles.miniSummaryLogo}
                        resizeMode="contain"
                      />
                      <Text numberOfLines={1} style={styles.exitedChannelName}>
                        {chM.label}
                        {bind.platformType === 'google_play' && bind.paymentCard
                          ? ` · 💳${bind.paymentCard}`
                          : ''}
                      </Text>
                    </View>

                    <View style={styles.customerBottomLine}>
                      <Text style={styles.customerMetaText}>
                        {cycle.periodLabel}
                        {bind.accountAlias ? ` · ${bind.accountEmail}` : ''}
                      </Text>

                      <View style={styles.customerActionBtns}>
                        {!isVoided ? (
                          <>
                            {onReopenFromBinding && (
                              <Pressable
                                hitSlop={5}
                                onPress={() => {
                                  triggerSelectionHaptic();
                                  onReopenFromBinding({
                                    product: bind.product,
                                    platformType: bind.platformType,
                                    platformAccount: bind.platformAccount,
                                    subscriptionChannel:
                                      bind.subscriptionChannel,
                                    accountEmail: bind.accountEmail,
                                    alias: bind.accountAlias,
                                    tier: bind.tier,
                                    price: bind.price,
                                    currency: bind.currency,
                                    paymentCard: bind.paymentCard,
                                    reopenBindingId: bind.id,
                                    preferUsePlatformCredit: hasAvailCredit,
                                  });
                                }}
                                style={styles.plusMonthChip}
                              >
                                <Text style={styles.plusMonthText}>
                                  原路重开
                                </Text>
                              </Pressable>
                            )}
                            <Pressable
                              hitSlop={5}
                              onPress={() => {
                                triggerSelectionHaptic();
                                setPlatformChannelBindingStatus(
                                  bind.id,
                                  'voided'
                                );
                              }}
                              style={styles.exitedVoidBtn}
                            >
                              <Text style={styles.exitedVoidBtnText}>
                                设作废
                              </Text>
                            </Pressable>
                          </>
                        ) : (
                          <>
                            <Pressable
                              hitSlop={5}
                              onPress={() => {
                                triggerSelectionHaptic();
                                setPlatformChannelBindingStatus(
                                  bind.id,
                                  'active'
                                );
                              }}
                              style={styles.transferChip}
                            >
                              <Text style={styles.transferChipText}>恢复</Text>
                            </Pressable>
                            <Pressable
                              hitSlop={5}
                              onPress={() => {
                                triggerSelectionHaptic();
                                deletePlatformChannelBinding(bind.id);
                              }}
                              style={styles.exitedDeleteBtn}
                            >
                              <Text style={styles.exitedDeleteBtnText}>
                                删除
                              </Text>
                            </Pressable>
                          </>
                        )}
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          </AnimatedCollapsible>
        </View>
      )}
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
    paddingLeft: 14,
    paddingRight: 12,
    paddingTop: 12,
    paddingBottom: 11,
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
    gap: 5.5,
    flexShrink: 1,
  },
  productLogoBadge: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  productTagLogo: {
    width: 14,
    height: 14,
    borderRadius: 3,
  },
  tierTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    backgroundColor: '#0F172A',
    paddingHorizontal: 7,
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
    gap: 5,
    flexShrink: 0,
  },
  renewalBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    paddingHorizontal: 7.5,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  renewalBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  identityBlock: {
    gap: 2,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  identityLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    minWidth: 0,
  },
  accountPrimaryTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.textPrimary,
    flex: 1,
  },
  accountSubEmailText: {
    fontSize: 11.5,
    color: THEME.textSecondary,
    paddingLeft: 20.5,
  },
  datePillInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    flexShrink: 0,
  },
  dateExactText: {
    fontSize: 11.5,
    color: THEME.textMuted,
    fontWeight: '600',
  },
  channelBar: {
    gap: 4.5,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 8.5,
    paddingVertical: 5.5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  channelTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  paymentCardBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    paddingTop: 3.5,
    borderTopWidth: 1,
    borderTopColor: '#EEF2F6',
  },
  paymentCardBarText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: '#047857',
  },
  platformSide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  platformLogoBadge: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  channelLogo: {
    width: 14.5,
    height: 14.5,
    borderRadius: 3.5,
  },
  platformAccText: {
    fontSize: 12,
    color: THEME.textPrimary,
    flexShrink: 1,
    fontWeight: '600',
  },
  sharedCountBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 5,
    flexShrink: 0,
  },
  sharedCountText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#4F46E5',
  },
  channelRightSide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  routeLogoBadge: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6.5,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  miniSummaryLogo: {
    width: 11,
    height: 11,
    borderRadius: 2.5,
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
    paddingHorizontal: 13,
    paddingTop: 11,
    paddingBottom: 14,
    gap: 11,
  },
  accountActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  secondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3.5,
    paddingHorizontal: 8.5,
    paddingVertical: 7.5,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  secondaryActionText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  quickRenewAccBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3.5,
    paddingHorizontal: 8,
    paddingVertical: 7.5,
    borderRadius: 10,
  },
  quickRenewAccText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  resubscribeAccActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3.5,
    paddingHorizontal: 8.5,
    paddingVertical: 7.5,
    borderRadius: 10,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  resubscribeAccActionText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#4338CA',
  },
  offboardAccActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3.5,
    paddingHorizontal: 8.5,
    paddingVertical: 7.5,
    borderRadius: 10,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  offboardAccActionText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#B45309',
  },
  platAvailBadge: {
    backgroundColor: '#D1FAE5',
    borderWidth: 1,
    borderColor: '#6EE7B7',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 5,
    flexShrink: 0,
  },
  platAvailBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#065F46',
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
    gap: 6,
    flexWrap: 'wrap',
  },
  serviceTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexShrink: 1,
  },
  boundTagText: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  serviceHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  serviceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 7,
  },
  serviceBadgeLogo: {
    width: 13,
    height: 13,
    borderRadius: 3,
  },
  serviceBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  seatDotsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  seatDot: {
    width: 6.5,
    height: 6.5,
    borderRadius: 3.5,
  },
  seatDotEmpty: {
    backgroundColor: '#E2E8F0',
  },
  seatRatioText: {
    fontSize: 11,
    color: THEME.textSecondary,
    fontWeight: '600',
    marginLeft: 2,
  },
  addCustomerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    paddingHorizontal: 8,
    paddingVertical: 4.5,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  addCustomerText: {
    fontSize: 11.5,
    fontWeight: '700',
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
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 9.5,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#EEF2F6',
    gap: 5,
  },
  customerTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  customerNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    minWidth: 0,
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
    flexShrink: 0,
  },
  custSubBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#2563EB',
  },
  customerTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  customerBottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  customerMetaText: {
    fontSize: 11,
    color: THEME.textMuted,
    flex: 1,
  },
  customerActionBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  customerPrice: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  custUrgencyPill: {
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  custUrgencyText: {
    fontSize: 10,
    fontWeight: '700',
  },
  plusMonthChip: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 6,
    paddingVertical: 3.5,
    borderRadius: 6,
  },
  plusMonthText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#4F46E5',
  },
  transferChip: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  transferChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#334155',
  },
  offboardChip: {
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  offboardChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#0F766E',
  },
  exitedBindSectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#FDE68A',
    overflow: 'hidden',
  },
  exitedBindHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 11,
    backgroundColor: '#FFFBEB',
  },
  exitedBindTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  exitedBindIconBox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  exitedBindTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#92400E',
  },
  exitedBindSub: {
    fontSize: 10.5,
    color: '#B45309',
    marginTop: 1,
  },
  exitedBindRows: {
    padding: 10,
    gap: 7,
  },
  exitedBindItem: {
    backgroundColor: '#FAFBFD',
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 8.5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 5,
  },
  exitedBindItemVoided: {
    backgroundColor: '#F8FAFC',
    borderStyle: 'dashed',
  },
  exitedVoidedText: {
    color: '#94A3B8',
    textDecorationLine: 'line-through',
  },
  exitedTierChip: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  exitedRouteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
  },
  exitedRouteText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  exitedChannelName: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4F46E5',
  },
  exitedVoidBtn: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  exitedVoidBtnText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#B45309',
  },
  exitedDeleteBtn: {
    backgroundColor: '#FFF1F2',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  exitedDeleteBtnText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: THEME.danger,
  },
});
