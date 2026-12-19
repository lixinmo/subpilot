import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { AccountEditorModal } from '../components/AccountEditorModal';
import { AccountOffboardModal } from '../components/AccountOffboardModal';
import { AccountPerspectiveList } from '../components/AccountPerspectiveList';
import {
  AccountRenewModal,
  AccountRenewTarget,
} from '../components/AccountRenewModal';
import { AccountResubscribeModal } from '../components/AccountResubscribeModal';
import { triggerSelectionHaptic } from '../components/AnimatedPrimitives';
import { CloudAccountModal } from '../components/CloudAccountModal';
import {
  CustomerEditorModal,
  CustomerEditorTarget,
} from '../components/CustomerEditorModal';
import {
  CustomerOffboardModal,
  CustomerOffboardTarget,
} from '../components/CustomerOffboardModal';
import {
  CustomerTransferModal,
  CustomerTransferTarget,
} from '../components/CustomerTransferModal';
import { ExchangeRateModal } from '../components/ExchangeRateModal';
import { GroupedPerspectiveList } from '../components/GroupedPerspectiveList';
import { PerspectiveFilterBar } from '../components/PerspectiveFilterBar';
import {
  PlatformBalanceModal,
  PlatformBalanceTarget,
} from '../components/PlatformBalanceModal';
import {
  PlatformDeleteModal,
  PlatformDeleteTarget,
} from '../components/PlatformDeleteModal';
import { TopLinkedDashboard } from '../components/TopLinkedDashboard';
import {
  buildPlatformRenewalBuckets,
  UrgentPlatformRenewalList,
} from '../components/UrgentPlatformRenewalList';
import {
  buildUrgentCustomerAccountClusters,
  buildUrgentCustomerServiceClusters,
  collectUrgentCustomerItems,
  UrgentTimelineList,
} from '../components/UrgentTimelineList';
import { IoniconName, THEME } from '../constants/catalog';
import { FocusedContextInfo, useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountPresetDraft,
  AIAccount,
  MainTabId,
} from '../types/models';
import { parseDateString } from '../utils/formatters';
import { analyzeAccountVacancies } from '../utils/vacancyHelper';
import { CustomersScreen } from './CustomersScreen';
import { LedgerScreen } from './LedgerScreen';
import { VacancyScreen } from './VacancyScreen';

const TAB_META: Record<
  MainTabId,
  {
    title: string;
    subtitle: string;
    tabLabel: string;
    icon: IoniconName;
    activeIcon: IoniconName;
  }
> = {
  workbench: {
    title: '订阅工作台',
    subtitle: '续费日程与服务管理',
    tabLabel: '工作台',
    icon: 'layers-outline',
    activeIcon: 'layers',
  },
  vacancies: {
    title: '待售空位提醒',
    subtitle: '未售倒计时与空缺席位',
    tabLabel: '空位提醒',
    icon: 'megaphone-outline',
    activeIcon: 'megaphone',
  },
  customers: {
    title: '客户档案库',
    subtitle: '同客归并 · 维系与冲突核对',
    tabLabel: '客户档案',
    icon: 'people-outline',
    activeIcon: 'people',
  },
  ledger: {
    title: '收支总账本',
    subtitle: '总账 · 收支与退费流水',
    tabLabel: '收支账本',
    icon: 'receipt-outline',
    activeIcon: 'receipt',
  },
};

