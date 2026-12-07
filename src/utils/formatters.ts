import {
  CURRENCY_CATALOG,
  DEFAULT_RATES_TO_CNY,
  THEME,
} from '../constants/catalog';
import {
  AccountServiceSlot,
  AIAccount,
  CurrencyCode,
  CurrencySettings,
  CustomerSubscription,
  LedgerCategory,
  LedgerEntry,
  PlatformChannelBindingRecord,
  ServiceType,
} from '../types/models';

export type RenewalUrgency = 'overdue' | 'soon' | 'upcoming' | 'safe';

export interface RenewalStatus {
  daysLeft: number;
  urgency: RenewalUrgency;
  label: string;
  shortLabel: string;
  textColor: string;
  bgColor: string;
  borderColor: string;
  isUrgent: boolean; // <= 7 days or overdue
}

export function toDateString(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateString(dateStr: string): Date {
  const parts = dateStr.trim().split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

export function isValidDateString(dateStr: string): boolean {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) return false;
  const parsed = parseDateString(dateStr);
  return toDateString(parsed) === dateStr.trim();
}

export function addDaysToDateString(baseDateStr: string, days: number): string {
  const base = isValidDateString(baseDateStr)
    ? parseDateString(baseDateStr)
    : parseDateString(toDateString(new Date()));
  base.setDate(base.getDate() + days);
  return toDateString(base);
}

export function addMonthsToDateString(baseDateStr: string, months: number): string {
  const effectiveStr = isValidDateString(baseDateStr)
    ? baseDateStr.trim()
    : toDateString(new Date());
  const d = parseDateString(effectiveStr);
  const targetDay = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() !== targetDay) {
    d.setDate(0);
  }
  return toDateString(d);
}

export function shiftMonthsFromDateString(
  baseDateStr: string,
  deltaMonths: number
): string {
  const d = isValidDateString(baseDateStr)
    ? parseDateString(baseDateStr)
    : parseDateString(toDateString(new Date()));
  const targetDay = d.getDate();
  d.setMonth(d.getMonth() + deltaMonths);
  if (d.getDate() !== targetDay) {
    d.setDate(0);
  }
  return toDateString(d);
}

export function diffDaysBetweenDates(
  startDateStr: string,
  endDateStr: string
): number {
  const s = parseDateString(startDateStr);
  const e = parseDateString(endDateStr);
  return Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24));
}

/**
 * colab 与 flow 并非按客户订阅时间到期，而是跟随 AI 账号订阅时间到期
 */
export function isAccountBoundService(serviceType: ServiceType): boolean {
  return serviceType === 'colab' || serviceType === 'flow';
}

export function getEffectiveCustomerRenewalDate(
  customer: CustomerSubscription,
  serviceType: ServiceType,
  accountRenewalDate: string
): string {
  return isAccountBoundService(serviceType)
    ? accountRenewalDate
    : customer.renewalDate;
}

/**
 * 计算客户已用时间（仅当填写了 startDate 时返回，未填返回 null 不显示）
 */
export function getCustomerUsedTimeInfo(
  startDate?: string
): { daysUsed: number; label: string } | null {
  if (!startDate || !isValidDateString(startDate)) return null;
  const todayStr = toDateString(new Date());
  const diff = diffDaysBetweenDates(startDate, todayStr);
  if (diff < 0) {
    return {
      daysUsed: 0,
      label: `${startDate} 起算`,
    };
  }
  return {
    daysUsed: diff,
    label: `已用 ${diff} 天`,
  };
}

/**
 * 计算 AI 账号退出日距今天数描述（辅助判断平台与途径绑定冷却期）
 */
export function getElapsedDaysSinceExit(exitDateStr: string): {
  days: number;
  shortLabel: string;
  fullLabel: string;
} {
  if (!exitDateStr || !isValidDateString(exitDateStr)) {
    return { days: 0, shortLabel: '已退出', fullLabel: '已退出' };
  }
  const todayStr = toDateString(new Date());
  const days = diffDaysBetweenDates(exitDateStr, todayStr);
  if (days <= 0) {
    return {
      days: 0,
      shortLabel: '今日退出',
      fullLabel: `${exitDateStr} 退出（今日）`,
    };
  }
  return {
    days,
    shortLabel: `退${days}天`,
    fullLabel: `${exitDateStr} 退出（已过 ${days} 天）`,
  };
}

