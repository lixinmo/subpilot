import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { PLATFORM_CATALOG, THEME } from '../constants/catalog';
import { useWorkbench } from '../state/useWorkbenchStore';
import { PaymentPlatform } from '../types/models';
import { triggerSelectionHaptic } from './AnimatedPrimitives';
import { SwipeableBottomSheet } from './SwipeableBottomSheet';

export interface PlatformDeleteTarget {
  platformType: PaymentPlatform;
  platformAccount: string;
  accountCount: number;
}

interface PlatformDeleteModalProps {
  target: PlatformDeleteTarget | null;
  onClose: () => void;
  onDeleted?: (deletedTarget: PlatformDeleteTarget) => void;
}

export const PlatformDeleteModal: React.FC<PlatformDeleteModalProps> = ({
  target,
  onClose,
  onDeleted,
}) => {
  const { deletePlatformAccount } = useWorkbench();

  if (!target) return null;

  const pm = PLATFORM_CATALOG[target.platformType];

  const handleConfirm = async (mode: 'delete_accounts' | 'unbind_only') => {
    triggerSelectionHaptic();
    await deletePlatformAccount(
      target.platformType,
      target.platformAccount,
      mode
    );
    onDeleted?.(target);
    onClose();
  };

  return (
    <SwipeableBottomSheet
      visible={Boolean(target)}
      onClose={onClose}
      maxHeightPct="72%"
      header={
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <Ionicons name="trash-outline" size={19} color={THEME.danger} />
            <Text style={styles.title}>删除充值平台账号</Text>
          </View>
          <Pressable onPress={onClose} hitSlop={8}>
            <Ionicons name="close-circle" size={24} color={THEME.textMuted} />
          </Pressable>
        </View>
      }
    >
      <View style={styles.body}>
        <View
          style={[
            styles.platCard,
            { backgroundColor: pm.bg, borderColor: pm.border },
          ]}
        >
          <Image source={pm.logo} style={styles.platLogo} resizeMode="contain" />
          <View style={{ flex: 1 }}>
            <Text style={[styles.platTypeLabel, { color: pm.tint }]}>
              {pm.label}
            </Text>
            <Text style={styles.platAccText}>{target.platformAccount}</Text>
          </View>
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>
              关联 {target.accountCount} 号
            </Text>
          </View>
        </View>

        {target.accountCount > 0 ? (
          <>
            <Text style={styles.descText}>
              该平台账号下当前挂载有{' '}
              <Text style={styles.boldText}>{target.accountCount} 个 AI 账号</Text>
              。请选择删除方式：
            </Text>

            <Pressable
              onPress={() => handleConfirm('delete_accounts')}
              style={styles.dangerPrimaryBtn}
            >
              <Ionicons name="trash" size={16} color="#FFFFFF" />
              <Text style={styles.dangerPrimaryText}>
                连同下属 {target.accountCount} 个 AI 账号一并彻底删除
              </Text>
            </Pressable>

            <Pressable
              onPress={() => handleConfirm('unbind_only')}
              style={styles.unbindSecondaryBtn}
            >
              <Ionicons
                name="unlink-outline"
                size={16}
                color={THEME.textPrimary}
              />
              <Text style={styles.unbindSecondaryText}>
                仅删除此平台号（保留下属 {target.accountCount} 个 AI 账号）
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.descText}>
              该平台账号当前未绑定任何 AI 订阅账号，删除后将从下拉列表与平台筛选中彻底移除。
            </Text>
            <Pressable
              onPress={() => handleConfirm('unbind_only')}
              style={styles.dangerPrimaryBtn}
            >
              <Ionicons name="trash" size={16} color="#FFFFFF" />
              <Text style={styles.dangerPrimaryText}>确认删除此平台账号</Text>
            </Pressable>
          </>
        )}

        <Pressable onPress={onClose} style={styles.cancelBtn}>
          <Text style={styles.cancelBtnText}>取消</Text>
        </Pressable>
      </View>
    </SwipeableBottomSheet>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  body: {
    paddingTop: 14,
    paddingBottom: 6,
    gap: 12,
  },
  platCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 13,
    borderWidth: 1,
  },
  platLogo: {
    width: 24,
    height: 24,
    borderRadius: 6,
  },
  platTypeLabel: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  platAccText: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.textPrimary,
    marginTop: 1,
  },
  countBadge: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  countBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  descText: {
    fontSize: 13,
    color: THEME.textSecondary,
    lineHeight: 19,
  },
  boldText: {
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  dangerPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: THEME.danger,
    borderRadius: 13,
    paddingVertical: 13,
  },
  dangerPrimaryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  unbindSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 13,
    paddingVertical: 12,
  },
  unbindSecondaryText: {
    color: THEME.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
  },
  cancelBtn: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.textMuted,
  },
});
