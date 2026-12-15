// 返回手势：面板、弹层打开时先关它们，再退回上一页。

type Handler = () => void;
const stack: { id: number; fn: Handler }[] = [];
let seq = 0;
let ignoreNext = 0;

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (ignoreNext > 0) {
      ignoreNext--;
      return;
    }
    const top = stack.pop();
    top?.fn();
  });
}

/** 打开一个能被返回手势关掉的东西；返回值用来主动关（会同步退掉那条历史） */
export function pushBack(fn: Handler): () => void {
  const id = ++seq;
  stack.push({ id, fn });
  try {
    history.pushState({ shinianLayer: id }, '');
  } catch {
    /* 有的环境不允许，忽略 */
  }
  return () => {
    const i = stack.findIndex((s) => s.id === id);
    if (i < 0) return;
    stack.splice(i, 1);
    try {
      if ((history.state as { shinianLayer?: number } | null)?.shinianLayer === id) {
        ignoreNext++;
        history.back();
      }
    } catch {
      /* ignore */
    }
  };
}

export function layersOpen(): number {
  return stack.length;
}