/**
 * 解析已退出 AI 账号最后一个计费周期的起止日期（从 xx 订阅 → 到 xx 退车）：
 * 1. 优先读取关联末期账本支出单 date（账本修改后自动实时联动）
 * 2. 其次读取绑定记录持久化的 lastCycleStartDate
 * 3. 兼容存量已退出记录：自动从账本支出流水中回溯该账号退出前最近一期的订阅起算日
 * 4. 兜底按原定续费日或正常到期退出日往前推 1 个月
 */
export function resolveExitedBindingCycleInfo(
  bind: PlatformChannelBindingRecord,
  ledgerEntries?: LedgerEntry[]
): {
  startDate: string | null;
  endDate: string;
  /** 完整展示：如 "订阅 2026-11-15 → 2026-12-05（退车）" */
  periodLabel: string;
  /** 紧凑展示（下拉副标题）：如 "2026-11-15 → 2026-12-05(退车)" */
  compactLabel: string;
} {
  const endDate = bind.exitDate;
  let startDate: string | null = null;

  if (bind.linkedLedgerEntryId && ledgerEntries && ledgerEntries.length > 0) {
    const linked = ledgerEntries.find((e) => e.id === bind.linkedLedgerEntryId);
    if (linked && isValidDateString(linked.date)) {
      startDate = linked.date.trim();
    }
  }

  if (!startDate && bind.lastCycleStartDate && isValidDateString(bind.lastCycleStartDate)) {
    startDate = bind.lastCycleStartDate.trim();
  }

  if (!startDate && ledgerEntries && ledgerEntries.length > 0) {
    const targetEmail = bind.accountEmail.trim().toLowerCase();
    const targetPlat = bind.platformAccount.trim().toLowerCase();

    const candidates = ledgerEntries.filter((e) => {
      if (e.type !== 'expense' || !isValidDateString(e.date)) return false;
      if (e.product && e.product !== bind.product) return false;
      const eEmail = (e.accountEmail || e.accountLabel || '')
        .trim()
        .toLowerCase();
      if (!eEmail || eEmail !== targetEmail) return false;
      if (
        targetPlat &&
        e.platformAccount &&
        (e.platformType !== bind.platformType ||
          e.platformAccount.trim().toLowerCase() !== targetPlat)
      ) {
        return false;
      }
      if (
        e.subscriptionChannel &&
        e.subscriptionChannel !== bind.subscriptionChannel
      ) {
        return false;
      }
      const exactExitMatch =
        e.platformRefundDate === endDate || e.periodEndDate === endDate;
      return exactExitMatch || e.date <= endDate;
    });

    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        const aExact =
          a.platformRefundDate === endDate || a.periodEndDate === endDate
            ? 1
            : 0;
        const bExact =
          b.platformRefundDate === endDate || b.periodEndDate === endDate
            ? 1
            : 0;
        if (aExact !== bExact) return bExact - aExact;
        const dDiff = b.date.localeCompare(a.date);
        if (dDiff !== 0) return dDiff;
        return b.createdAt.localeCompare(a.createdAt);
      });
      startDate = candidates[0].date.trim();
    }
  }

  if (!startDate) {
    if (bind.plannedRenewalDate && isValidDateString(bind.plannedRenewalDate)) {
      startDate = shiftMonthsFromDateString(bind.plannedRenewalDate, -1);
    } else if (bind.exitMode === 'normal' && isValidDateString(endDate)) {
      startDate = shiftMonthsFromDateString(endDate, -1);
    }
  }

  const periodLabel = startDate
    ? `订阅 ${startDate} → ${endDate}（退车）`
    : `${endDate}（退车）`;
  const compactLabel = startDate
    ? `${startDate} → ${endDate}(退车)`
    : `${endDate}(退车)`;

  return {
    startDate,
    endDate,
    periodLabel,
    compactLabel,
  };
}

/**
 * AI 账号提前退出（退回平台余额）应退金额与净值折算：保留按自然周期实际天数折算
 */
