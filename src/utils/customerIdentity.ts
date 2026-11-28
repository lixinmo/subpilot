import {
  AccountServiceSlot,
  AIAccount,
  CurrencyCode,
  CustomerArchiveRecord,
  CustomerHistoryRecord,
  CustomerIdentityFields,
  CustomerSubscription,
  LedgerEntry,
} from '../types/models';
import {
  generateId,
  getEffectiveCustomerRenewalDate,
  getRenewalStatus,
} from './formatters';

export function sanitizeGoogleEmails(raw?: string[] | string): string[] {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const parts = item.split(/[,;，；\s\n]+/);
    for (const p of parts) {
      const clean = p.trim();
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        result.push(clean);
      }
    }
  }
  return result;
}

/**
 * 清洗并去重多条客户备注（保留单条备注内的空格与标点，不做分词拆分）
 */
export function sanitizeNotes(raw?: string[] | string): string[] {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      result.push(clean);
    }
  }
  return result;
}

export function normalizeWechatId(raw?: string): string {
  return raw?.trim().toLowerCase() ?? '';
}

export function normalizePhone(raw?: string): string {
  if (!raw) return '';
  return raw.trim().replace(/[\s-]/g, '').toLowerCase();
}

/**
 * 获取客户首选展示名称（所有字段均非必填，按优先级优雅回退）
 */
export function getCustomerDisplayName(
  info: Partial<
    CustomerIdentityFields & { name?: string; notes?: string[] }
  >
): string {
  const nick = info.wechatNickname?.trim();
  if (nick) return nick;
  const wx = info.wechatId?.trim();
  if (wx) return wx;
  const note = info.note?.trim() || sanitizeNotes(info.notes)[0];
  if (note) return note;
  const phone = info.phone?.trim();
  if (phone) return phone;
  const gEmails = sanitizeGoogleEmails(info.googleEmails);
  if (gEmails.length > 0) return gEmails[0];
  const legacyName = info.name?.trim();
  if (legacyName && legacyName !== '未命名客户') return legacyName;
  return '未命名客户';
}

/**
 * 构建客户次级标识摘要（在列表行中紧凑展示微信号/手机号/谷歌号/备注）
 */
export function getCustomerIdentitySummary(
  info: Partial<CustomerIdentityFields & { name?: string }>
): string {
  const primary = getCustomerDisplayName(info);
  const parts: string[] = [];

  const wx = info.wechatId?.trim();
  if (wx && wx !== primary) {
    parts.push(`微:${wx}`);
  }
  const phone = info.phone?.trim();
  if (phone && phone !== primary) {
    parts.push(phone);
  }
  const gEmails = sanitizeGoogleEmails(info.googleEmails);
  if (gEmails.length > 0) {
    if (gEmails.length === 1 && gEmails[0] !== primary) {
      parts.push(gEmails[0]);
    } else if (gEmails.length > 1) {
      parts.push(`${gEmails[0]} 等${gEmails.length}个谷歌号`);
    }
  }
  const note = info.note?.trim();
  if (note && note !== primary) {
    parts.push(note);
  }

  return parts.join(' · ');
}

/**
 * 提取强绑定信息键（仅限：微信号、手机号、以及任一谷歌号）
 * 规则：
 * - 微信号一致、手机号一致、或谷歌号中只要有一个号一致，即被识别为同一个人
 * - 微信昵称与备注绝不作为自动归并键
 */
export function extractStrongBindingKeys(
  info?: {
    wechatId?: string;
    phone?: string;
    googleEmails?: string[];
  } | null
): string[] {
  if (!info) return [];
  const keys: string[] = [];

  const wx = normalizeWechatId(info.wechatId);
  if (wx) keys.push(`wx:${wx}`);

  const ph = normalizePhone(info.phone);
  if (ph) keys.push(`ph:${ph}`);

  const emails = sanitizeGoogleEmails(info.googleEmails);
  for (const em of emails) {
    keys.push(`gg:${em.toLowerCase()}`);
  }

  return keys;
}

/** 保持旧导出别名兼容，内部严格使用强绑定键 */
export const extractCustomerMergeKeys = extractStrongBindingKeys;

export function hasAnyCustomerIdentity(
  info?: Partial<
    CustomerIdentityFields & { notes?: string[] }
  > | null
): boolean {
  if (!info) return false;
  if (info.wechatNickname?.trim()) return true;
  if (info.wechatId?.trim()) return true;
  if (info.phone?.trim()) return true;
  if (info.note?.trim()) return true;
  if (sanitizeNotes(info.notes).length > 0) return true;
  if (sanitizeGoogleEmails(info.googleEmails).length > 0) return true;
  return false;
}

class UnionFind {
  private parent: number[];

  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, i) => i);
  }

  find(x: number): number {
    let root = x;
    while (this.parent[root] !== root) {
      root = this.parent[root];
    }
    let curr = x;
    while (curr !== root) {
      const next = this.parent[curr];
      this.parent[curr] = root;
      curr = next;
    }
    return root;
  }

  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) {
      this.parent[rb] = ra;
    }
  }
}

/**
 * 首次升级本地数据时，基于现有（在车服务 + 下车历史 + 账本快照）无损引导生成初始客户档案库：
 * - 严格按强绑定信息（微信号、手机号、任一谷歌号）归并同一人
 * - 单值字段取首条非空记录，备注与谷歌号取该客户首条有效记录，
 *   以便若多条本地服务记录间存在微信号/手机号冲突或不同备注/谷歌号，可由「冲突检查」清晰提示人工确认！
 */
