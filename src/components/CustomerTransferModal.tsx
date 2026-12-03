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
  formatMoney,
  getEffectiveCustomerRenewalDate,
  isAccountBoundService,
  parseDateString,
  toDateString,
} from '../utils/formatters';
import { isServiceCycleAlreadySold } from '../utils/vacancyHelper';
import { triggerImpactHaptic } from './AnimatedPrimitives';
import { DropdownOption, DropdownSelect } from './DropdownSelect';
import { SwipeableBottomSheet } from './SwipeableBottomSheet';

export interface CustomerTransferTarget {
  account: AIAccount;
  service: AccountServiceSlot;
  customer: CustomerSubscription;
}

interface CustomerTransferModalProps {
  visible: boolean;
  target: CustomerTransferTarget | null;
  onClose: () => void;
}

export const CustomerTransferModal: React.FC<CustomerTransferModalProps> = ({
  visible,
  target,
  onClose,
}) => {
  const { accounts, transferCustomer, currencySettings } = useWorkbench();
  const [targetAccountId, setTargetAccountId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const candidateAccounts = useMemo(() => {
    if (!target) return [];
    const { account, service } = target;
    const todayStr = toDateString(new Date());

    const sameProduct = accounts.filter(
      (a) => a.product === account.product && a.id !== account.id
    );

    return [...sameProduct].sort((a, b) => {
      const svcA = a.services.find((s) => s.type === service.type);
      const svcB = b.services.find((s) => s.type === service.type);

      const getAvailRank = (svc?: AccountServiceSlot) => {
        if (!svc) return 0;
        if (svc.type === 'antigravity_family') {
          const free = (svc.carSize ?? 5) - svc.customers.length;
          return free > 0 ? 2 : 0;
        }
        if (isAccountBoundService(svc.type)) {
          const sold = isServiceCycleAlreadySold(svc, todayStr);
          return svc.customers.length === 0 && !sold ? 2 : 1;
        }
        return 2;
      };

      const rankDiff = getAvailRank(svcB) - getAvailRank(svcA);
      if (rankDiff !== 0) return rankDiff;

      return (
        parseDateString(b.renewalDate).getTime() -
        parseDateString(a.renewalDate).getTime()
      );
    });
  }, [accounts, target]);

  useEffect(() => {
    if (!visible || !target) return;
    setErrorMsg('');
    setTargetAccountId(candidateAccounts[0]?.id ?? '');
  }, [visible, target, candidateAccounts]);

  const dropdownOptions = useMemo<DropdownOption<string>[]>(() => {
    if (!target) return [];
    const todayStr = toDateString(new Date());
    return candidateAccounts.map((acc) => {
      const chMeta = getChannelMeta(acc.subscriptionChannel, acc.product);
      const platMeta = PLATFORM_CATALOG[acc.platformType];
      const matchedSvc = acc.services.find(
        (s) => s.type === target.service.type
      );

      let badgeText = '可移入';
      let badgeBg = '#ECFDF5';
      let badgeColor = '#059669';

      if (matchedSvc) {
        if (matchedSvc.type === 'antigravity_family') {
          const cap = matchedSvc.carSize ?? 5;
          const occ = matchedSvc.customers.length;
          const free = cap - occ;
          if (free > 0) {
            badgeText = `空${free}席 (${occ}/${cap})`;
            badgeBg = '#ECFDF5';
            badgeColor = '#059669';
          } else {
            badgeText = `已满 ${occ}/${cap}席`;
            badgeBg = '#FEF3C7';
            badgeColor = '#B45309';
          }
        } else if (isAccountBoundService(matchedSvc.type)) {
          const occ = matchedSvc.customers.length;
          const sold = isServiceCycleAlreadySold(matchedSvc, todayStr);
          if (occ === 0 && !sold) {
            badgeText = '空闲槽位';
          } else {
            badgeText = `已有${occ}客`;
            badgeBg = '#EEF2FF';
            badgeColor = '#4F46E5';
          }
        } else {
          badgeText = `在车${matchedSvc.customers.length}客`;
          badgeBg = '#EEF2FF';
          badgeColor = '#4F46E5';
        }
      }

      return {
        value: acc.id,
        label: acc.alias || acc.accountEmail,
        subtitle: `${acc.alias ? `${acc.accountEmail} · ` : ''}续费 ${acc.renewalDate} · ${platMeta.shortLabel}`,
        searchKeywords: `${acc.alias ?? ''} ${acc.accountEmail} ${acc.platformAccount}`,
        logo: chMeta.logo,
        badgeText,
        badgeBg,
        badgeColor,
      };
    });
  }, [candidateAccounts, target]);

  if (!target) return null;

  const { account, service, customer } = target;
  const prodMeta = PRODUCT_CATALOG[account.product];
  const svcMeta = SERVICE_CATALOG[service.type];
  const custName = getCustomerDisplayName(customer);
  const idSummary = getCustomerIdentitySummary(customer);
  const bound = isAccountBoundService(service.type);
  const currentEffExpiry = getEffectiveCustomerRenewalDate(
    customer,
    service.type,
    account.renewalDate
  );

  const selectedTargetAcc =
    candidateAccounts.find((a) => a.id === targetAccountId) ?? null;

  const handleConfirmTransfer = async () => {
    if (!selectedTargetAcc) {
      setErrorMsg('请选择要移入的目标 AI 账号');
      return;
    }
    triggerImpactHaptic();
    await transferCustomer({
      sourceAccountId: account.id,
      sourceServiceId: service.id,
      customerId: customer.id,
      targetAccountId: selectedTargetAcc.id,
    });
    onClose();
  };

  return (
    <SwipeableBottomSheet
      visible={visible}
      onClose={onClose}
      maxHeightPct="84%"
      header={
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              <Ionicons
                name="swap-horizontal-outline"
                size={19}
                color="#4F46E5"
              />
              <Text style={styles.title}>客户平移换车</Text>
            </View>
            <Text numberOfLines={1} style={styles.subtitle}>
              {custName} · {prodMeta.name} {svcMeta.name}
            </Text>
          </View>
          <Pressable onPress={onClose} hitSlop={8}>
            <Ionicons name="close-circle" size={24} color={THEME.textMuted} />
          </Pressable>
        </View>
      }
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.sourceCard}>
          <View style={styles.sourceTopRow}>
            <View style={styles.custBadgeRow}>
              <Image
                source={prodMeta.logo}
                style={styles.miniLogo}
                resizeMode="contain"
              />
              <Text numberOfLines={1} style={styles.custNameText}>
                {custName}
              </Text>
              <View
                style={[
                  styles.svcTag,
                  { backgroundColor: svcMeta.badgeBg },
                ]}
              >
                <Text
                  style={[styles.svcTagText, { color: svcMeta.badgeColor }]}
                >
                  {svcMeta.shortName}
                </Text>
              </View>
            </View>
            <Text style={styles.priceText}>
              {formatMoney(customer.price, customer.currency, currencySettings)}
            </Text>
          </View>
          {idSummary ? (
            <Text numberOfLines={1} style={styles.subMetaText}>
              {idSummary}
            </Text>
          ) : null}
          <Text numberOfLines={1} style={styles.subMetaText}>
            当前所在：{account.alias || account.accountEmail} · 到期{' '}
            {currentEffExpiry}
          </Text>
        </View>

        {candidateAccounts.length === 0 ? (
          <View style={styles.emptyNoticeBox}>
            <Ionicons
              name="information-circle-outline"
              size={22}
              color="#B45309"
            />
            <Text style={styles.emptyNoticeTitle}>
              暂无其他可移入的 {prodMeta.name} 账号
            </Text>
            <Text style={styles.emptyNoticeDesc}>
              请先点击右上角「+ 新账号」创建另一个 {prodMeta.name} 账号，再执行客户平移换车。
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                选择平移目标 {prodMeta.name} 账号（优先展示空席位账号）*
              </Text>
              <DropdownSelect<string>
                searchable
                searchPlaceholder="搜索目标账号邮箱 / 别名 / 平台号..."
                value={targetAccountId}
                options={dropdownOptions}
                menuTitle={`选择移入的 ${prodMeta.name} 账号`}
                minMenuWidth={295}
                accentColor="#4F46E5"
                onChange={(val) => {
                  setTargetAccountId(val);
                  setErrorMsg('');
                }}
              />
            </View>

            {selectedTargetAcc && (
              <View style={styles.previewCard}>
                <View style={styles.routeCompareRow}>
                  <View style={styles.routeCol}>
                    <Text style={styles.routeColLabel}>移出原账号</Text>
                    <Text numberOfLines={1} style={styles.routeOldVal}>
                      {account.alias || account.accountEmail}
                    </Text>
                  </View>
                  <Ionicons name="arrow-forward" size={16} color="#4F46E5" />
                  <View style={[styles.routeCol, { alignItems: 'flex-end' }]}>
                    <Text style={styles.routeColLabel}>移入新账号</Text>
                    <Text numberOfLines={1} style={styles.routeNewVal}>
                      {selectedTargetAcc.alias ||
                        selectedTargetAcc.accountEmail}
                    </Text>
                  </View>
                </View>

                <View style={styles.divider} />

                <View style={styles.kvLine}>
                  <Text style={styles.kvKey}>移入槽位</Text>
                  <Text style={styles.kvVal}>
                    {prodMeta.name} · {svcMeta.name}
                  </Text>
                </View>

                <View style={styles.kvLine}>
                  <Text style={styles.kvKey}>服务到期时间</Text>
                  <Text style={styles.kvVal}>
                    {bound
                      ? `随新号同步为 ${selectedTargetAcc.renewalDate}`
                      : `保持 ${customer.renewalDate} 不变`}
                  </Text>
                </View>

                <View style={styles.kvLine}>
                  <Text style={styles.kvKey}>账本与档案</Text>
                  <Text style={styles.kvValGreen}>
                    不重复记账 · 原服务中账单自动同步新号
                  </Text>
                </View>
              </View>
            )}

            {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

            <Pressable
              onPress={handleConfirmTransfer}
              style={styles.confirmBtn}
            >
              <Ionicons
                name="swap-horizontal-outline"
                size={18}
                color="#FFFFFF"
              />
              <Text style={styles.confirmBtnText}>
                确认平移至「
                {selectedTargetAcc
                  ? selectedTargetAcc.alias || selectedTargetAcc.accountEmail
                  : '目标账号'}
                」
              </Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </SwipeableBottomSheet>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: THEME.textSecondary,
    marginTop: 2,
  },
  body: {
    paddingVertical: 14,
    gap: 13,
  },
  sourceCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 5,
  },
  sourceTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  custBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  miniLogo: {
    width: 16,
    height: 16,
    borderRadius: 4,
  },
  custNameText: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  svcTag: {
    paddingHorizontal: 6.5,
    paddingVertical: 2,
    borderRadius: 6,
  },
  svcTagText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  priceText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#059669',
  },
  subMetaText: {
    fontSize: 11.5,
    color: THEME.textSecondary,
  },
  emptyNoticeBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#FDE68A',
    alignItems: 'center',
    gap: 6,
  },
  emptyNoticeTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#92400E',
  },
  emptyNoticeDesc: {
    fontSize: 12,
    color: '#B45309',
    textAlign: 'center',
    lineHeight: 18,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  previewCard: {
    backgroundColor: '#EEF2FF',
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    gap: 8,
  },
  routeCompareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  routeCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  routeColLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#6366F1',
  },
  routeOldVal: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  routeNewVal: {
    fontSize: 13,
    fontWeight: '800',
    color: '#3730A3',
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(79, 70, 229, 0.14)',
    marginVertical: 2,
  },
  kvLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  kvKey: {
    fontSize: 12,
    color: '#4338CA',
    fontWeight: '600',
  },
  kvVal: {
    fontSize: 12.5,
    color: THEME.textPrimary,
    fontWeight: '700',
  },
  kvValGreen: {
    fontSize: 12,
    color: '#059669',
    fontWeight: '800',
  },
  errorText: {
    color: THEME.danger,
    backgroundColor: THEME.dangerSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    fontSize: 12.5,
    fontWeight: '600',
  },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#4F46E5',
    borderRadius: 13,
    paddingVertical: 13.5,
    paddingHorizontal: 12,
    marginTop: 2,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
  },
});