export function calculateEarlyOffboardRefund(params: {
  price: number;
  offboardDate: string;
  expiryDate: string;
  startDate?: string;
}): {
  remainingDays: number;
  cycleDays: number;
  suggestedRefund: number;
  netIncome: number;
} {
  const safePrice = Number.isFinite(params.price) && params.price > 0 ? params.price : 0;
  const remainingDays = Math.max(
    0,
    diffDaysBetweenDates(params.offboardDate, params.expiryDate)
  );

  let cycleDays = 30;
  if (params.startDate && isValidDateString(params.startDate)) {
    const customSpan = diffDaysBetweenDates(params.startDate, params.expiryDate);
    if (customSpan > 0 && customSpan <= 45) {
      cycleDays = customSpan;
    } else {
      const prevCycleStart = shiftMonthsFromDateString(params.expiryDate, -1);
      cycleDays = Math.max(
        1,
        diffDaysBetweenDates(prevCycleStart, params.expiryDate)
      );
    }
  } else if (isValidDateString(params.expiryDate)) {
    const prevCycleStart = shiftMonthsFromDateString(params.expiryDate, -1);
    cycleDays = Math.max(
      1,
      diffDaysBetweenDates(prevCycleStart, params.expiryDate)
    );
  }

  const ratio =
    remainingDays <= 0 ? 0 : Math.min(1, remainingDays / Math.max(1, cycleDays));
  const suggestedRefund = Number((safePrice * ratio).toFixed(2));
  const netIncome = Number(Math.max(0, safePrice - suggestedRefund).toFixed(2));

  return {
    remainingDays,
    cycleDays,
    suggestedRefund,
    netIncome,
  };
}

export interface CustomerEarlyOffboardRefundResult {
  /** 是否支持按 30 天周期自动折算（常规月付始终支持；colab/Flow 填写了客户订阅日时支持，未填时由用户手填） */
  canAutoProrate: boolean;
  /** 本周期起算日期 YYYY-MM-DD */
  cycleStartDate: string;
  /** 实际已用天数（按日期差：退车日 - 本期起算日，最小为 0） */
  usedDays: number;
  /** 剩余可退天数（固定按 30 天本周期减去实际已用天数，范围 0~30） */
  remainingDays: number;
  /** 客户退车固定核算周期天数（30 天） */
  cycleDays: number;
  /** 按剩余时间比例折算的建议退款金额 */
  suggestedRefund: number;
  /** 扣除建议退款后的本期实收净额 */
  netIncome: number;
}

function extractRenewPeriodStartFromSubtitle(
  subtitle: string | undefined,
  expiryDate: string
): string | null {
  if (!subtitle || !isValidDateString(expiryDate)) return null;
  const match = subtitle.match(/(\d{4}-\d{2}-\d{2})\s*→\s*(\d{4}-\d{2}-\d{2})/);
  if (!match) return null;
  const [, startCandidate, endCandidate] = match;
  if (!isValidDateString(startCandidate) || endCandidate !== expiryDate) {
    return null;
  }
  const span = diffDaysBetweenDates(startCandidate, expiryDate);
  return span >= 28 && span <= 31 ? startCandidate : null;
}

/**
 * 客户退车应退金额折算（统一按 30 天算本周期，减去实际已用时间，剩余时间按比例退款）：
 * - 常规月付服务：自动推导本周期起算日，按 30 - 已用天数 折算建议退费
 * - colab / Flow：填写了客户订阅日（startDate）时同样按 30 - 已用天数 自动折算；未填时保持手动输入
 */
