import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { sensorsApi } from '../api/sensors';
import { alertsApi } from '../api/alerts';
import { statsApi } from '../api/stats';
import type { Metric, Stats } from '../types';
import { METRICS, formatValue, metricLabel } from '../types';
import { formatDateTime } from '../utils/format';
import AnimatedNumber from '../components/AnimatedNumber';
import {
  ActivityIcon,
  ArrowRightIcon,
  BellIcon,
  BoltIcon,
  CpuIcon,
  DropletIcon,
  GaugeIcon,
  ThermometerIcon,
  WifiIcon,
} from '../components/icons';

const METRIC_ICON: Record<Metric, (p: { size?: number }) => JSX.Element> = {
  temperature: ThermometerIcon,
  humidity: DropletIcon,
  pressure: GaugeIcon,
};

const METRIC_COLOR: Record<Metric, string> = {
  temperature: '#fb923c',
  humidity: '#38bdf8',
  pressure: '#a78bfa',
};

function useNow(stepMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), stepMs);
    return () => window.clearInterval(t);
  }, [stepMs]);
  return now;
}

/** Тепловая карта числа оповещений по часам за последние 24 часа. */
function AlertHeatmap({ data }: { data: Stats['alerts_per_hour'] }) {
  const { cells, max } = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of data) map.set(d.hour.slice(0, 13), d.count);
    const now = new Date();
    const out: { label: string; count: number }[] = [];
    let mx = 1;
    for (let i = 23; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 3600_000);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
        d.getUTCDate(),
      ).padStart(2, '0')}T${String(d.getUTCHours()).padStart(2, '0')}`;
      const count = map.get(key) ?? 0;
      mx = Math.max(mx, count);
      out.push({ label: `${String(d.getUTCHours()).padStart(2, '0')}:00`, count });
    }
    return { cells: out, max: mx };
  }, [data]);

  return (
    <div className="heatmap">
      {cells.map((c, i) => (
        <div
          key={i}
          className="heatmap-cell"
          title={`${c.label} — оповещений: ${c.count}`}
          style={{ opacity: 0.18 + (c.count / max) * 0.82 }}
        >
          <span className="heatmap-count">{c.count || ''}</span>
        </div>
      ))}
      <div className="heatmap-axis muted small">
        <span>24 ч назад</span>
        <span>сейчас</span>
      </div>
    </div>
  );
}

/** Мини-график активности телеметрии по часам. */
function TelemetryBars({ data }: { data: Stats['telemetry_per_hour'] }) {
  const { bars, max } = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of data) map.set(d.hour.slice(0, 13), d.count);
    const now = new Date();
    const out: { label: string; count: number }[] = [];
    let mx = 1;
    for (let i = 23; i >= 0; i--) {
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
    <div className="bars" title="Точек телеметрии по часам за 24 часа">
      {bars.map((b, i) => (
        <div key={i} className="bar-col" title={`${b.label}:00 — ${b.count} точек`}>
          <div
            className="bar"
            style={{ height: `${Math.max(3, (b.count / max) * 120)}px` }}
          />
          {i % 6 === 0 && <span className="bar-label muted small">{b.label}</span>}
        </div>
      ))}
    </div>
  );
}

export default function DashboardPage() {
  const queryClient = useQueryClient();
  const now = useNow(1000);
  const [updatedAt, setUpdatedAt] = useState(() => Date.now());

  const {
    data: stats,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['stats'],
    queryFn: statsApi.overview,
    refetchInterval: 10_000,
  });

  useEffect(() => {
    if (stats) setUpdatedAt(Date.now());
  }, [stats]);

  const { data: devices = [] } = useQuery({
    queryKey: ['sensors'],
    queryFn: sensorsApi.list,
    refetchInterval: 10_000,
  });
  const { data: alerts = [] } = useQuery({
    queryKey: ['alerts'],
    queryFn: alertsApi.list,
    refetchInterval: 10_000,
  });

  const offline = devices.filter((d) => !d.online);
  const lastAlerts = alerts.slice(0, 5);
  const secondsAgo = Math.max(0, Math.round((now - updatedAt) / 1000));

  const statCards = stats
    ? [
        { label: 'Датчики', value: stats.devices_total, icon: CpuIcon, color: '#4ade80' },
        { label: 'Онлайн', value: stats.devices_online, icon: WifiIcon, color: '#4ade80' },
        {
          label: 'Офлайн',
          value: stats.devices_total - stats.devices_online,
          icon: WifiIcon,
          color: '#f87171',
        },
        {
          label: 'Активные оповещения',
          value: stats.alerts_active,
          icon: BellIcon,
          color: '#fbbf24',
        },
      ]
    : [];

  const metrics = useMemo(() => {
    if (!stats) return [];
    return METRICS.map((m) => {
      const s = stats.metrics.find((x) => x.metric === m.key);
      return {
        metric: m,
        avg: s?.avg ?? null,
        min: s?.min ?? null,
        max: s?.max ?? null,
        count: s?.count ?? 0,
      };
    });
  }, [stats]);

  return (
    <section>
      <div className="page-head">
        <h2>Дашборд</h2>
        <span className="muted small">
          обновлено{' '}
          <span className="live-updated">
            {secondsAgo < 2 ? 'только что' : `${secondsAgo} сек назад`}
          </span>
        </span>
        <button
          className="icon-button"
          onClick={() => {
            queryClient.invalidateQueries({ queryKey: ['stats'] });
            queryClient.invalidateQueries({ queryKey: ['sensors'] });
            queryClient.invalidateQueries({ queryKey: ['alerts'] });
          }}
          title="Обновить данные"
        >
          <ActivityIcon size={16} />
        </button>
      </div>

      {isLoading && (
        <div className="stat-grid">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="stat-card skeleton" style={{ height: 74 }} />
          ))}
        </div>
      )}
      {isError && <div className="error">Не удалось загрузить статистику</div>}

      {stats && (
        <>
          <div className="stat-grid">
            {statCards.map((s, i) => (
              <div
                key={s.label}
                className="stat-card fade-up"
                style={{ animationDelay: `${i * 60}ms` }}
              >
                <div className="stat-icon" style={{ color: s.color }}>
                  <s.icon size={20} />
                </div>
                <div>
                  <div className="stat-value">
                    <AnimatedNumber value={s.value} decimals={0} />
                  </div>
                  <div className="stat-label">{s.label}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="metric-tiles" style={{ marginTop: 16 }}>
            {metrics.map(({ metric, avg, min, max, count }, i) => {
              const Icon = METRIC_ICON[metric.key];
              return (
                <div
                  key={metric.key}
                  className="metric-tile fade-up"
                  style={
                    {
                      animationDelay: `${120 + i * 60}ms`,
                      '--metric-color': METRIC_COLOR[metric.key],
                    } as CSSProperties
                  }
                >
                  <div className="metric-tile-icon">
                    <Icon size={18} />
                  </div>
                  <div className="metric-tile-body">
                    <div className="metric-tile-label">
                      Среднее · {metricLabel(metric.key)}
                    </div>
                    <div className="metric-tile-value">
                      <AnimatedNumber value={avg} decimals={1} />
                      <span className="metric-tile-unit">{metric.unit}</span>
                    </div>
                    <div className="muted small">
                      {count > 0
                        ? `мин ${formatValue(min)} · макс ${formatValue(max)} · ${count} точек`
                        : 'нет данных'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="dash-panels">
            <div className="card fade-up" style={{ animationDelay: '200ms' }}>
              <div className="card-title-row">
                <h3>Оповещения за 24 часа</h3>
                <span className="muted small">интенсивность по часам</span>
              </div>
              <AlertHeatmap data={stats.alerts_per_hour} />
            </div>

            <div className="card fade-up" style={{ animationDelay: '260ms' }}>
              <div className="card-title-row">
                <h3>Активность датчиков</h3>
                <span className="muted small">точки телеметрии по часам</span>
              </div>
              <TelemetryBars data={stats.telemetry_per_hour} />
            </div>

            <div className="card fade-up" style={{ animationDelay: '320ms' }}>
              <div className="card-title-row">
                <h3>Топ нарушений</h3>
                <BoltIcon size={15} />
              </div>
              {stats.top_rules.length === 0 ? (
                <div className="empty">Нарушений не было</div>
              ) : (
                <ul className="dash-list">
                  {stats.top_rules.map((r) => (
                    <li key={r.rule_id}>
                      <span className="badge alert">{r.count}×</span>
                      <span className="dash-list-name">{r.device_name}</span>
                      <span className="muted">{metricLabel(r.metric)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="detail-grid" style={{ marginTop: 16 }}>
            <div className="card fade-up" style={{ animationDelay: '380ms' }}>
              <div className="card-title-row">
                <h3>Последние оповещения</h3>
                <Link to="/alerts" className="muted small">
                  все <ArrowRightIcon size={12} />
                </Link>
              </div>
              {lastAlerts.length === 0 ? (
                <div className="empty">Оповещений не было</div>
              ) : (
                <ul className="dash-list">
                  {lastAlerts.map((a) => (
                    <li key={a.id}>
                      <span className={a.acknowledged ? 'badge offline' : 'badge alert'}>
                        {a.acknowledged ? 'подтверждено' : 'новое'}
                      </span>
                      <span className="dash-list-name">{a.device_name}</span>
                      <span className="muted">
                        {metricLabel(a.metric)} {formatValue(a.value)}
                      </span>
                      <span className="muted small">{formatDateTime(a.triggered_at)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card fade-up" style={{ animationDelay: '440ms' }}>
              <div className="card-title-row">
                <h3>Устройства без связи</h3>
                <span className="muted small">{offline.length} шт</span>
              </div>
              {offline.length === 0 ? (
                <div className="empty">
                  <ActivityIcon size={16} /> Все датчики на связи
                </div>
              ) : (
                <ul className="dash-list">
                  {offline.slice(0, 6).map((d) => (
                    <li key={d.id}>
                      <span className="offline-dot" />
                      <Link to={`/sensors/${d.id}`} className="dash-list-name">
                        {d.name}
                      </Link>
                      <span className="muted small">{d.device_key}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
