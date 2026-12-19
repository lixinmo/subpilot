import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { triggerSelectionHaptic } from '../components/AnimatedPrimitives';
import {
  PLATFORM_CATALOG,
  PRODUCT_CATALOG,
  SERVICE_CATALOG,
} from '../constants/catalog';
import { cloudBackupClient } from '../services/cloudBackupClient';
import { fetchPublicExchangeRatesToCNY } from '../services/exchangeRateClient';
import {
  DEFAULT_CURRENCY_SETTINGS,
  derivePlatformAccountsFromAIAccounts,
  storageRepository,
} from '../services/storageRepository';
import {
  AccountServiceSlot,
  AIAccount,
  AIProductId,
  CarSize,
  CloudBackupConfig,
  CloudUserSession,
  CurrencyCode,
  CurrencySettings,
  CustomerArchiveRecord,
  CustomerHistoryRecord,
  CustomerIdentityFields,
  CustomerSubscription,
  DashboardFinanceScope,
  ExpenseRefundDestination,
  FlowAccessMode,
  LedgerEntry,
  LedgerEntryType,
  LedgerServiceStatus,
  MainTabId,
  PaymentPlatform,
  PlatformBalanceRecord,
  PlatformBindingStatus,
  PlatformChannelBindingRecord,
  ProductFilter,
  SavedPlatformAccount,
  ServiceType,
  SubscriptionChannel,
  UrgencyFilter,
  UrgentAccountPerspective,
  UrgentCustomerViewMode,
  ViewPerspective,
} from '../types/models';
import {
  bootstrapCustomerArchivesFromExistingData,
  extractStrongBindingKeys,
  findMatchingArchivesByStrongKeys,
  getCustomerDisplayName,
  hasAnyCustomerIdentity,
  LocalCustomerConflict,
  MissingServiceSyncSuggestion,
  sanitizeGoogleEmails,
  sanitizeNotes,
  scanCustomerDataConflicts,
} from '../utils/customerIdentity';
import {
  addMonthsToDateString,
  buildBillingPeriodsFromFirstStart,
  formatMoney,
  generateId,
  getEffectiveCustomerRenewalDate,
  inferInitialCycleStartDate,
  isAccountBoundService,
  isValidDateString,
  toDateString,
} from '../utils/formatters';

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

export interface PlatformCurrencyBalance {
  currency: CurrencyCode;
  totalRefunded: number;
  totalUsed: number;
  available: number;
}

export interface PlatformAccountSummary {
  key: string;
  platformType: PaymentPlatform;
  platformAccount: string;
  boundChannels: SubscriptionChannel[];
  accountCount: number;
  paymentCards: string[];
  balances: PlatformCurrencyBalance[];
  exitedBindings: PlatformChannelBindingRecord[];
}

export interface OffboardCustomerParams {
  accountId: string;
  serviceId: string;
  customerId: string;
  mode: 'normal' | 'early';
  offboardDate: string;
  refundAmount: number;
}

export interface TransferCustomerParams {
  sourceAccountId: string;
  sourceServiceId: string;
  customerId: string;
  targetAccountId: string;
  /** 可选指定目标槽位 ID；不传则自动匹配相同 serviceType 的槽位 */
  targetServiceId?: string;
}

export type AccountOffboardCustomerPlan =
  | { mode: 'none' }
  | { mode: 'batch_transfer'; targetAccountId: string }
  | {
      mode: 'per_customer_transfer';
      transfers: {
        sourceServiceId: string;
        customerId: string;
        targetAccountId: string;
      }[];
    }
  | { mode: 'batch_normal_offboard' }
  | {
      mode: 'batch_early_offboard';
      refunds: {
        sourceServiceId: string;
        customerId: string;
        refundAmount: number;
      }[];
    };

export interface OffboardAccountParams {
  accountId: string;
  mode: 'normal' | 'early';
  offboardDate: string;
  /** 退款去向：platform_balance(退回平台余额池) | payment_card(退回付款信用卡冲减原支出) */
  refundDestination?: ExpenseRefundDestination;
  /** 退回金额（mode === 'early' 时生效） */
  refundToPlatformAmount: number;
  /** 若原账号未绑定平台号，退出退费时可指定退入的平台账号 */
  overridePlatformType?: PaymentPlatform;
  overridePlatformAccount?: string;
  customerPlan: AccountOffboardCustomerPlan;
}

export interface ResubscribeAccountParams {
  accountId: string;
  /** 旧订阅退订 & 新订阅重开起算日 YYYY-MM-DD */
  rebindDate: string;
  /** 旧订阅结算模式：early(中途退订含退款) | normal(无退款结转后重开) */
  oldSettlementMode: 'early' | 'normal';
  /** 旧订阅退款去向：Apple ID 余额池 vs Google Play 付款信用卡 */
  refundDestination: ExpenseRefundDestination;
  /** 旧订阅退回金额（oldSettlementMode === 'early' 时生效） */
  oldRefundAmount: number;
  /** 若旧订阅未填平台号但选了退回平台余额池时，补填接收退余的平台 */
  oldOverridePlatformType?: PaymentPlatform;
  oldOverridePlatformAccount?: string;

  /** 新订阅配置（可原平台或换平台、换途径、换卡、改档位与价格） */
  newPlatformType: PaymentPlatform;
  newPlatformAccount: string;
  newPaymentCard?: string;
  newSubscriptionChannel: SubscriptionChannel;
  newTier: string;
  newPrice: number;
  newCurrency: CurrencyCode;
  newRenewalDate: string;
  /** 新订阅从目标平台退回余额池抵扣的金额（同平台同币种可即退即抵） */
  newPlatformCreditUsed?: number;
}

export interface AddManualPlatformRefundParams {
  platformType: PaymentPlatform;
  platformAccount: string;
  currency: CurrencyCode;
  amount: number;
  date: string;
  note?: string;
}

export interface ManualLedgerDraft {
  type: LedgerEntryType;
  date: string;
  periodEndDate?: string;
  amount: number;
  currency: CurrencyCode;
  product?: AIProductId;
  serviceType?: ServiceType;
  title: string;
  subtitle?: string;
}

export interface UpdateLedgerEntryPatch {
  type?: LedgerEntryType;
  serviceStatus?: LedgerServiceStatus;
  date: string;
  periodEndDate?: string;
  originalAmount: number;
  refundAmount?: number;
  refundDate?: string;
  platformCreditUsed?: number;
  platformRefundAmount?: number;
  platformRefundDate?: string;
  cardRefundAmount?: number;
  cardRefundDate?: string;
  currency: CurrencyCode;
  product?: AIProductId;
  serviceType?: ServiceType;
  title: string;
  subtitle?: string;
  customerNote?: string;
  syncActiveAccountRenewal?: boolean;
}

export interface UpdateCustomerHistoryPatch {
  startDate: string;
  endDate: string;
  offboardMode: 'normal' | 'early';
  originalPrice: number;
  refundAmount: number;
  currency: CurrencyCode;
  serviceType: ServiceType;
  note?: string;
  recreateMissingLedger?: boolean;
}

export interface InteractiveBackfillPayload {
  accountsToBackfill: {
    accountId: string;
    firstStartDate: string;
  }[];
  customersToBackfill: {
    accountId: string;
    serviceId: string;
    customerId: string;
    firstStartDate: string;
    syncStartDateToCustomer?: boolean;
  }[];
}

export interface CustomerArchiveUpsertDraft {
  id?: string;
  wechatNickname?: string;
  wechatId?: string;
  phone?: string;
  notes: string[];
  googleEmails: string[];
}

export interface UpsertCustomerArchiveSyncOption {
  mode: 'auto_create_if_new' | 'link_and_update_archive' | 'none';
  targetArchiveId?: string;
  /** 若确认修改了单值信息（微信昵称/微信号/手机号），按此键值同步更新客户档案（传空串表示清空） */
  updateSingleFields?: {
    wechatNickname?: string;
    wechatId?: string;
    phone?: string;
  };
  /** 确认在客户档案中新增的备注 */
  appendNotes?: string[];
  /** 确认在客户档案中新增的谷歌号 */
  appendGoogleEmails?: string[];
  /** 是否同时将该客户档案更新后的单值强绑定信息同步至同客户其它服务记录 */
  syncOtherServicesSingleFields?: boolean;
}

export type ConflictResolutionAction =
  | { type: 'use_archive_single' }
  | { type: 'use_service_single' }
  | { type: 'add_to_archive_multi' }
  | { type: 'replace_service_multi'; replacementValue?: string }
  | { type: 'create_archive_for_service' }
  | {
      type: 'merge_duplicate_archives';
      preferredWechatNickname?: string;
      preferredWechatId?: string;
      preferredPhone?: string;
    };

interface WorkbenchContextValue {
  isReady: boolean;
  activeTab: MainTabId;
  setActiveTab: (tab: MainTabId) => void;

  accounts: AIAccount[];
  savedPlatformAccounts: SavedPlatformAccount[];
  savedPaymentCards: string[];
  platformBalanceRecords: PlatformBalanceRecord[];
  platformChannelBindings: PlatformChannelBindingRecord[];
  ledgerEntries: LedgerEntry[];
  customerHistory: CustomerHistoryRecord[];
  customerArchives: CustomerArchiveRecord[];
  customerConflictScan: {
    conflicts: LocalCustomerConflict[];
    syncSuggestions: MissingServiceSyncSuggestion[];
  };

  productFilter: ProductFilter;
  perspective: ViewPerspective;
  urgencyFilter: UrgencyFilter;
  urgentAccountPerspective: UrgentAccountPerspective;
  urgentCustomerView: UrgentCustomerViewMode;
  focusedGroup: FocusedContextInfo | null;
  platformSummaries: PlatformAccountSummary[];

  dashboardFinanceScope: DashboardFinanceScope;
  toggleDashboardFinanceScope: () => void;

  currencySettings: CurrencySettings;
  rateRefreshing: boolean;
  toggleDisplayCurrency: () => void;
  updateExchangeRates: (
    rates: Record<CurrencyCode, number>,
    meta?: {
      lastUpdatedAt?: string;
      rateSource?: string;
      usePracticalChannelRate?: boolean;
    }
  ) => Promise<void>;
  refreshLiveExchangeRates: (
    usePracticalOverride?: boolean
  ) => Promise<CurrencySettings>;

  cloudSession: CloudUserSession | null;
  cloudConfig: CloudBackupConfig;
  syncBusy: boolean;

  setProductFilter: (filter: ProductFilter) => void;
  setPerspective: (perspective: ViewPerspective) => void;
  setUrgencyFilter: (filter: UrgencyFilter) => void;
  setUrgentAccountPerspective: (next: UrgentAccountPerspective) => void;
  setUrgentCustomerView: (next: UrgentCustomerViewMode) => void;
  setFocusedGroup: (info: FocusedContextInfo | null) => void;

  addPlatformAccount: (
    platformType: PaymentPlatform,
    platformAccount: string
  ) => Promise<void>;
  deletePlatformAccount: (
    platformType: PaymentPlatform,
    platformAccount: string,
    mode: 'delete_accounts' | 'unbind_only'
  ) => Promise<void>;
  getAvailablePlatformCredit: (
    platformType: PaymentPlatform,
    platformAccount: string,
    currency: CurrencyCode
  ) => number;
  addManualPlatformRefund: (
    params: AddManualPlatformRefundParams
  ) => Promise<void>;
  deletePlatformBalanceRecord: (recordId: string) => Promise<void>;
  setPlatformChannelBindingStatus: (
    bindingId: string,
    status: PlatformBindingStatus
  ) => Promise<void>;
  deletePlatformChannelBinding: (bindingId: string) => Promise<void>;

  upsertAccount: (
    draft: Omit<AIAccount, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    options?: {
      recordInitialExpense?: boolean;
      initialExpenseDate?: string;
      platformCreditUsed?: number;
      reopenBindingId?: string;
    }
  ) => Promise<void>;
  deleteAccount: (
    accountId: string,
    options?: { recordFinalExpense?: boolean }
  ) => Promise<void>;
  quickRenewAccount: (
    accountId: string,
    months?: number,
    options?: { platformCreditUsed?: number }
  ) => Promise<void>;
  offboardAccount: (params: OffboardAccountParams) => Promise<void>;
  resubscribeAccount: (params: ResubscribeAccountParams) => Promise<void>;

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