export function calculateCustomerEarlyOffboardRefund(params: {
  price: number;
  offboardDate: string;
  expiryDate: string;
  serviceType: ServiceType;
  customerStartDate?: string;
  activeBillDate?: string;
  activeBillCategory?: LedgerCategory;
  activeBillSubtitle?: string;
}): CustomerEarlyOffboardRefundResult {
  const CYCLE_DAYS = 30;
  const safePrice =
    Number.isFinite(params.price) && params.price > 0 ? params.price : 0;
  const bound = isAccountBoundService(params.serviceType);

  if (bound) {
    const hasExplicitStart = Boolean(
      params.customerStartDate && isValidDateString(params.customerStartDate)
    );
    if (!hasExplicitStart) {
      return {
        canAutoProrate: false,
        cycleStartDate: params.offboardDate,
        usedDays: 0,
        remainingDays: 0,
        cycleDays: CYCLE_DAYS,
        suggestedRefund: 0,
        netIncome: Number(safePrice.toFixed(2)),
      };
    }

    let cycleStartDate = params.customerStartDate!.trim();
    if (
      params.activeBillCategory === 'customer_renew' &&
      params.activeBillDate &&
      isValidDateString(params.activeBillDate) &&
      params.activeBillDate.trim() > cycleStartDate
    ) {
      cycleStartDate = params.activeBillDate.trim();
    }

    const usedDays = isValidDateString(params.offboardDate)
      ? Math.max(0, diffDaysBetweenDates(cycleStartDate, params.offboardDate))
      : 0;
    const remainingDays = Math.max(0, CYCLE_DAYS - usedDays);
    const ratio =
      remainingDays <= 0 ? 0 : Math.min(1, remainingDays / CYCLE_DAYS);
    const suggestedRefund = Number((safePrice * ratio).toFixed(2));
    const netIncome = Number(Math.max(0, safePrice - suggestedRefund).toFixed(2));

    return {
      canAutoProrate: true,
      cycleStartDate,
      usedDays,
      remainingDays,
      cycleDays: CYCLE_DAYS,
      suggestedRefund,
      netIncome,
    };
  }

  // 常规月付服务：推导本周期起算日
  let cycleStartDate = isValidDateString(params.expiryDate)
    ? shiftMonthsFromDateString(params.expiryDate, -1)
    : params.offboardDate;

  if (params.activeBillCategory === 'customer_renew') {
    const renewPeriodStart = extractRenewPeriodStartFromSubtitle(
      params.activeBillSubtitle,
      params.expiryDate
    );
    if (renewPeriodStart) {
      cycleStartDate = renewPeriodStart;
    }
  } else if (
    params.activeBillDate &&
    isValidDateString(params.activeBillDate) &&
    isValidDateString(params.expiryDate)
  ) {
    const span = diffDaysBetweenDates(params.activeBillDate, params.expiryDate);
    if (span >= 1 && span <= 35) {
      cycleStartDate = params.activeBillDate.trim();
    }
  } else if (
    params.customerStartDate &&
    isValidDateString(params.customerStartDate) &&
    isValidDateString(params.expiryDate)
  ) {
    const span = diffDaysBetweenDates(
      params.customerStartDate,
      params.expiryDate
    );
    if (span >= 1 && span <= 35) {
      cycleStartDate = params.customerStartDate.trim();
    }
  }

  const usedDays =
    isValidDateString(cycleStartDate) && isValidDateString(params.offboardDate)
      ? Math.max(0, diffDaysBetweenDates(cycleStartDate, params.offboardDate))
      : 0;
  const remainingDays = Math.max(0, CYCLE_DAYS - usedDays);
  const ratio =
    remainingDays <= 0 ? 0 : Math.min(1, remainingDays / CYCLE_DAYS);
  const suggestedRefund = Number((safePrice * ratio).toFixed(2));
  const netIncome = Number(Math.max(0, safePrice - suggestedRefund).toFixed(2));

  return {
    canAutoProrate: true,
    cycleStartDate,
    usedDays,
    remainingDays,
    cycleDays: CYCLE_DAYS,
    suggestedRefund,
    netIncome,
  };
}

export function getRenewalStatus(dateStr: string): RenewalStatus {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = parseDateString(dateStr);
  const diffMs = target.getTime() - today.getTime();
  const daysLeft = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (daysLeft < 0) {
    const overdueDays = Math.abs(daysLeft);
    return {
      daysLeft,
      urgency: 'overdue',
      label: `已逾期 ${overdueDays} 天`,
      shortLabel: `逾期${overdueDays}天`,
      textColor: THEME.danger,
      bgColor: THEME.dangerSoft,
      borderColor: '#FECDD3',
      isUrgent: true,
    };
  }

  if (daysLeft === 0) {
    return {
      daysLeft: 0,
      urgency: 'overdue',
      label: '今日到期',
      shortLabel: '今日到期',
      textColor: THEME.danger,
      bgColor: THEME.dangerSoft,
      borderColor: '#FECDD3',
      isUrgent: true,
    };
  }

  if (daysLeft <= 7) {
    return {
      daysLeft,
      urgency: 'soon',
      label: `剩 ${daysLeft} 天`,
      shortLabel: `剩${daysLeft}天`,
      textColor: THEME.warning,
      bgColor: THEME.warningSoft,
      borderColor: '#FDE68A',
      isUrgent: true,
    };
  }

  if (daysLeft <= 15) {
    return {
      daysLeft,
      urgency: 'upcoming',
      label: `剩 ${daysLeft} 天`,
      shortLabel: `剩${daysLeft}天`,
      textColor: '#0284C7',
      bgColor: '#F0F9FF',
      borderColor: '#BAE6FD',
      isUrgent: false,
    };
  }

  return {
    daysLeft,
    urgency: 'safe',
    label: `剩 ${daysLeft} 天`,
    shortLabel: `剩${daysLeft}天`,
    textColor: THEME.success,
    bgColor: THEME.successSoft,
    borderColor: '#A7F3D0',
    isUrgent: false,
  };
}

