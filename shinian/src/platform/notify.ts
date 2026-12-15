// 系统通知：另外征得许可，而且只在应用开着（哪怕在后台）时能弹出。做不到的地方直接说明。

export type NotifyState = 'unsupported' | 'default' | 'granted' | 'denied';

export function notifyState(): NotifyState {
  const N = (globalThis as { Notification?: { permission: NotificationPermission } }).Notification;
  if (!N) return 'unsupported';
  return N.permission as NotifyState;
}

export async function askNotify(): Promise<NotifyState> {
  const N = (globalThis as { Notification?: typeof Notification }).Notification;
  if (!N) return 'unsupported';
  try {
    return (await N.requestPermission()) as NotifyState;
  } catch {
    return 'unsupported';
  }
}

export function showNotification(title: string, body: string, onClick: () => void): boolean {
  if (notifyState() !== 'granted') return false;
  try {
    const n = new Notification(title, { body, tag: title });
    n.onclick = () => {
      window.focus();
      onClick();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}
