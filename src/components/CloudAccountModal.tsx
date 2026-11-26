import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import { triggerSelectionHaptic } from './AnimatedPrimitives';

interface CloudAccountModalProps {
  visible: boolean;
  onClose: () => void;
}

export const CloudAccountModal: React.FC<CloudAccountModalProps> = ({
  visible,
  onClose,
}) => {
  const {
    cloudSession,
    cloudConfig,
    syncBusy,
    loginOrRegisterCloud,
    logoutCloud,
    updateCloudConfig,
    pushCloudBackup,
    pullCloudBackup,
    resetDemoData,
  } = useWorkbench();

  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [accountInput, setAccountInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [serverUrlInput, setServerUrlInput] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'info' | 'error' | 'success';
    text: string;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setServerUrlInput(cloudConfig.serverBaseUrl);
    setFeedback(null);
    setConfirmReset(false);
  }, [visible, cloudConfig.serverBaseUrl]);

  const handleAuth = async () => {
    if (!accountInput.trim() || !passwordInput.trim()) {
      setFeedback({ type: 'error', text: '请输入账号和密码' });
      return;
    }
    try {
      await loginOrRegisterCloud({
        mode: authMode,
        serverBaseUrl: serverUrlInput,
        account: accountInput,
        password: passwordInput,
        displayName: displayNameInput,
      });
      setPasswordInput('');
      setFeedback({
        type: 'success',
        text: serverUrlInput.trim()
          ? '已登录并绑定云服务器地址'
          : '已登录账号（待填入云服务器地址后即可打通远程备份）',
      });
    } catch (e: unknown) {
      setFeedback({
        type: 'error',
        text: e instanceof Error ? e.message : '登录请求失败',
      });
    }
  };

  const handleSaveServerUrl = async () => {
    await updateCloudConfig({
      ...cloudConfig,
      serverBaseUrl: serverUrlInput.trim(),
    });
    setFeedback({ type: 'success', text: '云服务器配置已保存' });
  };

  const handlePush = async () => {
    try {
      await updateCloudConfig({
        ...cloudConfig,
        serverBaseUrl: serverUrlInput.trim(),
      });
      const syncedAt = await pushCloudBackup();
      setFeedback({
        type: 'success',
        text: `云端备份上传成功 (${syncedAt.slice(0, 19).replace('T', ' ')})`,
      });
    } catch (e: unknown) {
      setFeedback({
        type: 'error',
        text: e instanceof Error ? e.message : '上传云端备份失败',
      });
    }
  };

  const handlePull = async () => {
    try {
      await updateCloudConfig({
        ...cloudConfig,
        serverBaseUrl: serverUrlInput.trim(),
      });
      await pullCloudBackup();
      setFeedback({ type: 'success', text: '已从云端拉取最新备份并更新本地数据' });
    } catch (e: unknown) {
      setFeedback({
        type: 'error',
        text: e instanceof Error ? e.message : '拉取云端备份失败',
      });
    }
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
              <Text style={styles.title}>账号与云端备份</Text>
              <Text style={styles.subtitle}>
                不登录默认使用本机离线存储；登录后走账号 + 云服务器同步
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
            {!cloudSession ? (
              <>
                <View style={styles.modeBannerLocal}>
                  <Ionicons
                    name="phone-portrait-outline"
                    size={18}
                    color="#0F172A"
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modeBannerTitle}>
                      当前：纯本地存储模式（免登录）
                    </Text>
                    <Text style={styles.modeBannerDesc}>
                      所有账号与客户变更实时保存在设备本地，无需联网即可完整使用。
                    </Text>
                  </View>
                </View>

                <View style={styles.modeTabs}>
                  {(['login', 'register'] as const).map((m) => {
                    const active = authMode === m;
                    return (
                      <Pressable
                        key={m}
                        onPress={() => {
                          triggerSelectionHaptic();
                          setAuthMode(m);
                        }}
                        style={[
                          styles.modeTabBtn,
                          active && styles.modeTabBtnActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.modeTabText,
                            active && styles.modeTabTextActive,
                          ]}
                        >
                          {m === 'login' ? '登录云备份账号' : '注册新账号'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>账号（邮箱 / 用户名）</Text>
                  <TextInput
                    value={accountInput}
                    onChangeText={setAccountInput}
                    placeholder="如 admin@yourdomain.com"
                    placeholderTextColor={THEME.textMuted}
                    autoCapitalize="none"
                    style={styles.input}
                  />
                </View>

                {authMode === 'register' && (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.label}>显示昵称（选填）</Text>
                    <TextInput
                      value={displayNameInput}
                      onChangeText={setDisplayNameInput}
                      placeholder="如 店长主号"
                      placeholderTextColor={THEME.textMuted}
                      style={styles.input}
                    />
                  </View>
                )}

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>密码</Text>
                  <TextInput
                    value={passwordInput}
                    onChangeText={setPasswordInput}
                    placeholder="输入登录密码"
                    placeholderTextColor={THEME.textMuted}
                    secureTextEntry
                    style={styles.input}
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>
                    自建云服务器地址（可后续打通再填）
                  </Text>
                  <TextInput
                    value={serverUrlInput}
                    onChangeText={setServerUrlInput}
                    placeholder="例如 https://backup.yourserver.com"
                    placeholderTextColor={THEME.textMuted}
                    autoCapitalize="none"
                    style={styles.input}
                  />
                </View>

                <Pressable
                  disabled={syncBusy}
                  onPress={handleAuth}
                  style={styles.primaryBtn}
                >
                  <Text style={styles.primaryBtnText}>
                    {syncBusy
                      ? '正在连接...'
                      : authMode === 'login'
                      ? '登录并开启云备份通道'
                      : '注册并登录'}
                  </Text>
                </Pressable>
              </>
            ) : (
              <>
                <View style={styles.loggedCard}>
                  <View style={styles.avatarCircle}>
                    <Ionicons name="cloud-done" size={20} color="#4F46E5" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.loggedName}>
                      {cloudSession.displayName} ({cloudSession.emailOrUsername})
                    </Text>
                    <Text style={styles.loggedSub}>
                      {cloudSession.lastSyncedAt
                        ? `上次云同步: ${cloudSession.lastSyncedAt
                            .slice(0, 19)
                            .replace('T', ' ')}`
                        : '本地已就绪 · 配置云服务器地址即可双向备份'}
                    </Text>
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>云服务器 API 地址</Text>
                  <View style={styles.urlRow}>
                    <TextInput
                      value={serverUrlInput}
                      onChangeText={setServerUrlInput}
                      placeholder="https://backup.yourserver.com"
                      placeholderTextColor={THEME.textMuted}
                      autoCapitalize="none"
                      style={[styles.input, { flex: 1 }]}
                    />
                    <Pressable
                      onPress={handleSaveServerUrl}
                      style={styles.saveUrlBtn}
                    >
                      <Text style={styles.saveUrlBtnText}>保存</Text>
                    </Pressable>
                  </View>
                </View>

                <View style={styles.switchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.switchTitle}>数据修改后自动云备份</Text>
                    <Text style={styles.switchDesc}>
                      开启后每次增删改本地数据时静默推送快照到云服务器
                    </Text>
                  </View>
                  <Switch
                    value={cloudConfig.autoSyncOnChange}
                    onValueChange={(val) =>
                      updateCloudConfig({
                        ...cloudConfig,
                        serverBaseUrl: serverUrlInput.trim(),
                        autoSyncOnChange: val,
                      })
                    }
                  />
                </View>

                <View style={styles.syncActionsRow}>
                  <Pressable
                    disabled={syncBusy}
                    onPress={handlePush}
                    style={styles.syncPrimaryBtn}
                  >
                    <Ionicons
                      name="cloud-upload-outline"
                      size={16}
                      color="#FFFFFF"
                    />
                    <Text style={styles.syncPrimaryText}>上传备份至云端</Text>
                  </Pressable>

                  <Pressable
                    disabled={syncBusy}
                    onPress={handlePull}
                    style={styles.syncSecondaryBtn}
                  >
                    <Ionicons
                      name="cloud-download-outline"
                      size={16}
                      color={THEME.textPrimary}
                    />
                    <Text style={styles.syncSecondaryText}>从云端恢复</Text>
                  </Pressable>
                </View>

                <Pressable
                  onPress={async () => {
                    triggerSelectionHaptic();
                    await logoutCloud();
                    setFeedback({
                      type: 'info',
                      text: '已退出账号，当前继续使用本机本地存储',
                    });
                  }}
                  style={styles.logoutBtn}
                >
                  <Text style={styles.logoutBtnText}>
                    退出账号（保留本地数据）
                  </Text>
                </Pressable>
              </>
            )}

            {feedback && (
              <View
                style={[
                  styles.feedbackBox,
                  feedback.type === 'error'
                    ? { backgroundColor: THEME.dangerSoft }
                    : feedback.type === 'success'
                    ? { backgroundColor: THEME.successSoft }
                    : { backgroundColor: '#F1F5F9' },
                ]}
              >
                <Text
                  style={[
                    styles.feedbackText,
                    feedback.type === 'error'
                      ? { color: THEME.danger }
                      : feedback.type === 'success'
                      ? { color: THEME.success }
                      : { color: THEME.textSecondary },
                  ]}
                >
                  {feedback.text}
                </Text>
              </View>
            )}

            {/* 底部辅助：重置演示数据 */}
            <View style={styles.footerDivider} />
            <Pressable
              onPress={async () => {
                triggerSelectionHaptic();
                if (!confirmReset) {
                  setConfirmReset(true);
                  return;
                }
                await resetDemoData();
                setConfirmReset(false);
                setFeedback({
                  type: 'info',
                  text: '已恢复初始示例账号与客户数据',
                });
              }}
              style={styles.resetDemoBtn}
            >
              <Text style={styles.resetDemoText}>
                {confirmReset
                  ? '再次点击确认重置为初始示例数据'
                  : '恢复初始演示数据（调试用）'}
              </Text>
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
    fontSize: 11.5,
    color: THEME.textSecondary,
    marginTop: 2,
  },
  body: {
    paddingVertical: 14,
    gap: 13,
  },
  modeBannerLocal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modeBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  modeBannerDesc: {
    fontSize: 11.5,
    color: THEME.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 11,
    padding: 3,
  },
  modeTabBtn: {
    flex: 1,
    paddingVertical: 7.5,
    alignItems: 'center',
    borderRadius: 9,
  },
  modeTabBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  modeTabText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  modeTabTextActive: {
    color: THEME.textPrimary,
    fontWeight: '700',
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
  primaryBtn: {
    backgroundColor: '#4F46E5',
    borderRadius: 13,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
  },
  loggedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: '#EEF2FF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loggedName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1E1B4B',
  },
  loggedSub: {
    fontSize: 11.5,
    color: '#4338CA',
    marginTop: 2,
  },
  urlRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  saveUrlBtn: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 11,
  },
  saveUrlBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  switchTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  switchDesc: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 2,
  },
  syncActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  syncPrimaryBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#4F46E5',
    paddingVertical: 12,
    borderRadius: 12,
  },
  syncPrimaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  syncSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F1F5F9',
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  syncSecondaryText: {
    color: THEME.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  logoutBtn: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  logoutBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: THEME.danger,
  },
  feedbackBox: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  feedbackText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  footerDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginTop: 4,
  },
  resetDemoBtn: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  resetDemoText: {
    fontSize: 12,
    color: THEME.textMuted,
    fontWeight: '600',
  },
});
