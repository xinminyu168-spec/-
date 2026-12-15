// 模型接入：可以替换。网页里的 Claude（用学习者自己的账号）、本项目服务端（密钥只在服务端）、或没有模型（规则）。
// 任何失败都退回规则，并告诉学习者这次是怎么理解的。

import { asSingleText, type PromptPack } from '../core/prompts';
import { HOST, claudeUse, online } from './host';

export type ModelKind = 'none' | 'page' | 'server' | TestModelKind;
export type TestModelKind = 'test_timeout' | 'test_down' | 'test_misread';

export type ModelErrorCode = 'timeout' | 'cancelled' | 'not_granted' | 'rate_limited' | 'offline' | 'invalid' | 'upstream' | 'limit' | 'unavailable';

export class ModelError extends Error {
  constructor(
    public code: ModelErrorCode,
    message: string = code,
  ) {
    super(message);
  }
}

export const MODEL_ERROR_TEXT: Record<ModelErrorCode, string> = {
  timeout: '模型太久没回，这次用规则理解',
  cancelled: '你停了等待，这次用规则理解',
  not_granted: '没有获准使用模型，用规则理解',
  rate_limited: '模型调用太频繁，稍后再试；这次用规则理解',
  offline: '现在断网，用规则理解；网络恢复后不会重复作答',
  invalid: '模型的回答没通过核对，这次用规则理解',
  upstream: '模型服务出错，这次用规则理解',
  limit: '今天的模型调用次数用完了，这次用规则理解',
  unavailable: '没有接通模型，用规则理解',
};

export interface ModelAdapter {
  kind: ModelKind;
  label: string;
  call(p: PromptPack, signal?: AbortSignal): Promise<unknown>;
}

interface SampleFn {
  json(input: string, opts?: { modelTier?: string; signal?: AbortSignal; cache?: boolean }): Promise<unknown>;
}

class PageModel implements ModelAdapter {
  kind = 'page' as const;
  label = 'Claude（用你自己的 Claude 账号）';
  constructor(private sample: SampleFn) {}
  async call(p: PromptPack, signal?: AbortSignal) {
    try {
      return await this.sample.json(asSingleText(p), { modelTier: 'quick', signal, cache: false });
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === 'cancelled') throw new ModelError('cancelled');
      if (code === 'not_granted' || code === 'sampling_disabled' || code === 'not_declared' || code === 'capability_disabled') throw new ModelError('not_granted');
      if (code === 'rate_limited') throw new ModelError('rate_limited');
      if (code === 'invalid_json') throw new ModelError('invalid');
      throw new ModelError('upstream', String(code ?? e));
    }
  }
}

class ServerModel implements ModelAdapter {
  kind = 'server' as const;
  constructor(
    public label: string,
    private timeoutMs = 20_000,
  ) {}
  async call(p: PromptPack, signal?: AbortSignal) {
    if (!online()) throw new ModelError('offline');
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort('timeout'), this.timeoutMs);
    signal?.addEventListener('abort', () => ctl.abort('cancelled'));
    try {
      const res = await fetch('./api/model', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ task: p.task, instructions: p.instructions, data: p.data, schema: p.schema }),
        signal: ctl.signal,
      });
      if (res.status === 429) throw new ModelError('rate_limited');
      if (!res.ok) throw new ModelError('upstream', `HTTP ${res.status}`);
      const body = (await res.json()) as { value?: unknown };
      return body.value;
    } catch (e) {
      if (e instanceof ModelError) throw e;
      if (ctl.signal.aborted) throw new ModelError(ctl.signal.reason === 'cancelled' ? 'cancelled' : 'timeout');
      throw new ModelError(online() ? 'upstream' : 'offline');
    } finally {
      clearTimeout(timer);
    }
  }
}

const TEST_LABEL: Record<TestModelKind, string> = {
  test_timeout: '测试：模拟模型超时',
  test_down: '测试：模拟模型不可用',
  test_misread: '测试：模拟模型听错',
};

/** 只在测试档案里出现：验证模型超时、不可用、听错时的替代路径和申诉。 */
class TestModel implements ModelAdapter {
  label: string;
  constructor(public kind: TestModelKind) {
    this.label = TEST_LABEL[kind];
  }
  call(p: PromptPack, signal?: AbortSignal): Promise<unknown> {
    if (this.kind === 'test_down') return Promise.reject(new ModelError('upstream'));
    if (this.kind === 'test_misread') {
      // 故意听错：把话里最先提到的那个选项当成选择（“不选乙，选甲” → 乙）
      const d = p.data as { text?: string; options?: { id: string; label: string }[] };
      if (p.task !== 'interpret' || !d.text || !d.options) return Promise.reject(new ModelError('upstream'));
      const text = d.text;
      const at = (o: { label: string }) => {
        const key = o.label.replace(/^(派|选)/, '').slice(0, 1);
        const i = text.indexOf(key);
        return i < 0 ? Infinity : i;
      };
      const first = [...d.options].sort((a, b) => at(a) - at(b))[0];
      return Promise.resolve({ intent: 'answer', choice: at(first) < Infinity ? first.id : null, reason_kind: /秒/.test(text) ? 'time' : 'none', detail: null });
    }
    return new Promise((_, rej) => {
      const t = setTimeout(() => rej(new ModelError('timeout')), 3000);
      signal?.addEventListener('abort', () => {
        clearTimeout(t);
        rej(new ModelError('cancelled'));
      });
    });
  }
}

export async function detectModel(): Promise<ModelAdapter | null> {
  if (HOST === 'page') {
    const sample = await Promise.race([claudeUse<SampleFn>('sample'), new Promise<null>((r) => setTimeout(() => r(null), 12_000))]);
    return sample ? new PageModel(sample) : null;
  }
  try {
    const res = await fetch('./api/model/status', { cache: 'no-store' });
    if (!res.ok) return null;
    const s = (await res.json()) as { available?: boolean; model?: string };
    return s.available ? new ServerModel(`服务器上的 Claude（${s.model ?? ''}）`) : null;
  } catch {
    return null;
  }
}

export function testModel(kind: TestModelKind): ModelAdapter {
  return new TestModel(kind);
}
