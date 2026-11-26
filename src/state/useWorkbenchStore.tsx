import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { triggerSelectionHaptic } from '../components/AnimatedPrimitives';
import { cloudBackupClient } from '../services/cloudBackupClient';
import {
  DEFAULT_CURRENCY_SETTINGS,
  storageRepository,
} from '../services/storageRepository';
import {
  AIAccount,
  CarSize,
  CloudBackupConfig,
  CloudUserSession,
  CurrencyCode,
  CurrencySettings,
  CustomerSubscription,
  FlowAccessMode,
  PaymentPlatform,
  ProductFilter,
  SubscriptionChannel,
  UrgencyFilter,
  ViewPerspective,
} from '../types/models';
import { addMonthsToDateString, generateId } from '../utils/formatters';

export interface FocusedContextInfo {
  id: string;
  title: string;
  subtitle: string;
  accentColor: string;
  accountCount: number;
  customerCount: number;
  urgentAccountCount: number;
  urgentCustomerCount: number;
}

export interface PlatformAccountSummary {
  platformType: PaymentPlatform;
  platformAccount: string;
  boundChannels: SubscriptionChannel[];
  accountCount: number;
}

interface WorkbenchContextValue {
  isReady: boolean;
  accounts: AIAccount[];
  productFilter: ProductFilter;
  perspective: ViewPerspective;
  urgencyFilter: UrgencyFilter;
  focusedGroup: FocusedContextInfo | null;
  platformSummaries: PlatformAccountSummary[];

  // 多币种与点击切换 RMB 显示
  currencySettings: CurrencySettings;
  toggleDisplayCurrency: () => void;
  updateExchangeRates: (rates: Record<CurrencyCode, number>) => Promise<void>;

  // Cloud & Auth (Optional)
  cloudSession: CloudUserSession | null;
  cloudConfig: CloudBackupConfig;
  syncBusy: boolean;

  // UI Filter & Linkage setters
  setProductFilter: (filter: ProductFilter) => void;
  setPerspective: (perspective: ViewPerspective) => void;
  setUrgencyFilter: (filter: UrgencyFilter) => void;
  setFocusedGroup: (info: FocusedContextInfo | null) => void;

  // Account CRUD
  upsertAccount: (
    draft: Omit<AIAccount, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<void>;
  deleteAccount: (accountId: string) => Promise<void>;
  quickRenewAccount: (accountId: string, months?: number) => Promise<void>;

  // Service config updates
  updateServiceCarSize: (
    accountId: string,
    serviceId: string,
    carSize: CarSize
  ) => Promise<void>;
  updateServiceFlowMode: (
    accountId: string,
    serviceId: string,
    flowMode: FlowAccessMode
  ) => Promise<void>;

  // Customer CRUD
  upsertCustomer: (
    accountId: string,
    serviceId: string,
    customer: Omit<CustomerSubscription, 'id'> & { id?: string }
  ) => Promise<void>;
  deleteCustomer: (
    accountId: string,
    serviceId: string,
    customerId: string
  ) => Promise<void>;
  quickRenewCustomer: (
    accountId: string,
    serviceId: string,
    customerId: string,
    months?: number
  ) => Promise<void>;

  // Cloud & Backup operations
  loginOrRegisterCloud: (params: {
    mode: 'login' | 'register';
    serverBaseUrl: string;
    account: string;
    password: string;
    displayName?: string;
  }) => Promise<void>;
  logoutCloud: () => Promise<void>;
  updateCloudConfig: (next: CloudBackupConfig) => Promise<void>;
  pushCloudBackup: () => Promise<string>;
  pullCloudBackup: () => Promise<void>;
  resetDemoData: () => Promise<void>;
}

const WorkbenchContext = createContext<WorkbenchContextValue | null>(null);

export const WorkbenchProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [isReady, setIsReady] = useState(false);
  const [accounts, setAccounts] = useState<AIAccount[]>([]);
  const [currencySettings, setCurrencySettings] = useState<CurrencySettings>(
    DEFAULT_CURRENCY_SETTINGS
  );
  const [productFilter, setProductFilterState] = useState<ProductFilter>('all');
  const [perspective, setPerspectiveState] =
    useState<ViewPerspective>('by_account');
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyFilter>('all');
  const [focusedGroup, setFocusedGroup] = useState<FocusedContextInfo | null>(
    null
  );

