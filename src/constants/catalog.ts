import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ImageSourcePropType } from 'react-native';
import {
  AIProductId,
  CarSize,
  CurrencyCode,
  FlowAccessMode,
  GeminiChannel,
  PaymentPlatform,
  ServiceType,
  SubscriptionChannel,
  ViewPerspective,
} from '../types/models';

export type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

export const LOGOS = {
  geminiNotebook: require('../../assets/logos/gemini-notebook.png') as ImageSourcePropType,
  gmail: require('../../assets/logos/gmail.png') as ImageSourcePropType,
  googleCalendar: require('../../assets/logos/google-calendar.png') as ImageSourcePropType,
  googleDrive: require('../../assets/logos/google-drive.png') as ImageSourcePropType,
  googleGemini: require('../../assets/logos/google-gemini.png') as ImageSourcePropType,
  google: require('../../assets/logos/google.png') as ImageSourcePropType,
  googleOne: require('../../assets/logos/google-one.png') as ImageSourcePropType,
  googlePhotos: require('../../assets/logos/google-photos.png') as ImageSourcePropType,
  chatgpt: require('../../assets/logos/chatgpt.png') as ImageSourcePropType,
  appStore: require('../../assets/logos/app-store.png') as ImageSourcePropType,
  googlePlay: require('../../assets/logos/google-play.png') as ImageSourcePropType,
};

export interface ChannelMeta {
  id: SubscriptionChannel;
  product: AIProductId;
  label: string;
  shortLabel: string;
  subtitle: string;
  logo: ImageSourcePropType;
}

export const GEMINI_CHANNELS: GeminiChannel[] = [
  'Gemini Notebook',
  'Gmail',
  'Google Calendar',
  'Google Drive',
  'Google Gemini',
  'Google',
  'Google One',
  'Google Photos',
];

export const CHANNEL_CATALOG: Record<SubscriptionChannel, ChannelMeta> = {
  'Gemini Notebook': {
    id: 'Gemini Notebook',
    product: 'gemini',
    label: 'Gemini Notebook',
    shortLabel: 'Notebook',
    subtitle: 'NotebookLM 订阅途径',
    logo: LOGOS.geminiNotebook,
  },
  Gmail: {
    id: 'Gmail',
    product: 'gemini',
    label: 'Gmail',
    shortLabel: 'Gmail',
    subtitle: 'Gmail - Email by Google',
    logo: LOGOS.gmail,
  },
  'Google Calendar': {
    id: 'Google Calendar',
    product: 'gemini',
    label: 'Google Calendar',
    shortLabel: 'Calendar',
    subtitle: 'Google 日历内购订阅',
    logo: LOGOS.googleCalendar,
  },
  'Google Drive': {
    id: 'Google Drive',
    product: 'gemini',
    label: 'Google Drive',
    shortLabel: 'Drive',
    subtitle: 'Google 云端硬盘内购订阅',
    logo: LOGOS.googleDrive,
  },
  'Google Gemini': {
    id: 'Google Gemini',
    product: 'gemini',
    label: 'Google Gemini',
    shortLabel: 'Gemini',
    subtitle: 'Google Gemini 官方客户端',
    logo: LOGOS.googleGemini,
  },
  Google: {
    id: 'Google',
    product: 'gemini',
    label: 'Google',
    shortLabel: 'Google',
    subtitle: 'Google 搜索 App 内购订阅',
    logo: LOGOS.google,
  },
  'Google One': {
    id: 'Google One',
    product: 'gemini',
    label: 'Google One',
    shortLabel: 'Google One',
    subtitle: 'Google One 会员中心订阅',
    logo: LOGOS.googleOne,
  },
  'Google Photos': {
    id: 'Google Photos',
    product: 'gemini',
    label: 'Google Photos',
    shortLabel: 'Photos',
    subtitle: 'Google 相册内购订阅',
    logo: LOGOS.googlePhotos,
  },
  ChatGPT: {
    id: 'ChatGPT',
    product: 'chatgpt',
    label: 'ChatGPT',
    shortLabel: 'ChatGPT',
    subtitle: 'OpenAI ChatGPT 官方订阅',
    logo: LOGOS.chatgpt,
  },
};

/**
 * 兼容旧版存档渠道命名（如 'notebook' -> 'Gemini Notebook', 'Gemini' -> 'Google Gemini'）
 */