export const WorkbenchScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const {
    isReady,
    activeTab,
    setActiveTab,
    accounts,
    customerConflictScan,
    platformSummaries,
    productFilter,
    perspective,
    urgencyFilter,
    urgentAccountPerspective,
    urgentCustomerView,
    focusedGroup,
    setFocusedGroup,
    cloudSession,
    getAvailablePlatformCredit,
    quickRenewAccount,
  } = useWorkbench();

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AIAccount | null>(null);
  const [presetAccountDraft, setPresetAccountDraft] =
    useState<AccountPresetDraft | null>(null);

  const [accountOffboardTarget, setAccountOffboardTarget] =
    useState<AIAccount | null>(null);
  const [accountResubscribeTarget, setAccountResubscribeTarget] =
    useState<AIAccount | null>(null);
  const [accountRenewTarget, setAccountRenewTarget] =
    useState<AccountRenewTarget | null>(null);
  const [platformBalanceTarget, setPlatformBalanceTarget] =
    useState<PlatformBalanceTarget | null>(null);

  const [customerTarget, setCustomerTarget] =
    useState<CustomerEditorTarget | null>(null);

  const [transferTarget, setTransferTarget] =
    useState<CustomerTransferTarget | null>(null);

  const [offboardTarget, setOffboardTarget] =
    useState<CustomerOffboardTarget | null>(null);

  const [platformDeleteTarget, setPlatformDeleteTarget] =
    useState<PlatformDeleteTarget | null>(null);

  const [cloudModalOpen, setCloudModalOpen] = useState(false);
  const [rateModalOpen, setRateModalOpen] = useState(false);

  const handleRenewAccountWithCheck = (acc: AIAccount) => {
    const avail = acc.platformAccount.trim()
      ? getAvailablePlatformCredit(
          acc.platformType,
          acc.platformAccount,
          acc.currency
        )
      : 0;
    if (avail > 0) {
      setAccountRenewTarget({ account: acc, preferUsePlatformCredit: false });
    } else {
      quickRenewAccount(acc.id, 1);
    }
  };

  const visibleAccounts = useMemo(() => {
    const base =
      productFilter === 'all'
        ? accounts
        : accounts.filter((a) => a.product === productFilter);

    return [...base].sort((a, b) => {
      const diff =
        parseDateString(a.renewalDate).getTime() -
        parseDateString(b.renewalDate).getTime();
      if (diff !== 0) return diff;
      return (a.alias || a.accountEmail).localeCompare(
        b.alias || b.accountEmail
      );
    });
  }, [accounts, productFilter]);

  const currentCardIds = useMemo(() => {
    if (urgencyFilter === 'urgent_account') {
      if (urgentAccountPerspective === 'by_account') {
        return visibleAccounts.map((a) => a.id);
      }
      return buildPlatformRenewalBuckets(visibleAccounts).map((b) => b.id);
    }

    if (urgencyFilter === 'urgent_customer') {
      if (urgentCustomerView === 'by_expiry') {
        return [];
      }
      const urgentItems = collectUrgentCustomerItems(accounts, productFilter);
      if (urgentCustomerView === 'by_account') {
        return buildUrgentCustomerAccountClusters(urgentItems).map((c) => c.id);
      }
      return buildUrgentCustomerServiceClusters(urgentItems).map((c) => c.id);
    }

    if (perspective === 'by_account') {
      return visibleAccounts.map((a) => a.id);
    }
    if (perspective === 'by_service') {
      const types = new Set<string>();
      for (const a of visibleAccounts) {
        for (const s of a.services) {
          types.add(`svc_${s.type}`);
        }
      }
      return Array.from(types);
    }
    const platKeys = new Set<string>();
    if (productFilter === 'all' && urgencyFilter === 'all') {
      for (const ps of platformSummaries) {
        platKeys.add(`plat_${ps.key}`);
      }
    }
    for (const a of visibleAccounts) {
      const norm = (a.platformAccount.trim() || '__unbound__').toLowerCase();
      platKeys.add(`plat_${a.platformType}::${norm}`);
    }
    return Array.from(platKeys);
  }, [
    urgencyFilter,
    urgentAccountPerspective,
    urgentCustomerView,
    accounts,
    perspective,
    visibleAccounts,
    platformSummaries,
    productFilter,
  ]);

  useEffect(() => {
    if (!isReady) return;
    const nextMap: Record<string, boolean> = {};
    currentCardIds.forEach((id, idx) => {
      if (urgencyFilter === 'urgent_account') {
        nextMap[id] = false;
      } else if (urgencyFilter === 'urgent_customer') {
        nextMap[id] = true;
      } else {
        nextMap[id] = idx < 2;
      }
    });
    setExpandedIds(nextMap);
  }, [
    isReady,
    perspective,
    productFilter,
    urgencyFilter,
    urgentAccountPerspective,
    urgentCustomerView,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  // 底部导航角标：工作台不显示待续费角标；客户档案仅在存在资料冲突时显示冲突数；空位提醒保留重点未售数
  const navBadges = useMemo(() => {
    const { strongVacancies } = analyzeAccountVacancies(accounts, 'all');

    return {
      workbench: 0,
      vacancies: strongVacancies.length,
      customers: customerConflictScan.conflicts.length,
      ledger: 0,
    };
  }, [accounts, customerConflictScan.conflicts.length]);

  const allExpanded =
    currentCardIds.length > 0 && currentCardIds.every((id) => expandedIds[id]);

  const handleToggleExpandAll = () => {
    const targetState = !allExpanded;
    const next: Record<string, boolean> = {};
    for (const id of currentCardIds) {
      next[id] = targetState;
    }
    setExpandedIds(next);
    if (!targetState) {
      setFocusedGroup(null);
    }
  };

  const handleToggleSingleCard = (
    id: string,
    focusInfo: FocusedContextInfo
  ) => {
    setExpandedIds((prev) => {
      const willExpand = !prev[id];
      if (willExpand) {
        setFocusedGroup(focusInfo);
      } else if (focusedGroup?.id === id) {
        setFocusedGroup(null);
      }
      return { ...prev, [id]: willExpand };
    });
  };

  if (!isReady) {
    return (
      <SafeAreaView style={styles.loadingWrap}>
        <ActivityIndicator size="small" color="#4F46E5" />
      </SafeAreaView>
    );
  }

  const activeHeaderMeta = TAB_META[activeTab];

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      {/* 顶部全局导航栏 */}
      <View style={styles.navBar}>
        <View style={styles.brandLeft}>
          <View style={styles.brandIconBox}>
            <Ionicons
              name={activeHeaderMeta.activeIcon}
              size={17}
              color="#FFFFFF"
            />
          </View>
          <View style={styles.brandTextCol}>
            <Text numberOfLines={1} style={styles.brandTitle}>
              {activeHeaderMeta.title}
            </Text>
            <Text numberOfLines={1} style={styles.brandSub}>
              {activeHeaderMeta.subtitle}
            </Text>
          </View>
        </View>

        <View style={styles.navActions}>
          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              setCloudModalOpen(true);
            }}
            style={[
              styles.cloudPill,
              cloudSession && styles.cloudPillLogged,
            ]}
          >
            <Ionicons
              name={cloudSession ? 'cloud-done' : 'cloud-offline-outline'}
              size={13.5}
              color={cloudSession ? '#4F46E5' : THEME.textSecondary}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.cloudPillText,
                cloudSession && { color: '#4F46E5' },
              ]}
            >
              {cloudSession ? cloudSession.displayName : '本地模式'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              setEditingAccount(null);
              setPresetAccountDraft(null);
              setAccountModalOpen(true);
            }}
            style={styles.addAccBtn}
          >
            <Ionicons name="add-circle" size={15} color="#FFFFFF" />
            <Text style={styles.addAccBtnText}>新账号</Text>
          </Pressable>
        </View>
      </View>

      {/* 主体分屏内容区 */}
      <View style={styles.mainContent}>
        {activeTab === 'workbench' && (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            <TopLinkedDashboard
              filteredAccounts={visibleAccounts}
              onOpenExchangeRates={() => setRateModalOpen(true)}
            />

            {customerConflictScan.conflicts.length > 0 && (
              <Pressable
                onPress={() => setActiveTab('customers')}
                style={styles.workbenchConflictStrip}
              >
                <Ionicons name="warning" size={14} color="#B45309" />
                <Text numberOfLines={1} style={styles.workbenchConflictText}>
                  检测到 {customerConflictScan.conflicts.length}{' '}
                  处本地客户资料与客户档案不一致，点此前往客户档案核对处理
                </Text>
                <Ionicons name="chevron-forward" size={14} color="#B45309" />
              </Pressable>
            )}

            <PerspectiveFilterBar
              allExpanded={allExpanded}
              onToggleExpandAll={handleToggleExpandAll}
            />

            {urgencyFilter === 'urgent_customer' ? (
              <UrgentTimelineList
                accounts={accounts}
                expandedIds={expandedIds}
                onToggleGroup={handleToggleSingleCard}
                onEditAccount={(acc) => {
                  setEditingAccount(acc);
                  setPresetAccountDraft(null);
                  setAccountModalOpen(true);
                }}
                onEditCustomer={(account, service, customer) => {
                  setCustomerTarget({ account, service, customer });
                }}
                onTransferCustomer={(account, service, customer) => {
                  setTransferTarget({ account, service, customer });
                }}
                onOffboardCustomer={(account, service, customer) => {
                  setOffboardTarget({ account, service, customer });
                }}
              />
            ) : urgencyFilter === 'urgent_account' ? (
              urgentAccountPerspective === 'by_account' ? (
                <AccountPerspectiveList
                  accounts={visibleAccounts}
                  expandedIds={expandedIds}
                  onToggleCard={handleToggleSingleCard}
                  onEditAccount={(acc) => {
                    setEditingAccount(acc);
                    setPresetAccountDraft(null);
                    setAccountModalOpen(true);
                  }}
                  onRenewAccountWithCheck={handleRenewAccountWithCheck}
                  onResubscribeAccount={(acc) =>
                    setAccountResubscribeTarget(acc)
                  }
                  onOffboardAccount={(acc) => setAccountOffboardTarget(acc)}
                  onInspectPlatformBalance={(platformType, platformAccount) =>
                    setPlatformBalanceTarget({ platformType, platformAccount })
                  }
                  onAddCustomer={(account, service) => {
                    setCustomerTarget({ account, service });
                  }}
                  onEditCustomer={(account, service, customer) => {
                    setCustomerTarget({ account, service, customer });
                  }}
                  onTransferCustomer={(account, service, customer) => {
                    setTransferTarget({ account, service, customer });
                  }}
                  onOffboardCustomer={(account, service, customer) => {
                    setOffboardTarget({ account, service, customer });
                  }}
                />
              ) : (
                <UrgentPlatformRenewalList
                  accounts={visibleAccounts}
                  expandedIds={expandedIds}
                  onToggleGroup={handleToggleSingleCard}
                  onEditAccount={(acc) => {
                    setEditingAccount(acc);
                    setPresetAccountDraft(null);
                    setAccountModalOpen(true);
                  }}
                  onRenewAccountWithCheck={handleRenewAccountWithCheck}
                  onResubscribeAccount={(acc) =>
                    setAccountResubscribeTarget(acc)
                  }
                  onOffboardAccount={(acc) => setAccountOffboardTarget(acc)}
                  onInspectPlatformBalance={(platformType, platformAccount) =>
                    setPlatformBalanceTarget({ platformType, platformAccount })
                  }
                />
              )
            ) : perspective === 'by_account' ? (
              <AccountPerspectiveList
                accounts={visibleAccounts}
                expandedIds={expandedIds}
                onToggleCard={handleToggleSingleCard}
                onEditAccount={(acc) => {
                  setEditingAccount(acc);
                  setPresetAccountDraft(null);
                  setAccountModalOpen(true);
                }}
                onRenewAccountWithCheck={handleRenewAccountWithCheck}
                onResubscribeAccount={(acc) => setAccountResubscribeTarget(acc)}
                onOffboardAccount={(acc) => setAccountOffboardTarget(acc)}
                onReopenFromBinding={(preset) => {
                  setEditingAccount(null);
                  setPresetAccountDraft(preset);
                  setAccountModalOpen(true);
                }}
                onInspectPlatformBalance={(platformType, platformAccount) =>
                  setPlatformBalanceTarget({ platformType, platformAccount })
                }
                onAddCustomer={(account, service) => {
                  setCustomerTarget({ account, service });
                }}
                onEditCustomer={(account, service, customer) => {
                  setCustomerTarget({ account, service, customer });
                }}
                onTransferCustomer={(account, service, customer) => {
                  setTransferTarget({ account, service, customer });
                }}
                onOffboardCustomer={(account, service, customer) => {
                  setOffboardTarget({ account, service, customer });
                }}
              />
            ) : (
              <GroupedPerspectiveList
                perspective={perspective}
                accounts={visibleAccounts}
                expandedIds={expandedIds}
                onToggleGroup={handleToggleSingleCard}
                onEditAccount={(acc) => {
                  setEditingAccount(acc);
                  setPresetAccountDraft(null);
                  setAccountModalOpen(true);
                }}
                onRenewAccountWithCheck={handleRenewAccountWithCheck}
                onResubscribeAccount={(acc) => setAccountResubscribeTarget(acc)}
                onOffboardAccount={(acc) => setAccountOffboardTarget(acc)}
                onInspectPlatformBalance={(platformType, platformAccount) =>
                  setPlatformBalanceTarget({ platformType, platformAccount })
                }
                onCreateAccountWithPreset={(preset) => {
                  setEditingAccount(null);
                  setPresetAccountDraft(preset);
                  setAccountModalOpen(true);
                }}
                onDeletePlatformAccount={(target) => {
                  setPlatformDeleteTarget(target);
                }}
                onAddCustomer={(account, service) => {
                  setCustomerTarget({ account, service });
                }}
                onEditCustomer={(account, service, customer) => {
                  setCustomerTarget({ account, service, customer });
                }}
                onTransferCustomer={(account, service, customer) => {
                  setTransferTarget({ account, service, customer });
                }}
                onOffboardCustomer={(account, service, customer) => {
                  setOffboardTarget({ account, service, customer });
                }}
              />
            )}
          </ScrollView>
        )}

        {activeTab === 'vacancies' && (
          <VacancyScreen
            onAddCustomer={(account, service) => {
              setCustomerTarget({ account, service });
            }}
            onEditAccount={(acc) => {
              setEditingAccount(acc);
              setPresetAccountDraft(null);
              setAccountModalOpen(true);
            }}
          />
        )}

        {activeTab === 'customers' && (
          <CustomersScreen
            onAddCustomerWithPrefill={(
              account,
              service,
              prefillIdentity,
              prefillArchiveId
            ) => {
              setCustomerTarget({
                account,
                service,
                prefillIdentity,
                prefillArchiveId,
              });
            }}
            onEditCustomer={(account, service, customer) => {
              setCustomerTarget({ account, service, customer });
            }}
            onTransferCustomer={(account, service, customer) => {
              setTransferTarget({ account, service, customer });
            }}
            onOffboardCustomer={(account, service, customer) => {
              setOffboardTarget({ account, service, customer });
            }}
          />
        )}

        {activeTab === 'ledger' && (
          <LedgerScreen
            onOpenExchangeRates={() => setRateModalOpen(true)}
            onInspectAccount={(acc) => {
              setEditingAccount(acc);
              setPresetAccountDraft(null);
              setAccountModalOpen(true);
            }}
            onInspectCustomer={(account, service, customer) => {
              setCustomerTarget({ account, service, customer });
            }}
            onInspectPlatformBalance={(platformType, platformAccount) => {
              setPlatformBalanceTarget({ platformType, platformAccount });
            }}
          />
        )}
      </View>

      {/* 底部四合一导航栏：工作台 / 空位提醒 / 客户档案 / 收支账本 */}
      <View
        style={[
          styles.bottomTabBar,
          {
            paddingBottom:
              insets.bottom > 0
                ? Math.min(insets.bottom, 22)
                : Platform.OS === 'ios'
                ? 14
                : 8,
          },
        ]}
      >
        {(['workbench', 'vacancies', 'customers', 'ledger'] as MainTabId[]).map(
          (tabId) => {
            const meta = TAB_META[tabId];
            const selected = activeTab === tabId;
            const badgeCount = navBadges[tabId];
            return (
              <Pressable
                key={tabId}
                onPress={() => setActiveTab(tabId)}
                style={styles.tabItem}
              >
                <View style={styles.tabIconWrap}>
                  <Ionicons
                    name={selected ? meta.activeIcon : meta.icon}
                    size={21}
                    color={selected ? '#4F46E5' : '#64748B'}
                  />
                  {badgeCount > 0 && (
                    <View
                      style={[
                        styles.tabBadge,
                        tabId === 'vacancies' && styles.tabBadgeAmber,
                      ]}
                    >
                      <Text style={styles.tabBadgeText}>
                        {badgeCount > 99 ? '99+' : badgeCount}
                      </Text>
                    </View>
                  )}
                </View>
                <Text
                  style={[
                    styles.tabLabel,
                    selected && styles.tabLabelActive,
                  ]}
                >
                  {meta.tabLabel}
                </Text>
              </Pressable>
            );
          }
        )}
      </View>

      {/* 全局共享弹窗群（均支持顶部横杠顺滑下拉关闭） */}
      <AccountEditorModal
        visible={accountModalOpen}
        editingAccount={editingAccount}
        presetDraft={presetAccountDraft}
        onClose={() => {
          setAccountModalOpen(false);
          setPresetAccountDraft(null);
        }}
        onRequestDeletePlatformAccount={(target) => {
          setPlatformDeleteTarget(target);
        }}
        onRequestResubscribeAccount={(acc) => {
          setAccountResubscribeTarget(acc);
        }}
        onRequestOffboardAccount={(acc) => {
          setAccountOffboardTarget(acc);
        }}
      />

      <AccountResubscribeModal
        visible={Boolean(accountResubscribeTarget)}
        account={accountResubscribeTarget}
        onClose={() => setAccountResubscribeTarget(null)}
      />

      <AccountOffboardModal
        visible={Boolean(accountOffboardTarget)}
        account={accountOffboardTarget}
        onClose={() => setAccountOffboardTarget(null)}
      />

      <AccountRenewModal
        visible={Boolean(accountRenewTarget)}
        target={accountRenewTarget}
        onClose={() => setAccountRenewTarget(null)}
      />

      <PlatformBalanceModal
        visible={Boolean(platformBalanceTarget)}
        target={platformBalanceTarget}
        onClose={() => setPlatformBalanceTarget(null)}
        onRequestRenewWithCredit={(acc) => {
          setAccountRenewTarget({
            account: acc,
            preferUsePlatformCredit: true,
          });
        }}
        onRequestCreateAccountWithCredit={(preset) => {
          setEditingAccount(null);
          setPresetAccountDraft(preset);
          setAccountModalOpen(true);
        }}
      />

      <CustomerEditorModal
        visible={Boolean(customerTarget)}
        target={customerTarget}
        onClose={() => setCustomerTarget(null)}
        onRequestTransfer={({ account, service, customer }) => {
          setTransferTarget({ account, service, customer });
        }}
        onRequestOffboard={({ account, service, customer }) => {
          setOffboardTarget({ account, service, customer });
        }}
      />

      <CustomerTransferModal
        visible={Boolean(transferTarget)}
        target={transferTarget}
        onClose={() => setTransferTarget(null)}
      />

      <CustomerOffboardModal
        visible={Boolean(offboardTarget)}
        target={offboardTarget}
        onClose={() => setOffboardTarget(null)}
      />

      <PlatformDeleteModal
        target={platformDeleteTarget}
        onClose={() => setPlatformDeleteTarget(null)}
      />

      <CloudAccountModal
        visible={cloudModalOpen}
        onClose={() => setCloudModalOpen(false)}
      />

      <ExchangeRateModal
        visible={rateModalOpen}
        onClose={() => setRateModalOpen(false)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: THEME.bg,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.bg,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 15,
    paddingTop: 6,
    paddingBottom: 9,
    gap: 8,
  },
  brandLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
    elevation: 3,
  },
  brandTextCol: {
    flex: 1,
    minWidth: 0,
  },
  brandTitle: {
    fontSize: 18.5,
    fontWeight: '800',
    color: THEME.textPrimary,
    letterSpacing: -0.4,
  },
  brandSub: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 1,
  },
  navActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  cloudPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: 96,
    paddingHorizontal: 8.5,
    paddingVertical: 6.5,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: THEME.border,
  },
  cloudPillLogged: {
    backgroundColor: '#EEF2FF',
    borderColor: '#C7D2FE',
  },
  cloudPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textSecondary,
    flexShrink: 1,
  },
  addAccBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    backgroundColor: '#0F172A',
    paddingHorizontal: 10.5,
    paddingVertical: 7,
    borderRadius: 999,
    flexShrink: 0,
  },
  addAccBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  mainContent: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 15,
    paddingTop: 2,
    paddingBottom: 24,
  },
  workbenchConflictStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8.5,
    marginTop: 8,
  },
  workbenchConflictText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#92400E',
  },
  bottomTabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 7,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2.5,
  },
  tabIconWrap: {
    position: 'relative',
    paddingHorizontal: 8,
  },
  tabBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: THEME.danger,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  tabBadgeAmber: {
    backgroundColor: '#D97706',
  },
  tabBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
  },
  tabLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#64748B',
  },
  tabLabelActive: {
    color: '#4F46E5',
    fontWeight: '800',
  },
});