export function bootstrapCustomerArchivesFromExistingData(params: {
  accounts: AIAccount[];
  customerHistory: CustomerHistoryRecord[];
  ledgerEntries: LedgerEntry[];
}): CustomerArchiveRecord[] {
  interface SeedSource {
    cid?: string;
    wechatNickname?: string;
    wechatId?: string;
    phone?: string;
    note?: string;
    googleEmails: string[];
    createdAt: string;
  }

  const nowIso = new Date().toISOString();
  const sources: SeedSource[] = [];

  for (const acc of params.accounts) {
    for (const svc of acc.services) {
      for (const cust of svc.customers) {
        if (!hasAnyCustomerIdentity(cust)) continue;
        sources.push({
          cid: cust.id,
          wechatNickname: cust.wechatNickname?.trim() || undefined,
          wechatId: cust.wechatId?.trim() || undefined,
          phone: cust.phone?.trim() || undefined,
          note: cust.note?.trim() || undefined,
          googleEmails: sanitizeGoogleEmails(cust.googleEmails),
          createdAt: acc.createdAt || nowIso,
        });
      }
    }
  }

  for (const rec of params.customerHistory) {
    if (!hasAnyCustomerIdentity(rec)) continue;
    sources.push({
      cid: rec.originalCustomerId || rec.id,
      wechatNickname: rec.wechatNickname?.trim() || undefined,
      wechatId: rec.wechatId?.trim() || undefined,
      phone: rec.phone?.trim() || undefined,
      note: rec.note?.trim() || undefined,
      googleEmails: sanitizeGoogleEmails(rec.googleEmails),
      createdAt: rec.createdAt || nowIso,
    });
  }

  for (const entry of params.ledgerEntries) {
    if (
      entry.type === 'income' &&
      entry.customerSnapshot &&
      hasAnyCustomerIdentity(entry.customerSnapshot)
    ) {
      sources.push({
        cid: entry.customerId,
        wechatNickname:
          entry.customerSnapshot.wechatNickname?.trim() || undefined,
        wechatId: entry.customerSnapshot.wechatId?.trim() || undefined,
        phone: entry.customerSnapshot.phone?.trim() || undefined,
        note: entry.customerSnapshot.note?.trim() || undefined,
        googleEmails: sanitizeGoogleEmails(
          entry.customerSnapshot.googleEmails
        ),
        createdAt: entry.createdAt || nowIso,
      });
    }
  }

  if (sources.length === 0) return [];

  const uf = new UnionFind(sources.length);
  const keyMap = new Map<string, number>();

  sources.forEach((src, idx) => {
    const keys: string[] = [];
    if (src.cid) keys.push(`cid:${src.cid}`);
    keys.push(...extractStrongBindingKeys(src));
    for (const k of keys) {
      const prev = keyMap.get(k);
      if (prev !== undefined) {
        uf.union(prev, idx);
      } else {
        keyMap.set(k, idx);
      }
    }
  });

  const groups = new Map<number, SeedSource[]>();
  sources.forEach((src, idx) => {
    const r = uf.find(idx);
    const list = groups.get(r) ?? [];
    list.push(src);
    groups.set(r, list);
  });

  const archives: CustomerArchiveRecord[] = [];
  for (const group of groups.values()) {
    const wechatNickname = group.find((g) => g.wechatNickname)?.wechatNickname;
    const wechatId = group.find((g) => g.wechatId)?.wechatId;
    const phone = group.find((g) => g.phone)?.phone;
    const firstWithNote = group.find((g) => g.note);
    const firstWithEmails = group.find((g) => g.googleEmails.length > 0);

    archives.push({
      id: generateId('arch'),
      wechatNickname,
      wechatId,
      phone,
      notes: firstWithNote?.note ? [firstWithNote.note] : [],
      googleEmails: firstWithEmails ? [...firstWithEmails.googleEmails] : [],
      createdAt: group[0]?.createdAt || nowIso,
      updatedAt: nowIso,
    });
  }

  return archives;
}

/**
 * 在统计口径中按「强绑定信息（微信号/手机号/任一谷歌号）或明确关联档案一致视为同一客户」统计去重客户数
 */
export function countMergedCustomersForStats(
  items: {
    customer: CustomerSubscription;
    service: AccountServiceSlot;
    account: AIAccount;
  }[]
): {
  uniqueCustomerCount: number;
  uniqueUrgentCustomerCount: number;
  subscriptionCount: number;
} {
  if (items.length === 0) {
    return {
      uniqueCustomerCount: 0,
      uniqueUrgentCustomerCount: 0,
      subscriptionCount: 0,
    };
  }

  const uf = new UnionFind(items.length);
  const keyToIndex = new Map<string, number>();

  items.forEach((item, idx) => {
    const keys = [
      `cid:${item.customer.id}`,
      ...(item.customer.archiveId ? [`aid:${item.customer.archiveId}`] : []),
      ...extractStrongBindingKeys(item.customer),
    ];
    for (const k of keys) {
      const prev = keyToIndex.get(k);
      if (prev !== undefined) {
        uf.union(prev, idx);
      } else {
        keyToIndex.set(k, idx);
      }
    }
  });

  const groups = new Map<number, { hasUrgent: boolean }>();
  items.forEach((item, idx) => {
    const root = uf.find(idx);
    const effDate = getEffectiveCustomerRenewalDate(
      item.customer,
      item.service.type,
      item.account.renewalDate
    );
    const urgent = getRenewalStatus(effDate).isUrgent;
    const prev = groups.get(root);
    if (prev) {
      if (urgent) prev.hasUrgent = true;
    } else {
      groups.set(root, { hasUrgent: urgent });
    }
  });

  let uniqueUrgent = 0;
  for (const g of groups.values()) {
    if (g.hasUrgent) uniqueUrgent += 1;
  }

  return {
    uniqueCustomerCount: groups.size,
    uniqueUrgentCustomerCount: uniqueUrgent,
    subscriptionCount: items.length,
  };
}

export interface ActiveCustomerServiceRef {
  customer: CustomerSubscription;
  service: AccountServiceSlot;
  account: AIAccount;
  effectiveExpiryDate: string;
  isUrgent: boolean;
}

export interface UnifiedCustomerProfile {
  profileId: string;
  /** 对应的持久化客户档案主记录（若尚未建档则为 null） */
  archive: CustomerArchiveRecord | null;
  displayName: string;
  wechatNicknames: string[];
  wechatIds: string[];
  phones: string[];
  notes: string[];
  googleEmails: string[];

  activeServices: ActiveCustomerServiceRef[];
  historyServices: CustomerHistoryRecord[];
  ledgerEntries: LedgerEntry[];

