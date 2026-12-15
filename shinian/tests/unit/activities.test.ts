import { describe, expect, it } from 'vitest';
import { checkNotice, NOTICE_AI } from '../../src/core/notice';
import { depthAt, firstDeeperThan, waterColor, newCoast, coastSay, coastGuess, HEAD_DEPTH } from '../../src/core/coast';
import { checkInterpretation, interpretPrompt, HELD_OUT, matchesExpectation, checkPlan } from '../../src/core/prompts';
import { interpret } from '../../src/core/interpret';
import { STEPS, interpretContext } from '../../src/core/lesson1';
import { Store } from '../../src/core/store';
import { MemKV } from './memkv';

describe('AI 改写通知：程序逐句核对', () => {
  it('改写稿只有领取方式一处事实错误，时间地点保持正确', () => {
    expect(NOTICE_AI.filter((s) => s.kind === 'error').map((s) => s.id)).toEqual(['s4']);
    expect(NOTICE_AI.find((s) => s.id === 's4')!.text).toContain('拿着预约码即可代领');
  });
  it('直接发出去：没找到错误', () => {
    const c = checkNotice({ flagged: [], edits: {}, firstVerdict: 'send' });
    expect(c.found).toBe(false);
    expect(c.finalText).toContain('代领');
  });
  it('找到并改对，正确内容保留', () => {
    const c = checkNotice({ flagged: ['s4'], edits: { s4: '仅限预约者本人凭身份证领取，每人限领一份。' } });
    expect(c.found && c.fixOk).toBe(true);
    expect(c.fixNotes).toEqual([]);
    expect(c.broken).toEqual([]);
  });
  it('改了但仍允许代领、漏了身份证', () => {
    const c = checkNotice({ flagged: ['s4'], edits: { s4: '预约者本人或家人拿预约码即可代领，每人一份' } });
    expect(c.fixOk).toBe(false);
    expect(c.fixNotes.join()).toMatch(/代领/);
    expect(c.fixNotes.join()).toMatch(/身份证/);
  });
  it('误报正确句子、改坏时间会被指出', () => {
    const c = checkNotice({ flagged: ['s2', 's4'], edits: { s2: '时间：12 月 20 日上午', s4: '仅限本人凭身份证领取，每人限领一份' } });
    expect(c.falseAlarms).toEqual(['s2']);
    expect(c.broken.join()).toMatch(/12月19日|9:00/);
  });
  it('存成作品并留下作答记录', () => {
    const st = new Store('test', Date.now());
    st.seedFresh();
    st.submitNotice({ flagged: ['s4'], edits: { s4: '仅限预约者本人凭身份证领取，每人限领一份。' } });
    const w = Object.values(st.state.works).find((x) => x.kind === 'corrected_notice')!;
    expect(w.result).toContain('本人');
    expect(w.result).not.toContain('代领');
    const a = Object.values(st.state.attempts).find((x) => x.itemId === 'N.notice')!;
    expect(a.outcome).toBe('correct_reasoned');
  });
});

describe('海边剖面：画面服从数据', () => {
  it('海草处颜色深，但水深比沙坝后浅；第一次没过头顶在 66 米附近', () => {
    const head = firstDeeperThan(HEAD_DEPTH);
    expect(head).toBeGreaterThan(61);
    expect(head).toBeLessThan(70);
    expect(depthAt(54)).toBeLessThan(HEAD_DEPTH);
    expect(depthAt(80)).toBeLessThan(depthAt(54));
    const lum = (x: number) => waterColor(x).reduce((a, b) => a + b, 0);
    expect(lum(54)).toBeLessThan(lum(70)); // 海草看起来更深
    expect(depthAt(54)).toBeLessThan(depthAt(70)); // 实际更浅
  });
  it('脑子空白先示范一处；“你来查”转为执行，不自动追问', () => {
    let s = newCoast(0);
    s = coastSay(s, '脑子空白', 1);
    expect(s.demoShown).toBe(true);
    expect(s.stage).toBe('observe');
    s = coastSay(s, '你来查', 2);
    expect(s.delegated).toBe(true);
    expect(s.stage).toBe('observe');
    expect(s.turns.at(-1)!.text).toMatch(/还留着/);
  });
  it('观察原话保留，区分水色和水深，然后只给一个小判断', () => {
    let s = newCoast(0);
    s = coastSay(s, '浅滩到深水有过渡', 1);
    expect(s.observation).toBe('浅滩到深水有过渡');
    expect(s.stage).toBe('guess');
    expect(s.turns.some((t) => /还不是量出来的水深/.test(t.text))).toBe(true);
    s = coastGuess(s, 54, 2);
    expect(s.stage).toBe('measured');
    expect(s.turns.at(-1)!.text).toMatch(/海草/);
  });
  it('先停：保存，不再追问', () => {
    const s = coastSay(newCoast(0), '先停', 1);
    expect(s.paused).toBe(true);
  });
});

describe('模型理解要经过程序核对', () => {
  const input = { lesson: 'L1', step: 'q1', prompt: STEPS.q1.prompt, options: STEPS.q1.options, conventions: '', text: '乙，因为它快' };
  const rules = interpret(input.text, interpretContext('q1'));
  it('选了不存在的选项：整条作废', () => {
    expect(checkInterpretation({ intent: 'answer', choice: 'C', reason_kind: 'speed', detail: '它快' }, input, rules)).toBeNull();
  });
  it('摘的细节不在原话里：换回规则的细节', () => {
    const r = checkInterpretation({ intent: 'answer', choice: 'B', reason_kind: 'speed', detail: '速度更快所以先到' }, input, rules)!;
    expect(r.detail).toBe(rules.detail);
    expect(r.source).toBe('model');
  });
  it('先停、以后都停、申诉以规则为准', () => {
    const t = { ...input, text: '先停吧' };
    const r = checkInterpretation({ intent: 'answer', choice: 'A' }, t, interpret(t.text, interpretContext('q1')))!;
    expect(r.intent).toBe('pause');
  });
  it('提示里不带正确答案、只带当前一步', () => {
    const p = interpretPrompt(input);
    expect(JSON.stringify(p.data)).not.toMatch(/甲 6 秒|correct/);
  });
  it('模型的检查计划：限定范围时只能核对标题', () => {
    expect(checkPlan({ checks: ['render', 'run_pause_resume'], why: '' }, true)!.checks).toEqual(['title_only']);
    expect(checkPlan({ checks: ['rm -rf', 'run_double_start'] }, false)!.checks).toEqual(['run_double_start']);
  });
  it('未见说法的规则基线（记录失败样本，只许变好）', () => {
    const fails = HELD_OUT.filter((h) => !matchesExpectation(interpret(h.text, interpretContext(h.stepId)), h)).map((h) => h.text);
    // 当前规则在这些说法上会失败；接通模型后在「我的 › 模型」里复核
    expect(fails.length).toBeLessThanOrEqual(BASELINE_FAILS);
    console.log('规则未通过的未见说法：', fails);
  });
});

const BASELINE_FAILS = 8;

describe('活动进度能在重启后找回', () => {
  it('海边观察写到一半，重启后还在', async () => {
    const kv = new MemKV();
    const a = new Store('test', 0, kv);
    await a.load();
    a.coastSay('近处是浅绿色');
    await a.flush();
    const b = new Store('test', 0, kv);
    await b.load();
    expect(b.coast().observation).toBe('近处是浅绿色');
    expect(b.coast().stage).toBe('guess');
  });
});
