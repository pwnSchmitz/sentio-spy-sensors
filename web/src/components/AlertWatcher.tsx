import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { alertsApi } from '../api/alerts';
import { useToast } from '../toast/ToastContext';
import { useAuth } from '../auth/AuthContext';
import { metricLabel } from '../types';

/**
 * Следит за появлением новых оповещений и показывает тост —
 * работает на всех страницах, поэтому живёт в App.
 */
export default function AlertWatcher() {
  const { toast } = useToast();
  const { user } = useAuth();
  const seen = useRef<Set<number>>(new Set());
  const { data } = useQuery({
    queryKey: ['alerts'],
    queryFn: alertsApi.list,
    refetchInterval: 10_000,
    enabled: Boolean(user),
  });

  useEffect(() => {
    if (!data) return;
    const fresh = data.filter((a) => !a.acknowledged && !seen.current.has(a.id));
    if (seen.current.size > 0) {
      for (const a of fresh) {
        toast(
          `Новое оповещение: ${a.device_name} — ${metricLabel(a.metric)} ${a.value}`,
          'error',
        );
      }
    }
    for (const a of data) seen.current.add(a.id);
  }, [data, toast]);

  return null;
}
