import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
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
  CustomerArchiveRecord,
  CustomerIdentityFields,
  CustomerSubscription,
  FlowAccessMode,
} from '../types/models';
import {
  analyzeServiceDraftAgainstArchives,
  buildUnifiedCustomerProfiles,
  findMatchingArchivesByStrongKeys,
  getCustomerDisplayName,
  sanitizeGoogleEmails,
  sanitizeNotes,
  ServiceDraftMatchAnalysis,
} from '../utils/customerIdentity';
import {
  addMonthsToDateString,
  formatMoney,
  getCustomerUsedTimeInfo,
  getRenewalStatus,
  inferInitialCycleStartDate,
  isAccountBoundService,
  isValidDateString,
  toDateString,
} from '../utils/formatters';
import { triggerSelectionHaptic } from './AnimatedPrimitives';
import { DatePickerField } from './DatePickerField';
import { DropdownOption, DropdownSelect } from './DropdownSelect';
import { SwipeableBottomSheet } from './SwipeableBottomSheet';

export interface CustomerEditorTarget {
  account: AIAccount;
  service: AccountServiceSlot;
  customer?: CustomerSubscription;
  prefillIdentity?: CustomerIdentityFields;
  prefillArchiveId?: string;
}

interface CustomerEditorModalProps {
  visible: boolean;
  target: CustomerEditorTarget | null;
  onClose: () => void;
  onRequestOffboard?: (params: {
    account: AIAccount;
    service: AccountServiceSlot;
    customer: CustomerSubscription;
  }) => void;
  onRequestTransfer?: (params: {
    account: AIAccount;
    service: AccountServiceSlot;
    customer: CustomerSubscription;
  }) => void;
}

