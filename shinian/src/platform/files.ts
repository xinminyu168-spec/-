// 导出与导入：Claude 页面用它的下载；独立网页直接下载。两边都可以复制。

import { HOST, claudeUse } from './host';

interface Downloads {
  save(f: { filename: string; data: string | Blob }): Promise<unknown>;
}

export async function saveFile(filename: string, data: string, type = 'application/json'): Promise<'saved' | 'declined' | 'unavailable'> {
  if (HOST === 'page') {
    const dl = await claudeUse<Downloads>('downloads');
    if (!dl) return 'unavailable';
    try {
      await dl.save({ filename, data: new Blob([data], { type }) });
      return 'saved';
    } catch {
      return 'declined';
    }
  }
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return 'saved';
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function readFile(file: File): Promise<string> {
  return file.text();
}
