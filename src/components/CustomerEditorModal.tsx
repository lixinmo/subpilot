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
  CUSTOMER_CURRENCY_OPTIONS,
  FLOW_MODE_OPTIONS,
  PRODUCT_CATALOG,
  SERVICE_CATALOG,
  THEME,
} from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountServiceSlot,
  AIAccount,
  CurrencyCode,
  CustomerSubscription,
  FlowAccessMode,
} from '../types/models';
import {
  addMonthsToDateString,
  isValidDateString,
  toDateString,
} from '../utils/formatters';
import { triggerSelectionHaptic } from './AnimatedPrimitives';

interface CustomerEditorModalProps {
  visible: boolean;
  target: {
    account: AIAccount;
    service: AccountServiceSlot;
    customer?: CustomerSubscription;
  } | null;
  onClose: () => void;
}

export const CustomerEditorModal: React.FC<CustomerEditorModalProps> = ({
  visible,
  target,
  onClose,
}) => {
  const { upsertCustomer, deleteCustomer } = useWorkbench();

  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [priceText, setPriceText] = useState('168');
  const [currency, setCurrency] = useState<CurrencyCode>('CNY');
  const [renewalDate, setRenewalDate] = useState(
    addMonthsToDateString(toDateString(new Date()), 1)
  );
  const [flowMode, setFlowMode] = useState<FlowAccessMode>('family_invite');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!visible || !target) return;
    setErrorMsg('');
    setConfirmDelete(false);

    if (target.customer) {
      setName(target.customer.name);
      setNote(target.customer.note ?? '');
      setPriceText(String(target.customer.price));
      setCurrency(target.customer.currency);
      setRenewalDate(target.customer.renewalDate);
      setFlowMode(
        target.customer.flowMode ?? target.service.flowMode ?? 'family_invite'
      );
    } else {
      setName('');
      setNote('');
      setPriceText(target.account.product === 'chatgpt' ? '150' : '98');
      setCurrency('CNY');
      setRenewalDate(addMonthsToDateString(toDateString(new Date()), 1));
      setFlowMode(target.service.flowMode ?? 'family_invite');
    }
  }, [visible, target]);

  if (!target) return null;

  const { account, service, customer } = target;
  const prodMeta = PRODUCT_CATALOG[account.product];
  const svcMeta = SERVICE_CATALOG[service.type];

  const handleSave = async () => {
    if (!name.trim()) {
      setErrorMsg('请填写客户昵称或客户群名称');
      return;
    }
    if (!isValidDateString(renewalDate)) {
      setErrorMsg('请填写正确的续费日期格式 YYYY-MM-DD');
      return;
    }
    const numericPrice = Number(priceText);
    if (Number.isNaN(numericPrice) || numericPrice < 0) {
      setErrorMsg('请填写有效的续费价格');
      return;
    }

    await upsertCustomer(account.id, service.id, {
      id: customer?.id,
      name: name.trim(),
      note: note.trim() || undefined,
      price: numericPrice,
      currency,
      renewalDate: renewalDate.trim(),
      flowMode: service.type === 'flow' ? flowMode : undefined,
    });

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
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>
                {customer ? '编辑客户与续费' : '新增客户 / 客户群'}
              </Text>
              <Text numberOfLines={1} style={styles.subtitle}>
                {prodMeta.name} · {account.alias || account.accountEmail} →{' '}
                {svcMeta.name}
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
            {service.type === 'antigravity_family' && (
              <View style={styles.infoBanner}>
                <Ionicons
                  name="information-circle-outline"
                  size={15}
                  color="#6D28D9"
                />
                <Text style={styles.infoBannerText}>
                  当前反重力家庭组设置为 {service.carSize ?? 5}人车（已录入{' '}
                  {service.customers.length} 组）
                </Text>
              </View>
            )}

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>客户 / 客户群名称 *</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="如 阿杰 / 跨境设计4人群"
                placeholderTextColor={THEME.textMuted}
                style={styles.input}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>联系方式或备注（选填）</Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="如 微信号 / 2号车位 / 月付提醒"
                placeholderTextColor={THEME.textMuted}
                style={styles.input}
              />
            </View>

            {service.type === 'flow' && (
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Flow 开通选项</Text>
                <View style={styles.chipsRow}>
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
            )}

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>收款金额与币种 *</Text>
              <TextInput
                value={priceText}
                onChangeText={setPriceText}
                keyboardType="decimal-pad"
                placeholder="98"
                placeholderTextColor={THEME.textMuted}
                style={styles.input}
              />
              <View style={styles.chipsRow}>
                {CUSTOMER_CURRENCY_OPTIONS.map((code) => {
                  const active = currency === code;
                  return (
                    <Pressable
                      key={code}
                      onPress={() => {
                        triggerSelectionHaptic();
                        setCurrency(code);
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
                        {CURRENCY_CATALOG[code].label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>客户续费到期日 (YYYY-MM-DD) *</Text>
              <TextInput
                value={renewalDate}
                onChangeText={setRenewalDate}
                placeholder="2026-12-27"
                placeholderTextColor={THEME.textMuted}
                style={styles.input}
              />
              <View style={styles.chipsRow}>
                {[
                  {
                    label: '+1个月',
                    fn: () => addMonthsToDateString(renewalDate, 1),
                  },
                  {
                    label: '+1季度',
                    fn: () => addMonthsToDateString(renewalDate, 3),
                  },
                  {
                    label: '+半年',
                    fn: () => addMonthsToDateString(renewalDate, 6),
                  },
                  {
                    label: '+1年',
                    fn: () => addMonthsToDateString(renewalDate, 12),
                  },
                  {
                    label: '设为今天',
                    fn: () => toDateString(new Date()),
                  },
                ].map((item) => (
                  <Pressable
                    key={item.label}
                    onPress={() => {
                      triggerSelectionHaptic();
                      setRenewalDate(item.fn());
                    }}
                    style={styles.quickBtn}
                  >
                    <Text style={styles.quickBtnText}>{item.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

            <Pressable
              onPress={handleSave}
              style={[
                styles.saveBtn,
                { backgroundColor: prodMeta.accent },
              ]}
            >
              <Text style={styles.saveBtnText}>
                {customer ? '保存客户续费信息' : '确认添加客户'}
              </Text>
            </Pressable>

            {customer && (
              <Pressable
                onPress={async () => {
                  triggerSelectionHaptic();
                  if (!confirmDelete) {
                    setConfirmDelete(true);
                    return;
                  }
                  await deleteCustomer(account.id, service.id, customer.id);
                  onClose();
                }}
                style={[
                  styles.deleteBtn,
                  confirmDelete && { backgroundColor: THEME.danger },
                ]}
              >
                <Text
                  style={[
                    styles.deleteBtnText,
                    confirmDelete && { color: '#FFFFFF' },
                  ]}
                >
                  {confirmDelete ? '再次点击确认移除该客户' : '移除此客户'}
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
    maxHeight: '88%',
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
    fontSize: 12,
    color: THEME.textSecondary,
    marginTop: 2,
  },
  body: {
    paddingVertical: 14,
    gap: 14,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F5F3FF',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
  },
  infoBannerText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#5B21B6',
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '700',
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
  chipsRow: {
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
  quickBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5.5,
    borderRadius: 8,
    backgroundColor: '#ECFDF5',
  },
  quickBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#059669',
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
  deleteBtn: {
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    backgroundColor: THEME.dangerSoft,
  },
  deleteBtnText: {
    color: THEME.danger,
    fontSize: 13,
    fontWeight: '700',
  },
});