  const [cloudSession, setCloudSession] = useState<CloudUserSession | null>(
    null
  );
  const [cloudConfig, setCloudConfig] = useState<CloudBackupConfig>({
    serverBaseUrl: '',
    autoSyncOnChange: false,
  });
  const [syncBusy, setSyncBusy] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [
        loadedAccounts,
        loadedCurrency,
        loadedSession,
        loadedConfig,
      ] = await Promise.all([
        storageRepository.loadAccounts(),
        storageRepository.loadCurrencySettings(),
        storageRepository.loadCloudSession(),
        storageRepository.loadCloudConfig(),
      ]);
      if (!mounted) return;
      setAccounts(loadedAccounts);
      setCurrencySettings(loadedCurrency);
      setCloudSession(loadedSession);
      setCloudConfig(loadedConfig);
      setIsReady(true);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const toggleDisplayCurrency = useCallback(() => {
    triggerSelectionHaptic();
    setCurrencySettings((prev) => {
      const next: CurrencySettings = {
        ...prev,
        displayInCNY: !prev.displayInCNY,
      };
      storageRepository.saveCurrencySettings(next);
      return next;
    });
  }, []);

  const updateExchangeRates = useCallback(
    async (rates: Record<CurrencyCode, number>) => {
      const next: CurrencySettings = {
        ...currencySettings,
        ratesToCNY: { ...rates, CNY: 1 },
      };
      setCurrencySettings(next);
      await storageRepository.saveCurrencySettings(next);
    },
    [currencySettings]
  );

  const persistAccounts = useCallback(
    async (nextAccounts: AIAccount[]) => {
      setAccounts(nextAccounts);
      await storageRepository.saveAccounts(nextAccounts);
      if (
        cloudSession &&
        cloudConfig.autoSyncOnChange &&
        cloudConfig.serverBaseUrl.trim()
      ) {
        cloudBackupClient
          .pushSnapshot({
            serverBaseUrl: cloudConfig.serverBaseUrl,
            session: cloudSession,
            accounts: nextAccounts,
          })
          .then(({ syncedAt }) => {
            const updated = { ...cloudSession, lastSyncedAt: syncedAt };
            setCloudSession(updated);
            storageRepository.saveCloudSession(updated);
          })
          .catch(() => {});
      }
    },
    [cloudSession, cloudConfig]
  );

  const setProductFilter = useCallback((next: ProductFilter) => {
    setProductFilterState(next);
    setFocusedGroup(null);
  }, []);

  const setPerspective = useCallback((next: ViewPerspective) => {
    setPerspectiveState(next);
    setFocusedGroup(null);
  }, []);

