import {
  AIProductId,
  CarSize,
  CurrencyCode,
  FlowAccessMode,
  PaymentPlatform,
  ServiceType,
  SubscriptionChannel,
  ViewPerspective,
} from '../types/models';

export interface ProductMeta {
  id: AIProductId;
  name: string;
  shortTag: string;
  accent: string;
  accentSoft: string;
  accentBorder: string;
  channels: SubscriptionChannel[];
  presetTiers: string[];
  serviceTypes: ServiceType[];
}

export const PRODUCT_CATALOG: Record<AIProductId, ProductMeta> = {
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    shortTag: 'Google AI',
    accent: '#4F46E5',      // Indigo 600
    accentSoft: '#EEF2FF',  // Indigo 50
    accentBorder: '#C7D2FE',
    channels: ['Google', 'Gemini', 'Google One', 'notebook'],
    presetTiers: ['Pro', 'Ultra'],
    serviceTypes: ['antigravity_family', 'flow', 'colab', 'gemini_app'],
  },
  chatgpt: {
    id: 'chatgpt',
    name: 'ChatGPT',
    shortTag: 'OpenAI',
    accent: '#0D9488',      // Teal 600
    accentSoft: '#F0FDFA',  // Teal 50
    accentBorder: '#99F6E4',
    channels: ['ChatGPT'],
    presetTiers: ['Plus', 'Pro 10x', 'Pro 20x'],
    serviceTypes: ['gpt_rental'],
  },
};

/**
 * 单个充值平台账号可挂载的所有标准订阅途径（1个 ChatGPT + 4个 Gemini 不同途径）
 */
export const ALL_PLATFORM_CHANNELS: {
  product: AIProductId;
  channel: SubscriptionChannel;
  shortLabel: string;
}[] = [
  { product: 'chatgpt', channel: 'ChatGPT', shortLabel: 'ChatGPT' },
  { product: 'gemini', channel: 'Google', shortLabel: 'Gemini·Google' },
  { product: 'gemini', channel: 'Gemini', shortLabel: 'Gemini·App' },
  { product: 'gemini', channel: 'Google One', shortLabel: 'Gemini·One' },
  { product: 'gemini', channel: 'notebook', shortLabel: 'Gemini·notebook' },
];

export interface PlatformMeta {
  id: PaymentPlatform;
  label: string;
  shortLabel: string;
  accountHint: string;
  iconName: 'logo-apple' | 'logo-google-playstore';
  tint: string;
  bg: string;
}

export const PLATFORM_CATALOG: Record<PaymentPlatform, PlatformMeta> = {
  apple_id: {
    id: 'apple_id',
    label: 'Apple ID (App Store)',
    shortLabel: 'Apple ID',
    accountHint: '例如 tr-store01@icloud.com',
    iconName: 'logo-apple',
    tint: '#1E293B',
    bg: '#F1F5F9',
  },
  google_play: {
    id: 'google_play',
    label: 'Google Play',
    shortLabel: 'Google Play',
    accountHint: '例如 bo-play01@gmail.com',
    iconName: 'logo-google-playstore',
    tint: '#0369A1',
    bg: '#E0F2FE',
  },
};

export interface ServiceMeta {
  type: ServiceType;
  product: AIProductId;
  name: string;
  shortName: string;
  description: string;
  badgeColor: string;
  badgeBg: string;
}

export const SERVICE_CATALOG: Record<ServiceType, ServiceMeta> = {
  antigravity_family: {
    type: 'antigravity_family',
    product: 'gemini',
    name: '反重力家庭组',
    shortName: '反重力家庭组',
    description: '支持 1~5 人车席位管理',
    badgeColor: '#6D28D9',
    badgeBg: '#F5F3FF',
  },
  flow: {
    type: 'flow',
    product: 'gemini',
    name: 'Flow',
    shortName: 'Flow',
    description: '支持登号与拉家庭组两种方式',
    badgeColor: '#2563EB',
    badgeBg: '#EFF6FF',
  },
  colab: {
    type: 'colab',
    product: 'gemini',
    name: 'colab',
    shortName: 'colab',
    description: 'Google Colab 算力服务',
    badgeColor: '#D97706',
    badgeBg: '#FFFBEB',
  },
  gemini_app: {
    type: 'gemini_app',
    product: 'gemini',
    name: 'Gemini App/网页端',
    shortName: 'Gemini 端',
    description: 'App 与网页端对话订阅使用',
    badgeColor: '#4338CA',
    badgeBg: '#EEF2FF',
  },
  gpt_rental: {
    type: 'gpt_rental',
    product: 'chatgpt',
    name: '租号',
    shortName: 'GPT 租号',
    description: 'ChatGPT 账号独享或拼车租号',
    badgeColor: '#0F766E',
    badgeBg: '#F0FDFA',
  },
};

