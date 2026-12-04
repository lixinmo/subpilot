import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  CURRENCY_CATALOG,
  DEFAULT_RATES_TO_CNY,
  THEME,
} from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import { CurrencyCode } from '../types/models';
import { cleanNumber } from '../utils/formatters';
import {
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from './AnimatedPrimitives';
import { SwipeableBottomSheet } from './SwipeableBottomSheet';

interface ExchangeRateModalProps {
  visible: boolean;
  onClose: () => void;
}

const EDITABLE_FOREIGN_CODES: CurrencyCode[] = [
  'USD',
  'TRY',
  'BOB',
  'JPY',
  'HKD',
];

function formatSyncTime(iso?: string): string {
  if (!iso) return '当前使用跨区实付基准汇率';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => `${n}`.padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export const ExchangeRateModal: React.FC<ExchangeRateModalProps> = ({
  visible,
  onClose,
}) => {
  const {
    currencySettings,
    rateRefreshing,
    toggleDisplayCurrency,
    updateExchangeRates,
    refreshLiveExchangeRates,
  } = useWorkbench();

  const [usePractical, setUsePractical] = useState(true);
  const [draftRates, setDraftRates] = useState<Record<CurrencyCode, string>>({
    CNY: '1',
    USD: String(DEFAULT_RATES_TO_CNY.USD),
    TRY: String(DEFAULT_RATES_TO_CNY.TRY),
    BOB: String(DEFAULT_RATES_TO_CNY.BOB),
    JPY: String(DEFAULT_RATES_TO_CNY.JPY),
    HKD: String(DEFAULT_RATES_TO_CNY.HKD),
  });
  const [statusFeedback, setStatusFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!visible) return;
    setStatusFeedback(null);
    setUsePractical(currencySettings.usePracticalChannelRate !== false);
    setDraftRates({
      CNY: '1',
      USD: String(currencySettings.ratesToCNY.USD ?? DEFAULT_RATES_TO_CNY.USD),
      TRY: String(currencySettings.ratesToCNY.TRY ?? DEFAULT_RATES_TO_CNY.TRY),
      BOB: String(currencySettings.ratesToCNY.BOB ?? DEFAULT_RATES_TO_CNY.BOB),
      JPY: String(currencySettings.ratesToCNY.JPY ?? DEFAULT_RATES_TO_CNY.JPY),
      HKD: String(currencySettings.ratesToCNY.HKD ?? DEFAULT_RATES_TO_CNY.HKD),
    });
  }, [
    visible,
    currencySettings.ratesToCNY,
    currencySettings.usePracticalChannelRate,
  ]);

  const handleRefreshPublicRates = async (practicalMode = usePractical) => {
    triggerImpactHaptic();
    setStatusFeedback(null);
    try {
      const updated = await refreshLiveExchangeRates(practicalMode);
      setDraftRates({
        CNY: '1',
        USD: String(updated.ratesToCNY.USD),
        TRY: String(updated.ratesToCNY.TRY),
        BOB: String(updated.ratesToCNY.BOB),
        JPY: String(updated.ratesToCNY.JPY),
        HKD: String(updated.ratesToCNY.HKD),
      });
      setStatusFeedback({
        type: 'success',
        text: `已从「${updated.rateSource ?? '公开外汇源'}」同步最新汇率`,
      });
    } catch (e: unknown) {
      setStatusFeedback({
        type: 'error',
        text: e instanceof Error ? e.message : '获取公开汇率失败，请检查网络连接',
      });
    }
  };

  const handleSave = async () => {
    triggerSelectionHaptic();
    const next: Record<CurrencyCode, number> = {
      CNY: 1,
      USD:
        Number(draftRates.USD) > 0
          ? Number(draftRates.USD)
          : DEFAULT_RATES_TO_CNY.USD,
      TRY:
        Number(draftRates.TRY) > 0
          ? Number(draftRates.TRY)
          : DEFAULT_RATES_TO_CNY.TRY,
      BOB:
        Number(draftRates.BOB) > 0
          ? Number(draftRates.BOB)
          : DEFAULT_RATES_TO_CNY.BOB,
      JPY:
        Number(draftRates.JPY) > 0
          ? Number(draftRates.JPY)
          : DEFAULT_RATES_TO_CNY.JPY,
      HKD:
        Number(draftRates.HKD) > 0
          ? Number(draftRates.HKD)
          : DEFAULT_RATES_TO_CNY.HKD,
    };
    await updateExchangeRates(next, {
      rateSource: '手动自定义汇率',
      usePracticalChannelRate: usePractical,
    });
    onClose();
  };

  const tryRateNum = Number(draftRates.TRY) || DEFAULT_RATES_TO_CNY.TRY;
  const bobRateNum = Number(draftRates.BOB) || DEFAULT_RATES_TO_CNY.BOB;
  const jpyRateNum = Number(draftRates.JPY) || DEFAULT_RATES_TO_CNY.JPY;

  return (
    <SwipeableBottomSheet
      visible={visible}
      onClose={onClose}
      maxHeightPct="90%"
      header={
        <View style={styles.header}>
          <View style={styles.headerTitleCol}>
            <View style={styles.titleLine}>
              <Ionicons name="globe-outline" size={18} color="#4F46E5" />
              <Text style={styles.title}>币种显示与跨区实付汇率</Text>
            </View>
            <Text style={styles.subtitle}>
              数据源：公开市场实时汇率 + 跨区礼品卡/外币卡刷卡损耗修正
            </Text>
          </View>
          <Pressable onPress={onClose} hitSlop={8}>
            <Ionicons name="close-circle" size={24} color={THEME.textMuted} />
          </Pressable>
        </View>
      }
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
      >
        {/* 当前显示模式切换卡 */}
        <Pressable onPress={toggleDisplayCurrency} style={styles.modeToggleCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.modeTitle}>
              当前显示：
              {currencySettings.displayInCNY
                ? '统一折合人民币 (≈¥)'
                : '按原始充值币种 (₺ / Bs. / JP¥ / $ / ¥)'}
            </Text>
            <Text style={styles.modeDesc}>
              点此切换，或在主界面直接点任意价格即可秒切
            </Text>
          </View>
          <View style={styles.switchPill}>
            <Ionicons name="swap-horizontal" size={14} color="#4F46E5" />
            <Text style={styles.switchPillText}>切换</Text>
          </View>
        </Pressable>

        {/* 跨区实付成本修正开关与来源说明（解决裸汇偏低问题） */}
        <View style={styles.practicalExplainBox}>
          <View style={styles.practicalSwitchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.practicalTitle}>
                按跨区实付成本修正（推荐开启）
              </Text>
              <Text style={styles.practicalDesc}>
                开启后在实时市场汇率基础上自动计入土区买礼品卡溢价(+5.5%)与外币卡刷卡购汇点差(+1.2%~1.5%)，贴合真实入账成本
              </Text>
            </View>
            <Switch
              value={usePractical}
              onValueChange={(val) => {
                setUsePractical(val);
              }}
            />
          </View>

          {/* 常见套餐实时折算校对预览 */}
          <View style={styles.previewRow}>
            <View style={styles.previewChip}>
              <Text style={styles.previewChipText}>
                ₺8999.99 ≈ ¥{cleanNumber(8999.99 * tryRateNum, 1)}
              </Text>
            </View>
            <View style={styles.previewChip}>
              <Text style={styles.previewChipText}>
                JP¥32000 ≈ ¥{cleanNumber(32000 * jpyRateNum, 1)}
              </Text>
            </View>
            <View style={styles.previewChip}>
              <Text style={styles.previewChipText}>
                Bs.1379.99 ≈ ¥{cleanNumber(1379.99 * bobRateNum, 1)}
              </Text>
            </View>
          </View>
        </View>

        {/* 公开实时汇率自动刷新区 */}
        <View style={styles.liveRefreshBox}>
          <View style={styles.liveInfoCol}>
            <View style={styles.liveTitleRow}>
              <Ionicons name="pulse-outline" size={14} color={THEME.success} />
              <Text style={styles.liveTitle}>在线刷新最新汇率</Text>
            </View>
            <Text numberOfLines={2} style={styles.liveMetaText}>
              {currencySettings.rateSource
                ? `${currencySettings.rateSource} · ${formatSyncTime(
                    currencySettings.lastUpdatedAt
                  )}`
                : formatSyncTime(currencySettings.lastUpdatedAt)}
            </Text>
          </View>

          <Pressable
            disabled={rateRefreshing}
            onPress={() => handleRefreshPublicRates(usePractical)}
            style={({ pressed }) => [
              styles.refreshBtn,
              pressed && !rateRefreshing && { opacity: 0.86 },
              rateRefreshing && { opacity: 0.7 },
            ]}
          >
            {rateRefreshing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="refresh" size={14.5} color="#FFFFFF" />
            )}
            <Text style={styles.refreshBtnText}>
              {rateRefreshing ? '刷新中...' : '刷新汇率'}
            </Text>
          </Pressable>
        </View>

        {statusFeedback ? (
          <View
            style={[
              styles.feedbackBanner,
              statusFeedback.type === 'success'
                ? styles.feedbackSuccess
                : styles.feedbackError,
            ]}
          >
            <Ionicons
              name={
                statusFeedback.type === 'success'
                  ? 'checkmark-circle'
                  : 'alert-circle'
              }
              size={15}
              color={
                statusFeedback.type === 'success' ? THEME.success : THEME.danger
              }
            />
            <Text
              style={[
                styles.feedbackText,
                {
                  color:
                    statusFeedback.type === 'success'
                      ? THEME.success
                      : THEME.danger,
                },
              ]}
            >
              {statusFeedback.text}
            </Text>
          </View>
        ) : null}

        {/* 各外币对人民币汇率手动编辑 */}
        <View style={styles.ratesSection}>
          <View style={styles.ratesHeader}>
            <Text style={styles.sectionLabel}>
              外币折算人民币汇率（可随时手动微调）
            </Text>
            <Pressable
              onPress={() => {
                triggerSelectionHaptic();
                setStatusFeedback(null);
                setDraftRates({
                  CNY: '1',
                  USD: String(DEFAULT_RATES_TO_CNY.USD),
                  TRY: String(DEFAULT_RATES_TO_CNY.TRY),
                  BOB: String(DEFAULT_RATES_TO_CNY.BOB),
                  JPY: String(DEFAULT_RATES_TO_CNY.JPY),
                  HKD: String(DEFAULT_RATES_TO_CNY.HKD),
                });
              }}
            >
              <Text style={styles.resetText}>恢复实付参考值</Text>
            </Pressable>
          </View>

          {EDITABLE_FOREIGN_CODES.map((code) => {
            const meta = CURRENCY_CATALOG[code];
            return (
              <View key={code} style={styles.rateRow}>
                <View style={styles.rateLeft}>
                  <View style={styles.symbolBadge}>
                    <Text style={styles.flagEmoji}>{meta.flag}</Text>
                  </View>
                  <View>
                    <Text style={styles.currencyName}>
                      {meta.name} ({meta.symbol} {code})
                    </Text>
                    <Text style={styles.rateHint}>
                      1 {code} ≈ ¥{draftRates[code] || '0'}
                    </Text>
                  </View>
                </View>

                <TextInput
                  value={draftRates[code]}
                  onChangeText={(val) =>
                    setDraftRates((prev) => ({ ...prev, [code]: val }))
                  }
                  keyboardType="decimal-pad"
                  style={styles.rateInput}
                />
              </View>
            );
          })}
        </View>

        <Pressable onPress={handleSave} style={styles.saveBtn}>
          <Ionicons name="checkmark-circle-outline" size={17} color="#FFFFFF" />
          <Text style={styles.saveBtnText}>保存汇率设置</Text>
        </Pressable>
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
  headerTitleCol: {
    flex: 1,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  subtitle: {
    fontSize: 11.5,
    color: THEME.textSecondary,
    marginTop: 2,
  },
  body: {
    paddingVertical: 14,
    gap: 12,
  },
  modeToggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#EEF2FF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  modeTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1E1B4B',
  },
  modeDesc: {
    fontSize: 11.5,
    color: '#4338CA',
    marginTop: 2,
  },
  switchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  switchPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4F46E5',
  },
  practicalExplainBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 9,
  },
  practicalSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  practicalTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  practicalDesc: {
    fontSize: 11,
    color: THEME.textSecondary,
    marginTop: 2,
    lineHeight: 15.5,
  },
  previewRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  previewChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 7,
    paddingHorizontal: 7.5,
    paddingVertical: 3.5,
  },
  previewChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  liveRefreshBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#F0FDF4',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10.5,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  liveInfoCol: {
    flex: 1,
    gap: 2.5,
  },
  liveTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  liveTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#065F46',
  },
  liveMetaText: {
    fontSize: 11,
    color: '#047857',
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#059669',
    paddingHorizontal: 12,
    paddingVertical: 8.5,
    borderRadius: 10,
    flexShrink: 0,
  },
  refreshBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  feedbackSuccess: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  feedbackError: {
    backgroundColor: '#FFF1F2',
    borderColor: '#FECDD3',
  },
  feedbackText: {
    fontSize: 11.5,
    fontWeight: '600',
    flex: 1,
  },
  ratesSection: {
    gap: 9,
  },
  ratesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  resetText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4F46E5',
  },
  rateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  rateLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  symbolBadge: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  flagEmoji: {
    fontSize: 18,
  },
  currencyName: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  rateHint: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 1,
  },
  rateInput: {
    width: 98,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 14,
    fontWeight: '700',
    color: THEME.textPrimary,
    textAlign: 'right',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0F172A',
    borderRadius: 13,
    paddingVertical: 13,
    marginTop: 4,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
  },
});
