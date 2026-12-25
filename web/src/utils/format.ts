export function formatAgo(iso: string | null, now: number = Date.now()): string {
  if (!iso) return '—';
  const diff = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (diff < 5) return 'только что';
  if (diff < 60) return `${diff} сек назад`;
  const minutes = Math.floor(diff / 60);
  if (minutes < 60) return `${minutes} мин назад`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ч назад`;
  const days = Math.floor(hours / 24);
  return `${days} д назад`;
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('ru-RU');
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU');
}

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
