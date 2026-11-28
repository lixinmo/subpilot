import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { THEME } from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import {
  AccountServiceSlot,
  AIAccount,
  CustomerArchiveRecord,
  CustomerSubscription,
} from '../types/models';
import { LocalCustomerConflict } from '../utils/customerIdentity';
import { triggerSelectionHaptic } from './AnimatedPrimitives';
import { SwipeableBottomSheet } from './SwipeableBottomSheet';

export interface CustomerConflictModalProps {
  visible: boolean;
  focusArchiveId?: string | null;
  onClose: () => void;
  onInspectServiceCustomer?: (
    account: AIAccount,
    service: AccountServiceSlot,
    customer: CustomerSubscription
  ) => void;
  onInspectArchive?: (archive: CustomerArchiveRecord) => void;
}

export const CustomerConflictModal: React.FC<CustomerConflictModalProps> = ({
  visible,
  focusArchiveId,
  onClose,
  onInspectServiceCustomer,
  onInspectArchive,
}) => {
  const {
    accounts,
    customerArchives,
    customerHistory,
    customerConflictScan,
    resolveLocalCustomerConflict,
    acceptAllUnmatchedMultiToArchive,
    applyServiceSyncSuggestions,
  } = useWorkbench();

  const totalActiveSeatCount = useMemo(
    () =>
      accounts.reduce(
        (sum, acc) =>
          sum + acc.services.reduce((s2, svc) => s2 + svc.customers.length, 0),
        0
      ),
    [accounts]
  );

  const visibleConflicts = useMemo(() => {
    if (!focusArchiveId) return customerConflictScan.conflicts;
    return customerConflictScan.conflicts.filter(
      (c) =>
        c.archiveId === focusArchiveId ||
        c.secondaryArchiveId === focusArchiveId
    );
  }, [customerConflictScan.conflicts, focusArchiveId]);

  const visibleSuggestions = useMemo(() => {
    if (!focusArchiveId) return customerConflictScan.syncSuggestions;
    return customerConflictScan.syncSuggestions.filter(
      (s) => s.archiveId === focusArchiveId
    );
  }, [customerConflictScan.syncSuggestions, focusArchiveId]);

  const unmatchedMultiCount = useMemo(
    () =>
      visibleConflicts.filter(
        (c) =>
          c.kind === 'unmatched_note' || c.kind === 'unmatched_google_email'
      ).length,
    [visibleConflicts]
  );

  const handleJumpToService = (c: LocalCustomerConflict) => {
    if (!onInspectServiceCustomer || !c.accountId || !c.serviceId || !c.customerId) {
      return;
    }
    const acc = accounts.find((a) => a.id === c.accountId);
    const svc = acc?.services.find((s) => s.id === c.serviceId);
    const cust = svc?.customers.find((cu) => cu.id === c.customerId);
    if (acc && svc && cust) {
      triggerSelectionHaptic();
      onClose();
      setTimeout(() => {
        onInspectServiceCustomer(acc, svc, cust);
      }, 210);
    }
  };

  const handleJumpToArchive = (archiveId: string) => {
    if (!onInspectArchive || !archiveId) return;
    const arch = customerArchives.find((a) => a.id === archiveId);
    if (arch) {
      triggerSelectionHaptic();
      onClose();
      setTimeout(() => {
        onInspectArchive(arch);
      }, 210);
    }
  };

  return (
    <SwipeableBottomSheet
      visible={visible}
      onClose={onClose}
      maxHeightPct="92%"
      header={
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View
              style={[
                styles.iconBox,
                visibleConflicts.length > 0 ? styles.iconWarn : styles.iconOk,
              ]}
            >
              <Ionicons
                name={
                  visibleConflicts.length > 0
                    ? 'shield-half-outline'
                    : 'shield-checkmark-outline'
                }
                size={18}
                color={visibleConflicts.length > 0 ? '#D97706' : '#059669'}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>客户资料与服务信息冲突检查</Text>
              <Text style={styles.subtitle}>
                已扫描 {customerArchives.length} 份客户档案 ·{' '}
                {totalActiveSeatCount} 项在车服务 · {customerHistory.length}{' '}
                条历史记录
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
      >
        {/* 规则说明条 */}
        <View style={styles.ruleBanner}>
          <Text style={styles.ruleText}>
            核对原则：微信号、手机号、任一谷歌号相同识别为同一人；单条强绑定（微信号/手机号）冲突或备注/谷歌号不在档案中时，请人工选择以哪边为准。
          </Text>
        </View>

        {/* 无冲突状态 */}
        {visibleConflicts.length === 0 ? (
          <View style={styles.cleanCard}>
            <Ionicons name="checkmark-circle" size={34} color="#059669" />
            <Text style={styles.cleanTitle}>未检测到任何信息冲突</Text>
            <Text style={styles.cleanDesc}>
              当前所有在车服务、历史记录与客户档案之间的微信号、手机号、备注及谷歌号均已对齐一致。
            </Text>
          </View>
        ) : (
          <>
            {unmatchedMultiCount > 1 && (
              <Pressable
                onPress={async () => {
                  triggerSelectionHaptic();
                  await acceptAllUnmatchedMultiToArchive();
                }}
                style={styles.batchMultiBtn}
              >
                <Ionicons name="layers-outline" size={15} color="#4F46E5" />
                <Text style={styles.batchMultiText}>
                  快捷操作：将 {unmatchedMultiCount}{' '}
                  项未入档的备注/谷歌号全部追加进对应客户档案
                </Text>
              </Pressable>
            )}

            <View style={styles.conflictList}>
              {visibleConflicts.map((c) => {
                const isStrong =
                  c.kind === 'strong_wechat_id' ||
                  c.kind === 'strong_phone' ||
                  c.kind === 'archive_duplicate';
                const isSingleField =
                  c.kind === 'strong_wechat_id' ||
                  c.kind === 'strong_phone' ||
                  c.kind === 'single_nickname';
                const isMultiField =
                  c.kind === 'unmatched_note' ||
                  c.kind === 'unmatched_google_email';

                return (
                  <View
                    key={c.id}
                    style={[
                      styles.conflictCard,
                      isStrong && styles.conflictCardStrong,
                    ]}
                  >
                    <View style={styles.cardTopRow}>
                      <View style={styles.titleWrap}>
                        <View
                          style={[
                            styles.kindBadge,
                            isStrong
                              ? styles.kindBadgeStrong
                              : styles.kindBadgeMulti,
                          ]}
                        >
                          <Text
                            style={[
                              styles.kindBadgeText,
                              isStrong
                                ? { color: '#B91C1C' }
                                : { color: '#B45309' },
                            ]}
                          >
                            {c.fieldLabel}
                          </Text>
                        </View>
                        <Text numberOfLines={1} style={styles.custNameText}>
                          {c.customerDisplayName}
                        </Text>
                      </View>

                      {c.archiveId ? (
                        <Pressable
                          onPress={() => handleJumpToArchive(c.archiveId)}
                          style={styles.miniLinkBtn}
                        >
                          <Text style={styles.miniLinkText}>看档案</Text>
                        </Pressable>
                      ) : null}
                    </View>

                    <Text style={styles.sourceLineText}>
                      位置：{c.sourceTitle}
                    </Text>
                    <Text style={styles.descText}>{c.description}</Text>

                    {/* 对比框 */}
                    <View style={styles.compareRow}>
                      <View style={styles.compareColArch}>
                        <Text style={styles.compareLabel}>客户档案记录</Text>
                        <Text selectable style={styles.compareValArch}>
                          {c.archiveValueText}
                        </Text>
                      </View>
                      <Ionicons
                        name="swap-horizontal"
                        size={15}
                        color={THEME.textMuted}
                      />
                      <View style={styles.compareColSvc}>
                        <Text style={styles.compareLabel}>
                          {c.kind === 'archive_duplicate'
                            ? '另一条重复档案'
                            : '服务处当前填写'}
                        </Text>
                        <Text selectable style={styles.compareValSvc}>
                          {c.serviceValueText}
                        </Text>
                      </View>
                    </View>

                    {/* 1. 单值强绑定或昵称冲突按钮组 */}
                    {isSingleField && (
                      <View style={styles.actionsStack}>
                        <View style={styles.twoBtnRow}>
                          <Pressable
                            onPress={() => {
                              triggerSelectionHaptic();
                              resolveLocalCustomerConflict(c, {
                                type: 'use_archive_single',
                              });
                            }}
                            style={styles.choiceBtnSecondary}
                          >
                            <Text style={styles.choiceBtnSecondaryText}>
                              以客户档案为准（改服务）
                            </Text>
                          </Pressable>

                          <Pressable
                            onPress={() => {
                              triggerSelectionHaptic();
                              resolveLocalCustomerConflict(c, {
                                type: 'use_service_single',
                              });
                            }}
                            style={styles.choiceBtnPrimary}
                          >
                            <Text style={styles.choiceBtnPrimaryText}>
                              以服务为准（同步更新档案）
                            </Text>
                          </Pressable>
                        </View>

                        {c.sourceKind === 'active_service' &&
                          onInspectServiceCustomer && (
                            <Pressable
                              onPress={() => handleJumpToService(c)}
                              style={styles.manualInspectLink}
                            >
                              <Ionicons
                                name="create-outline"
                                size={13}
                                color={THEME.textSecondary}
                              />
                              <Text style={styles.manualInspectText}>
                                若并非同一人（强绑定误填串联），点此单独修改该服务客户
                              </Text>
                            </Pressable>
                          )}
                      </View>
                    )}

                    {/* 2. 备注 / 谷歌号未匹配按钮组 */}
                    {isMultiField && (
                      <View style={styles.actionsStack}>
                        <Pressable
                          onPress={() => {
                            triggerSelectionHaptic();
                            resolveLocalCustomerConflict(c, {
                              type: 'add_to_archive_multi',
                            });
                          }}
                          style={styles.choiceBtnPrimary}
                        >
                          <Text style={styles.choiceBtnPrimaryText}>
                            在客户档案处新增「{c.rawServiceValue}」
                          </Text>
                        </Pressable>

                        {c.archiveOptions && c.archiveOptions.length > 0 && (
                          <View style={styles.replaceOptionsWrap}>
                            <Text style={styles.replaceHint}>
                              或属误填，将该服务改为客户档案已有项：
                            </Text>
                            <View style={styles.replaceChipsRow}>
                              {c.archiveOptions.map((opt) => (
                                <Pressable
                                  key={opt}
                                  onPress={() => {
                                    triggerSelectionHaptic();
                                    resolveLocalCustomerConflict(c, {
                                      type: 'replace_service_multi',
                                      replacementValue: opt,
                                    });
                                  }}
                                  style={styles.replaceChip}
                                >
                                  <Text style={styles.replaceChipText}>
                                    改为「{opt}」
                                  </Text>
                                </Pressable>
                              ))}
                            </View>
                          </View>
                        )}

                        <Pressable
                          onPress={() => {
                            triggerSelectionHaptic();
                            resolveLocalCustomerConflict(c, {
                              type: 'replace_service_multi',
                              replacementValue: '',
                            });
                          }}
                          style={styles.choiceBtnSecondary}
                        >
                          <Text style={styles.choiceBtnSecondaryText}>
                            取消此项（从该服务记录中清空「{c.rawServiceValue}」）
                          </Text>
                        </Pressable>
                      </View>
                    )}

                    {/* 3. 重复客户档案合并 */}
                    {c.kind === 'archive_duplicate' && (
                      <Pressable
                        onPress={() => {
                          triggerSelectionHaptic();
                          resolveLocalCustomerConflict(c, {
                            type: 'merge_duplicate_archives',
                          });
                        }}
                        style={styles.choiceBtnPrimary}
                      >
                        <Text style={styles.choiceBtnPrimaryText}>
                          合并两条档案（保留全部备注与谷歌号）
                        </Text>
                      </Pressable>
                    )}

                    {/* 4. 未建档在车服务一键建档 */}
                    {c.kind === 'unarchived_service' && (
                      <Pressable
                        onPress={() => {
                          triggerSelectionHaptic();
                          resolveLocalCustomerConflict(c, {
                            type: 'create_archive_for_service',
                          });
                        }}
                        style={styles.choiceBtnPrimary}
                      >
                        <Text style={styles.choiceBtnPrimaryText}>
                          一键为该客户建立客户档案
                        </Text>
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </View>
          </>
        )}

        {/* 可选补全提示（服务记录留空了档案中已有的昵称/微信号/手机号） */}
        {visibleSuggestions.length > 0 && (
          <View style={styles.suggestionSection}>
            <View style={styles.sugHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sugTitle}>
                  可同步补全项 ({visibleSuggestions.length})
                </Text>
                <Text style={styles.sugSub}>
                  以下在车服务已匹配老客户档案，但服务席位上留空了部分基础字段，可按需补全：
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  applyServiceSyncSuggestions();
                }}
                style={styles.sugAllBtn}
              >
                <Text style={styles.sugAllBtnText}>全部补全</Text>
              </Pressable>
            </View>

            {visibleSuggestions.map((s) => (
              <View key={s.id} style={styles.sugRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sugItemTitle}>
                    {s.customerDisplayName} · {s.serviceLabel}
                  </Text>
                  <Text style={styles.sugItemDesc}>
                    可从档案补入：{s.missingFieldsSummary}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    applyServiceSyncSuggestions(s.id);
                  }}
                  style={styles.sugOneBtn}
                >
                  <Text style={styles.sugOneBtnText}>补全</Text>
                </Pressable>
              </View>
            ))}
          </View>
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
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWarn: {
    backgroundColor: '#FEF3C7',
  },
  iconOk: {
    backgroundColor: '#ECFDF5',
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
  ruleBanner: {
    backgroundColor: '#F8FAFC',
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  ruleText: {
    fontSize: 11.5,
    color: THEME.textSecondary,
    lineHeight: 16.5,
  },
  cleanCard: {
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    borderRadius: 16,
    paddingVertical: 26,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    gap: 6,
  },
  cleanTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#065F46',
  },
  cleanDesc: {
    fontSize: 12,
    color: '#047857',
    textAlign: 'center',
    lineHeight: 17,
  },
  batchMultiBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EEF2FF',
    borderRadius: 11,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  batchMultiText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4338CA',
  },
  conflictList: {
    gap: 11,
  },
  conflictCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 8,
  },
  conflictCardStrong: {
    backgroundColor: '#FFF1F2',
    borderColor: '#FECDD3',
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  kindBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  kindBadgeStrong: {
    backgroundColor: '#FFE4E6',
  },
  kindBadgeMulti: {
    backgroundColor: '#FEF3C7',
  },
  kindBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  custNameText: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.textPrimary,
    flex: 1,
  },
  miniLinkBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  miniLinkText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  sourceLineText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  descText: {
    fontSize: 12,
    color: THEME.textPrimary,
    lineHeight: 17,
  },
  compareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.85)',
    borderRadius: 10,
    padding: 9,
  },
  compareColArch: {
    flex: 1,
    gap: 2,
  },
  compareColSvc: {
    flex: 1,
    gap: 2,
    alignItems: 'flex-end',
  },
  compareLabel: {
    fontSize: 10.5,
    color: THEME.textMuted,
    fontWeight: '600',
  },
  compareValArch: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#4F46E5',
  },
  compareValSvc: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#D97706',
    textAlign: 'right',
  },
  actionsStack: {
    gap: 7,
    marginTop: 2,
  },
  twoBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  choiceBtnPrimary: {
    flex: 1,
    backgroundColor: '#0F172A',
    borderRadius: 10,
    paddingVertical: 9.5,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceBtnPrimaryText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  choiceBtnSecondary: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingVertical: 9.5,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  choiceBtnSecondaryText: {
    color: THEME.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  manualInspectLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingTop: 2,
  },
  manualInspectText: {
    fontSize: 11,
    color: THEME.textSecondary,
    textDecorationLine: 'underline',
  },
  replaceOptionsWrap: {
    gap: 5,
  },
  replaceHint: {
    fontSize: 11,
    color: THEME.textSecondary,
    fontWeight: '600',
  },
  replaceChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  replaceChip: {
    backgroundColor: '#EEF2FF',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5.5,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  replaceChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#4338CA',
  },
  suggestionSection: {
    backgroundColor: '#FAFBFD',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
    marginTop: 4,
  },
  sugHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sugTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  sugSub: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 2,
    lineHeight: 15,
  },
  sugAllBtn: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  sugAllBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  sugRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    padding: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sugItemTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  sugItemDesc: {
    fontSize: 11,
    color: THEME.textSecondary,
    marginTop: 1.5,
  },
  sugOneBtn: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
  },
  sugOneBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#4F46E5',
  },
});