export function cleanNumber(num: number, maxDecimals = 2): string {
  if (!Number.isFinite(num)) return '0';
  if (Number.isInteger(num)) return `${num}`;
  return num.toFixed(maxDecimals).replace(/\.?0+$/, '');
}

export function convertToCNY(
  amount: number,
  currency: CurrencyCode,
  settings?: CurrencySettings
): number {
  if (!Number.isFinite(amount)) return 0;
  const safeCurrency = CURRENCY_CATALOG[currency] ? currency : 'CNY';
  if (safeCurrency === 'CNY') return amount;
  const rate =
    settings?.ratesToCNY[safeCurrency] ??
    DEFAULT_RATES_TO_CNY[safeCurrency] ??
    1;
  return amount * rate;
}

/**
 * 格式化单笔金额：支持根据全局 CurrencySettings 在「原币种」与「折算人民币(≈¥)」之间无缝切换
 */
export function formatMoney(
  amount: number,
  currency: CurrencyCode,
  settings?: CurrencySettings
): string {
  const safeCurrency = CURRENCY_CATALOG[currency] ? currency : 'CNY';
  if (settings?.displayInCNY && safeCurrency !== 'CNY') {
    const cnyVal = convertToCNY(amount, safeCurrency, settings);
    return `≈¥${cleanNumber(cnyVal, 1)}`;
  }
  const meta = CURRENCY_CATALOG[safeCurrency];
  return `${meta.symbol}${cleanNumber(amount, 2)}`;
}

/**
 * 格式化多笔金额汇总：
 * - 原币模式：按币种分类拼接（如 ₺4,019.98 + Bs.277 + $200）
 * - 人民币折算模式：全部按汇率统一折合为单一 ¥ 总额（如 ≈¥2,542.8）
 */
export function formatMultiCurrencyTotals(
  items: { price: number; currency: CurrencyCode }[],
  settings?: CurrencySettings
): string {
  if (items.length === 0) return '¥0';

  if (settings?.displayInCNY) {
    let totalCNY = 0;
    let hasForeign = false;
    for (const item of items) {
      if (!item || typeof item.price !== 'number' || Number.isNaN(item.price)) {
        continue;
      }
      const code = CURRENCY_CATALOG[item.currency] ? item.currency : 'CNY';
      if (code !== 'CNY') hasForeign = true;
      totalCNY += convertToCNY(item.price, code, settings);
    }
    return `${hasForeign ? '≈¥' : '¥'}${cleanNumber(totalCNY, 1)}`;
  }

  const map: Partial<Record<CurrencyCode, number>> = {};
  for (const item of items) {
    if (!item || typeof item.price !== 'number' || Number.isNaN(item.price)) {
      continue;
    }
    const code = CURRENCY_CATALOG[item.currency] ? item.currency : 'CNY';
    map[code] = (map[code] ?? 0) + item.price;
  }

  const order: CurrencyCode[] = ['CNY', 'USD', 'TRY', 'BOB', 'JPY', 'HKD'];
  const parts = order
    .filter((code) => (map[code] ?? 0) > 0)
    .map((code) => formatMoney(map[code] ?? 0, code));
  return parts.length > 0 ? parts.join(' + ') : '¥0';
}

export function sumItemsInCNY(
  items: { price: number; currency: CurrencyCode }[],
  settings?: CurrencySettings
): { totalCNY: number; hasForeign: boolean } {
  let totalCNY = 0;
  let hasForeign = false;
  for (const item of items) {
    if (!item || typeof item.price !== 'number' || Number.isNaN(item.price)) {
      continue;
    }
    const code = CURRENCY_CATALOG[item.currency] ? item.currency : 'CNY';
    if (code !== 'CNY') hasForeign = true;
    totalCNY += convertToCNY(item.price, code, settings);
  }
  return { totalCNY, hasForeign };
}