export function normalizeSubscriptionChannel(
  raw: string | undefined,
  product: AIProductId
): SubscriptionChannel {
  if (product === 'chatgpt') return 'ChatGPT';
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return 'Google One';
  if (trimmed === 'notebook' || trimmed.toLowerCase() === 'gemini notebook') {
    return 'Gemini Notebook';
  }
  if (trimmed === 'Gemini' || trimmed.toLowerCase() === 'google gemini') {
    return 'Google Gemini';
  }
  if (trimmed in CHANNEL_CATALOG) {
    return trimmed as SubscriptionChannel;
  }
  const matched = GEMINI_CHANNELS.find(
    (ch) => ch.toLowerCase() === trimmed.toLowerCase()
  );
  return matched ?? 'Google One';
}

export function normalizeProductTier(
  raw: string | undefined,
  product: AIProductId
): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return product === 'gemini' ? 'Pro' : 'Plus';
  }
  const lower = trimmed.toLowerCase().replace(/\s+/g, '');
  if (product === 'gemini') {
    if (lower === 'pro') return 'Pro';
    if (lower === 'ultra5x') return 'Ultra 5x';
    if (lower === 'ultra20x' || lower === 'ultra') return 'Ultra 20x';
  } else {
    if (lower === 'plus') return 'Plus';
    if (lower === 'pro10x') return 'Pro 10x';
    if (lower === 'pro20x' || lower === 'pro') return 'Pro 20x';
  }
  return trimmed;
}

/**
 * 特定渠道与套餐组合下的悬浮默认金额（不填写直接保存时生效，点击输入框无旧值无需删除即可重写）
 * a. 土区(TRY, AppStore / Google Play)：
 *    - Gemini: Pro -> 719.99 TRY, Ultra 5x -> 4749.99 TRY, Ultra 20x -> 8999.99 TRY
 *    - ChatGPT: Plus -> 499.99 TRY
 * b. 日区(JPY, AppStore / Google Play)：
 *    - Gemini: Pro -> 2900 JPY, Ultra 5x -> 14500 JPY, Ultra 20x -> 32000 JPY
 *    - ChatGPT: Plus -> 3000 JPY, Pro 10x -> 15000 JPY, Pro 20x -> 30000 JPY
 * c. 玻区(BOB, Google Play)：
 *    - ChatGPT: Pro 10x -> 690 BOB, Pro 20x -> 1379.99 BOB
 */
export function getFloatingDefaultAccountPrice(params: {
  platformType: PaymentPlatform;
  currency: CurrencyCode;
  product: AIProductId;
  tier: string;
}): number | undefined {
  const normTier = params.tier.trim().toLowerCase().replace(/\s+/g, '');
  if (params.currency === 'TRY') {
    if (params.product === 'gemini') {
      if (normTier === 'pro') return 719.99;
      if (normTier === 'ultra5x') return 4749.99;
      if (normTier === 'ultra20x') return 8999.99;
    }
    if (params.product === 'chatgpt' && normTier === 'plus') {
      return 499.99;
    }
  }
  if (params.currency === 'JPY') {
    if (params.product === 'gemini') {
      if (normTier === 'pro') return 2900;
      if (normTier === 'ultra5x') return 14500;
      if (normTier === 'ultra20x') return 32000;
    }
    if (params.product === 'chatgpt') {
      if (normTier === 'plus') return 3000;
      if (normTier === 'pro10x') return 15000;
      if (normTier === 'pro20x') return 30000;
    }
  }
  if (params.platformType === 'google_play' && params.currency === 'BOB') {
    if (params.product === 'chatgpt' && normTier === 'pro10x') {
      return 690;
    }
    if (params.product === 'chatgpt' && normTier === 'pro20x') {
      return 1379.99;
    }
  }
  return undefined;
}

export function getChannelMeta(
  channel: string,
  fallbackProduct: AIProductId = 'gemini'
): ChannelMeta {
  const norm = normalizeSubscriptionChannel(channel, fallbackProduct);
  return CHANNEL_CATALOG[norm];
}

export interface ProductMeta {
  id: AIProductId;
  name: string;
  shortTag: string;
  accent: string;
  accentSoft: string;
  accentBorder: string;
  logo: ImageSourcePropType;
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
    logo: LOGOS.googleGemini,
    channels: GEMINI_CHANNELS,
    presetTiers: ['Pro', 'Ultra 5x', 'Ultra 20x'],
    serviceTypes: ['antigravity_family', 'flow', 'colab', 'gemini_app'],
  },
  chatgpt: {
    id: 'chatgpt',
    name: 'ChatGPT',
    shortTag: 'OpenAI',
    accent: '#0D9488',      // Teal 600
    accentSoft: '#F0FDFA',  // Teal 50
    accentBorder: '#99F6E4',
    logo: LOGOS.chatgpt,
    channels: ['ChatGPT'],
    presetTiers: ['Plus', 'Pro 10x', 'Pro 20x'],
    serviceTypes: ['gpt_rental'],
  },
};

