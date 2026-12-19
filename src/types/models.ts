export type AIProductId = 'gemini' | 'chatgpt';

export type PaymentPlatform = 'apple_id' | 'google_play';

export type GeminiChannel =
  | 'Gemini Notebook'
  | 'Gmail'
  | 'Google Calendar'
  | 'Google Drive'
  | 'Google Gemini'
  | 'Google'
  | 'Google One'
  | 'Google Photos';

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
 * 支持币种：人民币、美元、土耳其里拉、玻利维亚诺、日元、港币
 */
export type CurrencyCode = 'CNY' | 'USD' | 'TRY' | 'BOB' | 'JPY' | 'HKD';

/**
 * 汇率与显示模式配置
 */
export interface CurrencySettings {
  /** true: App内所有金额折算为人民币(≈¥)显示；false: 按各条目原币种显示 */
  displayInCNY: boolean;
  /** 1 单位对应币种折合人民币汇率 */
  ratesToCNY: Record<CurrencyCode, number>;
  /** 是否在自动刷新公开汇率时按实际充值渠道修正（土区礼品卡损耗 + 玻区卡组织官方汇率） */
  usePracticalChannelRate?: boolean;
  /** 最近一次刷新公开汇率的时间 ISO 字符串 */
  lastUpdatedAt?: string;
  /** 汇率来源说明 */
  rateSource?: string;
  /** 汇率默认配置版本号（用于无损升级旧版裸汇默认值） */
  rateSchemaVersion?: number;
}

/**
 * 客户身份五要素（全部非必填；微信号、手机号、任一谷歌号相同即判定为同一客户）
 */
export interface CustomerIdentityFields {
  /** 微信昵称（非必填） */
  wechatNickname?: string;
  /** 微信号（非必填，强绑定归并键） */
  wechatId?: string;
  /** 手机号（非必填，强绑定归并键） */
  phone?: string;
  /** 备注（非必填，单次服务记录选填） */
  note?: string;
  /** 谷歌号（可多个，任一谷歌号一致即判定为同一人，非必填，强绑定归并键） */
  googleEmails?: string[];
}

/**
 * 客户档案主记录（用于维系客户完整资料；同一客户可保存多条备注与多个谷歌号供服务处拉取选填）
 */
export interface CustomerArchiveRecord {
  id: string;
  /** 微信昵称（单值，选填） */
  wechatNickname?: string;
  /** 微信号（单值，强绑定归并键，选填） */
  wechatId?: string;
  /** 手机号（单值，强绑定归并键，选填） */
  phone?: string;
  /** 客户备注列表（同一人可有多条备注） */
  notes: string[];
  /** 谷歌号列表（同一人可有多个谷歌号，任一号一致即识别为同一人） */
  googleEmails: string[];
  createdAt: string;
  updatedAt: string;
}

/**
 * 单个服务下的客户或客户群记录
 */
export interface CustomerSubscription extends CustomerIdentityFields {
  id: string;
  /** 关联的客户档案 ID（选填，强绑定匹配同样生效） */
  archiveId?: string;
  /** 兼容展示名称（自动取微信昵称或首个非空标识） */
  name: string;
  /** 续费到期日 YYYY-MM-DD（注：colab 与 flow 实际按所属 AI 账号订阅时间到期） */
  renewalDate: string;
  /** 客户订阅/上车日期 YYYY-MM-DD（选填；colab、flow 填写后显示用户已用时间，没填不显示） */
  startDate?: string;
  /** 客户续费价格 */
  price: number;
  /** 收款币种（默认人民币 CNY） */
  currency: CurrencyCode;
  /** 若所属服务为 Flow，可记录该客户是 登号 还是 拉家庭组 */
  flowMode?: FlowAccessMode;
  /** 当前在车周期对应的「服务中」账本流水 ID（用于 +1月结转完结、或下车时直接在原单附退费） */
  activeLedgerEntryId?: string;
  /** 标记已完成 v2 字段迁移，避免清空微信昵称后被旧 name 回填 */
  schemaV2?: boolean;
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
  /** colab / Flow 专属：若本周期已售出（含点数用完提前下车），记录当前周期订阅刷新日 YYYY-MM-DD；在该日期到来前不再提醒空位 */
  soldUntilDate?: string;
  /** 该服务挂载的客户/客户群列表 */
  customers: CustomerSubscription[];
}

