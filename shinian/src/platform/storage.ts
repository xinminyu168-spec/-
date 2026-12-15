// 存储：本机（浏览器存储，失败时退到内存），以及 Claude 页面里的私人存档（只有本人能读）。
// 私人存档每条记录一份文档；本机留一份副本，断网时照常读写，恢复后补交。

import type { KV } from '../core/store';
import type { ProfileId } from '../core/types';
import { claudeUse } from './host';

function safeLocal(): Storage | null {
  try {
    const s = globalThis.localStorage;
    const k = '__shinian_probe';
    s.setItem(k, '1');
    s.removeItem(k);
    return s;
  } catch {
    return null;
  }
}

/** 浏览器本机存储；不可用时退到内存，并在界面上说明“关掉就没了” */
export class LocalKV implements KV {
  label: string;
  readonly durable: boolean;
  private mem = new Map<string, string>();
  private ls = safeLocal();
  private prefix: string;
  constructor(profile: ProfileId, ns = 'shinian') {
    this.prefix = `${ns}:${profile}:`;
    this.durable = !!this.ls;
    this.label = this.ls ? '这台设备的浏览器' : '临时内存（关掉页面就没了）';
  }
  private keys(): string[] {
    if (!this.ls) return [...this.mem.keys()].map((k) => this.prefix + k);
    const out: string[] = [];
    for (let i = 0; i < this.ls.length; i++) {
      const k = this.ls.key(i);
      if (k && k.startsWith(this.prefix)) out.push(k);
    }
    return out;
  }
  async loadAll() {
    const out: Record<string, unknown> = {};
    for (const full of this.keys()) {
      const key = full.slice(this.prefix.length);
      const raw = this.ls ? this.ls.getItem(full) : this.mem.get(key);
      if (raw == null) continue;
      try {
        out[key] = JSON.parse(raw);
      } catch {
        /* 坏数据跳过 */
      }
    }
    return out;
  }
  async put(key: string, value: unknown) {
    const raw = JSON.stringify(value);
    if (this.ls) {
      try {
        this.ls.setItem(this.prefix + key, raw);
        return;
      } catch {
        /* 满了或被禁用：退到内存 */
      }
    }
    this.mem.set(key, raw);
  }
  async remove(key: string) {
    this.mem.delete(key);
    try {
      this.ls?.removeItem(this.prefix + key);
    } catch {
      /* ignore */
    }
  }
  async clear() {
    for (const k of this.keys()) {
      try {
        this.ls?.removeItem(k);
      } catch {
        /* ignore */
      }
    }
    this.mem.clear();
  }
  getRaw(key: string): unknown {
    const raw = this.ls ? this.ls.getItem(this.prefix + key) : this.mem.get(key);
    return raw == null ? undefined : JSON.parse(raw);
  }
}

// ---------- Claude 页面的私人存档 ----------
interface Snap {
  id: string;
  exists: boolean;
  data(): unknown;
  metadata?: { fromCache?: boolean };
}
interface DocRef {
  set(v: unknown): Promise<void>;
  delete(): Promise<void>;
}
interface Db {
  collection(path: string): { get(): Promise<{ docs: Snap[]; metadata?: { fromCache?: boolean } }> };
  doc(path: string): DocRef;
}
interface User {
  id(): Promise<string | null>;
}

const enc = (key: string) => key.replace('/', ':');
const dec = (id: string) => id.replace(':', '/');

/**
 * 私人存档：路径 data/users/<本人>/，文档名 “档案~集合:编号”。
 * 写入先落本机副本；云端没写成的记在“待补交”里，下次打开先补交再读。
 */
export class PageDbKV implements KV {
  label = 'Claude 私人存档（只有你能读）＋本机副本';
  status: 'cloud' | 'local_only' = 'cloud';
  private chains = new Map<string, Promise<void>>();
  private local: LocalKV;
  private pendingKey = '__pending';
  constructor(
    private profile: ProfileId,
    private db: Db,
    private uid: string,
  ) {
    this.local = new LocalKV(profile, 'shinian-mirror');
  }
  static async open(profile: ProfileId): Promise<PageDbKV | null> {
    const [db, user] = await Promise.all([claudeUse<Db>('db'), claudeUse<User>('user')]);
    if (!db || !user) return null;
    const id = await user.id().catch(() => null);
    if (!id) return null;
    return new PageDbKV(profile, db, id);
  }
  private docPath(key: string) {
    return `data/users/${this.uid}/${this.profile}~${enc(key)}`;
  }
  private pending(): string[] {
    return (this.local.getRaw(this.pendingKey) as string[] | undefined) ?? [];
  }
  private async setPending(keys: string[]) {
    await this.local.put(this.pendingKey, [...new Set(keys)]);
  }
  private queue(key: string, job: () => Promise<void>) {
    const prev = this.chains.get(key) ?? Promise.resolve();
    const next = prev.then(job, job);
    this.chains.set(key, next.catch(() => undefined));
    return next;
  }
  async loadAll() {
    const localAll = await this.local.loadAll();
    delete localAll[this.pendingKey];
    let cloud: Record<string, unknown> | null = null;
    try {
      const snap = await Promise.race([
        this.db.collection(`data/users/${this.uid}`).get(),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 10_000)),
      ]);
      if (!snap.metadata?.fromCache || snap.docs.length) {
        cloud = {};
        const pre = `${this.profile}~`;
        for (const d of snap.docs) if (d.exists && d.id.startsWith(pre)) cloud[dec(d.id.slice(pre.length))] = d.data();
      }
    } catch {
      cloud = null;
    }
    if (!cloud) {
      this.status = 'local_only';
      return localAll;
    }
    this.status = 'cloud';
    // 本机有、云端没写成的，以本机为准并补交
    const pend = this.pending();
    for (const k of pend) {
      if (k in localAll) cloud[k] = localAll[k];
      else delete cloud[k];
    }
    if (pend.length) void this.retryPending(pend, localAll);
    // 刷新本机副本
    for (const [k, v] of Object.entries(cloud)) await this.local.put(k, v);
    return cloud;
  }
  private async retryPending(keys: string[], localAll: Record<string, unknown>) {
    const left: string[] = [];
    for (const k of keys) {
      try {
        if (k in localAll) await this.db.doc(this.docPath(k)).set(JSON.parse(JSON.stringify(localAll[k])));
        else await this.db.doc(this.docPath(k)).delete();
      } catch {
        left.push(k);
      }
    }
    await this.setPending(left);
  }
  async put(key: string, value: unknown) {
    await this.local.put(key, value);
    await this.queue(key, async () => {
      try {
        await this.db.doc(this.docPath(key)).set(JSON.parse(JSON.stringify(value)));
        this.status = 'cloud';
      } catch {
        this.status = 'local_only';
        await this.setPending([...this.pending(), key]);
      }
    });
  }
  async remove(key: string) {
    await this.local.remove(key);
    await this.queue(key, async () => {
      try {
        await this.db.doc(this.docPath(key)).delete();
      } catch {
        await this.setPending([...this.pending(), key]);
      }
    });
  }
  async clear() {
    const all = await this.loadAll();
    for (const k of Object.keys(all)) await this.remove(k);
    await this.local.clear();
  }
}

export async function openStorage(profile: ProfileId, host: 'page' | 'web'): Promise<KV> {
  if (host === 'page') {
    // 不在 Claude 里时可能很久才知道“没有”，最多等 12 秒
    const kv = await Promise.race([PageDbKV.open(profile).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 12_000))]);
    if (kv) return kv;
  }
  return new LocalKV(profile);
}