  settledPayments: { price: number; currency: CurrencyCode }[];
  activePayments: { price: number; currency: CurrencyCode }[];
  totalPayments: { price: number; currency: CurrencyCode }[];
  urgentServices: ActiveCustomerServiceRef[];
  pendingRenewalPayments: { price: number; currency: CurrencyCode }[];

  nearestActiveExpiryDate: string | null;
  lastServiceExpiryDate: string | null;
  earliestRecordDate: string | null;
  searchIndexText: string;
}

function pushUniqueCaseInsensitive(target: string[], val?: string): void {
  const clean = val?.trim();
  if (!clean) return;
  const lower = clean.toLowerCase();
  if (!target.some((x) => x.toLowerCase() === lower)) {
    target.push(clean);
  }
}

/**
 * 聚合全站「持久化客户档案 + 在车服务 + 下车历史服务 + 账本客户付款流水」，构建统一客户视图
 */
export function buildUnifiedCustomerProfiles(params: {
  customerArchives?: CustomerArchiveRecord[];
  accounts: AIAccount[];
  customerHistory: CustomerHistoryRecord[];
  ledgerEntries: LedgerEntry[];
}): UnifiedCustomerProfile[] {
  type RawNode =
    | { kind: 'archive'; archive: CustomerArchiveRecord }
    | { kind: 'active'; ref: ActiveCustomerServiceRef }
    | { kind: 'history'; record: CustomerHistoryRecord }
    | { kind: 'ledger'; entry: LedgerEntry };

  const nodes: RawNode[] = [];

  for (const arch of params.customerArchives ?? []) {
    nodes.push({ kind: 'archive', archive: arch });
  }

  for (const acc of params.accounts) {
    for (const svc of acc.services) {
      for (const cust of svc.customers) {
        const effDate = getEffectiveCustomerRenewalDate(
          cust,
          svc.type,
          acc.renewalDate
        );
        nodes.push({
          kind: 'active',
          ref: {
            customer: cust,
            service: svc,
            account: acc,
            effectiveExpiryDate: effDate,
            isUrgent: getRenewalStatus(effDate).isUrgent,
          },
        });
      }
    }
  }

  for (const rec of params.customerHistory) {
    nodes.push({ kind: 'history', record: rec });
  }

  for (const entry of params.ledgerEntries) {
    if (
      entry.type === 'income' &&
      (entry.customerId || entry.archiveId || entry.customerSnapshot)
    ) {
      nodes.push({ kind: 'ledger', entry });
    }
  }

  if (nodes.length === 0) return [];

  const uf = new UnionFind(nodes.length);
  const keyToNodeIdx = new Map<string, number>();

  nodes.forEach((node, idx) => {
    const keys: string[] = [];
    if (node.kind === 'archive') {
      keys.push(`aid:${node.archive.id}`);
      keys.push(...extractStrongBindingKeys(node.archive));
    } else if (node.kind === 'active') {
      keys.push(`cid:${node.ref.customer.id}`);
      if (node.ref.customer.archiveId) {
        keys.push(`aid:${node.ref.customer.archiveId}`);
      }
      keys.push(...extractStrongBindingKeys(node.ref.customer));
    } else if (node.kind === 'history') {
      if (node.record.originalCustomerId) {
        keys.push(`cid:${node.record.originalCustomerId}`);
      }
      if (node.record.archiveId) {
        keys.push(`aid:${node.record.archiveId}`);
      }
      keys.push(...extractStrongBindingKeys(node.record));
    } else {
      if (node.entry.customerId) {
        keys.push(`cid:${node.entry.customerId}`);
      }
      if (node.entry.archiveId) {
        keys.push(`aid:${node.entry.archiveId}`);
      }
      keys.push(...extractStrongBindingKeys(node.entry.customerSnapshot));
    }

    for (const k of keys) {
      const existingIdx = keyToNodeIdx.get(k);
      if (existingIdx !== undefined) {
        uf.union(existingIdx, idx);
      } else {
        keyToNodeIdx.set(k, idx);
      }
    }
  });

  const bucketMap = new Map<number, RawNode[]>();
  nodes.forEach((node, idx) => {
    const root = uf.find(idx);
    const list = bucketMap.get(root) ?? [];
    list.push(node);
    bucketMap.set(root, list);
  });

  const profiles: UnifiedCustomerProfile[] = [];

  for (const [rootIdx, groupNodes] of bucketMap.entries()) {
    const matchedArchives: CustomerArchiveRecord[] = [];
    const wechatNicknames: string[] = [];
    const wechatIds: string[] = [];
    const phones: string[] = [];
    const notes: string[] = [];
    const googleEmails: string[] = [];
    const legacyNames: string[] = [];

    const activeServices: ActiveCustomerServiceRef[] = [];
    const historyServices: CustomerHistoryRecord[] = [];
    const ledgerEntries: LedgerEntry[] = [];

    // 优先放入客户档案中的权威资料，再补充关联记录
    for (const n of groupNodes) {
      if (n.kind === 'archive') {
        matchedArchives.push(n.archive);
        pushUniqueCaseInsensitive(wechatNicknames, n.archive.wechatNickname);
        pushUniqueCaseInsensitive(wechatIds, n.archive.wechatId);
        pushUniqueCaseInsensitive(phones, n.archive.phone);
        for (const nt of sanitizeNotes(n.archive.notes)) {
          pushUniqueCaseInsensitive(notes, nt);
        }
        for (const em of sanitizeGoogleEmails(n.archive.googleEmails)) {
          pushUniqueCaseInsensitive(googleEmails, em);
        }
      }
    }

    const collectIdentity = (
      idObj?: Partial<CustomerIdentityFields & { name?: string }>
    ) => {
      if (!idObj) return;
      pushUniqueCaseInsensitive(wechatNicknames, idObj.wechatNickname);
      pushUniqueCaseInsensitive(wechatIds, idObj.wechatId);
      pushUniqueCaseInsensitive(phones, idObj.phone);
      pushUniqueCaseInsensitive(notes, idObj.note);
      for (const em of sanitizeGoogleEmails(idObj.googleEmails)) {
        pushUniqueCaseInsensitive(googleEmails, em);
      }
      pushUniqueCaseInsensitive(legacyNames, idObj.name);
    };

    for (const n of groupNodes) {
      if (n.kind === 'active') {
        collectIdentity(n.ref.customer);
        activeServices.push(n.ref);
      } else if (n.kind === 'history') {
        collectIdentity(n.record);
        historyServices.push(n.record);
      } else if (n.kind === 'ledger') {
        collectIdentity(n.entry.customerSnapshot);
        ledgerEntries.push(n.entry);
      }
    }

    if (
      matchedArchives.length === 0 &&
      activeServices.length === 0 &&
      historyServices.length === 0 &&
      ledgerEntries.length === 0
    ) {
      continue;
    }

    const primaryArchive = matchedArchives[0] ?? null;

    activeServices.sort((a, b) =>
      a.effectiveExpiryDate.localeCompare(b.effectiveExpiryDate)
    );
    historyServices.sort((a, b) =>
      b.offboardDate.localeCompare(a.offboardDate)
    );
    ledgerEntries.sort((a, b) => b.date.localeCompare(a.date));

    const ledgerEntryIdSet = new Set(ledgerEntries.map((e) => e.id));
    const settledPayments: { price: number; currency: CurrencyCode }[] =
      ledgerEntries.map((e) => ({
        price: e.amount,
        currency: e.currency,
      }));

    for (const h of historyServices) {
      if (!h.ledgerEntryId || !ledgerEntryIdSet.has(h.ledgerEntryId)) {
        settledPayments.push({
          price: h.netPrice,
          currency: h.currency,
        });
      }
    }

    const activePayments: { price: number; currency: CurrencyCode }[] =
      activeServices.map((s) => ({
        price: s.customer.price,
        currency: s.customer.currency,
      }));

    const unbilledActivePayments: { price: number; currency: CurrencyCode }[] =
      activeServices
        .filter(
          (s) =>
            !s.customer.activeLedgerEntryId ||
            !ledgerEntryIdSet.has(s.customer.activeLedgerEntryId)
        )
        .map((s) => ({
          price: s.customer.price,
          currency: s.customer.currency,
        }));

    const totalPayments = [...settledPayments, ...unbilledActivePayments];
    const urgentServices = activeServices.filter((s) => s.isUrgent);
    const pendingRenewalPayments = urgentServices.map((s) => ({
      price: s.customer.price,
      currency: s.customer.currency,
    }));

    const nearestActiveExpiryDate =
      activeServices.length > 0 ? activeServices[0].effectiveExpiryDate : null;

    let lastServiceExpiryDate: string | null = null;
    for (const s of activeServices) {
      if (
        !lastServiceExpiryDate ||
        s.effectiveExpiryDate > lastServiceExpiryDate
      ) {
        lastServiceExpiryDate = s.effectiveExpiryDate;
      }
    }
    for (const h of historyServices) {
      const endD = h.effectiveEndDate || h.plannedExpiryDate || h.offboardDate;
      if (!lastServiceExpiryDate || endD > lastServiceExpiryDate) {
        lastServiceExpiryDate = endD;
      }
    }
    if (!lastServiceExpiryDate && ledgerEntries.length > 0) {
      lastServiceExpiryDate = ledgerEntries[0].date;
    }

    let earliestRecordDate: string | null = null;
    const candidateDates: string[] = [];
    for (const s of activeServices) {
      if (s.customer.startDate) candidateDates.push(s.customer.startDate);
    }
    for (const h of historyServices) {
      if (h.startDate) candidateDates.push(h.startDate);
      candidateDates.push(h.offboardDate);
    }
    for (const e of ledgerEntries) {
      candidateDates.push(e.date);
    }
    for (const d of candidateDates) {
      if (d && (!earliestRecordDate || d < earliestRecordDate)) {
        earliestRecordDate = d;
      }
    }

    const displayName = primaryArchive
      ? getCustomerDisplayName({
          wechatNickname: primaryArchive.wechatNickname || wechatNicknames[0],
          wechatId: primaryArchive.wechatId || wechatIds[0],
          notes: primaryArchive.notes.length > 0 ? primaryArchive.notes : notes,
          phone: primaryArchive.phone || phones[0],
          googleEmails:
            primaryArchive.googleEmails.length > 0
              ? primaryArchive.googleEmails
              : googleEmails,
        })
      : getCustomerDisplayName({
          wechatNickname: wechatNicknames[0],
          wechatId: wechatIds[0],
          note: notes[0],
          phone: phones[0],
          googleEmails,
          name: legacyNames[0] || ledgerEntries[0]?.title,
        });

    const searchIndexText = [
      displayName,
      ...wechatNicknames,
      ...wechatIds,
      ...phones,
      ...notes,
      ...googleEmails,
      ...legacyNames,
    ]
      .join(' ')
      .toLowerCase();

    const stableKeySeed =
      primaryArchive?.id ||
      wechatIds[0] ||
      phones[0] ||
      googleEmails[0] ||
      notes[0] ||
      activeServices[0]?.customer.id ||
      historyServices[0]?.id ||
      `node_${rootIdx}`;

    // 若已存在客户档案，展示客户档案所维系的规范值（未解决冲突会单独高亮提醒）
    const canonicalNotes = primaryArchive
      ? sanitizeNotes(primaryArchive.notes)
      : notes;
    const canonicalEmails = primaryArchive
      ? sanitizeGoogleEmails(primaryArchive.googleEmails)
      : googleEmails;

    profiles.push({
      profileId: primaryArchive ? primaryArchive.id : `prof_${stableKeySeed}`,
      archive: primaryArchive,
      displayName,
      wechatNicknames:
        primaryArchive?.wechatNickname
          ? [
              primaryArchive.wechatNickname,
              ...wechatNicknames.filter(
                (x) =>
                  x.toLowerCase() !==
                  primaryArchive.wechatNickname!.toLowerCase()
              ),
            ]
          : wechatNicknames,
      wechatIds:
        primaryArchive?.wechatId
          ? [
              primaryArchive.wechatId,
              ...wechatIds.filter(
                (x) => x.toLowerCase() !== primaryArchive.wechatId!.toLowerCase()
              ),
            ]
          : wechatIds,
      phones:
        primaryArchive?.phone
          ? [
              primaryArchive.phone,
              ...phones.filter(
                (x) => normalizePhone(x) !== normalizePhone(primaryArchive.phone)
              ),
            ]
          : phones,
      notes: canonicalNotes,
      googleEmails: canonicalEmails,
      activeServices,
      historyServices,
      ledgerEntries,
      settledPayments,
      activePayments,
      totalPayments,
      urgentServices,
      pendingRenewalPayments,
      nearestActiveExpiryDate,
      lastServiceExpiryDate,
      earliestRecordDate,
      searchIndexText,
    });
  }

  profiles.sort((a, b) => {
    const aActive = a.activeServices.length > 0 ? 1 : 0;
    const bActive = b.activeServices.length > 0 ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    if (aActive && bActive) {
      const aUrg = a.urgentServices.length > 0 ? 1 : 0;
      const bUrg = b.urgentServices.length > 0 ? 1 : 0;
      if (aUrg !== bUrg) return bUrg - aUrg;
      return (a.nearestActiveExpiryDate ?? '').localeCompare(
        b.nearestActiveExpiryDate ?? ''
      );
    }
    return (b.lastServiceExpiryDate ?? '').localeCompare(
      a.lastServiceExpiryDate ?? ''
    );
  });

  return profiles;
}

