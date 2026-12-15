import type { KV } from '../../src/core/store';

/** 测试用的内存存储：同一个对象可以被“重启后”的新实例读到 */
export class MemKV implements KV {
  label = '内存';
  data = new Map<string, string>();
  async loadAll() {
    const out: Record<string, unknown> = {};
    for (const [k, v] of this.data) out[k] = JSON.parse(v);
    return out;
  }
  async put(key: string, value: unknown) {
    this.data.set(key, JSON.stringify(value));
  }
  async remove(key: string) {
    this.data.delete(key);
  }
  async clear() {
    this.data.clear();
  }
}
