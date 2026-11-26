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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) return false;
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
  const todayStr = toDateString(new Date());
  const effectiveStr =
    isValidDateString(baseDateStr) && baseDateStr >= todayStr
      ? baseDateStr
      : todayStr;
  const d = parseDateString(effectiveStr);
  const targetDay = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() !== targetDay) {
    d.setDate(0);
  }
  return toDateString(d);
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
      label: `剩 ${daysLeft} 天续费`,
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
      label: `${daysLeft} 天后到期`,
      shortLabel: `${daysLeft}天后`,
      textColor: '#0284C7',
      bgColor: '#F0F9FF',
      borderColor: '#BAE6FD',
      isUrgent: false,
    };
  }

  return {
    daysLeft,
    urgency: 'safe',
    label: `${daysLeft} 天后到期`,
    shortLabel: `${daysLeft}天后`,
    textColor: THEME.success,
    bgColor: THEME.successSoft,
    borderColor: '#A7F3D0',
    isUrgent: false,
  };
}

function cleanNumber(num: number, maxDecimals = 2): string {
  if (Number.isInteger(num)) return `${num}`;
  return num.toFixed(maxDecimals).replace(/\.?0+$/, '');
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
    const rate =
      settings.ratesToCNY[safeCurrency] ??
      DEFAULT_RATES_TO_CNY[safeCurrency] ??
      1;
    const cnyVal = amount * rate;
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
      const rate =
        code === 'CNY'
          ? 1
          : settings.ratesToCNY[code] ?? DEFAULT_RATES_TO_CNY[code] ?? 1;
      totalCNY += item.price * rate;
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

  const order: CurrencyCode[] = ['CNY', 'USD', 'TRY', 'BOB', 'HKD'];
  const parts = order
    .filter((code) => (map[code] ?? 0) > 0)
    .map((code) => formatMoney(map[code] ?? 0, code));
  return parts.length > 0 ? parts.join(' + ') : '¥0';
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

export function countAccountCustomers(account: AIAccount): number {
  return account.services.reduce((acc, s) => acc + s.customers.length, 0);
}

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
