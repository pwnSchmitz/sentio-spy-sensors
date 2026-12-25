import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { sensorsApi } from '../api/sensors';
import { rulesApi } from '../api/rules';
import { alertsApi } from '../api/alerts';
import { getToken } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import { useToast } from '../toast/ToastContext';
import { useDeviceSocket } from '../ws/useDeviceSocket';
import SensorChart from '../components/SensorChart';
import type { ChartRow, SeriesDef } from '../components/SensorChart';
import SensorConsole from '../components/SensorConsole';
import AnimatedNumber from '../components/AnimatedNumber';
import {
  ActivityIcon,
  ArrowLeftIcon,
  CameraIcon,
  CopyIcon,
  CpuIcon,
  DropletIcon,
  DownloadIcon,
  GaugeIcon,
  MapPinIcon,
  PauseIcon,
  PlayIcon,
  RefreshIcon,
  ThermometerIcon,
  TrendDownIcon,
  TrendUpIcon,
  WifiIcon,
} from '../components/icons';
import { cx, formatAgo, formatDateTime, formatTime } from '../utils/format';
import { downloadChartPng, linearTrend, trendValue } from '../utils/chart';
import { copyText } from '../utils/clipboard';
import type { Metric, TelemetryPoint } from '../types';
import { METRICS, metricLabel, metricUnit } from '../types';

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

const RANGES = [
  { key: '15m', label: '15 мин', ms: 15 * 60_000 },
  { key: '1h', label: '1 час', ms: 60 * 60_000 },
  { key: '6h', label: '6 ч', ms: 6 * 3_600_000 },
  { key: '24h', label: '24 ч', ms: 24 * 3_600_000 },
] as const;

type RangeKey = (typeof RANGES)[number]['key'];

