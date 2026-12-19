import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AnimatedCollapsible,
  RotatingChevron,
  SlidingSegmentedBar,
  triggerSelectionHaptic,
} from '../components/AnimatedPrimitives';
import {
  BackfillWizardModal,
  collectUnbilledItems,
} from '../components/BackfillWizardModal';
import { DatePickerField } from '../components/DatePickerField';
import { DropdownOption, DropdownSelect } from '../components/DropdownSelect';
import { LedgerEntryDetailModal } from '../components/LedgerEntryDetailModal';
import {
  LedgerRecordEditorModal,
  LedgerRecordEditorTarget,
} from '../components/LedgerRecordEditorModal';
import { SwipeableBottomSheet } from '../components/SwipeableBottomSheet';
import {
  ACCOUNT_CURRENCY_OPTIONS,
  CURRENCY_CATALOG,
  IoniconName,
  PLATFORM_CATALOG,
  PRODUCT_CATALOG,
  SERVICE_CATALOG,
  THEME,
} from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountServiceSlot,
  AIAccount,
  AIProductId,
  CurrencyCode,
  CustomerSubscription,
  LedgerEntry,
  LedgerEntryType,
  PaymentPlatform,
  ProductFilter,
  ServiceType,
} from '../types/models';
import { extractStrongBindingKeys } from '../utils/customerIdentity';
import {
  cleanNumber,
  formatMoney,
  formatMultiCurrencyTotals,
  isValidDateString,
  parseDateString,
  sumItemsInCNY,
  toDateString,
} from '../utils/formatters';

type LedgerViewTab = 'all' | 'income' | 'expense';
type DateFilterMode = 'all_time' | 'by_month' | 'exact_day';
type LedgerProjectFilter = 'all' | ServiceType | 'account_cost' | 'manual';

const ALL_SERVICE_TYPES: ServiceType[] = [
  'colab',
  'flow',
  'antigravity_family',
  'gemini_app',
  'gpt_rental',
];

function matchesProjectFilter(
  entry: LedgerEntry,
  filter: LedgerProjectFilter
): boolean {
  if (filter === 'all') return true;
  if (filter === 'account_cost') {
    return entry.category.startsWith('account_');
  }
  if (filter === 'manual') {
    return (
      entry.category === 'manual_income' || entry.category === 'manual_expense'
    );
  }
  return entry.serviceType === filter;
}

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

interface LedgerScreenProps {
  onOpenExchangeRates: () => void;
  onInspectAccount?: (account: AIAccount) => void;
  onInspectCustomer?: (
    account: AIAccount,
    service: AccountServiceSlot,
    customer: CustomerSubscription
  ) => void;
  onInspectPlatformBalance?: (
    platformType: PaymentPlatform,
    platformAccount: string
  ) => void;
}