/**
 * 单个充值平台账号可挂载的所有标准订阅途径（1个 ChatGPT + 8个 Gemini 不同途径）
 */
export const ALL_PLATFORM_CHANNELS: {
  product: AIProductId;
  channel: SubscriptionChannel;
  shortLabel: string;
  logo: ImageSourcePropType;
}[] = [
  {
    product: 'chatgpt',
    channel: 'ChatGPT',
    shortLabel: 'ChatGPT',
    logo: LOGOS.chatgpt,
  },
  ...GEMINI_CHANNELS.map((ch) => ({
    product: 'gemini' as const,
    channel: ch,
    shortLabel: CHANNEL_CATALOG[ch].shortLabel,
    logo: CHANNEL_CATALOG[ch].logo,
  })),
];

export interface PlatformMeta {
  id: PaymentPlatform;
  label: string;
  shortLabel: string;
  accountHint: string;
  iconName: 'logo-apple' | 'logo-google-playstore';
  logo: ImageSourcePropType;
  tint: string;
  bg: string;
  border: string;
}

export const PLATFORM_CATALOG: Record<PaymentPlatform, PlatformMeta> = {
  apple_id: {
    id: 'apple_id',
    label: 'App Store (Apple ID)',
    shortLabel: 'App Store',
    accountHint: '例如 tr-store01@icloud.com',
    iconName: 'logo-apple',
    logo: LOGOS.appStore,
    tint: '#0369A1',
    bg: '#F0F9FF',
    border: '#BAE6FD',
  },
  google_play: {
    id: 'google_play',
    label: 'Google Play',
    shortLabel: 'Google Play',
    accountHint: '例如 bo-play01@gmail.com',
    iconName: 'logo-google-playstore',
    logo: LOGOS.googlePlay,
    tint: '#047857',
    bg: '#ECFDF5',
    border: '#A7F3D0',
  },
};

export interface ServiceMeta {
  type: ServiceType;
  product: AIProductId;
  name: string;
  shortName: string;
  description: string;
  iconName: IoniconName;
  logo?: ImageSourcePropType;
  badgeColor: string;
  badgeBg: string;
}

export const SERVICE_CATALOG: Record<ServiceType, ServiceMeta> = {
  antigravity_family: {
    type: 'antigravity_family',
    product: 'gemini',
    name: '反重力家庭组',
    shortName: '反重力',
    description: '支持 1~5 人车席位管理',
    iconName: 'rocket-outline',
    badgeColor: '#6D28D9',
    badgeBg: '#F5F3FF',
  },
  flow: {
    type: 'flow',
    product: 'gemini',
    name: 'Flow',
    shortName: 'Flow',
    description: '按 AI 账号时间到期 · 支持登号与拉家庭组',
    iconName: 'videocam-outline',
    badgeColor: '#2563EB',
    badgeBg: '#EFF6FF',
  },
  colab: {
    type: 'colab',
    product: 'gemini',
    name: 'colab',
    shortName: 'colab',
    description: '按 AI 账号时间到期 · Google Colab 算力',
    iconName: 'code-slash-outline',
    badgeColor: '#D97706',
    badgeBg: '#FFFBEB',
  },
  gemini_app: {
    type: 'gemini_app',
    product: 'gemini',
    name: 'Gemini App/网页端',
    shortName: 'Gemini端',
    description: 'App 与网页端对话订阅使用',
    iconName: 'sparkles-outline',
    logo: LOGOS.googleGemini,
    badgeColor: '#4338CA',
    badgeBg: '#EEF2FF',
  },
  gpt_rental: {
    type: 'gpt_rental',
    product: 'chatgpt',
    name: '租号',
    shortName: 'GPT租号',
    description: 'ChatGPT 账号独享或拼车租号',
    iconName: 'key-outline',
    logo: LOGOS.chatgpt,
    badgeColor: '#0F766E',
    badgeBg: '#F0FDFA',
  },
};

export const CAR_SIZE_OPTIONS: {
  value: CarSize;
  label: string;
  iconName: IoniconName;
}[] = [
  { value: 1, label: '1人车', iconName: 'person-outline' },
  { value: 2, label: '2人车', iconName: 'people-outline' },
  { value: 3, label: '3人车', iconName: 'people-outline' },
  { value: 4, label: '4人车', iconName: 'people-circle-outline' },
  { value: 5, label: '5人车', iconName: 'car-sport-outline' },
];

