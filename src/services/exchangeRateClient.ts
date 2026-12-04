import { CurrencyCode } from '../types/models';

export interface LiveExchangeRateResult {
  /** 贴合真实跨区充值成本的汇率（含土区买礼品卡损耗 + 玻区刷卡汇率点差） */
  practicalRatesToCNY: Record<CurrencyCode, number>;
  /** 公开外汇市场纯中间价（裸汇） */
  rawMidMarketRatesToCNY: Record<CurrencyCode, number>;
  source: string;
  fetchedAt: string;
}

const TARGET_FOREIGN_CODES: Exclude<CurrencyCode, 'CNY'>[] = [
  'USD',
  'TRY',
  'BOB',
  'JPY',
  'HKD',
];

/**
 * 跨区订阅实付修正系数说明：
 * - TRY（土区 App Store）：需购买礼品卡充值（网关手续费 + 卡商溢价 + 信用卡购汇点差），实付成本比裸汇高约 5.5%（如 8999.99 TRY ≈ ¥1251）。
 * - BOB（玻区 Google Play）：直接刷外币卡走卡组织市场汇率，叠加入账购汇点差约 +1.4%（如 690 BOB ≈ ¥395，1379.99 BOB ≈ ¥791）。
 * - JPY（日区 App Store / Google Play）：外币卡刷卡入账点差或日区礼品卡折算损耗约 +1.5%（如 32000 JPY ≈ ¥1344）。
 * - USD / HKD：信用卡入账购汇点差约 +1.2%。
 */
const PRACTICAL_MARKUP: Record<Exclude<CurrencyCode, 'CNY'>, number> = {
  TRY: 1.055,
  BOB: 1.014,
  JPY: 1.015,
  USD: 1.012,
  HKD: 1.012,
};

function roundRate(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 0;
  return Number(val.toFixed(4));
}

async function fetchWithTimeout(
  url: string,
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function buildResultFromBaseCNYMap(
  cnyToForeignMap: Record<string, number>,
  sourceName: string
): LiveExchangeRateResult | null {
  const rawMidMarketRatesToCNY: Record<CurrencyCode, number> = {
    CNY: 1,
    USD: 0,
    TRY: 0,
    BOB: 0,
    JPY: 0,
    HKD: 0,
  };

  const practicalRatesToCNY: Record<CurrencyCode, number> = {
    CNY: 1,
    USD: 0,
    TRY: 0,
    BOB: 0,
    JPY: 0,
    HKD: 0,
  };

  for (const code of TARGET_FOREIGN_CODES) {
    const rawPerCny =
      cnyToForeignMap[code] ?? cnyToForeignMap[code.toLowerCase()] ?? 0;
    if (
      typeof rawPerCny !== 'number' ||
      !Number.isFinite(rawPerCny) ||
      rawPerCny <= 0
    ) {
      return null;
    }
    const baseCnyVal = 1 / rawPerCny;
    rawMidMarketRatesToCNY[code] = roundRate(baseCnyVal);
    practicalRatesToCNY[code] = roundRate(baseCnyVal * PRACTICAL_MARKUP[code]);
  }

  return {
    practicalRatesToCNY,
    rawMidMarketRatesToCNY,
    source: sourceName,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * 从公开汇率源获取最新汇率（包含 USD / TRY / BOB / JPY / HKD 市场汇率），
 * 并提供「实付渠道成本汇率（含土区礼品卡溢价与外币卡点差）」与「纯市场裸汇」
 */
export async function fetchPublicExchangeRatesToCNY(): Promise<LiveExchangeRateResult> {
  const providers: {
    name: string;
    url: string;
    extract: (json: any) => Record<string, number> | null;
  }[] = [
    {
      name: 'ExchangeRate-API 实时汇率源',
      url: 'https://open.er-api.com/v6/latest/CNY',
      extract: (data) =>
        data && typeof data.rates === 'object' ? data.rates : null,
    },
    {
      name: 'jsDelivr 全球货币汇率源',
      url: 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/cny.json',
      extract: (data) =>
        data && typeof data.cny === 'object' ? data.cny : null,
    },
    {
      name: 'Cloudflare 全球货币汇率源',
      url: 'https://latest.currency-api.pages.dev/v1/currencies/cny.json',
      extract: (data) =>
        data && typeof data.cny === 'object' ? data.cny : null,
    },
  ];

  let lastError = '无法连接公开汇率服务';

  for (const provider of providers) {
    try {
      const res = await fetchWithTimeout(provider.url, 7500);
      if (!res.ok) {
        lastError = `${provider.name} 返回状态码 ${res.status}`;
        continue;
      }
      const json = await res.json();
      const map = provider.extract(json);
      if (!map) {
        lastError = `${provider.name} 数据格式异常`;
        continue;
      }
      const parsed = buildResultFromBaseCNYMap(map, provider.name);
      if (parsed) {
        return parsed;
      }
      lastError = `${provider.name} 缺少目标币种汇率`;
    } catch (e: unknown) {
      lastError =
        e instanceof Error ? e.message : `${provider.name} 网络请求失败`;
    }
  }

  throw new Error(`刷新公开汇率失败：${lastError}`);
}