/**
 * AI 产品订阅主账号
 * 注：同一个 platformType + platformAccount 可同时关联多个 AIAccount（例如同时订 ChatGPT + 8个不同途径的 Gemini）
 */
export interface AIAccount {
  id: string;
  product: AIProductId;
  /** AI 产品登录账号（如邮箱） */
  accountEmail: string;
  /** 账号别名/编号（如“土区主力1号车”，选填） */
  alias?: string;
  /** 扣款平台：Apple ID (App Store) 或 Google Play */
  platformType: PaymentPlatform;
  /** 对应的平台账号（如 AppStore 账号 / Google Play 账号） */
  platformAccount: string;
  /** Google Play 渠道专属：记录由哪张信用卡充值扣款（选填） */
  paymentCard?: string;
  /** 订阅途径：Gemini支持 8 大官方途径；ChatGPT 为 ChatGPT */
  subscriptionChannel: SubscriptionChannel;
  /** 产品类别（Gemini: Pro / Ultra 5x / Ultra 20x；ChatGPT: Plus / Pro 10x / Pro 20x） */
  tier: string;
  /** 账号订阅续费日期 YYYY-MM-DD */
  renewalDate: string;
  /** 账号订阅成本价格 */
  price: number;
  /** 账号充值币种（如 USD $ / TRY ₺ / BOB Bs. / JPY JP¥ / CNY ¥ / HKD HK$） */
  currency: CurrencyCode;
  /** 账号包含的服务列表 */
  services: AccountServiceSlot[];
  /** 当前计费周期对应的「使用中」账本支出流水 ID */
  activeLedgerEntryId?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * 独立持久化的平台账号记录（支持单独新增与彻底删除）
 */
export interface SavedPlatformAccount {
  key: string;
  platformType: PaymentPlatform;
  platformAccount: string;
  createdAt: string;
}

/**
 * 快速在某个已有平台账号下新增指定途径订阅时的预填参数
 */
export interface AccountPresetDraft {
  product: AIProductId;
  platformType: PaymentPlatform;
  platformAccount: string;
  subscriptionChannel: SubscriptionChannel;
  /** 从平台退回余额池直接发起新开号时，默认勾选使用平台退回余额抵扣 */
  preferUsePlatformCredit?: boolean;
  /** 从已退出历史绑定一键原路重开时预填的原账号字段 */
  accountEmail?: string;
  alias?: string;
  tier?: string;
  price?: number;
  currency?: CurrencyCode;
  paymentCard?: string;
  reopenBindingId?: string;
}

/**
 * 底部主导航标签页
 */
export type MainTabId = 'workbench' | 'vacancies' | 'customers' | 'ledger';

/**
 * 工作台分类查看维度（已移除冗余的“按产品”，因外层已有 全部产品/Gemini/ChatGPT）
 */
export type ViewPerspective =
  | 'by_account'   // 按 AI 产品账号
  | 'by_service'   // 按具体服务 (反重力家庭组 / Flow / colab / Gemini网页端 / 租号)
  | 'by_platform'; // 按充值平台账号 (App Store / Google Play 账号)

export type ProductFilter = 'all' | AIProductId;

export type UrgencyFilter = 'all' | 'urgent_account' | 'urgent_customer';

/**
 * 点击左上角「账号待续费」后的专属分类维度：按 AI 账号 vs 按平台号
 */
export type UrgentAccountPerspective = 'by_account' | 'by_platform';

/**
 * 点击右上角「客户待续费」后的排序与聚类维度：
 * - by_expiry: 按到期时间（每项待续费服务独立，按到期先后排序）
 * - by_account: 按 AI 账号聚类（内部按到期时间排序，同时间优先聚集相同服务）
 * - by_service: 按服务聚类（内部按到期时间排序，同时间优先聚集相同 AI 账号）
 */
export type UrgentCustomerViewMode = 'by_expiry' | 'by_account' | 'by_service';

/**
 * 顶部概览收支框切换维度：当期在车 vs 账本累计总计
 */
export type DashboardFinanceScope = 'current' | 'ledger';

/**
 * 账本收支流水类型
 */
export type LedgerEntryType = 'income' | 'expense';

export type LedgerServiceStatus = 'in_progress' | 'completed' | 'early_ended';

/**
 * AI 账号退订退款去向：
 * - platform_balance: 退回平台账号余额池（如 Apple ID 余额，保留原实付投入不变，供后续开号/续期手动抵扣）
 * - payment_card: 原路退回付款信用卡/银行卡（如 Google Play 信用卡，不进平台余额池，直接冲减原支出单实付净额）
 */
export type ExpenseRefundDestination = 'platform_balance' | 'payment_card';

export type LedgerCategory =
  | 'account_open'             // 新建账号首期成本
  | 'account_renew'            // 账号顺延+1月成本
  | 'account_resubscribe'      // 账号原位退订重开新订阅成本
  | 'account_offboard_normal'  // 兼容未补录旧AI账号正常到期退出成本
  | 'account_offboard_early'   // 兼容未补录旧AI账号提前退出成本（含退回平台/退回信用卡标注）
  | 'customer_onboard'         // 客户上车首期收款
  | 'customer_renew'           // 客户+1月续费收款
  | 'customer_offboard_normal' // 兼容未补录旧客正常下车收款
  | 'customer_offboard_early'  // 提前下车（在原账单中附加退费 -xx）
  | 'manual_income'            // 手动记入收入
  | 'manual_expense';          // 手动记入支出

export interface LedgerEntry {
  id: string;
  type: LedgerEntryType;
  category: LedgerCategory;
  /** 履约状态：in_progress(服务中/未完结) | completed(已完结) | early_ended(提前下车/退订结算) */
  serviceStatus?: LedgerServiceStatus;
  /** 发生日期 YYYY-MM-DD（用于按日期统计/筛选收入与支出明细） */
  date: string;
  /** 精确创建时间 ISO */
  createdAt: string;
  /**
   * 实际计入总账收支的净额：
   * - 收入单：提前下车时 = originalAmount - refundAmount
   * - 支出单（实付新投入口径）：= 新充值实付金额（退回平台时不扣减原投入；下次使用平台退回余额抵扣时仅计入新充值部分，避免重复计算投入）
   */
  amount: number;
  currency: CurrencyCode;
  /** 原收款金额 / 账号本期账面订阅总价（含退回余额抵扣+新充值） */
  originalAmount?: number;
  /** 客户原账单内附带的退费金额（提前下车时显示 -refundAmount） */
  refundAmount?: number;
  /** 客户提前下车退费发生日期 YYYY-MM-DD */
  refundDate?: string;
  /** AI 账号提前退出时，按比例退回到对应平台账号的金额（转入平台余额池，不直接冲减原实付投入） */
  platformRefundAmount?: number;
  /** AI 账号退回平台发生日期 YYYY-MM-DD */
  platformRefundDate?: string;
  /** AI 账号提前退订时，原路退回付款信用卡/支付卡的金额（不进平台余额池，直接冲减该笔支出单实付净额 amount） */
  cardRefundAmount?: number;
  /** AI 账号退回信用卡发生日期 YYYY-MM-DD */
  cardRefundDate?: string;
  /** AI 账号开号/续费时，手动从该平台退回余额池抵扣的金额（不重复计入总支出） */
  platformCreditUsed?: number;
  /** AI 账号开号/续费时，除退回余额抵扣外实际新充值的金额 */
  newRechargeAmount?: number;
  /** 本期服务截止/到期日 YYYY-MM-DD（供账本展示周期） */
  periodEndDate?: string;
  product?: AIProductId;
  accountId?: string;
  accountLabel?: string;
  accountEmail?: string;
  accountAlias?: string;
  tier?: string;
  platformType?: PaymentPlatform;
  platformAccount?: string;
  paymentCard?: string;
  subscriptionChannel?: SubscriptionChannel;
  serviceType?: ServiceType;
  customerId?: string;
  archiveId?: string;
  customerSnapshot?: CustomerIdentityFields;
  title: string;
  subtitle?: string;
}

/**
 * 客户下车归档的历史服务记录（用于客户信息页查看历史服务、最后服务到期筛选与总付款核算）
 */
export interface CustomerHistoryRecord extends CustomerIdentityFields {
  id: string;
  originalCustomerId: string;
  archiveId?: string;
  name: string;
  product: AIProductId;
  accountId: string;
  accountEmail: string;
  accountAlias?: string;
  serviceType: ServiceType;
  flowMode?: FlowAccessMode;
  startDate?: string;
  /** 原定服务到期日 YYYY-MM-DD */
  plannedExpiryDate: string;
  /** 实际下车日期 YYYY-MM-DD */
  offboardDate: string;
  /** 实际服务截止/到期日（正常下车为原定到期日，提前下车为提前下车日，用于 n 个月内最后服务到期筛选） */
  effectiveEndDate: string;
  offboardMode: 'normal' | 'early';
  originalPrice: number;
  refundAmount: number;
  netPrice: number;
  currency: CurrencyCode;
  ledgerEntryId?: string;
  createdAt: string;
}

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

/**
 * 平台账号退回余额池流水（记录每个平台账号从 AI 账号退下来的钱，以及后续手动转为续费/新开号充值的抵扣明细）
 */
export type PlatformBalanceRecordType = 'refund_in' | 'credit_use';

export type PlatformBalanceRecordSource =
  | 'account_offboard'
  | 'account_resubscribe'
  | 'manual_refund'
  | 'account_renew'
  | 'account_open';

export interface PlatformBalanceRecord {
  id: string;
  type: PlatformBalanceRecordType;
  source: PlatformBalanceRecordSource;
  /** 发生日期 YYYY-MM-DD */
  date: string;
  createdAt: string;
  platformType: PaymentPlatform;
  platformAccount: string;
  currency: CurrencyCode;
  /** 正数金额：refund_in 表示退入平台余额，credit_use 表示抵扣转充使用 */
  amount: number;
  product?: AIProductId;
  accountId?: string;
  accountLabel?: string;
  accountEmail?: string;
  subscriptionChannel?: SubscriptionChannel;
  tier?: string;
  /** 关联的账本支出流水 ID（删除对应账单时同步回滚抵扣记录） */
  linkedLedgerEntryId?: string;
  note?: string;
}

export type PlatformBindingStatus = 'active' | 'voided';

/**
 * AI 账号退出时保留的「平台账号 ↔ AI 账号 + 订阅途径」历史绑定信息
 * 用于后续判断该平台某途径绑定是否仍在、重开该 AI 账号应走哪个平台与途径，支持手动设置作废
 */
export interface PlatformChannelBindingRecord {
  id: string;
  /** active: 绑定保留中；voided: 已手动设置作废 */
  status: PlatformBindingStatus;
  /** 最后一个订阅周期的起算日期 YYYY-MM-DD（选填，旧记录自动从账本末期支出单回溯） */
  lastCycleStartDate?: string;
  /** 该周期原定续费到期日 YYYY-MM-DD（选填） */
  plannedRenewalDate?: string;
  /** 关联的末期账本支出流水 ID（用于账本修改日期时同步更新） */
  linkedLedgerEntryId?: string;
  /** AI 账号退出日期 YYYY-MM-DD */
  exitDate: string;
  exitMode: 'normal' | 'early';
  platformType: PaymentPlatform;
  platformAccount: string;
  paymentCard?: string;
  product: AIProductId;
  accountEmail: string;
  accountAlias?: string;
  subscriptionChannel: SubscriptionChannel;
  tier: string;
  price: number;
  currency: CurrencyCode;
  refundToPlatformAmount?: number;
  voidedAt?: string;
  createdAt: string;
}

export interface BackupSnapshotPayload {
  schemaVersion: number;
  exportedAt: string;
  accounts: AIAccount[];
  currencySettings?: CurrencySettings;
  ledgerEntries?: LedgerEntry[];
  customerHistory?: CustomerHistoryRecord[];
  platformAccounts?: SavedPlatformAccount[];
  customerArchives?: CustomerArchiveRecord[];
  platformBalanceRecords?: PlatformBalanceRecord[];
  platformChannelBindings?: PlatformChannelBindingRecord[];
}
