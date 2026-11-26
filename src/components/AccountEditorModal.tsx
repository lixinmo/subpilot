import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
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
  ACCOUNT_CURRENCY_OPTIONS,
  CAR_SIZE_OPTIONS,
  CURRENCY_CATALOG,
  FLOW_MODE_OPTIONS,
  PLATFORM_CATALOG,
  PRODUCT_CATALOG,
  THEME,
} from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountPresetDraft,
  AIAccount,
  AIProductId,
  CarSize,
  CurrencyCode,
  FlowAccessMode,
  PaymentPlatform,
  SubscriptionChannel,
} from '../types/models';
import {
  addDaysToDateString,
  addMonthsToDateString,
  createDefaultServicesForProduct,
  formatMoney,
  isValidDateString,
  toDateString,
} from '../utils/formatters';
import { triggerSelectionHaptic } from './AnimatedPrimitives';

interface AccountEditorModalProps {
  visible: boolean;
  editingAccount: AIAccount | null;
  presetDraft?: AccountPresetDraft | null;
  onClose: () => void;
}

export const AccountEditorModal: React.FC<AccountEditorModalProps> = ({
  visible,
  editingAccount,
  presetDraft,
  onClose,
}) => {
  const {
    accounts,
    upsertAccount,
    deleteAccount,
    platformSummaries,
    currencySettings,
  } = useWorkbench();

  const [product, setProduct] = useState<AIProductId>('gemini');
  const [accountEmail, setAccountEmail] = useState('');
  const [alias, setAlias] = useState('');
  const [platformType, setPlatformType] = useState<PaymentPlatform>('apple_id');
  const [platformAccount, setPlatformAccount] = useState('');
  const [channel, setChannel] = useState<SubscriptionChannel>('Google One');
  const [tier, setTier] = useState('Ultra');
  const [priceText, setPriceText] = useState('719.99');
  const [currency, setCurrency] = useState<CurrencyCode>('TRY');
  const [renewalDate, setRenewalDate] = useState(
    addMonthsToDateString(toDateString(new Date()), 1)
  );
  const [carSize, setCarSize] = useState<CarSize>(5);
  const [flowMode, setFlowMode] = useState<FlowAccessMode>('family_invite');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setErrorMsg('');
    setConfirmDelete(false);

    if (editingAccount) {
      setProduct(editingAccount.product);
      setAccountEmail(editingAccount.accountEmail);
      setAlias(editingAccount.alias ?? '');
      setPlatformType(editingAccount.platformType);
      setPlatformAccount(editingAccount.platformAccount);
      setChannel(editingAccount.subscriptionChannel);
      setTier(editingAccount.tier);
      setPriceText(String(editingAccount.price));
      setCurrency(editingAccount.currency);
      setRenewalDate(editingAccount.renewalDate);

      const ag = editingAccount.services.find(
        (s) => s.type === 'antigravity_family'
      );
      const fl = editingAccount.services.find((s) => s.type === 'flow');
      setCarSize(ag?.carSize ?? 5);
      setFlowMode(fl?.flowMode ?? 'family_invite');
    } else if (presetDraft) {
      setProduct(presetDraft.product);
      setAccountEmail('');
      setAlias('');
      setPlatformType(presetDraft.platformType);
      setPlatformAccount(presetDraft.platformAccount);
      setChannel(presetDraft.subscriptionChannel);
      setTier(PRODUCT_CATALOG[presetDraft.product].presetTiers[0]);
      setPriceText(presetDraft.product === 'chatgpt' ? '20' : '719.99');
      setCurrency('TRY');
      setRenewalDate(addMonthsToDateString(toDateString(new Date()), 1));
      setCarSize(5);
      setFlowMode('family_invite');
    } else {
      const defaultPlat = platformSummaries[0];
      setProduct('gemini');
      setAccountEmail('');
      setAlias('');
      setPlatformType(defaultPlat?.platformType ?? 'apple_id');
      setPlatformAccount(defaultPlat?.platformAccount ?? '');
      setChannel('Google One');
      setTier('Pro');
      setPriceText('719.99');
      setCurrency('TRY');
      setRenewalDate(addMonthsToDateString(toDateString(new Date()), 1));
      setCarSize(5);
      setFlowMode('family_invite');
    }
  }, [visible, editingAccount, presetDraft, platformSummaries]);

  // 统计当前输入的平台账号下，各个途径已经绑定了几个账号（排除正在编辑的自身）
  const boundCountByChannel = useMemo(() => {
    const clean = platformAccount.trim().toLowerCase();
    const counts: Record<string, number> = {};
    if (!clean) return counts;
    for (const acc of accounts) {
      if (editingAccount && acc.id === editingAccount.id) continue;
      if (
        acc.platformType === platformType &&
        acc.platformAccount.trim().toLowerCase() === clean
      ) {
        const key = `${acc.product}::${acc.subscriptionChannel}`;
        counts[key] = (counts[key] ?? 0) + 1;
      }
    }
    return counts;
  }, [accounts, editingAccount, platformAccount, platformType]);

  const handleSwitchProduct = (nextProd: AIProductId) => {
    if (editingAccount) return;
    triggerSelectionHaptic();
    setProduct(nextProd);
    const meta = PRODUCT_CATALOG[nextProd];
    // 智能优先选中当前平台账号下尚未占用的途径
    const freeChannel =
      meta.channels.find(
        (ch) => !(boundCountByChannel[`${nextProd}::${ch}`] > 0)
      ) ?? meta.channels[0];
    setChannel(freeChannel);
    setTier(meta.presetTiers[0]);
  };

  const handleSave = async () => {
    if (!accountEmail.trim()) {
      setErrorMsg('请填写 AI 产品账号（如邮箱或账号标识）');
      return;
    }
    if (!platformAccount.trim()) {
      setErrorMsg('请填写所对应的充值平台账号（Apple ID 或 Google Play 账号）');
      return;
    }
    if (!tier.trim()) {
      setErrorMsg('请选择或输入产品类别（如 Plus / Pro 20x / Ultra）');
      return;
    }
    if (!isValidDateString(renewalDate)) {
      setErrorMsg('请填写正确的续费日期格式 YYYY-MM-DD');
      return;
    }

    const numericPrice = Number(priceText);
    if (Number.isNaN(numericPrice) || numericPrice < 0) {
      setErrorMsg('请填写有效的订阅价格数字');
      return;
    }

    let services = editingAccount
      ? editingAccount.services
      : createDefaultServicesForProduct(product);

    if (product === 'gemini') {
      services = services.map((s) => {
        if (s.type === 'antigravity_family') return { ...s, carSize };
        if (s.type === 'flow') return { ...s, flowMode };
        return s;
      });
    }

    await upsertAccount({
      id: editingAccount?.id,
      product,
      accountEmail: accountEmail.trim(),
      alias: alias.trim() || undefined,
      platformType,
      platformAccount: platformAccount.trim(),
      subscriptionChannel: channel,
      tier: tier.trim(),
      renewalDate: renewalDate.trim(),
      price: numericPrice,
      currency,
      services,
    });

    onClose();
  };

  const productMeta = PRODUCT_CATALOG[product];
  const parsedPrice = Number(priceText);
  const showRmbPreview =
    currency !== 'CNY' && !Number.isNaN(parsedPrice) && parsedPrice > 0;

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
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>
              {editingAccount ? '设置 AI 产品账号' : '新增 AI 产品账号'}
            </Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close-circle" size={24} color={THEME.textMuted} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.formBody}
            keyboardShouldPersistTaps="handled"
          >
            {/* 1. 选择 AI 产品 */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                AI 产品 {editingAccount ? '(已绑定下属服务)' : ''}
              </Text>
              <View style={styles.rowGap}>
                {(['gemini', 'chatgpt'] as AIProductId[]).map((pid) => {
                  const p = PRODUCT_CATALOG[pid];
                  const active = product === pid;
                  return (
                    <Pressable
                      key={pid}
                      disabled={Boolean(editingAccount)}
                      onPress={() => handleSwitchProduct(pid)}
                      style={[
                        styles.choiceCard,
                        active && {
                          borderColor: p.accent,
                          backgroundColor: p.accentSoft,
                        },
                        editingAccount && !active && { opacity: 0.45 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceCardTitle,
                          active && { color: p.accent },
                        ]}
                      >
                        {p.name}
                      </Text>
                      <Text style={styles.choiceCardSub}>
                        {pid === 'gemini'
                          ? '含反重力/Flow/colab/网页端'
                          : '含 GPT 租号服务'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* 2. 账号邮箱与别名 */}
            <View style={styles.twoCols}>
              <View style={[styles.fieldGroup, { flex: 1.35 }]}>
                <Text style={styles.label}>AI 产品账号 *</Text>
                <TextInput
                  value={accountEmail}
                  onChangeText={setAccountEmail}
                  placeholder="如 gemini02@gmail.com"
                  placeholderTextColor={THEME.textMuted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={styles.input}
                />
              </View>
              <View style={[styles.fieldGroup, { flex: 1 }]}>
                <Text style={styles.label}>车队/备注别名</Text>
                <TextInput
                  value={alias}
                  onChangeText={setAlias}
                  placeholder="如 土区2号车"
                  placeholderTextColor={THEME.textMuted}
                  style={styles.input}
                />
              </View>
            </View>

            {/* 3. 充值平台 + 对应平台账号（支持1个平台账号复用给多个AI账号） */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                充值平台与对应账号（同一平台号可复用于多个 ChatGPT/Gemini）*
              </Text>
              <View style={styles.rowGap}>
                {(['apple_id', 'google_play'] as PaymentPlatform[]).map(
                  (platId) => {
                    const pm = PLATFORM_CATALOG[platId];
                    const active = platformType === platId;
                    return (
                      <Pressable
                        key={platId}
                        onPress={() => {
                          triggerSelectionHaptic();
                          setPlatformType(platId);
                        }}
                        style={[
                          styles.pillChoice,
                          active && styles.pillChoiceActiveDark,
                        ]}
                      >
                        <Ionicons
                          name={pm.iconName}
                          size={14}
                          color={active ? '#FFFFFF' : pm.tint}
                        />
                        <Text
                          style={[
                            styles.pillChoiceText,
                            active && styles.pillChoiceTextLight,
                          ]}
                        >
                          {pm.label}
                        </Text>
                      </Pressable>
                    );
                  }
                )}
              </View>

              <TextInput
                value={platformAccount}
                onChangeText={setPlatformAccount}
                placeholder={PLATFORM_CATALOG[platformType].accountHint}
                placeholderTextColor={THEME.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                style={styles.input}
              />

              {platformSummaries.length > 0 && (
                <View style={styles.chipsWrap}>
                  {platformSummaries.map((item) => {
                    const selected =
                      platformType === item.platformType &&
                      platformAccount.trim().toLowerCase() ===
                        item.platformAccount.toLowerCase();
                    return (
                      <Pressable
                        key={`${item.platformType}::${item.platformAccount}`}
                        onPress={() => {
                          triggerSelectionHaptic();
                          setPlatformType(item.platformType);
                          setPlatformAccount(item.platformAccount);
                        }}
                        style={[
                          styles.quickHintChip,
                          selected && styles.quickHintChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.quickHintChipText,
                            selected && { color: '#312E81' },
                          ]}
                        >
                          {PLATFORM_CATALOG[item.platformType].shortLabel}:{' '}
                          {item.platformAccount} (已供{item.accountCount}号)
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>

            {/* 4. 订阅途径：自动提示该平台账号下哪些途径已绑、哪些空闲 */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                订阅途径{' '}
                {product === 'chatgpt'
                  ? '(ChatGPT 固定途径)'
                  : '(同一平台号可通过不同途径维护多个 Gemini)'}
              </Text>
              <View style={styles.chipsWrap}>
                {productMeta.channels.map((ch) => {
                  const active = channel === ch;
                  const usedCount =
                    boundCountByChannel[`${product}::${ch}`] ?? 0;
                  return (
                    <Pressable
                      key={ch}
                      onPress={() => {
                        triggerSelectionHaptic();
                        setChannel(ch);
                      }}
                      style={[
                        styles.chip,
                        active && {
                          backgroundColor: productMeta.accent,
                          borderColor: productMeta.accent,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          active && { color: '#FFFFFF' },
                        ]}
                      >
                        {ch}
                        {usedCount > 0 ? ` · 已绑${usedCount}` : ''}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* 5. 产品类别 */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>产品类别（点选预设或自由输入）*</Text>
              <View style={styles.chipsWrap}>
                {productMeta.presetTiers.map((preset) => {
                  const active = tier === preset;
                  return (
                    <Pressable
                      key={preset}
                      onPress={() => {
                        triggerSelectionHaptic();
                        setTier(preset);
                      }}
                      style={[
                        styles.chip,
                        active && {
                          backgroundColor: '#0F172A',
                          borderColor: '#0F172A',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          active && { color: '#FFFFFF' },
                        ]}
                      >
                        {preset}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <TextInput
                value={tier}
                onChangeText={setTier}
                placeholder="也可自定义输入类别，例如 Pro 10x / Team"
                placeholderTextColor={THEME.textMuted}
                style={styles.input}
              />
            </View>

            {/* 6. 订阅价格与币种（含土耳其币 TRY、玻利维亚币 BOB） */}
            <View style={styles.fieldGroup}>
              <View style={styles.priceLabelRow}>
                <Text style={styles.label}>账号充值价格与币种 *</Text>
                {showRmbPreview && (
                  <Text style={styles.rmbPreviewText}>
                    折合人民币{' '}
                    {formatMoney(parsedPrice, currency, {
                      ...currencySettings,
                      displayInCNY: true,
                    })}
                  </Text>
                )}
              </View>
              <TextInput
                value={priceText}
                onChangeText={setPriceText}
                keyboardType="decimal-pad"
                placeholder="例如 719.99 或 138"
                placeholderTextColor={THEME.textMuted}
                style={styles.input}
              />
              <View style={styles.chipsWrap}>
                {ACCOUNT_CURRENCY_OPTIONS.map((code) => {
                  const active = currency === code;
                  const meta = CURRENCY_CATALOG[code];
                  return (
                    <Pressable
                      key={code}
                      onPress={() => {
                        triggerSelectionHaptic();
                        setCurrency(code);
                      }}
                      style={[
                        styles.chip,
                        active && styles.pillChoiceActiveDark,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          active && { color: '#FFFFFF' },
                        ]}
                      >
                        {meta.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* 7. 账号续费日期 */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>账号续费时间 (YYYY-MM-DD) *</Text>
              <TextInput
                value={renewalDate}
                onChangeText={setRenewalDate}
                placeholder="2026-12-27"
                placeholderTextColor={THEME.textMuted}
                style={styles.input}
              />
              <View style={styles.chipsWrap}>
                {[
                  {
                    label: '今天+7天',
                    fn: () => addDaysToDateString(toDateString(new Date()), 7),
                  },
                  {
                    label: '顺延+1月',
                    fn: () => addMonthsToDateString(renewalDate, 1),
                  },
                  {
                    label: '顺延+3月',
                    fn: () => addMonthsToDateString(renewalDate, 3),
                  },
                  {
                    label: '顺延+1年',
                    fn: () => addMonthsToDateString(renewalDate, 12),
                  },
                ].map((q) => (
                  <Pressable
                    key={q.label}
                    onPress={() => {
                      triggerSelectionHaptic();
                      setRenewalDate(q.fn());
                    }}
                    style={styles.quickDateBtn}
                  >
                    <Text style={styles.quickDateText}>{q.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {/* 8. Gemini 服务规格配置 */}
            {product === 'gemini' && (
              <View style={styles.geminiServiceCard}>
                <Text style={styles.geminiServiceCardTitle}>
                  Gemini 服务规格配置
                </Text>

                <View style={styles.fieldGroup}>
                  <Text style={styles.subLabel}>反重力家庭组（车位设置）</Text>
                  <View style={styles.chipsWrap}>
                    {CAR_SIZE_OPTIONS.map((opt) => {
                      const active = carSize === opt.value;
                      return (
                        <Pressable
                          key={opt.value}
                          onPress={() => {
                            triggerSelectionHaptic();
                            setCarSize(opt.value);
                          }}
                          style={[
                            styles.chip,
                            active && {
                              backgroundColor: '#6D28D9',
                              borderColor: '#6D28D9',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              active && { color: '#FFFFFF' },
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.subLabel}>Flow 服务选项</Text>
                  <View style={styles.chipsWrap}>
                    {FLOW_MODE_OPTIONS.map((opt) => {
                      const active = flowMode === opt.value;
                      return (
                        <Pressable
                          key={opt.value}
                          onPress={() => {
                            triggerSelectionHaptic();
                            setFlowMode(opt.value);
                          }}
                          style={[
                            styles.chip,
                            active && {
                              backgroundColor: '#2563EB',
                              borderColor: '#2563EB',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              active && { color: '#FFFFFF' },
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </View>
            )}

            {errorMsg ? (
              <Text style={styles.errorBanner}>{errorMsg}</Text>
            ) : null}

            <Pressable
              onPress={handleSave}
              style={[
                styles.primarySaveBtn,
                { backgroundColor: productMeta.accent },
              ]}
            >
              <Text style={styles.primarySaveText}>
                {editingAccount ? '保存账号设置' : '创建账号并生成服务槽位'}
              </Text>
            </Pressable>

            {editingAccount && (
              <Pressable
                onPress={async () => {
                  triggerSelectionHaptic();
                  if (!confirmDelete) {
                    setConfirmDelete(true);
                    return;
                  }
                  await deleteAccount(editingAccount.id);
                  onClose();
                }}
                style={[
                  styles.deleteBtn,
                  confirmDelete && styles.deleteBtnConfirm,
                ]}
              >
                <Text
                  style={[
                    styles.deleteBtnText,
                    confirmDelete && { color: '#FFFFFF' },
                  ]}
                >
                  {confirmDelete
                    ? '再次点击确认删除该账号及下属客户'
                    : '删除此 AI 账号'}
                </Text>
              </Pressable>
            )}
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
    maxHeight: '91%',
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
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  formBody: {
    paddingVertical: 14,
    gap: 14,
  },
  fieldGroup: {
    gap: 6,
  },
  twoCols: {
    flexDirection: 'row',
    gap: 10,
  },
  priceLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rmbPreviewText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4F46E5',
  },
  label: {
    fontSize: 12.5,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  subLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 9.5,
    fontSize: 14,
    color: THEME.textPrimary,
  },
  rowGap: {
    flexDirection: 'row',
    gap: 8,
  },
  choiceCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    padding: 10,
    backgroundColor: '#F8FAFC',
    gap: 2,
  },
  choiceCardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  choiceCardSub: {
    fontSize: 11,
    color: THEME.textMuted,
  },
  pillChoice: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  pillChoiceActiveDark: {
    backgroundColor: '#0F172A',
    borderColor: '#0F172A',
  },
  pillChoiceText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  pillChoiceTextLight: {
    color: '#FFFFFF',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  quickHintChip: {
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  quickHintChipActive: {
    backgroundColor: '#E0E7FF',
    borderColor: '#A5B4FC',
  },
  quickHintChipText: {
    fontSize: 11,
    color: THEME.textSecondary,
    fontWeight: '600',
  },
  quickDateBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5.5,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
  },
  quickDateText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#4F46E5',
  },
  geminiServiceCard: {
    backgroundColor: '#FAFBFD',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  geminiServiceCardTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  errorBanner: {
    color: THEME.danger,
    backgroundColor: THEME.dangerSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    fontSize: 12.5,
    fontWeight: '600',
  },
  primarySaveBtn: {
    borderRadius: 13,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  primarySaveText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  deleteBtn: {
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    backgroundColor: THEME.dangerSoft,
  },
  deleteBtnConfirm: {
    backgroundColor: THEME.danger,
  },
  deleteBtnText: {
    color: THEME.danger,
    fontSize: 13,
    fontWeight: '700',
  },
});
