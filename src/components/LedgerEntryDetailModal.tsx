import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import {
  getChannelMeta,
  PLATFORM_CATALOG,
  PRODUCT_CATALOG,
  SERVICE_CATALOG,
  THEME,
} from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountServiceSlot,
  AIAccount,
  CustomerSubscription,
  LedgerCategory,
  LedgerEntry,
  PaymentPlatform,
} from '../types/models';
import {
  getCustomerDisplayName,
  sanitizeGoogleEmails,
} from '../utils/customerIdentity';
import { formatMoney } from '../utils/formatters';
import { triggerSelectionHaptic } from './AnimatedPrimitives';
import { SwipeableBottomSheet } from './SwipeableBottomSheet';

interface LedgerEntryDetailModalProps {
  entry: LedgerEntry | null;
  onClose: () => void;
  onEditEntry?: (entry: LedgerEntry) => void;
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

const CATEGORY_LABELS: Record<LedgerCategory, string> = {
  account_open: '新开账号首期成本',
  account_renew: '账号顺延续期成本',
  account_resubscribe: '账号退订重开新订阅',
  account_offboard_normal: 'AI账号正常到期结算',
  account_offboard_early: 'AI账号退订结算',
  customer_onboard: '客户上车首期收款',
  customer_renew: '客户续期收款',
  customer_offboard_normal: '客户正常下车结算',
  customer_offboard_early: '客户下车退费结算',
  manual_income: '手动录入收入',
  manual_expense: '手动录入支出',
};

function formatCreatedAt(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => `${n}`.padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export const LedgerEntryDetailModal: React.FC<LedgerEntryDetailModalProps> = ({
  entry: rawEntry,
  onClose,
  onEditEntry,
  onInspectAccount,
  onInspectCustomer,
  onInspectPlatformBalance,
}) => {
  const {
    accounts,
    ledgerEntries,
    customerHistory,
    currencySettings,
    toggleDisplayCurrency,
    deleteLedgerEntry,
  } = useWorkbench();

  const entry = useMemo(
    () =>
      rawEntry
        ? ledgerEntries.find((e) => e.id === rawEntry.id) ?? rawEntry
        : null,
    [rawEntry, ledgerEntries]
  );

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [alsoDeleteHistory, setAlsoDeleteHistory] = useState(true);

  useEffect(() => {
    setConfirmDelete(false);
    setAlsoDeleteHistory(true);
  }, [entry?.id]);

  // 实时反查关联的在用 AI 账号、在车客户及历史下车记录，确保新旧账单都能完整溯源
  const resolvedContext = useMemo(() => {
    if (!entry) return null;

    const liveAccount = entry.accountId
      ? accounts.find((a) => a.id === entry.accountId) ?? null
      : null;

    let liveService: AccountServiceSlot | null = null;
    let liveCustomer: CustomerSubscription | null = null;
    if (liveAccount && entry.customerId) {
      for (const svc of liveAccount.services) {
        const hit = svc.customers.find((c) => c.id === entry.customerId);
        if (hit) {
          liveService = svc;
          liveCustomer = hit;
          break;
        }
      }
    }

    const historyRecord =
      customerHistory.find(
        (h) =>
          h.ledgerEntryId === entry.id ||
          (entry.customerId && h.originalCustomerId === entry.customerId)
      ) ?? null;

    const product =
      liveAccount?.product ?? entry.product ?? historyRecord?.product;
    const accountEmail =
      liveAccount?.accountEmail ??
      entry.accountEmail ??
      historyRecord?.accountEmail ??
      entry.accountLabel;
    const accountAlias =
      liveAccount?.alias ?? entry.accountAlias ?? historyRecord?.accountAlias;
    const isInProgressEntry = entry.serviceStatus === 'in_progress';
    const tier = isInProgressEntry
      ? liveAccount?.tier ?? entry.tier
      : entry.tier ?? liveAccount?.tier;
    const platformType = isInProgressEntry
      ? liveAccount?.platformType ?? entry.platformType
      : entry.platformType ?? liveAccount?.platformType;
    const platformAccount = isInProgressEntry
      ? liveAccount?.platformAccount ?? entry.platformAccount
      : entry.platformAccount ?? liveAccount?.platformAccount;
    const paymentCard = isInProgressEntry
      ? liveAccount?.paymentCard ?? entry.paymentCard
      : entry.paymentCard ?? liveAccount?.paymentCard;
    const subscriptionChannel = isInProgressEntry
      ? liveAccount?.subscriptionChannel ?? entry.subscriptionChannel
      : entry.subscriptionChannel ?? liveAccount?.subscriptionChannel;
    const serviceType =
      liveService?.type ?? entry.serviceType ?? historyRecord?.serviceType;

    const custIdentity = {
      wechatNickname:
        liveCustomer?.wechatNickname ??
        entry.customerSnapshot?.wechatNickname ??
        historyRecord?.wechatNickname,
      wechatId:
        liveCustomer?.wechatId ??
        entry.customerSnapshot?.wechatId ??
        historyRecord?.wechatId,
      phone:
        liveCustomer?.phone ??
        entry.customerSnapshot?.phone ??
        historyRecord?.phone,
      note:
        liveCustomer?.note ??
        entry.customerSnapshot?.note ??
        historyRecord?.note,
      googleEmails: sanitizeGoogleEmails(
        liveCustomer?.googleEmails ??
          entry.customerSnapshot?.googleEmails ??
          historyRecord?.googleEmails
      ),
    };

    const hasCustomerContext = Boolean(
      entry.customerId ||
        entry.customerSnapshot ||
        historyRecord ||
        liveCustomer
    );

    const hasAccountContext = Boolean(
      liveAccount ||
        accountEmail ||
        accountAlias ||
        entry.accountId ||
        entry.accountLabel
    );

    return {
      liveAccount,
      liveService,
      liveCustomer,
      historyRecord,
      product,
      accountEmail,
      accountAlias,
      tier,
      platformType,
      platformAccount,
      paymentCard,
      subscriptionChannel,
      serviceType,
      custIdentity,
      hasCustomerContext,
      hasAccountContext,
    };
  }, [entry, accounts, customerHistory]);

  if (!entry || !resolvedContext) return null;

  const isIncome = entry.type === 'income';
  const hasRefund =
    isIncome && typeof entry.refundAmount === 'number' && entry.refundAmount > 0;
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
  const origAmount = entry.originalAmount ?? entry.amount;

  const prodMeta = resolvedContext.product
    ? PRODUCT_CATALOG[resolvedContext.product]
    : null;
  const svcMeta = resolvedContext.serviceType
    ? SERVICE_CATALOG[resolvedContext.serviceType]
    : null;
  const platMeta = resolvedContext.platformType
    ? PLATFORM_CATALOG[resolvedContext.platformType]
    : null;
  const chMeta =
    resolvedContext.subscriptionChannel && resolvedContext.product
      ? getChannelMeta(
          resolvedContext.subscriptionChannel,
          resolvedContext.product
        )
      : null;

  const statusLabel =
    entry.serviceStatus === 'in_progress'
      ? isIncome
        ? '服务中（未完结）'
        : '使用中（当期）'
      : hasPlatRefund
      ? '已退回平台余额'
      : hasCardRefund
      ? '已退回付款信用卡'
      : entry.serviceStatus === 'early_ended' || hasRefund
      ? isIncome
        ? '已退费下车'
        : '已提前退订'
      : entry.serviceStatus === 'completed'
      ? '已完结'
      : '已入账';

  return (
    <SwipeableBottomSheet
      visible={Boolean(entry)}
      onClose={onClose}
      maxHeightPct="90%"
      header={
        <View style={styles.header}>
          <View style={styles.headerTitleRow}>
            <View
              style={[
                styles.headerIconBox,
                isIncome ? styles.iconInc : styles.iconExp,
              ]}
            >
              <Ionicons
                name={isIncome ? 'receipt-outline' : 'card-outline'}
                size={17}
                color={isIncome ? '#059669' : '#E11D48'}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle}>账单明细与归属溯源</Text>
              <Text style={styles.headerSub}>
                {CATEGORY_LABELS[entry.category] ?? '账本记录'} · {statusLabel}
              </Text>
            </View>
          </View>
          <View style={styles.headerRightActions}>
            {onEditEntry && (
              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  const target = entry;
                  onClose();
                  setTimeout(() => {
                    onEditEntry(target);
                  }, 210);
                }}
                style={styles.headerEditBtn}
              >
                <Ionicons name="create-outline" size={14} color="#4F46E5" />
                <Text style={styles.headerEditBtnText}>修改</Text>
              </Pressable>
            )}
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close-circle" size={24} color={THEME.textMuted} />
            </Pressable>
          </View>
        </View>
      }
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.body}
      >
        {/* 1. 核心金额与时间卡片 */}
        <Pressable
          onPress={toggleDisplayCurrency}
          style={[
            styles.amountHeroCard,
            isIncome ? styles.amountHeroInc : styles.amountHeroExp,
          ]}
        >
          <View style={styles.amountTopLine}>
            <Text style={styles.amountHeroLabel}>
              {hasRefund
                ? '扣除退费后实收净额（点切币种）'
                : hasCardRefund
                ? '退回信用卡后实付净支出（点切币种）'
                : hasCreditOffset
                ? '扣除余额抵扣后新充实付投入（点切币种）'
                : hasPlatRefund
                ? '本期实付新投入（原支出保留不变）'
                : isIncome
                ? '入账收入金额（点切币种）'
                : '成本支出金额（点切币种）'}
            </Text>
            <View style={styles.statusPill}>
              <Text style={styles.statusPillText}>{statusLabel}</Text>
            </View>
          </View>

          <Text
            style={[
              styles.amountBigNumber,
              isIncome
                ? { color: '#059669' }
                : hasCreditOffset && entry.amount === 0
                ? { color: '#0D9488' }
                : { color: '#E11D48' },
            ]}
          >
            {isIncome ? '+' : '-'}
            {formatMoney(entry.amount, entry.currency)}
            {entry.currency !== 'CNY'
              ? ` (${formatMoney(entry.amount, entry.currency, {
                  ...currencySettings,
                  displayInCNY: true,
                })})`
              : ''}
          </Text>

          {hasRefund && (
            <View style={styles.refundBreakdownBox}>
              <View style={styles.kvRowCompact}>
                <Text style={styles.kvLabel}>原收款金额</Text>
                <Text style={styles.kvVal}>
                  +{formatMoney(origAmount, entry.currency)}
                </Text>
              </View>
              <View style={styles.kvRowCompact}>
                <Text style={styles.kvLabel}>
                  原单附加退费
                  {entry.refundDate ? ` (${entry.refundDate})` : ''}
                </Text>
                <Text style={styles.refundMinusText}>
                  -{formatMoney(entry.refundAmount!, entry.currency)}
                </Text>
              </View>
            </View>
          )}

          {hasCreditOffset && (
            <View style={styles.refundBreakdownBox}>
              <View style={styles.kvRowCompact}>
                <Text style={styles.kvLabel}>本期订阅账面总价</Text>
                <Text style={styles.kvVal}>
                  {formatMoney(origAmount, entry.currency)}
                </Text>
              </View>
              <View style={styles.kvRowCompact}>
                <Text style={styles.kvLabel}>
                  平台退回余额抵扣（不重复计入总支出）
                </Text>
                <Text style={styles.creditPlusText}>
                  {formatMoney(entry.platformCreditUsed!, entry.currency)}
                </Text>
              </View>
              <View style={styles.kvRowCompact}>
                <Text style={styles.kvLabel}>本次新充值实付投入</Text>
                <Text style={styles.refundMinusText}>
                  -{formatMoney(entry.amount, entry.currency)}
                </Text>
              </View>
            </View>
          )}

          {hasCardRefund && (
            <View style={styles.refundBreakdownBox}>
              <View style={styles.kvRowCompact}>
                <Text style={styles.kvLabel}>本期账面订阅价</Text>
                <Text style={styles.kvVal}>
                  {formatMoney(origAmount, entry.currency)}
                </Text>
              </View>
              <View style={styles.kvRowCompact}>
                <Text style={styles.kvLabel}>
                  原路退回信用卡
                  {entry.paymentCard ? ` (💳${entry.paymentCard})` : ''}
                  {entry.cardRefundDate ? ` (${entry.cardRefundDate})` : ''}
                </Text>
                <Text style={styles.creditPlusText}>
                  +{formatMoney(entry.cardRefundAmount!, entry.currency)}
                </Text>
              </View>
              <View style={styles.kvRowCompact}>
                <Text style={styles.kvLabel}>冲减后计入总账净支出</Text>
                <Text style={styles.refundMinusText}>
                  -{formatMoney(entry.amount, entry.currency)}
                </Text>
              </View>
            </View>
          )}

          {hasPlatRefund && (
            <View style={styles.refundBreakdownBox}>
              <View style={styles.kvRowCompact}>
                <Text style={styles.kvLabel}>本期账面订阅价</Text>
                <Text style={styles.kvVal}>
                  {formatMoney(origAmount, entry.currency)}
                </Text>
              </View>
              <View style={styles.kvRowCompact}>
                <Text style={styles.kvLabel}>
                  退回平台余额池
                  {entry.platformRefundDate
                    ? ` (${entry.platformRefundDate})`
                    : ''}
                </Text>
                <Text style={styles.creditPlusText}>
                  +{formatMoney(entry.platformRefundAmount!, entry.currency)}
                </Text>
              </View>
              <View style={styles.kvRowCompact}>
                <Text style={styles.kvLabel}>该账号本期实际净消耗</Text>
                <Text style={styles.kvVal}>
                  {formatMoney(
                    Math.max(0, origAmount - entry.platformRefundAmount!),
                    entry.currency
                  )}
                </Text>
              </View>
            </View>
          )}

          <View style={styles.heroMetaGrid}>
            <View style={styles.kvRowCompact}>
              <Text style={styles.kvLabel}>记账归属日期</Text>
              <Text style={styles.kvVal}>{entry.date}</Text>
            </View>
            {entry.periodEndDate && (
              <View style={styles.kvRowCompact}>
                <Text style={styles.kvLabel}>对应服务周期</Text>
                <Text style={styles.kvVal}>
                  {entry.date} → {entry.periodEndDate}
                </Text>
              </View>
            )}
            <View style={styles.kvRowCompact}>
              <Text style={styles.kvLabel}>记录创建时间</Text>
              <Text style={styles.kvVal}>{formatCreatedAt(entry.createdAt)}</Text>
            </View>
          </View>
        </Pressable>

        {onEditEntry && (
          <Pressable
            onPress={() => {
              triggerSelectionHaptic();
              const target = entry;
              onClose();
              setTimeout(() => {
                onEditEntry(target);
              }, 210);
            }}
            style={styles.editPrimaryBtn}
          >
            <Ionicons name="create-outline" size={16} color="#FFFFFF" />
            <Text style={styles.editPrimaryBtnText}>
              修改账单信息（上车/结束日期 · 金额 · 项目 · 备注）
            </Text>
          </Pressable>
        )}

        {/* 2. 归属 AI 账号溯源卡片 */}
        {resolvedContext.hasAccountContext && (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Ionicons name="key-outline" size={15} color="#4F46E5" />
                <Text style={styles.sectionTitle}>归属 AI 账号溯源</Text>
              </View>

              {resolvedContext.liveAccount && onInspectAccount ? (
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    const acc = resolvedContext.liveAccount!;
                    onClose();
                    setTimeout(() => {
                      onInspectAccount(acc);
                    }, 210);
                  }}
                  style={styles.jumpBtn}
                >
                  <Text style={styles.jumpBtnText}>查看/设置该账号</Text>
                  <Ionicons name="chevron-forward" size={12} color="#4F46E5" />
                </Pressable>
              ) : resolvedContext.platformType &&
                resolvedContext.platformAccount &&
                onInspectPlatformBalance ? (
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    const pt = resolvedContext.platformType!;
                    const pa = resolvedContext.platformAccount!;
                    onClose();
                    setTimeout(() => {
                      onInspectPlatformBalance(pt, pa);
                    }, 210);
                  }}
                  style={styles.jumpBtnGreen}
                >
                  <Text style={styles.jumpBtnGreenText}>查看平台余额池</Text>
                  <Ionicons name="chevron-forward" size={12} color="#059669" />
                </Pressable>
              ) : null}
            </View>

            <View style={styles.detailRows}>
              {prodMeta && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>产品与规格</Text>
                  <View style={styles.inlineBadgeGroup}>
                    <Image
                      source={prodMeta.logo}
                      style={styles.miniLogo}
                      resizeMode="contain"
                    />
                    <Text style={styles.detailVal}>
                      {prodMeta.name}
                      {resolvedContext.tier ? ` · ${resolvedContext.tier}` : ''}
                    </Text>
                  </View>
                </View>
              )}

              {svcMeta && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>所属服务槽位</Text>
                  <View
                    style={[
                      styles.svcChip,
                      { backgroundColor: svcMeta.badgeBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.svcChipText,
                        { color: svcMeta.badgeColor },
                      ]}
                    >
                      {svcMeta.name}
                    </Text>
                  </View>
                </View>
              )}

              {resolvedContext.accountEmail && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>AI 登录账号</Text>
                  <Text selectable style={styles.detailValMono}>
                    {resolvedContext.accountEmail}
                  </Text>
                </View>
              )}

              {resolvedContext.accountAlias && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>车队/备注别名</Text>
                  <Text selectable style={styles.detailVal}>
                    {resolvedContext.accountAlias}
                  </Text>
                </View>
              )}

              {(platMeta || resolvedContext.platformAccount || chMeta) && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>扣款平台与渠道</Text>
                  <Text selectable style={styles.detailVal}>
                    {[
                      platMeta && resolvedContext.platformAccount
                        ? `${platMeta.shortLabel} (${resolvedContext.platformAccount})`
                        : platMeta?.shortLabel || resolvedContext.platformAccount,
                      chMeta?.label,
                    ]
                      .filter(Boolean)
                      .join(' → ')}
                  </Text>
                </View>
              )}

              {resolvedContext.platformType === 'google_play' &&
                resolvedContext.paymentCard && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailKey}>充值信用卡</Text>
                    <View style={styles.inlineBadgeGroup}>
                      <Ionicons
                        name="card-outline"
                        size={13.5}
                        color="#047857"
                      />
                      <Text selectable style={styles.detailVal}>
                        {resolvedContext.paymentCard}
                      </Text>
                    </View>
                  </View>
                )}

              <View style={styles.detailRow}>
                <Text style={styles.detailKey}>账号当前状态</Text>
                <Text style={styles.detailVal}>
                  {resolvedContext.liveAccount
                    ? `在用（续费日 ${resolvedContext.liveAccount.renewalDate}）`
                    : '该 AI 账号已从工作台移除'}
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* 3. 关联客户溯源卡片 */}
        {resolvedContext.hasCustomerContext && (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Ionicons name="person-outline" size={15} color="#059669" />
                <Text style={styles.sectionTitle}>关联客户信息</Text>
              </View>

              {resolvedContext.liveAccount &&
                resolvedContext.liveService &&
                resolvedContext.liveCustomer &&
                onInspectCustomer && (
                  <Pressable
                    onPress={() => {
                      triggerSelectionHaptic();
                      const acc = resolvedContext.liveAccount!;
                      const svc = resolvedContext.liveService!;
                      const cust = resolvedContext.liveCustomer!;
                      onClose();
                      setTimeout(() => {
                        onInspectCustomer(acc, svc, cust);
                      }, 210);
                    }}
                    style={styles.jumpBtnGreen}
                  >
                    <Text style={styles.jumpBtnGreenText}>编辑在车客户</Text>
                    <Ionicons
                      name="chevron-forward"
                      size={12}
                      color="#059669"
                    />
                  </Pressable>
                )}
            </View>

            <View style={styles.detailRows}>
              <View style={styles.detailRow}>
                <Text style={styles.detailKey}>客户展示名</Text>
                <Text selectable style={styles.detailVal}>
                  {getCustomerDisplayName(resolvedContext.custIdentity)}
                </Text>
              </View>

              {resolvedContext.custIdentity.wechatNickname && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>微信昵称</Text>
                  <Text selectable style={styles.detailVal}>
                    {resolvedContext.custIdentity.wechatNickname}
                  </Text>
                </View>
              )}

              {resolvedContext.custIdentity.wechatId && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>微信号</Text>
                  <Text selectable style={styles.detailValMono}>
                    {resolvedContext.custIdentity.wechatId}
                  </Text>
                </View>
              )}

              {resolvedContext.custIdentity.phone && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>手机号</Text>
                  <Text selectable style={styles.detailValMono}>
                    {resolvedContext.custIdentity.phone}
                  </Text>
                </View>
              )}

              {resolvedContext.custIdentity.googleEmails.length > 0 && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>谷歌号</Text>
                  <View style={styles.emailsCol}>
                    {resolvedContext.custIdentity.googleEmails.map((em) => (
                      <Text key={em} selectable style={styles.detailValMono}>
                        {em}
                      </Text>
                    ))}
                  </View>
                </View>
              )}

              {resolvedContext.custIdentity.note && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>客户备注</Text>
                  <Text selectable style={styles.detailVal}>
                    {resolvedContext.custIdentity.note}
                  </Text>
                </View>
              )}

              <View style={styles.detailRow}>
                <Text style={styles.detailKey}>当前席位状态</Text>
                <Text style={styles.detailVal}>
                  {resolvedContext.liveCustomer
                    ? '当前仍在车服务中'
                    : resolvedContext.historyRecord
                    ? `已于 ${resolvedContext.historyRecord.offboardDate} 下车`
                    : '已不在当前车位'}
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* 4. 完整账单原始摘要（不折叠不截断） */}
        <View style={styles.sectionCard}>
          <Text style={styles.rawSectionTitle}>账单完整摘要</Text>
          <Text selectable style={styles.rawTitleText}>
            {entry.title}
          </Text>
          {entry.subtitle ? (
            <Text selectable style={styles.rawSubText}>
              {entry.subtitle}
            </Text>
          ) : null}
        </View>

        {/* 5. 删除账单按钮（二次点击确认防误触） */}
        <View style={styles.deleteWrap}>
          {resolvedContext.historyRecord && (
            <View style={styles.alsoDeleteSwitchRow}>
              <Text style={styles.alsoDeleteSwitchText}>
                删除时同步移除客户档案中的该条历史完结记录
              </Text>
              <Switch
                value={alsoDeleteHistory}
                onValueChange={setAlsoDeleteHistory}
              />
            </View>
          )}
          <Pressable
            onPress={async () => {
              triggerSelectionHaptic();
              if (!confirmDelete) {
                setConfirmDelete(true);
                return;
              }
              await deleteLedgerEntry(entry.id, {
                alsoDeleteCustomerHistory: Boolean(
                  resolvedContext.historyRecord && alsoDeleteHistory
                ),
              });
              onClose();
            }}
            style={[
              styles.deleteBtn,
              confirmDelete && { backgroundColor: THEME.danger },
            ]}
          >
            <Ionicons
              name="trash-outline"
              size={15}
              color={confirmDelete ? '#FFFFFF' : THEME.danger}
            />
            <Text
              style={[
                styles.deleteBtnText,
                confirmDelete && { color: '#FFFFFF' },
              ]}
            >
              {confirmDelete ? '再次点击确认删除该笔账单' : '删除此笔账单记录'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SwipeableBottomSheet>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
  },
  headerIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconInc: {
    backgroundColor: '#ECFDF5',
  },
  iconExp: {
    backgroundColor: '#FFF1F2',
  },
  headerTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  headerSub: {
    fontSize: 11.5,
    color: THEME.textSecondary,
    marginTop: 1.5,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerEditBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  headerEditBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#4F46E5',
  },
  editPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#4F46E5',
    borderRadius: 12,
    paddingVertical: 11.5,
    paddingHorizontal: 12,
  },
  editPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  deleteWrap: {
    gap: 8,
    marginTop: 2,
  },
  alsoDeleteSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 2,
  },
  alsoDeleteSwitchText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  body: {
    paddingVertical: 14,
    gap: 12,
  },
  amountHeroCard: {
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    gap: 8,
  },
  amountHeroInc: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  amountHeroExp: {
    backgroundColor: '#FFF1F2',
    borderColor: '#FECDD3',
  },
  amountTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  amountHeroLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  statusPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  amountBigNumber: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  refundBreakdownBox: {
    backgroundColor: 'rgba(255,255,255,0.75)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 4,
  },
  heroMetaGrid: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(15, 23, 42, 0.07)',
    paddingTop: 8,
    gap: 5,
  },
  kvRowCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  kvLabel: {
    fontSize: 12,
    color: THEME.textSecondary,
    fontWeight: '600',
  },
  kvVal: {
    fontSize: 12.5,
    color: THEME.textPrimary,
    fontWeight: '700',
  },
  refundMinusText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#E11D48',
  },
  creditPlusText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#059669',
  },
  sectionCard: {
    backgroundColor: '#FAFBFD',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 9,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  jumpBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8.5,
    paddingVertical: 4.5,
    borderRadius: 8,
  },
  jumpBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#4F46E5',
  },
  jumpBtnGreen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8.5,
    paddingVertical: 4.5,
    borderRadius: 8,
  },
  jumpBtnGreenText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#059669',
  },
  detailRows: {
    gap: 7,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  detailKey: {
    fontSize: 12,
    color: THEME.textMuted,
    fontWeight: '600',
    minWidth: 84,
  },
  detailVal: {
    flex: 1,
    fontSize: 12.5,
    color: THEME.textPrimary,
    fontWeight: '700',
    textAlign: 'right',
  },
  detailValMono: {
    flex: 1,
    fontSize: 12.5,
    color: THEME.textPrimary,
    fontWeight: '700',
    textAlign: 'right',
  },
  emailsCol: {
    flex: 1,
    alignItems: 'flex-end',
    gap: 3,
  },
  inlineBadgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    justifyContent: 'flex-end',
  },
  miniLogo: {
    width: 14,
    height: 14,
    borderRadius: 3.5,
  },
  svcChip: {
    paddingHorizontal: 7.5,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  svcChipText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  rawSectionTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  rawTitleText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: THEME.textPrimary,
    lineHeight: 19,
  },
  rawSubText: {
    fontSize: 12,
    color: THEME.textSecondary,
    lineHeight: 17.5,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    paddingVertical: 11.5,
    backgroundColor: THEME.dangerSoft,
    marginTop: 2,
  },
  deleteBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.danger,
  },
});
