import { describe, it, expect } from 'vitest';
import { Store } from '../../src/core/store';
import { seedSample } from '../../src/core/sample';
import { levelsFor } from '../../src/core/evidence';
import { LESSON1 } from '../../src/core/lesson1';
import { MemKV } from './memkv';

describe('打开档案时不乱写', () => {
  it('新档案打开后不写入任何东西；第一次操作时连同初始内容一起保存', async () => {
    const kv = new MemKV();
    const a = new Store('me', Date.now(), kv);
    await a.load();
    await a.flush();
    expect(Object.keys(await kv.loadAll())).toHaveLength(0);
    a.startLesson(3);
    await a.flush();
    const keys = Object.keys(await kv.loadAll());
    expect(keys).toContain('meta');
    expect(keys.some((k) => k.startsWith('memories/'))).toBe(true);
    expect(keys.some((k) => k.startsWith('sessions/'))).toBe(true);
    const b = new Store('me', Date.now(), kv);
    await b.load();
    expect(Object.keys(b.state.sessions)).toHaveLength(1);
  });
});

describe('样例档案', () => {
  it('只能放进样例档案，不进本人档案', () => {
    const me = new Store('me');
    expect(seedSample(me)).toBe(false);
    expect(Object.keys(me.state.attempts)).toHaveLength(0);
  });
  it('样例里有一节课、两份练习、一次隔天复测，时间标为模拟', () => {
    const st = new Store('sample');
    st.seedFresh();
    expect(seedSample(st)).toBe(true);
    const sessions = Object.values(st.state.sessions);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].status).toBe('done');
    expect(st.activity('p_notice')).toBeTruthy();
    expect(st.coast().stage).toBe('measured');
    expect(Object.values(st.state.retests).filter((g) => g.finishedAt)).toHaveLength(1);
    const retained = levelsFor(st.state, LESSON1.family).find((l) => l.key === 'retained')!;
    expect(retained.status).toBe('yes');
    expect(retained.summary).toContain('模拟');
    // 再放一次不会重复
    expect(seedSample(st)).toBe(false);
  });
});
