export type AIProductId = 'gemini' | 'chatgpt';

export type PaymentPlatform = 'apple_id' | 'google_play';

export type GeminiChannel = 'Google' | 'Gemini' | 'Google One' | 'notebook';
export type ChatGPTChannel = 'ChatGPT';
export type SubscriptionChannel = GeminiChannel | ChatGPTChannel;

export type GeminiServiceType =
  | 'antigravity_family'
  | 'flow'
  | 'colab'
  | 'gemini_app';

export type ChatGPTServiceType = 'gpt_rental';

export type ServiceType = GeminiServiceType | ChatGPTServiceType;

export type CarSize = 1 | 2 | 3 | 4 | 5;

export type FlowAccessMode = 'login' | 'family_invite';

/**
 * 支持币种：人民币、美元、土耳其里拉、玻利维亚诺、港币
 */
export type CurrencyCode = 'CNY' | 'USD' | 'TRY' | 'BOB' | 'HKD';

/**
 * 汇率与显示模式配置
 */
export interface CurrencySettings {
  /** true: App内所有金额折算为人民币(≈¥)显示；false: 按各条目原币种显示 */
  displayInCNY: boolean;
  /** 1 单位对应币种折合人民币汇率 */
  ratesToCNY: Record<CurrencyCode, number>;
}

/**
 * 单个服务下的客户或客户群记录
 */
export interface CustomerSubscription {
  id: string;
  /** 客户昵称或客户群名称 */
  name: string;
  /** 轻量备注（如微信号、席位备注等，选填） */
  note?: string;
  /** 续费到期日 YYYY-MM-DD */
  renewalDate: string;
  /** 客户续费价格 */
  price: number;
  /** 收款币种（默认人民币 CNY） */
  currency: CurrencyCode;
  /** 若所属服务为 Flow，可记录该客户是 登号 还是 拉家庭组 */
  flowMode?: FlowAccessMode;
}

/**
 * 账号下的具体服务模块
 */
export interface AccountServiceSlot {
  id: string;
  type: ServiceType;
  /** 反重力家庭组专属：几人车（1~5人车） */
  carSize?: CarSize;
  /** Flow 服务专属：默认/当前模式（登号 / 拉家庭组） */
  flowMode?: FlowAccessMode;
  /** 该服务挂载的客户/客户群列表 */
  customers: CustomerSubscription[];
}

/**
 * AI 产品订阅主账号
 * 注：同一个 platformType + platformAccount 可同时关联多个 AIAccount（例如同时订 ChatGPT + 多个不同途径的 Gemini）
 */
export interface AIAccount {
  id: string;
  product: AIProductId;
  /** AI 产品登录账号（如邮箱） */
  accountEmail: string;
  /** 账号别名/编号（如“土区主力1号车”，选填） */
  alias?: string;
  /** 扣款平台：Apple ID 或 Google Play */
  platformType: PaymentPlatform;
  /** 对应的平台账号（如 AppStore 账号 / Google Play 账号） */
  platformAccount: string;
  /** 订阅途径：Gemini支持 Google/Gemini/Google One/notebook；ChatGPT仅 ChatGPT */
  subscriptionChannel: SubscriptionChannel;
  /** 产品类别（如 Plus / Pro 10x / Pro 20x / Pro / Ultra 或自定义） */
  tier: string;
  /** 账号订阅续费日期 YYYY-MM-DD */
  renewalDate: string;
  /** 账号订阅成本价格 */
  price: number;
  /** 账号充值币种（如 USD $ / TRY ₺ / BOB Bs. / CNY ¥ / HKD HK$） */
  currency: CurrencyCode;
  /** 账号包含的服务列表 */
  services: AccountServiceSlot[];
  createdAt: string;
  updatedAt: string;
}

/**
 * 快速在某个已有平台账号下新增指定途径订阅时的预填参数
 */
export interface AccountPresetDraft {
  product: AIProductId;
  platformType: PaymentPlatform;
  platformAccount: string;
  subscriptionChannel: SubscriptionChannel;
}

/**
 * 工作台分类查看维度
 */
export type ViewPerspective =
  | 'by_account'   // 按 AI 产品账号
  | 'by_product'   // 按 AI 产品 (Gemini / ChatGPT)
  | 'by_service'   // 按具体服务 (反重力家庭组 / Flow / colab / Gemini网页端 / 租号)
  | 'by_platform'; // 按充值平台账号 (AppStore / Google Play 账号，支持一平台多AI账号&多途径)

export type ProductFilter = 'all' | AIProductId;

export type UrgencyFilter = 'all' | 'urgent_account' | 'urgent_customer';

/**
 * 可选账号登录与云端备份状态
 */
export interface CloudUserSession {
  userId: string;
  emailOrUsername: string;
  displayName: string;
  token: string;
  lastSyncedAt?: string;
}

export interface CloudBackupConfig {
  /** 用户自建云服务器 API 地址，例如 https://api.yourdomain.com */
  serverBaseUrl: string;
  autoSyncOnChange: boolean;
}

export interface BackupSnapshotPayload {
  schemaVersion: number;
  exportedAt: string;
  accounts: AIAccount[];
  currencySettings?: CurrencySettings;
}
