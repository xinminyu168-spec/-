// 口述输入：Claude 页面用它的听写；独立网页用浏览器的语音识别（安卓 Chrome 会经过谷歌的识别服务）。
// 都没有时隐藏话筒，输入法自带的语音键照样能用。

import { HOST, claudeUse } from './host';

export interface DictationHandlers {
  onPartial(text: string): void;
  onFinal(text: string): void;
  onState(state: 'listening' | 'idle', reason?: string): void;
}

export interface Dictation {
  kind: 'page' | 'browser';
  note: string;
  start(h: DictationHandlers): Promise<void>;
  stop(): Promise<void>;
}

interface PageDictation {
  start(): Promise<void>;
  stop(): Promise<void>;
  onPartial(fn: (e: { text: string }) => void): unknown;
  onFinal(fn: (e: { text: string }) => void): unknown;
  onState(fn: (e: { state: string; reason?: string }) => void): unknown;
}

class PageDict implements Dictation {
  kind = 'page' as const;
  note = '用 Claude 的听写，声音只用来转成文字';
  private h?: DictationHandlers;
  constructor(private d: PageDictation) {
    d.onPartial(({ text }) => this.h?.onPartial(text));
    d.onFinal(({ text }) => this.h?.onFinal(text));
    d.onState(({ state, reason }) => this.h?.onState(state === 'listening' ? 'listening' : 'idle', reason));
  }
  start(h: DictationHandlers) {
    this.h = h;
    return this.d.start();
  }
  stop() {
    return this.d.stop();
  }
}

interface SR {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
}

class BrowserDict implements Dictation {
  kind = 'browser' as const;
  note = '用浏览器的语音识别（安卓 Chrome 会把声音发给谷歌转文字）';
  private sr?: SR;
  constructor(private Ctor: new () => SR) {}
  start(h: DictationHandlers) {
    const sr = new this.Ctor();
    this.sr = sr;
    sr.lang = 'zh-CN';
    sr.continuous = true;
    sr.interimResults = true;
    sr.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) h.onFinal(r[0].transcript);
        else interim += r[0].transcript;
      }
      h.onPartial(interim);
    };
    sr.onend = () => h.onState('idle', 'stopped');
    sr.onerror = (e) => h.onState('idle', e.error);
    try {
      sr.start();
      h.onState('listening');
      return Promise.resolve();
    } catch (e) {
      return Promise.reject(e);
    }
  }
  async stop() {
    this.sr?.stop();
  }
}

export async function detectDictation(): Promise<Dictation | null> {
  if (HOST === 'page') {
    const d = await Promise.race([claudeUse<PageDictation>('dictation'), new Promise<null>((r) => setTimeout(() => r(null), 12_000))]);
    return d ? new PageDict(d) : null;
  }
  const g = globalThis as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  const Ctor = g.SpeechRecognition ?? g.webkitSpeechRecognition;
  return Ctor ? new BrowserDict(Ctor) : null;
}
