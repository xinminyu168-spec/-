// 让模型帮忙“理解”和“出主意”：先征得同意、计次、失败退回规则，并且告诉学习者这次是怎么理解的。
import { useCallback } from 'react';
import { useApp } from './ctx';
import { ModelError, MODEL_ERROR_TEXT } from '../platform/model';
import type { PromptPack } from '../core/prompts';
import { Btn, Sheet } from './components/kit';

export function useAskModel() {
  const { platform, store, openSheet, closeSheet } = useApp();

  const consent = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        const done = (v: boolean) => {
          store.setConsent({ cloudModel: v ? 'yes' : 'no' });
          closeSheet();
          resolve(v);
        };
        openSheet(
          <Sheet title="让 Claude 帮我听懂你的话？" onClose={() => done(false)}>
            <p>你打字或口述的回答，我可以请 Claude 帮忙理解（口语、说得断续也行）。对错仍由程序按材料判定。</p>
            <p>
              <b>会发送：</b>当前这一步的题目、选项和你刚说的这句话。
              <br />
              <b>不会发送：</b>你的历史记录、卡片、记忆和其他资料。
            </p>
            <p className="muted">{platform.model?.label}。不同意也能用，会改用本机规则理解，口语说法可能听不太懂。随时可以在「我的 › 许可」改。</p>
            <div className="row gap">
              <Btn kind="primary" id="consent-model-yes" onClick={() => done(true)}>
                可以
              </Btn>
              <Btn kind="ghost" id="consent-model-no" onClick={() => done(false)}>
                只用本机规则
              </Btn>
            </div>
          </Sheet>,
        );
      }),
    [openSheet, closeSheet, store, platform.model],
  );

  /** 返回模型的原始结果（还要经过程序核对），或者不能用时的说明 */
  return useCallback(
    async (p: PromptPack, signal?: AbortSignal): Promise<{ raw?: unknown; note?: string }> => {
      const model = platform.model;
      if (!model) return {};
      let c = store.state.consent.cloudModel;
      if (c === 'unasked') c = (await consent()) ? 'yes' : 'no';
      if (c !== 'yes') return {};
      if (!store.countModelCall()) return { note: MODEL_ERROR_TEXT.limit };
      try {
        return { raw: await model.call(p, signal) };
      } catch (e) {
        const code = e instanceof ModelError ? e.code : 'upstream';
        if (code === 'not_granted') store.setConsent({ cloudModel: 'no' });
        return { note: MODEL_ERROR_TEXT[code] };
      }
    },
    [platform.model, store, consent],
  );
}