export const FLOW_MODE_OPTIONS: {
  value: FlowAccessMode;
  label: string;
  iconName: IoniconName;
}[] = [
  { value: 'login', label: '登号', iconName: 'log-in-outline' },
  { value: 'family_invite', label: '拉家庭组', iconName: 'people-outline' },
];

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  flag: string;
  name: string;
  label: string;
  /** 贴合实际跨区充值成本的默认对人民币汇率（含土区礼品卡/支付网关损耗、玻区卡组织官方汇率） */
  defaultRateToCNY: number;
}

export const CURRENCY_CATALOG: Record<CurrencyCode, CurrencyMeta> = {
  CNY: {
    code: 'CNY',
    symbol: '¥',
    flag: '🇨🇳',
    name: '人民币',
    label: '¥ 人民币 (CNY)',
    defaultRateToCNY: 1,
  },
  USD: {
    code: 'USD',
    symbol: '$',
    flag: '🇺🇸',
    name: '美元',
    label: '$ 美元 (USD)',
    defaultRateToCNY: 6.76,
  },
  TRY: {
    code: 'TRY',
    symbol: '₺',
    flag: '🇹🇷',
    name: '土耳其币',
    label: '₺ 土耳其币 (TRY)',
    // 含土区礼品卡溢价与外币购汇损耗：8999.99 TRY ≈ ¥1251
    defaultRateToCNY: 0.139,
  },
  BOB: {
    code: 'BOB',
    symbol: 'Bs.',
    flag: '🇧🇴',
    name: '玻利维亚币',
    label: 'Bs. 玻利维亚币 (BOB)',
    // 按卡组织实际市场汇率结算(含外币刷卡点差)：690 BOB ≈ ¥395（不到400），1379.99 BOB ≈ ¥791
    defaultRateToCNY: 0.573,
  },
  JPY: {
    code: 'JPY',
    symbol: 'JP¥',
    flag: '🇯🇵',
    name: '日元',
    label: 'JP¥ 日元 (JPY)',
    // 含外币卡刷卡点差/日区礼品卡损耗：32000 JPY ≈ ¥1344，3000 JPY ≈ ¥126
    defaultRateToCNY: 0.042,
  },
  HKD: {
    code: 'HKD',
    symbol: 'HK$',
    flag: '🇭🇰',
    name: '港币',
    label: 'HK$ 港币 (HKD)',
    defaultRateToCNY: 0.86,
  },
};

export const ACCOUNT_CURRENCY_OPTIONS: CurrencyCode[] = [
  'TRY',
  'BOB',
  'JPY',
  'USD',
  'CNY',
  'HKD',
];

export const CUSTOMER_CURRENCY_OPTIONS: CurrencyCode[] = [
  'CNY',
  'USD',
  'HKD',
  'JPY',
  'TRY',
  'BOB',
];

export const DEFAULT_RATES_TO_CNY: Record<CurrencyCode, number> = {
  CNY: 1,
  USD: CURRENCY_CATALOG.USD.defaultRateToCNY,
  TRY: CURRENCY_CATALOG.TRY.defaultRateToCNY,
  BOB: CURRENCY_CATALOG.BOB.defaultRateToCNY,
  JPY: CURRENCY_CATALOG.JPY.defaultRateToCNY,
  HKD: CURRENCY_CATALOG.HKD.defaultRateToCNY,
};

export const PERSPECTIVE_TABS: {
  id: ViewPerspective;
  label: string;
  subtitle: string;
  iconName: IoniconName;
}[] = [
  {
    id: 'by_account',
    label: 'AI账号',
    subtitle: '按各 AI 账号展开服务与客户',
    iconName: 'id-card-outline',
  },
  {
    id: 'by_service',
    label: '按服务',
    subtitle: '按反重力/Flow/colab/租号查客户状态',
    iconName: 'grid-outline',
  },
  {
    id: 'by_platform',
    label: '按平台号',
    subtitle: '区分平台的多AI账号与8途径管理',
    iconName: 'wallet-outline',
  },
];

export function getTierIconName(tier: string): IoniconName {
  const lower = tier.toLowerCase();
  if (lower.includes('20x')) return 'diamond-outline';
  if (lower.includes('5x') || lower.includes('10x') || lower.includes('ultra')) {
    return 'flash-outline';
  }
  return 'ribbon-outline';
}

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
