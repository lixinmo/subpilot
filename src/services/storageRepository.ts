import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_RATES_TO_CNY,
  normalizeProductTier,
  normalizeSubscriptionChannel,
} from '../constants/catalog';
import { buildInitialSeedAccounts } from '../data/seedData';
import {
  AIAccount,
  CloudBackupConfig,
  CloudUserSession,
  CurrencySettings,
  CustomerArchiveRecord,
  CustomerHistoryRecord,
  CustomerSubscription,
  LedgerEntry,
  PlatformBalanceRecord,
  PlatformChannelBindingRecord,
  SavedPlatformAccount,
} from '../types/models';
import {
  bootstrapCustomerArchivesFromExistingData,
  getCustomerDisplayName,
  sanitizeGoogleEmails,
  sanitizeNotes,
} from '../utils/customerIdentity';

const STORAGE_KEYS = {
  ACCOUNTS: '@subpilot/accounts_v1',
  CURRENCY_SETTINGS: '@subpilot/currency_settings_v1',
  LEDGER_ENTRIES: '@subpilot/ledger_v1',
  CUSTOMER_HISTORY: '@subpilot/customer_history_v1',
  CUSTOMER_ARCHIVES: '@subpilot/customer_profiles_v1',
  PLATFORM_ACCOUNTS: '@subpilot/platform_accounts_v1',
  PLATFORM_BALANCE_RECORDS: '@subpilot/platform_balances_v1',
  PLATFORM_CHANNEL_BINDINGS: '@subpilot/platform_channel_bindings_v1',
  CLOUD_SESSION: '@subpilot/cloud_session_v1',
  CLOUD_CONFIG: '@subpilot/cloud_config_v1',
};

const CURRENT_RATE_SCHEMA_VERSION = 3;

const DEFAULT_CLOUD_CONFIG: CloudBackupConfig = {
  serverBaseUrl: '',
  autoSyncOnChange: false,
};

export const DEFAULT_CURRENCY_SETTINGS: CurrencySettings = {
  displayInCNY: false,
  ratesToCNY: { ...DEFAULT_RATES_TO_CNY },
  usePracticalChannelRate: true,
  rateSchemaVersion: CURRENT_RATE_SCHEMA_VERSION,
};

/**
 * 兼容本地旧版客户数据：
 * - 旧版仅有 name / note，首次加载时自动把旧 name 无损迁移到 wechatNickname
 * - 新版支持所有字段为空（非必填），并保持 name 同步为可读回退值供旧备份兼容
 */
function sanitizeCustomer(raw: CustomerSubscription): CustomerSubscription {
  const isV2 = Boolean(raw.schemaV2);
  const wechatNickname = isV2
    ? raw.wechatNickname?.trim() || undefined
    : raw.wechatNickname?.trim() || raw.name?.trim() || undefined;
  const wechatId = raw.wechatId?.trim() || undefined;
  const phone = raw.phone?.trim() || undefined;
  const note = raw.note?.trim() || undefined;
  const googleEmails = sanitizeGoogleEmails(raw.googleEmails);
  const startDate = raw.startDate?.trim() || undefined;

  const displayName = getCustomerDisplayName({
    wechatNickname,
    wechatId,
    phone,
    note,
    googleEmails,
    name: isV2 ? undefined : raw.name,
  });

  return {
    ...raw,
    name: displayName,
    wechatNickname,
    wechatId,
    phone,
    note,
    googleEmails: googleEmails.length > 0 ? googleEmails : undefined,
    startDate,
    schemaV2: true,
  };
}

export function sanitizeAccounts(rawList: AIAccount[]): AIAccount[] {
  return rawList.map((acc) => {
    const product = acc.product === 'chatgpt' ? 'chatgpt' : 'gemini';
    const services = Array.isArray(acc.services)
      ? acc.services.map((svc) => ({
          ...svc,
          customers: Array.isArray(svc.customers)
            ? svc.customers.map(sanitizeCustomer)
            : [],
        }))
      : [];

    return {
      ...acc,
      product,
      platformAccount: (acc.platformAccount ?? '').trim(),
      paymentCard:
        acc.platformType === 'google_play'
          ? acc.paymentCard?.trim() || undefined
          : undefined,
      subscriptionChannel: normalizeSubscriptionChannel(
        acc.subscriptionChannel,
        product
      ),
      tier: normalizeProductTier(acc.tier, product),
      services,
    };
  });
}

