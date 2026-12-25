import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { alertsApi } from '../api/alerts';
import { statsApi } from '../api/stats';
import { sensorsApi } from '../api/sensors';
import { useAuth } from '../auth/AuthContext';
import { formatValue, metricLabel } from '../types';
import { CheckIcon } from '../components/icons';
import { cx, formatDateTime } from '../utils/format';

type Tab = 'active' | 'all';

/** Частота оповещений по часам за 24 часа (из /api/stats). */
function AlertBars({ data }: { data: { hour: string; count: number }[] }) {
  const { bars, max } = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of data) map.set(d.hour.slice(0, 13), d.count);
    const now = new Date();
    const out: { label: string; count: number }[] = [];
    let mx = 1;
    for (let i = 23; i >= 0; i -= 1) {
      const d = new Date(now.getTime() - i * 3600_000);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
        d.getUTCDate(),
      ).padStart(2, '0')}T${String(d.getUTCHours()).padStart(2, '0')}`;
      const count = map.get(key) ?? 0;
      mx = Math.max(mx, count);
      out.push({ label: `${String(d.getUTCHours()).padStart(2, '0')}`, count });
    }
    return { bars: out, max: mx };
  }, [data]);

  return (
    <div className="bars">
      {bars.map((b, i) => (
        <div key={i} className="bar-col" title={`${b.label}:00 — оповещений: ${b.count}`}>
          <div
            className="bar bar-alert"
            style={{ height: `${Math.max(3, (b.count / max) * 120)}px` }}
          />
          {i % 6 === 0 && <span className="bar-label muted small">{b.label}</span>}
        </div>
      ))}
    </div>
  );
}

export default function AlertsPage() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('active');
  const [deviceFilter, setDeviceFilter] = useState<number | 'all'>('all');
  const [metricFilter, setMetricFilter] = useState<string>('all');

  const { data: alerts = [], isLoading } = useQuery({
    queryKey: ['alerts'],
    queryFn: alertsApi.list,
    refetchInterval: 10_000,
  });
  const { data: stats } = useQuery({ queryKey: ['stats'], queryFn: statsApi.overview });
  const { data: devices = [] } = useQuery({ queryKey: ['sensors'], queryFn: sensorsApi.list });

  const active = useMemo(() => alerts.filter((a) => !a.acknowledged), [alerts]);

  const shown = useMemo(() => {
    let list = tab === 'active' ? active : alerts;
    if (deviceFilter !== 'all') list = list.filter((a) => a.device_id === deviceFilter);
    if (metricFilter !== 'all') list = list.filter((a) => a.metric === metricFilter);
    return list;
  }, [tab, active, alerts, deviceFilter, metricFilter]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['alerts'] });
  const ackMut = useMutation({
    mutationFn: (id: number) => alertsApi.acknowledge(id),
    onSuccess: invalidate,
  });
  const ackAllMut = useMutation({
    mutationFn: async () => {
      await Promise.all(active.map((a) => alertsApi.acknowledge(a.id)));
    },
    onSuccess: invalidate,
  });

  return (
    <section>
      <div className="page-head">
        <h2>Оповещения</h2>
        <span className="muted">
          {active.length} активных · {alerts.length} всего
        </span>
        <div className="view-toggle">
          <button className={cx(tab === 'active' && 'active')} onClick={() => setTab('active')}>
            Активные
          </button>
          <button className={cx(tab === 'all' && 'active')} onClick={() => setTab('all')}>
            Все
          </button>
        </div>
        {isAdmin && active.length > 0 && (
          <button onClick={() => ackAllMut.mutate()} disabled={ackAllMut.isPending}>
            <CheckIcon size={15} /> Подтвердить все
          </button>
        )}
      </div>

      <div className="card fade-up" style={{ marginBottom: 16 }}>
        <div className="card-title-row">
          <h3>Частота за 24 часа</h3>
          <span className="muted small">по часу</span>
        </div>
        {stats ? (
          <AlertBars data={stats.alerts_per_hour} />
        ) : (
          <div className="skeleton" style={{ height: 150 }} />
        )}
      </div>

      <div className="toolbar">
        <select
          value={deviceFilter}
          onChange={(e) =>
            setDeviceFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
          }
          title="Фильтр по датчику"
        >
          <option value="all">Все датчики</option>
          {devices.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          value={metricFilter}
          onChange={(e) => setMetricFilter(e.target.value)}
          title="Фильтр по метрике"
        >
          <option value="all">Все метрики</option>
          <option value="temperature">Температура</option>
          <option value="humidity">Влажность</option>
          <option value="pressure">Давление</option>
        </select>
        <span className="muted small">показано {shown.length}</span>
      </div>

      {isLoading && <div className="loading">Загрузка…</div>}
      {!isLoading && shown.length === 0 && (
        <div className="empty">
          {tab === 'active' ? 'Активных оповещений нет' : 'Оповещений пока не было'}
        </div>
      )}

      {shown.length > 0 && (
        <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Время</th>
              <th>Датчик</th>
              <th>Метрика</th>
              <th>Значение</th>
              <th>Статус</th>
              {isAdmin && <th />}
            </tr>
          </thead>
          <tbody>
            {shown.map((a) => (
              <tr key={a.id} className={cx(!a.acknowledged && 'row-alert')}>
                <td>{formatDateTime(a.triggered_at)}</td>
                <td>{a.device_name}</td>
                <td>{metricLabel(a.metric)}</td>
                <td>{formatValue(a.value)}</td>
                <td>
                  <span className={a.acknowledged ? 'badge offline' : 'badge alert'}>
                    {a.acknowledged ? 'подтверждено' : 'новое'}
                  </span>
                </td>
                {isAdmin && (
                  <td>
                    {!a.acknowledged && (
                      <button onClick={() => ackMut.mutate(a.id)}>Подтвердить</button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </section>
  );
}
