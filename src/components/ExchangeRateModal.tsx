import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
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
import { triggerSelectionHaptic } from './AnimatedPrimitives';

interface ExchangeRateModalProps {
  visible: boolean;
  onClose: () => void;
}

const EDITABLE_FOREIGN_CODES: CurrencyCode[] = ['USD', 'TRY', 'BOB', 'HKD'];

export const ExchangeRateModal: React.FC<ExchangeRateModalProps> = ({
  visible,
  onClose,
}) => {
  const {
    currencySettings,
    toggleDisplayCurrency,
    updateExchangeRates,
  } = useWorkbench();

  const [draftRates, setDraftRates] = useState<Record<CurrencyCode, string>>({
    CNY: '1',
    USD: '7.24',
    TRY: '0.2',
    BOB: '1.05',
    HKD: '0.93',
  });

  useEffect(() => {
    if (!visible) return;
    setDraftRates({
      CNY: '1',
      USD: String(currencySettings.ratesToCNY.USD ?? DEFAULT_RATES_TO_CNY.USD),
      TRY: String(currencySettings.ratesToCNY.TRY ?? DEFAULT_RATES_TO_CNY.TRY),
      BOB: String(currencySettings.ratesToCNY.BOB ?? DEFAULT_RATES_TO_CNY.BOB),
      HKD: String(currencySettings.ratesToCNY.HKD ?? DEFAULT_RATES_TO_CNY.HKD),
    });
  }, [visible, currencySettings.ratesToCNY]);

  const handleSave = async () => {
    const next: Record<CurrencyCode, number> = {
      CNY: 1,
      USD: Number(draftRates.USD) > 0 ? Number(draftRates.USD) : DEFAULT_RATES_TO_CNY.USD,
      TRY: Number(draftRates.TRY) > 0 ? Number(draftRates.TRY) : DEFAULT_RATES_TO_CNY.TRY,
      BOB: Number(draftRates.BOB) > 0 ? Number(draftRates.BOB) : DEFAULT_RATES_TO_CNY.BOB,
      HKD: Number(draftRates.HKD) > 0 ? Number(draftRates.HKD) : DEFAULT_RATES_TO_CNY.HKD,
    };
    await updateExchangeRates(next);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>币种显示与折算汇率</Text>
              <Text style={styles.subtitle}>
                工作台内直接点击任意金额数字，即可随时切换「原币 / 人民币」
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close-circle" size={24} color={THEME.textMuted} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            {/* 当前显示模式切换卡 */}
            <Pressable
              onPress={toggleDisplayCurrency}
              style={styles.modeToggleCard}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.modeTitle}>
                  当前显示：
                  {currencySettings.displayInCNY
                    ? '统一折合人民币 (≈¥)'
                    : '按原始充值币种 (₺ / Bs. / $ / ¥)'}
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

            {/* 各外币对人民币汇率编辑 */}
            <View style={styles.ratesSection}>
              <View style={styles.ratesHeader}>
                <Text style={styles.sectionLabel}>
                  外币折算人民币汇率（1 外币 = ? ¥）
                </Text>
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    setDraftRates({
                      CNY: '1',
                      USD: String(DEFAULT_RATES_TO_CNY.USD),
                      TRY: String(DEFAULT_RATES_TO_CNY.TRY),
                      BOB: String(DEFAULT_RATES_TO_CNY.BOB),
                      HKD: String(DEFAULT_RATES_TO_CNY.HKD),
                    });
                  }}
                >
                  <Text style={styles.resetText}>恢复默认汇率</Text>
                </Pressable>
              </View>

              {EDITABLE_FOREIGN_CODES.map((code) => {
                const meta = CURRENCY_CATALOG[code];
                return (
                  <View key={code} style={styles.rateRow}>
                    <View style={styles.rateLeft}>
                      <View style={styles.symbolBadge}>
                        <Text style={styles.symbolText}>{meta.symbol}</Text>
                      </View>
                      <View>
                        <Text style={styles.currencyName}>
                          {meta.name} ({code})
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
              <Text style={styles.saveBtnText}>保存汇率设置</Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '85%',
    paddingHorizontal: 18,
    paddingBottom: Platform.OS === 'ios' ? 30 : 20,
  },
  handle: {
    width: 38,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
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
    gap: 14,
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
  symbolText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: THEME.textPrimary,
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
    width: 92,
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
    backgroundColor: '#0F172A',
    borderRadius: 13,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
  },
});