function UpdatedAgo({ iso }: { iso: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <span>{formatAgo(iso, now)}</span>;
}

export default function SensorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const deviceId = Number(id);
  const navigate = useNavigate();
  const { isAdmin, user } = useAuth();
  const { setTheme } = useTheme();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const chartRef = useRef<HTMLDivElement>(null);

  const [metric, setMetric] = useState<Metric>('temperature');
  const [range, setRange] = useState<RangeKey>('1h');
  const [live, setLive] = useState<TelemetryPoint[]>([]);
  const [copied, setCopied] = useState(false);
  const [paused, setPaused] = useState(false);
  const [socketReset, setSocketReset] = useState(0);
  const [compareId, setCompareId] = useState<number | null>(null);
  const [showTrend, setShowTrend] = useState(true);
  const [showForecast, setShowForecast] = useState(false);

  const { data: devices = [] } = useQuery({
    queryKey: ['sensors'],
    queryFn: sensorsApi.list,
    refetchInterval: 15_000,
  });
  const device = devices.find((d) => d.id === deviceId);
  const compareDevice = devices.find((d) => d.id === compareId);

  const rangeMs = RANGES.find((r) => r.key === range)?.ms ?? 3_600_000;
  const from = useMemo(() => new Date(Date.now() - rangeMs).toISOString(), [rangeMs]);

  const { data: history = [], isLoading } = useQuery({
    queryKey: ['telemetry', deviceId, metric, range],
    queryFn: () => sensorsApi.telemetry(deviceId, metric, from),
    enabled: deviceId > 0,
  });

  const { data: compareHistory = [] } = useQuery({
    queryKey: ['compare', compareId, metric, range],
    queryFn: () => sensorsApi.telemetry(compareId as number, metric, from),
    enabled: compareId !== null && compareId > 0,
  });

  const { data: rules = [] } = useQuery({ queryKey: ['rules'], queryFn: rulesApi.list });
  const { data: alerts = [] } = useQuery({
    queryKey: ['alerts'],
    queryFn: alertsApi.list,
    refetchInterval: 10_000,
  });

  const { connected, lastMessageAt } = useDeviceSocket(
    device?.device_key,
    getToken(),
    useCallback(
      (msg) => {
        if (paused || msg.device_id !== deviceId || msg.metric !== metric) return;
        setLive((prev) => [...prev, { ts: msg.ts, value: msg.value }].slice(-800));
      },
      [deviceId, metric, paused],
    ),
    socketReset,
  );

  const chartData = useMemo(
    () => [...history, ...live].sort((a, b) => a.ts.localeCompare(b.ts)).slice(-800),
    [history, live],
  );

  const trend = useMemo(() => linearTrend(chartData), [chartData]);
  const baseMs = useMemo(
    () => (chartData.length > 0 ? new Date(chartData[0].ts).getTime() : 0),
    [chartData],
  );

  const rows = useMemo<ChartRow[]>(() => {
    const map = new Map<string, ChartRow>();
    const ensure = (ts: string): ChartRow => {
      let row = map.get(ts);
      if (!row) {
        row = { ts };
        map.set(ts, row);
      }
      return row;
    };
    for (const p of chartData) {
      const row = ensure(p.ts);
      row[metric] = p.value;
      if (showTrend && trend) row.trend = trendValue(trend, p.ts, baseMs);
    }
    if (compareId !== null) {
      for (const p of compareHistory) {
        const row = ensure(p.ts);
        row.compare = p.value;
      }
    }
    if (showForecast && trend && chartData.length > 1) {
      const last = new Date(chartData[chartData.length - 1].ts).getTime();
      const future = new Date(last + 3600_000).toISOString();
      ensure(future).forecast = trendValue(trend, future, baseMs);
    }
    return Array.from(map.values()).sort((a, b) => a.ts.localeCompare(b.ts));
  }, [chartData, compareHistory, compareId, metric, showTrend, showForecast, trend, baseMs]);

  const series = useMemo<SeriesDef[]>(() => {
    const list: SeriesDef[] = [
      {
        key: metric,
        label: device?.name ?? metricLabel(metric),
        color: METRIC_COLOR[metric],
        fill: true,
      },
    ];
    if (compareId !== null) {
      list.push({
        key: 'compare',
        label: compareDevice?.name ?? 'сравнение',
        color: '#94a3b8',
        dashed: true,
        fill: false,
      });
    }
    return list;
  }, [compareDevice?.name, compareId, device?.name, metric]);

  const stats = useMemo(() => {
    if (chartData.length === 0) return { min: null, max: null, avg: null, count: 0 };
    const values = chartData.map((p) => p.value);
    return {
      min: Math.min(...values),
      max: Math.max(...values),
      avg: values.reduce((acc, v) => acc + v, 0) / values.length,
      count: chartData.length,
    };
  }, [chartData]);

  const current = useMemo(() => {
    if (live.length > 0) return live[live.length - 1].value;
    if (history.length > 0) return history[history.length - 1].value;
    return device?.last_values[metric];
  }, [live, history, device, metric]);

  const shortTrend = useMemo(() => {
    if (chartData.length < 2) return 0;
    return chartData[chartData.length - 1].value - chartData[chartData.length - 2].value;
  }, [chartData]);

  const thresholds = useMemo(
    () =>
      rules
        .filter((r) => r.device_id === deviceId && r.metric === metric && r.enabled)
        .map((r) => ({ value: r.threshold, label: `${r.condition} ${r.threshold}` })),
    [rules, deviceId, metric],
  );

  const recent = useMemo(() => chartData.slice(-8).reverse(), [chartData]);
  const lastPoint = chartData[chartData.length - 1];
  const primary = device
    ? METRICS.find((m) => device.last_values[m.key] !== undefined)?.key ?? 'temperature'
    : 'temperature';
  const PrimaryIcon = METRIC_ICON[primary];

  const deleteMut = useMutation({
    mutationFn: () => sensorsApi.remove(deviceId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sensors'] });
      navigate('/sensors');
    },
  });

  const exportCsv = () => {
    if (history.length === 0) return;
    const rows = [['ts', 'value'], ...history.map((p) => [p.ts, String(p.value)])];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${device?.device_key ?? deviceId}-${metric}-${range}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast('CSV выгружен', 'success');
  };

  const exportPng = () => {
    const ok = downloadChartPng(chartRef.current, `${device?.device_key ?? deviceId}-${metric}.png`);
    toast(ok ? 'PNG сохранён' : 'График ещё не отрисован', ok ? 'success' : 'error');
  };

  const copyKey = async () => {
    if (!device) return;
    const ok = await copyText(device.device_key);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } else {
      toast('Не удалось скопировать', 'error');
    }
  };

  const copySummary = async () => {
    if (!device) return;
    const text = [
      `Sentio · ${device.name} (${device.device_key})`,
      `Локация: ${device.location ?? '—'} · Статус: ${device.online ? 'онлайн' : 'офлайн'}`,
      `Метрики: ${METRICS.map((m) => `${metricLabel(m.key)} ${formatValueOrDash(device.last_values[m.key])}${metricUnit(m.key)}`).join(', ')}`,
      `Период ${range}: мин ${stats.min ?? '—'} · среднее ${stats.avg !== null ? stats.avg.toFixed(1) : '—'} · макс ${stats.max ?? '—'} ${metricUnit(metric)}`,
      `Оповещений у датчика: ${alerts.filter((a) => a.device_id === deviceId).length}`,
      `Обновлено: ${formatDateTime(lastPoint?.ts ?? device.last_seen ?? new Date().toISOString())}`,
    ].join('\n');
    const ok = await copyText(text);
    toast(ok ? 'Сводка скопирована в буфер обмена' : 'Не удалось скопировать', ok ? 'success' : 'error');
  };

  return (
    <section className="detail-page">
      <Link to="/sensors" className="back-link">
        <ArrowLeftIcon size={16} /> Все датчики
      </Link>

      <div className="card detail-header fade-up">
        <div className={`detail-icon ${device?.online ? 'on' : 'off'}`}>
          <PrimaryIcon size={30} />
        </div>
        <div className="detail-title">
          <h2>{device ? device.name : `Датчик #${id}`}</h2>
          <div className="detail-key">
            <code>{device?.device_key ?? '…'}</code>
            <button className="icon-button" onClick={copyKey} title="Скопировать ключ">
              <CopyIcon size={14} />
            </button>
            <button className="icon-button" onClick={copySummary} title="Скопировать сводку">
              <ActivityIcon size={14} />
            </button>
            {copied && <span className="copied">скопировано</span>}
          </div>
          <div className="detail-location">
            <MapPinIcon size={13} />
            <span>{device?.location || 'локация не указана'}</span>
          </div>
        </div>
        <div className="detail-status">
          <span className={device?.online ? 'badge online' : 'badge offline'}>
            {device?.online ? 'онлайн' : 'офлайн'}
          </span>
          <span className={connected && !paused ? 'live-badge' : 'reconnect-badge'}>
            <span className={connected ? 'live-dot' : 'warn-dot'} />
            {paused ? 'пауза' : connected ? 'Live' : 'переподключение…'}
          </span>
          <span className="muted">
            обновлено <UpdatedAgo iso={lastPoint?.ts ?? device?.last_seen ?? null} />
          </span>
          <button
            className="icon-button"
            title={paused ? 'Продолжить live' : 'Пауза live'}
            onClick={() => setPaused((v) => !v)}
          >
            {paused ? <PlayIcon size={15} /> : <PauseIcon size={15} />}
          </button>
          <button
            className="icon-button"
            title="Переподключить WebSocket"
            onClick={() => setSocketReset((v) => v + 1)}
          >
            <RefreshIcon size={15} />
          </button>
          {isAdmin && (
            <button
              className="danger"
              onClick={() => {
                if (window.confirm('Удалить датчик вместе с телеметрией?')) deleteMut.mutate();
              }}
            >
              Удалить датчик
            </button>
          )}
        </div>
      </div>

      <div className="metric-tiles">
        {METRICS.map((m, i) => {
          const Icon = METRIC_ICON[m.key];
          const isSelected = m.key === metric;
          const value = isSelected ? current : device?.last_values[m.key];
          return (
            <button
              key={m.key}
              className={cx('metric-tile fade-up', isSelected && 'selected')}
              style={
                {
                  animationDelay: `${i * 70}ms`,
                  '--metric-color': METRIC_COLOR[m.key],
                } as CSSProperties
              }
              onClick={() => {
                setMetric(m.key);
                setLive([]);
              }}
            >
              <div className="metric-tile-icon">
                <Icon size={18} />
              </div>
              <div className="metric-tile-body">
                <div className="metric-tile-label">{m.label}</div>
                <div className="metric-tile-value">
                  <AnimatedNumber value={value} decimals={1} />
                  <span className="metric-tile-unit">{m.unit}</span>
                </div>
              </div>
              {isSelected && (
                <span className="metric-tile-live">
                  <ActivityIcon size={13} /> live
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="card chart-card fade-up" style={{ animationDelay: '120ms' }}>
        <div className="chart-head">
          <div>
            <h3>{metricLabel(metric)} — история</h3>
            <div className="muted small">
              {stats.count} точек · мин {stats.min ?? '—'} · среднее{' '}
              {stats.avg !== null ? stats.avg.toFixed(1) : '—'} · макс {stats.max ?? '—'}{' '}
              {metricUnit(metric)}
              {trend && (
                <>
                  {' '}
                  · тренд {trend.slope >= 0 ? '+' : ''}
                  {(trend.slope * 3600_000).toFixed(2)} {metricUnit(metric)}/ч
                </>
              )}
            </div>
          </div>
          <div className="chart-actions">
            <div className="range-switch">
              {RANGES.map((r) => (
                <button
                  key={r.key}
                  className={cx(range === r.key && 'active')}
                  onClick={() => {
                    setRange(r.key);
                    setLive([]);
                  }}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="chart-toggles">
          <button className={cx(showTrend && 'active')} onClick={() => setShowTrend((v) => !v)}>
            Тренд
          </button>
          <button
            className={cx(showForecast && 'active')}
            onClick={() => setShowForecast((v) => !v)}
          >
            Прогноз +1ч
          </button>
          <select
            value={compareId ?? ''}
            onChange={(e) => setCompareId(e.target.value ? Number(e.target.value) : null)}
            title="Сравнить с другим датчиком"
          >
            <option value="">Без сравнения</option>
            {devices
              .filter((d) => d.id !== deviceId)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
          <button onClick={exportCsv} disabled={history.length === 0}>
            <DownloadIcon size={15} /> CSV
          </button>
          <button onClick={exportPng} disabled={chartData.length === 0}>
            <CameraIcon size={15} /> PNG
          </button>
        </div>

        <div className="current-strip">
          <div className="current-big">
            <AnimatedNumber value={current} decimals={1} />
            <span className="unit">{metricUnit(metric)}</span>
          </div>
          <div
            className={cx('trend', shortTrend > 0.0001 ? 'up' : shortTrend < -0.0001 ? 'down' : 'flat')}
          >
            {shortTrend > 0.0001 ? <TrendUpIcon size={16} /> : null}
            {shortTrend < -0.0001 ? <TrendDownIcon size={16} /> : null}
            <span>
              {shortTrend > 0 ? '+' : ''}
              {shortTrend.toFixed(1)} {metricUnit(metric)}
            </span>
          </div>
        </div>

        {isLoading ? (
          <div className="skeleton" style={{ height: 360 }} />
        ) : (
          <div ref={chartRef}>
            <SensorChart
              data={rows}
              series={series}
              height={360}
              thresholds={thresholds}
              trendKey={showTrend && trend ? 'trend' : undefined}
              forecastKey={showForecast && trend ? 'forecast' : undefined}
            />
          </div>
        )}
      </div>

      <div className="detail-grid">
        <div className="card fade-up" style={{ animationDelay: '180ms' }}>
          <h3>Последние точки</h3>
          {recent.length === 0 ? (
            <div className="empty">Нет данных</div>
          ) : (
            <ul className="recent-list">
              {recent.map((p, i) => (
                <li key={p.ts} className={cx(i === 0 && 'newest')}>
                  <span className="recent-time">{formatTime(p.ts)}</span>
                  <span className="recent-value">
                    <AnimatedNumber value={p.value} decimals={2} />
                    <span className="recent-unit">{metricUnit(metric)}</span>
                  </span>
                  {i === 0 && lastMessageAt && !paused ? (
                    <span className="recent-live">
                      <WifiIcon size={12} /> live
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card fade-up" style={{ animationDelay: '240ms' }}>
          <h3>Метаданные устройства</h3>
          {device?.metadata && Object.keys(device.metadata).length > 0 ? (
            <pre className="metadata">{JSON.stringify(device.metadata, null, 2)}</pre>
          ) : (
            <div className="empty">Метаданные не заданы</div>
          )}
          <div className="muted small hint">
            Датчик отправляет данные на <code>POST http://localhost:8081/ingest</code> с полем{' '}
            <code>device_key</code>.
          </div>
        </div>
      </div>

      <SensorConsole
        device={device}
        deviceId={deviceId}
        metric={metric}
        history={history}
        rules={rules}
        alerts={alerts}
        user={user}
        onTheme={setTheme}
      />
    </section>
  );
}

function formatValueOrDash(v: number | undefined): string {
  return v === undefined ? '—' : String(v);
}