export function createDefaultServicesForProduct(
  product: 'gemini' | 'chatgpt'
): AccountServiceSlot[] {
  if (product === 'gemini') {
    return [
      {
        id: `svc_${Date.now()}_ag`,
        type: 'antigravity_family',
        carSize: 5,
        customers: [],
      },
      {
        id: `svc_${Date.now()}_flow`,
        type: 'flow',
        flowMode: 'family_invite',
        customers: [],
      },
      {
        id: `svc_${Date.now()}_colab`,
        type: 'colab',
        customers: [],
      },
      {
        id: `svc_${Date.now()}_app`,
        type: 'gemini_app',
        customers: [],
      },
    ];
  }

  return [
    {
      id: `svc_${Date.now()}_gpt`,
      type: 'gpt_rental',
      customers: [],
    },
  ];
}

/**
 * 推导新增客户/账号首笔「当期已付」账单的默认记账日期：
 * 优先取订阅起算日 startDate；未填则取「到期日往前推 1 个月」（如今天新开到期为下月今日，往回推1月即为今天；填 10-10 补老客则首笔自动落在 09-10）
 */
export function inferInitialCycleStartDate(params: {
  startDate?: string;
  expiryDate: string;
  isAccountBound?: boolean;
}): string {
  const todayStr = toDateString(new Date());
  if (params.startDate && isValidDateString(params.startDate)) {
    return params.startDate.trim();
  }
  if (params.isAccountBound) {
    // colab / flow 未填客户订阅日时：若账号已逾期则取账号到期前1月，否则取今天
    if (isValidDateString(params.expiryDate) && params.expiryDate < todayStr) {
      return shiftMonthsFromDateString(params.expiryDate, -1);
    }
    return todayStr;
  }
  if (isValidDateString(params.expiryDate)) {
    if (params.expiryDate.trim() === addMonthsToDateString(todayStr, 1)) {
      return todayStr;
    }
    return shiftMonthsFromDateString(params.expiryDate, -1);
  }
  return todayStr;
}

export interface GeneratedBillingPeriod {
  billDate: string;
  periodEndDate: string;
  isCurrentPeriod: boolean;
}

/**
 * 根据用户确认的「首次订阅日」与「当前到期日」，自动推算从首期到当前期的完整账单序列：
 * - 若首次订阅日就是当前期起算日（默认情况），仅生成 1 期（当前期）
 * - 若首次订阅日更早（例如 09-10 首次订阅、当前到期 12-10），自动生成 09-10、10-10（已完结）与 11-10（服务中）共 3 期
 */
export function buildBillingPeriodsFromFirstStart(
  firstStartDate: string,
  currentExpiryDate: string
): GeneratedBillingPeriod[] {
  const safeStart = isValidDateString(firstStartDate)
    ? firstStartDate.trim()
    : inferInitialCycleStartDate({ expiryDate: currentExpiryDate });
  const safeExpiry = isValidDateString(currentExpiryDate)
    ? currentExpiryDate.trim()
    : addMonthsToDateString(safeStart, 1);

  const periods: GeneratedBillingPeriod[] = [];
  let cursor = safeStart;

  for (let guard = 0; guard < 48; guard += 1) {
    const nextCursor = addMonthsToDateString(cursor, 1);
    const remainingAfterNext = diffDaysBetweenDates(nextCursor, safeExpiry);
    if (remainingAfterNext >= 15) {
      periods.push({
        billDate: cursor,
        periodEndDate: nextCursor,
        isCurrentPeriod: false,
      });
      cursor = nextCursor;
    } else {
      periods.push({
        billDate: cursor,
        periodEndDate: safeExpiry,
        isCurrentPeriod: true,
      });
      break;
    }
  }

  if (periods.length === 0) {
    periods.push({
      billDate: safeStart,
      periodEndDate: safeExpiry,
      isCurrentPeriod: true,
    });
  }

  return periods;
}

export function countAccountCustomers(account: AIAccount): number {
  return account.services.reduce((acc, s) => acc + s.customers.length, 0);
}

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
