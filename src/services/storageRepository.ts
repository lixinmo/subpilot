import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_RATES_TO_CNY } from '../constants/catalog';
import { buildInitialSeedAccounts } from '../data/seedData';
import {
  AIAccount,
  CloudBackupConfig,
  CloudUserSession,
  CurrencySettings,
} from '../types/models';

const STORAGE_KEYS = {
  ACCOUNTS: '@subpilot/accounts_v1',
  CURRENCY_SETTINGS: '@subpilot/currency_settings_v1',
  CLOUD_SESSION: '@subpilot/cloud_session_v1',
  CLOUD_CONFIG: '@subpilot/cloud_config_v1',
};

const DEFAULT_CLOUD_CONFIG: CloudBackupConfig = {
  serverBaseUrl: '',
  autoSyncOnChange: false,
};

export const DEFAULT_CURRENCY_SETTINGS: CurrencySettings = {
  displayInCNY: false,
  ratesToCNY: { ...DEFAULT_RATES_TO_CNY },
};

export const storageRepository = {
  async loadAccounts(): Promise<AIAccount[]> {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.ACCOUNTS);
      if (!raw) {
        const seeded = buildInitialSeedAccounts();
        await AsyncStorage.setItem(STORAGE_KEYS.ACCOUNTS, JSON.stringify(seeded));
        return seeded;
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : buildInitialSeedAccounts();
    } catch {
      return buildInitialSeedAccounts();
    }
  },

  async saveAccounts(accounts: AIAccount[]): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEYS.ACCOUNTS, JSON.stringify(accounts));
  },

  async resetToSeedAccounts(): Promise<AIAccount[]> {
    const seeded = buildInitialSeedAccounts();
    await AsyncStorage.setItem(STORAGE_KEYS.ACCOUNTS, JSON.stringify(seeded));
    return seeded;
  },

  async loadCurrencySettings(): Promise<CurrencySettings> {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.CURRENCY_SETTINGS);
      if (!raw) return DEFAULT_CURRENCY_SETTINGS;
      const parsed = JSON.parse(raw) as Partial<CurrencySettings>;
      return {
        displayInCNY: Boolean(parsed.displayInCNY),
        ratesToCNY: {
          ...DEFAULT_RATES_TO_CNY,
          ...(parsed.ratesToCNY ?? {}),
          CNY: 1,
        },
      };
    } catch {
      return DEFAULT_CURRENCY_SETTINGS;
    }
  },

  async saveCurrencySettings(settings: CurrencySettings): Promise<void> {
    await AsyncStorage.setItem(
      STORAGE_KEYS.CURRENCY_SETTINGS,
      JSON.stringify(settings)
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
    await AsyncStorage.setItem(STORAGE_KEYS.CLOUD_SESSION, JSON.stringify(session));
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
    await AsyncStorage.setItem(STORAGE_KEYS.CLOUD_CONFIG, JSON.stringify(config));
  },
};
