import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountEditorModal } from '../components/AccountEditorModal';
import { AccountPerspectiveList } from '../components/AccountPerspectiveList';
import { triggerSelectionHaptic } from '../components/AnimatedPrimitives';
import { CloudAccountModal } from '../components/CloudAccountModal';
import { CustomerEditorModal } from '../components/CustomerEditorModal';
import { ExchangeRateModal } from '../components/ExchangeRateModal';
import { GroupedPerspectiveList } from '../components/GroupedPerspectiveList';
import { PerspectiveFilterBar } from '../components/PerspectiveFilterBar';
import { TopLinkedDashboard } from '../components/TopLinkedDashboard';
import { THEME } from '../constants/catalog';
import { FocusedContextInfo, useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountPresetDraft,
  AccountServiceSlot,
  AIAccount,
  CustomerSubscription,
} from '../types/models';
import { getRenewalStatus } from '../utils/formatters';

export const WorkbenchScreen: React.FC = () => {
  const {
    isReady,
    accounts,
    productFilter,
    perspective,
    urgencyFilter,
    focusedGroup,
    setFocusedGroup,
    cloudSession,
  } = useWorkbench();

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AIAccount | null>(null);
  const [presetAccountDraft, setPresetAccountDraft] =
    useState<AccountPresetDraft | null>(null);

  const [customerTarget, setCustomerTarget] = useState<{
    account: AIAccount;
    service: AccountServiceSlot;
    customer?: CustomerSubscription;
  } | null>(null);

  const [cloudModalOpen, setCloudModalOpen] = useState(false);
  const [rateModalOpen, setRateModalOpen] = useState(false);

  const visibleAccounts = useMemo(() => {
    let base =
      productFilter === 'all'
        ? accounts
        : accounts.filter((a) => a.product === productFilter);

    if (urgencyFilter === 'urgent_account') {
      base = base.filter((a) => getRenewalStatus(a.renewalDate).isUrgent);
    } else if (urgencyFilter === 'urgent_customer') {
      base = base.filter((a) =>
        a.services.some((s) =>
          s.customers.some((c) => getRenewalStatus(c.renewalDate).isUrgent)
        )
      );
    }

    return [...base].sort((a, b) => a.renewalDate.localeCompare(b.renewalDate));
  }, [accounts, productFilter, urgencyFilter]);

  const currentCardIds = useMemo(() => {
    if (perspective === 'by_account') {
      return visibleAccounts.map((a) => a.id);
    }
    if (perspective === 'by_product') {
      const ids: string[] = [];
      if (visibleAccounts.some((a) => a.product === 'gemini'))
        ids.push('prod_gemini');
      if (visibleAccounts.some((a) => a.product === 'chatgpt'))
        ids.push('prod_chatgpt');
      return ids;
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
    for (const a of visibleAccounts) {
      const norm = (a.platformAccount.trim() || '未命名平台账号').toLowerCase();
      platKeys.add(`plat_${a.platformType}::${norm}`);
    }
    return Array.from(platKeys);
  }, [perspective, visibleAccounts]);

  useEffect(() => {
    if (!isReady) return;
    const nextMap: Record<string, boolean> = {};
    currentCardIds.forEach((id, idx) => {
      nextMap[id] = urgencyFilter !== 'all' ? true : idx < 2;
    });
    setExpandedIds(nextMap);
  }, [isReady, perspective, productFilter, urgencyFilter]); // eslint-disable-line react-hooks/exhaustive-deps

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

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <View style={styles.navBar}>
        <View>
          <Text style={styles.brandTitle}>订阅工作台</Text>
          <Text style={styles.brandSub}>ChatGPT · Gemini 账号与客户续费管理</Text>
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
              size={14}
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
            <Ionicons name="add" size={17} color="#FFFFFF" />
            <Text style={styles.addAccBtnText}>新账号</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <TopLinkedDashboard
          filteredAccounts={visibleAccounts}
          onOpenExchangeRates={() => setRateModalOpen(true)}
        />

        <PerspectiveFilterBar
          allExpanded={allExpanded}
          onToggleExpandAll={handleToggleExpandAll}
        />

        {perspective === 'by_account' ? (
          <AccountPerspectiveList
            accounts={visibleAccounts}
            expandedIds={expandedIds}
            onToggleCard={handleToggleSingleCard}
            onEditAccount={(acc) => {
              setEditingAccount(acc);
              setPresetAccountDraft(null);
              setAccountModalOpen(true);
            }}
            onAddCustomer={(account, service) => {
              setCustomerTarget({ account, service });
            }}
            onEditCustomer={(account, service, customer) => {
              setCustomerTarget({ account, service, customer });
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
            onCreateAccountWithPreset={(preset) => {
              setEditingAccount(null);
              setPresetAccountDraft(preset);
              setAccountModalOpen(true);
            }}
            onAddCustomer={(account, service) => {
              setCustomerTarget({ account, service });
            }}
            onEditCustomer={(account, service, customer) => {
              setCustomerTarget({ account, service, customer });
            }}
          />
        )}
      </ScrollView>

      <AccountEditorModal
        visible={accountModalOpen}
        editingAccount={editingAccount}
        presetDraft={presetAccountDraft}
        onClose={() => {
          setAccountModalOpen(false);
          setPresetAccountDraft(null);
        }}
      />

      <CustomerEditorModal
        visible={Boolean(customerTarget)}
        target={customerTarget}
        onClose={() => setCustomerTarget(null)}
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
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 8,
  },
  brandTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: THEME.textPrimary,
    letterSpacing: -0.4,
  },
  brandSub: {
    fontSize: 11.5,
    color: THEME.textMuted,
    marginTop: 1,
  },
  navActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cloudPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    maxWidth: 116,
    paddingHorizontal: 10,
    paddingVertical: 7,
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
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
    flexShrink: 1,
  },
  addAccBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#0F172A',
    paddingHorizontal: 12,
    paddingVertical: 7.5,
    borderRadius: 999,
  },
  addAccBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 2,
    paddingBottom: 38,
  },
});
