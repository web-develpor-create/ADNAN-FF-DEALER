/** Client-safe formatting helpers (no Node-only imports). */

export function formatPKR(amount: number): string {
  return `PKR ${new Intl.NumberFormat('en-PK').format(amount)}`;
}

export function formatDate(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function timeAgo(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  const seconds = Math.floor((Date.now() - d.getTime()) / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days > 1 ? 's' : ''} ago`;
  return formatDate(d);
}

export function isRecentlyActive(value: string | Date | null, seconds = 120): boolean {
  if (!value) return false;
  const d = typeof value === 'string' ? new Date(value) : value;
  return Date.now() - d.getTime() < seconds * 1000;
}

/** Client-safe label for wallet top-up payment methods. */
export const METHOD_LABEL: Record<string, string> = {
  jazzcash: 'JazzCash',
  easypaisa: 'EasyPaisa'
};
