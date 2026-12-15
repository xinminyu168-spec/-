// 启动：读当前档案 → 打开存储 → 载入记录 → 显示。模型和听写在后台探测，不挡第一屏。
import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Store } from './core/store';
import type { ProfileId } from './core/types';
import { HOST } from './platform/host';
import { openStorage } from './platform/storage';
import { detectModel, testModel, type ModelAdapter } from './platform/model';
import { detectDictation } from './platform/dictation';
import type { Dictation } from './platform/dictation';
import { AppProvider, type ModelMode, type Platform } from './ui/ctx';
import { App, ErrorBoundary } from './ui/app';
import type { KV } from './core/store';
import './styles.css';

const PROFILE_KEY = 'shinian:profile';

function readProfile(): ProfileId {
  try {
    const p = localStorage.getItem(PROFILE_KEY);
    if (p === 'me' || p === 'sample' || p === 'test') return p;
  } catch {
    /* 存不了就用本人档案 */
  }
  return 'me';
}

function writeProfile(p: ProfileId) {
  try {
    localStorage.setItem(PROFILE_KEY, p);
  } catch {
    /* 下次打开回到本人档案 */
  }
}

async function open(profile: ProfileId): Promise<{ store: Store; kv: KV }> {
  const kv = await openStorage(profile, HOST);
  const store = new Store(profile, Date.now(), kv);
  await store.load();
  return { store, kv };
}

function Root() {
  const [boot, setBoot] = useState<{ store: Store; kv: KV } | null>(null);
  const [error, setError] = useState('');
  const [model, setModel] = useState<ModelAdapter | null>(null);
  const [dictation, setDictation] = useState<Dictation | null>(null);
  const [modelMode, setModelMode] = useState<ModelMode>('real');

  useEffect(() => {
    open(readProfile()).then(setBoot, (e) => setError(String(e?.message ?? e)));
    detectModel().then(setModel, () => setModel(null));
    detectDictation().then(setDictation, () => setDictation(null));
  }, []);

  const platform: Platform | null = useMemo(
    () =>
      boot
        ? {
            model: modelMode === 'real' ? model : testModel(modelMode),
            dictation,
            kv: boot.kv,
            host: HOST,
          }
        : null,
    [boot, model, dictation, modelMode],
  );

  const switchProfile = async (p: ProfileId) => {
    if (!boot) return;
    await boot.store.flush();
    writeProfile(p);
    setModelMode('real');
    setBoot(null);
    location.replace('#today');
    try {
      setBoot(await open(p));
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    }
  };

  if (error)
    return (
      <div className="boot" role="alert">
        <p>打不开记录：{error}</p>
        <button type="button" className="btn btn-primary" onClick={() => location.reload()}>
          再试一次
        </button>
      </div>
    );
  if (!boot || !platform)
    return (
      <div className="boot" aria-busy="true">
        <div className="boot-mark" aria-hidden />
        <p>正在打开你的记录…</p>
      </div>
    );
  return (
    <AppProvider key={boot.store.state.meta.profileId} store={boot.store} platform={platform} switchProfile={switchProfile} modelMode={modelMode} setModelMode={(m) => setModelMode(boot.store.state.meta.profileId === 'test' ? m : 'real')}>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </AppProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