export const CustomerEditorModal: React.FC<CustomerEditorModalProps> = ({
  visible,
  target,
  onClose,
  onRequestOffboard,
  onRequestTransfer,
}) => {
  const {
    accounts,
    customerHistory,
    ledgerEntries,
    customerArchives,
    upsertCustomer,
    deleteCustomer,
    currencySettings,
  } = useWorkbench();

  // 客户信息五要素（全部非必填）
  const [pulledArchiveId, setPulledArchiveId] = useState<string | null>(null);
  const [wechatNickname, setWechatNickname] = useState('');
  const [wechatId, setWechatId] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [googleEmailInputs, setGoogleEmailInputs] = useState<string[]>(['']);

  const [priceText, setPriceText] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('CNY');
  const [renewalDate, setRenewalDate] = useState(
    addMonthsToDateString(toDateString(new Date()), 1)
  );
  const [hasStartDate, setHasStartDate] = useState(false);
  const [startDate, setStartDate] = useState(toDateString(new Date()));

  const [flowMode, setFlowMode] = useState<FlowAccessMode>('family_invite');
  const [recordInitialIncome, setRecordInitialIncome] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [pullNoticeText, setPullNoticeText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  // 保存时若检测到与客户档案存在冲突/新条目，展示确认视图
  const [pendingConflictAnalysis, setPendingConflictAnalysis] =
    useState<ServiceDraftMatchAnalysis | null>(null);
  // 多项冲突同时出现时，每项的处理选择：true=同步更新/新增到客户档案，false=调取恢复客户档案原值
  const [conflictDecisions, setConflictDecisions] = useState<
    Record<string, boolean>
  >({});

  useEffect(() => {
    if (!visible || !target) return;
    setErrorMsg('');
    setPullNoticeText('');
    setConfirmDelete(false);
    setPendingConflictAnalysis(null);
    setConflictDecisions({});

    const { customer, prefillIdentity, prefillArchiveId, service, account } =
      target;
    if (customer) {
      setPulledArchiveId(customer.archiveId ?? null);
      setWechatNickname(customer.wechatNickname ?? '');
      setWechatId(customer.wechatId ?? '');
      setPhone(customer.phone ?? '');
      setNote(customer.note ?? '');
      const emails = sanitizeGoogleEmails(customer.googleEmails);
      setGoogleEmailInputs(emails.length > 0 ? emails : ['']);

      setPriceText(String(customer.price));
      setCurrency(customer.currency);
      setRenewalDate(customer.renewalDate);
      if (customer.startDate && isValidDateString(customer.startDate)) {
        setHasStartDate(true);
        setStartDate(customer.startDate);
      } else {
        setHasStartDate(false);
        setStartDate(toDateString(new Date()));
      }
      setFlowMode(customer.flowMode ?? service.flowMode ?? 'family_invite');
    } else {
      setPulledArchiveId(prefillArchiveId ?? null);
      setWechatNickname(prefillIdentity?.wechatNickname ?? '');
      setWechatId(prefillIdentity?.wechatId ?? '');
      setPhone(prefillIdentity?.phone ?? '');
      setNote(prefillIdentity?.note ?? '');
      const emails = sanitizeGoogleEmails(prefillIdentity?.googleEmails);
      setGoogleEmailInputs(emails.length > 0 ? emails : ['']);

      setPriceText('');
      setCurrency('CNY');
      setRenewalDate(
        isAccountBoundService(service.type)
          ? account.renewalDate
          : addMonthsToDateString(toDateString(new Date()), 1)
      );
      setHasStartDate(false);
      setStartDate(toDateString(new Date()));
      setFlowMode(service.flowMode ?? 'family_invite');
      setRecordInitialIncome(true);
    }
  }, [visible, target]);

  const existingProfiles = useMemo(
    () =>
      buildUnifiedCustomerProfiles({
        customerArchives,
        accounts,
        customerHistory,
        ledgerEntries,
      }).filter((p) => Boolean(p.archive)),
    [customerArchives, accounts, customerHistory, ledgerEntries]
  );

  const archiveQuickPickOptions = useMemo<DropdownOption<string>[]>(
    () =>
      existingProfiles.map((p) => {
        const arch = p.archive!;
        const subParts: string[] = [];
        if (arch.wechatId) subParts.push(`微:${arch.wechatId}`);
        if (arch.phone) subParts.push(arch.phone);
        if (arch.googleEmails.length > 0) {
          subParts.push(`${arch.googleEmails.length}个谷歌号`);
        }
        if (arch.notes.length > 0) {
          subParts.push(`${arch.notes.length}条备注`);
        }
        return {
          value: arch.id,
          label: p.displayName,
          subtitle: subParts.join(' · ') || '客户档案',
          searchKeywords: [
            arch.wechatNickname,
            arch.wechatId,
            arch.phone,
            ...arch.notes,
            ...arch.googleEmails,
          ]
            .filter(Boolean)
            .join(' '),
          iconName: 'person-circle-outline',
          badgeText:
            p.activeServices.length > 0
              ? `在车${p.activeServices.length}项`
              : '老客户',
        };
      }),
    [existingProfiles]
  );

  // 当前已拉取或实时通过强绑定命中的客户档案（用于展示多条备注/多个谷歌号供点选）
  const activeMatchedArchive = useMemo<CustomerArchiveRecord | null>(() => {
    const cleanedEmails = sanitizeGoogleEmails(googleEmailInputs);
    const strongHits = findMatchingArchivesByStrongKeys(
      {
        wechatId: wechatId.trim(),
        phone: phone.trim(),
        googleEmails: cleanedEmails,
      },
      customerArchives
    );
    if (pulledArchiveId) {
      const byId = customerArchives.find((a) => a.id === pulledArchiveId);
      if (byId && (strongHits.length === 0 || strongHits.some((h) => h.id === byId.id))) {
        return byId;
      }
    }
    return strongHits[0] ?? null;
  }, [pulledArchiveId, wechatId, phone, googleEmailInputs, customerArchives]);

  const archiveSavedNotes = useMemo(
    () => (activeMatchedArchive ? sanitizeNotes(activeMatchedArchive.notes) : []),
    [activeMatchedArchive]
  );

  const archiveSavedEmails = useMemo(
    () =>
      activeMatchedArchive
        ? sanitizeGoogleEmails(activeMatchedArchive.googleEmails)
        : [],
    [activeMatchedArchive]
  );

  const selectedEmailsNormalized = useMemo(
    () =>
      new Set(
        sanitizeGoogleEmails(googleEmailInputs).map((x) => x.toLowerCase())
      ),
    [googleEmailInputs]
  );

  /**
   * 直接调取某份客户档案的标准信息填入表单：
   * - 填入档案的微信昵称、微信号、手机号
   * - 若是首次拉取（isInitialPull），备注与谷歌号置为待选（非必选），供用户按需点选下方芯片；
   *   若是冲突拦截后点击「否定/取消（直接调取客户档案信息）」，则清除与档案不符的误填备注/谷歌号，保留原本已匹配档案的项。
   */
  const applyArchiveToForm = (
    arch: CustomerArchiveRecord,
    mode: 'initial_pull' | 'revert_conflict'
  ) => {
    setPulledArchiveId(arch.id);
    setWechatNickname(arch.wechatNickname ?? '');
    setWechatId(arch.wechatId ?? '');
    setPhone(arch.phone ?? '');

    const validNotes = sanitizeNotes(arch.notes);
    const validEmails = sanitizeGoogleEmails(arch.googleEmails);

    if (mode === 'initial_pull') {
      // 拉取客户时备注与谷歌号均非必选，留空供用户点选下方备选标签
      setNote('');
      setGoogleEmailInputs(['']);
      setPullNoticeText(
        `已拉取客户档案「${getCustomerDisplayName(
          arch
        )}」，下方可按需点选备注与谷歌号（非必选）`
      );
    } else {
      const curNote = note.trim();
      const keepNote = validNotes.some(
        (n) => n.toLowerCase() === curNote.toLowerCase()
      )
        ? curNote
        : '';
      setNote(keepNote);

      const curEmails = sanitizeGoogleEmails(googleEmailInputs);
      const keptEmails = curEmails.filter((em) =>
        validEmails.some((ve) => ve.toLowerCase() === em.toLowerCase())
      );
      setGoogleEmailInputs(keptEmails.length > 0 ? keptEmails : ['']);
      setPullNoticeText(
        `已调取客户档案「${getCustomerDisplayName(
          arch
        )}」的原始信息，请核对可选备注/谷歌号后点击保存`
      );
    }
    setPendingConflictAnalysis(null);
  };

  const togglePickArchiveEmail = (email: string) => {
    triggerSelectionHaptic();
    const currentClean = sanitizeGoogleEmails(googleEmailInputs);
    const exists = currentClean.some(
      (x) => x.toLowerCase() === email.toLowerCase()
    );
    if (exists) {
      const next = currentClean.filter(
        (x) => x.toLowerCase() !== email.toLowerCase()
      );
      setGoogleEmailInputs(next.length > 0 ? next : ['']);
    } else {
      setGoogleEmailInputs([...currentClean, email]);
    }
  };

  const togglePickArchiveNote = (candidateNote: string) => {
    triggerSelectionHaptic();
    if (note.trim().toLowerCase() === candidateNote.toLowerCase()) {
      setNote('');
    } else {
      setNote(candidateNote);
    }
  };

  const currencyDropdownOptions = useMemo<DropdownOption<CurrencyCode>[]>(
    () =>
      CUSTOMER_CURRENCY_OPTIONS.map((code) => {
        const m = CURRENCY_CATALOG[code];
        return {
          value: code,
          label: `${m.symbol} ${m.name}`,
          subtitle: code,
          emoji: m.flag,
        };
      }),
    []
  );

  const flowDropdownOptions = useMemo<DropdownOption<FlowAccessMode>[]>(
    () =>
      FLOW_MODE_OPTIONS.map((o) => ({
        value: o.value,
        label: o.label,
        iconName: o.iconName,
        iconColor: '#2563EB',
        iconBg: '#EFF6FF',
      })),
    []
  );

  if (!target) return null;

  const { account, service, customer } = target;
  const prodMeta = PRODUCT_CATALOG[account.product];
  const svcMeta = SERVICE_CATALOG[service.type];
  const boundToAccountExpiry = isAccountBoundService(service.type);
  const accountRenewalStatus = getRenewalStatus(account.renewalDate);
  const usedInfoPreview = hasStartDate
    ? getCustomerUsedTimeInfo(startDate)
    : null;

  const parsedPrice = Number(priceText);
  const showRmbPreview =
    priceText.trim() !== '' &&
    currency !== 'CNY' &&
    !Number.isNaN(parsedPrice) &&
    parsedPrice > 0;

  const validateBaseFields = (): {
    numericPrice: number;
    finalRenewalDate: string;
  } | null => {
    if (priceText.trim() === '') {
      setErrorMsg('请填写客户收款金额（如免费可填 0）');
      return null;
    }
    const numericPrice = Number(priceText);
    if (Number.isNaN(numericPrice) || numericPrice < 0) {
      setErrorMsg('请填写有效的收款金额数字');
      return null;
    }

    const finalRenewalDate = boundToAccountExpiry
      ? account.renewalDate
      : renewalDate.trim();
    if (!isValidDateString(finalRenewalDate)) {
      setErrorMsg('请选择有效的续费到期日期');
      return null;
    }

    if (hasStartDate && !isValidDateString(startDate)) {
      setErrorMsg('请选择有效的客户订阅日期');
      return null;
    }

    return { numericPrice, finalRenewalDate };
  };

  const handlePressSave = async () => {
    setErrorMsg('');
    const validated = validateBaseFields();
    if (!validated) return;

    const cleanedEmails = sanitizeGoogleEmails(googleEmailInputs);
    const analysis = analyzeServiceDraftAgainstArchives({
      draft: {
        wechatNickname,
        wechatId,
        phone,
        note,
        googleEmails: cleanedEmails,
      },
      pulledArchiveId,
      previousCustomer: customer,
      customerArchives,
    });

    // 若命中已有客户档案且存在冲突或未入档备注/谷歌号，弹出确认框让用户裁决
    if (analysis.matchedArchive && analysis.conflicts.length > 0) {
      const defaultMap: Record<string, boolean> = {};
      for (const c of analysis.conflicts) {
        defaultMap[c.id] = true;
      }
      setConflictDecisions(defaultMap);
      setPendingConflictAnalysis(analysis);
      return;
    }

    // 无冲突：若匹配到老客户且单值字段在本次手输时留空，自动补齐老客户单值基础信息
    const arch = analysis.matchedArchive;
    const finalNick =
      wechatNickname.trim() || arch?.wechatNickname || undefined;
    const finalWx = wechatId.trim() || arch?.wechatId || undefined;
    const finalPh = phone.trim() || arch?.phone || undefined;

    await upsertCustomer(
      account.id,
      service.id,
      {
        id: customer?.id,
        archiveId: arch?.id,
        wechatNickname: finalNick,
        wechatId: finalWx,
        phone: finalPh,
        note: note.trim() || undefined,
        googleEmails: cleanedEmails.length > 0 ? cleanedEmails : undefined,
        price: validated.numericPrice,
        currency,
        renewalDate: validated.finalRenewalDate,
        startDate: hasStartDate ? startDate.trim() : undefined,
        flowMode: service.type === 'flow' ? flowMode : undefined,
        activeLedgerEntryId: customer?.activeLedgerEntryId,
      },
      {
        recordInitialIncome: !customer && recordInitialIncome,
        archiveSync: arch
          ? {
              mode: 'link_and_update_archive',
              targetArchiveId: arch.id,
            }
          : { mode: 'auto_create_if_new' },
      }
    );

    onClose();
  };

  /**
   * 在冲突确认弹窗中点击「确认同步/新增并保存」（支持单项直达或多项逐项选择）
   */
  const handleConfirmConflictResolutionAndSave = async (
    forceAcceptAll?: boolean
  ) => {
    if (!pendingConflictAnalysis?.matchedArchive) return;
    const validated = validateBaseFields();
    if (!validated) return;

    const arch = pendingConflictAnalysis.matchedArchive;
    const conflicts = pendingConflictAnalysis.conflicts;

    const getDecision = (id: string) =>
      forceAcceptAll ? true : conflictDecisions[id] !== false;

    // 若用户在多项选择中将全部项都选为「否定/不采纳」，等价于直接调取客户档案原信息
    const anyAccepted = conflicts.some((c) => getDecision(c.id));
    if (!anyAccepted) {
      applyArchiveToForm(arch, 'revert_conflict');
      return;
    }

    let finalNick = wechatNickname.trim() || arch.wechatNickname || undefined;
    let finalWx = wechatId.trim() || arch.wechatId || undefined;
    let finalPh = phone.trim() || arch.phone || undefined;
    let finalNote = note.trim() || undefined;
    let finalEmails = sanitizeGoogleEmails(googleEmailInputs);

    const updateSingleFields: {
      wechatNickname?: string;
      wechatId?: string;
      phone?: string;
    } = {};
    const appendNotes: string[] = [];
    const appendGoogleEmails: string[] = [];
    let hasSingleFieldUpdate = false;

    for (const c of conflicts) {
      const accepted = getDecision(c.id);
      if (c.kind === 'strong_wechat_id') {
        if (accepted) {
          const v = c.newSingleValue ?? '';
          finalWx = v || undefined;
          updateSingleFields.wechatId = v;
          hasSingleFieldUpdate = true;
        } else {
          finalWx = arch.wechatId;
        }
      } else if (c.kind === 'strong_phone') {
        if (accepted) {
          const v = c.newSingleValue ?? '';
          finalPh = v || undefined;
          updateSingleFields.phone = v;
          hasSingleFieldUpdate = true;
        } else {
          finalPh = arch.phone;
        }
      } else if (c.kind === 'single_nickname') {
        if (accepted) {
          const v = c.newSingleValue ?? '';
          finalNick = v || undefined;
          updateSingleFields.wechatNickname = v;
          hasSingleFieldUpdate = true;
        } else {
          finalNick = arch.wechatNickname;
        }
      } else if (c.kind === 'unmatched_note') {
        if (accepted && c.newMultiValues) {
          appendNotes.push(...c.newMultiValues);
        } else {
          finalNote = undefined;
        }
      } else if (c.kind === 'unmatched_google_emails') {
        if (accepted && c.newMultiValues) {
          appendGoogleEmails.push(...c.newMultiValues);
        } else {
          const validArchSet = new Set(
            sanitizeGoogleEmails(arch.googleEmails).map((e) => e.toLowerCase())
          );
          finalEmails = finalEmails.filter((e) =>
            validArchSet.has(e.toLowerCase())
          );
        }
      }
    }

    await upsertCustomer(
      account.id,
      service.id,
      {
        id: customer?.id,
        archiveId: arch.id,
        wechatNickname: finalNick,
        wechatId: finalWx,
        phone: finalPh,
        note: finalNote,
        googleEmails: finalEmails.length > 0 ? finalEmails : undefined,
        price: validated.numericPrice,
        currency,
        renewalDate: validated.finalRenewalDate,
        startDate: hasStartDate ? startDate.trim() : undefined,
        flowMode: service.type === 'flow' ? flowMode : undefined,
        activeLedgerEntryId: customer?.activeLedgerEntryId,
      },
      {
        recordInitialIncome: !customer && recordInitialIncome,
        archiveSync: {
          mode: 'link_and_update_archive',
          targetArchiveId: arch.id,
          updateSingleFields,
          appendNotes,
          appendGoogleEmails,
          syncOtherServicesSingleFields: hasSingleFieldUpdate,
        },
      }
    );

    setPendingConflictAnalysis(null);
    onClose();
  };

  return (
    <SwipeableBottomSheet
      visible={visible}
      onClose={onClose}
      maxHeightPct="92%"
      header={
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              <Image
                source={prodMeta.logo}
                style={styles.headerLogo}
                resizeMode="contain"
              />
              <Text style={styles.title}>
                {pendingConflictAnalysis
                  ? '客户信息核对提醒'
                  : customer
                  ? '编辑客户与服务信息'
                  : '新增客户'}
              </Text>
            </View>
            <Text numberOfLines={1} style={styles.subtitle}>
              {prodMeta.name} · {account.alias || account.accountEmail} →{' '}
              {svcMeta.name}
            </Text>
          </View>
          <Pressable onPress={onClose} hitSlop={8}>
            <Ionicons name="close-circle" size={24} color={THEME.textMuted} />
          </Pressable>
        </View>
      }
    >
      {/* 若保存时检测到与已有客户档案不一致，展示专用的确认/调取裁决视图 */}
      {pendingConflictAnalysis && pendingConflictAnalysis.matchedArchive ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.body}
        >
          <View style={styles.conflictHeroCard}>
            <View style={styles.conflictHeroHeader}>
              <Ionicons name="alert-circle" size={20} color="#D97706" />
              <Text style={styles.conflictHeroTitle}>
                已识别为老客户「{pendingConflictAnalysis.matchedDisplayName}」
              </Text>
            </View>
            <Text style={styles.conflictHeroDesc}>
              检测到您填写的信息与客户档案记录存在以下差异，请确认是同步更新/新增到客户档案，还是属误操作直接调取客户档案中的信息：
            </Text>
          </View>

          <View style={styles.conflictItemsStack}>
            {pendingConflictAnalysis.conflicts.map((item) => {
              const isMultiConflictView =
                pendingConflictAnalysis.conflicts.length > 1;
              const chosenAccept = conflictDecisions[item.id] !== false;
              const isMultiValueKind =
                item.kind === 'unmatched_note' ||
                item.kind === 'unmatched_google_emails';

              return (
                <View key={item.id} style={styles.conflictItemCard}>
                  <View style={styles.conflictItemTop}>
                    <View
                      style={[
                        styles.conflictTag,
                        isMultiValueKind
                          ? styles.conflictTagBlue
                          : styles.conflictTagAmber,
                      ]}
                    >
                      <Text
                        style={[
                          styles.conflictTagText,
                          isMultiValueKind
                            ? { color: '#4338CA' }
                            : { color: '#B45309' },
                        ]}
                      >
                        {isMultiValueKind
                          ? `${item.fieldLabel}未在客户档案中`
                          : `${item.fieldLabel}变更`}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.conflictMessageText}>{item.message}</Text>

                  <View style={styles.compareBox}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.compareSub}>客户档案处记录</Text>
                      <Text style={styles.compareOldVal}>
                        {item.archiveValueText}
                      </Text>
                    </View>
                    <Ionicons
                      name="arrow-forward"
                      size={14}
                      color={THEME.textMuted}
                    />
                    <View
                      style={{ flex: 1, gap: 2, alignItems: 'flex-end' }}
                    >
                      <Text style={styles.compareSub}>现在填写</Text>
                      <Text style={styles.compareNewVal}>
                        {item.draftValueText}
                      </Text>
                    </View>
                  </View>

                  {isMultiConflictView && (
                    <View style={styles.perItemToggleRow}>
                      <Pressable
                        onPress={() => {
                          triggerSelectionHaptic();
                          setConflictDecisions((prev) => ({
                            ...prev,
                            [item.id]: true,
                          }));
                        }}
                        style={[
                          styles.miniDecisionBtn,
                          chosenAccept && styles.miniDecisionBtnActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.miniDecisionText,
                            chosenAccept && styles.miniDecisionTextActive,
                          ]}
                        >
                          {isMultiValueKind
                            ? '在客户档案新增此条'
                            : '确认并同步更新档案'}
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => {
                          triggerSelectionHaptic();
                          setConflictDecisions((prev) => ({
                            ...prev,
                            [item.id]: false,
                          }));
                        }}
                        style={[
                          styles.miniDecisionBtn,
                          !chosenAccept && styles.miniDecisionBtnReject,
                        ]}
                      >
                        <Text
                          style={[
                            styles.miniDecisionText,
                            !chosenAccept && styles.miniDecisionTextReject,
                          ]}
                        >
                          误操作，用档案原值
                        </Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              );
            })}
          </View>

          {/* 底部裁决主按钮 */}
          {pendingConflictAnalysis.conflicts.length === 1 ? (
            <View style={styles.decisionButtonsCol}>
              <Pressable
                onPress={() => handleConfirmConflictResolutionAndSave(true)}
                style={[styles.saveBtn, { backgroundColor: prodMeta.accent }]}
              >
                <Ionicons
                  name="checkmark-circle-outline"
                  size={18}
                  color="#FFFFFF"
                />
                <Text style={styles.saveBtnText}>
                  {pendingConflictAnalysis.conflicts[0].kind ===
                    'unmatched_note' ||
                  pendingConflictAnalysis.conflicts[0].kind ===
                    'unmatched_google_emails'
                    ? `在客户档案处新增此${pendingConflictAnalysis.conflicts[0].fieldLabel}并保存`
                    : '确认修改（同步更新客户档案并保存）'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  applyArchiveToForm(
                    pendingConflictAnalysis.matchedArchive!,
                    'revert_conflict'
                  );
                }}
                style={styles.revertPullBtn}
              >
                <Ionicons name="download-outline" size={16} color="#0F172A" />
                <Text style={styles.revertPullBtnText}>
                  {pendingConflictAnalysis.conflicts[0].kind ===
                    'unmatched_note' ||
                  pendingConflictAnalysis.conflicts[0].kind ===
                    'unmatched_google_emails'
                    ? '取消（直接调取客户档案中的客户信息）'
                    : '否定，属误操作（直接调取客户档案中的客户信息）'}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.decisionButtonsCol}>
              <Pressable
                onPress={() => handleConfirmConflictResolutionAndSave(false)}
                style={[styles.saveBtn, { backgroundColor: prodMeta.accent }]}
              >
                <Ionicons
                  name="checkmark-circle-outline"
                  size={18}
                  color="#FFFFFF"
                />
                <Text style={styles.saveBtnText}>按上方所选确认并保存</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  applyArchiveToForm(
                    pendingConflictAnalysis.matchedArchive!,
                    'revert_conflict'
                  );
                }}
                style={styles.revertPullBtn}
              >
                <Ionicons name="download-outline" size={16} color="#0F172A" />
                <Text style={styles.revertPullBtnText}>
                  全部取消（直接调取客户档案中的客户信息）
                </Text>
              </Pressable>
            </View>
          )}

          <Pressable
            onPress={() => setPendingConflictAnalysis(null)}
            style={styles.backEditLink}
          >
            <Text style={styles.backEditLinkText}>返回表单继续手动修改</Text>
          </Pressable>
        </ScrollView>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
        >
          {service.type === 'antigravity_family' && (
            <View style={styles.infoBanner}>
              <Ionicons name="rocket-outline" size={15} color="#6D28D9" />
              <Text style={styles.infoBannerText}>
                反重力家庭组：{service.carSize ?? 5}人车（已加{' '}
                {service.customers.length} 人）
              </Text>
            </View>
          )}

          {/* 支持新增或编辑时随时从客户档案检索拉取资料（选填） */}
          {archiveQuickPickOptions.length > 0 && (
            <DropdownSelect<string>
              compact
              searchable
              searchPlaceholder="搜昵称 / 微信号 / 手机号 / 备注 / 谷歌号..."
              value={pulledArchiveId ?? ''}
              options={archiveQuickPickOptions}
              customTriggerLabel={
                pulledArchiveId && activeMatchedArchive
                  ? `已关联客户档案：${getCustomerDisplayName(
                      activeMatchedArchive
                    )}（点此切换）`
                  : '从客户档案拉取已有客户（选填，支持搜索）'
              }
              menuTitle="选择客户档案自动带入基础资料（备注/谷歌号可按需选填）"
              minMenuWidth={295}
              accentColor={prodMeta.accent}
              onChange={(archId) => {
                const found = customerArchives.find((a) => a.id === archId);
                if (!found) return;
                applyArchiveToForm(found, 'initial_pull');
              }}
            />
          )}

          {pullNoticeText ? (
            <View style={styles.pullToastBanner}>
              <Ionicons name="checkmark-circle" size={15} color="#059669" />
              <Text style={styles.pullToastText}>{pullNoticeText}</Text>
            </View>
          ) : activeMatchedArchive &&
            pulledArchiveId !== activeMatchedArchive.id ? (
            <View style={styles.liveMatchHint}>
              <View style={{ flex: 1 }}>
                <Text style={styles.liveMatchTitle}>
                  已匹配老客户档案「
                  {getCustomerDisplayName(activeMatchedArchive)}」
                </Text>
                <Text style={styles.liveMatchSub}>
                  可点右侧一键调取其档案信息，或在下方直接选用其多条备注/谷歌号
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  applyArchiveToForm(activeMatchedArchive, 'revert_conflict');
                }}
                style={styles.liveMatchPullBtn}
              >
                <Text style={styles.liveMatchPullText}>调取档案</Text>
              </Pressable>
            </View>
          ) : null}

          {/* 客户五要素（均非必填；微信号/手机号/任一谷歌号一致识别为同一客户） */}
          <View style={styles.identityCard}>
            <View style={styles.identityCardHeader}>
              <Text style={styles.sectionTitle}>
                客户信息（全部选填；微信号 / 手机号 / 任一谷歌号相同识别为同一人）
              </Text>
            </View>

            <View style={styles.twoCols}>
              <View style={[styles.fieldGroup, { flex: 1 }]}>
                <Text style={styles.label}>微信昵称</Text>
                <TextInput
                  value={wechatNickname}
                  onChangeText={setWechatNickname}
                  placeholder="选填，如 林工"
                  placeholderTextColor={THEME.textMuted}
                  style={styles.input}
                />
              </View>
              <View style={[styles.fieldGroup, { flex: 1 }]}>
                <Text style={styles.label}>微信号（强绑定）</Text>
                <TextInput
                  value={wechatId}
                  onChangeText={setWechatId}
                  placeholder="选填，如 lin_dev"
                  placeholderTextColor={THEME.textMuted}
                  autoCapitalize="none"
                  style={styles.input}
                />
              </View>
            </View>

            <View style={styles.twoCols}>
              <View style={[styles.fieldGroup, { flex: 1 }]}>
                <Text style={styles.label}>手机号（强绑定）</Text>
                <TextInput
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="选填，手机号"
                  placeholderTextColor={THEME.textMuted}
                  keyboardType="phone-pad"
                  style={styles.input}
                />
              </View>
              <View style={[styles.fieldGroup, { flex: 1 }]}>
                <Text style={styles.label}>本次服务备注（非必选）</Text>
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder="选填，可点选下方或手填"
                  placeholderTextColor={THEME.textMuted}
                  style={styles.input}
                />
              </View>
            </View>

            {/* 若关联客户档案有多条备注，供点选填入（非必选，再次点击取消选用） */}
            {archiveSavedNotes.length > 0 && (
              <View style={styles.archivePickBox}>
                <Text style={styles.archivePickLabel}>
                  档案已有备注（点击拉取选用，再次点击取消，非必选）：
                </Text>
                <View style={styles.chipsWrap}>
                  {archiveSavedNotes.map((nt) => {
                    const selected =
                      note.trim().toLowerCase() === nt.toLowerCase();
                    return (
                      <Pressable
                        key={nt}
                        onPress={() => togglePickArchiveNote(nt)}
                        style={[
                          styles.pickChip,
                          selected && {
                            backgroundColor: `${prodMeta.accent}18`,
                            borderColor: prodMeta.accent,
                          },
                        ]}
                      >
                        <Ionicons
                          name={
                            selected
                              ? 'checkmark-circle'
                              : 'pricetag-outline'
                          }
                          size={12}
                          color={
                            selected ? prodMeta.accent : THEME.textSecondary
                          }
                        />
                        <Text
                          style={[
                            styles.pickChipText,
                            selected && {
                              color: prodMeta.accent,
                              fontWeight: '800',
                            },
                          ]}
                        >
                          {nt}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            {/* 谷歌号区域（可从档案多条谷歌号点选，也可手动添加） */}
            <View style={styles.fieldGroup}>
              <View style={styles.priceLabelRow}>
                <Text style={styles.label}>
                  谷歌号（强绑定：任一号匹配即同人，非必选）
                </Text>
                <Pressable
                  hitSlop={6}
                  onPress={() => {
                    triggerSelectionHaptic();
                    setGoogleEmailInputs((prev) => [...prev, '']);
                  }}
                  style={styles.addGoogleBtn}
                >
                  <Ionicons
                    name="add-circle-outline"
                    size={14}
                    color={prodMeta.accent}
                  />
                  <Text
                    style={[styles.addGoogleText, { color: prodMeta.accent }]}
                  >
                    加谷歌号
                  </Text>
                </Pressable>
              </View>

              {archiveSavedEmails.length > 0 && (
                <View style={styles.archivePickBox}>
                  <Text style={styles.archivePickLabel}>
                    档案已有谷歌号（点击选用本次上车谷歌号，可多选，非必选）：
                  </Text>
                  <View style={styles.chipsWrap}>
                    {archiveSavedEmails.map((em) => {
                      const selected = selectedEmailsNormalized.has(
                        em.toLowerCase()
                      );
                      return (
                        <Pressable
                          key={em}
                          onPress={() => togglePickArchiveEmail(em)}
                          style={[
                            styles.pickChip,
                            selected && {
                              backgroundColor: `${prodMeta.accent}18`,
                              borderColor: prodMeta.accent,
                            },
                          ]}
                        >
                          <Ionicons
                            name={
                              selected ? 'checkmark-circle' : 'logo-google'
                            }
                            size={12}
                            color={
                              selected ? prodMeta.accent : THEME.textSecondary
                            }
                          />
                          <Text
                            style={[
                              styles.pickChipText,
                              selected && {
                                color: prodMeta.accent,
                                fontWeight: '800',
                              },
                            ]}
                          >
                            {em}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}

              <View style={styles.googleInputsStack}>
                {googleEmailInputs.map((em, idx) => (
                  <View key={idx} style={styles.googleInputRow}>
                    <Ionicons
                      name="logo-google"
                      size={13.5}
                      color={THEME.textMuted}
                    />
                    <TextInput
                      value={em}
                      onChangeText={(val) =>
                        setGoogleEmailInputs((prev) =>
                          prev.map((item, i) => (i === idx ? val : item))
                        )
                      }
                      placeholder={
                        idx === 0
                          ? '选填，如 user01@gmail.com'
                          : `第 ${idx + 1} 个谷歌邮箱`
                      }
                      placeholderTextColor={THEME.textMuted}
                      autoCapitalize="none"
                      keyboardType="email-address"
                      style={styles.googleTextInput}
                    />
                    {(googleEmailInputs.length > 1 || em.trim() !== '') && (
                      <Pressable
                        hitSlop={8}
                        onPress={() => {
                          triggerSelectionHaptic();
                          if (googleEmailInputs.length === 1) {
                            setGoogleEmailInputs(['']);
                          } else {
                            setGoogleEmailInputs((prev) =>
                              prev.filter((_, i) => i !== idx)
                            );
                          }
                        }}
                      >
                        <Ionicons
                          name="close-circle"
                          size={17}
                          color={THEME.textMuted}
                        />
                      </Pressable>
                    )}
                  </View>
                ))}
              </View>
            </View>
          </View>

          {service.type === 'flow' && (
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Flow 开通选项</Text>
              <DropdownSelect<FlowAccessMode>
                value={flowMode}
                options={flowDropdownOptions}
                menuTitle="选择该客户 Flow 开通方式"
                minMenuWidth={200}
                accentColor="#2563EB"
                onChange={setFlowMode}
              />
            </View>
          )}

          {/* 收款金额与币种 */}
          <View style={styles.fieldGroup}>
            <View style={styles.priceLabelRow}>
              <Text style={styles.label}>收款金额与币种 *</Text>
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
            <View style={styles.twoCols}>
              <View style={{ flex: 1.15 }}>
                <TextInput
                  value={priceText}
                  onChangeText={setPriceText}
                  keyboardType="decimal-pad"
                  placeholder="请输入收款金额"
                  placeholderTextColor={THEME.textMuted}
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <DropdownSelect<CurrencyCode>
                  value={currency}
                  options={currencyDropdownOptions}
                  menuTitle="选择客户收款币种"
                  minMenuWidth={210}
                  accentColor={prodMeta.accent}
                  onChange={setCurrency}
                />
              </View>
            </View>
          </View>

          {/* 时间逻辑 */}
          {boundToAccountExpiry ? (
            <View style={styles.boundExpiryBox}>
              <View style={styles.boundExpiryHeader}>
                <View style={styles.boundLeft}>
                  <Ionicons
                    name="timer-outline"
                    size={15}
                    color={svcMeta.badgeColor}
                  />
                  <Text style={styles.boundTitle}>
                    {svcMeta.name} 跟随 AI 账号到期：{account.renewalDate}
                  </Text>
                </View>
                <View
                  style={[
                    styles.boundRemainBadge,
                    { backgroundColor: accountRenewalStatus.bgColor },
                  ]}
                >
                  <Text
                    style={[
                      styles.boundRemainText,
                      { color: accountRenewalStatus.textColor },
                    ]}
                  >
                    {accountRenewalStatus.label}
                  </Text>
                </View>
              </View>

              {!hasStartDate ? (
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    setHasStartDate(true);
                    setStartDate(toDateString(new Date()));
                  }}
                  style={styles.enableStartDateBtn}
                >
                  <Ionicons
                    name="add-circle-outline"
                    size={15}
                    color={prodMeta.accent}
                  />
                  <Text
                    style={[
                      styles.enableStartDateText,
                      { color: prodMeta.accent },
                    ]}
                  >
                    填写客户订阅时间（选填，填写后显示用户已用天数）
                  </Text>
                </Pressable>
              ) : (
                <View style={styles.fieldGroup}>
                  <View style={styles.priceLabelRow}>
                    <Text style={styles.label}>
                      客户订阅时间（当前：{usedInfoPreview?.label ?? '已用 0 天'}）
                    </Text>
                    <Pressable
                      hitSlop={6}
                      onPress={() => {
                        triggerSelectionHaptic();
                        setHasStartDate(false);
                      }}
                    >
                      <Text style={styles.clearStartLink}>
                        清除(不显示已用时间)
                      </Text>
                    </Pressable>
                  </View>
                  <DatePickerField
                    value={startDate}
                    onChange={setStartDate}
                    accentColor={prodMeta.accent}
                    mode="event"
                    customBadge={
                      usedInfoPreview
                        ? {
                            label: usedInfoPreview.label,
                            textColor: prodMeta.accent,
                            bgColor: prodMeta.accentSoft,
                            borderColor: prodMeta.accentBorder,
                          }
                        : undefined
                    }
                  />
                </View>
              )}
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>
                  客户续费到期日（点击展开日历或左右微调）*
                </Text>
                <DatePickerField
                  value={renewalDate}
                  onChange={setRenewalDate}
                  accentColor={prodMeta.accent}
                />
              </View>

              {!hasStartDate ? (
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    setHasStartDate(true);
                    const linkedBill = customer?.activeLedgerEntryId
                      ? ledgerEntries.find(
                          (e) => e.id === customer.activeLedgerEntryId
                        )
                      : null;
                    setStartDate(
                      linkedBill?.date ||
                        inferInitialCycleStartDate({
                          expiryDate: renewalDate,
                          isAccountBound: false,
                        })
                    );
                  }}
                  style={styles.enableStartDateBtn}
                >
                  <Ionicons
                    name="calendar-outline"
                    size={15}
                    color={prodMeta.accent}
                  />
                  <Text
                    style={[
                      styles.enableStartDateText,
                      { color: prodMeta.accent },
                    ]}
                  >
                    指定精确上车/记账起算日期（选填，修改后同步收支账本）
                  </Text>
                </Pressable>
              ) : (
                <View style={styles.fieldGroup}>
                  <View style={styles.priceLabelRow}>
                    <Text style={styles.label}>
                      本期上车 / 记账起算日（同步收支账本）
                    </Text>
                    <Pressable
                      hitSlop={6}
                      onPress={() => {
                        triggerSelectionHaptic();
                        setHasStartDate(false);
                      }}
                    >
                      <Text style={styles.clearStartLink}>恢复默认推算</Text>
                    </Pressable>
                  </View>
                  <DatePickerField
                    value={startDate}
                    onChange={setStartDate}
                    accentColor={prodMeta.accent}
                    mode="event"
                  />
                </View>
              )}
            </View>
          )}

          {!customer && (
            <View style={styles.ledgerToggleCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.ledgerToggleTitle}>
                  同步生成当期已付收款账单（状态：服务中）
                </Text>
                <Text style={styles.ledgerToggleDesc}>
                  记账日：
                  {inferInitialCycleStartDate({
                    startDate: hasStartDate ? startDate : undefined,
                    expiryDate: boundToAccountExpiry
                      ? account.renewalDate
                      : renewalDate,
                    isAccountBound: boundToAccountExpiry,
                  })}
                  （+1月自动结转完结，提前下车在原单附退费）
                </Text>
              </View>
              <Switch
                value={recordInitialIncome}
                onValueChange={setRecordInitialIncome}
              />
            </View>
          )}

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

          <Pressable
            onPress={handlePressSave}
            style={[styles.saveBtn, { backgroundColor: prodMeta.accent }]}
          >
            <Ionicons
              name="checkmark-circle-outline"
              size={18}
              color="#FFFFFF"
            />
            <Text style={styles.saveBtnText}>
              {customer ? '保存客户信息' : '确认添加客户'}
            </Text>
          </Pressable>

          {customer && (
            <View style={styles.editBottomActions}>
              {onRequestTransfer && (
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    onClose();
                    setTimeout(() => {
                      onRequestTransfer({ account, service, customer });
                    }, 210);
                  }}
                  style={styles.transferTriggerBtn}
                >
                  <Ionicons
                    name="swap-horizontal-outline"
                    size={16}
                    color="#4F46E5"
                  />
                  <Text style={styles.transferTriggerText}>
                    平移换车（迁移至其他同产品 AI 账号 · 不重复记账）
                  </Text>
                </Pressable>
              )}

              {onRequestOffboard && (
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    onClose();
                    setTimeout(() => {
                      onRequestOffboard({ account, service, customer });
                    }, 210);
                  }}
                  style={styles.offboardTriggerBtn}
                >
                  <Ionicons name="exit-outline" size={16} color="#0F766E" />
                  <Text style={styles.offboardTriggerText}>
                    办理下车结算（正常到期 / 提前退费并记收入）
                  </Text>
                </Pressable>
              )}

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
                <Ionicons
                  name="trash-outline"
                  size={14.5}
                  color={confirmDelete ? '#FFFFFF' : THEME.danger}
                />
                <Text
                  style={[
                    styles.deleteBtnText,
                    confirmDelete && { color: '#FFFFFF' },
                  ]}
                >
                  {confirmDelete
                    ? '再次点击确认直接移除（不记入账本）'
                    : '误录直接移除（不记账）'}
                </Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      )}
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
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  headerLogo: {
    width: 20,
    height: 20,
    borderRadius: 5,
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
    gap: 12,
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
  pullToastBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  pullToastText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#065F46',
    lineHeight: 16,
  },
  liveMatchHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 11,
    paddingVertical: 8.5,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  liveMatchTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#3730A3',
  },
  liveMatchSub: {
    fontSize: 10.5,
    color: '#4338CA',
    marginTop: 1.5,
  },
  liveMatchPullBtn: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 9,
    paddingVertical: 5.5,
    borderRadius: 8,
  },
  liveMatchPullText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  identityCard: {
    backgroundColor: '#FAFBFD',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  identityCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  fieldGroup: {
    gap: 5.5,
  },
  twoCols: {
    flexDirection: 'row',
    gap: 9,
  },
  priceLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  archivePickBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 8.5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  archivePickLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  pickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4.5,
  },
  pickChipText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: THEME.textPrimary,
  },
  addGoogleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  addGoogleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  googleInputsStack: {
    gap: 7,
  },
  googleInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  googleTextInput: {
    flex: 1,
    fontSize: 13.5,
    color: THEME.textPrimary,
    paddingVertical: 1,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  rmbPreviewText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#059669',
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8.5,
    fontSize: 13.5,
    color: THEME.textPrimary,
  },
  boundExpiryBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 13,
    padding: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 9,
  },
  boundExpiryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  boundLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  boundTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  boundRemainBadge: {
    paddingHorizontal: 7.5,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  boundRemainText: {
    fontSize: 11,
    fontWeight: '800',
  },
  enableStartDateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  enableStartDateText: {
    fontSize: 12,
    fontWeight: '700',
  },
  clearStartLink: {
    fontSize: 11.5,
    fontWeight: '600',
    color: THEME.danger,
  },
  ledgerToggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F0FDF4',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  ledgerToggleTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#065F46',
  },
  ledgerToggleDesc: {
    fontSize: 11,
    color: '#047857',
    marginTop: 2,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: THEME.danger,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 13,
    paddingVertical: 13,
    marginTop: 2,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
  },
  editBottomActions: {
    gap: 8,
    marginTop: 2,
  },
  transferTriggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 10,
  },
  transferTriggerText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#4F46E5',
  },
  offboardTriggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 12,
    paddingVertical: 11,
  },
  offboardTriggerText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F766E',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#FECDD3',
    backgroundColor: '#FFF1F2',
  },
  deleteBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: THEME.danger,
  },
  // 冲突核对视图样式
  conflictHeroCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 6,
  },
  conflictHeroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  conflictHeroTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#92400E',
  },
  conflictHeroDesc: {
    fontSize: 12,
    color: '#B45309',
    lineHeight: 17.5,
  },
  conflictItemsStack: {
    gap: 10,
  },
  conflictItemCard: {
    backgroundColor: '#FAFBFD',
    borderRadius: 13,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  conflictItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  conflictTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  conflictTagAmber: {
    backgroundColor: '#FEF3C7',
  },
  conflictTagBlue: {
    backgroundColor: '#EEF2FF',
  },
  conflictTagText: {
    fontSize: 11,
    fontWeight: '800',
  },
  conflictMessageText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.textPrimary,
    lineHeight: 19,
  },
  compareBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  compareSub: {
    fontSize: 10.5,
    color: THEME.textMuted,
    fontWeight: '600',
  },
  compareOldVal: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#4F46E5',
  },
  compareNewVal: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#D97706',
    textAlign: 'right',
  },
  perItemToggleRow: {
    flexDirection: 'row',
    gap: 7,
  },
  miniDecisionBtn: {
    flex: 1,
    paddingVertical: 7.5,
    borderRadius: 8,
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  miniDecisionBtnActive: {
    backgroundColor: '#EEF2FF',
    borderColor: '#6366F1',
  },
  miniDecisionBtnReject: {
    backgroundColor: '#0F172A',
    borderColor: '#0F172A',
  },
  miniDecisionText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  miniDecisionTextActive: {
    color: '#4338CA',
    fontWeight: '800',
  },
  miniDecisionTextReject: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  decisionButtonsCol: {
    gap: 9,
    marginTop: 2,
  },
  revertPullBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F1F5F9',
    borderRadius: 13,
    paddingVertical: 12.5,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  revertPullBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  backEditLink: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  backEditLinkText: {
    fontSize: 12,
    color: THEME.textSecondary,
    textDecorationLine: 'underline',
  },
});
