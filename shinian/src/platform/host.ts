// 运行在哪里：Claude 页面（能用 Claude 的存档、听写、下载和模型），或独立网页（配本项目的服务端）。

export type HostKind = 'page' | 'web';
export const HOST: HostKind = __HOST_BUILD__;

type Use = (name: string) => Promise<unknown>;

/** 取 Claude 页面提供的能力；不在 Claude 里或没开放时得到 null */
export function claudeUse<T>(name: string): Promise<T | null> {
  const c = (globalThis as unknown as { claude?: { use?: Use } }).claude;
  if (!c?.use) return Promise.resolve(null);
  return c.use(name).then(
    (v) => (v ?? null) as T | null,
    () => null,
  );
}

export function online(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}