/**
 * ================= 服务处录入/修改时的客户档案匹配与冲突检测 =================
 */
export interface ServiceDraftConflictItem {
  id: string;
  kind:
    | 'strong_wechat_id'
    | 'strong_phone'
    | 'single_nickname'
    | 'unmatched_note'
    | 'unmatched_google_emails';
  fieldLabel: string;
  archiveValueText: string;
  draftValueText: string;
  /** 当选择确认时对应的值 */
  newSingleValue?: string;
  newMultiValues?: string[];
  /** 详细提示文案 */
  message: string;
}

export interface ServiceDraftMatchAnalysis {
  matchedArchive: CustomerArchiveRecord | null;
  matchedDisplayName: string;
  /** 当前匹配到的所有强绑定档案（若 >1 说明填了两个不同老客户的强绑定字段） */
  allMatchedArchives: CustomerArchiveRecord[];
  conflicts: ServiceDraftConflictItem[];
}

export function findMatchingArchivesByStrongKeys(
  draft: {
    wechatId?: string;
    phone?: string;
    googleEmails?: string[];
  },
  archives: CustomerArchiveRecord[]
): CustomerArchiveRecord[] {
  const draftKeys = new Set(extractStrongBindingKeys(draft));
  if (draftKeys.size === 0) return [];
  return archives.filter((arch) => {
    const archKeys = extractStrongBindingKeys(arch);
    return archKeys.some((k) => draftKeys.has(k));
  });
}