  upsertCustomer: (
    accountId: string,
    serviceId: string,
    customer: Omit<CustomerSubscription, 'id' | 'name' | 'schemaV2'> & {
      id?: string;
      name?: string;
    },
    options?: {
      recordInitialIncome?: boolean;
      initialIncomeDate?: string;
      archiveSync?: UpsertCustomerArchiveSyncOption;
    }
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
  offboardCustomer: (params: OffboardCustomerParams) => Promise<void>;
  transferCustomer: (params: TransferCustomerParams) => Promise<void>;

  upsertCustomerArchive: (
    draft: CustomerArchiveUpsertDraft,
    options?: { syncSingleFieldsToServices?: boolean }
  ) => Promise<CustomerArchiveRecord>;
  deleteCustomerArchive: (archiveId: string) => Promise<void>;
  mergeCustomerArchives: (
    primaryId: string,
    secondaryId: string,
    preferredFields?: {
      wechatNickname?: string;
      wechatId?: string;
      phone?: string;
    }
  ) => Promise<CustomerArchiveRecord | null>;
  resolveLocalCustomerConflict: (
    conflict: LocalCustomerConflict,
    action: ConflictResolutionAction
  ) => Promise<void>;
  acceptAllUnmatchedMultiToArchive: () => Promise<number>;
  applyServiceSyncSuggestions: (targetSuggestionId?: string) => Promise<number>;

  addManualLedgerEntry: (draft: ManualLedgerDraft) => Promise<void>;
  updateLedgerEntry: (
    entryId: string,
    patch: UpdateLedgerEntryPatch
  ) => Promise<void>;
  deleteLedgerEntry: (
    entryId: string,
    options?: { alsoDeleteCustomerHistory?: boolean }
  ) => Promise<void>;
  updateCustomerHistoryRecord: (
    historyId: string,
    patch: UpdateCustomerHistoryPatch
  ) => Promise<void>;
  deleteCustomerHistoryRecord: (
    historyId: string,
    options?: { alsoDeleteLedgerEntry?: boolean }
  ) => Promise<void>;
  commitInteractiveBackfill: (
    payload: InteractiveBackfillPayload
  ) => Promise<number>;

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

function normalizeCustomerIdentityDraft(
  draft: Partial<CustomerIdentityFields & { name?: string }>
): CustomerIdentityFields & { name: string } {
  const wechatNickname = draft.wechatNickname?.trim() || undefined;
  const wechatId = draft.wechatId?.trim() || undefined;
  const phone = draft.phone?.trim() || undefined;
  const note = draft.note?.trim() || undefined;
  const googleList = sanitizeGoogleEmails(draft.googleEmails);
  const googleEmails = googleList.length > 0 ? googleList : undefined;

  const name = getCustomerDisplayName({
    wechatNickname,
    wechatId,
    phone,
    note,
    googleEmails,
    name: draft.name,
  });

  return {
    name,
    wechatNickname,
    wechatId,
    phone,
    note,
    googleEmails,
  };
}

function replaceTitleSubjectPrefix(
  oldTitle: string,
  newSubjectName: string
): string {
  const cleanName = newSubjectName.trim();
  if (!cleanName) return oldTitle;
  const sepIdx = oldTitle.indexOf(' · ');
  if (sepIdx > 0) {
    return `${cleanName}${oldTitle.slice(sepIdx)}`;
  }
  return oldTitle;
}

export function syncSubtitlePeriodRange(
  oldSubtitle: string | undefined,
  params: {
    startDate: string;
    endDate?: string;
    serviceName?: string;
    accountLabel?: string;
  }
): string | undefined {
  const start = params.startDate?.trim();
  const end = params.endDate?.trim();
  if (!start || !end) return oldSubtitle;

  if (oldSubtitle) {
    let nextSub = oldSubtitle;
    if (params.serviceName) {
      const sepIdx = nextSub.indexOf(' · ');
      if (sepIdx > 0) {
        nextSub = `${params.serviceName}${nextSub.slice(sepIdx)}`;
      }
    }
    const rangeRegex = /\d{4}-\d{2}-\d{2}\s*→\s*\d{4}-\d{2}-\d{2}/;
    if (rangeRegex.test(nextSub)) {
      return nextSub.replace(rangeRegex, `${start} → ${end}`);
    }
    if (params.serviceName && params.accountLabel) {
      return `${params.serviceName} · ${start} → ${end} (${params.accountLabel})`;
    }
    return nextSub;
  }

  if (params.serviceName && params.accountLabel) {
    return `${params.serviceName} · ${start} → ${end} (${params.accountLabel})`;
  }
  return `${start} → ${end}`;
}

function computePlatformCurrencyBalances(
  records: PlatformBalanceRecord[],
  platformType: PaymentPlatform,
  platformAccount: string
): PlatformCurrencyBalance[] {
  const cleanTarget = platformAccount.trim().toLowerCase();
  if (!cleanTarget) return [];

  const map = new Map<
    CurrencyCode,
    { totalRefunded: number; totalUsed: number }
  >();

  for (const rec of records) {
    if (
      rec.platformType !== platformType ||
      rec.platformAccount.trim().toLowerCase() !== cleanTarget
    ) {
      continue;
    }
    if (!Number.isFinite(rec.amount) || rec.amount <= 0) continue;
    const prev = map.get(rec.currency) ?? { totalRefunded: 0, totalUsed: 0 };
    if (rec.type === 'refund_in') {
      prev.totalRefunded = Number((prev.totalRefunded + rec.amount).toFixed(2));
    } else if (rec.type === 'credit_use') {
      prev.totalUsed = Number((prev.totalUsed + rec.amount).toFixed(2));
    }
    map.set(rec.currency, prev);
  }

  const order: CurrencyCode[] = ['TRY', 'BOB', 'JPY', 'USD', 'HKD', 'CNY'];
  const result: PlatformCurrencyBalance[] = [];
  for (const code of order) {
    const entry = map.get(code);
    if (!entry) continue;
    const available = Math.max(
      0,
      Number((entry.totalRefunded - entry.totalUsed).toFixed(2))
    );
    if (entry.totalRefunded > 0 || entry.totalUsed > 0 || available > 0) {
      result.push({
        currency: code,
        totalRefunded: entry.totalRefunded,
        totalUsed: entry.totalUsed,
        available,
      });
    }
  }
  return result;
}

export const WorkbenchProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [isReady, setIsReady] = useState(false);
  const [activeTab, setActiveTabState] = useState<MainTabId>('workbench');

  const [accounts, setAccounts] = useState<AIAccount[]>([]);
  const [savedPlatformAccounts, setSavedPlatformAccounts] = useState<
    SavedPlatformAccount[]
  >([]);
  const [platformBalanceRecords, setPlatformBalanceRecords] = useState<
    PlatformBalanceRecord[]
  >([]);
  const [platformChannelBindings, setPlatformChannelBindings] = useState<
    PlatformChannelBindingRecord[]
  >([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [customerHistory, setCustomerHistory] = useState<
    CustomerHistoryRecord[]
  >([]);
  const [customerArchives, setCustomerArchives] = useState<
    CustomerArchiveRecord[]
  >([]);

  const [currencySettings, setCurrencySettings] = useState<CurrencySettings>(
    DEFAULT_CURRENCY_SETTINGS
  );
  const [rateRefreshing, setRateRefreshing] = useState(false);
  const [dashboardFinanceScope, setDashboardFinanceScope] =
    useState<DashboardFinanceScope>('current');

  const [productFilter, setProductFilterState] = useState<ProductFilter>('all');
  const [perspective, setPerspectiveState] =
    useState<ViewPerspective>('by_account');
  const [urgencyFilter, setUrgencyFilterState] = useState<UrgencyFilter>('all');
  const [urgentAccountPerspective, setUrgentAccountPerspectiveState] =
    useState<UrgentAccountPerspective>('by_account');
  const [urgentCustomerView, setUrgentCustomerViewState] =
    useState<UrgentCustomerViewMode>('by_expiry');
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
        loadedLedger,
        loadedHistory,
        loadedPlatformBalances,
        loadedChannelBindings,
        loadedSession,
        loadedConfig,
      ] = await Promise.all([
        storageRepository.loadAccounts(),
        storageRepository.loadCurrencySettings(),
        storageRepository.loadLedgerEntries(),
        storageRepository.loadCustomerHistory(),
        storageRepository.loadPlatformBalanceRecords(),
        storageRepository.loadPlatformChannelBindings(),
        storageRepository.loadCloudSession(),
        storageRepository.loadCloudConfig(),
      ]);
      const loadedPlatforms =
        await storageRepository.loadPlatformAccounts(loadedAccounts);
      const loadedArchives = await storageRepository.loadCustomerArchives({
        accounts: loadedAccounts,
        customerHistory: loadedHistory,
        ledgerEntries: loadedLedger,
      });

      if (!mounted) return;
      setAccounts(loadedAccounts);
      setSavedPlatformAccounts(loadedPlatforms);
      setPlatformBalanceRecords(loadedPlatformBalances);
      setPlatformChannelBindings(loadedChannelBindings);
      setCurrencySettings(loadedCurrency);
      setLedgerEntries(loadedLedger);
      setCustomerHistory(loadedHistory);
      setCustomerArchives(loadedArchives);
      setCloudSession(loadedSession);
      setCloudConfig(loadedConfig);
      setIsReady(true);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const setActiveTab = useCallback((tab: MainTabId) => {
    triggerSelectionHaptic();
    setActiveTabState(tab);
  }, []);

  const toggleDashboardFinanceScope = useCallback(() => {
    triggerSelectionHaptic();
    setDashboardFinanceScope((prev) =>
      prev === 'current' ? 'ledger' : 'current'
    );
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

  const updateExchangeRates: WorkbenchContextValue['updateExchangeRates'] =
    useCallback(
      async (rates, meta) => {
        const next: CurrencySettings = {
          ...currencySettings,
          ratesToCNY: { ...rates, CNY: 1 },
          usePracticalChannelRate:
            meta?.usePracticalChannelRate !== undefined
              ? meta.usePracticalChannelRate
              : currencySettings.usePracticalChannelRate,
          lastUpdatedAt: meta
            ? meta.lastUpdatedAt
            : currencySettings.lastUpdatedAt,
          rateSource: meta?.rateSource ?? '手动自定义汇率',
        };
        setCurrencySettings(next);
        await storageRepository.saveCurrencySettings(next);
      },
      [currencySettings]
    );

  const refreshLiveExchangeRates = useCallback(
    async (usePracticalOverride?: boolean) => {
      setRateRefreshing(true);
      try {
        const usePractical =
          usePracticalOverride !== undefined
            ? usePracticalOverride
            : currencySettings.usePracticalChannelRate !== false;
        const result = await fetchPublicExchangeRatesToCNY();
        const chosenRates = usePractical
          ? result.practicalRatesToCNY
          : result.rawMidMarketRatesToCNY;
        const modeTag = usePractical
          ? '实付折算(含礼品卡与刷卡损耗)'
          : '纯市场裸汇';
        const next: CurrencySettings = {
          ...currencySettings,
          usePracticalChannelRate: usePractical,
          ratesToCNY: chosenRates,
          lastUpdatedAt: result.fetchedAt,
          rateSource: `${result.source} · ${modeTag}`,
        };
        setCurrencySettings(next);
        await storageRepository.saveCurrencySettings(next);
        return next;
      } finally {
        setRateRefreshing(false);
      }
    },
    [currencySettings]
  );

  const triggerAutoCloudSync = useCallback(
    (snapshot: {
      nextAccounts: AIAccount[];
      nextLedger?: LedgerEntry[];
      nextHistory?: CustomerHistoryRecord[];
      nextPlatforms?: SavedPlatformAccount[];
      nextArchives?: CustomerArchiveRecord[];
      nextPlatformBalances?: PlatformBalanceRecord[];
      nextChannelBindings?: PlatformChannelBindingRecord[];
    }) => {
      if (
        cloudSession &&
        cloudConfig.autoSyncOnChange &&
        cloudConfig.serverBaseUrl.trim()
      ) {
        cloudBackupClient
          .pushSnapshot({
            serverBaseUrl: cloudConfig.serverBaseUrl,
            session: cloudSession,
            accounts: snapshot.nextAccounts,
            currencySettings,
            ledgerEntries: snapshot.nextLedger ?? ledgerEntries,
            customerHistory: snapshot.nextHistory ?? customerHistory,
            platformAccounts: snapshot.nextPlatforms ?? savedPlatformAccounts,
            customerArchives: snapshot.nextArchives ?? customerArchives,
            platformBalanceRecords:
              snapshot.nextPlatformBalances ?? platformBalanceRecords,
            platformChannelBindings:
              snapshot.nextChannelBindings ?? platformChannelBindings,
          })
          .then(({ syncedAt }) => {
            const updated = { ...cloudSession, lastSyncedAt: syncedAt };
            setCloudSession(updated);
            storageRepository.saveCloudSession(updated);
          })
          .catch(() => {});
      }
    },
    [
      cloudSession,
      cloudConfig,
      currencySettings,
      ledgerEntries,
      customerHistory,
      savedPlatformAccounts,
      customerArchives,
      platformBalanceRecords,
      platformChannelBindings,
    ]
  );

  const persistAccounts = useCallback(
    async (
      nextAccounts: AIAccount[],
      extra?: {
        nextPlatforms?: SavedPlatformAccount[];
        nextLedger?: LedgerEntry[];
        nextHistory?: CustomerHistoryRecord[];
        nextArchives?: CustomerArchiveRecord[];
        nextPlatformBalances?: PlatformBalanceRecord[];
        nextChannelBindings?: PlatformChannelBindingRecord[];
      }
    ) => {
      setAccounts(nextAccounts);
      const tasks: Promise<void>[] = [
        storageRepository.saveAccounts(nextAccounts),
      ];
      if (extra?.nextPlatforms) {
        setSavedPlatformAccounts(extra.nextPlatforms);
        tasks.push(storageRepository.savePlatformAccounts(extra.nextPlatforms));
      }
      if (extra?.nextLedger) {
        setLedgerEntries(extra.nextLedger);
        tasks.push(storageRepository.saveLedgerEntries(extra.nextLedger));
      }
      if (extra?.nextHistory) {
        setCustomerHistory(extra.nextHistory);
        tasks.push(storageRepository.saveCustomerHistory(extra.nextHistory));
      }
      if (extra?.nextArchives) {
        setCustomerArchives(extra.nextArchives);
        tasks.push(storageRepository.saveCustomerArchives(extra.nextArchives));
      }
      if (extra?.nextPlatformBalances) {
        setPlatformBalanceRecords(extra.nextPlatformBalances);
        tasks.push(
          storageRepository.savePlatformBalanceRecords(
            extra.nextPlatformBalances
          )
        );
      }
      if (extra?.nextChannelBindings) {
        setPlatformChannelBindings(extra.nextChannelBindings);
        tasks.push(
          storageRepository.savePlatformChannelBindings(
            extra.nextChannelBindings
          )
        );
      }
      await Promise.all(tasks);
      triggerAutoCloudSync({
        nextAccounts,
        nextPlatforms: extra?.nextPlatforms,
        nextLedger: extra?.nextLedger,
        nextHistory: extra?.nextHistory,
        nextArchives: extra?.nextArchives,
        nextPlatformBalances: extra?.nextPlatformBalances,
        nextChannelBindings: extra?.nextChannelBindings,
      });
    },
    [triggerAutoCloudSync]
  );

  const setProductFilter = useCallback((next: ProductFilter) => {
    setProductFilterState(next);
    setFocusedGroup(null);
  }, []);

  const setPerspective = useCallback((next: ViewPerspective) => {
    setPerspectiveState(next);
    setFocusedGroup(null);
  }, []);

  const setUrgencyFilter = useCallback((next: UrgencyFilter) => {
    setUrgencyFilterState(next);
    setFocusedGroup(null);
  }, []);

  const setUrgentAccountPerspective = useCallback(
    (next: UrgentAccountPerspective) => {
      setUrgentAccountPerspectiveState(next);
      setFocusedGroup(null);
    },
    []
  );

  const setUrgentCustomerView = useCallback(
    (next: UrgentCustomerViewMode) => {
      setUrgentCustomerViewState(next);
      setFocusedGroup(null);
    },
    []
  );

  const addPlatformAccount = useCallback(
    async (platformType: PaymentPlatform, platformAccount: string) => {
      const clean = platformAccount.trim();
      if (!clean) return;
      const key = `${platformType}::${clean.toLowerCase()}`;
      if (savedPlatformAccounts.some((p) => p.key === key)) return;
      const nextPlatforms: SavedPlatformAccount[] = [
        ...savedPlatformAccounts,
        {
          key,
          platformType,
          platformAccount: clean,
          createdAt: new Date().toISOString(),
        },
      ];
      setSavedPlatformAccounts(nextPlatforms);
      await storageRepository.savePlatformAccounts(nextPlatforms);
    },
    [savedPlatformAccounts]
  );

  const deletePlatformAccount = useCallback(
    async (
      platformType: PaymentPlatform,
      platformAccount: string,
      mode: 'delete_accounts' | 'unbind_only'
    ) => {
      const cleanLower = platformAccount.trim().toLowerCase();
      const targetKey = `${platformType}::${cleanLower}`;

      const nextPlatforms = savedPlatformAccounts.filter(
        (p) => p.key !== targetKey
      );

      let nextAccounts: AIAccount[];
      if (mode === 'delete_accounts') {
        nextAccounts = accounts.filter(
          (a) =>
            !(
              a.platformType === platformType &&
              a.platformAccount.trim().toLowerCase() === cleanLower
            )
        );
      } else {
        const nowIso = new Date().toISOString();
        nextAccounts = accounts.map((a) =>
          a.platformType === platformType &&
          a.platformAccount.trim().toLowerCase() === cleanLower
            ? { ...a, platformAccount: '', updatedAt: nowIso }
            : a
        );
      }

      if (focusedGroup?.id === `plat_${targetKey}`) {
        setFocusedGroup(null);
      }

      await persistAccounts(nextAccounts, { nextPlatforms });
    },
    [accounts, savedPlatformAccounts, focusedGroup, persistAccounts]
  );

  const getAvailablePlatformCredit = useCallback(
    (
      platformType: PaymentPlatform,
      platformAccount: string,
      currency: CurrencyCode
    ): number => {
      const list = computePlatformCurrencyBalances(
        platformBalanceRecords,
        platformType,
        platformAccount
      );
      return list.find((b) => b.currency === currency)?.available ?? 0;
    },
    [platformBalanceRecords]
  );

  const addManualPlatformRefund = useCallback(
    async (params: AddManualPlatformRefundParams) => {
      const cleanPlat = params.platformAccount.trim();
      if (!cleanPlat || !Number.isFinite(params.amount) || params.amount <= 0) {
        return;
      }
      const nowIso = new Date().toISOString();
      const pKey = `${params.platformType}::${cleanPlat.toLowerCase()}`;
      let nextPlatforms = savedPlatformAccounts;
      if (!savedPlatformAccounts.some((p) => p.key === pKey)) {
        nextPlatforms = [
          ...savedPlatformAccounts,
          {
            key: pKey,
            platformType: params.platformType,
            platformAccount: cleanPlat,
            createdAt: nowIso,
          },
        ];
      }
      const rec: PlatformBalanceRecord = {
        id: generateId('pbal'),
        type: 'refund_in',
        source: 'manual_refund',
        date: params.date,
        createdAt: nowIso,
        platformType: params.platformType,
        platformAccount: cleanPlat,
        currency: params.currency,
        amount: Number(params.amount.toFixed(2)),
        note: params.note?.trim() || '手动补录平台退回余额',
      };
      const nextPlatformBalances = [rec, ...platformBalanceRecords];
      await persistAccounts(accounts, {
        nextPlatforms,
        nextPlatformBalances,
      });
    },
    [accounts, savedPlatformAccounts, platformBalanceRecords, persistAccounts]
  );

  const deletePlatformBalanceRecord = useCallback(
    async (recordId: string) => {
      const nextPlatformBalances = platformBalanceRecords.filter(
        (r) => r.id !== recordId
      );
      setPlatformBalanceRecords(nextPlatformBalances);
      await storageRepository.savePlatformBalanceRecords(nextPlatformBalances);
      triggerAutoCloudSync({
        nextAccounts: accounts,
        nextPlatformBalances,
      });
    },
    [accounts, platformBalanceRecords, triggerAutoCloudSync]
  );

  const setPlatformChannelBindingStatus = useCallback(
    async (bindingId: string, status: PlatformBindingStatus) => {
      const nowIso = new Date().toISOString();
      const nextChannelBindings = platformChannelBindings.map((b) =>
        b.id === bindingId
          ? {
              ...b,
              status,
              voidedAt: status === 'voided' ? nowIso : undefined,
            }
          : b
      );
      setPlatformChannelBindings(nextChannelBindings);
      await storageRepository.savePlatformChannelBindings(nextChannelBindings);
      triggerAutoCloudSync({
        nextAccounts: accounts,
        nextChannelBindings,
      });
    },
    [accounts, platformChannelBindings, triggerAutoCloudSync]
  );

  const deletePlatformChannelBinding = useCallback(
    async (bindingId: string) => {
      const nextChannelBindings = platformChannelBindings.filter(
        (b) => b.id !== bindingId
      );
      setPlatformChannelBindings(nextChannelBindings);
      await storageRepository.savePlatformChannelBindings(nextChannelBindings);
      triggerAutoCloudSync({
        nextAccounts: accounts,
        nextChannelBindings,
      });
    },
    [accounts, platformChannelBindings, triggerAutoCloudSync]
  );

  /**
   * 新增/编辑 AI 账号：
   * - 新建时默认立即生成首笔「使用中」成本支出账单（日期默认按到期日往前推1月）
   * - 支持手动勾选使用平台退回余额池抵扣（在账单中区分退回余额抵扣与新充值投入，总支出只计新充值部分）
   */
  const upsertAccount: WorkbenchContextValue['upsertAccount'] = useCallback(
    async (draft, options) => {
      const nowIso = new Date().toISOString();
      const todayStr = toDateString(new Date());
      const cleanPlat = draft.platformAccount.trim();
      const cleanCard =
        draft.platformType === 'google_play'
          ? draft.paymentCard?.trim() || undefined
          : undefined;
      let nextPlatforms = savedPlatformAccounts;
      if (cleanPlat) {
        const pKey = `${draft.platformType}::${cleanPlat.toLowerCase()}`;
        if (!savedPlatformAccounts.some((p) => p.key === pKey)) {
          nextPlatforms = [
            ...savedPlatformAccounts,
            {
              key: pKey,
              platformType: draft.platformType,
              platformAccount: cleanPlat,
              createdAt: nowIso,
            },
          ];
        }
      }

      if (draft.id) {
        let activeLedgerToSyncId: string | undefined;
        let prevAccSnapshot: AIAccount | undefined;
        const nextAccounts = accounts.map((acc) => {
          if (acc.id !== draft.id) return acc;
          prevAccSnapshot = acc;
          activeLedgerToSyncId = acc.activeLedgerEntryId;
          const renewalChanged = acc.renewalDate !== draft.renewalDate;
          const syncedServices = draft.services.map((svc) => {
            if (
              renewalChanged &&
              svc.soldUntilDate &&
              draft.renewalDate < svc.soldUntilDate
            ) {
              return { ...svc, soldUntilDate: undefined };
            }
            return svc;
          });
          return {
            ...acc,
            ...draft,
            services: syncedServices,
            platformAccount: cleanPlat,
            paymentCard: cleanCard,
            id: acc.id,
            activeLedgerEntryId: acc.activeLedgerEntryId,
            createdAt: acc.createdAt,
            updatedAt: nowIso,
          };
        });
        const nextAccLabel = draft.alias || draft.accountEmail;
        const nextLedger = activeLedgerToSyncId
          ? ledgerEntries.map((e) => {
              if (e.id !== activeLedgerToSyncId) return e;
              const priceChanged =
                prevAccSnapshot &&
                draft.price > 0 &&
                (draft.price !== prevAccSnapshot.price ||
                  draft.currency !== prevAccSnapshot.currency);
              const nextOrig = priceChanged
                ? Number(draft.price.toFixed(2))
                : e.originalAmount ?? e.amount;
              const usedCred = priceChanged
                ? Math.min(nextOrig, e.platformCreditUsed ?? 0)
                : e.platformCreditUsed;
              const nextAmt = priceChanged
                ? Math.max(0, Number((nextOrig - (usedCred ?? 0)).toFixed(2)))
                : e.amount;
              return {
                ...e,
                accountLabel: nextAccLabel,
                accountEmail: draft.accountEmail,
                accountAlias: draft.alias,
                tier: draft.tier,
                platformType: draft.platformType,
                platformAccount: cleanPlat,
                paymentCard: cleanCard,
                subscriptionChannel: draft.subscriptionChannel,
                currency: draft.currency,
                originalAmount: nextOrig,
                amount: nextAmt,
                platformCreditUsed:
                  usedCred && usedCred > 0 ? usedCred : undefined,
                newRechargeAmount:
                  usedCred && usedCred > 0 ? nextAmt : undefined,
                periodEndDate:
                  e.serviceStatus === 'in_progress'
                    ? draft.renewalDate
                    : e.periodEndDate,
                title: replaceTitleSubjectPrefix(e.title, nextAccLabel),
                subtitle:
                  e.serviceStatus === 'in_progress'
                    ? `${PRODUCT_CATALOG[draft.product].name} ${draft.tier} · ${e.date} → ${draft.renewalDate} (${PLATFORM_CATALOG[draft.platformType].shortLabel}${cleanCard ? ` · 💳${cleanCard}` : ''})`
                    : e.subtitle,
              };
            })
          : undefined;
        await persistAccounts(nextAccounts, { nextPlatforms, nextLedger });
      } else {
        const createdId = generateId('acc');
        const shouldRecord =
          options?.recordInitialExpense !== undefined
            ? options.recordInitialExpense
            : true;
        let nextLedger: LedgerEntry[] | undefined;
        let nextPlatformBalances: PlatformBalanceRecord[] | undefined;
        let activeLedgerEntryId: string | undefined;

        if (shouldRecord && draft.price > 0) {
          const billDate =
            options?.initialExpenseDate ||
            inferInitialCycleStartDate({ expiryDate: draft.renewalDate });
          const ledgerId = generateId('led');
          activeLedgerEntryId = ledgerId;

          const totalCost = Number(draft.price.toFixed(2));
          const availCredit = cleanPlat
            ? getAvailablePlatformCredit(
                draft.platformType,
                cleanPlat,
                draft.currency
              )
            : 0;
          const requestedCredit = options?.platformCreditUsed ?? 0;
          const usedCredit = Math.max(
            0,
            Math.min(
              totalCost,
              availCredit,
              Number((Number.isFinite(requestedCredit) ? requestedCredit : 0).toFixed(2))
            )
          );
          const newRecharge = Math.max(
            0,
            Number((totalCost - usedCredit).toFixed(2))
          );

          const entry: LedgerEntry = {
            id: ledgerId,
            type: 'expense',
            category: 'account_open',
            serviceStatus:
              draft.renewalDate <= todayStr ? 'completed' : 'in_progress',
            date: billDate,
            periodEndDate: draft.renewalDate,
            createdAt: nowIso,
            amount: newRecharge,
            originalAmount: totalCost,
            platformCreditUsed: usedCredit > 0 ? usedCredit : undefined,
            newRechargeAmount: usedCredit > 0 ? newRecharge : undefined,
            currency: draft.currency,
            product: draft.product,
            accountId: createdId,
            accountLabel: draft.alias || draft.accountEmail,
            accountEmail: draft.accountEmail,
            accountAlias: draft.alias,
            tier: draft.tier,
            platformType: draft.platformType,
            platformAccount: cleanPlat,
            paymentCard: cleanCard,
            subscriptionChannel: draft.subscriptionChannel,
            title: `${draft.alias || draft.accountEmail} · 开号首期成本`,
            subtitle: `${PRODUCT_CATALOG[draft.product].name} ${draft.tier} · ${billDate} → ${draft.renewalDate} (${PLATFORM_CATALOG[draft.platformType].shortLabel}${cleanCard ? ` · 💳${cleanCard}` : ''})`,
          };
          nextLedger = [entry, ...ledgerEntries];

          if (usedCredit > 0 && cleanPlat) {
            const creditRec: PlatformBalanceRecord = {
              id: generateId('pbal'),
              type: 'credit_use',
              source: 'account_open',
              date: billDate,
              createdAt: nowIso,
              platformType: draft.platformType,
              platformAccount: cleanPlat,
              currency: draft.currency,
              amount: usedCredit,
              product: draft.product,
              accountId: createdId,
              accountLabel: draft.alias || draft.accountEmail,
              accountEmail: draft.accountEmail,
              subscriptionChannel: draft.subscriptionChannel,
              tier: draft.tier,
              linkedLedgerEntryId: ledgerId,
              note: `新开账号抵扣 (${draft.alias || draft.accountEmail})`,
            };
            nextPlatformBalances = [creditRec, ...platformBalanceRecords];
          }
        }

        const created: AIAccount = {
          ...draft,
          platformAccount: cleanPlat,
          paymentCard: cleanCard,
          id: createdId,
          activeLedgerEntryId,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        // 若是按历史退出绑定重新开启该 AI 账号，将该条待重开历史绑定自动消纳转回在用状态
        const cleanEmailLower = draft.accountEmail.trim().toLowerCase();
        const cleanPlatLower = cleanPlat.toLowerCase();
        const filteredBindings = platformChannelBindings.filter((b) => {
          if (options?.reopenBindingId && b.id === options.reopenBindingId) {
            return false;
          }
          if (
            cleanPlatLower &&
            b.platformType === draft.platformType &&
            b.platformAccount.trim().toLowerCase() === cleanPlatLower &&
            b.product === draft.product &&
            b.subscriptionChannel === draft.subscriptionChannel &&
            b.accountEmail.trim().toLowerCase() === cleanEmailLower
          ) {
            return false;
          }
          return true;
        });
        const nextChannelBindings =
          filteredBindings.length !== platformChannelBindings.length
            ? filteredBindings
            : undefined;

        await persistAccounts([created, ...accounts], {
          nextPlatforms,
          nextLedger,
          nextPlatformBalances,
          nextChannelBindings,
        });
      }
    },
    [
      accounts,
      savedPlatformAccounts,
      ledgerEntries,
      platformBalanceRecords,
      platformChannelBindings,
      getAvailablePlatformCredit,
      persistAccounts,
    ]
  );

  const deleteAccount: WorkbenchContextValue['deleteAccount'] = useCallback(
    async (accountId, options) => {
      const target = accounts.find((a) => a.id === accountId);
      const nextAccounts = accounts.filter((a) => a.id !== accountId);
      if (focusedGroup?.id === accountId) {
        setFocusedGroup(null);
      }

      let nextLedger: LedgerEntry[] | undefined;
      if (target?.activeLedgerEntryId) {
        nextLedger = ledgerEntries.map((e) =>
          e.id === target.activeLedgerEntryId && e.serviceStatus === 'in_progress'
            ? { ...e, serviceStatus: 'completed' }
            : e
        );
      } else if (target && options?.recordFinalExpense && target.price > 0) {
        const nowIso = new Date().toISOString();
        const entry: LedgerEntry = {
          id: generateId('led'),
          type: 'expense',
          category: 'manual_expense',
          serviceStatus: 'completed',
          date: toDateString(new Date()),
          createdAt: nowIso,
          amount: target.price,
          currency: target.currency,
          product: target.product,
          accountId: target.id,
          accountLabel: target.alias || target.accountEmail,
          title: `${target.alias || target.accountEmail} · 账号结算成本`,
          subtitle: `${PRODUCT_CATALOG[target.product].name} ${target.tier}`,
        };
        nextLedger = [entry, ...ledgerEntries];
      }

      await persistAccounts(nextAccounts, { nextLedger });
    },
    [accounts, focusedGroup, ledgerEntries, persistAccounts]
  );

  /**
   * 账号顺延 +1月：
   * - 将上一期账单结转为「已完结」，并生成新一期「使用中」成本支出账单
   * - 支持手动勾选使用平台退回余额抵扣（区分退回余额与新充值部分，避免重复计算投入）
   */
  const quickRenewAccount: WorkbenchContextValue['quickRenewAccount'] =
    useCallback(
      async (accountId, months = 1, options) => {
        const target = accounts.find((a) => a.id === accountId);
        if (!target) return;

        const nowIso = new Date().toISOString();
        const todayStr = toDateString(new Date());
        const oldDate = target.renewalDate;
        const entryDate = oldDate && oldDate < todayStr ? oldDate : todayStr;
        const nextRenewalDate = addMonthsToDateString(oldDate, months);
        const newLedgerId = generateId('led');

        const nextAccounts = accounts.map((acc) =>
          acc.id === accountId
            ? {
                ...acc,
                renewalDate: nextRenewalDate,
                activeLedgerEntryId: newLedgerId,
                updatedAt: nowIso,
              }
            : acc
        );

        const updatedPrevLedger = ledgerEntries.map((e) =>
          target.activeLedgerEntryId &&
          e.id === target.activeLedgerEntryId &&
          e.serviceStatus === 'in_progress'
            ? { ...e, serviceStatus: 'completed' as const }
            : e
        );

        const totalCost = Number((target.price * months).toFixed(2));
        const cleanPlat = target.platformAccount.trim();
        const cleanCard =
          target.platformType === 'google_play'
            ? target.paymentCard?.trim() || undefined
            : undefined;
        const availCredit = cleanPlat
          ? getAvailablePlatformCredit(
              target.platformType,
              cleanPlat,
              target.currency
            )
          : 0;
        const requestedCredit = options?.platformCreditUsed ?? 0;
        const usedCredit = Math.max(
          0,
          Math.min(
            totalCost,
            availCredit,
            Number(
              (Number.isFinite(requestedCredit) ? requestedCredit : 0).toFixed(
                2
              )
            )
          )
        );
        const newRecharge = Math.max(
          0,
          Number((totalCost - usedCredit).toFixed(2))
        );

        const expenseEntry: LedgerEntry = {
          id: newLedgerId,
          type: 'expense',
          category: 'account_renew',
          serviceStatus:
            nextRenewalDate <= todayStr ? 'completed' : 'in_progress',
          date: entryDate,
          periodEndDate: nextRenewalDate,
          createdAt: nowIso,
          amount: newRecharge,
          originalAmount: totalCost,
          platformCreditUsed: usedCredit > 0 ? usedCredit : undefined,
          newRechargeAmount: usedCredit > 0 ? newRecharge : undefined,
          currency: target.currency,
          product: target.product,
          accountId: target.id,
          accountLabel: target.alias || target.accountEmail,
          accountEmail: target.accountEmail,
          accountAlias: target.alias,
          tier: target.tier,
          platformType: target.platformType,
          platformAccount: target.platformAccount,
          paymentCard: cleanCard,
          subscriptionChannel: target.subscriptionChannel,
          title: `${target.alias || target.accountEmail} · 账号顺延+${months}月`,
          subtitle: `${PRODUCT_CATALOG[target.product].name} ${target.tier} · ${oldDate} → ${nextRenewalDate} (${PLATFORM_CATALOG[target.platformType].shortLabel}${cleanCard ? ` · 💳${cleanCard}` : ''})`,
        };

        let nextPlatformBalances: PlatformBalanceRecord[] | undefined;
        if (usedCredit > 0 && cleanPlat) {
          const creditRec: PlatformBalanceRecord = {
            id: generateId('pbal'),
            type: 'credit_use',
            source: 'account_renew',
            date: entryDate,
            createdAt: nowIso,
            platformType: target.platformType,
            platformAccount: cleanPlat,
            currency: target.currency,
            amount: usedCredit,
            product: target.product,
            accountId: target.id,
            accountLabel: target.alias || target.accountEmail,
            accountEmail: target.accountEmail,
            subscriptionChannel: target.subscriptionChannel,
            tier: target.tier,
            linkedLedgerEntryId: newLedgerId,
            note: `续期+${months}月抵扣 (${target.alias || target.accountEmail})`,
          };
          nextPlatformBalances = [creditRec, ...platformBalanceRecords];
        }

        await persistAccounts(nextAccounts, {
          nextLedger: [expenseEntry, ...updatedPrevLedger],
          nextPlatformBalances,
        });
      },
      [
        accounts,
        ledgerEntries,
        platformBalanceRecords,
        getAvailablePlatformCredit,
        persistAccounts,
      ]
    );

  /**
   * AI 账号退出与按比例退费结算：
   * - 按实付新投入口径：退回平台时原支出单保留实付新投入不变，标注退回平台金额并转入对应平台余额池
   * - 同步处理车上在车客户（支持全员一键平移、逐个平移、一并正常下车、一并按确认金额提前退费下车）
   */
  const offboardAccount = useCallback(
    async (params: OffboardAccountParams) => {
      const targetAcc = accounts.find((a) => a.id === params.accountId);
      if (!targetAcc) return;

      const nowIso = new Date().toISOString();
      let workingLedger = [...ledgerEntries];
      const newHistoryRecords: CustomerHistoryRecord[] = [];
      const incomingTransfers = new Map<
        string,
        { sourceServiceType: ServiceType; customer: CustomerSubscription }[]
      >();

      const activeCustomerItems: {
        service: AccountServiceSlot;
        customer: CustomerSubscription;
      }[] = [];
      for (const svc of targetAcc.services) {
        for (const cust of svc.customers) {
          activeCustomerItems.push({ service: svc, customer: cust });
        }
      }

      // 1. 安置在车客户
      if (activeCustomerItems.length > 0) {
        const plan = params.customerPlan;
        if (
          plan.mode === 'batch_transfer' ||
          plan.mode === 'per_customer_transfer'
        ) {
          for (const { service, customer } of activeCustomerItems) {
            const destAccId =
              plan.mode === 'batch_transfer'
                ? plan.targetAccountId
                : plan.transfers.find(
                    (t) =>
                      t.customerId === customer.id &&
                      t.sourceServiceId === service.id
                  )?.targetAccountId;
            const destAcc = destAccId
              ? accounts.find(
                  (a) => a.id === destAccId && a.id !== targetAcc.id
                )
              : undefined;
            if (!destAcc) continue;

            const bucket = incomingTransfers.get(destAcc.id) ?? [];
            bucket.push({ sourceServiceType: service.type, customer });
            incomingTransfers.set(destAcc.id, bucket);

            if (customer.activeLedgerEntryId) {
              const bound = isAccountBoundService(service.type);
              const svcMeta = SERVICE_CATALOG[service.type];
              workingLedger = workingLedger.map((e) =>
                e.id === customer.activeLedgerEntryId
                  ? {
                      ...e,
                      accountId: destAcc.id,
                      accountLabel: destAcc.alias || destAcc.accountEmail,
                      accountEmail: destAcc.accountEmail,
                      accountAlias: destAcc.alias,
                      tier: destAcc.tier,
                      platformType: destAcc.platformType,
                      platformAccount: destAcc.platformAccount,
                      subscriptionChannel: destAcc.subscriptionChannel,
                      periodEndDate: bound
                        ? destAcc.renewalDate
                        : e.periodEndDate,
                      subtitle: `${svcMeta.name} · ${e.date} → ${
                        bound
                          ? destAcc.renewalDate
                          : e.periodEndDate || customer.renewalDate
                      } (已平移至 ${destAcc.alias || destAcc.accountEmail})`,
                    }
                  : e
              );
            }
          }
        } else if (
          plan.mode === 'batch_normal_offboard' ||
          plan.mode === 'batch_early_offboard'
        ) {
          for (const { service, customer } of activeCustomerItems) {
            const bound = isAccountBoundService(service.type);
            const plannedExpiry = getEffectiveCustomerRenewalDate(
              customer,
              service.type,
              targetAcc.renewalDate
            );
            const isEarlyPlan = plan.mode === 'batch_early_offboard';
            const rawCustRefund = isEarlyPlan
              ? plan.refunds.find(
                  (r) =>
                    r.customerId === customer.id &&
                    r.sourceServiceId === service.id
                )?.refundAmount ?? 0
              : 0;
            const safeCustRefund = isEarlyPlan
              ? Math.max(0, Number(rawCustRefund.toFixed(2)))
              : 0;
            const custOffboardMode: 'normal' | 'early' =
              isEarlyPlan && safeCustRefund > 0 ? 'early' : 'normal';
            const effectiveCustEnd = bound
              ? params.offboardDate
              : isEarlyPlan
              ? params.offboardDate
              : plannedExpiry;
            const custName = getCustomerDisplayName(customer);
            const svcMeta = SERVICE_CATALOG[service.type];

            const existingCustLedgerIdx = customer.activeLedgerEntryId
              ? workingLedger.findIndex(
                  (e) => e.id === customer.activeLedgerEntryId
                )
              : -1;

            let linkedCustLedgerId: string;
            if (existingCustLedgerIdx >= 0) {
              const existing = workingLedger[existingCustLedgerIdx];
              linkedCustLedgerId = existing.id;
              const origAmt = existing.originalAmount ?? existing.amount;
              const updatedAmt =
                custOffboardMode === 'early'
                  ? Math.max(0, Number((origAmt - safeCustRefund).toFixed(2)))
                  : origAmt;
              workingLedger[existingCustLedgerIdx] = {
                ...existing,
                serviceStatus:
                  custOffboardMode === 'early' ? 'early_ended' : 'completed',
                originalAmount: origAmt,
                refundAmount:
                  custOffboardMode === 'early' ? safeCustRefund : 0,
                refundDate:
                  custOffboardMode === 'early'
                    ? params.offboardDate
                    : undefined,
                amount: updatedAmt,
                periodEndDate: effectiveCustEnd,
                subtitle: `${svcMeta.name} · ${existing.date} → ${effectiveCustEnd} (${targetAcc.alias || targetAcc.accountEmail})`,
              };
            } else {
              linkedCustLedgerId = generateId('led');
              const fallbackBillDate = inferInitialCycleStartDate({
                startDate: customer.startDate,
                expiryDate: plannedExpiry,
                isAccountBound: bound,
              });
              const netCustPrice = Math.max(
                0,
                Number((customer.price - safeCustRefund).toFixed(2))
              );
              workingLedger = [
                {
                  id: linkedCustLedgerId,
                  type: 'income',
                  category:
                    custOffboardMode === 'normal'
                      ? 'customer_offboard_normal'
                      : 'customer_offboard_early',
                  serviceStatus:
                    custOffboardMode === 'early' ? 'early_ended' : 'completed',
                  date: fallbackBillDate,
                  periodEndDate: effectiveCustEnd,
                  createdAt: nowIso,
                  amount: netCustPrice,
                  originalAmount: customer.price,
                  refundAmount:
                    custOffboardMode === 'early' ? safeCustRefund : 0,
                  refundDate:
                    custOffboardMode === 'early'
                      ? params.offboardDate
                      : undefined,
                  currency: customer.currency,
                  product: targetAcc.product,
                  accountId: targetAcc.id,
                  accountLabel: targetAcc.alias || targetAcc.accountEmail,
                  accountEmail: targetAcc.accountEmail,
                  accountAlias: targetAcc.alias,
                  tier: targetAcc.tier,
                  platformType: targetAcc.platformType,
                  platformAccount: targetAcc.platformAccount,
                  subscriptionChannel: targetAcc.subscriptionChannel,
                  serviceType: service.type,
                  customerId: customer.id,
                  archiveId: customer.archiveId,
                  customerSnapshot: {
                    wechatNickname: customer.wechatNickname,
                    wechatId: customer.wechatId,
                    phone: customer.phone,
                    note: customer.note,
                    googleEmails: customer.googleEmails,
                  },
                  title: `${custName} · 上车收款`,
                  subtitle: `${svcMeta.name} · ${fallbackBillDate} → ${effectiveCustEnd} (${targetAcc.alias || targetAcc.accountEmail})`,
                },
                ...workingLedger,
              ];
            }

            const resolvedHistStartDate =
              customer.startDate ||
              (existingCustLedgerIdx >= 0
                ? workingLedger[existingCustLedgerIdx].date
                : inferInitialCycleStartDate({
                    startDate: customer.startDate,
                    expiryDate: plannedExpiry,
                    isAccountBound: bound,
                  }));

            newHistoryRecords.push({
              id: generateId('hist'),
              originalCustomerId: customer.id,
              archiveId: customer.archiveId,
              name: custName,
              wechatNickname: customer.wechatNickname,
              wechatId: customer.wechatId,
              phone: customer.phone,
              note: customer.note,
              googleEmails: customer.googleEmails,
              product: targetAcc.product,
              accountId: targetAcc.id,
              accountEmail: targetAcc.accountEmail,
              accountAlias: targetAcc.alias,
              serviceType: service.type,
              flowMode: customer.flowMode ?? service.flowMode,
              startDate: resolvedHistStartDate,
              plannedExpiryDate: plannedExpiry,
              offboardDate: params.offboardDate,
              effectiveEndDate: effectiveCustEnd,
              offboardMode: custOffboardMode,
              originalPrice: customer.price,
              refundAmount: safeCustRefund,
              netPrice: Math.max(
                0,
                Number((customer.price - safeCustRefund).toFixed(2))
              ),
              currency: customer.currency,
              ledgerEntryId: linkedCustLedgerId,
              createdAt: nowIso,
            });
          }
        }
      }

      // 2. 结算 AI 账号自身的当期成本账单（支持退回平台余额池 vs 退回付款信用卡冲减原支出）
      const effPlatType = params.overridePlatformType ?? targetAcc.platformType;
      const effPlatAccount = (
        params.overridePlatformAccount ?? targetAcc.platformAccount
      ).trim();
      const effPaymentCard =
        effPlatType === 'google_play'
          ? targetAcc.paymentCard?.trim() || undefined
          : undefined;
      const effRefundDest: ExpenseRefundDestination =
        params.refundDestination ?? 'platform_balance';
      const safeRawRefund =
        params.mode === 'early'
          ? Math.max(0, Number(params.refundToPlatformAmount.toFixed(2)))
          : 0;
      const safePlatRefund =
        effRefundDest === 'platform_balance' ? safeRawRefund : 0;
      const safeCardRefund =
        effRefundDest === 'payment_card' ? safeRawRefund : 0;
      const effectiveAccEndDate =
        params.mode === 'early' ? params.offboardDate : targetAcc.renewalDate;

      const accLedgerIdx = targetAcc.activeLedgerEntryId
        ? workingLedger.findIndex((e) => e.id === targetAcc.activeLedgerEntryId)
        : -1;

      let linkedAccLedgerId: string | undefined;
      if (accLedgerIdx >= 0) {
        const existing = workingLedger[accLedgerIdx];
        linkedAccLedgerId = existing.id;
        const origAmt = existing.originalAmount ?? existing.amount;
        const cashPaid = Math.max(
          0,
          Number((origAmt - (existing.platformCreditUsed ?? 0)).toFixed(2))
        );
        const settledAmount =
          safeCardRefund > 0
            ? Math.max(0, Number((cashPaid - safeCardRefund).toFixed(2)))
            : existing.amount;
        workingLedger[accLedgerIdx] = {
          ...existing,
          serviceStatus:
            params.mode === 'early' && safeRawRefund > 0
              ? 'early_ended'
              : 'completed',
          originalAmount: origAmt,
          amount: settledAmount,
          platformRefundAmount: safePlatRefund > 0 ? safePlatRefund : undefined,
          platformRefundDate:
            safePlatRefund > 0 ? params.offboardDate : undefined,
          cardRefundAmount: safeCardRefund > 0 ? safeCardRefund : undefined,
          cardRefundDate: safeCardRefund > 0 ? params.offboardDate : undefined,
          periodEndDate: effectiveAccEndDate,
          platformType: effPlatType,
          platformAccount: effPlatAccount || existing.platformAccount,
          paymentCard: effPaymentCard ?? existing.paymentCard,
          subtitle: `${PRODUCT_CATALOG[targetAcc.product].name} ${targetAcc.tier} · ${existing.date} → ${effectiveAccEndDate} (${PLATFORM_CATALOG[effPlatType].shortLabel}${effPaymentCard ? ` · 💳${effPaymentCard}` : ''}${safePlatRefund > 0 ? ' · 退回平台' : safeCardRefund > 0 ? ' · 退回信用卡' : ''})`,
        };
      } else if (targetAcc.price > 0 || safeRawRefund > 0) {
        linkedAccLedgerId = generateId('led');
        const fallbackBillDate = inferInitialCycleStartDate({
          expiryDate: targetAcc.renewalDate,
        });
        const basePrice = Number(targetAcc.price.toFixed(2));
        const settledFallbackAmt =
          safeCardRefund > 0
            ? Math.max(0, Number((basePrice - safeCardRefund).toFixed(2)))
            : basePrice;
        workingLedger = [
          {
            id: linkedAccLedgerId,
            type: 'expense',
            category:
              params.mode === 'early' && safeRawRefund > 0
                ? 'account_offboard_early'
                : 'account_offboard_normal',
            serviceStatus:
              params.mode === 'early' && safeRawRefund > 0
                ? 'early_ended'
                : 'completed',
            date: fallbackBillDate,
            periodEndDate: effectiveAccEndDate,
            createdAt: nowIso,
            amount: settledFallbackAmt,
            originalAmount: basePrice,
            platformRefundAmount:
              safePlatRefund > 0 ? safePlatRefund : undefined,
            platformRefundDate:
              safePlatRefund > 0 ? params.offboardDate : undefined,
            cardRefundAmount: safeCardRefund > 0 ? safeCardRefund : undefined,
            cardRefundDate:
              safeCardRefund > 0 ? params.offboardDate : undefined,
            currency: targetAcc.currency,
            product: targetAcc.product,
            accountId: targetAcc.id,
            accountLabel: targetAcc.alias || targetAcc.accountEmail,
            accountEmail: targetAcc.accountEmail,
            accountAlias: targetAcc.alias,
            tier: targetAcc.tier,
            platformType: effPlatType,
            platformAccount: effPlatAccount,
            paymentCard: effPaymentCard,
            subscriptionChannel: targetAcc.subscriptionChannel,
            title: `${targetAcc.alias || targetAcc.accountEmail} · 账号开号成本`,
            subtitle: `${PRODUCT_CATALOG[targetAcc.product].name} ${targetAcc.tier} · ${fallbackBillDate} → ${effectiveAccEndDate} (${PLATFORM_CATALOG[effPlatType].shortLabel}${effPaymentCard ? ` · 💳${effPaymentCard}` : ''}${safePlatRefund > 0 ? ' · 退回平台' : safeCardRefund > 0 ? ' · 退回信用卡' : ''})`,
          },
          ...workingLedger,
        ];
      }

      // 3. 将按比例退回的金额记入对应平台账号余额池，并确保持久化该平台号
      let nextPlatforms = savedPlatformAccounts;
      if (effPlatAccount) {
        const pKey = `${effPlatType}::${effPlatAccount.toLowerCase()}`;
        if (!nextPlatforms.some((p) => p.key === pKey)) {
          nextPlatforms = [
            ...nextPlatforms,
            {
              key: pKey,
              platformType: effPlatType,
              platformAccount: effPlatAccount,
              createdAt: nowIso,
            },
          ];
        }
      }

      let nextPlatformBalances: PlatformBalanceRecord[] | undefined;
      if (params.mode === 'early' && safePlatRefund > 0 && effPlatAccount) {
        const refundRec: PlatformBalanceRecord = {
          id: generateId('pbal'),
          type: 'refund_in',
          source: 'account_offboard',
          date: params.offboardDate,
          createdAt: nowIso,
          platformType: effPlatType,
          platformAccount: effPlatAccount,
          currency: targetAcc.currency,
          amount: safePlatRefund,
          product: targetAcc.product,
          accountId: targetAcc.id,
          accountLabel: targetAcc.alias || targetAcc.accountEmail,
          accountEmail: targetAcc.accountEmail,
          subscriptionChannel: targetAcc.subscriptionChannel,
          tier: targetAcc.tier,
          linkedLedgerEntryId: linkedAccLedgerId,
          note: `${targetAcc.alias || targetAcc.accountEmail} 退出退回平台`,
        };
        nextPlatformBalances = [refundRec, ...platformBalanceRecords];
      }

      // 4. 移除已退出的 AI 账号，并将平移客户挂载至目标账号对应服务槽位
      const nextAccounts = accounts
        .filter((acc) => acc.id !== targetAcc.id)
        .map((acc) => {
          const incoming = incomingTransfers.get(acc.id);
          if (!incoming || incoming.length === 0) return acc;

          const updatedServices = acc.services.map((svc) => {
            const matchedCusts = incoming
              .filter((item) => item.sourceServiceType === svc.type)
              .map((item) => ({
                ...item.customer,
                renewalDate: isAccountBoundService(svc.type)
                  ? acc.renewalDate
                  : item.customer.renewalDate,
              }));
            if (matchedCusts.length === 0) return svc;

            const mergedCustomers = [...svc.customers, ...matchedCusts];
            const nextCarSize =
              svc.type === 'antigravity_family' &&
              mergedCustomers.length > (svc.carSize ?? 5) &&
              mergedCustomers.length <= 5
                ? (mergedCustomers.length as CarSize)
                : svc.carSize;

            return {
              ...svc,
              carSize: nextCarSize,
              soldUntilDate: isAccountBoundService(svc.type)
                ? acc.renewalDate
                : svc.soldUntilDate,
              customers: mergedCustomers,
            };
          });

          return {
            ...acc,
            updatedAt: nowIso,
            services: updatedServices,
          };
        });

      if (focusedGroup?.id === targetAcc.id) {
        setFocusedGroup(null);
      }

      // 5. 自动记录退出日期、末期订阅起算日及「平台账号 ↔ AI账号 + 订阅途径」历史绑定信息
      const resolvedAccCycleStart =
        accLedgerIdx >= 0 && isValidDateString(workingLedger[accLedgerIdx].date)
          ? workingLedger[accLedgerIdx].date
          : inferInitialCycleStartDate({ expiryDate: targetAcc.renewalDate });

      let nextChannelBindings: PlatformChannelBindingRecord[] | undefined;
      if (effPlatAccount) {
        const cleanPlatLower = effPlatAccount.toLowerCase();
        const cleanEmailLower = targetAcc.accountEmail.trim().toLowerCase();
        const bindingRec: PlatformChannelBindingRecord = {
          id: generateId('pbind'),
          status: 'active',
          lastCycleStartDate: resolvedAccCycleStart,
          plannedRenewalDate: targetAcc.renewalDate,
          linkedLedgerEntryId: linkedAccLedgerId,
          exitDate: params.offboardDate,
          exitMode: params.mode,
          platformType: effPlatType,
          platformAccount: effPlatAccount,
          paymentCard: effPaymentCard,
          product: targetAcc.product,
          accountEmail: targetAcc.accountEmail.trim(),
          accountAlias: targetAcc.alias,
          subscriptionChannel: targetAcc.subscriptionChannel,
          tier: targetAcc.tier,
          price: targetAcc.price,
          currency: targetAcc.currency,
          refundToPlatformAmount: params.mode === 'early' ? safePlatRefund : 0,
          createdAt: nowIso,
        };
        const dedupedOld = platformChannelBindings.filter(
          (b) =>
            !(
              b.platformType === effPlatType &&
              b.platformAccount.trim().toLowerCase() === cleanPlatLower &&
              b.product === targetAcc.product &&
              b.subscriptionChannel === targetAcc.subscriptionChannel &&
              b.accountEmail.trim().toLowerCase() === cleanEmailLower
            )
        );
        nextChannelBindings = [bindingRec, ...dedupedOld];
      }

      await persistAccounts(nextAccounts, {
        nextPlatforms,
        nextLedger: workingLedger,
        nextHistory:
          newHistoryRecords.length > 0
            ? [...newHistoryRecords, ...customerHistory]
            : undefined,
        nextPlatformBalances,
        nextChannelBindings,
      });
    },
    [
      accounts,
      ledgerEntries,
      customerHistory,
      savedPlatformAccounts,
      platformBalanceRecords,
      platformChannelBindings,
      focusedGroup,
      persistAccounts,
    ]
  );

  /**
   * 同一 AI 账号原位「退订重订（换绑重续）」：
   * 1. 结算旧订阅当期账单：支持退回 Apple ID 等平台余额池（不冲减原实付，写入 refund_in），或退回 Google Play 付款信用卡（直接冲减原支出单实付净额 amount）
   * 2. 开启新订阅账单：可保持原平台或换平台、换途径、换信用卡、改价格/币种；同平台同币种下刚刚退回余额池的金额可当场直接抵扣
   * 3. 车上在车客户原位保留不变；Colab（累加新1月点数）与 Flow（清零旧点并发放新1月点数）若当前无客占车则自动解除旧周期已售完标记恢复待售提醒，若有客在车则随号顺延至新到期日
   */
  const resubscribeAccount = useCallback(
    async (params: ResubscribeAccountParams) => {
      const targetAcc = accounts.find((a) => a.id === params.accountId);
      if (!targetAcc) return;

      const nowIso = new Date().toISOString();
      const todayStr = toDateString(new Date());
      let workingLedger = [...ledgerEntries];
      let workingPlatformBalances = [...platformBalanceRecords];
      let balancesChanged = false;

      const accLabel = targetAcc.alias || targetAcc.accountEmail;

      // 1. 结算旧订阅周期账单
      const oldPlatType =
        params.oldOverridePlatformType ?? targetAcc.platformType;
      const oldPlatAccount = (
        params.oldOverridePlatformAccount ?? targetAcc.platformAccount
      ).trim();
      const oldPaymentCard =
        oldPlatType === 'google_play'
          ? targetAcc.paymentCard?.trim() || undefined
          : undefined;
      const safeOldRefund =
        params.oldSettlementMode === 'early'
          ? Math.max(0, Number(params.oldRefundAmount.toFixed(2)))
          : 0;
      const oldPlatRefund =
        params.refundDestination === 'platform_balance' ? safeOldRefund : 0;
      const oldCardRefund =
        params.refundDestination === 'payment_card' ? safeOldRefund : 0;

      const oldLedgerIdx = targetAcc.activeLedgerEntryId
        ? workingLedger.findIndex((e) => e.id === targetAcc.activeLedgerEntryId)
        : -1;

      let linkedOldLedgerId: string | undefined;
      let resolvedOldCycleStart: string;

      if (oldLedgerIdx >= 0) {
        const existing = workingLedger[oldLedgerIdx];
        linkedOldLedgerId = existing.id;
        resolvedOldCycleStart = isValidDateString(existing.date)
          ? existing.date
          : inferInitialCycleStartDate({ expiryDate: targetAcc.renewalDate });
        const origAmt = existing.originalAmount ?? existing.amount;
        const cashPaid = Math.max(
          0,
          Number((origAmt - (existing.platformCreditUsed ?? 0)).toFixed(2))
        );
        const settledOldAmt =
          oldCardRefund > 0
            ? Math.max(0, Number((cashPaid - oldCardRefund).toFixed(2)))
            : existing.amount;

        workingLedger[oldLedgerIdx] = {
          ...existing,
          serviceStatus: safeOldRefund > 0 ? 'early_ended' : 'completed',
          originalAmount: origAmt,
          amount: settledOldAmt,
          platformRefundAmount: oldPlatRefund > 0 ? oldPlatRefund : undefined,
          platformRefundDate:
            oldPlatRefund > 0 ? params.rebindDate : undefined,
          cardRefundAmount: oldCardRefund > 0 ? oldCardRefund : undefined,
          cardRefundDate: oldCardRefund > 0 ? params.rebindDate : undefined,
          periodEndDate: params.rebindDate,
          platformType: oldPlatType,
          platformAccount: oldPlatAccount || existing.platformAccount,
          paymentCard: oldPaymentCard ?? existing.paymentCard,
          subtitle: `${PRODUCT_CATALOG[targetAcc.product].name} ${targetAcc.tier} · ${existing.date} → ${params.rebindDate} (${PLATFORM_CATALOG[oldPlatType].shortLabel}${oldPaymentCard ? ` · 💳${oldPaymentCard}` : ''}${oldPlatRefund > 0 ? ' · 退回平台重订' : oldCardRefund > 0 ? ' · 退回信用卡重订' : ' · 退订重开'})`,
        };
      } else {
        resolvedOldCycleStart = inferInitialCycleStartDate({
          expiryDate: targetAcc.renewalDate,
        });
        if (targetAcc.price > 0 || safeOldRefund > 0) {
          linkedOldLedgerId = generateId('led');
          const baseOldPrice = Number(targetAcc.price.toFixed(2));
          const settledFallbackAmt =
            oldCardRefund > 0
              ? Math.max(0, Number((baseOldPrice - oldCardRefund).toFixed(2)))
              : baseOldPrice;
          workingLedger = [
            {
              id: linkedOldLedgerId,
              type: 'expense',
              category:
                safeOldRefund > 0
                  ? 'account_offboard_early'
                  : 'account_offboard_normal',
              serviceStatus: safeOldRefund > 0 ? 'early_ended' : 'completed',
              date: resolvedOldCycleStart,
              periodEndDate: params.rebindDate,
              createdAt: nowIso,
              amount: settledFallbackAmt,
              originalAmount: baseOldPrice,
              platformRefundAmount:
                oldPlatRefund > 0 ? oldPlatRefund : undefined,
              platformRefundDate:
                oldPlatRefund > 0 ? params.rebindDate : undefined,
              cardRefundAmount: oldCardRefund > 0 ? oldCardRefund : undefined,
              cardRefundDate:
                oldCardRefund > 0 ? params.rebindDate : undefined,
              currency: targetAcc.currency,
              product: targetAcc.product,
              accountId: targetAcc.id,
              accountLabel: accLabel,
              accountEmail: targetAcc.accountEmail,
              accountAlias: targetAcc.alias,
              tier: targetAcc.tier,
              platformType: oldPlatType,
              platformAccount: oldPlatAccount,
              paymentCard: oldPaymentCard,
              subscriptionChannel: targetAcc.subscriptionChannel,
              title: `${accLabel} · 原订阅退订结算`,
              subtitle: `${PRODUCT_CATALOG[targetAcc.product].name} ${targetAcc.tier} · ${resolvedOldCycleStart} → ${params.rebindDate} (${PLATFORM_CATALOG[oldPlatType].shortLabel}${oldPaymentCard ? ` · 💳${oldPaymentCard}` : ''}${oldPlatRefund > 0 ? ' · 退回平台重订' : oldCardRefund > 0 ? ' · 退回信用卡重订' : ' · 退订重开'})`,
            },
            ...workingLedger,
          ];
        }
      }

      // 2. 若旧订阅退回平台余额池，先入账 refund_in（同平台同币种重订时当场即可抵扣）
      if (oldPlatRefund > 0 && oldPlatAccount) {
        const refundRec: PlatformBalanceRecord = {
          id: generateId('pbal'),
          type: 'refund_in',
          source: 'account_resubscribe',
          date: params.rebindDate,
          createdAt: nowIso,
          platformType: oldPlatType,
          platformAccount: oldPlatAccount,
          currency: targetAcc.currency,
          amount: oldPlatRefund,
          product: targetAcc.product,
          accountId: targetAcc.id,
          accountLabel: accLabel,
          accountEmail: targetAcc.accountEmail,
          subscriptionChannel: targetAcc.subscriptionChannel,
          tier: targetAcc.tier,
          linkedLedgerEntryId: linkedOldLedgerId,
          note: `${accLabel} 退订退回平台`,
        };
        workingPlatformBalances = [refundRec, ...workingPlatformBalances];
        balancesChanged = true;
      }

      // 3. 计算新订阅成本及平台退回余额抵扣并生成新一期支出单
      const cleanNewPlat = params.newPlatformAccount.trim();
      const cleanNewCard =
        params.newPlatformType === 'google_play'
          ? params.newPaymentCard?.trim() || undefined
          : undefined;
      const newTotalCost = Math.max(0, Number(params.newPrice.toFixed(2)));

      let availNewCredit = 0;
      if (cleanNewPlat) {
        const cleanNewPlatLower = cleanNewPlat.toLowerCase();
        let sumIn = 0;
        let sumOut = 0;
        for (const r of workingPlatformBalances) {
          if (
            r.platformType === params.newPlatformType &&
            r.platformAccount.trim().toLowerCase() === cleanNewPlatLower &&
            r.currency === params.newCurrency
          ) {
            if (r.type === 'refund_in') sumIn += r.amount;
            else sumOut += r.amount;
          }
        }
        availNewCredit = Math.max(0, Number((sumIn - sumOut).toFixed(2)));
      }

      const requestedNewCredit = params.newPlatformCreditUsed ?? 0;
      const usedNewCredit = Math.max(
        0,
        Math.min(
          newTotalCost,
          availNewCredit,
          Number(
            (Number.isFinite(requestedNewCredit)
              ? requestedNewCredit
              : 0
            ).toFixed(2)
          )
        )
      );
      const newRecharge = Math.max(
        0,
        Number((newTotalCost - usedNewCredit).toFixed(2))
      );

      let newActiveLedgerId: string | undefined;
      if (newTotalCost > 0) {
        newActiveLedgerId = generateId('led');
        const newExpenseEntry: LedgerEntry = {
          id: newActiveLedgerId,
          type: 'expense',
          category: 'account_resubscribe',
          serviceStatus:
            params.newRenewalDate <= todayStr ? 'completed' : 'in_progress',
          date: params.rebindDate,
          periodEndDate: params.newRenewalDate,
          createdAt: nowIso,
          amount: newRecharge,
          originalAmount: newTotalCost,
          platformCreditUsed: usedNewCredit > 0 ? usedNewCredit : undefined,
          newRechargeAmount: usedNewCredit > 0 ? newRecharge : undefined,
          currency: params.newCurrency,
          product: targetAcc.product,
          accountId: targetAcc.id,
          accountLabel: accLabel,
          accountEmail: targetAcc.accountEmail,
          accountAlias: targetAcc.alias,
          tier: params.newTier,
          platformType: params.newPlatformType,
          platformAccount: cleanNewPlat,
          paymentCard: cleanNewCard,
          subscriptionChannel: params.newSubscriptionChannel,
          title: `${accLabel} · 退订重开新订阅`,
          subtitle: `${PRODUCT_CATALOG[targetAcc.product].name} ${params.newTier} · ${params.rebindDate} → ${params.newRenewalDate} (${PLATFORM_CATALOG[params.newPlatformType].shortLabel}${cleanNewCard ? ` · 💳${cleanNewCard}` : ''})`,
        };
        workingLedger = [newExpenseEntry, ...workingLedger];

        if (usedNewCredit > 0 && cleanNewPlat) {
          const creditRec: PlatformBalanceRecord = {
            id: generateId('pbal'),
            type: 'credit_use',
            source: 'account_resubscribe',
            date: params.rebindDate,
            createdAt: nowIso,
            platformType: params.newPlatformType,
            platformAccount: cleanNewPlat,
            currency: params.newCurrency,
            amount: usedNewCredit,
            product: targetAcc.product,
            accountId: targetAcc.id,
            accountLabel: accLabel,
            accountEmail: targetAcc.accountEmail,
            subscriptionChannel: params.newSubscriptionChannel,
            tier: params.newTier,
            linkedLedgerEntryId: newActiveLedgerId,
            note: `退订重开抵扣 (${accLabel})`,
          };
          workingPlatformBalances = [creditRec, ...workingPlatformBalances];
          balancesChanged = true;
        }
      }

      // 4. 同步在车客户服务中账单元数据与 Colab / Flow 随号周期
      const activeCustLedgerMap = new Map<
        string,
        { serviceType: ServiceType; bound: boolean }
      >();
      for (const svc of targetAcc.services) {
        const bound = isAccountBoundService(svc.type);
        for (const cust of svc.customers) {
          if (cust.activeLedgerEntryId) {
            activeCustLedgerMap.set(cust.activeLedgerEntryId, {
              serviceType: svc.type,
              bound,
            });
          }
        }
      }

      if (activeCustLedgerMap.size > 0) {
        workingLedger = workingLedger.map((e) => {
          const hit = activeCustLedgerMap.get(e.id);
          if (!hit || e.serviceStatus !== 'in_progress') return e;
          const nextEnd = hit.bound ? params.newRenewalDate : e.periodEndDate;
          return {
            ...e,
            tier: params.newTier,
            platformType: params.newPlatformType,
            platformAccount: cleanNewPlat,
            paymentCard: cleanNewCard,
            subscriptionChannel: params.newSubscriptionChannel,
            periodEndDate: nextEnd,
            subtitle: hit.bound
              ? syncSubtitlePeriodRange(e.subtitle, {
                  startDate: e.date,
                  endDate: params.newRenewalDate,
                  serviceName: SERVICE_CATALOG[hit.serviceType].name,
                  accountLabel: accLabel,
                })
              : e.subtitle,
          };
        });
      }

      // 5. 原位更新 AI 账号与服务槽位（客户全部留在车上；Colab/Flow 无人占车时清空 soldUntilDate 恢复新点数空位提醒）
      const nextAccounts = accounts.map((acc) => {
        if (acc.id !== targetAcc.id) return acc;
        const updatedServices = acc.services.map((svc) => {
          if (!isAccountBoundService(svc.type)) {
            return svc;
          }
          if (svc.customers.length === 0) {
            return {
              ...svc,
              soldUntilDate: undefined,
            };
          }
          return {
            ...svc,
            soldUntilDate: params.newRenewalDate,
            customers: svc.customers.map((c) => ({
              ...c,
              renewalDate: params.newRenewalDate,
            })),
          };
        });

        return {
          ...acc,
          platformType: params.newPlatformType,
          platformAccount: cleanNewPlat,
          paymentCard: cleanNewCard,
          subscriptionChannel: params.newSubscriptionChannel,
          tier: params.newTier,
          price: newTotalCost,
          currency: params.newCurrency,
          renewalDate: params.newRenewalDate,
          services: updatedServices,
          activeLedgerEntryId: newActiveLedgerId,
          updatedAt: nowIso,
        };
      });

      // 6. 持久化新旧平台账号记录 & 处理平台途径历史绑定（若换了平台号或途径则留存旧绑定，并消纳新组合的旧退出绑定）
      let nextPlatforms = savedPlatformAccounts;
      const ensureSavedPlat = (
        pType: PaymentPlatform,
        pAcc: string
      ) => {
        if (!pAcc) return;
        const pKey = `${pType}::${pAcc.toLowerCase()}`;
        if (!nextPlatforms.some((p) => p.key === pKey)) {
          nextPlatforms = [
            ...nextPlatforms,
            {
              key: pKey,
              platformType: pType,
              platformAccount: pAcc,
              createdAt: nowIso,
            },
          ];
        }
      };
      ensureSavedPlat(oldPlatType, oldPlatAccount);
      ensureSavedPlat(params.newPlatformType, cleanNewPlat);

      const cleanEmailLower = targetAcc.accountEmail.trim().toLowerCase();
      const cleanOldPlatLower = oldPlatAccount.toLowerCase();
      const cleanNewPlatLower = cleanNewPlat.toLowerCase();
      const switchedPlatformOrChannel =
        oldPlatType !== params.newPlatformType ||
        cleanOldPlatLower !== cleanNewPlatLower ||
        targetAcc.subscriptionChannel !== params.newSubscriptionChannel;

      let workingBindings = platformChannelBindings.filter((b) => {
        // 新订阅重新占用的平台+途径组合：自动消纳旧退出绑定
        if (
          cleanNewPlatLower &&
          b.platformType === params.newPlatformType &&
          b.platformAccount.trim().toLowerCase() === cleanNewPlatLower &&
          b.product === targetAcc.product &&
          b.subscriptionChannel === params.newSubscriptionChannel &&
          b.accountEmail.trim().toLowerCase() === cleanEmailLower
        ) {
          return false;
        }
        // 若即将写入旧平台+旧途径的新退出记录，先去重同组合旧记录
        if (
          switchedPlatformOrChannel &&
          cleanOldPlatLower &&
          b.platformType === oldPlatType &&
          b.platformAccount.trim().toLowerCase() === cleanOldPlatLower &&
          b.product === targetAcc.product &&
          b.subscriptionChannel === targetAcc.subscriptionChannel &&
          b.accountEmail.trim().toLowerCase() === cleanEmailLower
        ) {
          return false;
        }
        return true;
      });

      let bindingsChanged =
        workingBindings.length !== platformChannelBindings.length;

      if (switchedPlatformOrChannel && oldPlatAccount) {
        const oldBindingRec: PlatformChannelBindingRecord = {
          id: generateId('pbind'),
          status: 'active',
          lastCycleStartDate: resolvedOldCycleStart,
          plannedRenewalDate: targetAcc.renewalDate,
          linkedLedgerEntryId: linkedOldLedgerId,
          exitDate: params.rebindDate,
          exitMode: safeOldRefund > 0 ? 'early' : 'normal',
          platformType: oldPlatType,
          platformAccount: oldPlatAccount,
          paymentCard: oldPaymentCard,
          product: targetAcc.product,
          accountEmail: targetAcc.accountEmail.trim(),
          accountAlias: targetAcc.alias,
          subscriptionChannel: targetAcc.subscriptionChannel,
          tier: targetAcc.tier,
          price: targetAcc.price,
          currency: targetAcc.currency,
          refundToPlatformAmount: oldPlatRefund > 0 ? oldPlatRefund : 0,
          createdAt: nowIso,
        };
        workingBindings = [oldBindingRec, ...workingBindings];
        bindingsChanged = true;
      }

      await persistAccounts(nextAccounts, {
        nextPlatforms,
        nextLedger: workingLedger,
        nextPlatformBalances: balancesChanged
          ? workingPlatformBalances
          : undefined,
        nextChannelBindings: bindingsChanged ? workingBindings : undefined,
      });
    },
    [
      accounts,
      ledgerEntries,
      savedPlatformAccounts,
      platformBalanceRecords,
      platformChannelBindings,
      persistAccounts,
    ]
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

  /**
   * 新增/编辑客户：
   * - 新增时默认立即写入一笔「服务中（未完结）」当期收款账单
   * - 原子维护客户档案（新客户自动建档；老客户关联 archiveId 并按确认项同步微信号/手机号/多条备注/多个谷歌号）
   */
  const upsertCustomer: WorkbenchContextValue['upsertCustomer'] = useCallback(
    async (accountId, serviceId, customerDraft, options) => {
      const identity = normalizeCustomerIdentityDraft(customerDraft);
      const cleanStart = customerDraft.startDate?.trim() || undefined;
      const nowIso = new Date().toISOString();
      const todayStr = toDateString(new Date());

      const targetAcc = accounts.find((a) => a.id === accountId);
      const targetSvc = targetAcc?.services.find((s) => s.id === serviceId);

      // 处理客户档案关联与同步
      const syncOpt = options?.archiveSync ?? { mode: 'auto_create_if_new' };
      let resolvedArchiveId = customerDraft.archiveId;
      let nextArchives: CustomerArchiveRecord[] | undefined;
      let syncedSingleOverride: {
        archiveId: string;
        wechatNickname?: string;
        wechatId?: string;
        phone?: string;
      } | null = null;

      if (
        syncOpt.mode === 'link_and_update_archive' &&
        syncOpt.targetArchiveId
      ) {
        const targetArch = customerArchives.find(
          (a) => a.id === syncOpt.targetArchiveId
        );
        if (targetArch) {
          resolvedArchiveId = targetArch.id;
          const nextNick =
            syncOpt.updateSingleFields?.wechatNickname !== undefined
              ? syncOpt.updateSingleFields.wechatNickname.trim() || undefined
              : targetArch.wechatNickname || identity.wechatNickname;
          const nextWx =
            syncOpt.updateSingleFields?.wechatId !== undefined
              ? syncOpt.updateSingleFields.wechatId.trim() || undefined
              : targetArch.wechatId || identity.wechatId;
          const nextPh =
            syncOpt.updateSingleFields?.phone !== undefined
              ? syncOpt.updateSingleFields.phone.trim() || undefined
              : targetArch.phone || identity.phone;
          const nextNotes = sanitizeNotes([
            ...targetArch.notes,
            ...(syncOpt.appendNotes ?? []),
          ]);
          const nextEmails = sanitizeGoogleEmails([
            ...targetArch.googleEmails,
            ...(syncOpt.appendGoogleEmails ?? []),
          ]);

          const updatedArch: CustomerArchiveRecord = {
            ...targetArch,
            wechatNickname: nextNick,
            wechatId: nextWx,
            phone: nextPh,
            notes: nextNotes,
            googleEmails: nextEmails,
            updatedAt: nowIso,
          };
          nextArchives = customerArchives.map((a) =>
            a.id === targetArch.id ? updatedArch : a
          );

          if (syncOpt.syncOtherServicesSingleFields) {
            syncedSingleOverride = {
              archiveId: targetArch.id,
              wechatNickname: nextNick,
              wechatId: nextWx,
              phone: nextPh,
            };
          }
        }
      } else if (syncOpt.mode === 'auto_create_if_new') {
        const matched = findMatchingArchivesByStrongKeys(
          identity,
          customerArchives
        );
        if (matched.length > 0) {
          const hit = matched[0];
          resolvedArchiveId = hit.id;
          // 自动补全档案中原本为空的昵称（不覆盖已有强绑定或新增未确认项）
          if (!hit.wechatNickname && identity.wechatNickname) {
            nextArchives = customerArchives.map((a) =>
              a.id === hit.id
                ? {
                    ...a,
                    wechatNickname: identity.wechatNickname,
                    updatedAt: nowIso,
                  }
                : a
            );
          }
        } else if (hasAnyCustomerIdentity(identity)) {
          const newArchId = generateId('arch');
          resolvedArchiveId = newArchId;
          const createdArch: CustomerArchiveRecord = {
            id: newArchId,
            wechatNickname: identity.wechatNickname,
            wechatId: identity.wechatId,
            phone: identity.phone,
            notes: identity.note ? [identity.note] : [],
            googleEmails: identity.googleEmails ?? [],
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          nextArchives = [createdArch, ...customerArchives];
        }
      }

      let nextLedger: LedgerEntry[] | undefined;
      const createdCustId = customerDraft.id || generateId('cust');
      let newActiveLedgerId: string | undefined;

      if (!customerDraft.id && targetAcc && targetSvc) {
        const shouldRecord =
          options?.recordInitialIncome !== undefined
            ? options.recordInitialIncome
            : true;
        if (shouldRecord && customerDraft.price > 0) {
          const bound = isAccountBoundService(targetSvc.type);
          const effExpiry = bound
            ? targetAcc.renewalDate
            : customerDraft.renewalDate;
          const billDate =
            options?.initialIncomeDate ||
            inferInitialCycleStartDate({
              startDate: cleanStart,
              expiryDate: effExpiry,
              isAccountBound: bound,
            });
          const ledgerId = generateId('led');
          newActiveLedgerId = ledgerId;
          const svcMeta = SERVICE_CATALOG[targetSvc.type];

          const entry: LedgerEntry = {
            id: ledgerId,
            type: 'income',
            category: 'customer_onboard',
            serviceStatus: effExpiry <= todayStr ? 'completed' : 'in_progress',
            date: billDate,
            periodEndDate: effExpiry,
            createdAt: nowIso,
            amount: Number(customerDraft.price.toFixed(2)),
            originalAmount: Number(customerDraft.price.toFixed(2)),
            currency: customerDraft.currency,
            product: targetAcc.product,
            accountId: targetAcc.id,
            accountLabel: targetAcc.alias || targetAcc.accountEmail,
            accountEmail: targetAcc.accountEmail,
            accountAlias: targetAcc.alias,
            tier: targetAcc.tier,
            platformType: targetAcc.platformType,
            platformAccount: targetAcc.platformAccount,
            subscriptionChannel: targetAcc.subscriptionChannel,
            serviceType: targetSvc.type,
            customerId: createdCustId,
            archiveId: resolvedArchiveId,
            customerSnapshot: {
              wechatNickname: identity.wechatNickname,
              wechatId: identity.wechatId,
              phone: identity.phone,
              note: identity.note,
              googleEmails: identity.googleEmails,
            },
            title: `${identity.name} · 上车收款`,
            subtitle: `${svcMeta.name} · ${billDate} → ${effExpiry} (${targetAcc.alias || targetAcc.accountEmail})`,
          };
          nextLedger = [entry, ...ledgerEntries];
        }
      } else if (
        customerDraft.id &&
        (customerDraft.activeLedgerEntryId || syncedSingleOverride)
      ) {
        const prevCust = targetSvc?.customers.find(
          (c) => c.id === customerDraft.id
        );
        const bound = targetSvc ? isAccountBoundService(targetSvc.type) : false;
        const effExpiry =
          targetAcc && targetSvc
            ? bound
              ? targetAcc.renewalDate
              : customerDraft.renewalDate
            : customerDraft.renewalDate;
        const svcName = targetSvc
          ? SERVICE_CATALOG[targetSvc.type].name
          : undefined;
        const accLabel = targetAcc
          ? targetAcc.alias || targetAcc.accountEmail
          : undefined;

        const syncOldKeys = syncedSingleOverride
          ? new Set(
              extractStrongBindingKeys(
                customerArchives.find(
                  (a) => a.id === syncedSingleOverride!.archiveId
                )
              )
            )
          : null;

        nextLedger = ledgerEntries.map((e) => {
          if (
            customerDraft.activeLedgerEntryId &&
            e.id === customerDraft.activeLedgerEntryId
          ) {
            const shouldSyncStartDate =
              cleanStart &&
              isValidDateString(cleanStart) &&
              (e.category === 'customer_onboard' ||
                cleanStart !== prevCust?.startDate);
            const nextBillDate = shouldSyncStartDate ? cleanStart : e.date;
            const nextEndDate = isValidDateString(effExpiry)
              ? effExpiry
              : e.periodEndDate;
            const safeOrig = Number(customerDraft.price.toFixed(2));
            const safeRefund = e.refundAmount ?? 0;
            const nextAmt = Math.max(
              0,
              Number((safeOrig - safeRefund).toFixed(2))
            );

            return {
              ...e,
              date: nextBillDate,
              periodEndDate: nextEndDate,
              originalAmount: safeOrig,
              amount: nextAmt,
              currency: customerDraft.currency,
              archiveId: resolvedArchiveId,
              customerSnapshot: {
                wechatNickname: identity.wechatNickname,
                wechatId: identity.wechatId,
                phone: identity.phone,
                note: identity.note,
                googleEmails: identity.googleEmails,
              },
              title: replaceTitleSubjectPrefix(e.title, identity.name),
              subtitle: syncSubtitlePeriodRange(e.subtitle, {
                startDate: nextBillDate,
                endDate: nextEndDate,
                serviceName: svcName,
                accountLabel: accLabel,
              }),
            };
          }

          if (syncedSingleOverride && e.type === 'income') {
            const belongs =
              e.archiveId === syncedSingleOverride.archiveId ||
              e.customerId === customerDraft.id ||
              (syncOldKeys &&
                extractStrongBindingKeys(e.customerSnapshot).some((k) =>
                  syncOldKeys.has(k)
                ));
            if (belongs) {
              const mergedSnap = normalizeCustomerIdentityDraft({
                wechatNickname: syncedSingleOverride.wechatNickname,
                wechatId: syncedSingleOverride.wechatId,
                phone: syncedSingleOverride.phone,
                note: e.customerSnapshot?.note,
                googleEmails: e.customerSnapshot?.googleEmails,
              });
              return {
                ...e,
                archiveId: syncedSingleOverride.archiveId,
                customerSnapshot: {
                  wechatNickname: mergedSnap.wechatNickname,
                  wechatId: mergedSnap.wechatId,
                  phone: mergedSnap.phone,
                  note: mergedSnap.note,
                  googleEmails: mergedSnap.googleEmails,
                },
                title: replaceTitleSubjectPrefix(e.title, mergedSnap.name),
              };
            }
          }

          return e;
        });
      }

      const targetOldKeys = syncedSingleOverride
        ? new Set(
            extractStrongBindingKeys(
              customerArchives.find((a) => a.id === syncedSingleOverride!.archiveId)
            )
          )
        : null;

      const nextAccounts = accounts.map((acc) => {
        const isTargetAcc = acc.id === accountId;
        if (!isTargetAcc && !syncedSingleOverride) return acc;

        let changedInAcc = isTargetAcc;
        const nextServices = acc.services.map((svc) => {
          const isTargetSvc = isTargetAcc && svc.id === serviceId;
          if (isTargetSvc) {
            if (customerDraft.id) {
              return {
                ...svc,
                customers: svc.customers.map((c) =>
                  c.id === customerDraft.id
                    ? {
                        ...c,
                        ...customerDraft,
                        ...identity,
                        archiveId: resolvedArchiveId,
                        startDate: cleanStart,
                        id: c.id,
                        activeLedgerEntryId: c.activeLedgerEntryId,
                        schemaV2: true,
                      }
                    : c
                ),
              };
            }
            const created: CustomerSubscription = {
              ...customerDraft,
              ...identity,
              archiveId: resolvedArchiveId,
              startDate: cleanStart,
              id: createdCustId,
              activeLedgerEntryId: newActiveLedgerId,
              schemaV2: true,
            };
            return {
              ...svc,
              soldUntilDate: isAccountBoundService(svc.type)
                ? acc.renewalDate
                : svc.soldUntilDate,
              customers: [...svc.customers, created],
            };
          }

          if (syncedSingleOverride) {
            const updatedCusts = svc.customers.map((c) => {
              const belongs =
                c.archiveId === syncedSingleOverride!.archiveId ||
                (targetOldKeys &&
                  extractStrongBindingKeys(c).some((k) => targetOldKeys.has(k)));
              if (!belongs) return c;
              changedInAcc = true;
              const merged = normalizeCustomerIdentityDraft({
                wechatNickname: syncedSingleOverride!.wechatNickname,
                wechatId: syncedSingleOverride!.wechatId,
                phone: syncedSingleOverride!.phone,
                note: c.note,
                googleEmails: c.googleEmails,
              });
              return {
                ...c,
                ...merged,
                archiveId: syncedSingleOverride!.archiveId,
                schemaV2: true,
              };
            });
            return { ...svc, customers: updatedCusts };
          }

          return svc;
        });

        return changedInAcc
          ? { ...acc, updatedAt: nowIso, services: nextServices }
          : acc;
      });

      await persistAccounts(nextAccounts, { nextLedger, nextArchives });
    },
    [accounts, ledgerEntries, customerArchives, persistAccounts]
  );

  const deleteCustomer = useCallback(
    async (accountId: string, serviceId: string, customerId: string) => {
      const targetAcc = accounts.find((a) => a.id === accountId);
      const targetSvc = targetAcc?.services.find((s) => s.id === serviceId);
      const targetCust = targetSvc?.customers.find((c) => c.id === customerId);

      // 误录直接移除（不记账）：若带有刚创建的 activeLedgerEntryId，一并移除该笔误录预收单
      const nextLedger = targetCust?.activeLedgerEntryId
        ? ledgerEntries.filter((e) => e.id !== targetCust.activeLedgerEntryId)
        : undefined;

      const next = accounts.map((acc) => {
        if (acc.id !== accountId) return acc;
        return {
          ...acc,
          updatedAt: new Date().toISOString(),
          services: acc.services.map((svc) => {
            if (svc.id !== serviceId) return svc;
            const remaining = svc.customers.filter((c) => c.id !== customerId);
            const hasOffboardedThisCycle = customerHistory.some(
              (h) =>
                h.accountId === acc.id &&
                h.serviceType === svc.type &&
                h.plannedExpiryDate === acc.renewalDate
            );
            return {
              ...svc,
              soldUntilDate:
                remaining.length === 0 && !hasOffboardedThisCycle
                  ? undefined
                  : svc.soldUntilDate,
              customers: remaining,
            };
          }),
        };
      });
      await persistAccounts(next, { nextLedger });
    },
    [accounts, ledgerEntries, customerHistory, persistAccounts]
  );

  /**
   * 客户 +1月续费：将上一期「服务中」账单结转为「已完结」，并新增下一期「服务中」收款账单
   */
  const quickRenewCustomer = useCallback(
    async (
      accountId: string,
      serviceId: string,
      customerId: string,
      months = 1
    ) => {
      const targetAcc = accounts.find((a) => a.id === accountId);
      const targetSvc = targetAcc?.services.find((s) => s.id === serviceId);
      const targetCust = targetSvc?.customers.find((c) => c.id === customerId);
      if (!targetAcc || !targetSvc || !targetCust) return;

      const nowIso = new Date().toISOString();
      const todayStr = toDateString(new Date());
      const bound = isAccountBoundService(targetSvc.type);
      const oldEffectiveDate = getEffectiveCustomerRenewalDate(
        targetCust,
        targetSvc.type,
        targetAcc.renewalDate
      );
      const entryDate =
        oldEffectiveDate && oldEffectiveDate < todayStr
          ? oldEffectiveDate
          : todayStr;

      const nextRenewalDate = bound
        ? targetAcc.renewalDate
        : addMonthsToDateString(targetCust.renewalDate, months);
      const newLedgerId = generateId('led');

      const nextAccounts = accounts.map((acc) => {
        if (acc.id !== accountId) return acc;
        return {
          ...acc,
          updatedAt: nowIso,
          services: acc.services.map((svc) =>
            svc.id === serviceId
              ? {
                  ...svc,
                  customers: svc.customers.map((c) =>
                    c.id === customerId
                      ? {
                          ...c,
                          renewalDate: nextRenewalDate,
                          activeLedgerEntryId: newLedgerId,
                        }
                      : c
                  ),
                }
              : svc
          ),
        };
      });

      const updatedPrevLedger = ledgerEntries.map((e) =>
        targetCust.activeLedgerEntryId &&
        e.id === targetCust.activeLedgerEntryId &&
        e.serviceStatus === 'in_progress'
          ? {
              ...e,
              serviceStatus: 'completed' as const,
              periodEndDate: e.periodEndDate || oldEffectiveDate,
            }
          : e
      );

      const custName = getCustomerDisplayName(targetCust);
      const svcMeta = SERVICE_CATALOG[targetSvc.type];
      const periodStartForSubtitle = bound ? entryDate : targetCust.renewalDate;
      const periodNote = `${svcMeta.name} · ${periodStartForSubtitle} → ${nextRenewalDate} (${targetAcc.alias || targetAcc.accountEmail})`;

      const amt = Number((targetCust.price * months).toFixed(2));
      const incomeEntry: LedgerEntry = {
        id: newLedgerId,
        type: 'income',
        category: 'customer_renew',
        serviceStatus:
          nextRenewalDate <= todayStr ? 'completed' : 'in_progress',
        date: entryDate,
        periodEndDate: nextRenewalDate,
        createdAt: nowIso,
        amount: amt,
        originalAmount: amt,
        currency: targetCust.currency,
        product: targetAcc.product,
        accountId: targetAcc.id,
        accountLabel: targetAcc.alias || targetAcc.accountEmail,
        accountEmail: targetAcc.accountEmail,
        accountAlias: targetAcc.alias,
        tier: targetAcc.tier,
        platformType: targetAcc.platformType,
        platformAccount: targetAcc.platformAccount,
        subscriptionChannel: targetAcc.subscriptionChannel,
        serviceType: targetSvc.type,
        customerId: targetCust.id,
        archiveId: targetCust.archiveId,
        customerSnapshot: {
          wechatNickname: targetCust.wechatNickname,
          wechatId: targetCust.wechatId,
          phone: targetCust.phone,
          note: targetCust.note,
          googleEmails: targetCust.googleEmails,
        },
        title: `${custName} · 续费+${months}月`,
        subtitle: periodNote,
      };

      await persistAccounts(nextAccounts, {
        nextLedger: [incomeEntry, ...updatedPrevLedger],
      });
    },
    [accounts, ledgerEntries, persistAccounts]
  );

  /**
   * 客户下车：
   * - 若已有本期「服务中」账单：
   *   · 正常到期下车：直接将原账单改为「已完结」，不重复记账
   *   · 提前下车退费：直接在原来的那笔账单中附加「退费 -xx」，并将实收净额更新为 原价 - 退费
   * - 若为尚未补账的旧存量客户（无原账单）：自动补建该笔完结/退费账单，确保不漏账
   */
  const offboardCustomer = useCallback(
    async (params: OffboardCustomerParams) => {
      const targetAcc = accounts.find((a) => a.id === params.accountId);
      const targetSvc = targetAcc?.services.find(
        (s) => s.id === params.serviceId
      );
      const targetCust = targetSvc?.customers.find(
        (c) => c.id === params.customerId
      );
      if (!targetAcc || !targetSvc || !targetCust) return;

      const nowIso = new Date().toISOString();
      const bound = isAccountBoundService(targetSvc.type);
      const plannedExpiry = getEffectiveCustomerRenewalDate(
        targetCust,
        targetSvc.type,
        targetAcc.renewalDate
      );
      const safeRefund =
        params.mode === 'early'
          ? Math.max(0, Number(params.refundAmount.toFixed(2)))
          : 0;
      const netPrice = Math.max(
        0,
        Number((targetCust.price - safeRefund).toFixed(2))
      );
      // colab / Flow 下车时，服务截止日直接按点击下车那天记录（未下车时默认才是订阅刷新日）
      const effectiveEndDate = bound
        ? params.offboardDate
        : params.mode === 'early'
        ? params.offboardDate
        : plannedExpiry;

      const custName = getCustomerDisplayName(targetCust);
      const svcMeta = SERVICE_CATALOG[targetSvc.type];

      const existingIdx = targetCust.activeLedgerEntryId
        ? ledgerEntries.findIndex(
            (e) => e.id === targetCust.activeLedgerEntryId
          )
        : -1;

      let nextLedger: LedgerEntry[];
      let linkedLedgerId: string;

      if (existingIdx >= 0) {
        const existing = ledgerEntries[existingIdx];
        linkedLedgerId = existing.id;
        const origAmt = existing.originalAmount ?? existing.amount;
        const updatedAmt =
          params.mode === 'early'
            ? Math.max(0, Number((origAmt - safeRefund).toFixed(2)))
            : origAmt;

        const updatedEntry: LedgerEntry = {
          ...existing,
          serviceStatus:
            params.mode === 'early' ? 'early_ended' : 'completed',
          originalAmount: origAmt,
          refundAmount: params.mode === 'early' ? safeRefund : 0,
          refundDate:
            params.mode === 'early' ? params.offboardDate : undefined,
          amount: updatedAmt,
          periodEndDate: effectiveEndDate,
          subtitle: `${svcMeta.name} · ${existing.date} → ${effectiveEndDate} (${targetAcc.alias || targetAcc.accountEmail})`,
        };

        nextLedger = ledgerEntries.map((item, idx) =>
          idx === existingIdx ? updatedEntry : item
        );
      } else {
        // 兼容尚未执行补账的旧版在车客户
        linkedLedgerId = generateId('led');
        const fallbackBillDate = inferInitialCycleStartDate({
          startDate: targetCust.startDate,
          expiryDate: plannedExpiry,
          isAccountBound: isAccountBoundService(targetSvc.type),
        });
        const fallbackEntry: LedgerEntry = {
          id: linkedLedgerId,
          type: 'income',
          category:
            params.mode === 'normal'
              ? 'customer_offboard_normal'
              : 'customer_offboard_early',
          serviceStatus:
            params.mode === 'early' ? 'early_ended' : 'completed',
          date: fallbackBillDate,
          periodEndDate: effectiveEndDate,
          createdAt: nowIso,
          amount: netPrice,
          originalAmount: targetCust.price,
          refundAmount: params.mode === 'early' ? safeRefund : 0,
          refundDate:
            params.mode === 'early' ? params.offboardDate : undefined,
          currency: targetCust.currency,
          product: targetAcc.product,
          accountId: targetAcc.id,
          accountLabel: targetAcc.alias || targetAcc.accountEmail,
          accountEmail: targetAcc.accountEmail,
          accountAlias: targetAcc.alias,
          tier: targetAcc.tier,
          platformType: targetAcc.platformType,
          platformAccount: targetAcc.platformAccount,
          subscriptionChannel: targetAcc.subscriptionChannel,
          serviceType: targetSvc.type,
          customerId: targetCust.id,
          archiveId: targetCust.archiveId,
          customerSnapshot: {
            wechatNickname: targetCust.wechatNickname,
            wechatId: targetCust.wechatId,
            phone: targetCust.phone,
            note: targetCust.note,
            googleEmails: targetCust.googleEmails,
          },
          title: `${custName} · 上车收款`,
          subtitle: `${svcMeta.name} · ${fallbackBillDate} → ${effectiveEndDate} (${targetAcc.alias || targetAcc.accountEmail})`,
        };
        nextLedger = [fallbackEntry, ...ledgerEntries];
      }

      const resolvedStartDate =
        targetCust.startDate ||
        (existingIdx >= 0
          ? ledgerEntries[existingIdx].date
          : inferInitialCycleStartDate({
              startDate: targetCust.startDate,
              expiryDate: plannedExpiry,
              isAccountBound: bound,
            }));

      const historyRec: CustomerHistoryRecord = {
        id: generateId('hist'),
        originalCustomerId: targetCust.id,
        archiveId: targetCust.archiveId,
        name: custName,
        wechatNickname: targetCust.wechatNickname,
        wechatId: targetCust.wechatId,
        phone: targetCust.phone,
        note: targetCust.note,
        googleEmails: targetCust.googleEmails,
        product: targetAcc.product,
        accountId: targetAcc.id,
        accountEmail: targetAcc.accountEmail,
        accountAlias: targetAcc.alias,
        serviceType: targetSvc.type,
        flowMode: targetCust.flowMode ?? targetSvc.flowMode,
        startDate: resolvedStartDate,
        plannedExpiryDate: plannedExpiry,
        offboardDate: params.offboardDate,
        effectiveEndDate,
        offboardMode: params.mode,
        originalPrice: targetCust.price,
        refundAmount: safeRefund,
        netPrice,
        currency: targetCust.currency,
        ledgerEntryId: linkedLedgerId,
        createdAt: nowIso,
      };

      const nextAccounts = accounts.map((acc) => {
        if (acc.id !== params.accountId) return acc;
        return {
          ...acc,
          updatedAt: nowIso,
          services: acc.services.map((svc) =>
            svc.id === params.serviceId
              ? {
                  ...svc,
                  // colab / Flow 在本订阅周期内已售出下车，在下一个订阅刷新日到来前不再提醒空位
                  soldUntilDate: bound
                    ? acc.renewalDate
                    : svc.soldUntilDate,
                  customers: svc.customers.filter(
                    (c) => c.id !== params.customerId
                  ),
                }
              : svc
          ),
        };
      });

      await persistAccounts(nextAccounts, {
        nextLedger,
        nextHistory: [historyRec, ...customerHistory],
      });
    },
    [accounts, ledgerEntries, customerHistory, persistAccounts]
  );

  /**
   * 客户平移换车：将当前在车客户无损迁移至另一个同产品 AI 账号的对应服务槽位（不重复记收款，原服务中账单自动同步新账号归属）
   */
  const transferCustomer = useCallback(
    async (params: TransferCustomerParams) => {
      const sourceAcc = accounts.find((a) => a.id === params.sourceAccountId);
      const sourceSvc = sourceAcc?.services.find(
        (s) => s.id === params.sourceServiceId
      );
      const targetCust = sourceSvc?.customers.find(
        (c) => c.id === params.customerId
      );
      const targetAcc = accounts.find((a) => a.id === params.targetAccountId);
      if (
        !sourceAcc ||
        !sourceSvc ||
        !targetCust ||
        !targetAcc ||
        sourceAcc.id === targetAcc.id
      ) {
        return;
      }

      const targetSvc =
        (params.targetServiceId
          ? targetAcc.services.find((s) => s.id === params.targetServiceId)
          : undefined) ??
        targetAcc.services.find((s) => s.type === sourceSvc.type) ??
        targetAcc.services[0];
      if (!targetSvc) return;

      const nowIso = new Date().toISOString();
      const boundTarget = isAccountBoundService(targetSvc.type);
      const movedCustomer: CustomerSubscription = {
        ...targetCust,
        renewalDate: boundTarget
          ? targetAcc.renewalDate
          : targetCust.renewalDate,
      };

      const nextAccounts = accounts.map((acc) => {
        if (acc.id === sourceAcc.id) {
          return {
            ...acc,
            updatedAt: nowIso,
            services: acc.services.map((svc) => {
              if (svc.id !== sourceSvc.id) return svc;
              const remaining = svc.customers.filter(
                (c) => c.id !== targetCust.id
              );
              const hasOffboardedThisCycle = customerHistory.some(
                (h) =>
                  h.accountId === acc.id &&
                  h.serviceType === svc.type &&
                  h.plannedExpiryDate === acc.renewalDate
              );
              return {
                ...svc,
                soldUntilDate:
                  remaining.length === 0 && !hasOffboardedThisCycle
                    ? undefined
                    : svc.soldUntilDate,
                customers: remaining,
              };
            }),
          };
        }

        if (acc.id === targetAcc.id) {
          return {
            ...acc,
            updatedAt: nowIso,
            services: acc.services.map((svc) => {
              if (svc.id !== targetSvc.id) return svc;
              const mergedCustomers = [...svc.customers, movedCustomer];
              const nextCarSize =
                svc.type === 'antigravity_family' &&
                mergedCustomers.length > (svc.carSize ?? 5) &&
                mergedCustomers.length <= 5
                  ? (mergedCustomers.length as CarSize)
                  : svc.carSize;
              return {
                ...svc,
                carSize: nextCarSize,
                soldUntilDate: boundTarget
                  ? acc.renewalDate
                  : svc.soldUntilDate,
                customers: mergedCustomers,
              };
            }),
          };
        }

        return acc;
      });

      let nextLedger: LedgerEntry[] | undefined;
      if (targetCust.activeLedgerEntryId) {
        const svcMeta = SERVICE_CATALOG[targetSvc.type];
        nextLedger = ledgerEntries.map((e) =>
          e.id === targetCust.activeLedgerEntryId
            ? {
                ...e,
                accountId: targetAcc.id,
                accountLabel: targetAcc.alias || targetAcc.accountEmail,
                accountEmail: targetAcc.accountEmail,
                accountAlias: targetAcc.alias,
                tier: targetAcc.tier,
                platformType: targetAcc.platformType,
                platformAccount: targetAcc.platformAccount,
                subscriptionChannel: targetAcc.subscriptionChannel,
                serviceType: targetSvc.type,
                periodEndDate: boundTarget
                  ? targetAcc.renewalDate
                  : e.periodEndDate,
                subtitle: `${svcMeta.name} · ${e.date} → ${
                  boundTarget
                    ? targetAcc.renewalDate
                    : e.periodEndDate || movedCustomer.renewalDate
                } (已平移至 ${targetAcc.alias || targetAcc.accountEmail})`,
              }
            : e
        );
      }

      await persistAccounts(nextAccounts, { nextLedger });
    },
    [accounts, ledgerEntries, customerHistory, persistAccounts]
  );

  /**
   * 客户档案维系：补充/修改/新建客户档案，并可选同步更新在车及历史服务的单值身份字段
   */
  const upsertCustomerArchive: WorkbenchContextValue['upsertCustomerArchive'] =
    useCallback(
      async (draft, options) => {
        const nowIso = new Date().toISOString();
        const cleanNick = draft.wechatNickname?.trim() || undefined;
        const cleanWx = draft.wechatId?.trim() || undefined;
        const cleanPh = draft.phone?.trim() || undefined;
        const cleanNotes = sanitizeNotes(draft.notes);
        const cleanEmails = sanitizeGoogleEmails(draft.googleEmails);

        if (draft.id) {
          const prevArch = customerArchives.find((a) => a.id === draft.id);
          const updated: CustomerArchiveRecord = {
            id: draft.id,
            wechatNickname: cleanNick,
            wechatId: cleanWx,
            phone: cleanPh,
            notes: cleanNotes,
            googleEmails: cleanEmails,
            createdAt: prevArch?.createdAt || nowIso,
            updatedAt: nowIso,
          };

          const nextArchives = customerArchives.map((a) =>
            a.id === draft.id ? updated : a
          );

          if (options?.syncSingleFieldsToServices) {
            const matchKeys = new Set([
              ...extractStrongBindingKeys(prevArch),
              ...extractStrongBindingKeys(updated),
            ]);

            const matchedCustomerIds = new Set<string>();
            const nextAccounts = accounts.map((acc) => ({
              ...acc,
              updatedAt: nowIso,
              services: acc.services.map((svc) => ({
                ...svc,
                customers: svc.customers.map((c) => {
                  const belongs =
                    c.archiveId === updated.id ||
                    extractStrongBindingKeys(c).some((k) => matchKeys.has(k));
                  if (!belongs) return c;
                  matchedCustomerIds.add(c.id);
                  const merged = normalizeCustomerIdentityDraft({
                    wechatNickname: cleanNick,
                    wechatId: cleanWx,
                    phone: cleanPh,
                    note: c.note,
                    googleEmails: c.googleEmails,
                  });
                  return {
                    ...c,
                    ...merged,
                    archiveId: updated.id,
                    schemaV2: true,
                  };
                }),
              })),
            }));

            const nextHistory = customerHistory.map((h) => {
              const belongs =
                h.archiveId === updated.id ||
                extractStrongBindingKeys(h).some((k) => matchKeys.has(k));
              if (!belongs) return h;
              if (h.originalCustomerId) {
                matchedCustomerIds.add(h.originalCustomerId);
              }
              const merged = normalizeCustomerIdentityDraft({
                wechatNickname: cleanNick,
                wechatId: cleanWx,
                phone: cleanPh,
                note: h.note,
                googleEmails: h.googleEmails,
              });
              return {
                ...h,
                ...merged,
                archiveId: updated.id,
              };
            });

            const nextLedger = ledgerEntries.map((e) => {
              if (e.type !== 'income') return e;
              const belongs =
                e.archiveId === updated.id ||
                (e.customerId && matchedCustomerIds.has(e.customerId)) ||
                extractStrongBindingKeys(e.customerSnapshot).some((k) =>
                  matchKeys.has(k)
                );
              if (!belongs) return e;
              const merged = normalizeCustomerIdentityDraft({
                wechatNickname: cleanNick,
                wechatId: cleanWx,
                phone: cleanPh,
                note: e.customerSnapshot?.note,
                googleEmails: e.customerSnapshot?.googleEmails,
              });
              return {
                ...e,
                archiveId: updated.id,
                customerSnapshot: {
                  wechatNickname: merged.wechatNickname,
                  wechatId: merged.wechatId,
                  phone: merged.phone,
                  note: merged.note,
                  googleEmails: merged.googleEmails,
                },
                title: replaceTitleSubjectPrefix(e.title, merged.name),
              };
            });

            await persistAccounts(nextAccounts, {
              nextArchives,
              nextHistory,
              nextLedger,
            });
          } else {
            setCustomerArchives(nextArchives);
            await storageRepository.saveCustomerArchives(nextArchives);
            triggerAutoCloudSync({ nextAccounts: accounts, nextArchives });
          }
          return updated;
        }

        const created: CustomerArchiveRecord = {
          id: generateId('arch'),
          wechatNickname: cleanNick,
          wechatId: cleanWx,
          phone: cleanPh,
          notes: cleanNotes,
          googleEmails: cleanEmails,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const nextArchives = [created, ...customerArchives];
        setCustomerArchives(nextArchives);
        await storageRepository.saveCustomerArchives(nextArchives);
        triggerAutoCloudSync({ nextAccounts: accounts, nextArchives });
        return created;
      },
      [
        accounts,
        customerArchives,
        customerHistory,
        persistAccounts,
        triggerAutoCloudSync,
      ]
    );

  const deleteCustomerArchive = useCallback(
    async (archiveId: string) => {
      const nextArchives = customerArchives.filter((a) => a.id !== archiveId);
      const nextAccounts = accounts.map((acc) => ({
        ...acc,
        services: acc.services.map((svc) => ({
          ...svc,
          customers: svc.customers.map((c) =>
            c.archiveId === archiveId ? { ...c, archiveId: undefined } : c
          ),
        })),
      }));
      const nextHistory = customerHistory.map((h) =>
        h.archiveId === archiveId ? { ...h, archiveId: undefined } : h
      );
      await persistAccounts(nextAccounts, { nextArchives, nextHistory });
    },
    [accounts, customerArchives, customerHistory, persistAccounts]
  );

  const mergeCustomerArchives: WorkbenchContextValue['mergeCustomerArchives'] =
    useCallback(
      async (primaryId, secondaryId, preferredFields) => {
        const primary = customerArchives.find((a) => a.id === primaryId);
        const secondary = customerArchives.find((a) => a.id === secondaryId);
        if (!primary || !secondary || primary.id === secondary.id) return null;

        const nowIso = new Date().toISOString();
        const mergedNick =
          preferredFields?.wechatNickname !== undefined
            ? preferredFields.wechatNickname.trim() || undefined
            : primary.wechatNickname || secondary.wechatNickname;
        const mergedWx =
          preferredFields?.wechatId !== undefined
            ? preferredFields.wechatId.trim() || undefined
            : primary.wechatId || secondary.wechatId;
        const mergedPh =
          preferredFields?.phone !== undefined
            ? preferredFields.phone.trim() || undefined
            : primary.phone || secondary.phone;

        const mergedArch: CustomerArchiveRecord = {
          id: primary.id,
          wechatNickname: mergedNick,
          wechatId: mergedWx,
          phone: mergedPh,
          notes: sanitizeNotes([...primary.notes, ...secondary.notes]),
          googleEmails: sanitizeGoogleEmails([
            ...primary.googleEmails,
            ...secondary.googleEmails,
          ]),
          createdAt:
            primary.createdAt <= secondary.createdAt
              ? primary.createdAt
              : secondary.createdAt,
          updatedAt: nowIso,
        };

        const nextArchives = customerArchives
          .filter((a) => a.id !== secondary.id)
          .map((a) => (a.id === primary.id ? mergedArch : a));

        const combinedKeys = new Set([
          ...extractStrongBindingKeys(primary),
          ...extractStrongBindingKeys(secondary),
          ...extractStrongBindingKeys(mergedArch),
        ]);

        const nextAccounts = accounts.map((acc) => ({
          ...acc,
          updatedAt: nowIso,
          services: acc.services.map((svc) => ({
            ...svc,
            customers: svc.customers.map((c) => {
              const belongs =
                c.archiveId === primary.id ||
                c.archiveId === secondary.id ||
                extractStrongBindingKeys(c).some((k) => combinedKeys.has(k));
              if (!belongs) return c;
              const norm = normalizeCustomerIdentityDraft({
                wechatNickname: mergedNick,
                wechatId: mergedWx,
                phone: mergedPh,
                note: c.note,
                googleEmails: c.googleEmails,
              });
              return {
                ...c,
                ...norm,
                archiveId: primary.id,
                schemaV2: true,
              };
            }),
          })),
        }));

        const nextHistory = customerHistory.map((h) => {
          const belongs =
            h.archiveId === primary.id ||
            h.archiveId === secondary.id ||
            extractStrongBindingKeys(h).some((k) => combinedKeys.has(k));
          if (!belongs) return h;
          const norm = normalizeCustomerIdentityDraft({
            wechatNickname: mergedNick,
            wechatId: mergedWx,
            phone: mergedPh,
            note: h.note,
            googleEmails: h.googleEmails,
          });
          return {
            ...h,
            ...norm,
            archiveId: primary.id,
          };
        });

        const nextLedger = ledgerEntries.map((e) => {
          if (e.type !== 'income') return e;
          const belongs =
            e.archiveId === primary.id ||
            e.archiveId === secondary.id ||
            extractStrongBindingKeys(e.customerSnapshot).some((k) =>
              combinedKeys.has(k)
            );
          if (!belongs) return e;
          const norm = normalizeCustomerIdentityDraft({
            wechatNickname: mergedNick,
            wechatId: mergedWx,
            phone: mergedPh,
            note: e.customerSnapshot?.note,
            googleEmails: e.customerSnapshot?.googleEmails,
          });
          return {
            ...e,
            archiveId: primary.id,
            customerSnapshot: {
              wechatNickname: norm.wechatNickname,
              wechatId: norm.wechatId,
              phone: norm.phone,
              note: norm.note,
              googleEmails: norm.googleEmails,
            },
            title: replaceTitleSubjectPrefix(e.title, norm.name),
          };
        });

        await persistAccounts(nextAccounts, {
          nextArchives,
          nextHistory,
          nextLedger,
        });
        return mergedArch;
      },
      [
        accounts,
        customerArchives,
        customerHistory,
        ledgerEntries,
        persistAccounts,
      ]
    );

  const customerConflictScan = useMemo(
    () =>
      scanCustomerDataConflicts({
        customerArchives,
        accounts,
        customerHistory,
        serviceNameResolver: (t) => SERVICE_CATALOG[t].name,
      }),
    [customerArchives, accounts, customerHistory]
  );

  /**
   * 人工处理单条本地冲突（同时更新服务信息或客户档案）
   */
  const resolveLocalCustomerConflict: WorkbenchContextValue['resolveLocalCustomerConflict'] =
    useCallback(
      async (conflict, action) => {
        const nowIso = new Date().toISOString();

        if (
          conflict.kind === 'archive_duplicate' &&
          action.type === 'merge_duplicate_archives' &&
          conflict.secondaryArchiveId
        ) {
          await mergeCustomerArchives(
            conflict.archiveId,
            conflict.secondaryArchiveId,
            {
              wechatNickname: action.preferredWechatNickname,
              wechatId: action.preferredWechatId,
              phone: action.preferredPhone,
            }
          );
          return;
        }

        if (
          conflict.kind === 'unarchived_service' &&
          action.type === 'create_archive_for_service'
        ) {
          const acc = accounts.find((a) => a.id === conflict.accountId);
          const svc = acc?.services.find((s) => s.id === conflict.serviceId);
          const cust = svc?.customers.find((c) => c.id === conflict.customerId);
          if (!cust) return;
          const newArchId = generateId('arch');
          const createdArch: CustomerArchiveRecord = {
            id: newArchId,
            wechatNickname: cust.wechatNickname,
            wechatId: cust.wechatId,
            phone: cust.phone,
            notes: cust.note ? [cust.note] : [],
            googleEmails: sanitizeGoogleEmails(cust.googleEmails),
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          const nextAccounts = accounts.map((a) =>
            a.id !== conflict.accountId
              ? a
              : {
                  ...a,
                  updatedAt: nowIso,
                  services: a.services.map((s) =>
                    s.id !== conflict.serviceId
                      ? s
                      : {
                          ...s,
                          customers: s.customers.map((c) =>
                            c.id === conflict.customerId
                              ? { ...c, archiveId: newArchId }
                              : c
                          ),
                        }
                  ),
                }
          );
          await persistAccounts(nextAccounts, {
            nextArchives: [createdArch, ...customerArchives],
          });
          return;
        }

        const arch = customerArchives.find((a) => a.id === conflict.archiveId);
        if (!arch) return;

        // 单值强绑定/昵称冲突：以客户档案为准（覆盖该条服务信息）
        if (action.type === 'use_archive_single') {
          const patchField = (
            base: CustomerIdentityFields & { name?: string }
          ) => {
            const nextDraft = {
              wechatNickname:
                conflict.kind === 'single_nickname'
                  ? arch.wechatNickname
                  : base.wechatNickname,
              wechatId:
                conflict.kind === 'strong_wechat_id'
                  ? arch.wechatId
                  : base.wechatId,
              phone:
                conflict.kind === 'strong_phone' ? arch.phone : base.phone,
              note: base.note,
              googleEmails: base.googleEmails,
            };
            return normalizeCustomerIdentityDraft(nextDraft);
          };

          if (conflict.sourceKind === 'active_service') {
            const nextAccounts = accounts.map((a) =>
              a.id !== conflict.accountId
                ? a
                : {
                    ...a,
                    updatedAt: nowIso,
                    services: a.services.map((s) =>
                      s.id !== conflict.serviceId
                        ? s
                        : {
                            ...s,
                            customers: s.customers.map((c) =>
                              c.id === conflict.customerId
                                ? {
                                    ...c,
                                    ...patchField(c),
                                    archiveId: arch.id,
                                    schemaV2: true,
                                  }
                                : c
                            ),
                          }
                    ),
                  }
            );
            await persistAccounts(nextAccounts);
          } else if (conflict.sourceKind === 'history_service') {
            const nextHistory = customerHistory.map((h) =>
              h.id === conflict.historyRecordId
                ? { ...h, ...patchField(h), archiveId: arch.id }
                : h
            );
            await persistAccounts(accounts, { nextHistory });
          }
          return;
        }

        // 单值强绑定/昵称冲突：以该服务记录为准（更新客户档案并同步同客户其它服务）
        if (action.type === 'use_service_single') {
          const updatedArch: CustomerArchiveRecord = {
            ...arch,
            wechatNickname:
              conflict.kind === 'single_nickname'
                ? conflict.rawServiceValue.trim() || undefined
                : arch.wechatNickname,
            wechatId:
              conflict.kind === 'strong_wechat_id'
                ? conflict.rawServiceValue.trim() || undefined
                : arch.wechatId,
            phone:
              conflict.kind === 'strong_phone'
                ? conflict.rawServiceValue.trim() || undefined
                : arch.phone,
            updatedAt: nowIso,
          };

          await upsertCustomerArchive(updatedArch, {
            syncSingleFieldsToServices: true,
          });
          return;
        }

        // 多值字段（备注/谷歌号）：在客户档案中新增此条
        if (action.type === 'add_to_archive_multi') {
          const updatedArch: CustomerArchiveRecord = {
            ...arch,
            notes:
              conflict.kind === 'unmatched_note'
                ? sanitizeNotes([...arch.notes, conflict.rawServiceValue])
                : arch.notes,
            googleEmails:
              conflict.kind === 'unmatched_google_email'
                ? sanitizeGoogleEmails([
                    ...arch.googleEmails,
                    conflict.rawServiceValue,
                  ])
                : arch.googleEmails,
            updatedAt: nowIso,
          };
          const nextArchives = customerArchives.map((a) =>
            a.id === arch.id ? updatedArch : a
          );
          await persistAccounts(accounts, { nextArchives });
          return;
        }

        // 多值字段（备注/谷歌号）：改为客户档案已有项或移除误填项
        if (action.type === 'replace_service_multi') {
          const rep = action.replacementValue?.trim() || '';
          const transformRecord = <
            T extends CustomerIdentityFields & { name: string }
          >(
            rec: T
          ): T => {
            let nextNote = rec.note;
            let nextEmails = sanitizeGoogleEmails(rec.googleEmails);
            if (conflict.kind === 'unmatched_note') {
              nextNote = rep || undefined;
            } else if (conflict.kind === 'unmatched_google_email') {
              const mapped = nextEmails
                .map((em) =>
                  em.toLowerCase() === conflict.rawServiceValue.toLowerCase()
                    ? rep
                    : em
                )
                .filter(Boolean);
              nextEmails = sanitizeGoogleEmails(mapped);
            }
            const norm = normalizeCustomerIdentityDraft({
              wechatNickname: rec.wechatNickname,
              wechatId: rec.wechatId,
              phone: rec.phone,
              note: nextNote,
              googleEmails: nextEmails,
            });
            return {
              ...rec,
              ...norm,
            };
          };

          if (conflict.sourceKind === 'active_service') {
            const nextAccounts = accounts.map((a) =>
              a.id !== conflict.accountId
                ? a
                : {
                    ...a,
                    updatedAt: nowIso,
                    services: a.services.map((s) =>
                      s.id !== conflict.serviceId
                        ? s
                        : {
                            ...s,
                            customers: s.customers.map((c) =>
                              c.id === conflict.customerId
                                ? {
                                    ...transformRecord(c),
                                    archiveId: arch.id,
                                  }
                                : c
                            ),
                          }
                    ),
                  }
            );
            await persistAccounts(nextAccounts);
          } else if (conflict.sourceKind === 'history_service') {
            const nextHistory = customerHistory.map((h) =>
              h.id === conflict.historyRecordId
                ? { ...transformRecord(h), archiveId: arch.id }
                : h
            );
            await persistAccounts(accounts, { nextHistory });
          }
        }
      },
      [
        accounts,
        customerArchives,
        customerHistory,
        mergeCustomerArchives,
        persistAccounts,
        upsertCustomerArchive,
      ]
    );

  /**
   * 批量将所有未入档的多条备注与谷歌号收入各自对应的客户档案（不触碰微信号/手机号冲突）
   */
  const acceptAllUnmatchedMultiToArchive = useCallback(async () => {
    const multiConflicts = customerConflictScan.conflicts.filter(
      (c) =>
        c.kind === 'unmatched_note' || c.kind === 'unmatched_google_email'
    );
    if (multiConflicts.length === 0) return 0;

    const nowIso = new Date().toISOString();
    const noteAdds = new Map<string, string[]>();
    const emailAdds = new Map<string, string[]>();

    for (const c of multiConflicts) {
      if (!c.archiveId) continue;
      if (c.kind === 'unmatched_note') {
        const list = noteAdds.get(c.archiveId) ?? [];
        list.push(c.rawServiceValue);
        noteAdds.set(c.archiveId, list);
      } else {
        const list = emailAdds.get(c.archiveId) ?? [];
        list.push(c.rawServiceValue);
        emailAdds.set(c.archiveId, list);
      }
    }

    const nextArchives = customerArchives.map((arch) => {
      const nPlus = noteAdds.get(arch.id);
      const ePlus = emailAdds.get(arch.id);
      if (!nPlus && !ePlus) return arch;
      return {
        ...arch,
        notes: nPlus ? sanitizeNotes([...arch.notes, ...nPlus]) : arch.notes,
        googleEmails: ePlus
          ? sanitizeGoogleEmails([...arch.googleEmails, ...ePlus])
          : arch.googleEmails,
        updatedAt: nowIso,
      };
    });

    await persistAccounts(accounts, { nextArchives });
    return multiConflicts.length;
  }, [accounts, customerArchives, customerConflictScan.conflicts, persistAccounts]);

  /**
   * 将客户档案已有的昵称/微信号/手机号一键补全到缺失该字段的在车服务上
   */
  const applyServiceSyncSuggestions = useCallback(
    async (targetSuggestionId?: string) => {
      const targets = targetSuggestionId
        ? customerConflictScan.syncSuggestions.filter(
            (s) => s.id === targetSuggestionId
          )
        : customerConflictScan.syncSuggestions;
      if (targets.length === 0) return 0;

      const nowIso = new Date().toISOString();
      const byCustId = new Map(targets.map((t) => [t.customerId, t]));
      const archMap = new Map(customerArchives.map((a) => [a.id, a]));

      const nextAccounts = accounts.map((acc) => ({
        ...acc,
        updatedAt: nowIso,
        services: acc.services.map((svc) => ({
          ...svc,
          customers: svc.customers.map((c) => {
            const sug = byCustId.get(c.id);
            if (!sug) return c;
            const arch = archMap.get(sug.archiveId);
            if (!arch) return c;
            const norm = normalizeCustomerIdentityDraft({
              wechatNickname: c.wechatNickname || arch.wechatNickname,
              wechatId: c.wechatId || arch.wechatId,
              phone: c.phone || arch.phone,
              note: c.note,
              googleEmails: c.googleEmails,
            });
            return {
              ...c,
              ...norm,
              archiveId: arch.id,
              schemaV2: true,
            };
          }),
        })),
      }));

      await persistAccounts(nextAccounts);
      return targets.length;
    },
    [
      accounts,
      customerArchives,
      customerConflictScan.syncSuggestions,
      persistAccounts,
    ]
  );

  const addManualLedgerEntry = useCallback(
    async (draft: ManualLedgerDraft) => {
      const nowIso = new Date().toISOString();
      const resolvedProduct =
        draft.product ??
        (draft.serviceType ? SERVICE_CATALOG[draft.serviceType].product : undefined);
      const entry: LedgerEntry = {
        id: generateId('led'),
        type: draft.type,
        category: draft.type === 'income' ? 'manual_income' : 'manual_expense',
        serviceStatus: 'completed',
        date: draft.date,
        periodEndDate:
          draft.periodEndDate && isValidDateString(draft.periodEndDate)
            ? draft.periodEndDate
            : undefined,
        createdAt: nowIso,
        amount: Number(draft.amount.toFixed(2)),
        originalAmount: Number(draft.amount.toFixed(2)),
        currency: draft.currency,
        product: resolvedProduct,
        serviceType: draft.serviceType,
        title: draft.title.trim(),
        subtitle: draft.subtitle?.trim() || undefined,
      };
      const nextLedger = [entry, ...ledgerEntries];
      setLedgerEntries(nextLedger);
      await storageRepository.saveLedgerEntries(nextLedger);
      triggerAutoCloudSync({ nextAccounts: accounts, nextLedger });
    },
    [accounts, ledgerEntries, triggerAutoCloudSync]
  );

  /**
   * 修改收支账本流水记录，并自动双向联动：
   * - 若关联在车客户：同步更新客户的 startDate（如补改 colab 精确上车时间）、续费到期日、收款价与币种、备注
   * - 若关联已下车历史记录（客户档案 → 历史已完结）：同步更新开始/结束日期、退费/实收金额、币种、服务项目与备注
   * - 若关联在用 AI 账号或平台退回余额池流水：同步更新账号成本/到期日与平台余额抵扣/退回记录
   */
  const updateLedgerEntry = useCallback(
    async (entryId: string, patch: UpdateLedgerEntryPatch) => {
      const existing = ledgerEntries.find((e) => e.id === entryId);
      if (!existing) return;

      const nowIso = new Date().toISOString();
      const nextType = patch.type ?? existing.type;
      const nextDate = isValidDateString(patch.date)
        ? patch.date.trim()
        : existing.date;
      const nextPeriodEnd =
        patch.periodEndDate !== undefined
          ? patch.periodEndDate && isValidDateString(patch.periodEndDate)
            ? patch.periodEndDate.trim()
            : undefined
          : existing.periodEndDate;

      const safeOrig = Math.max(
        0,
        Number(
          (Number.isFinite(patch.originalAmount)
            ? patch.originalAmount
            : existing.originalAmount ?? existing.amount
          ).toFixed(2)
        )
      );

      let nextAmount = safeOrig;
      let nextRefundAmount: number | undefined;
      let nextRefundDate: string | undefined;
      let nextCreditUsed: number | undefined;
      let nextNewRecharge: number | undefined;
      let nextPlatRefundAmount: number | undefined;
      let nextPlatRefundDate: string | undefined;
      let nextCardRefundAmount: number | undefined;
      let nextCardRefundDate: string | undefined;
      let nextStatus: LedgerServiceStatus | undefined =
        patch.serviceStatus ?? existing.serviceStatus;

      if (nextType === 'income') {
        const rawRef =
          patch.refundAmount !== undefined
            ? patch.refundAmount
            : existing.refundAmount ?? 0;
        const allowRefund =
          nextStatus === 'early_ended' ||
          (patch.refundAmount !== undefined && patch.refundAmount > 0);
        const safeRef = allowRefund
          ? Math.max(0, Number((Number.isFinite(rawRef) ? rawRef : 0).toFixed(2)))
          : 0;
        nextRefundAmount = safeRef > 0 ? safeRef : 0;
        if (safeRef > 0) {
          nextStatus = 'early_ended';
          nextRefundDate =
            patch.refundDate && isValidDateString(patch.refundDate)
              ? patch.refundDate.trim()
              : nextPeriodEnd || existing.refundDate || nextDate;
        } else if (nextStatus === 'early_ended' && patch.serviceStatus !== 'early_ended') {
          nextStatus = 'completed';
        }
        nextAmount = Math.max(0, Number((safeOrig - safeRef).toFixed(2)));
      } else {
        const rawCred =
          patch.platformCreditUsed !== undefined
            ? patch.platformCreditUsed
            : existing.platformCreditUsed ?? 0;
        const safeCred = Math.max(
          0,
          Math.min(
            safeOrig,
            Number((Number.isFinite(rawCred) ? rawCred : 0).toFixed(2))
          )
        );
        const newRecharge = Math.max(
          0,
          Number((safeOrig - safeCred).toFixed(2))
        );
        nextCreditUsed = safeCred > 0 ? safeCred : undefined;
        nextNewRecharge = safeCred > 0 ? newRecharge : undefined;
        nextAmount = newRecharge;

        const rawPlatRef =
          patch.platformRefundAmount !== undefined
            ? patch.platformRefundAmount
            : existing.platformRefundAmount ?? 0;
        const safePlatRef = Math.max(
          0,
          Number((Number.isFinite(rawPlatRef) ? rawPlatRef : 0).toFixed(2))
        );

        const rawCardRef =
          patch.cardRefundAmount !== undefined
            ? patch.cardRefundAmount
            : existing.cardRefundAmount ?? 0;
        const safeCardRef = Math.max(
          0,
          Number((Number.isFinite(rawCardRef) ? rawCardRef : 0).toFixed(2))
        );

        if (safeCardRef > 0) {
          nextAmount = Math.max(
            0,
            Number((newRecharge - safeCardRef).toFixed(2))
          );
          nextCardRefundAmount = safeCardRef;
          nextCardRefundDate =
            patch.cardRefundDate && isValidDateString(patch.cardRefundDate)
              ? patch.cardRefundDate.trim()
              : nextPeriodEnd || existing.cardRefundDate || nextDate;
        }

        if (safePlatRef > 0) {
          nextPlatRefundAmount = safePlatRef;
          nextPlatRefundDate =
            patch.platformRefundDate &&
            isValidDateString(patch.platformRefundDate)
              ? patch.platformRefundDate.trim()
              : nextPeriodEnd || existing.platformRefundDate || nextDate;
        }

        if (safePlatRef > 0 || safeCardRef > 0) {
          if (nextStatus !== 'in_progress') {
            nextStatus = 'early_ended';
          }
        } else if (
          ((existing.platformRefundAmount &&
            existing.platformRefundAmount > 0) ||
            (existing.cardRefundAmount && existing.cardRefundAmount > 0)) &&
          nextStatus === 'early_ended'
        ) {
          nextStatus = 'completed';
        }
      }

      const nextServiceType =
        patch.serviceType !== undefined
          ? patch.serviceType
          : existing.serviceType;
      const nextProduct =
        patch.product !== undefined
          ? patch.product
          : nextServiceType
          ? SERVICE_CATALOG[nextServiceType].product
          : existing.product;

      const isManualCategory =
        existing.category === 'manual_income' ||
        existing.category === 'manual_expense';
      const nextCategory = isManualCategory
        ? nextType === 'income'
          ? 'manual_income'
          : 'manual_expense'
        : existing.category;

      const nextCustSnap =
        patch.customerNote !== undefined || existing.customerSnapshot
          ? {
              ...existing.customerSnapshot,
              note:
                patch.customerNote !== undefined
                  ? patch.customerNote.trim() || undefined
                  : existing.customerSnapshot?.note,
            }
          : undefined;

      const updatedEntry: LedgerEntry = {
        ...existing,
        type: nextType,
        category: nextCategory,
        serviceStatus: nextStatus,
        date: nextDate,
        periodEndDate: nextPeriodEnd,
        amount: nextAmount,
        originalAmount: safeOrig,
        refundAmount: nextType === 'income' ? nextRefundAmount : undefined,
        refundDate: nextType === 'income' ? nextRefundDate : undefined,
        platformCreditUsed: nextType === 'expense' ? nextCreditUsed : undefined,
        newRechargeAmount: nextType === 'expense' ? nextNewRecharge : undefined,
        platformRefundAmount:
          nextType === 'expense' ? nextPlatRefundAmount : undefined,
        platformRefundDate:
          nextType === 'expense' ? nextPlatRefundDate : undefined,
        cardRefundAmount:
          nextType === 'expense' ? nextCardRefundAmount : undefined,
        cardRefundDate:
          nextType === 'expense' ? nextCardRefundDate : undefined,
        currency: patch.currency,
        product: nextProduct,
        serviceType: nextServiceType,
        customerSnapshot: nextCustSnap,
        title: patch.title.trim() || existing.title,
        subtitle:
          patch.subtitle !== undefined
            ? patch.subtitle.trim() || undefined
            : syncSubtitlePeriodRange(existing.subtitle, {
                startDate: nextDate,
                endDate: nextPeriodEnd,
                serviceName: nextServiceType
                  ? SERVICE_CATALOG[nextServiceType].name
                  : undefined,
                accountLabel:
                  existing.accountAlias ||
                  existing.accountEmail ||
                  existing.accountLabel,
              }),
      };

      const nextLedger = ledgerEntries.map((e) =>
        e.id === entryId ? updatedEntry : e
      );

      // 1. 联动更新已下车客户历史记录（客户档案 → 历史已完结）
      let historyChanged = false;
      const singleOrigHistMatchId =
        existing.customerId &&
        nextStatus !== 'in_progress' &&
        !customerHistory.some((h) => h.ledgerEntryId === entryId)
          ? (() => {
              const candidates = customerHistory.filter(
                (h) =>
                  !h.ledgerEntryId &&
                  h.originalCustomerId === existing.customerId
              );
              return candidates.length === 1 ? candidates[0].id : null;
            })()
          : null;

      const nextHistory = customerHistory.map((h) => {
        const isLinked =
          h.ledgerEntryId === entryId ||
          (singleOrigHistMatchId !== null && h.id === singleOrigHistMatchId);
        if (!isLinked || nextType !== 'income') return h;
        historyChanged = true;

        const effEnd = nextPeriodEnd || h.effectiveEndDate || h.offboardDate;
        const safeRef = nextRefundAmount ?? 0;
        const nextMode: 'normal' | 'early' =
          safeRef > 0 || nextStatus === 'early_ended' ? 'early' : 'normal';
        const resolvedSvc = nextServiceType ?? h.serviceType;

        return {
          ...h,
          ledgerEntryId: entryId,
          startDate: nextDate,
          offboardDate: effEnd,
          effectiveEndDate: effEnd,
          plannedExpiryDate:
            nextMode === 'normal' && !isAccountBoundService(resolvedSvc)
              ? effEnd
              : h.plannedExpiryDate,
          offboardMode: nextMode,
          originalPrice: safeOrig,
          refundAmount: safeRef,
          netPrice: nextAmount,
          currency: patch.currency,
          serviceType: resolvedSvc,
          product: SERVICE_CATALOG[resolvedSvc].product,
          note:
            patch.customerNote !== undefined
              ? patch.customerNote.trim() || undefined
              : h.note,
        };
      });

      // 2. 联动更新当前在车客户 / 在用 AI 账号
      let accountsChanged = false;
      const nextAccounts = accounts.map((acc) => {
        let thisAccChanged = false;
        let nextAccPrice = acc.price;
        let nextAccCurrency = acc.currency;
        let nextAccRenewal = acc.renewalDate;

        if (nextType === 'expense' && acc.activeLedgerEntryId === entryId) {
          thisAccChanged = true;
          nextAccPrice = safeOrig;
          nextAccCurrency = patch.currency;
          if (
            patch.syncActiveAccountRenewal !== false &&
            nextPeriodEnd &&
            isValidDateString(nextPeriodEnd)
          ) {
            nextAccRenewal = nextPeriodEnd;
          }
        }

        const nextServices = acc.services.map((svc) => {
          let svcChanged = false;
          const nextCusts = svc.customers.map((c) => {
            const isLinkedActiveCust =
              nextType === 'income' &&
              (c.activeLedgerEntryId === entryId ||
                (!c.activeLedgerEntryId &&
                  existing.customerId === c.id &&
                  nextStatus === 'in_progress'));
            if (!isLinkedActiveCust) return c;

            svcChanged = true;
            thisAccChanged = true;
            const bound = isAccountBoundService(svc.type);
            const shouldUpdateCustStart =
              existing.category === 'customer_onboard' ||
              !c.startDate ||
              c.startDate === existing.date;
            const updatedCustStart = shouldUpdateCustStart
              ? nextDate
              : c.startDate;
            const updatedCustRenewal =
              !bound && nextPeriodEnd && isValidDateString(nextPeriodEnd)
                ? nextPeriodEnd
                : c.renewalDate;
            const updatedNote =
              patch.customerNote !== undefined
                ? patch.customerNote.trim() || undefined
                : c.note;
            const norm = normalizeCustomerIdentityDraft({
              wechatNickname: c.wechatNickname,
              wechatId: c.wechatId,
              phone: c.phone,
              note: updatedNote,
              googleEmails: c.googleEmails,
              name: c.name,
            });

            return {
              ...c,
              ...norm,
              activeLedgerEntryId: entryId,
              startDate: updatedCustStart,
              renewalDate: updatedCustRenewal,
              price: safeOrig,
              currency: patch.currency,
            };
          });

          return svcChanged ? { ...svc, customers: nextCusts } : svc;
        });

        if (!thisAccChanged) return acc;
        accountsChanged = true;
        return {
          ...acc,
          price: nextAccPrice,
          currency: nextAccCurrency,
          renewalDate: nextAccRenewal,
          services: nextServices,
          updatedAt: nowIso,
        };
      });

      // 3. 联动更新平台退回余额池关联流水（credit_use / refund_in）
      let platBalancesChanged = false;
      let foundExistingRefundIn = false;
      const nextPlatformBalances: PlatformBalanceRecord[] = [];
      for (const rec of platformBalanceRecords) {
        if (rec.linkedLedgerEntryId !== entryId) {
          nextPlatformBalances.push(rec);
          continue;
        }
        if (rec.type === 'credit_use') {
          platBalancesChanged = true;
          if (nextCreditUsed && nextCreditUsed > 0) {
            nextPlatformBalances.push({
              ...rec,
              amount: nextCreditUsed,
              currency: patch.currency,
              date: nextDate,
            });
          }
        } else if (rec.type === 'refund_in') {
          foundExistingRefundIn = true;
          platBalancesChanged = true;
          if (nextPlatRefundAmount && nextPlatRefundAmount > 0) {
            nextPlatformBalances.push({
              ...rec,
              amount: nextPlatRefundAmount,
              currency: patch.currency,
              date: nextPlatRefundDate || rec.date,
            });
          }
        } else {
          nextPlatformBalances.push(rec);
        }
      }

      if (
        !foundExistingRefundIn &&
        nextType === 'expense' &&
        nextPlatRefundAmount &&
        nextPlatRefundAmount > 0 &&
        existing.platformType &&
        existing.platformAccount?.trim()
      ) {
        platBalancesChanged = true;
        nextPlatformBalances.unshift({
          id: generateId('pbal'),
          type: 'refund_in',
          source: 'account_offboard',
          date: nextPlatRefundDate || nextPeriodEnd || nextDate,
          createdAt: new Date().toISOString(),
          platformType: existing.platformType,
          platformAccount: existing.platformAccount.trim(),
          currency: patch.currency,
          amount: nextPlatRefundAmount,
          product: nextProduct,
          accountId: existing.accountId,
          accountLabel: existing.accountLabel,
          accountEmail: existing.accountEmail,
          subscriptionChannel: existing.subscriptionChannel,
          tier: existing.tier,
          linkedLedgerEntryId: entryId,
          note: `${existing.accountLabel || existing.title} 退回平台`,
        });
      }

      // 4. 联动更新已退出 AI 账号历史绑定记录的末期起止时间
      let bindingsChanged = false;
      const nextChannelBindings =
        nextType === 'expense'
          ? platformChannelBindings.map((b) => {
              const isLinked =
                b.linkedLedgerEntryId === entryId ||
                (!b.linkedLedgerEntryId &&
                  b.product === existing.product &&
                  b.accountEmail.trim().toLowerCase() ===
                    (existing.accountEmail || '').trim().toLowerCase() &&
                  (existing.periodEndDate === b.exitDate ||
                    existing.platformRefundDate === b.exitDate));
              if (!isLinked) return b;
              bindingsChanged = true;
              const nextExit =
                nextPeriodEnd &&
                (b.exitMode === 'early' || existing.periodEndDate === b.exitDate)
                  ? nextPeriodEnd
                  : b.exitDate;
              return {
                ...b,
                linkedLedgerEntryId: entryId,
                lastCycleStartDate: nextDate,
                exitDate: nextExit,
              };
            })
          : platformChannelBindings;

      if (
        accountsChanged ||
        historyChanged ||
        platBalancesChanged ||
        bindingsChanged
      ) {
        await persistAccounts(accountsChanged ? nextAccounts : accounts, {
          nextLedger,
          nextHistory: historyChanged ? nextHistory : undefined,
          nextPlatformBalances: platBalancesChanged
            ? nextPlatformBalances
            : undefined,
          nextChannelBindings: bindingsChanged
            ? nextChannelBindings
            : undefined,
        });
      } else {
        setLedgerEntries(nextLedger);
        await storageRepository.saveLedgerEntries(nextLedger);
        triggerAutoCloudSync({ nextAccounts: accounts, nextLedger });
      }
    },
    [
      accounts,
      customerHistory,
      ledgerEntries,
      platformBalanceRecords,
      platformChannelBindings,
      persistAccounts,
      triggerAutoCloudSync,
    ]
  );

  /**
   * 修改客户档案下的「历史已完结」归档记录，并自动双向同步至收支账本关联流水
   */
  const updateCustomerHistoryRecord = useCallback(
    async (historyId: string, patch: UpdateCustomerHistoryPatch) => {
      const target = customerHistory.find((h) => h.id === historyId);
      if (!target) return;

      const nowIso = new Date().toISOString();
      const safeStart = isValidDateString(patch.startDate)
        ? patch.startDate.trim()
        : target.startDate || target.offboardDate;
      const safeEnd = isValidDateString(patch.endDate)
        ? patch.endDate.trim()
        : target.effectiveEndDate || target.offboardDate;
      const safeOrig = Math.max(
        0,
        Number(
          (Number.isFinite(patch.originalPrice)
            ? patch.originalPrice
            : target.originalPrice
          ).toFixed(2)
        )
      );
      const safeRefund =
        patch.offboardMode === 'early'
          ? Math.max(
              0,
              Number(
                (Number.isFinite(patch.refundAmount)
                  ? patch.refundAmount
                  : target.refundAmount
                ).toFixed(2)
              )
            )
          : 0;
      const netPrice = Math.max(
        0,
        Number((safeOrig - safeRefund).toFixed(2))
      );
      const cleanNote = patch.note?.trim() || undefined;
      const nextProd = SERVICE_CATALOG[patch.serviceType].product;
      const svcMeta = SERVICE_CATALOG[patch.serviceType];
      const accLabel = target.accountAlias || target.accountEmail;

      let resolvedLedgerId = target.ledgerEntryId;
      let nextLedger: LedgerEntry[] | undefined;

      const linkedIdx = resolvedLedgerId
        ? ledgerEntries.findIndex((e) => e.id === resolvedLedgerId)
        : -1;

      if (linkedIdx >= 0) {
        const existing = ledgerEntries[linkedIdx];
        const updatedEntry: LedgerEntry = {
          ...existing,
          serviceStatus:
            patch.offboardMode === 'early' && safeRefund > 0
              ? 'early_ended'
              : 'completed',
          date: safeStart,
          periodEndDate: safeEnd,
          originalAmount: safeOrig,
          refundAmount: patch.offboardMode === 'early' ? safeRefund : 0,
          refundDate:
            patch.offboardMode === 'early' && safeRefund > 0
              ? safeEnd
              : undefined,
          amount: netPrice,
          currency: patch.currency,
          product: nextProd,
          serviceType: patch.serviceType,
          customerSnapshot: {
            ...existing.customerSnapshot,
            wechatNickname:
              target.wechatNickname ?? existing.customerSnapshot?.wechatNickname,
            wechatId: target.wechatId ?? existing.customerSnapshot?.wechatId,
            phone: target.phone ?? existing.customerSnapshot?.phone,
            note: cleanNote,
            googleEmails:
              target.googleEmails ?? existing.customerSnapshot?.googleEmails,
          },
          subtitle: `${svcMeta.name} · ${safeStart} → ${safeEnd} (${accLabel})`,
        };
        nextLedger = ledgerEntries.map((e, idx) =>
          idx === linkedIdx ? updatedEntry : e
        );
      } else if (patch.recreateMissingLedger) {
        const newLedgerId = generateId('led');
        resolvedLedgerId = newLedgerId;
        const custName = getCustomerDisplayName({
          ...target,
          note: cleanNote,
        });
        const createdEntry: LedgerEntry = {
          id: newLedgerId,
          type: 'income',
          category:
            patch.offboardMode === 'early'
              ? 'customer_offboard_early'
              : 'customer_offboard_normal',
          serviceStatus:
            patch.offboardMode === 'early' && safeRefund > 0
              ? 'early_ended'
              : 'completed',
          date: safeStart,
          periodEndDate: safeEnd,
          createdAt: nowIso,
          amount: netPrice,
          originalAmount: safeOrig,
          refundAmount: patch.offboardMode === 'early' ? safeRefund : 0,
          refundDate:
            patch.offboardMode === 'early' && safeRefund > 0
              ? safeEnd
              : undefined,
          currency: patch.currency,
          product: nextProd,
          accountId: target.accountId,
          accountLabel: accLabel,
          accountEmail: target.accountEmail,
          accountAlias: target.accountAlias,
          serviceType: patch.serviceType,
          customerId: target.originalCustomerId,
          archiveId: target.archiveId,
          customerSnapshot: {
            wechatNickname: target.wechatNickname,
            wechatId: target.wechatId,
            phone: target.phone,
            note: cleanNote,
            googleEmails: target.googleEmails,
          },
          title: `${custName} · 上车收款`,
          subtitle: `${svcMeta.name} · ${safeStart} → ${safeEnd} (${accLabel})`,
        };
        nextLedger = [createdEntry, ...ledgerEntries];
      }

      const normIdentity = normalizeCustomerIdentityDraft({
        wechatNickname: target.wechatNickname,
        wechatId: target.wechatId,
        phone: target.phone,
        note: cleanNote,
        googleEmails: target.googleEmails,
        name: target.name,
      });

      const updatedHistoryRec: CustomerHistoryRecord = {
        ...target,
        ...normIdentity,
        product: nextProd,
        serviceType: patch.serviceType,
        startDate: safeStart,
        offboardDate: safeEnd,
        effectiveEndDate: safeEnd,
        plannedExpiryDate:
          patch.offboardMode === 'normal' &&
          !isAccountBoundService(patch.serviceType)
            ? safeEnd
            : target.plannedExpiryDate,
        offboardMode: patch.offboardMode,
        originalPrice: safeOrig,
        refundAmount: safeRefund,
        netPrice,
        currency: patch.currency,
        ledgerEntryId: resolvedLedgerId,
      };

      const nextHistory = customerHistory.map((h) =>
        h.id === historyId ? updatedHistoryRec : h
      );

      await persistAccounts(accounts, {
        nextHistory,
        nextLedger,
      });
    },
    [accounts, customerHistory, ledgerEntries, persistAccounts]
  );

  const deleteCustomerHistoryRecord = useCallback(
    async (
      historyId: string,
      options?: { alsoDeleteLedgerEntry?: boolean }
    ) => {
      const target = customerHistory.find((h) => h.id === historyId);
      if (!target) return;
      const nextHistory = customerHistory.filter((h) => h.id !== historyId);
      const shouldDelLedger =
        options?.alsoDeleteLedgerEntry !== false && Boolean(target.ledgerEntryId);
      const nextLedger = shouldDelLedger
        ? ledgerEntries.filter((e) => e.id !== target.ledgerEntryId)
        : undefined;

      await persistAccounts(accounts, {
        nextHistory,
        nextLedger,
      });
    },
    [accounts, customerHistory, ledgerEntries, persistAccounts]
  );

  const deleteLedgerEntry = useCallback(
    async (
      entryId: string,
      options?: { alsoDeleteCustomerHistory?: boolean }
    ) => {
      const nextLedger = ledgerEntries.filter((e) => e.id !== entryId);

      // 清理在用账号或在车客户上指向该已删账单的 activeLedgerEntryId
      let accountsChanged = false;
      const nextAccounts = accounts.map((acc) => {
        let changed = false;
        let nextAccLedgerId = acc.activeLedgerEntryId;
        if (nextAccLedgerId === entryId) {
          nextAccLedgerId = undefined;
          changed = true;
        }
        const nextSvcs = acc.services.map((svc) => {
          let svcChanged = false;
          const nextCusts = svc.customers.map((c) => {
            if (c.activeLedgerEntryId !== entryId) return c;
            svcChanged = true;
            changed = true;
            return { ...c, activeLedgerEntryId: undefined };
          });
          return svcChanged ? { ...svc, customers: nextCusts } : svc;
        });
        if (!changed) return acc;
        accountsChanged = true;
        return {
          ...acc,
          activeLedgerEntryId: nextAccLedgerId,
          services: nextSvcs,
        };
      });

      // 同步处理关联客户下车历史记录
      let historyChanged = false;
      const nextHistory = options?.alsoDeleteCustomerHistory
        ? customerHistory.filter((h) => {
            if (h.ledgerEntryId === entryId) {
              historyChanged = true;
              return false;
            }
            return true;
          })
        : customerHistory.map((h) => {
            if (h.ledgerEntryId === entryId) {
              historyChanged = true;
              return { ...h, ledgerEntryId: undefined };
            }
            return h;
          });

      // 若删除的是曾使用平台退回余额抵扣或退回平台的账单，同步回滚释放对应的平台余额池记录
      const hasLinkedPlatBal = platformBalanceRecords.some(
        (r) => r.linkedLedgerEntryId === entryId
      );
      const nextPlatformBalances = hasLinkedPlatBal
        ? platformBalanceRecords.filter(
            (r) => r.linkedLedgerEntryId !== entryId
          )
        : undefined;

      // 清理已退出账号绑定记录上指向已删账单的 linkedLedgerEntryId（保留已有 lastCycleStartDate）
      let bindingsChanged = false;
      const deletedEntry = ledgerEntries.find((e) => e.id === entryId);
      const nextChannelBindings = platformChannelBindings.map((b) => {
        if (b.linkedLedgerEntryId !== entryId) return b;
        bindingsChanged = true;
        return {
          ...b,
          lastCycleStartDate: b.lastCycleStartDate || deletedEntry?.date,
          linkedLedgerEntryId: undefined,
        };
      });

      if (
        accountsChanged ||
        historyChanged ||
        nextPlatformBalances ||
        bindingsChanged
      ) {
        await persistAccounts(accountsChanged ? nextAccounts : accounts, {
          nextLedger,
          nextHistory: historyChanged ? nextHistory : undefined,
          nextPlatformBalances,
          nextChannelBindings: bindingsChanged
            ? nextChannelBindings
            : undefined,
        });
      } else {
        setLedgerEntries(nextLedger);
        await storageRepository.saveLedgerEntries(nextLedger);
        triggerAutoCloudSync({
          nextAccounts: accounts,
          nextLedger,
        });
      }
    },
    [
      accounts,
      customerHistory,
      ledgerEntries,
      platformBalanceRecords,
      platformChannelBindings,
      persistAccounts,
      triggerAutoCloudSync,
    ]
  );

  /**
   * 交互式存量客户与存量账号一键核对补账：
   * 根据每项确认的「首次订阅日」（不改则默认当前期为第一期）生成历史已完结账单 + 当前服务中账单，并绑定 activeLedgerEntryId
   */
  const commitInteractiveBackfill = useCallback(
    async (payload: InteractiveBackfillPayload) => {
      const nowIso = new Date().toISOString();
      const todayStr = toDateString(new Date());
      const newEntries: LedgerEntry[] = [];

      const accountActiveEntryMap = new Map<string, string>();
      const customerActiveEntryMap = new Map<
        string,
        { ledgerId: string; startDate?: string }
      >();

      // 1. 生成所选 AI 账号的账单序列
      for (const item of payload.accountsToBackfill) {
        const acc = accounts.find((a) => a.id === item.accountId);
        if (!acc || acc.price <= 0) continue;

        const periods = buildBillingPeriodsFromFirstStart(
          item.firstStartDate,
          acc.renewalDate
        );

        periods.forEach((p, idx) => {
          const lid = generateId('led');
          const isCurrent = p.isCurrentPeriod;
          if (isCurrent) {
            accountActiveEntryMap.set(acc.id, lid);
          }
          newEntries.push({
            id: lid,
            type: 'expense',
            category: idx === 0 ? 'account_open' : 'account_renew',
            serviceStatus:
              isCurrent && p.periodEndDate > todayStr
                ? 'in_progress'
                : 'completed',
            date: p.billDate,
            periodEndDate: p.periodEndDate,
            createdAt: nowIso,
            amount: acc.price,
            originalAmount: acc.price,
            currency: acc.currency,
            product: acc.product,
            accountId: acc.id,
            accountLabel: acc.alias || acc.accountEmail,
            accountEmail: acc.accountEmail,
            accountAlias: acc.alias,
            tier: acc.tier,
            platformType: acc.platformType,
            platformAccount: acc.platformAccount,
            paymentCard:
              acc.platformType === 'google_play'
                ? acc.paymentCard?.trim() || undefined
                : undefined,
            subscriptionChannel: acc.subscriptionChannel,
            title:
              idx === 0
                ? `${acc.alias || acc.accountEmail} · 首期开号成本`
                : `${acc.alias || acc.accountEmail} · 第${idx + 1}期续费成本`,
            subtitle: `${PRODUCT_CATALOG[acc.product].name} ${acc.tier} · ${p.billDate} → ${p.periodEndDate} (${PLATFORM_CATALOG[acc.platformType].shortLabel}${acc.platformType === 'google_play' && acc.paymentCard?.trim() ? ` · 💳${acc.paymentCard.trim()}` : ''})`,
          });
        });
      }

      // 2. 生成所选在车客户的账单序列
      for (const item of payload.customersToBackfill) {
        const acc = accounts.find((a) => a.id === item.accountId);
        const svc = acc?.services.find((s) => s.id === item.serviceId);
        const cust = svc?.customers.find((c) => c.id === item.customerId);
        if (!acc || !svc || !cust || cust.price <= 0) continue;

        const effExpiry = getEffectiveCustomerRenewalDate(
          cust,
          svc.type,
          acc.renewalDate
        );
        const periods = buildBillingPeriodsFromFirstStart(
          item.firstStartDate,
          effExpiry
        );
        const custName = getCustomerDisplayName(cust);
        const svcMeta = SERVICE_CATALOG[svc.type];

        periods.forEach((p, idx) => {
          const lid = generateId('led');
          const isCurrent = p.isCurrentPeriod;
          if (isCurrent) {
            customerActiveEntryMap.set(cust.id, {
              ledgerId: lid,
              startDate: item.syncStartDateToCustomer
                ? item.firstStartDate
                : undefined,
            });
          }
          newEntries.push({
            id: lid,
            type: 'income',
            category: idx === 0 ? 'customer_onboard' : 'customer_renew',
            serviceStatus:
              isCurrent && p.periodEndDate > todayStr
                ? 'in_progress'
                : 'completed',
            date: p.billDate,
            periodEndDate: p.periodEndDate,
            createdAt: nowIso,
            amount: cust.price,
            originalAmount: cust.price,
            currency: cust.currency,
            product: acc.product,
            accountId: acc.id,
            accountLabel: acc.alias || acc.accountEmail,
            accountEmail: acc.accountEmail,
            accountAlias: acc.alias,
            tier: acc.tier,
            platformType: acc.platformType,
            platformAccount: acc.platformAccount,
            subscriptionChannel: acc.subscriptionChannel,
            serviceType: svc.type,
            customerId: cust.id,
            customerSnapshot: {
              wechatNickname: cust.wechatNickname,
              wechatId: cust.wechatId,
              phone: cust.phone,
              note: cust.note,
              googleEmails: cust.googleEmails,
            },
            title:
              idx === 0
                ? `${custName} · 首期上车收款`
                : `${custName} · 第${idx + 1}期续费收款`,
            subtitle: `${svcMeta.name} · ${p.billDate} → ${p.periodEndDate} (${acc.alias || acc.accountEmail})`,
          });
        });
      }

      if (newEntries.length === 0) return 0;

      const nextAccounts = accounts.map((acc) => {
        const nextAccLedgerId =
          accountActiveEntryMap.get(acc.id) ?? acc.activeLedgerEntryId;
        return {
          ...acc,
          activeLedgerEntryId: nextAccLedgerId,
          updatedAt: nowIso,
          services: acc.services.map((svc) => ({
            ...svc,
            customers: svc.customers.map((c) => {
              const hit = customerActiveEntryMap.get(c.id);
              if (!hit) return c;
              return {
                ...c,
                activeLedgerEntryId: hit.ledgerId,
                startDate: hit.startDate ?? c.startDate,
              };
            }),
          })),
        };
      });

      const nextLedger = [...newEntries, ...ledgerEntries];
      await persistAccounts(nextAccounts, { nextLedger });
      return newEntries.length;
    },
    [accounts, ledgerEntries, persistAccounts]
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
        currencySettings,
        ledgerEntries,
        customerHistory,
        platformAccounts: savedPlatformAccounts,
        customerArchives,
        platformBalanceRecords,
        platformChannelBindings,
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
  }, [
    accounts,
    currencySettings,
    ledgerEntries,
    customerHistory,
    savedPlatformAccounts,
    customerArchives,
    platformBalanceRecords,
    platformChannelBindings,
    cloudConfig.serverBaseUrl,
    cloudSession,
  ]);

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
      await storageRepository.saveAccounts(snapshot.accounts);
      const reloaded = await storageRepository.loadAccounts();
      setAccounts(reloaded);

      const nextLedger = snapshot.ledgerEntries ?? [];
      if (snapshot.ledgerEntries) {
        await storageRepository.saveLedgerEntries(snapshot.ledgerEntries);
        setLedgerEntries(snapshot.ledgerEntries);
      }
      const nextHist = snapshot.customerHistory ?? [];
      if (snapshot.customerHistory) {
        await storageRepository.saveCustomerHistory(snapshot.customerHistory);
        setCustomerHistory(snapshot.customerHistory);
      }
      if (snapshot.platformAccounts) {
        await storageRepository.savePlatformAccounts(snapshot.platformAccounts);
        setSavedPlatformAccounts(snapshot.platformAccounts);
      } else {
        const derived = derivePlatformAccountsFromAIAccounts(reloaded);
        await storageRepository.savePlatformAccounts(derived);
        setSavedPlatformAccounts(derived);
      }

      if (snapshot.platformBalanceRecords) {
        await storageRepository.savePlatformBalanceRecords(
          snapshot.platformBalanceRecords
        );
        setPlatformBalanceRecords(snapshot.platformBalanceRecords);
      }

      if (snapshot.platformChannelBindings) {
        await storageRepository.savePlatformChannelBindings(
          snapshot.platformChannelBindings
        );
        setPlatformChannelBindings(snapshot.platformChannelBindings);
      }

      if (snapshot.customerArchives) {
        await storageRepository.saveCustomerArchives(snapshot.customerArchives);
        setCustomerArchives(snapshot.customerArchives);
      } else {
        const bootstrapped = bootstrapCustomerArchivesFromExistingData({
          accounts: reloaded,
          customerHistory: nextHist,
          ledgerEntries: nextLedger,
        });
        await storageRepository.saveCustomerArchives(bootstrapped);
        setCustomerArchives(bootstrapped);
      }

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
    const derivedPlat = derivePlatformAccountsFromAIAccounts(seeded);
    const seededArchives = bootstrapCustomerArchivesFromExistingData({
      accounts: seeded,
      customerHistory: [],
      ledgerEntries: [],
    });
    await Promise.all([
      storageRepository.savePlatformAccounts(derivedPlat),
      storageRepository.savePlatformBalanceRecords([]),
      storageRepository.savePlatformChannelBindings([]),
      storageRepository.saveLedgerEntries([]),
      storageRepository.saveCustomerHistory([]),
      storageRepository.saveCustomerArchives(seededArchives),
    ]);
    setAccounts(seeded);
    setSavedPlatformAccounts(derivedPlat);
    setPlatformBalanceRecords([]);
    setPlatformChannelBindings([]);
    setLedgerEntries([]);
    setCustomerHistory([]);
    setCustomerArchives(seededArchives);
    setFocusedGroup(null);
  }, []);

  const savedPaymentCards = useMemo<string[]>(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const pushCard = (raw?: string) => {
      const clean = raw?.trim();
      if (!clean) return;
      const lower = clean.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        list.push(clean);
      }
    };
    for (const acc of accounts) {
      if (acc.platformType === 'google_play') pushCard(acc.paymentCard);
    }
    for (const bind of platformChannelBindings) {
      if (bind.platformType === 'google_play') pushCard(bind.paymentCard);
    }
    for (const led of ledgerEntries) {
      if (led.platformType === 'google_play') pushCard(led.paymentCard);
    }
    return list;
  }, [accounts, platformChannelBindings, ledgerEntries]);

  const platformSummaries = useMemo<PlatformAccountSummary[]>(() => {
    const map = new Map<string, PlatformAccountSummary>();
    const getCardsForPlatform = (
      platformType: PaymentPlatform,
      platformAccount: string
    ): string[] => {
      if (platformType !== 'google_play') return [];
      const clean = platformAccount.trim().toLowerCase();
      if (!clean) return [];
      const seen = new Set<string>();
      const cards: string[] = [];
      const add = (raw?: string) => {
        const c = raw?.trim();
        if (!c) return;
        const k = c.toLowerCase();
        if (!seen.has(k)) {
          seen.add(k);
          cards.push(c);
        }
      };
      for (const a of accounts) {
        if (
          a.platformType === 'google_play' &&
          a.platformAccount.trim().toLowerCase() === clean
        ) {
          add(a.paymentCard);
        }
      }
      for (const b of platformChannelBindings) {
        if (
          b.platformType === 'google_play' &&
          b.platformAccount.trim().toLowerCase() === clean
        ) {
          add(b.paymentCard);
        }
      }
      return cards;
    };
    const getBindingsForPlatform = (
      platformType: PaymentPlatform,
      platformAccount: string
    ) => {
      const clean = platformAccount.trim().toLowerCase();
      return platformChannelBindings
        .filter(
          (b) =>
            b.platformType === platformType &&
            b.platformAccount.trim().toLowerCase() === clean
        )
        .sort((a, b) => {
          if (a.status !== b.status) {
            return a.status === 'active' ? -1 : 1;
          }
          const dDiff = b.exitDate.localeCompare(a.exitDate);
          if (dDiff !== 0) return dDiff;
          return b.createdAt.localeCompare(a.createdAt);
        });
    };

    for (const saved of savedPlatformAccounts) {
      const clean = saved.platformAccount.trim();
      if (!clean) continue;
      const key = `${saved.platformType}::${clean.toLowerCase()}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          platformType: saved.platformType,
          platformAccount: clean,
          boundChannels: [],
          accountCount: 0,
          paymentCards: getCardsForPlatform(saved.platformType, clean),
          balances: computePlatformCurrencyBalances(
            platformBalanceRecords,
            saved.platformType,
            clean
          ),
          exitedBindings: getBindingsForPlatform(saved.platformType, clean),
        });
      }
    }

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
          key,
          platformType: acc.platformType,
          platformAccount: cleanAcc,
          boundChannels: [acc.subscriptionChannel],
          accountCount: 1,
          paymentCards: getCardsForPlatform(acc.platformType, cleanAcc),
          balances: computePlatformCurrencyBalances(
            platformBalanceRecords,
            acc.platformType,
            cleanAcc
          ),
          exitedBindings: getBindingsForPlatform(acc.platformType, cleanAcc),
        });
      }
    }

    for (const rec of platformBalanceRecords) {
      const cleanPlat = rec.platformAccount.trim();
      if (!cleanPlat) continue;
      const key = `${rec.platformType}::${cleanPlat.toLowerCase()}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          platformType: rec.platformType,
          platformAccount: cleanPlat,
          boundChannels: [],
          accountCount: 0,
          paymentCards: getCardsForPlatform(rec.platformType, cleanPlat),
          balances: computePlatformCurrencyBalances(
            platformBalanceRecords,
            rec.platformType,
            cleanPlat
          ),
          exitedBindings: getBindingsForPlatform(rec.platformType, cleanPlat),
        });
      }
    }

    for (const bind of platformChannelBindings) {
      const cleanPlat = bind.platformAccount.trim();
      if (!cleanPlat) continue;
      const key = `${bind.platformType}::${cleanPlat.toLowerCase()}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          platformType: bind.platformType,
          platformAccount: cleanPlat,
          boundChannels: [],
          accountCount: 0,
          paymentCards: getCardsForPlatform(bind.platformType, cleanPlat),
          balances: computePlatformCurrencyBalances(
            platformBalanceRecords,
            bind.platformType,
            cleanPlat
          ),
          exitedBindings: getBindingsForPlatform(bind.platformType, cleanPlat),
        });
      }
    }

    return Array.from(map.values());
  }, [
    accounts,
    savedPlatformAccounts,
    platformBalanceRecords,
    platformChannelBindings,
  ]);

  const value = useMemo<WorkbenchContextValue>(
    () => ({
      isReady,
      activeTab,
      setActiveTab,
      accounts,
      savedPlatformAccounts,
      savedPaymentCards,
      platformBalanceRecords,
      platformChannelBindings,
      ledgerEntries,
      customerHistory,
      customerArchives,
      customerConflictScan,
      productFilter,
      perspective,
      urgencyFilter,
      urgentAccountPerspective,
      urgentCustomerView,
      focusedGroup,
      platformSummaries,
      dashboardFinanceScope,
      toggleDashboardFinanceScope,
      currencySettings,
      rateRefreshing,
      toggleDisplayCurrency,
      updateExchangeRates,
      refreshLiveExchangeRates,
      cloudSession,
      cloudConfig,
      syncBusy,
      setProductFilter,
      setPerspective,
      setUrgencyFilter,
      setUrgentAccountPerspective,
      setUrgentCustomerView,
      setFocusedGroup,
      addPlatformAccount,
      deletePlatformAccount,
      getAvailablePlatformCredit,
      addManualPlatformRefund,
      deletePlatformBalanceRecord,
      setPlatformChannelBindingStatus,
      deletePlatformChannelBinding,
      upsertAccount,
      deleteAccount,
      quickRenewAccount,
      offboardAccount,
      resubscribeAccount,
      updateServiceCarSize,
      updateServiceFlowMode,
      upsertCustomer,
      deleteCustomer,
      quickRenewCustomer,
      offboardCustomer,
      transferCustomer,
      upsertCustomerArchive,
      deleteCustomerArchive,
      mergeCustomerArchives,
      resolveLocalCustomerConflict,
      acceptAllUnmatchedMultiToArchive,
      applyServiceSyncSuggestions,
      addManualLedgerEntry,
      updateLedgerEntry,
      deleteLedgerEntry,
      updateCustomerHistoryRecord,
      deleteCustomerHistoryRecord,
      commitInteractiveBackfill,
      loginOrRegisterCloud,
      logoutCloud,
      updateCloudConfig,
      pushCloudBackup,
      pullCloudBackup,
      resetDemoData,
    }),
    [
      isReady,
      activeTab,
      setActiveTab,
      accounts,
      savedPlatformAccounts,
      savedPaymentCards,
      platformBalanceRecords,
      platformChannelBindings,
      ledgerEntries,
      customerHistory,
      customerArchives,
      customerConflictScan,
      productFilter,
      perspective,
      urgencyFilter,
      urgentAccountPerspective,
      urgentCustomerView,
      focusedGroup,
      platformSummaries,
      dashboardFinanceScope,
      toggleDashboardFinanceScope,
      currencySettings,
      rateRefreshing,
      toggleDisplayCurrency,
      updateExchangeRates,
      refreshLiveExchangeRates,
      cloudSession,
      cloudConfig,
      syncBusy,
      setProductFilter,
      setPerspective,
      setUrgencyFilter,
      setUrgentAccountPerspective,
      setUrgentCustomerView,
      addPlatformAccount,
      deletePlatformAccount,
      getAvailablePlatformCredit,
      addManualPlatformRefund,
      deletePlatformBalanceRecord,
      setPlatformChannelBindingStatus,
      deletePlatformChannelBinding,
      upsertAccount,
      deleteAccount,
      quickRenewAccount,
      offboardAccount,
      resubscribeAccount,
      updateServiceCarSize,
      updateServiceFlowMode,
      upsertCustomer,
      deleteCustomer,
      quickRenewCustomer,
      offboardCustomer,
      transferCustomer,
      upsertCustomerArchive,
      deleteCustomerArchive,
      mergeCustomerArchives,
      resolveLocalCustomerConflict,
      acceptAllUnmatchedMultiToArchive,
      applyServiceSyncSuggestions,
      addManualLedgerEntry,
      updateLedgerEntry,
      deleteLedgerEntry,
      updateCustomerHistoryRecord,
      deleteCustomerHistoryRecord,
      commitInteractiveBackfill,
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