  const upsertAccount: WorkbenchContextValue['upsertAccount'] = useCallback(
    async (draft) => {
      const nowIso = new Date().toISOString();
      if (draft.id) {
        const next = accounts.map((acc) =>
          acc.id === draft.id
            ? {
                ...acc,
                ...draft,
                id: acc.id,
                createdAt: acc.createdAt,
                updatedAt: nowIso,
              }
            : acc
        );
        await persistAccounts(next);
      } else {
        const created: AIAccount = {
          ...draft,
          id: generateId('acc'),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await persistAccounts([created, ...accounts]);
      }
    },
    [accounts, persistAccounts]
  );

  const deleteAccount = useCallback(
    async (accountId: string) => {
      const next = accounts.filter((a) => a.id !== accountId);
      if (focusedGroup?.id === accountId) {
        setFocusedGroup(null);
      }
      await persistAccounts(next);
    },
    [accounts, focusedGroup, persistAccounts]
  );

  const quickRenewAccount = useCallback(
    async (accountId: string, months = 1) => {
      const next = accounts.map((acc) =>
        acc.id === accountId
          ? {
              ...acc,
              renewalDate: addMonthsToDateString(acc.renewalDate, months),
              updatedAt: new Date().toISOString(),
            }
          : acc
      );
      await persistAccounts(next);
    },
    [accounts, persistAccounts]
  );

  const updateServiceCarSize = useCallback(
    async (accountId: string, serviceId: string, carSize: CarSize) => {
      const next = accounts.map((acc) => {
        if (acc.id !== accountId) return acc;
        return {
          ...acc,
          updatedAt: new Date().toISOString(),
          services: acc.services.map((svc) =>
            svc.id === serviceId ? { ...svc, carSize } : svc
          ),
        };
      });
      await persistAccounts(next);
    },
    [accounts, persistAccounts]
  );

  const updateServiceFlowMode = useCallback(
    async (accountId: string, serviceId: string, flowMode: FlowAccessMode) => {
      const next = accounts.map((acc) => {
        if (acc.id !== accountId) return acc;
        return {
          ...acc,
          updatedAt: new Date().toISOString(),
          services: acc.services.map((svc) =>
            svc.id === serviceId ? { ...svc, flowMode } : svc
          ),
        };
      });
      await persistAccounts(next);
    },
    [accounts, persistAccounts]
  );

  const upsertCustomer: WorkbenchContextValue['upsertCustomer'] = useCallback(
    async (accountId, serviceId, customerDraft) => {
      const next = accounts.map((acc) => {
        if (acc.id !== accountId) return acc;
        return {
          ...acc,
          updatedAt: new Date().toISOString(),
          services: acc.services.map((svc) => {
            if (svc.id !== serviceId) return svc;
            if (customerDraft.id) {
              return {
                ...svc,
                customers: svc.customers.map((c) =>
                  c.id === customerDraft.id
                    ? { ...customerDraft, id: c.id }
                    : c
                ),
              };
            }
            const created: CustomerSubscription = {
              ...customerDraft,
              id: generateId('cust'),
            };
            return {
              ...svc,
              customers: [...svc.customers, created],
            };
          }),
        };
      });
      await persistAccounts(next);
    },
    [accounts, persistAccounts]
  );

  const deleteCustomer = useCallback(
    async (accountId: string, serviceId: string, customerId: string) => {
      const next = accounts.map((acc) => {
        if (acc.id !== accountId) return acc;
        return {
          ...acc,
          updatedAt: new Date().toISOString(),
          services: acc.services.map((svc) =>
            svc.id === serviceId
              ? {
                  ...svc,
                  customers: svc.customers.filter((c) => c.id !== customerId),
                }
              : svc
          ),
        };
      });
      await persistAccounts(next);
    },
    [accounts, persistAccounts]
  );

  const quickRenewCustomer = useCallback(
    async (
      accountId: string,
      serviceId: string,
      customerId: string,
      months = 1
    ) => {
      const next = accounts.map((acc) => {
        if (acc.id !== accountId) return acc;
        return {
          ...acc,
          updatedAt: new Date().toISOString(),
          services: acc.services.map((svc) =>
            svc.id === serviceId
              ? {
                  ...svc,
                  customers: svc.customers.map((c) =>
                    c.id === customerId
                      ? {
                          ...c,
                          renewalDate: addMonthsToDateString(
                            c.renewalDate,
                            months
                          ),
                        }
                      : c
                  ),
                }
              : svc
          ),
        };
      });
      await persistAccounts(next);
    },
    [accounts, persistAccounts]
  );

  const loginOrRegisterCloud: WorkbenchContextValue['loginOrRegisterCloud'] =
    useCallback(
      async (params) => {
        setSyncBusy(true);
        try {
          const nextConfig: CloudBackupConfig = {
            ...cloudConfig,
            serverBaseUrl: params.serverBaseUrl.trim(),
          };
          const session = await cloudBackupClient.authenticate(params);
          setCloudConfig(nextConfig);
          setCloudSession(session);
          await Promise.all([
            storageRepository.saveCloudConfig(nextConfig),
            storageRepository.saveCloudSession(session),
          ]);
        } finally {
          setSyncBusy(false);
        }
      },
      [cloudConfig]
    );

  const logoutCloud = useCallback(async () => {
    setCloudSession(null);
    await storageRepository.saveCloudSession(null);
  }, []);

  const updateCloudConfig = useCallback(async (next: CloudBackupConfig) => {
    setCloudConfig(next);
    await storageRepository.saveCloudConfig(next);
  }, []);

  const pushCloudBackup = useCallback(async () => {
    if (!cloudSession) {
      throw new Error('请先登录账号再执行云端备份');
    }
    setSyncBusy(true);
    try {
      const { syncedAt } = await cloudBackupClient.pushSnapshot({
        serverBaseUrl: cloudConfig.serverBaseUrl,
        session: cloudSession,
        accounts,
      });
      const updatedSession: CloudUserSession = {
        ...cloudSession,
        lastSyncedAt: syncedAt,
      };
      setCloudSession(updatedSession);
      await storageRepository.saveCloudSession(updatedSession);
      return syncedAt;
    } finally {
      setSyncBusy(false);
    }
  }, [accounts, cloudConfig.serverBaseUrl, cloudSession]);

  const pullCloudBackup = useCallback(async () => {
    if (!cloudSession) {
      throw new Error('请先登录账号再拉取云端备份');
    }
    setSyncBusy(true);
    try {
      const snapshot = await cloudBackupClient.pullSnapshot({
        serverBaseUrl: cloudConfig.serverBaseUrl,
        session: cloudSession,
      });
      setAccounts(snapshot.accounts);
      await storageRepository.saveAccounts(snapshot.accounts);
      const updatedSession: CloudUserSession = {
        ...cloudSession,
        lastSyncedAt: snapshot.exportedAt || new Date().toISOString(),
      };
      setCloudSession(updatedSession);
      await storageRepository.saveCloudSession(updatedSession);
    } finally {
      setSyncBusy(false);
    }
  }, [cloudConfig.serverBaseUrl, cloudSession]);

  const resetDemoData = useCallback(async () => {
    const seeded = await storageRepository.resetToSeedAccounts();
    setAccounts(seeded);
    setFocusedGroup(null);
  }, []);

  const platformSummaries = useMemo<PlatformAccountSummary[]>(() => {
    const map = new Map<string, PlatformAccountSummary>();
    for (const acc of accounts) {
      const cleanAcc = acc.platformAccount.trim();
      if (!cleanAcc) continue;
      const key = `${acc.platformType}::${cleanAcc.toLowerCase()}`;
      const existing = map.get(key);
      if (existing) {
        existing.accountCount += 1;
        existing.boundChannels.push(acc.subscriptionChannel);
      } else {
        map.set(key, {
          platformType: acc.platformType,
          platformAccount: cleanAcc,
          boundChannels: [acc.subscriptionChannel],
          accountCount: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [accounts]);

  const value = useMemo<WorkbenchContextValue>(
    () => ({
      isReady,
      accounts,
      productFilter,
      perspective,
      urgencyFilter,
      focusedGroup,
      platformSummaries,
      currencySettings,
      toggleDisplayCurrency,
      updateExchangeRates,
      cloudSession,
      cloudConfig,
      syncBusy,
      setProductFilter,
      setPerspective,
      setUrgencyFilter,
      setFocusedGroup,
      upsertAccount,
      deleteAccount,
      quickRenewAccount,
      updateServiceCarSize,
      updateServiceFlowMode,
      upsertCustomer,
      deleteCustomer,
      quickRenewCustomer,
      loginOrRegisterCloud,
      logoutCloud,
      updateCloudConfig,
      pushCloudBackup,
      pullCloudBackup,
      resetDemoData,
    }),
    [
      isReady,
      accounts,
      productFilter,
      perspective,
      urgencyFilter,
      focusedGroup,
      platformSummaries,
      currencySettings,
      toggleDisplayCurrency,
      updateExchangeRates,
      cloudSession,
      cloudConfig,
      syncBusy,
      setProductFilter,
      setPerspective,
      upsertAccount,
      deleteAccount,
      quickRenewAccount,
      updateServiceCarSize,
      updateServiceFlowMode,
      upsertCustomer,
      deleteCustomer,
      quickRenewCustomer,
      loginOrRegisterCloud,
      logoutCloud,
      updateCloudConfig,
      pushCloudBackup,
      pullCloudBackup,
      resetDemoData,
    ]
  );

  return (
    <WorkbenchContext.Provider value={value}>
      {children}
    </WorkbenchContext.Provider>
  );
};

export function useWorkbench(): WorkbenchContextValue {
  const ctx = useContext(WorkbenchContext);
  if (!ctx) {
    throw new Error('useWorkbench must be used inside WorkbenchProvider');
  }
  return ctx;
}