/**
 * 分析服务处即将保存的客户表单是否命中已有客户档案、以及是否存在：
 * 1) 强绑定单值信息（微信号、手机号）或昵称不一致
 * 2) 备注、谷歌号与客户档案每一条都对不上
 */
export function analyzeServiceDraftAgainstArchives(params: {
  draft: {
    wechatNickname?: string;
    wechatId?: string;
    phone?: string;
    note?: string;
    googleEmails?: string[];
  };
  pulledArchiveId?: string | null;
  previousCustomer?: CustomerSubscription | null;
  customerArchives: CustomerArchiveRecord[];
}): ServiceDraftMatchAnalysis {
  const { draft, pulledArchiveId, previousCustomer, customerArchives } = params;
  const cleanNick = draft.wechatNickname?.trim() || '';
  const cleanWx = draft.wechatId?.trim() || '';
  const cleanPhone = draft.phone?.trim() || '';
  const cleanNote = draft.note?.trim() || '';
  const cleanEmails = sanitizeGoogleEmails(draft.googleEmails);

  const strongMatches = findMatchingArchivesByStrongKeys(
    {
      wechatId: cleanWx,
      phone: cleanPhone,
      googleEmails: cleanEmails,
    },
    customerArchives
  );

  let matchedArchive: CustomerArchiveRecord | null = null;
  if (pulledArchiveId) {
    const pulled =
      customerArchives.find((a) => a.id === pulledArchiveId) ?? null;
    if (pulled && (strongMatches.length === 0 || strongMatches.some((m) => m.id === pulled.id))) {
      matchedArchive = pulled;
    } else if (strongMatches.length > 0) {
      matchedArchive = strongMatches[0];
    }
  } else if (strongMatches.length > 0) {
    matchedArchive = strongMatches[0];
  }

  if (!matchedArchive) {
    return {
      matchedArchive: null,
      matchedDisplayName: '',
      allMatchedArchives: [],
      conflicts: [],
    };
  }

  const archName = getCustomerDisplayName(matchedArchive);
  const conflicts: ServiceDraftConflictItem[] = [];

  const wasPulledOrEditingThis =
    pulledArchiveId === matchedArchive.id ||
    Boolean(previousCustomer && previousCustomer.archiveId === matchedArchive.id);

  // 1. 微信号单条强绑定检查
  const archWx = matchedArchive.wechatId?.trim() || '';
  if (cleanWx && normalizeWechatId(cleanWx) !== normalizeWechatId(archWx)) {
    const oldDesc = archWx || '未记录（空）';
    conflicts.push({
      id: 'cf_wx',
      kind: 'strong_wechat_id',
      fieldLabel: '微信号',
      archiveValueText: oldDesc,
      draftValueText: cleanWx,
      newSingleValue: cleanWx,
      message: `此客户的微信号从「${oldDesc}」（客户档案处记录）变成「${cleanWx}」（现在填写），是否确认？`,
    });
  } else if (
    !cleanWx &&
    archWx &&
    (wasPulledOrEditingThis || Boolean(previousCustomer?.wechatId))
  ) {
    conflicts.push({
      id: 'cf_wx_clear',
      kind: 'strong_wechat_id',
      fieldLabel: '微信号',
      archiveValueText: archWx,
      draftValueText: '空（已清空）',
      newSingleValue: '',
      message: `此客户的微信号从「${archWx}」（客户档案处记录）变成「空」（现在清空），是否确认？`,
    });
  }

  // 2. 手机号单条强绑定检查
  const archPhone = matchedArchive.phone?.trim() || '';
  if (cleanPhone && normalizePhone(cleanPhone) !== normalizePhone(archPhone)) {
    const oldDesc = archPhone || '未记录（空）';
    conflicts.push({
      id: 'cf_phone',
      kind: 'strong_phone',
      fieldLabel: '手机号',
      archiveValueText: oldDesc,
      draftValueText: cleanPhone,
      newSingleValue: cleanPhone,
      message: `此客户的手机号从「${oldDesc}」（客户档案处记录）变成「${cleanPhone}」（现在填写），是否确认？`,
    });
  } else if (
    !cleanPhone &&
    archPhone &&
    (wasPulledOrEditingThis || Boolean(previousCustomer?.phone))
  ) {
    conflicts.push({
      id: 'cf_phone_clear',
      kind: 'strong_phone',
      fieldLabel: '手机号',
      archiveValueText: archPhone,
      draftValueText: '空（已清空）',
      newSingleValue: '',
      message: `此客户的手机号从「${archPhone}」（客户档案处记录）变成「空」（现在清空），是否确认？`,
    });
  }

  // 3. 微信昵称变更检查（仅在档案已有昵称且被改成不同值时提醒，防止选中后误改）
  const archNick = matchedArchive.wechatNickname?.trim() || '';
  if (
    archNick &&
    cleanNick &&
    archNick.toLowerCase() !== cleanNick.toLowerCase()
  ) {
    conflicts.push({
      id: 'cf_nick',
      kind: 'single_nickname',
      fieldLabel: '微信昵称',
      archiveValueText: archNick,
      draftValueText: cleanNick,
      newSingleValue: cleanNick,
      message: `此客户的微信昵称从「${archNick}」（客户档案处记录）变成「${cleanNick}」（现在填写），是否确认？`,
    });
  }

  // 4. 备注多条核对：若填了备注，但与客户档案中每一条都对不上
  const archNotes = sanitizeNotes(matchedArchive.notes);
  if (
    cleanNote &&
    !archNotes.some((n) => n.toLowerCase() === cleanNote.toLowerCase())
  ) {
    conflicts.push({
      id: 'cf_note',
      kind: 'unmatched_note',
      fieldLabel: '备注',
      archiveValueText: archNotes.length > 0 ? archNotes.join('；') : '暂无备注',
      draftValueText: cleanNote,
      newMultiValues: [cleanNote],
      message: `当前填写的备注「${cleanNote}」与客户档案处每一条备注（${
        archNotes.length > 0 ? archNotes.join('；') : '当前为空'
      }）都对不上：是在客户档案处新增这条，还是取消并直接调取客户档案信息？`,
    });
  }

  // 5. 谷歌号多条核对：若填了谷歌号，其中有号码与客户档案中每一条都对不上
  const archEmails = sanitizeGoogleEmails(matchedArchive.googleEmails);
  const unmatchedEmails = cleanEmails.filter(
    (em) => !archEmails.some((ae) => ae.toLowerCase() === em.toLowerCase())
  );
  if (unmatchedEmails.length > 0) {
    conflicts.push({
      id: 'cf_google',
      kind: 'unmatched_google_emails',
      fieldLabel: '谷歌号',
      archiveValueText:
        archEmails.length > 0 ? archEmails.join('、') : '暂无谷歌号',
      draftValueText: unmatchedEmails.join('、'),
      newMultiValues: unmatchedEmails,
      message: `当前填写的谷歌号「${unmatchedEmails.join(
        '、'
      )}」与客户档案处每一条谷歌号（${
        archEmails.length > 0 ? archEmails.join('、') : '当前为空'
      }）都对不上：是在客户档案处新增这条，还是取消并直接调取客户档案信息？`,
    });
  }

  return {
    matchedArchive,
    matchedDisplayName: archName,
    allMatchedArchives: strongMatches,
    conflicts,
  };
}

