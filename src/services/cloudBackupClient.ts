import {
  AIAccount,
  BackupSnapshotPayload,
  CloudUserSession,
} from '../types/models';

/**
 * 云端账号与备份接口约定（后续接入自建云服务器只需对齐这 4 个轻量 REST 接口）：
 *
 * 1. POST {baseUrl}/api/auth/login
 *    Body: { account: string, password: string }
 *    Resp: { userId: string, displayName: string, token: string }
 *
 * 2. POST {baseUrl}/api/auth/register
 *    Body: { account: string, password: string, displayName?: string }
 *    Resp: { userId: string, displayName: string, token: string }
 *
 * 3. PUT  {baseUrl}/api/backup/snapshot
 *    Headers: Authorization: Bearer <token>
 *    Body: BackupSnapshotPayload
 *    Resp: { syncedAt: string }
 *
 * 4. GET  {baseUrl}/api/backup/snapshot
 *    Headers: Authorization: Bearer <token>
 *    Resp: BackupSnapshotPayload
 */

function normalizeBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

export const cloudBackupClient = {
  async authenticate(params: {
    mode: 'login' | 'register';
    serverBaseUrl: string;
    account: string;
    password: string;
    displayName?: string;
  }): Promise<CloudUserSession> {
    const base = normalizeBaseUrl(params.serverBaseUrl);

    // 若暂未填写云服务器地址，支持先以“云端账号预登录态”保存凭证结构，方便后续填入服务器地址即刻打通
    if (!base) {
      return {
        userId: `local_preview_${params.account.trim().toLowerCase()}`,
        emailOrUsername: params.account.trim(),
        displayName: params.displayName?.trim() || params.account.trim().split('@')[0],
        token: 'pending_server_binding_token',
      };
    }

    const endpoint =
      params.mode === 'register'
        ? `${base}/api/auth/register`
        : `${base}/api/auth/login`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        account: params.account.trim(),
        password: params.password,
        displayName: params.displayName?.trim(),
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(errText || `认证请求失败 (HTTP ${response.status})`);
    }

    const data = await response.json();
    return {
      userId: String(data.userId ?? params.account.trim()),
      emailOrUsername: params.account.trim(),
      displayName: String(data.displayName ?? params.account.trim()),
      token: String(data.token ?? ''),
      lastSyncedAt: data.lastSyncedAt,
    };
  },

  async pushSnapshot(params: {
    serverBaseUrl: string;
    session: CloudUserSession;
    accounts: AIAccount[];
  }): Promise<{ syncedAt: string }> {
    const base = normalizeBaseUrl(params.serverBaseUrl);
    if (!base) {
      throw new Error('请先填写云服务器 API 地址后再执行云端上传（当前数据已安全保存在本地）');
    }

    const payload: BackupSnapshotPayload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      accounts: params.accounts,
    };

    const response = await fetch(`${base}/api/backup/snapshot`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.session.token}`,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(errText || `上传备份失败 (HTTP ${response.status})`);
    }

    const data = await response.json().catch(() => ({}));
    return {
      syncedAt: data.syncedAt || payload.exportedAt,
    };
  },

  async pullSnapshot(params: {
    serverBaseUrl: string;
    session: CloudUserSession;
  }): Promise<BackupSnapshotPayload> {
    const base = normalizeBaseUrl(params.serverBaseUrl);
    if (!base) {
      throw new Error('请先填写云服务器 API 地址后再拉取云端备份');
    }

    const response = await fetch(`${base}/api/backup/snapshot`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${params.session.token}`,
      },
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(errText || `拉取云端备份失败 (HTTP ${response.status})`);
    }

    const data = (await response.json()) as BackupSnapshotPayload;
    if (!data || !Array.isArray(data.accounts)) {
      throw new Error('云端返回的数据格式不匹配');
    }
    return data;
  },
};