export function derivePlatformAccountsFromAIAccounts(
  accounts: AIAccount[]
): SavedPlatformAccount[] {
  const map = new Map<string, SavedPlatformAccount>();
  const nowIso = new Date().toISOString();
  for (const acc of accounts) {
    const clean = (acc.platformAccount ?? '').trim();
    if (!clean) continue;
    const key = `${acc.platformType}::${clean.toLowerCase()}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        platformType: acc.platformType,
        platformAccount: clean,
        createdAt: acc.createdAt || nowIso,
      });
    }
  }
  return Array.from(map.values());
}

export const storageRepository = {
  async loadAccounts(): Promise<AIAccount[]> {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.ACCOUNTS);
      if (!raw) {
        const seeded = sanitizeAccounts(buildInitialSeedAccounts());
        await AsyncStorage.setItem(
          STORAGE_KEYS.ACCOUNTS,
          JSON.stringify(seeded)
        );
        return seeded;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return sanitizeAccounts(buildInitialSeedAccounts());
      }
      const sanitized = sanitizeAccounts(parsed as AIAccount[]);
      return sanitized;
    } catch {
      return sanitizeAccounts(buildInitialSeedAccounts());
    }
  },

  async saveAccounts(accounts: AIAccount[]): Promise<void> {
    await AsyncStorage.setItem(
      STORAGE_KEYS.ACCOUNTS,
      JSON.stringify(sanitizeAccounts(accounts))
    );
  },

  async resetToSeedAccounts(): Promise<AIAccount[]> {
    const seeded = sanitizeAccounts(buildInitialSeedAccounts());
    await AsyncStorage.setItem(STORAGE_KEYS.ACCOUNTS, JSON.stringify(seeded));
    return seeded;
  },

  async loadPlatformAccounts(
    currentAccounts: AIAccount[]
  ): Promise<SavedPlatformAccount[]> {
    const derived = derivePlatformAccountsFromAIAccounts(currentAccounts);
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.PLATFORM_ACCOUNTS);
      if (!raw) {
        await AsyncStorage.setItem(
          STORAGE_KEYS.PLATFORM_ACCOUNTS,
          JSON.stringify(derived)
        );
        return derived;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return derived;
      const map = new Map<string, SavedPlatformAccount>();
      for (const item of parsed as SavedPlatformAccount[]) {
        if (!item || !item.platformAccount?.trim()) continue;
        const clean = item.platformAccount.trim();
        const key = `${item.platformType}::${clean.toLowerCase()}`;
        map.set(key, {
          key,
          platformType: item.platformType,
          platformAccount: clean,
          createdAt: item.createdAt || new Date().toISOString(),
        });
      }
      // 同步仍在被 AI 账号引用的平台号，确保已有数据完整兼容
      for (const d of derived) {
        if (!map.has(d.key)) {
          map.set(d.key, d);
        }
      }
      return Array.from(map.values());
    } catch {
      return derived;
    }
  },

  async savePlatformAccounts(list: SavedPlatformAccount[]): Promise<void> {
    await AsyncStorage.setItem(
      STORAGE_KEYS.PLATFORM_ACCOUNTS,
      JSON.stringify(list)
    );
  },

  async loadPlatformBalanceRecords(): Promise<PlatformBalanceRecord[]> {
    try {
      const raw = await AsyncStorage.getItem(
        STORAGE_KEYS.PLATFORM_BALANCE_RECORDS
      );
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as PlatformBalanceRecord[]) : [];
    } catch {
      return [];
    }
  },

  async savePlatformBalanceRecords(
    records: PlatformBalanceRecord[]
  ): Promise<void> {
    await AsyncStorage.setItem(
      STORAGE_KEYS.PLATFORM_BALANCE_RECORDS,
      JSON.stringify(records)
    );
  },

  async loadPlatformChannelBindings(): Promise<PlatformChannelBindingRecord[]> {
    try {
      const raw = await AsyncStorage.getItem(
        STORAGE_KEYS.PLATFORM_CHANNEL_BINDINGS
      );
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? (parsed as PlatformChannelBindingRecord[])
        : [];
    } catch {
      return [];
    }
  },

  async savePlatformChannelBindings(
    records: PlatformChannelBindingRecord[]
  ): Promise<void> {
    await AsyncStorage.setItem(
      STORAGE_KEYS.PLATFORM_CHANNEL_BINDINGS,
      JSON.stringify(records)
    );
  },

  async loadLedgerEntries(): Promise<LedgerEntry[]> {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.LEDGER_ENTRIES);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as LedgerEntry[]) : [];
    } catch {
      return [];
    }
  },

  async saveLedgerEntries(entries: LedgerEntry[]): Promise<void> {
    await AsyncStorage.setItem(
      STORAGE_KEYS.LEDGER_ENTRIES,
      JSON.stringify(entries)
    );
  },

  async loadCustomerHistory(): Promise<CustomerHistoryRecord[]> {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.CUSTOMER_HISTORY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as CustomerHistoryRecord[]) : [];
    } catch {
      return [];
    }
  },

  async saveCustomerHistory(records: CustomerHistoryRecord[]): Promise<void> {
    await AsyncStorage.setItem(
      STORAGE_KEYS.CUSTOMER_HISTORY,
      JSON.stringify(records)
    );
  },

  async loadCustomerArchives(seedContext: {
    accounts: AIAccount[];
    customerHistory: CustomerHistoryRecord[];
    ledgerEntries: LedgerEntry[];
  }): Promise<CustomerArchiveRecord[]> {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.CUSTOMER_ARCHIVES);
      if (!raw) {
        const bootstrapped =
          bootstrapCustomerArchivesFromExistingData(seedContext);
        await AsyncStorage.setItem(
          STORAGE_KEYS.CUSTOMER_ARCHIVES,
          JSON.stringify(bootstrapped)
        );
        return bootstrapped;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return bootstrapCustomerArchivesFromExistingData(seedContext);
      }
      const nowIso = new Date().toISOString();
      return (parsed as CustomerArchiveRecord[]).map((item) => ({
        id: item.id,
        wechatNickname: item.wechatNickname?.trim() || undefined,
        wechatId: item.wechatId?.trim() || undefined,
        phone: item.phone?.trim() || undefined,
        notes: sanitizeNotes(item.notes),
        googleEmails: sanitizeGoogleEmails(item.googleEmails),
        createdAt: item.createdAt || nowIso,
        updatedAt: item.updatedAt || nowIso,
      }));
    } catch {
      return bootstrapCustomerArchivesFromExistingData(seedContext);
    }
  },

  async saveCustomerArchives(
    archives: CustomerArchiveRecord[]
  ): Promise<void> {
    const cleaned = archives.map((item) => ({
      ...item,
      wechatNickname: item.wechatNickname?.trim() || undefined,
      wechatId: item.wechatId?.trim() || undefined,
      phone: item.phone?.trim() || undefined,
      notes: sanitizeNotes(item.notes),
      googleEmails: sanitizeGoogleEmails(item.googleEmails),
    }));
    await AsyncStorage.setItem(
      STORAGE_KEYS.CUSTOMER_ARCHIVES,
      JSON.stringify(cleaned)
    );
  },

  async loadCurrencySettings(): Promise<CurrencySettings> {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.CURRENCY_SETTINGS);
      if (!raw) return DEFAULT_CURRENCY_SETTINGS;
      const parsed = JSON.parse(raw) as Partial<CurrencySettings>;
      const isManualCustom = parsed.rateSource === '手动自定义汇率';
      const needsV2RateUpgrade =
        (parsed.rateSchemaVersion ?? 1) < CURRENT_RATE_SCHEMA_VERSION &&
        !isManualCustom;

      const mergedRates: Record<string, number> = needsV2RateUpgrade
        ? { ...DEFAULT_RATES_TO_CNY }
        : {
            ...DEFAULT_RATES_TO_CNY,
            ...(parsed.ratesToCNY ?? {}),
            CNY: 1,
          };
      for (const [k, defVal] of Object.entries(DEFAULT_RATES_TO_CNY)) {
        if (!Number.isFinite(mergedRates[k]) || mergedRates[k] <= 0) {
          mergedRates[k] = defVal;
        }
      }

      const upgraded: CurrencySettings = {
        displayInCNY: Boolean(parsed.displayInCNY),
        usePracticalChannelRate:
          parsed.usePracticalChannelRate !== undefined
            ? Boolean(parsed.usePracticalChannelRate)
            : true,
        ratesToCNY: mergedRates as CurrencySettings['ratesToCNY'],
        lastUpdatedAt: needsV2RateUpgrade ? undefined : parsed.lastUpdatedAt,
        rateSource: needsV2RateUpgrade
          ? '实付渠道参考汇率（含土区礼品卡损耗 / 玻区卡组织官方汇率）'
          : parsed.rateSource,
        rateSchemaVersion: CURRENT_RATE_SCHEMA_VERSION,
      };

      if (needsV2RateUpgrade) {
        await AsyncStorage.setItem(
          STORAGE_KEYS.CURRENCY_SETTINGS,
          JSON.stringify(upgraded)
        );
      }
      return upgraded;
    } catch {
      return DEFAULT_CURRENCY_SETTINGS;
    }
  },

  async saveCurrencySettings(settings: CurrencySettings): Promise<void> {
    await AsyncStorage.setItem(
      STORAGE_KEYS.CURRENCY_SETTINGS,
      JSON.stringify({
        ...settings,
        rateSchemaVersion: CURRENT_RATE_SCHEMA_VERSION,
      })
    );
  },

  async loadCloudSession(): Promise<CloudUserSession | null> {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.CLOUD_SESSION);
      return raw ? (JSON.parse(raw) as CloudUserSession) : null;
    } catch {
      return null;
    }
  },

  async saveCloudSession(session: CloudUserSession | null): Promise<void> {
    if (!session) {
      await AsyncStorage.removeItem(STORAGE_KEYS.CLOUD_SESSION);
      return;
    }
    await AsyncStorage.setItem(
      STORAGE_KEYS.CLOUD_SESSION,
      JSON.stringify(session)
    );
  },

  async loadCloudConfig(): Promise<CloudBackupConfig> {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.CLOUD_CONFIG);
      if (!raw) return DEFAULT_CLOUD_CONFIG;
      return { ...DEFAULT_CLOUD_CONFIG, ...JSON.parse(raw) };
    } catch {
      return DEFAULT_CLOUD_CONFIG;
    }
  },

  async saveCloudConfig(config: CloudBackupConfig): Promise<void> {
    await AsyncStorage.setItem(
      STORAGE_KEYS.CLOUD_CONFIG,
      JSON.stringify(config)
    );
  },
};
