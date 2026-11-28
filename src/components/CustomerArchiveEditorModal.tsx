import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { THEME } from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import { CustomerArchiveRecord } from '../types/models';
import {
  findMatchingArchivesByStrongKeys,
  getCustomerDisplayName,
  hasAnyCustomerIdentity,
  sanitizeGoogleEmails,
  sanitizeNotes,
} from '../utils/customerIdentity';
import { triggerSelectionHaptic } from './AnimatedPrimitives';
import { SwipeableBottomSheet } from './SwipeableBottomSheet';

export interface CustomerArchiveEditorModalProps {
  visible: boolean;
  editingArchive: CustomerArchiveRecord | null;
  /** 若从尚未建档的服务客户卡片点入，可用此初始种子建立档案 */
  seedDraft?: {
    wechatNickname?: string;
    wechatId?: string;
    phone?: string;
    notes?: string[];
    googleEmails?: string[];
  } | null;
  activeServiceCount?: number;
  onClose: () => void;
}

export const CustomerArchiveEditorModal: React.FC<
  CustomerArchiveEditorModalProps
> = ({
  visible,
  editingArchive,
  seedDraft,
  activeServiceCount = 0,
  onClose,
}) => {
  const {
    customerArchives,
    upsertCustomerArchive,
    deleteCustomerArchive,
    mergeCustomerArchives,
  } = useWorkbench();

  const [wechatNickname, setWechatNickname] = useState('');
  const [wechatId, setWechatId] = useState('');
  const [phone, setPhone] = useState('');
  const [noteInputs, setNoteInputs] = useState<string[]>(['']);
  const [googleEmailInputs, setGoogleEmailInputs] = useState<string[]>(['']);
  const [syncToServices, setSyncToServices] = useState(true);

  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [duplicateTarget, setDuplicateTarget] =
    useState<CustomerArchiveRecord | null>(null);

  useEffect(() => {
    if (!visible) return;
    setErrorMsg('');
    setConfirmDelete(false);
    setDuplicateTarget(null);
    setSyncToServices(true);

    if (editingArchive) {
      setWechatNickname(editingArchive.wechatNickname ?? '');
      setWechatId(editingArchive.wechatId ?? '');
      setPhone(editingArchive.phone ?? '');
      const nList = sanitizeNotes(editingArchive.notes);
      setNoteInputs(nList.length > 0 ? nList : ['']);
      const gList = sanitizeGoogleEmails(editingArchive.googleEmails);
      setGoogleEmailInputs(gList.length > 0 ? gList : ['']);
    } else if (seedDraft) {
      setWechatNickname(seedDraft.wechatNickname ?? '');
      setWechatId(seedDraft.wechatId ?? '');
      setPhone(seedDraft.phone ?? '');
      const nList = sanitizeNotes(seedDraft.notes);
      setNoteInputs(nList.length > 0 ? nList : ['']);
      const gList = sanitizeGoogleEmails(seedDraft.googleEmails);
      setGoogleEmailInputs(gList.length > 0 ? gList : ['']);
    } else {
      setWechatNickname('');
      setWechatId('');
      setPhone('');
      setNoteInputs(['']);
      setGoogleEmailInputs(['']);
    }
  }, [visible, editingArchive, seedDraft]);

  const handleSave = async () => {
    setErrorMsg('');
    const cleanNotes = sanitizeNotes(noteInputs);
    const cleanEmails = sanitizeGoogleEmails(googleEmailInputs);
    const cleanNick = wechatNickname.trim() || undefined;
    const cleanWx = wechatId.trim() || undefined;
    const cleanPh = phone.trim() || undefined;

    if (
      !hasAnyCustomerIdentity({
        wechatNickname: cleanNick,
        wechatId: cleanWx,
        phone: cleanPh,
        notes: cleanNotes,
        googleEmails: cleanEmails,
      })
    ) {
      setErrorMsg('请至少填写一项客户信息（微信昵称 / 微信号 / 手机号 / 备注 / 谷歌号）');
      return;
    }

    // 检查是否与另一条已有客户档案产生强绑定重叠
    const otherArchives = customerArchives.filter(
      (a) => a.id !== editingArchive?.id
    );
    const strongHits = findMatchingArchivesByStrongKeys(
      {
        wechatId: cleanWx,
        phone: cleanPh,
        googleEmails: cleanEmails,
      },
      otherArchives
    );

    if (strongHits.length > 0) {
      setDuplicateTarget(strongHits[0]);
      return;
    }

    await upsertCustomerArchive(
      {
        id: editingArchive?.id,
        wechatNickname: cleanNick,
        wechatId: cleanWx,
        phone: cleanPh,
        notes: cleanNotes,
        googleEmails: cleanEmails,
      },
      {
        syncSingleFieldsToServices: Boolean(editingArchive) && syncToServices,
      }
    );
    onClose();
  };

  const handleConfirmMergeWithDuplicate = async () => {
    if (!duplicateTarget) return;
    const cleanNotes = sanitizeNotes(noteInputs);
    const cleanEmails = sanitizeGoogleEmails(googleEmailInputs);
    const cleanNick = wechatNickname.trim() || undefined;
    const cleanWx = wechatId.trim() || undefined;
    const cleanPh = phone.trim() || undefined;

    if (editingArchive) {
      // 先更新当前档案的备注与谷歌号，再与目标档案合并
      await upsertCustomerArchive({
        id: editingArchive.id,
        wechatNickname: cleanNick,
        wechatId: cleanWx,
        phone: cleanPh,
        notes: cleanNotes,
        googleEmails: cleanEmails,
      });
      await mergeCustomerArchives(duplicateTarget.id, editingArchive.id, {
        wechatNickname: cleanNick || duplicateTarget.wechatNickname,
        wechatId: cleanWx || duplicateTarget.wechatId,
        phone: cleanPh || duplicateTarget.phone,
      });
    } else {
      // 新建档案命中老客户：直接补充合并到该老客户档案中
      await upsertCustomerArchive(
        {
          id: duplicateTarget.id,
          wechatNickname: cleanNick || duplicateTarget.wechatNickname,
          wechatId: cleanWx || duplicateTarget.wechatId,
          phone: cleanPh || duplicateTarget.phone,
          notes: sanitizeNotes([...duplicateTarget.notes, ...cleanNotes]),
          googleEmails: sanitizeGoogleEmails([
            ...duplicateTarget.googleEmails,
            ...cleanEmails,
          ]),
        },
        { syncSingleFieldsToServices: true }
      );
    }
    setDuplicateTarget(null);
    onClose();
  };

  return (
    <SwipeableBottomSheet
      visible={visible}
      onClose={onClose}
      maxHeightPct="92%"
      header={
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.iconCircle}>
              <Ionicons name="id-card-outline" size={18} color="#4F46E5" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>
                {editingArchive ? '补充 / 修改客户档案' : '新建客户档案'}
              </Text>
              <Text style={styles.subtitle}>
                微信号、手机号、任一谷歌号一致识别为同一人；备注与谷歌号支持存多条
              </Text>
            </View>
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
        {/* 1. 单值基础与强绑定信息 */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>基础与单条强绑定信息</Text>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>微信昵称（展示用，不作自动归并键）</Text>
            <TextInput
              value={wechatNickname}
              onChangeText={(v) => {
                setWechatNickname(v);
                setDuplicateTarget(null);
              }}
              placeholder="选填，如 林工"
              placeholderTextColor={THEME.textMuted}
              style={styles.input}
            />
          </View>

          <View style={styles.twoCols}>
            <View style={[styles.fieldGroup, { flex: 1 }]}>
              <View style={styles.labelWithBadge}>
                <Text style={styles.label}>微信号</Text>
                <View style={styles.strongBadge}>
                  <Text style={styles.strongBadgeText}>强绑定</Text>
                </View>
              </View>
              <TextInput
                value={wechatId}
                onChangeText={(v) => {
                  setWechatId(v);
                  setDuplicateTarget(null);
                }}
                placeholder="选填，唯一微信号"
                placeholderTextColor={THEME.textMuted}
                autoCapitalize="none"
                style={styles.input}
              />
            </View>

            <View style={[styles.fieldGroup, { flex: 1 }]}>
              <View style={styles.labelWithBadge}>
                <Text style={styles.label}>手机号</Text>
                <View style={styles.strongBadge}>
                  <Text style={styles.strongBadgeText}>强绑定</Text>
                </View>
              </View>
              <TextInput
                value={phone}
                onChangeText={(v) => {
                  setPhone(v);
                  setDuplicateTarget(null);
                }}
                placeholder="选填，唯一手机号"
                placeholderTextColor={THEME.textMuted}
                keyboardType="phone-pad"
                style={styles.input}
              />
            </View>
          </View>
        </View>

        {/* 2. 多条客户备注 */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>客户备注（可保存多条）</Text>
              <Text style={styles.sectionHint}>
                服务处拉取该客户时，可从下列备注中点选填入（非必选）
              </Text>
            </View>
            <Pressable
              hitSlop={6}
              onPress={() => {
                triggerSelectionHaptic();
                setNoteInputs((prev) => [...prev, '']);
              }}
              style={styles.addItemBtn}
            >
              <Ionicons name="add-circle-outline" size={14} color="#4F46E5" />
              <Text style={styles.addItemText}>加备注</Text>
            </Pressable>
          </View>

          <View style={styles.multiList}>
            {noteInputs.map((nt, idx) => (
              <View key={idx} style={styles.multiInputRow}>
                <Ionicons
                  name="pricetag-outline"
                  size={13.5}
                  color={THEME.textMuted}
                />
                <TextInput
                  value={nt}
                  onChangeText={(val) =>
                    setNoteInputs((prev) =>
                      prev.map((item, i) => (i === idx ? val : item))
                    )
                  }
                  placeholder={
                    idx === 0
                      ? '选填，如 闲鱼老客户 / 月底结账'
                      : `第 ${idx + 1} 条客户备注`
                  }
                  placeholderTextColor={THEME.textMuted}
                  style={styles.multiTextInput}
                />
                {(noteInputs.length > 1 || nt.trim() !== '') && (
                  <Pressable
                    hitSlop={8}
                    onPress={() => {
                      triggerSelectionHaptic();
                      if (noteInputs.length === 1) {
                        setNoteInputs(['']);
                      } else {
                        setNoteInputs((prev) =>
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

        {/* 3. 多个谷歌号 */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={{ flex: 1 }}>
              <View style={styles.labelWithBadge}>
                <Text style={styles.sectionTitle}>谷歌号（可保存多个）</Text>
                <View style={styles.strongBadge}>
                  <Text style={styles.strongBadgeText}>任一匹配即同客</Text>
                </View>
              </View>
              <Text style={styles.sectionHint}>
                服务处拉取该客户时，可按车位选用其中一个或多个谷歌号（非必选）
              </Text>
            </View>
            <Pressable
              hitSlop={6}
              onPress={() => {
                triggerSelectionHaptic();
                setGoogleEmailInputs((prev) => [...prev, '']);
              }}
              style={styles.addItemBtn}
            >
              <Ionicons name="add-circle-outline" size={14} color="#4F46E5" />
              <Text style={styles.addItemText}>加谷歌号</Text>
            </Pressable>
          </View>

          <View style={styles.multiList}>
            {googleEmailInputs.map((em, idx) => (
              <View key={idx} style={styles.multiInputRow}>
                <Ionicons
                  name="logo-google"
                  size={13.5}
                  color={THEME.textMuted}
                />
                <TextInput
                  value={em}
                  onChangeText={(val) => {
                    setGoogleEmailInputs((prev) =>
                      prev.map((item, i) => (i === idx ? val : item))
                    );
                    setDuplicateTarget(null);
                  }}
                  placeholder={
                    idx === 0
                      ? '选填，如 user01@gmail.com'
                      : `第 ${idx + 1} 个谷歌邮箱`
                  }
                  placeholderTextColor={THEME.textMuted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={styles.multiTextInput}
                />
                {(googleEmailInputs.length > 1 || em.trim() !== '') && (
                  <Pressable
                    hitSlop={8}
                    onPress={() => {
                      triggerSelectionHaptic();
                      setDuplicateTarget(null);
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

        {/* 编辑现有档案时，是否同步更新关联服务的单值字段 */}
        {editingArchive && (
          <View style={styles.syncSwitchCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.syncSwitchTitle}>
                同步更新关联服务中的昵称 / 微信号 / 手机号
              </Text>
              <Text style={styles.syncSwitchDesc}>
                开启后，修改上述单值资料会自动同步至该客户名下的在车与历史服务（不会覆盖各服务单独选用的备注和谷歌号）
              </Text>
            </View>
            <Switch
              value={syncToServices}
              onValueChange={setSyncToServices}
            />
          </View>
        )}

        {/* 强绑定命中另一条客户档案时的合并确认框 */}
        {duplicateTarget && (
          <View style={styles.dupWarningBox}>
            <View style={styles.dupHeader}>
              <Ionicons name="git-merge-outline" size={16} color="#B45309" />
              <Text style={styles.dupTitle}>
                检测到与已有客户档案「{getCustomerDisplayName(duplicateTarget)}
                」属于同一人
              </Text>
            </View>
            <Text style={styles.dupDesc}>
              您填写的微信号 / 手机号 /
              谷歌号与上述已有档案重合。是否将本次填写的资料直接归并入该客户档案？
            </Text>
            <View style={styles.dupActions}>
              <Pressable
                onPress={handleConfirmMergeWithDuplicate}
                style={styles.dupConfirmBtn}
              >
                <Text style={styles.dupConfirmText}>确认归并为同一档案</Text>
              </Pressable>
              <Pressable
                onPress={() => setDuplicateTarget(null)}
                style={styles.dupCancelBtn}
              >
                <Text style={styles.dupCancelText}>返回修改</Text>
              </Pressable>
            </View>
          </View>
        )}

        {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

        <Pressable onPress={handleSave} style={styles.saveBtn}>
          <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
          <Text style={styles.saveBtnText}>
            {editingArchive ? '保存客户档案修改' : '确认创建客户档案'}
          </Text>
        </Pressable>

        {editingArchive && activeServiceCount === 0 && (
          <Pressable
            onPress={async () => {
              triggerSelectionHaptic();
              if (!confirmDelete) {
                setConfirmDelete(true);
                return;
              }
              await deleteCustomerArchive(editingArchive.id);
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
              {confirmDelete
                ? '再次点击确认删除该客户档案'
                : '删除此客户档案（当前无在车服务）'}
            </Text>
          </Pressable>
        )}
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
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  subtitle: {
    fontSize: 11,
    color: THEME.textSecondary,
    marginTop: 2,
  },
  body: {
    paddingVertical: 14,
    gap: 12,
  },
  sectionCard: {
    backgroundColor: '#FAFBFD',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 9,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  sectionHint: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 2,
  },
  fieldGroup: {
    gap: 5,
  },
  twoCols: {
    flexDirection: 'row',
    gap: 9,
  },
  labelWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  strongBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  strongBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#4F46E5',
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
  addItemBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 3,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 4.5,
    borderRadius: 8,
  },
  addItemText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#4F46E5',
  },
  multiList: {
    gap: 7,
  },
  multiInputRow: {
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
  multiTextInput: {
    flex: 1,
    fontSize: 13.5,
    color: THEME.textPrimary,
    paddingVertical: 1,
  },
  syncSwitchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  syncSwitchTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  syncSwitchDesc: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 2,
    lineHeight: 15,
  },
  dupWarningBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 13,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 7,
  },
  dupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dupTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '800',
    color: '#92400E',
  },
  dupDesc: {
    fontSize: 12,
    color: '#B45309',
    lineHeight: 17,
  },
  dupActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  dupConfirmBtn: {
    flex: 1.2,
    backgroundColor: '#D97706',
    borderRadius: 9,
    paddingVertical: 9,
    alignItems: 'center',
  },
  dupConfirmText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  dupCancelBtn: {
    flex: 0.8,
    backgroundColor: '#FFFFFF',
    borderRadius: 9,
    paddingVertical: 9,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  dupCancelText: {
    color: '#92400E',
    fontSize: 12.5,
    fontWeight: '700',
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
    backgroundColor: '#4F46E5',
    borderRadius: 13,
    paddingVertical: 13,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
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
});
