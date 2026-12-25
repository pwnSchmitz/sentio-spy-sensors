import { memo, useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { CSSProperties } from 'react';
import type { Alert, Device, Stats } from '../../types';
import { METRICS, formatValue, metricLabel } from '../../types';
import { formatDateTime } from '../../utils/format';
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
} from '../icons';

const METRIC_ICON: Record<string, (p: { size?: number }) => JSX.Element> = {
  temperature: ThermometerIcon,
  humidity: DropletIcon,
  pressure: GaugeIcon,
};

const METRIC_COLOR: Record<string, string> = {
  temperature: '#fb923c',
  humidity: '#38bdf8',
  pressure: '#a78bfa',
};

/** Сетка 24 часа с интенсивностью — общий хелпер для тепловой карты. */
function useHourly(
  data: { hour: string; count: number }[],
  buckets: number,
): { label: string; count: number }[] {
  return useMemo(() => {
    const map = new Map<string, number>();
    for (const d of data) map.set(d.hour.slice(0, 13), d.count);
    const now = new Date();
    const out: { label: string; count: number }[] = [];
    for (let i = buckets - 1; i >= 0; i -= 1) {
      const d = new Date(now.getTime() - i * 3600_000);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
        d.getUTCDate(),
      ).padStart(2, '0')}T${String(d.getUTCHours()).padStart(2, '0')}`;
      out.push({ label: `${String(d.getUTCHours()).padStart(2, '0')}`, count: map.get(key) ?? 0 });
    }
    return out;
  }, [data, buckets]);
}

const KpiWidget = memo(function KpiWidget({ stats }: { stats: Stats | undefined }) {
  const cards = stats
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
  return (
    <div className="widget-kpi">
      {cards.length === 0
        ? Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="stat-card skeleton" style={{ height: 64 }} />
          ))
        : cards.map((c) => (
            <div key={c.label} className="stat-card">
              <div className="stat-icon" style={{ color: c.color }}>
                <c.icon size={18} />
              </div>
              <div>
                <div className="stat-value">{c.value}</div>
                <div className="stat-label">{c.label}</div>
              </div>
            </div>
          ))}
    </div>
  );
});

const MetricsWidget = memo(function MetricsWidget({ stats }: { stats: Stats | undefined }) {
  const rows = useMemo(() => {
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
    <div className="widget-metrics">
      {rows.length === 0
        ? Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="metric-tile skeleton" style={{ height: 78 }} />
          ))
        : rows.map(({ metric, avg, min, max, count }) => {
            const Icon = METRIC_ICON[metric.key];
            return (
              <div
                key={metric.key}
                className="metric-tile"
                style={{ '--metric-color': METRIC_COLOR[metric.key] } as CSSProperties}
              >
                <div className="metric-tile-icon">
                  <Icon size={16} />
                </div>
                <div className="metric-tile-body">
                  <div className="metric-tile-label">
                    Среднее · {metricLabel(metric.key)}
                  </div>
                  <div className="metric-tile-value">
                    {avg !== null ? avg.toFixed(1) : '—'}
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
  );
});

const HeatmapWidget = memo(function HeatmapWidget({ data }: { data: Stats['alerts_per_hour'] }) {
  const cells = useHourly(data, 24);
  const max = Math.max(1, ...cells.map((c) => c.count));
  return (
    <div className="heatmap">
      {cells.map((c, i) => (
        <div
          key={i}
          className="heatmap-cell"
          title={`${c.label}:00 — оповещений: ${c.count}`}
          style={{ opacity: 0.16 + (c.count / max) * 0.84 }}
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
});

const ActivityWidget = memo(function ActivityWidget({ data }: { data: Stats['telemetry_per_hour'] }) {
  const bars = useHourly(data, 24);
  const max = Math.max(1, ...bars.map((b) => b.count));
  return (
    <div className="bars">
      {bars.map((b, i) => (
        <div key={i} className="bar-col" title={`${b.label}:00 — ${b.count} точек`}>
          <div className="bar" style={{ height: `${Math.max(3, (b.count / max) * 96)}px` }} />
          {i % 6 === 0 && <span className="bar-label muted small">{b.label}</span>}
        </div>
      ))}
    </div>
  );
});

const TopRulesWidget = memo(function TopRulesWidget({ stats }: { stats: Stats | undefined }) {
  if (!stats || stats.top_rules.length === 0) {
    return <div className="empty">Нарушений не было</div>;
  }
  return (
    <ul className="dash-list">
      {stats.top_rules.map((r) => (
        <li key={r.rule_id}>
          <span className="badge alert">{r.count}×</span>
          <span className="dash-list-name">{r.device_name}</span>
          <span className="muted">{metricLabel(r.metric)}</span>
        </li>
      ))}
    </ul>
  );
});

const AlertsWidget = memo(function AlertsWidget({ alerts }: { alerts: Alert[] }) {
  const list = alerts.slice(0, 6);
  if (list.length === 0) return <div className="empty">Оповещений не было</div>;
  return (
    <ul className="dash-list">
      {list.map((a) => (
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
  );
});

const OfflineWidget = memo(function OfflineWidget({ devices }: { devices: Device[] }) {
  const offline = devices.filter((d) => !d.online).slice(0, 6);
  return (
    <div>
      <div className="muted small" style={{ marginBottom: 6 }}>
        {offline.length} шт
      </div>
      {offline.length === 0 ? (
        <div className="empty">
          <ActivityIcon size={16} /> Все датчики на связи
        </div>
      ) : (
        <ul className="dash-list">
          {offline.map((d) => (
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
  );
});

export interface WidgetData {
  stats?: Stats;
  devices: Device[];
  alerts: Alert[];
}

export const WIDGET_RENDER: Record<string, (d: WidgetData) => React.ReactNode> = {
  kpi: (d) => <KpiWidget stats={d.stats} />,
  metrics: (d) => <MetricsWidget stats={d.stats} />,
  heatmap: (d) => <HeatmapWidget data={d.stats?.alerts_per_hour ?? []} />,
  activity: (d) => <ActivityWidget data={d.stats?.telemetry_per_hour ?? []} />,
  top: (d) => <TopRulesWidget stats={d.stats} />,
  alerts: (d) => <AlertsWidget alerts={d.alerts} />,
  offline: (d) => <OfflineWidget devices={d.devices} />,
};

export const WIDGET_TITLES: Record<string, string> = {
  kpi: 'KPI',
  metrics: 'Средние по метрикам',
  heatmap: 'Оповещения за 24 часа',
  activity: 'Активность датчиков',
  top: 'Топ нарушений',
  alerts: 'Последние оповещения',
  offline: 'Устройства без связи',
};

export const WIDGET_ICONS: Record<string, (p: { size?: number }) => JSX.Element> = {
  kpi: CpuIcon,
  metrics: GaugeIcon,
  heatmap: BellIcon,
  activity: ActivityIcon,
  top: BoltIcon,
  alerts: BellIcon,
  offline: WifiIcon,
};