export const LedgerScreen: React.FC<LedgerScreenProps> = ({
  onOpenExchangeRates,
  onInspectAccount,
  onInspectCustomer,
  onInspectPlatformBalance,
}) => {
  const {
    accounts,
    ledgerEntries,
    customerHistory,
    customerArchives,
    platformSummaries,
    productFilter,
    setProductFilter,
    currencySettings,
    toggleDisplayCurrency,
    addManualLedgerEntry,
  } = useWorkbench();

  const todayStr = toDateString(new Date());
  const [viewTab, setViewTab] = useState<LedgerViewTab>('all');
  const [projectFilter, setProjectFilter] =
    useState<LedgerProjectFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [platPoolExpanded, setPlatPoolExpanded] = useState(true);
  const [dateFilterMode, setDateFilterMode] =
    useState<DateFilterMode>('all_time');
  const [selectedMonth, setSelectedMonth] = useState(todayStr.slice(0, 7));
  const [selectedDay, setSelectedDay] = useState(todayStr);

  const [backfillModalOpen, setBackfillModalOpen] = useState(false);

  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualType, setManualType] = useState<LedgerEntryType>('income');
  const [manualTitle, setManualTitle] = useState('');
  const [manualSubtitle, setManualSubtitle] = useState('');
  const [manualAmountText, setManualAmountText] = useState('');
  const [manualCurrency, setManualCurrency] = useState<CurrencyCode>('CNY');
  const [manualProduct, setManualProduct] = useState<'none' | AIProductId>(
    'none'
  );
  const [manualServiceType, setManualServiceType] = useState<
    'none' | ServiceType
  >('none');
  const [manualDate, setManualDate] = useState(todayStr);
  const [manualError, setManualError] = useState('');

  const [detailEntry, setDetailEntry] = useState<LedgerEntry | null>(null);
  const [editorTarget, setEditorTarget] =
    useState<LedgerRecordEditorTarget | null>(null);

  // 切换产品分类时，若当前项目筛选不属于该产品，自动切回全部项目
  useEffect(() => {
    if (productFilter === 'gemini' && projectFilter === 'gpt_rental') {
      setProjectFilter('all');
    } else if (
      productFilter === 'chatgpt' &&
      (projectFilter === 'colab' ||
        projectFilter === 'flow' ||
        projectFilter === 'antigravity_family' ||
        projectFilter === 'gemini_app')
    ) {
      setProjectFilter('all');
    }
  }, [productFilter, projectFilter]);

  const shiftMonthStr = (delta: number) => {
    triggerSelectionHaptic();
    const [y, m] = selectedMonth.split('-').map(Number);
    const next = new Date(y, m - 1 + delta, 1);
    const ny = next.getFullYear();
    const nm = `${next.getMonth() + 1}`.padStart(2, '0');
    setSelectedMonth(`${ny}-${nm}`);
  };

  // 检测尚未补入账本的存量在车客户与在用账号
  const { unbilledCustomers, unbilledAccounts } = useMemo(() => {
    const existingIds = new Set(ledgerEntries.map((e) => e.id));
    const loggedAccIds = new Set(
      ledgerEntries
        .filter((e) => e.type === 'expense' && e.accountId)
        .map((e) => e.accountId!)
    );
    const loggedCustIds = new Set(
      ledgerEntries
        .filter((e) => e.type === 'income' && e.customerId)
        .map((e) => e.customerId!)
    );
    return collectUnbilledItems(
      accounts,
      existingIds,
      loggedAccIds,
      loggedCustIds
    );
  }, [accounts, ledgerEntries]);

  const totalUnbilledCount =
    unbilledCustomers.length + unbilledAccounts.length;

  // 构建每条账单的全维搜索索引（支持搜索客户昵称/微信号/手机/谷歌号/备注、AI账号邮箱/别名、平台号等）
  const searchIndexByEntryId = useMemo(() => {
    const accMap = new Map(accounts.map((a) => [a.id, a]));
    const custMap = new Map<string, CustomerSubscription>();
    for (const acc of accounts) {
      for (const svc of acc.services) {
        for (const c of svc.customers) {
          custMap.set(c.id, c);
        }
      }
    }
    const archById = new Map(customerArchives.map((a) => [a.id, a]));
    const archByStrongKey = new Map<string, typeof customerArchives[number]>();
    for (const arch of customerArchives) {
      for (const k of extractStrongBindingKeys(arch)) {
        if (!archByStrongKey.has(k)) {
          archByStrongKey.set(k, arch);
        }
      }
    }
    const histByLedgerId = new Map(
      customerHistory
        .filter((h) => Boolean(h.ledgerEntryId))
        .map((h) => [h.ledgerEntryId!, h])
    );

    const index = new Map<string, string>();
    for (const e of ledgerEntries) {
      const liveAcc = e.accountId ? accMap.get(e.accountId) : undefined;
      const liveCust = e.customerId ? custMap.get(e.customerId) : undefined;
      const hist = histByLedgerId.get(e.id);
      const arch =
        (e.archiveId ? archById.get(e.archiveId) : undefined) ??
        (liveCust?.archiveId ? archById.get(liveCust.archiveId) : undefined) ??
        (() => {
          const keys = [
            ...extractStrongBindingKeys(e.customerSnapshot),
            ...extractStrongBindingKeys(liveCust),
          ];
          for (const k of keys) {
            const hit = archByStrongKey.get(k);
            if (hit) return hit;
          }
          return undefined;
        })();

      const svcMeta = e.serviceType ? SERVICE_CATALOG[e.serviceType] : undefined;
      const parts: (string | undefined)[] = [
        e.title,
        e.subtitle,
        e.accountEmail,
        e.accountAlias,
        e.accountLabel,
        e.platformAccount,
        e.paymentCard,
        e.tier,
        e.subscriptionChannel,
        liveAcc?.accountEmail,
        liveAcc?.alias,
        liveAcc?.platformAccount,
        liveAcc?.paymentCard,
        svcMeta?.name,
        svcMeta?.shortName,
        e.customerSnapshot?.wechatNickname,
        e.customerSnapshot?.wechatId,
        e.customerSnapshot?.phone,
        e.customerSnapshot?.note,
        ...(e.customerSnapshot?.googleEmails ?? []),
        liveCust?.name,
        liveCust?.wechatNickname,
        liveCust?.wechatId,
        liveCust?.phone,
        liveCust?.note,
        ...(liveCust?.googleEmails ?? []),
        hist?.name,
        hist?.wechatNickname,
        hist?.wechatId,
        hist?.phone,
        hist?.note,
        hist?.accountEmail,
        hist?.accountAlias,
        ...(hist?.googleEmails ?? []),
        arch?.wechatNickname,
        arch?.wechatId,
        arch?.phone,
        ...(arch?.notes ?? []),
        ...(arch?.googleEmails ?? []),
      ];

      index.set(e.id, parts.filter(Boolean).join(' ').toLowerCase());
    }
    return index;
  }, [ledgerEntries, accounts, customerArchives, customerHistory]);

  // 先按产品、日期与搜索词过滤，供项目筛选芯片计算各项目实时笔数
  const baseFilteredEntries = useMemo(() => {
    const trimmedQ = searchQuery.trim().toLowerCase();
    const tokens = trimmedQ ? trimmedQ.split(/\s+/).filter(Boolean) : [];

    return ledgerEntries.filter((entry) => {
      if (productFilter !== 'all') {
        if (entry.product !== productFilter) return false;
      }
      if (dateFilterMode === 'by_month') {
        if (!entry.date.startsWith(selectedMonth)) return false;
      } else if (dateFilterMode === 'exact_day') {
        if (entry.date !== selectedDay) return false;
      }
      if (tokens.length > 0) {
        const hay = searchIndexByEntryId.get(entry.id) ?? '';
        for (const tk of tokens) {
          if (!hay.includes(tk)) return false;
        }
      }
      return true;
    });
  }, [
    ledgerEntries,
    productFilter,
    dateFilterMode,
    selectedMonth,
    selectedDay,
    searchQuery,
    searchIndexByEntryId,
  ]);

  const projectFilterChips = useMemo(() => {
    const countFor = (f: LedgerProjectFilter) =>
      baseFilteredEntries.filter((e) => matchesProjectFilter(e, f)).length;

    const chips: {
      id: LedgerProjectFilter;
      label: string;
      count: number;
      iconName?: IoniconName;
      accent?: string;
    }[] = [
      {
        id: 'all',
        label: '全部项目',
        count: baseFilteredEntries.length,
        iconName: 'grid-outline',
      },
    ];

    if (productFilter !== 'chatgpt') {
      const geminiServices: ServiceType[] = [
        'colab',
        'flow',
        'antigravity_family',
        'gemini_app',
      ];
      for (const st of geminiServices) {
        const sm = SERVICE_CATALOG[st];
        chips.push({
          id: st,
          label: sm.shortName,
          count: countFor(st),
          iconName: sm.iconName,
          accent: sm.badgeColor,
        });
      }
    }

    if (productFilter !== 'gemini') {
      const sm = SERVICE_CATALOG.gpt_rental;
      chips.push({
        id: 'gpt_rental',
        label: sm.shortName,
        count: countFor('gpt_rental'),
        iconName: sm.iconName,
        accent: sm.badgeColor,
      });
    }

    chips.push({
      id: 'account_cost',
      label: '账号成本',
      count: countFor('account_cost'),
      iconName: 'card-outline',
      accent: '#E11D48',
    });

    const manualCnt = countFor('manual');
    if (manualCnt > 0 || projectFilter === 'manual') {
      chips.push({
        id: 'manual',
        label: '手动收支',
        count: manualCnt,
        iconName: 'create-outline',
        accent: '#475569',
      });
    }

    return chips;
  }, [baseFilteredEntries, productFilter, projectFilter]);

  const scopedEntries = useMemo(() => {
    if (projectFilter === 'all') return baseFilteredEntries;
    return baseFilteredEntries.filter((e) =>
      matchesProjectFilter(e, projectFilter)
    );
  }, [baseFilteredEntries, projectFilter]);

  const totals = useMemo(() => {
    const incomes = scopedEntries.filter((e) => e.type === 'income');
    const expenses = scopedEntries.filter((e) => e.type === 'expense');

    const incomeItems = incomes.map((e) => ({
      price: e.amount,
      currency: e.currency,
    }));
    const expenseItems = expenses.map((e) => ({
      price: e.amount,
      currency: e.currency,
    }));
    const creditUsedItems = expenses
      .filter((e) => (e.platformCreditUsed ?? 0) > 0)
      .map((e) => ({
        price: e.platformCreditUsed!,
        currency: e.currency,
      }));

    const inProgressIncomes = incomes
      .filter((e) => e.serviceStatus === 'in_progress')
      .map((e) => ({ price: e.amount, currency: e.currency }));
    const completedIncomes = incomes
      .filter((e) => e.serviceStatus !== 'in_progress')
      .map((e) => ({ price: e.amount, currency: e.currency }));

    const incomeCNY = sumItemsInCNY(incomeItems, currencySettings).totalCNY;
    const expenseCNY = sumItemsInCNY(expenseItems, currencySettings).totalCNY;
    const netProfitCNY = incomeCNY - expenseCNY;

    return {
      incomeCount: incomes.length,
      expenseCount: expenses.length,
      incomeText: formatMultiCurrencyTotals(incomeItems, currencySettings),
      expenseText: formatMultiCurrencyTotals(expenseItems, currencySettings),
      hasCreditUsed: creditUsedItems.length > 0,
      creditUsedText: formatMultiCurrencyTotals(
        creditUsedItems,
        currencySettings
      ),
      inProgressIncText: formatMultiCurrencyTotals(
        inProgressIncomes,
        currencySettings
      ),
      completedIncText: formatMultiCurrencyTotals(
        completedIncomes,
        currencySettings
      ),
      inProgressIncCount: inProgressIncomes.length,
      netProfitCNY,
    };
  }, [scopedEntries, currencySettings]);

  const platformsWithRefundPool = useMemo(
    () => platformSummaries.filter((p) => p.balances.length > 0),
    [platformSummaries]
  );

  const poolSummaryStats = useMemo(() => {
    const availItems = platformsWithRefundPool.flatMap((p) =>
      p.balances
        .filter((b) => b.available > 0)
        .map((b) => ({ price: b.available, currency: b.currency }))
    );
    const totalRefundItems = platformsWithRefundPool.flatMap((p) =>
      p.balances
        .filter((b) => b.totalRefunded > 0)
        .map((b) => ({ price: b.totalRefunded, currency: b.currency }))
    );
    return {
      hasAvail: availItems.length > 0,
      availText: formatMultiCurrencyTotals(availItems, currencySettings),
      totalRefundText: formatMultiCurrencyTotals(
        totalRefundItems,
        currencySettings
      ),
    };
  }, [platformsWithRefundPool, currencySettings]);

  const visibleEntries = useMemo(() => {
    if (viewTab === 'income') {
      return scopedEntries.filter((e) => e.type === 'income');
    }
    if (viewTab === 'expense') {
      return scopedEntries.filter((e) => e.type === 'expense');
    }
    return scopedEntries;
  }, [scopedEntries, viewTab]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, LedgerEntry[]>();
    for (const item of visibleEntries) {
      const d = item.date || todayStr;
      const list = map.get(d) ?? [];
      list.push(item);
      map.set(d, list);
    }

    return Array.from(map.entries())
      .sort(([d1], [d2]) => d2.localeCompare(d1))
      .map(([date, items]) => {
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const parsed = parseDateString(date);
        const weekday = WEEKDAY_NAMES[parsed.getDay()];
        const dayIncomeText = formatMultiCurrencyTotals(
          items
            .filter((x) => x.type === 'income')
            .map((x) => ({ price: x.amount, currency: x.currency })),
          currencySettings
        );
        const dayExpenseText = formatMultiCurrencyTotals(
          items
            .filter((x) => x.type === 'expense')
            .map((x) => ({ price: x.amount, currency: x.currency })),
          currencySettings
        );
        const hasInc = items.some((x) => x.type === 'income');
        const hasExp = items.some((x) => x.type === 'expense');
        return {
          date,
          weekday,
          items,
          hasInc,
          hasExp,
          dayIncomeText,
          dayExpenseText,
        };
      });
  }, [visibleEntries, currencySettings, todayStr]);

  const currencyOptions = useMemo<DropdownOption<CurrencyCode>[]>(
    () =>
      ACCOUNT_CURRENCY_OPTIONS.map((c) => {
        const m = CURRENCY_CATALOG[c];
        return {
          value: c,
          label: `${m.symbol} ${m.name}`,
          emoji: m.flag,
        };
      }),
    []
  );

  const manualServiceOptions = useMemo<
    DropdownOption<'none' | ServiceType>[]
  >(
    () => [
      {
        value: 'none',
        label: '不限 / 通用项目',
        iconName: 'apps-outline',
      },
      ...ALL_SERVICE_TYPES.map((st) => {
        const sm = SERVICE_CATALOG[st];
        return {
          value: st,
          label: sm.name,
          subtitle: PRODUCT_CATALOG[sm.product].name,
          logo: sm.logo ?? PRODUCT_CATALOG[sm.product].logo,
          iconName: sm.iconName,
        };
      }),
    ],
    []
  );

  const handleSaveManualEntry = async () => {
    if (!manualTitle.trim()) {
      setManualError('请填写账目摘要（如：购买土区礼品卡 / 客户补差价）');
      return;
    }
    const amt = Number(manualAmountText);
    if (manualAmountText.trim() === '' || Number.isNaN(amt) || amt <= 0) {
      setManualError('请输入大于 0 的金额');
      return;
    }
    if (!isValidDateString(manualDate)) {
      setManualError('请选择有效日期');
      return;
    }
    await addManualLedgerEntry({
      type: manualType,
      date: manualDate,
      amount: amt,
      currency: manualCurrency,
      product: manualProduct === 'none' ? undefined : manualProduct,
      serviceType:
        manualServiceType === 'none' ? undefined : manualServiceType,
      title: manualTitle.trim(),
      subtitle: manualSubtitle.trim() || undefined,
    });
    setManualModalOpen(false);
    setManualTitle('');
    setManualSubtitle('');
    setManualAmountText('');
    setManualServiceType('none');
    setManualError('');
  };

  const hasActiveFilter =
    projectFilter !== 'all' ||
    searchQuery.trim() !== '' ||
    productFilter !== 'all' ||
    dateFilterMode !== 'all_time';

  return (
    <>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* 1. 总账核心看板 */}
        <View style={styles.summaryCard}>
          <View style={styles.summaryTopRow}>
            <View style={styles.netCol}>
              <Text style={styles.netLabel}>
                {hasActiveFilter
                  ? '当前筛选净收益（折合人民币）'
                  : '账本净收益（折合人民币）'}
              </Text>
              <Pressable onPress={toggleDisplayCurrency}>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.76}
                  style={[
                    styles.netBigValue,
                    totals.netProfitCNY >= 0
                      ? { color: '#34D399' }
                      : { color: '#FDA4AF' },
                  ]}
                >
                  {totals.netProfitCNY >= 0 ? '+' : '-'}¥
                  {cleanNumber(Math.abs(totals.netProfitCNY), 2)}
                </Text>
              </Pressable>
            </View>

            <View style={styles.summaryTopBtns}>
              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  onOpenExchangeRates();
                }}
                style={styles.rateBtn}
              >
                <Ionicons name="sync-outline" size={12.5} color="#CBD5E1" />
                <Text style={styles.rateBtnText}>
                  {currencySettings.displayInCNY ? '折合¥' : '原币'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  setManualType(viewTab === 'expense' ? 'expense' : 'income');
                  setManualDate(
                    dateFilterMode === 'exact_day' ? selectedDay : todayStr
                  );
                  setManualError('');
                  setManualModalOpen(true);
                }}
                style={styles.addManualBtn}
              >
                <Ionicons name="add-circle" size={14} color="#FFFFFF" />
                <Text style={styles.addManualBtnText}>记一笔</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.incExpGrid}>
            <Pressable
              onPress={() => {
                triggerSelectionHaptic();
                setViewTab(viewTab === 'income' ? 'all' : 'income');
              }}
              style={[
                styles.incExpBox,
                viewTab === 'income' && styles.incBoxActive,
              ]}
            >
              <View style={styles.incExpHeader}>
                <Ionicons
                  name="arrow-down-circle"
                  size={14}
                  color="#34D399"
                />
                <Text style={styles.incExpLabel}>
                  总收入 ({totals.incomeCount}笔)
                </Text>
              </View>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.74}
                style={styles.incValueText}
              >
                {totals.incomeText}
              </Text>
              <Text numberOfLines={1} style={styles.incExpFoot}>
                已完结 {totals.completedIncText} · 服务中{' '}
                {totals.inProgressIncText}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                triggerSelectionHaptic();
                setViewTab(viewTab === 'expense' ? 'all' : 'expense');
              }}
              style={[
                styles.incExpBox,
                viewTab === 'expense' && styles.expBoxActive,
              ]}
            >
              <View style={styles.incExpHeader}>
                <Ionicons name="arrow-up-circle" size={14} color="#FCA5A5" />
                <Text style={styles.incExpLabel}>
                  总支出 ({totals.expenseCount}笔)
                </Text>
              </View>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.74}
                style={styles.expValueText}
              >
                {totals.expenseText}
              </Text>
              <Text numberOfLines={1} style={styles.incExpFoot}>
                {totals.hasCreditUsed
                  ? `实付新充 · 另抵退回余额 ${totals.creditUsedText}`
                  : '实付新充投入（不含余额抵扣重复计费）'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* 各平台退回余额统计卡片（清楚展示每个平台退了多少钱、已转充多少、待用多少） */}
        {platformsWithRefundPool.length > 0 && (
          <View style={styles.platPoolCard}>
            <Pressable
              onPress={() => {
                triggerSelectionHaptic();
                setPlatPoolExpanded((prev) => !prev);
              }}
              style={styles.platPoolHeader}
            >
              <View style={styles.platPoolTitleWrap}>
                <View style={styles.platPoolIconBox}>
                  <Ionicons name="wallet-outline" size={14} color="#059669" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.platPoolTitle}>
                    各平台退回余额池 ({platformsWithRefundPool.length}个平台)
                  </Text>
                  <Text numberOfLines={1} style={styles.platPoolSub}>
                    待抵扣余额 {poolSummaryStats.availText} · 累计共退回{' '}
                    {poolSummaryStats.totalRefundText}
                  </Text>
                </View>
              </View>
              <RotatingChevron expanded={platPoolExpanded} />
            </Pressable>

            <AnimatedCollapsible expanded={platPoolExpanded}>
              <View style={styles.platPoolRows}>
                {platformsWithRefundPool.map((plat) => {
                  const pm = PLATFORM_CATALOG[plat.platformType];
                  return (
                    <Pressable
                      key={plat.key}
                      onPress={() => {
                        triggerSelectionHaptic();
                        onInspectPlatformBalance?.(
                          plat.platformType,
                          plat.platformAccount
                        );
                      }}
                      style={styles.platPoolRow}
                    >
                      <Image
                        source={pm.logo}
                        style={styles.platPoolLogo}
                        resizeMode="contain"
                      />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={styles.platPoolAccName}>
                          {plat.platformAccount}
                        </Text>
                        <Text numberOfLines={1} style={styles.platPoolAccMeta}>
                          累计已退{' '}
                          {plat.balances
                            .map((b) =>
                              formatMoney(
                                b.totalRefunded,
                                b.currency,
                                currencySettings
                              )
                            )
                            .join(' + ')}{' '}
                          · 已抵扣{' '}
                          {plat.balances
                            .map((b) =>
                              formatMoney(
                                b.totalUsed,
                                b.currency,
                                currencySettings
                              )
                            )
                            .join(' + ')}
                        </Text>
                      </View>
                      <View style={styles.platPoolRight}>
                        <Text style={styles.platPoolAvailLabel}>待用余额</Text>
                        <Text style={styles.platPoolAvailVal}>
                          {plat.balances
                            .map((b) =>
                              formatMoney(
                                b.available,
                                b.currency,
                                currencySettings
                              )
                            )
                            .join(' + ')}
                        </Text>
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={14}
                        color="#94A3B8"
                      />
                    </Pressable>
                  );
                })}
              </View>
            </AnimatedCollapsible>
          </View>
        )}

        {/* 存量在车客户与在用账号交互式核对补账入口 */}
        {totalUnbilledCount > 0 && (
          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              setBackfillModalOpen(true);
            }}
            style={styles.backfillBanner}
          >
            <View style={styles.backfillIconCircle}>
              <Ionicons name="sparkles" size={16} color="#4F46E5" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.backfillTitle}>
                待补入账单：{unbilledCustomers.length} 位在车客户 ·{' '}
                {unbilledAccounts.length} 个在用账号
              </Text>
              <Text style={styles.backfillDesc}>
                点击逐项参照详情并确认首次订阅日（不改默认按当前期为第1期，改早可连补历史期）
              </Text>
            </View>
            <View style={styles.backfillConfirmBtn}>
              <Text style={styles.backfillConfirmText}>核对补账</Text>
            </View>
          </Pressable>
        )}

        {/* 2. 搜索栏 + 产品筛选 + 项目筛选 + 明细类别切换 */}
        <View style={styles.searchBarRow}>
          <View style={styles.searchBar}>
            <Ionicons name="search-outline" size={16} color={THEME.textMuted} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="搜客户昵称/微信号/谷歌号、AI账号名/别名"
              placeholderTextColor={THEME.textMuted}
              autoCapitalize="none"
              style={styles.searchInput}
            />
            {searchQuery.length > 0 && (
              <Pressable hitSlop={8} onPress={() => setSearchQuery('')}>
                <Ionicons
                  name="close-circle"
                  size={17}
                  color={THEME.textMuted}
                />
              </Pressable>
            )}
          </View>
          {(searchQuery.trim() !== '' || projectFilter !== 'all') && (
            <Pressable
              onPress={() => {
                triggerSelectionHaptic();
                setSearchQuery('');
                setProjectFilter('all');
              }}
              style={styles.resetFilterBtn}
            >
              <Ionicons name="refresh-outline" size={13.5} color="#4F46E5" />
              <Text style={styles.resetFilterText}>重置</Text>
            </Pressable>
          )}
        </View>

        <SlidingSegmentedBar<ProductFilter>
          compact
          value={productFilter}
          onChange={setProductFilter}
          options={[
            { value: 'all', label: '全部产品', iconName: 'apps-outline' },
            {
              value: 'gemini',
              label: 'Gemini',
              logo: PRODUCT_CATALOG.gemini.logo,
            },
            {
              value: 'chatgpt',
              label: 'ChatGPT',
              logo: PRODUCT_CATALOG.chatgpt.logo,
            },
          ]}
        />

        {/* 项目筛选横向快捷栏 */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.projectChipsScroll}
        >
          {projectFilterChips.map((chip) => {
            const active = projectFilter === chip.id;
            const activeBg = chip.accent ?? '#4F46E5';
            return (
              <Pressable
                key={chip.id}
                onPress={() => {
                  triggerSelectionHaptic();
                  setProjectFilter(
                    active && chip.id !== 'all' ? 'all' : chip.id
                  );
                }}
                style={[
                  styles.projectChip,
                  active && {
                    backgroundColor: activeBg,
                    borderColor: activeBg,
                  },
                ]}
              >
                {chip.iconName && (
                  <Ionicons
                    name={chip.iconName}
                    size={12.5}
                    color={
                      active
                        ? '#FFFFFF'
                        : chip.accent ?? THEME.textSecondary
                    }
                  />
                )}
                <Text
                  style={[
                    styles.projectChipText,
                    active && styles.projectChipTextActive,
                  ]}
                >
                  {chip.label}
                </Text>
                <View
                  style={[
                    styles.projectChipBadge,
                    active && styles.projectChipBadgeActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.projectChipBadgeText,
                      active && styles.projectChipBadgeTextActive,
                    ]}
                  >
                    {chip.count}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        <SlidingSegmentedBar<LedgerViewTab>
          value={viewTab}
          onChange={setViewTab}
          options={[
            {
              value: 'all',
              label: '总账流水',
              badge: scopedEntries.length,
              iconName: 'list-outline',
            },
            {
              value: 'income',
              label: '收入明细',
              badge: totals.incomeCount,
              iconName: 'trending-up-outline',
            },
            {
              value: 'expense',
              label: '支出明细',
              badge: totals.expenseCount,
              iconName: 'trending-down-outline',
            },
          ]}
        />

        {/* 3. 按日期筛选栏 */}
        <View style={styles.dateFilterBox}>
          <View style={styles.dateModePills}>
            {(
              [
                { id: 'all_time', label: '全部日期' },
                { id: 'by_month', label: '按月筛选' },
                { id: 'exact_day', label: '按具体日期' },
              ] as const
            ).map((m) => {
              const active = dateFilterMode === m.id;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => {
                    triggerSelectionHaptic();
                    setDateFilterMode(m.id);
                  }}
                  style={[
                    styles.dateModeChip,
                    active && styles.dateModeChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.dateModeChipText,
                      active && styles.dateModeChipTextActive,
                    ]}
                  >
                    {m.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {dateFilterMode === 'by_month' && (
            <View style={styles.monthSelectorBar}>
              <Pressable
                hitSlop={6}
                onPress={() => shiftMonthStr(-1)}
                style={styles.monthArrowBtn}
              >
                <Ionicons
                  name="chevron-back"
                  size={16}
                  color={THEME.textPrimary}
                />
              </Pressable>
              <Text style={styles.monthTitleText}>
                {selectedMonth} 月度账单
              </Text>
              <Pressable
                hitSlop={6}
                onPress={() => shiftMonthStr(1)}
                style={styles.monthArrowBtn}
              >
                <Ionicons
                  name="chevron-forward"
                  size={16}
                  color={THEME.textPrimary}
                />
              </Pressable>
            </View>
          )}

          {dateFilterMode === 'exact_day' && (
            <DatePickerField
              value={selectedDay}
              onChange={setSelectedDay}
              accentColor="#059669"
              mode="event"
            />
          )}
        </View>

        {/* 4. 按日期分组的收支明细列表（含服务状态标签 + 原账单内嵌退费展示） */}
        {groupedByDate.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons
              name="receipt-outline"
              size={34}
              color={THEME.textMuted}
            />
            <Text style={styles.emptyTitle}>
              {hasActiveFilter ? '未找到匹配的账本记录' : '暂无账本明细记录'}
            </Text>
            <Text style={styles.emptyDesc}>
              {hasActiveFilter
                ? '可尝试清空搜索词或切换项目/日期筛选范围查看全部流水'
                : '新增客户上车、新建账号、点击「+1月」续期时均会自动落入账本；存量数据可点击上方「核对补账」一键补入'}
            </Text>
          </View>
        ) : (
          <View style={styles.dateGroupsStack}>
            {groupedByDate.map((group) => (
              <View key={group.date} style={styles.dateGroupCard}>
                <View style={styles.dateGroupHeader}>
                  <View style={styles.dateHeaderLeft}>
                    <Ionicons
                      name="calendar-outline"
                      size={13.5}
                      color={THEME.textSecondary}
                    />
                    <Text style={styles.dateTitleText}>
                      {group.date} {group.weekday}
                    </Text>
                    <Text style={styles.dateCountText}>
                      ({group.items.length}笔)
                    </Text>
                  </View>

                  <View style={styles.dateHeaderSubtotals}>
                    {group.hasInc && (
                      <Text style={styles.dayIncText}>
                        收 +{group.dayIncomeText}
                      </Text>
                    )}
                    {group.hasExp && (
                      <Text style={styles.dayExpText}>
                        支 -{group.dayExpenseText}
                      </Text>
                    )}
                  </View>
                </View>

                <View style={styles.entriesStack}>
                  {group.items.map((entry) => {
                    const isIncome = entry.type === 'income';
                    const hasInlineRefund =
                      isIncome &&
                      typeof entry.refundAmount === 'number' &&
                      entry.refundAmount > 0;
                    const hasPlatRefund =
                      !isIncome &&
                      typeof entry.platformRefundAmount === 'number' &&
                      entry.platformRefundAmount > 0;
                    const hasCardRefund =
                      !isIncome &&
                      typeof entry.cardRefundAmount === 'number' &&
                      entry.cardRefundAmount > 0;
                    const hasCreditOffset =
                      !isIncome &&
                      typeof entry.platformCreditUsed === 'number' &&
                      entry.platformCreditUsed > 0;
                    const origAmt = entry.originalAmount ?? entry.amount;

                    return (
                      <Pressable
                        key={entry.id}
                        onPress={() => {
                          triggerSelectionHaptic();
                          setDetailEntry(entry);
                        }}
                        style={({ pressed }) => [
                          styles.entryRow,
                          pressed && { backgroundColor: '#F8FAFC' },
                        ]}
                      >
                        <View
                          style={[
                            styles.entryIconCircle,
                            isIncome
                              ? styles.entryIconInc
                              : hasCreditOffset && entry.amount === 0
                              ? styles.entryIconZeroExp
                              : styles.entryIconExp,
                          ]}
                        >
                          <Ionicons
                            name={
                              entry.category === 'account_resubscribe'
                                ? 'repeat'
                                : entry.category === 'account_renew' ||
                                  entry.category === 'customer_renew'
                                ? 'refresh'
                                : hasInlineRefund ||
                                  hasPlatRefund ||
                                  hasCardRefund
                                ? 'exit-outline'
                                : isIncome
                                ? 'add'
                                : 'remove'
                            }
                            size={15}
                            color={
                              isIncome
                                ? '#059669'
                                : hasCreditOffset && entry.amount === 0
                                ? '#0D9488'
                                : '#E11D48'
                            }
                          />
                        </View>

                        <View style={styles.entryTextCol}>
                          <View style={styles.entryTitleRow}>
                            <Text numberOfLines={1} style={styles.entryTitle}>
                              {entry.title}
                            </Text>
                            {entry.serviceStatus === 'in_progress' ? (
                              <View style={styles.statusInProgressPill}>
                                <Text style={styles.statusInProgressText}>
                                  {isIncome ? '服务中' : '使用中'}
                                </Text>
                              </View>
                            ) : hasPlatRefund ? (
                              <View style={styles.statusPlatRefundPill}>
                                <Text style={styles.statusPlatRefundText}>
                                  已退回平台
                                </Text>
                              </View>
                            ) : hasCardRefund ? (
                              <View style={styles.statusCardRefundPill}>
                                <Text style={styles.statusCardRefundText}>
                                  已退回信用卡
                                </Text>
                              </View>
                            ) : entry.serviceStatus === 'early_ended' ||
                              hasInlineRefund ? (
                              <View style={styles.statusEarlyPill}>
                                <Text style={styles.statusEarlyText}>
                                  {isIncome ? '提前下车' : '提前退订'}
                                </Text>
                              </View>
                            ) : entry.serviceStatus === 'completed' ? (
                              <View style={styles.statusDonePill}>
                                <Text style={styles.statusDoneText}>
                                  已完结
                                </Text>
                              </View>
                            ) : null}
                          </View>

                          {entry.subtitle ? (
                            <Text numberOfLines={2} style={styles.entrySub}>
                              {entry.periodEndDate &&
                              !entry.subtitle.includes('→')
                                ? `${entry.date} → ${entry.periodEndDate} · ${entry.subtitle}`
                                : entry.subtitle}
                            </Text>
                          ) : entry.periodEndDate ? (
                            <Text numberOfLines={1} style={styles.entrySub}>
                              周期 {entry.date} → {entry.periodEndDate}
                            </Text>
                          ) : null}

                          {hasInlineRefund && (
                            <View style={styles.inlineRefundRow}>
                              <Text style={styles.inlineOrigText}>
                                原收 +
                                {formatMoney(
                                  origAmt,
                                  entry.currency,
                                  currencySettings
                                )}
                              </Text>
                              <View style={styles.inlineRefundBadge}>
                                <Text style={styles.inlineRefundBadgeText}>
                                  退费 -
                                  {formatMoney(
                                    entry.refundAmount!,
                                    entry.currency,
                                    currencySettings
                                  )}
                                  {entry.refundDate
                                    ? ` (${entry.refundDate.slice(5)})`
                                    : ''}
                                </Text>
                              </View>
                            </View>
                          )}

                          {hasCreditOffset && (
                            <View style={styles.inlineRefundRow}>
                              <Text style={styles.inlineOrigText}>
                                总价{' '}
                                {formatMoney(
                                  origAmt,
                                  entry.currency,
                                  currencySettings
                                )}
                              </Text>
                              <View style={styles.inlineCreditUsedBadge}>
                                <Text style={styles.inlineCreditUsedText}>
                                  退回余额{' '}
                                  {formatMoney(
                                    entry.platformCreditUsed!,
                                    entry.currency,
                                    currencySettings
                                  )}
                                </Text>
                              </View>
                              <View style={styles.inlineNewRechargeBadge}>
                                <Text style={styles.inlineNewRechargeText}>
                                  新充{' '}
                                  {formatMoney(
                                    entry.amount,
                                    entry.currency,
                                    currencySettings
                                  )}
                                </Text>
                              </View>
                            </View>
                          )}

                          {hasCardRefund && (
                            <View style={styles.inlineRefundRow}>
                              <Text style={styles.inlineOrigText}>
                                原支{' '}
                                {formatMoney(
                                  origAmt,
                                  entry.currency,
                                  currencySettings
                                )}
                              </Text>
                              <View style={styles.inlineCardRefundBadge}>
                                <Text style={styles.inlineCardRefundText}>
                                  退卡 +
                                  {formatMoney(
                                    entry.cardRefundAmount!,
                                    entry.currency,
                                    currencySettings
                                  )}
                                  {entry.cardRefundDate
                                    ? ` (${entry.cardRefundDate.slice(5)})`
                                    : ''}
                                </Text>
                              </View>
                            </View>
                          )}

                          {hasPlatRefund && (
                            <View style={styles.inlineRefundRow}>
                              <Text style={styles.inlineOrigText}>
                                账面{' '}
                                {formatMoney(
                                  origAmt,
                                  entry.currency,
                                  currencySettings
                                )}
                              </Text>
                              <View style={styles.inlinePlatRefundBadge}>
                                <Text style={styles.inlinePlatRefundText}>
                                  退回平台 +
                                  {formatMoney(
                                    entry.platformRefundAmount!,
                                    entry.currency,
                                    currencySettings
                                  )}
                                  {entry.platformRefundDate
                                    ? ` (${entry.platformRefundDate.slice(5)})`
                                    : ''}
                                </Text>
                              </View>
                            </View>
                          )}
                        </View>

                        <View style={styles.entryRightInline}>
                          <Pressable
                            hitSlop={6}
                            onPress={(e) => {
                              e.stopPropagation();
                              toggleDisplayCurrency();
                            }}
                          >
                            <Text
                              style={[
                                styles.entryAmount,
                                isIncome
                                  ? { color: '#059669' }
                                  : hasCreditOffset && entry.amount === 0
                                  ? { color: '#0D9488' }
                                  : { color: '#E11D48' },
                              ]}
                            >
                              {hasInlineRefund
                                ? '实收 +'
                                : hasCardRefund
                                ? '净支 -'
                                : hasCreditOffset
                                ? '新充 -'
                                : hasPlatRefund
                                ? '实投 -'
                                : isIncome
                                ? '+'
                                : '-'}
                              {formatMoney(
                                entry.amount,
                                entry.currency,
                                currencySettings
                              )}
                            </Text>
                          </Pressable>

                          <Pressable
                            hitSlop={8}
                            onPress={(e) => {
                              e.stopPropagation();
                              triggerSelectionHaptic();
                              setEditorTarget({ kind: 'ledger', entry });
                            }}
                            style={styles.quickEditIconBtn}
                          >
                            <Ionicons
                              name="create-outline"
                              size={14}
                              color="#4F46E5"
                            />
                          </Pressable>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* 账单明细与溯源详情弹窗 */}
      <LedgerEntryDetailModal
        entry={detailEntry}
        onClose={() => setDetailEntry(null)}
        onEditEntry={(entry) => setEditorTarget({ kind: 'ledger', entry })}
        onInspectAccount={onInspectAccount}
        onInspectCustomer={onInspectCustomer}
        onInspectPlatformBalance={onInspectPlatformBalance}
      />

      {/* 账单记录直接修改弹窗（与客户档案及在车状态双向联动） */}
      <LedgerRecordEditorModal
        visible={Boolean(editorTarget)}
        target={editorTarget}
        onClose={() => setEditorTarget(null)}
      />

      {/* 交互式存量核对补账弹窗 */}
      <BackfillWizardModal
        visible={backfillModalOpen}
        unbilledCustomers={unbilledCustomers}
        unbilledAccounts={unbilledAccounts}
        onClose={() => setBackfillModalOpen(false)}
      />

      {/* 手动记一笔弹窗 */}
      <SwipeableBottomSheet
        visible={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        maxHeightPct="85%"
        header={
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>手动记一笔收支</Text>
            <Pressable onPress={() => setManualModalOpen(false)} hitSlop={8}>
              <Ionicons
                name="close-circle"
                size={24}
                color={THEME.textMuted}
              />
            </Pressable>
          </View>
        }
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.modalBody}
          keyboardShouldPersistTaps="handled"
        >
          <SlidingSegmentedBar<LedgerEntryType>
            value={manualType}
            onChange={setManualType}
            accentColor={manualType === 'income' ? '#059669' : '#E11D48'}
            options={[
              {
                value: 'income',
                label: '记入收入',
                iconName: 'add-circle-outline',
              },
              {
                value: 'expense',
                label: '记入支出',
                iconName: 'remove-circle-outline',
              },
            ]}
          />

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>账目摘要 *</Text>
            <TextInput
              value={manualTitle}
              onChangeText={setManualTitle}
              placeholder={
                manualType === 'income'
                  ? '如：老客补差价 / 临时单次服务收款'
                  : '如：采购土区礼品卡 / 节点工具成本'
              }
              placeholderTextColor={THEME.textMuted}
              style={styles.input}
            />
          </View>

          <View style={styles.twoCols}>
            <View style={[styles.fieldGroup, { flex: 1.15 }]}>
              <Text style={styles.label}>金额 *</Text>
              <TextInput
                value={manualAmountText}
                onChangeText={setManualAmountText}
                keyboardType="decimal-pad"
                placeholder="请输入金额"
                placeholderTextColor={THEME.textMuted}
                style={styles.input}
              />
            </View>
            <View style={[styles.fieldGroup, { flex: 1 }]}>
              <Text style={styles.label}>币种</Text>
              <DropdownSelect<CurrencyCode>
                value={manualCurrency}
                options={currencyOptions}
                menuTitle="选择币种"
                onChange={setManualCurrency}
              />
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>归属产品分类（选填）</Text>
            <SlidingSegmentedBar<'none' | AIProductId>
              compact
              value={manualProduct}
              onChange={setManualProduct}
              options={[
                { value: 'none', label: '通用/不限' },
                { value: 'gemini', label: 'Gemini' },
                { value: 'chatgpt', label: 'ChatGPT' },
              ]}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>归属服务项目（选填）</Text>
            <DropdownSelect<'none' | ServiceType>
              value={manualServiceType}
              options={manualServiceOptions}
              menuTitle="选择归属服务项目"
              onChange={(val) => {
                setManualServiceType(val);
                if (val !== 'none') {
                  setManualProduct(SERVICE_CATALOG[val].product);
                }
              }}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>发生日期 *</Text>
            <DatePickerField
              value={manualDate}
              onChange={setManualDate}
              accentColor={manualType === 'income' ? '#059669' : '#E11D48'}
              mode="event"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>补充说明（选填）</Text>
            <TextInput
              value={manualSubtitle}
              onChangeText={setManualSubtitle}
              placeholder="选填备注"
              placeholderTextColor={THEME.textMuted}
              style={styles.input}
            />
          </View>

          {manualError ? (
            <Text style={styles.errorText}>{manualError}</Text>
          ) : null}

          <Pressable
            onPress={handleSaveManualEntry}
            style={[
              styles.saveBtn,
              {
                backgroundColor:
                  manualType === 'income' ? '#059669' : '#E11D48',
              },
            ]}
          >
            <Text style={styles.saveBtnText}>保存账单记录</Text>
          </Pressable>
        </ScrollView>
      </SwipeableBottomSheet>
    </>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 15,
    paddingTop: 2,
    paddingBottom: 34,
    gap: 10,
  },
  summaryCard: {
    backgroundColor: '#111827',
    borderRadius: 20,
    padding: 15,
    gap: 11,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  netCol: {
    flex: 1,
  },
  netLabel: {
    color: '#94A3B8',
    fontSize: 11.5,
    fontWeight: '600',
  },
  netBigValue: {
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: -0.5,
    marginTop: 2,
  },
  summaryTopBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 9,
    paddingVertical: 6.5,
    borderRadius: 9,
  },
  rateBtnText: {
    color: '#E2E8F0',
    fontSize: 11.5,
    fontWeight: '700',
  },
  addManualBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 10.5,
    paddingVertical: 7,
    borderRadius: 9,
  },
  addManualBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  incExpGrid: {
    flexDirection: 'row',
    gap: 9,
  },
  incExpBox: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.055)',
    borderRadius: 13,
    paddingHorizontal: 11,
    paddingVertical: 9.5,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    gap: 3,
  },
  incBoxActive: {
    borderColor: '#34D399',
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
  },
  expBoxActive: {
    borderColor: '#FB7185',
    backgroundColor: 'rgba(244, 63, 94, 0.16)',
  },
  incExpHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
  },
  incExpLabel: {
    color: '#CBD5E1',
    fontSize: 11.5,
    fontWeight: '600',
  },
  incValueText: {
    color: '#34D399',
    fontSize: 16,
    fontWeight: '800',
  },
  expValueText: {
    color: '#FCA5A5',
    fontSize: 16,
    fontWeight: '800',
  },
  incExpFoot: {
    color: '#94A3B8',
    fontSize: 10,
  },
  backfillBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    borderRadius: 14,
    padding: 11.5,
  },
  backfillIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backfillTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#1E1B4B',
  },
  backfillDesc: {
    fontSize: 11,
    color: '#4338CA',
    marginTop: 2,
    lineHeight: 15,
  },
  backfillConfirmBtn: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 10.5,
    paddingVertical: 7,
    borderRadius: 9,
  },
  backfillConfirmText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  searchBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 10.5,
    paddingVertical: 8.5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchInput: {
    flex: 1,
    fontSize: 12.5,
    color: THEME.textPrimary,
    paddingVertical: 0,
  },
  resetFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    paddingHorizontal: 9.5,
    paddingVertical: 8.5,
    borderRadius: 11,
  },
  resetFilterText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#4F46E5',
  },
  projectChipsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6.5,
    paddingVertical: 1,
  },
  projectChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  projectChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  projectChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  projectChipBadge: {
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    paddingHorizontal: 5.5,
    paddingVertical: 1,
  },
  projectChipBadgeActive: {
    backgroundColor: 'rgba(255,255,255,0.24)',
  },
  projectChipBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: THEME.textMuted,
  },
  projectChipBadgeTextActive: {
    color: '#FFFFFF',
  },
  quickEditIconBtn: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  dateFilterBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 9,
  },
  dateModePills: {
    flexDirection: 'row',
    gap: 7,
  },
  dateModeChip: {
    flex: 1,
    paddingVertical: 6.5,
    borderRadius: 9,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  dateModeChipActive: {
    backgroundColor: '#0F172A',
  },
  dateModeChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  dateModeChipTextActive: {
    color: '#FFFFFF',
  },
  monthSelectorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  monthArrowBtn: {
    padding: 4,
  },
  monthTitleText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 30,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 7,
  },
  emptyTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  emptyDesc: {
    fontSize: 12,
    color: THEME.textMuted,
    textAlign: 'center',
    lineHeight: 17.5,
  },
  dateGroupsStack: {
    gap: 10,
  },
  dateGroupCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: THEME.border,
    overflow: 'hidden',
  },
  dateGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 12,
    paddingVertical: 8.5,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  dateHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dateTitleText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  dateCountText: {
    fontSize: 11,
    color: THEME.textMuted,
    fontWeight: '600',
  },
  dateHeaderSubtotals: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dayIncText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#059669',
  },
  dayExpText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#E11D48',
  },
  entriesStack: {
    paddingVertical: 4,
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F1F5F9',
  },
  entryIconCircle: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryIconInc: {
    backgroundColor: '#ECFDF5',
  },
  entryIconExp: {
    backgroundColor: '#FFF1F2',
  },
  entryIconZeroExp: {
    backgroundColor: '#F0FDFA',
  },
  platPoolCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    overflow: 'hidden',
  },
  platPoolHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 11,
    backgroundColor: '#ECFDF5',
  },
  platPoolTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
    minWidth: 0,
  },
  platPoolIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  platPoolTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#065F46',
  },
  platPoolSub: {
    fontSize: 11,
    fontWeight: '600',
    color: '#047857',
    marginTop: 1,
  },
  platPoolRows: {
    paddingVertical: 4,
  },
  platPoolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 13,
    paddingVertical: 9.5,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
  },
  platPoolLogo: {
    width: 20,
    height: 20,
    borderRadius: 5,
  },
  platPoolAccName: {
    fontSize: 12.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  platPoolAccMeta: {
    fontSize: 10.5,
    color: THEME.textSecondary,
    marginTop: 1,
  },
  platPoolRight: {
    alignItems: 'flex-end',
  },
  platPoolAvailLabel: {
    fontSize: 9.5,
    color: THEME.textMuted,
    fontWeight: '600',
  },
  platPoolAvailVal: {
    fontSize: 13,
    fontWeight: '900',
    color: '#059669',
  },
  statusPlatRefundPill: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  statusPlatRefundText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#059669',
  },
  statusCardRefundPill: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  statusCardRefundText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0369A1',
  },
  inlineCardRefundBadge: {
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  inlineCardRefundText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#0369A1',
  },
  inlineCreditUsedBadge: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  inlineCreditUsedText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#059669',
  },
  inlineNewRechargeBadge: {
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  inlineNewRechargeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#BE123C',
  },
  inlinePlatRefundBadge: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  inlinePlatRefundText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#B45309',
  },
  entryTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2.5,
  },
  entryTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  entryTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
    flexShrink: 1,
  },
  statusInProgressPill: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  statusInProgressText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#4F46E5',
  },
  statusEarlyPill: {
    backgroundColor: '#FFFBEB',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  statusEarlyText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#B45309',
  },
  statusDonePill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  statusDoneText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
  },
  entrySub: {
    fontSize: 11,
    color: THEME.textMuted,
  },
  inlineRefundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  inlineOrigText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  inlineRefundBadge: {
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  inlineRefundBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#E11D48',
  },
  entryRightInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  entryAmount: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  modalBody: {
    paddingVertical: 14,
    gap: 12,
  },
  fieldGroup: {
    gap: 6,
  },
  twoCols: {
    flexDirection: 'row',
    gap: 10,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minHeight: 42,
    fontSize: 13.5,
    color: THEME.textPrimary,
  },
  errorText: {
    color: THEME.danger,
    backgroundColor: THEME.dangerSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    fontSize: 12.5,
    fontWeight: '600',
  },
  saveBtn: {
    borderRadius: 13,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