export const CAR_SIZE_OPTIONS: { value: CarSize; label: string }[] = [
  { value: 1, label: '1人车' },
  { value: 2, label: '2人车' },
  { value: 3, label: '3人车' },
  { value: 4, label: '4人车' },
  { value: 5, label: '5人车' },
];

export const FLOW_MODE_OPTIONS: { value: FlowAccessMode; label: string }[] = [
  { value: 'login', label: '登号' },
  { value: 'family_invite', label: '拉家庭组' },
];

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  name: string;
  label: string;
  defaultRateToCNY: number;
}

export const CURRENCY_CATALOG: Record<CurrencyCode, CurrencyMeta> = {
  CNY: {
    code: 'CNY',
    symbol: '¥',
    name: '人民币',
    label: '¥ 人民币',
    defaultRateToCNY: 1,
  },
  USD: {
    code: 'USD',
    symbol: '$',
    name: '美元',
    label: '$ 美元',
    defaultRateToCNY: 7.24,
  },
  TRY: {
    code: 'TRY',
    symbol: '₺',
    name: '土耳其币',
    label: '₺ 土耳其币',
    defaultRateToCNY: 0.2,
  },
  BOB: {
    code: 'BOB',
    symbol: 'Bs.',
    name: '玻利维亚币',
    label: 'Bs. 玻利维亚币',
    defaultRateToCNY: 1.05,
  },
  HKD: {
    code: 'HKD',
    symbol: 'HK$',
    name: '港币',
    label: 'HK$ 港币',
    defaultRateToCNY: 0.93,
  },
};

export const ACCOUNT_CURRENCY_OPTIONS: CurrencyCode[] = [
  'USD',
  'TRY',
  'BOB',
  'CNY',
  'HKD',
];

export const CUSTOMER_CURRENCY_OPTIONS: CurrencyCode[] = [
  'CNY',
  'USD',
  'HKD',
  'TRY',
  'BOB',
];

export const DEFAULT_RATES_TO_CNY: Record<CurrencyCode, number> = {
  CNY: 1,
  USD: CURRENCY_CATALOG.USD.defaultRateToCNY,
  TRY: CURRENCY_CATALOG.TRY.defaultRateToCNY,
  BOB: CURRENCY_CATALOG.BOB.defaultRateToCNY,
  HKD: CURRENCY_CATALOG.HKD.defaultRateToCNY,
};

export const PERSPECTIVE_TABS: {
  id: ViewPerspective;
  label: string;
  subtitle: string;
}[] = [
  { id: 'by_account', label: 'AI账号', subtitle: '按各 AI 账号展开服务与客户' },
  { id: 'by_product', label: '按产品', subtitle: '按 Gemini / ChatGPT 汇总续费时间' },
  { id: 'by_service', label: '按服务', subtitle: '按反重力/Flow/Colab/租号查客户续费' },
  { id: 'by_platform', label: '按平台账号', subtitle: '一平台多AI账号与多途径占用总览' },
];

export const THEME = {
  bg: '#F6F7FB',
  surface: '#FFFFFF',
  surfaceMuted: '#F8FAFC',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#94A3B8',
  border: '#E2E8F0',
  borderSubtle: '#F1F5F9',
  danger: '#E11D48',
  dangerSoft: '#FFF1F2',
  warning: '#D97706',
  warningSoft: '#FFFBEB',
  success: '#059669',
  successSoft: '#ECFDF5',
  primary: '#1E293B',
};