/**
 * ================= 本地已有信息全局冲突检查引擎 =================
 */
export interface LocalCustomerConflict {
  id: string;
  kind:
    | 'archive_duplicate'
    | 'strong_wechat_id'
    | 'strong_phone'
    | 'single_nickname'
    | 'unmatched_note'
    | 'unmatched_google_email'
    | 'unarchived_service';
  archiveId: string;
  secondaryArchiveId?: string;
  customerDisplayName: string;
  sourceKind: 'archive' | 'active_service' | 'history_service';
  sourceTitle: string;
  accountId?: string;
  serviceId?: string;
  customerId?: string;
  historyRecordId?: string;
  fieldLabel: string;
  archiveValueText: string;
  serviceValueText: string;
  rawServiceValue: string;
  /** 客户档案当前备选列表（供备注/谷歌号冲突时人工一键改为某一条已有记录） */
  archiveOptions?: string[];
  description: string;
}

export interface MissingServiceSyncSuggestion {
  id: string;
  archiveId: string;
  customerDisplayName: string;
  accountId: string;
  serviceId: string;
  customerId: string;
  serviceLabel: string;
  missingFieldsSummary: string;
}

export function scanCustomerDataConflicts(params: {
  customerArchives: CustomerArchiveRecord[];
  accounts: AIAccount[];
  customerHistory: CustomerHistoryRecord[];
  serviceNameResolver: (serviceType: AccountServiceSlot['type']) => string;
}): {
  conflicts: LocalCustomerConflict[];
  syncSuggestions: MissingServiceSyncSuggestion[];
} {
  const { customerArchives, accounts, customerHistory, serviceNameResolver } =
    params;
  const conflicts: LocalCustomerConflict[] = [];
  const syncSuggestions: MissingServiceSyncSuggestion[] = [];

  // 1. 检查客户档案之间是否存在重复的强绑定信息（微信号/手机号/任一谷歌号相同）
  for (let i = 0; i < customerArchives.length; i++) {
    for (let j = i + 1; j < customerArchives.length; j++) {
      const a = customerArchives[i];
      const b = customerArchives[j];
      const keysA = new Set(extractStrongBindingKeys(a));
      const shared = extractStrongBindingKeys(b).filter((k) => keysA.has(k));
      if (shared.length > 0) {
        const sharedReadable = shared
          .map((k) =>
            k.startsWith('wx:')
              ? `微信号 ${k.slice(3)}`
              : k.startsWith('ph:')
              ? `手机号 ${k.slice(3)}`
              : `谷歌号 ${k.slice(3)}`
          )
          .join('、');
        conflicts.push({
          id: `dup_arch_${a.id}_${b.id}`,
          kind: 'archive_duplicate',
          archiveId: a.id,
          secondaryArchiveId: b.id,
          customerDisplayName: `${getCustomerDisplayName(a)} / ${getCustomerDisplayName(b)}`,
          sourceKind: 'archive',
          sourceTitle: '两条独立客户档案强绑定信息重叠',
          fieldLabel: '重复档案归并',
          archiveValueText: getCustomerDisplayName(a),
          serviceValueText: getCustomerDisplayName(b),
          rawServiceValue: b.id,
          description: `两条客户档案具有相同的强绑定信息（${sharedReadable}），按规则应归并为同一客户档案。`,
        });
      }
    }
  }

  // 辅助查找某条服务记录归属的客户档案
  const matchArchiveForRecord = (rec: {
    archiveId?: string;
    wechatId?: string;
    phone?: string;
    googleEmails?: string[];
  }): CustomerArchiveRecord | null => {
    const byStrong = findMatchingArchivesByStrongKeys(rec, customerArchives);
    if (rec.archiveId) {
      const byId = customerArchives.find((a) => a.id === rec.archiveId);
      if (byId && (byStrong.length === 0 || byStrong.some((x) => x.id === byId.id))) {
        return byId;
      }
    }
    return byStrong[0] ?? null;
  };

  // 2. 检查所有在车服务客户记录
  for (const acc of accounts) {
    const accTitle = acc.alias || acc.accountEmail;
    for (const svc of acc.services) {
      const svcTitle = `${accTitle} · ${serviceNameResolver(svc.type)}`;
      for (const cust of svc.customers) {
        if (!hasAnyCustomerIdentity(cust)) continue;

        const arch = matchArchiveForRecord(cust);
        if (!arch) {
          conflicts.push({
            id: `unarch_${cust.id}`,
            kind: 'unarchived_service',
            archiveId: '',
            customerDisplayName: getCustomerDisplayName(cust),
            sourceKind: 'active_service',
            sourceTitle: svcTitle,
            accountId: acc.id,
            serviceId: svc.id,
            customerId: cust.id,
            fieldLabel: '未建立客户档案',
            archiveValueText: '客户档案缺失',
            serviceValueText: getCustomerDisplayName(cust),
            rawServiceValue: cust.id,
            description: `在车服务「${svcTitle}」中的客户尚未建立对应的客户档案，可一键补建入档。`,
          });
          continue;
        }

        const archName = getCustomerDisplayName(arch);
        const archWx = arch.wechatId?.trim() || '';
        const custWx = cust.wechatId?.trim() || '';
        if (custWx && normalizeWechatId(custWx) !== normalizeWechatId(archWx)) {
          conflicts.push({
            id: `act_wx_${cust.id}`,
            kind: 'strong_wechat_id',
            archiveId: arch.id,
            customerDisplayName: archName,
            sourceKind: 'active_service',
            sourceTitle: svcTitle,
            accountId: acc.id,
            serviceId: svc.id,
            customerId: cust.id,
            fieldLabel: '微信号冲突',
            archiveValueText: archWx || '未记录（空）',
            serviceValueText: custWx,
            rawServiceValue: custWx,
            description: `强绑定信息匹配为「${archName}」，但微信号在客户档案中为「${
              archWx || '空'
            }」，在服务「${svcTitle}」中为「${custWx}」。`,
          });
        }

        const archPh = arch.phone?.trim() || '';
        const custPh = cust.phone?.trim() || '';
        if (custPh && normalizePhone(custPh) !== normalizePhone(archPh)) {
          conflicts.push({
            id: `act_ph_${cust.id}`,
            kind: 'strong_phone',
            archiveId: arch.id,
            customerDisplayName: archName,
            sourceKind: 'active_service',
            sourceTitle: svcTitle,
            accountId: acc.id,
            serviceId: svc.id,
            customerId: cust.id,
            fieldLabel: '手机号冲突',
            archiveValueText: archPh || '未记录（空）',
            serviceValueText: custPh,
            rawServiceValue: custPh,
            description: `强绑定信息匹配为「${archName}」，但手机号在客户档案中为「${
              archPh || '空'
            }」，在服务「${svcTitle}」中为「${custPh}」。`,
          });
        }

        const archNick = arch.wechatNickname?.trim() || '';
        const custNick = cust.wechatNickname?.trim() || '';
        if (
          archNick &&
          custNick &&
          archNick.toLowerCase() !== custNick.toLowerCase()
        ) {
          conflicts.push({
            id: `act_nick_${cust.id}`,
            kind: 'single_nickname',
            archiveId: arch.id,
            customerDisplayName: archName,
            sourceKind: 'active_service',
            sourceTitle: svcTitle,
            accountId: acc.id,
            serviceId: svc.id,
            customerId: cust.id,
            fieldLabel: '微信昵称不一致',
            archiveValueText: archNick,
            serviceValueText: custNick,
            rawServiceValue: custNick,
            description: `客户档案昵称为「${archNick}」，服务「${svcTitle}」昵称为「${custNick}」。`,
          });
        }

        const archNotes = sanitizeNotes(arch.notes);
        const custNote = cust.note?.trim() || '';
        if (
          custNote &&
          !archNotes.some((n) => n.toLowerCase() === custNote.toLowerCase())
        ) {
          conflicts.push({
            id: `act_note_${cust.id}`,
            kind: 'unmatched_note',
            archiveId: arch.id,
            customerDisplayName: archName,
            sourceKind: 'active_service',
            sourceTitle: svcTitle,
            accountId: acc.id,
            serviceId: svc.id,
            customerId: cust.id,
            fieldLabel: '备注未入客户档案',
            archiveValueText:
              archNotes.length > 0 ? archNotes.join('；') : '暂无备注',
            serviceValueText: custNote,
            rawServiceValue: custNote,
            archiveOptions: archNotes,
            description: `服务「${svcTitle}」中的备注「${custNote}」与客户档案处每一条备注均对不上。`,
          });
        }

        const archEmails = sanitizeGoogleEmails(arch.googleEmails);
        const custEmails = sanitizeGoogleEmails(cust.googleEmails);
        for (const em of custEmails) {
          if (
            !archEmails.some((ae) => ae.toLowerCase() === em.toLowerCase())
          ) {
            conflicts.push({
              id: `act_gg_${cust.id}_${em.toLowerCase()}`,
              kind: 'unmatched_google_email',
              archiveId: arch.id,
              customerDisplayName: archName,
              sourceKind: 'active_service',
              sourceTitle: svcTitle,
              accountId: acc.id,
              serviceId: svc.id,
              customerId: cust.id,
              fieldLabel: '谷歌号未入客户档案',
              archiveValueText:
                archEmails.length > 0 ? archEmails.join('、') : '暂无谷歌号',
              serviceValueText: em,
              rawServiceValue: em,
              archiveOptions: archEmails,
              description: `服务「${svcTitle}」中的谷歌号「${em}」与客户档案处每一条谷歌号均对不上。`,
            });
          }
        }

        // 检查在车服务是否缺失客户档案中已有的单值基础资料（供一键补全）
        const missingParts: string[] = [];
        if (archNick && !custNick) missingParts.push(`昵称(${archNick})`);
        if (archWx && !custWx) missingParts.push(`微信号(${archWx})`);
        if (archPh && !custPh) missingParts.push(`手机号(${archPh})`);
        if (missingParts.length > 0) {
          syncSuggestions.push({
            id: `sync_${cust.id}`,
            archiveId: arch.id,
            customerDisplayName: archName,
            accountId: acc.id,
            serviceId: svc.id,
            customerId: cust.id,
            serviceLabel: svcTitle,
            missingFieldsSummary: missingParts.join(' · '),
          });
        }
      }
    }
  }

  // 3. 检查历史下车记录中与客户档案不一致的项
  for (const hist of customerHistory) {
    if (!hasAnyCustomerIdentity(hist)) continue;
    const arch = matchArchiveForRecord(hist);
    if (!arch) continue;

    const archName = getCustomerDisplayName(arch);
    const histTitle = `历史下车 · ${
      hist.accountAlias || hist.accountEmail
    } (${serviceNameResolver(hist.serviceType)})`;

    const archWx = arch.wechatId?.trim() || '';
    const histWx = hist.wechatId?.trim() || '';
    if (histWx && normalizeWechatId(histWx) !== normalizeWechatId(archWx)) {
      conflicts.push({
        id: `hist_wx_${hist.id}`,
        kind: 'strong_wechat_id',
        archiveId: arch.id,
        customerDisplayName: archName,
        sourceKind: 'history_service',
        sourceTitle: histTitle,
        historyRecordId: hist.id,
        fieldLabel: '历史记录微信号冲突',
        archiveValueText: archWx || '未记录（空）',
        serviceValueText: histWx,
        rawServiceValue: histWx,
        description: `历史服务记录与客户档案「${archName}」微信号不一致。`,
      });
    }

    const archPh = arch.phone?.trim() || '';
    const histPh = hist.phone?.trim() || '';
    if (histPh && normalizePhone(histPh) !== normalizePhone(archPh)) {
      conflicts.push({
        id: `hist_ph_${hist.id}`,
        kind: 'strong_phone',
        archiveId: arch.id,
        customerDisplayName: archName,
        sourceKind: 'history_service',
        sourceTitle: histTitle,
        historyRecordId: hist.id,
        fieldLabel: '历史记录手机号冲突',
        archiveValueText: archPh || '未记录（空）',
        serviceValueText: histPh,
        rawServiceValue: histPh,
        description: `历史服务记录与客户档案「${archName}」手机号不一致。`,
      });
    }

    const archNotes = sanitizeNotes(arch.notes);
    const histNote = hist.note?.trim() || '';
    if (
      histNote &&
      !archNotes.some((n) => n.toLowerCase() === histNote.toLowerCase())
    ) {
      conflicts.push({
        id: `hist_note_${hist.id}`,
        kind: 'unmatched_note',
        archiveId: arch.id,
        customerDisplayName: archName,
        sourceKind: 'history_service',
        sourceTitle: histTitle,
        historyRecordId: hist.id,
        fieldLabel: '历史备注未入客户档案',
        archiveValueText:
          archNotes.length > 0 ? archNotes.join('；') : '暂无备注',
        serviceValueText: histNote,
        rawServiceValue: histNote,
        archiveOptions: archNotes,
        description: `历史记录中的备注「${histNote}」不在客户档案中。`,
      });
    }

    const archEmails = sanitizeGoogleEmails(arch.googleEmails);
    for (const em of sanitizeGoogleEmails(hist.googleEmails)) {
      if (!archEmails.some((ae) => ae.toLowerCase() === em.toLowerCase())) {
        conflicts.push({
          id: `hist_gg_${hist.id}_${em.toLowerCase()}`,
          kind: 'unmatched_google_email',
          archiveId: arch.id,
          customerDisplayName: archName,
          sourceKind: 'history_service',
          sourceTitle: histTitle,
          historyRecordId: hist.id,
          fieldLabel: '历史谷歌号未入客户档案',
          archiveValueText:
            archEmails.length > 0 ? archEmails.join('、') : '暂无谷歌号',
          serviceValueText: em,
          rawServiceValue: em,
          archiveOptions: archEmails,
          description: `历史记录中的谷歌号「${em}」不在客户档案中。`,
        });
      }
    }
  }

  return { conflicts, syncSuggestions };
}
