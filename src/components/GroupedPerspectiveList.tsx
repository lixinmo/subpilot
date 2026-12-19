import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import {
  Image,
  ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ALL_PLATFORM_CHANNELS,
  CHANNEL_CATALOG,
  getChannelMeta,
  IoniconName,
  PLATFORM_CATALOG,
  PRODUCT_CATALOG,
  SERVICE_CATALOG,
  THEME,
} from '../constants/catalog';
import {
  FocusedContextInfo,
  PlatformCurrencyBalance,
  useWorkbench,
} from '../state/useWorkbenchStore';
import {
  AccountPresetDraft,
  AccountServiceSlot,
  AIAccount,
  AIProductId,
  CustomerSubscription,
  PaymentPlatform,
  PlatformChannelBindingRecord,
  ServiceType,
  ViewPerspective,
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
  getElapsedDaysSinceExit,
  getRenewalStatus,
  isAccountBoundService,
  parseDateString,
  resolveExitedBindingCycleInfo,
} from '../utils/formatters';
import {
  AnimatedCollapsible,
  CascadeCardEntrance,
  RotatingChevron,
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from './AnimatedPrimitives';
import { DropdownOption, DropdownSelect } from './DropdownSelect';
import { PlatformDeleteTarget } from './PlatformDeleteModal';

interface CustomerItemWithRef {
  customer: CustomerSubscription;
  account: AIAccount;
  service: AccountServiceSlot;
  effectiveExpiry: string;
}

interface PerspectiveGroupBucket {
  id: string;
  title: string;
  focusTitle: string;
  subtitle: string;
  badgeText: string;
  badgeLogo?: ImageSourcePropType;
  badgeIcon?: IoniconName;
  accentColor: string;
  accentSoft: string;
  accounts: AIAccount[];
  platformInfo?: {
    platformType: PaymentPlatform;
    platformAccount: string;
    canDelete: boolean;
    balances: PlatformCurrencyBalance[];
    exitedBindings: PlatformChannelBindingRecord[];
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
  onRenewAccountWithCheck: (account: AIAccount) => void;
  onResubscribeAccount: (account: AIAccount) => void;
  onOffboardAccount: (account: AIAccount) => void;
  onInspectPlatformBalance: (
    platformType: PaymentPlatform,
    platformAccount: string
  ) => void;
  onCreateAccountWithPreset: (preset: AccountPresetDraft) => void;
  onDeletePlatformAccount: (target: PlatformDeleteTarget) => void;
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

export const GroupedPerspectiveList: React.FC<GroupedPerspectiveListProps> = ({
  perspective,
  accounts,
  expandedIds,
  onToggleGroup,
  onEditAccount,
  onRenewAccountWithCheck,
  onResubscribeAccount,
  onOffboardAccount,
  onInspectPlatformBalance,
  onCreateAccountWithPreset,
  onDeletePlatformAccount,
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
    ledgerEntries,
    currencySettings,
    toggleDisplayCurrency,
    quickRenewCustomer,
    setPlatformChannelBindingStatus,
    deletePlatformChannelBinding,
  } = useWorkbench();

  const buckets = useMemo<PerspectiveGroupBucket[]>(() => {
    const sortAccountsByRenewal = (list: AIAccount[]) =>
      [...list].sort(
        (a, b) =>
          parseDateString(a.renewalDate).getTime() -
          parseDateString(b.renewalDate).getTime()
      );

    const sortCustomersByRenewal = (list: CustomerItemWithRef[]) =>
      [...list].sort(
        (a, b) =>
          parseDateString(a.effectiveExpiry).getTime() -
          parseDateString(b.effectiveExpiry).getTime()
      );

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
                  custs.push({
                    customer: c,
                    account: acc,
                    service: svc,
                    effectiveExpiry: getEffectiveCustomerRenewalDate(
                      c,
                      svc.type,
                      acc.renewalDate
                    ),
                  });
                }
              }
            }
          }

          const merged = countMergedCustomersForStats(custs);

          return {
            id: `svc_${sType}`,
            title: sMeta.name,
            focusTitle: sMeta.name,
            subtitle: `${sMeta.description} · ${merged.uniqueCustomerCount} 位客户`,
            badgeText: PRODUCT_CATALOG[sMeta.product].name,
            badgeLogo: sMeta.logo,
            badgeIcon: sMeta.iconName,
            accentColor: sMeta.badgeColor,
            accentSoft: sMeta.badgeBg,
            accounts: sortAccountsByRenewal(matchedAccounts),
            serviceRefs: svcRefs,
            customers: sortCustomersByRenewal(custs),
          };
        })
        .filter((b) => b.accounts.length > 0);
    }

    // perspective === 'by_platform'：同时包含所有已保存平台账号（含 0 绑定账号的平台号），支持直接删除
    const map = new Map<
      string,
      {
        platformType: PaymentPlatform;
        platformAccount: string;
        accounts: AIAccount[];
      }
    >();

    // 若未做紧急过滤且为全部产品，把所有已保存的平台账号都展示出来以便管理/删除
    if (productFilter === 'all' && urgencyFilter === 'all') {
      for (const ps of platformSummaries) {
        map.set(ps.key, {
          platformType: ps.platformType,
          platformAccount: ps.platformAccount,
          accounts: [],
        });
      }
    }

    for (const acc of accounts) {
      const cleanName = acc.platformAccount.trim();
      const key = `${acc.platformType}::${(
        cleanName || '__unbound__'
      ).toLowerCase()}`;
      const existing = map.get(key);
      if (existing) {
        existing.accounts.push(acc);
      } else {
        map.set(key, {
          platformType: acc.platformType,
          platformAccount: cleanName,
          accounts: [acc],
        });
      }
    }

    return Array.from(map.entries()).map(([key, entry]) => {
      const platMeta = PLATFORM_CATALOG[entry.platformType];
      const sortedAccs = sortAccountsByRenewal(entry.accounts);
      const custs: CustomerItemWithRef[] = [];
      for (const acc of sortedAccs) {
        for (const svc of acc.services) {
          for (const c of svc.customers) {
            custs.push({
              customer: c,
              account: acc,
              service: svc,
              effectiveExpiry: getEffectiveCustomerRenewalDate(
                c,
                svc.type,
                acc.renewalDate
              ),
            });
          }
        }
      }
      const totalBilling = formatMultiCurrencyTotals(
        sortedAccs.map((a) => ({ price: a.price, currency: a.currency })),
        currencySettings
      );
      const cleanName = entry.platformAccount || '未绑定平台账号';
      const matchedSummary = entry.platformAccount
        ? platformSummaries.find(
            (p) =>
              p.platformType === entry.platformType &&
              p.platformAccount.toLowerCase() ===
                entry.platformAccount.toLowerCase()
          )
        : undefined;

      const cardSubtitlePart =
        entry.platformType === 'google_play' &&
        matchedSummary &&
        matchedSummary.paymentCards.length > 0
          ? ` · 💳${matchedSummary.paymentCards.join('/')}`
          : '';

      return {
        id: `plat_${key}`,
        title: cleanName,
        focusTitle: `${platMeta.shortLabel} · ${cleanName}`,
        subtitle: `供 ${sortedAccs.length} 个AI账号 · 扣费 ${totalBilling}${cardSubtitlePart}`,
        badgeText: platMeta.shortLabel,
        badgeLogo: platMeta.logo,
        accentColor: platMeta.tint,
        accentSoft: platMeta.bg,
        accounts: sortedAccs,
        platformInfo: {
          platformType: entry.platformType,
          platformAccount: entry.platformAccount,
          canDelete: Boolean(entry.platformAccount),
          balances: matchedSummary?.balances ?? [],
          exitedBindings: matchedSummary?.exitedBindings ?? [],
        },
        customers: sortCustomersByRenewal(custs),
      };
    });
  }, [
    perspective,
    accounts,
    platformSummaries,
    productFilter,
    urgencyFilter,
    currencySettings,
  ]);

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
        const mergedStats = countMergedCustomersForStats(bucket.customers);
        const urgentCustomerCount = mergedStats.uniqueUrgentCustomerCount;

        const visibleAccounts =
          urgencyFilter === 'urgent_account'
            ? bucket.accounts.filter(
                (a) => getRenewalStatus(a.renewalDate).isUrgent
              )
            : bucket.accounts;

        const visibleCustomers =
          urgencyFilter === 'urgent_customer'
            ? bucket.customers.filter(
                (x) => getRenewalStatus(x.effectiveExpiry).isUrgent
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
          title: bucket.focusTitle,
          subtitle: bucket.subtitle,
          accentColor: bucket.accentColor,
          accountCount: bucket.accounts.length,
          customerCount: mergedStats.uniqueCustomerCount,
          urgentAccountCount,
          urgentCustomerCount,
        };

        const platformChannelOptions: DropdownOption<string>[] =
          bucket.platformInfo
            ? ALL_PLATFORM_CHANNELS.map((slot) => {
                const count = bucket.accounts.filter(
                  (a) =>
                    a.product === slot.product &&
                    a.subscriptionChannel === slot.channel
                ).length;
                const oldBind = bucket.platformInfo!.exitedBindings.find(
                  (b) =>
                    b.status === 'active' &&
                    b.product === slot.product &&
                    b.subscriptionChannel === slot.channel
                );
                const elapsed = oldBind
                  ? getElapsedDaysSinceExit(oldBind.exitDate)
                  : null;
                const oldCycle = oldBind
                  ? resolveExitedBindingCycleInfo(oldBind, ledgerEntries)
                  : null;
                const chMeta = CHANNEL_CATALOG[slot.channel];
                return {
                  value: `${slot.product}::${slot.channel}`,
                  label: chMeta.label,
                  subtitle:
                    count === 0 && oldBind && oldCycle
                      ? `原绑 ${oldBind.accountEmail} (${oldCycle.compactLabel})`
                      : chMeta.subtitle,
                  logo: chMeta.logo,
                  badgeText:
                    count > 0
                      ? `已开 ${count} 号`
                      : oldBind && elapsed
                      ? `旧绑·${elapsed.shortLabel}`
                      : '空闲可开',
                  badgeBg:
                    count > 0 ? '#EEF2FF' : oldBind ? '#FEF3C7' : '#ECFDF5',
                  badgeColor:
                    count > 0 ? '#4F46E5' : oldBind ? '#B45309' : '#059669',
                };
              })
            : [];

        const freeChannelCount = platformChannelOptions.filter((o) =>
          o.badgeText?.includes('空闲')
        ).length;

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
                        styles.groupLogoBadge,
                        { backgroundColor: bucket.accentSoft },
                      ]}
                    >
                      {bucket.badgeLogo ? (
                        <Image
                          source={bucket.badgeLogo}
                          style={styles.groupBadgeLogo}
                          resizeMode="contain"
                        />
                      ) : bucket.badgeIcon ? (
                        <Ionicons
                          name={bucket.badgeIcon}
                          size={14}
                          color={bucket.accentColor}
                        />
                      ) : null}
                    </View>
                    <Text numberOfLines={1} style={styles.groupTitle}>
                      {bucket.title}
                    </Text>
                  </View>

                  <View style={styles.headerRight}>
                    {bucket.platformInfo?.platformAccount &&
                      bucket.platformInfo.balances.some(
                        (b) => b.available > 0
                      ) && (
                        <Pressable
                          hitSlop={6}
                          onPress={(e) => {
                            e.stopPropagation();
                            triggerSelectionHaptic();
                            onInspectPlatformBalance(
                              bucket.platformInfo!.platformType,
                              bucket.platformInfo!.platformAccount
                            );
                          }}
                          style={styles.headerBalanceChip}
                        >
                          <Ionicons
                            name="wallet-outline"
                            size={11}
                            color="#059669"
                          />
                          <Text style={styles.headerBalanceText}>
                            退余{' '}
                            {bucket.platformInfo.balances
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
                      )}

                    {bucket.platformInfo?.canDelete && (
                      <Pressable
                        hitSlop={8}
                        onPress={(e) => {
                          e.stopPropagation();
                          triggerSelectionHaptic();
                          onDeletePlatformAccount({
                            platformType: bucket.platformInfo!.platformType,
                            platformAccount:
                              bucket.platformInfo!.platformAccount,
                            accountCount: bucket.accounts.length,
                          });
                        }}
                        style={styles.headerDeletePlatBtn}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={13.5}
                          color={THEME.danger}
                        />
                      </Pressable>
                    )}

                    {(urgentAccountCount > 0 || urgentCustomerCount > 0) && (
                      <View style={styles.urgentSummaryChip}>
                        <Ionicons
                          name="alert-circle"
                          size={11}
                          color={THEME.danger}
                        />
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
                  {/* 按平台账号视角专属：展示退回余额池 + 已开途径图标 + 按途径新增 + 删除平台号按钮 */}
                  {bucket.platformInfo?.platformAccount ? (
                    bucket.platformInfo.balances.length > 0 ? (
                      <Pressable
                        onPress={() => {
                          triggerSelectionHaptic();
                          onInspectPlatformBalance(
                            bucket.platformInfo!.platformType,
                            bucket.platformInfo!.platformAccount
                          );
                        }}
                        style={styles.platBalanceBanner}
                      >
                        <View style={styles.platBalanceLeft}>
                          <View style={styles.platBalanceTitleRow}>
                            <Ionicons
                              name="wallet-outline"
                              size={14}
                              color="#059669"
                            />
                            <Text style={styles.platBalanceTitle}>
                              退回待用余额：
                              {bucket.platformInfo.balances
                                .map((b) =>
                                  formatMoney(
                                    b.available,
                                    b.currency,
                                    currencySettings
                                  )
                                )
                                .join(' + ')}
                            </Text>
                          </View>
                          <Text numberOfLines={1} style={styles.platBalanceSub}>
                            历史累计退回{' '}
                            {bucket.platformInfo.balances
                              .map((b) =>
                                formatMoney(
                                  b.totalRefunded,
                                  b.currency,
                                  currencySettings
                                )
                              )
                              .join(' + ')}
                            {' · 已转充抵扣 '}
                            {bucket.platformInfo.balances
                              .map((b) =>
                                formatMoney(
                                  b.totalUsed,
                                  b.currency,
                                  currencySettings
                                )
                              )
                              .join(' + ')}
                          </Text>
                        </View>
                        <View style={styles.platBalanceActionPill}>
                          <Text style={styles.platBalanceActionText}>
                            明细/转充
                          </Text>
                          <Ionicons
                            name="chevron-forward"
                            size={12}
                            color="#065F46"
                          />
                        </View>
                      </Pressable>
                    ) : null
                  ) : null}

                  {bucket.platformInfo && (
                    <View style={styles.channelMatrixBox}>
                      <View style={styles.matrixHeaderRow}>
                        <View style={styles.openedIconsRow}>
                          <Text style={styles.matrixTitle}>已绑:</Text>
                          {bucket.accounts.length === 0 ? (
                            <Text style={styles.emptyHint}>暂无绑定账号</Text>
                          ) : (
                            ALL_PLATFORM_CHANNELS.filter((slot) =>
                              bucket.accounts.some(
                                (a) =>
                                  a.product === slot.product &&
                                  a.subscriptionChannel === slot.channel
                              )
                            ).map((slot) => {
                              const count = bucket.accounts.filter(
                                (a) =>
                                  a.product === slot.product &&
                                  a.subscriptionChannel === slot.channel
                              ).length;
                              return (
                                <View
                                  key={`${slot.product}_${slot.channel}`}
                                  style={styles.openedMiniBadge}
                                >
                                  <Image
                                    source={slot.logo}
                                    style={styles.openedMiniLogo}
                                    resizeMode="contain"
                                  />
                                  {count > 1 ? (
                                    <Text style={styles.openedMiniText}>
                                      ×{count}
                                    </Text>
                                  ) : null}
                                </View>
                              );
                            })
                          )}
                        </View>

                        <View style={styles.platActionBtns}>
                          {bucket.platformInfo.platformAccount &&
                            bucket.platformInfo.balances.length === 0 && (
                              <Pressable
                                onPress={() => {
                                  triggerSelectionHaptic();
                                  onInspectPlatformBalance(
                                    bucket.platformInfo!.platformType,
                                    bucket.platformInfo!.platformAccount
                                  );
                                }}
                                style={styles.balancePoolChipBtn}
                              >
                                <Ionicons
                                  name="wallet-outline"
                                  size={12}
                                  color="#059669"
                                />
                                <Text style={styles.balancePoolChipText}>
                                  退回余额
                                </Text>
                              </Pressable>
                            )}

                          {bucket.platformInfo.canDelete && (
                            <Pressable
                              onPress={() => {
                                triggerSelectionHaptic();
                                onDeletePlatformAccount({
                                  platformType:
                                    bucket.platformInfo!.platformType,
                                  platformAccount:
                                    bucket.platformInfo!.platformAccount,
                                  accountCount: bucket.accounts.length,
                                });
                              }}
                              style={styles.deletePlatformChipBtn}
                            >
                              <Ionicons
                                name="trash-outline"
                                size={12.5}
                                color={THEME.danger}
                              />
                              <Text style={styles.deletePlatformChipText}>
                                删平台号
                              </Text>
                            </Pressable>
                          )}

                          {bucket.platformInfo.platformAccount ? (
                            <DropdownSelect<string>
                              compact
                              value=""
                              options={platformChannelOptions}
                              customTriggerLabel={`+ 新增途径(空${freeChannelCount})`}
                              menuTitle={`${PLATFORM_CATALOG[bucket.platformInfo.platformType].shortLabel} · 选择订阅途径新增`}
                              minMenuWidth={270}
                              accentColor={bucket.accentColor}
                              onChange={(compositeKey) => {
                                const [prod, ch] = compositeKey.split('::') as [
                                  AIProductId,
                                  any
                                ];
                                onCreateAccountWithPreset({
                                  product: prod,
                                  platformType:
                                    bucket.platformInfo!.platformType,
                                  platformAccount:
                                    bucket.platformInfo!.platformAccount,
                                  subscriptionChannel: ch,
                                });
                              }}
                            />
                          ) : null}
                        </View>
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
                      <Text style={styles.emptyHint}>暂无匹配的 AI 账号</Text>
                    ) : (
                      <View style={styles.rowsGap}>
                        {visibleAccounts.map((acc) => {
                          const st = getRenewalStatus(acc.renewalDate);
                          const chMeta = getChannelMeta(
                            acc.subscriptionChannel,
                            acc.product
                          );
                          const platMeta = PLATFORM_CATALOG[acc.platformType];
                          const matchedSvc = bucket.serviceRefs?.find(
                            (r) => r.account.id === acc.id
                          )?.service;

                          const accSubParts: string[] = [];
                          if (acc.alias) {
                            accSubParts.push(acc.accountEmail);
                          }
                          if (perspective === 'by_service') {
                            accSubParts.push(
                              acc.platformAccount || '未绑平台号'
                            );
                          }
                          if (
                            acc.platformType === 'google_play' &&
                            acc.paymentCard
                          ) {
                            accSubParts.push(`💳${acc.paymentCard}`);
                          }
                          accSubParts.push(`续费 ${acc.renewalDate}`);
                          if (matchedSvc?.type === 'antigravity_family') {
                            accSubParts.push(
                              `${matchedSvc.customers.length}/${matchedSvc.carSize ?? 5}席`
                            );
                          } else if (matchedSvc?.type === 'flow') {
                            accSubParts.push(
                              matchedSvc.flowMode === 'login' ? '登号' : '家庭组'
                            );
                          }

                          return (
                            <Pressable
                              key={acc.id}
                              onPress={() => {
                                triggerSelectionHaptic();
                                onEditAccount(acc);
                              }}
                              style={styles.timelineRow}
                            >
                              <View style={styles.rowTopLine}>
                                <View style={styles.rowTitleLine}>
                                  {perspective === 'by_service' && (
                                    <>
                                      <Image
                                        source={platMeta.logo}
                                        style={styles.rowChannelLogo}
                                        resizeMode="contain"
                                      />
                                      <Ionicons
                                        name="arrow-forward"
                                        size={9.5}
                                        color={THEME.textMuted}
                                      />
                                    </>
                                  )}
                                  <Image
                                    source={chMeta.logo}
                                    style={styles.rowChannelLogo}
                                    resizeMode="contain"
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

                                <View style={styles.rowTopRight}>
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
                                </View>
                              </View>

                              <View style={styles.rowBottomLine}>
                                <Text
                                  numberOfLines={1}
                                  style={styles.rowSubText}
                                >
                                  {accSubParts.join(' · ')}
                                </Text>

                                <View style={styles.rowActionBtns}>
                                  <Pressable
                                    hitSlop={5}
                                    onPress={(e) => {
                                      e.stopPropagation();
                                      triggerImpactHaptic();
                                      onRenewAccountWithCheck(acc);
                                    }}
                                    style={styles.plusOneBtn}
                                  >
                                    <Text style={styles.plusOneText}>+1月</Text>
                                  </Pressable>

                                  <Pressable
                                    hitSlop={5}
                                    onPress={(e) => {
                                      e.stopPropagation();
                                      triggerSelectionHaptic();
                                      onResubscribeAccount(acc);
                                    }}
                                    style={styles.accResubMiniBtn}
                                  >
                                    <Text style={styles.accResubMiniText}>
                                      重订
                                    </Text>
                                  </Pressable>

                                  <Pressable
                                    hitSlop={5}
                                    onPress={(e) => {
                                      e.stopPropagation();
                                      triggerSelectionHaptic();
                                      onOffboardAccount(acc);
                                    }}
                                    style={styles.accExitMiniBtn}
                                  >
                                    <Text style={styles.accExitMiniText}>
                                      退出
                                    </Text>
                                  </Pressable>

                                  {matchedSvc ? (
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
                                        size={11.5}
                                        color={bucket.accentColor}
                                      />
                                      <Text
                                        style={[
                                          styles.miniAddBtnText,
                                          { color: bucket.accentColor },
                                        ]}
                                      >
                                        加客
                                      </Text>
                                    </Pressable>
                                  ) : null}
                                </View>
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                  </View>

                  {/* 轨道一补充（按平台号专属）：已退出 AI 账号与途径历史绑定留存 */}
                  {bucket.platformInfo &&
                    bucket.platformInfo.exitedBindings.length > 0 && (
                      <View style={styles.sectionBox}>
                        <View style={styles.sectionTitleRow}>
                          <Ionicons
                            name="link-outline"
                            size={13.5}
                            color="#B45309"
                          />
                          <Text style={styles.sectionTitle}>
                            历史退出绑定留存 (有效{' '}
                            {
                              bucket.platformInfo.exitedBindings.filter(
                                (b) => b.status === 'active'
                              ).length
                            }{' '}
                            / 共 {bucket.platformInfo.exitedBindings.length})
                          </Text>
                        </View>

                        <View style={styles.rowsGap}>
                          {bucket.platformInfo.exitedBindings.map((bind) => {
                            const isVoided = bind.status === 'voided';
                            const chMeta = getChannelMeta(
                              bind.subscriptionChannel,
                              bind.product
                            );
                            const elapsed = getElapsedDaysSinceExit(
                              bind.exitDate
                            );
                            const cycle = resolveExitedBindingCycleInfo(
                              bind,
                              ledgerEntries
                            );
                            const hasPlatAvail =
                              bucket.platformInfo!.balances.some(
                                (x) =>
                                  x.currency === bind.currency &&
                                  x.available > 0
                              );

                            return (
                              <View
                                key={bind.id}
                                style={[
                                  styles.timelineRow,
                                  isVoided && styles.voidedBindingRow,
                                ]}
                              >
                                <View style={styles.rowTopLine}>
                                  <View style={styles.rowTitleLine}>
                                    <Image
                                      source={chMeta.logo}
                                      style={[
                                        styles.rowChannelLogo,
                                        isVoided && { opacity: 0.45 },
                                      ]}
                                      resizeMode="contain"
                                    />
                                    <Text
                                      numberOfLines={1}
                                      style={[
                                        styles.rowMainText,
                                        isVoided && styles.voidedMainText,
                                      ]}
                                    >
                                      {bind.accountAlias || bind.accountEmail}
                                    </Text>
                                    <Text style={styles.rowTierPill}>
                                      {bind.tier}
                                    </Text>
                                  </View>

                                  <View
                                    style={[
                                      styles.statusChip,
                                      isVoided
                                        ? styles.bindVoidPill
                                        : styles.bindActivePill,
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.statusChipText,
                                        {
                                          color: isVoided
                                            ? '#64748B'
                                            : '#B45309',
                                        },
                                      ]}
                                    >
                                      {isVoided
                                        ? '已作废'
                                        : `绑定中·${elapsed.shortLabel}`}
                                    </Text>
                                  </View>
                                </View>

                                <View style={styles.rowBottomLine}>
                                  <Text
                                    numberOfLines={2}
                                    style={styles.rowSubText}
                                  >
                                    {cycle.periodLabel} · {chMeta.label}
                                    {bind.platformType === 'google_play' &&
                                    bind.paymentCard
                                      ? ` · 💳${bind.paymentCard}`
                                      : ''}
                                    {bind.accountAlias
                                      ? ` · ${bind.accountEmail}`
                                      : ''}
                                  </Text>

                                  <View style={styles.rowActionBtns}>
                                    {!isVoided ? (
                                      <>
                                        <Pressable
                                          hitSlop={5}
                                          onPress={() => {
                                            triggerSelectionHaptic();
                                            onCreateAccountWithPreset({
                                              product: bind.product,
                                              platformType: bind.platformType,
                                              platformAccount:
                                                bind.platformAccount,
                                              subscriptionChannel:
                                                bind.subscriptionChannel,
                                              accountEmail: bind.accountEmail,
                                              alias: bind.accountAlias,
                                              tier: bind.tier,
                                              price: bind.price,
                                              currency: bind.currency,
                                              paymentCard: bind.paymentCard,
                                              reopenBindingId: bind.id,
                                              preferUsePlatformCredit:
                                                hasPlatAvail,
                                            });
                                          }}
                                          style={styles.reopenMiniBtn}
                                        >
                                          <Text style={styles.reopenMiniText}>
                                            原路重开
                                          </Text>
                                        </Pressable>
                                        <Pressable
                                          hitSlop={5}
                                          onPress={() => {
                                            triggerSelectionHaptic();
                                            setPlatformChannelBindingStatus(
                                              bind.id,
                                              'voided'
                                            );
                                          }}
                                          style={styles.voidBindMiniBtn}
                                        >
                                          <Text style={styles.voidBindMiniText}>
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
                                          style={styles.restoreBindMiniBtn}
                                        >
                                          <Text
                                            style={styles.restoreBindMiniText}
                                          >
                                            恢复
                                          </Text>
                                        </Pressable>
                                        <Pressable
                                          hitSlop={5}
                                          onPress={() => {
                                            triggerSelectionHaptic();
                                            deletePlatformChannelBinding(
                                              bind.id
                                            );
                                          }}
                                          style={styles.delBindMiniBtn}
                                        >
                                          <Text style={styles.delBindMiniText}>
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
                      </View>
                    )}

                  {/* 轨道二：客户/客户群续费与剩余时间 */}
                  <View style={styles.sectionBox}>
                    <View style={styles.sectionTitleRow}>
                      <Ionicons
                        name="people-outline"
                        size={14}
                        color={THEME.textSecondary}
                      />
                      <Text style={styles.sectionTitle}>
                        客户服务状态 ({visibleCustomers.length})
                      </Text>
                    </View>

                    {visibleCustomers.length === 0 ? (
                      <Text style={styles.emptyHint}>暂无匹配的客户记录</Text>
                    ) : (
                      <View style={styles.rowsGap}>
                        {visibleCustomers.map(
                          ({ customer, account, service, effectiveExpiry }) => {
                            const cSt = getRenewalStatus(effectiveExpiry);
                            const svcMeta = SERVICE_CATALOG[service.type];
                            const bound = isAccountBoundService(service.type);
                            const usedInfo = bound
                              ? getCustomerUsedTimeInfo(customer.startDate)
                              : null;
                            const idSummary =
                              getCustomerIdentitySummary(customer);

                            const subParts: string[] = [];
                            if (bound) {
                              subParts.push(`随号 ${effectiveExpiry}`);
                              if (usedInfo) subParts.push(usedInfo.label);
                            } else {
                              subParts.push(`到期 ${customer.renewalDate}`);
                            }
                            subParts.push(
                              `归属 ${account.alias || account.accountEmail.split('@')[0]}`
                            );
                            if (idSummary) subParts.push(idSummary);

                            return (
                              <Pressable
                                key={customer.id}
                                onPress={() => {
                                  triggerSelectionHaptic();
                                  onEditCustomer(account, service, customer);
                                }}
                                style={styles.timelineRow}
                              >
                                <View style={styles.rowTopLine}>
                                  <View style={styles.rowTitleLine}>
                                    <Ionicons
                                      name="person-outline"
                                      size={12.5}
                                      color={svcMeta.badgeColor}
                                    />
                                    <Text
                                      numberOfLines={1}
                                      style={styles.rowMainText}
                                    >
                                      {getCustomerDisplayName(customer)}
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

                                  <View style={styles.rowTopRight}>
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
                                  </View>
                                </View>

                                <View style={styles.rowBottomLine}>
                                  <Text
                                    numberOfLines={1}
                                    style={styles.rowSubText}
                                  >
                                    {subParts.join(' · ')}
                                  </Text>

                                  <View style={styles.rowActionBtns}>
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
                                      style={styles.plusOneBtn}
                                    >
                                      <Text style={styles.plusOneText}>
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
                                      style={styles.transferMiniBtn}
                                    >
                                      <Text style={styles.transferMiniText}>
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
                                      style={styles.offboardMiniBtn}
                                    >
                                      <Text style={styles.offboardMiniText}>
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
    minWidth: 0,
  },
  groupLogoBadge: {
    width: 24,
    height: 24,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  groupBadgeLogo: {
    width: 15,
    height: 15,
    borderRadius: 3.5,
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
    flexShrink: 0,
  },
  headerDeletePlatBtn: {
    width: 26,
    height: 26,
    borderRadius: 7,
    backgroundColor: '#FFF1F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  urgentSummaryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    backgroundColor: '#FFF1F2',
    paddingHorizontal: 7.5,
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
  },
  matrixHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  openedIconsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
    flex: 1,
  },
  platActionBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  deletePlatformChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    paddingHorizontal: 8,
    paddingVertical: 4.5,
    borderRadius: 8,
  },
  deletePlatformChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.danger,
  },
  matrixTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  openedMiniBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 5.5,
    paddingVertical: 3.5,
    borderRadius: 7,
  },
  openedMiniLogo: {
    width: 14.5,
    height: 14.5,
    borderRadius: 3,
  },
  openedMiniText: {
    fontSize: 10,
    fontWeight: '800',
    color: THEME.textPrimary,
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
    paddingVertical: 2,
  },
  rowsGap: {
    gap: 6,
  },
  timelineRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 8.5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 5,
  },
  rowTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    minWidth: 0,
  },
  rowChannelLogo: {
    width: 14.5,
    height: 14.5,
    borderRadius: 3.5,
    flexShrink: 0,
  },
  rowMainText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  rowTierPill: {
    fontSize: 10,
    fontWeight: '700',
    color: '#334155',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 5,
    flexShrink: 0,
  },
  miniSvcTag: {
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 5,
    flexShrink: 0,
  },
  miniSvcTagText: {
    fontSize: 10,
    fontWeight: '700',
  },
  rowTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  rowBottomLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  rowSubText: {
    fontSize: 11,
    color: THEME.textMuted,
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 130,
  },
  rowActionBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
    marginLeft: 'auto',
  },
  rowPriceText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  statusChip: {
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  statusChipText: {
    fontSize: 10,
    fontWeight: '700',
  },
  miniAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6.5,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexShrink: 0,
  },
  miniAddBtnText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  plusOneBtn: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 6,
    paddingVertical: 3.5,
    borderRadius: 6,
  },
  plusOneText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#4F46E5',
  },
  accResubMiniBtn: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  accResubMiniText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#4338CA',
  },
  accExitMiniBtn: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  accExitMiniText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#B45309',
  },
  transferMiniBtn: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  transferMiniText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#334155',
  },
  headerBalanceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  headerBalanceText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#065F46',
  },
  platBalanceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#6EE7B7',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  platBalanceLeft: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  platBalanceTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  platBalanceTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#065F46',
  },
  platBalanceSub: {
    fontSize: 10.5,
    color: '#047857',
    fontWeight: '600',
  },
  platBalanceActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 4.5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  platBalanceActionText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#065F46',
  },
  balancePoolChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 7.5,
    paddingVertical: 4.5,
    borderRadius: 8,
  },
  balancePoolChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#065F46',
  },
  offboardMiniBtn: {
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  offboardMiniText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#0F766E',
  },
  voidedBindingRow: {
    backgroundColor: '#F8FAFC',
    borderStyle: 'dashed',
  },
  voidedMainText: {
    color: '#94A3B8',
    textDecorationLine: 'line-through',
  },
  bindActivePill: {
    backgroundColor: '#FEF3C7',
  },
  bindVoidPill: {
    backgroundColor: '#F1F5F9',
  },
  reopenMiniBtn: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    paddingHorizontal: 6.5,
    paddingVertical: 3,
    borderRadius: 6,
  },
  reopenMiniText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#4F46E5',
  },
  voidBindMiniBtn: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  voidBindMiniText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#B45309',
  },
  restoreBindMiniBtn: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  restoreBindMiniText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#475569',
  },
  delBindMiniBtn: {
    backgroundColor: '#FFF1F2',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  delBindMiniText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: THEME.danger,
  },
});
