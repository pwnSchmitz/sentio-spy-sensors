import { useMemo } from 'react';
import type { CSSProperties, MouseEvent as ReactMouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { sensorsApi } from '../api/sensors';
import type { Device, Metric } from '../types';
import { METRICS } from '../types';
import AnimatedNumber from './AnimatedNumber';
import Sparkline from './Sparkline';
import {
  ArrowRightIcon,
  BellIcon,
  CpuIcon,
  DropletIcon,
  GaugeIcon,
  MapPinIcon,
  PowerIcon,
  StarIcon,
  ThermometerIcon,
} from './icons';
import { formatAgo } from '../utils/format';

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

function primaryMetric(device: Device): Metric {
  const metaMetrics = Array.isArray(device.metadata?.metrics)
    ? (device.metadata.metrics as string[])
    : [];
  for (const m of METRICS) {
    if (metaMetrics.includes(m.key)) return m.key;
  }
  for (const m of METRICS) {
    if (device.last_values[m.key] !== undefined) return m.key;
  }
  return 'temperature';
}

interface Props {
  device: Device;
  index: number;
  favorite?: boolean;
  alertCount?: number;
  problem?: boolean;
  isAdmin?: boolean;
  onToggleFavorite?: () => void;
  onToggleEnabled?: (enabled: boolean) => void;
}

export default function SensorCard({
  device,
  index,
  favorite = false,
  alertCount = 0,
  problem = false,
  isAdmin = false,
  onToggleFavorite,
  onToggleEnabled,
}: Props) {
  const primary = primaryMetric(device);
  const PrimaryIcon = METRIC_ICON[primary];

  const from = useMemo(() => new Date(Date.now() - 30 * 60 * 1000).toISOString(), []);
  const { data: history = [], isLoading } = useQuery({
    queryKey: ['spark', device.id, primary],
    queryFn: () => sensorsApi.telemetry(device.id, primary, from),
    staleTime: 30_000,
  });

  // Подсветка области карточки за курсором.
  const handleMove = (e: ReactMouseEvent<HTMLElement>) => {
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    el.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  return (
    <Link
      to={`/sensors/${device.id}`}
      className={`sensor-card fade-up ${device.enabled ? '' : 'disabled'}`}
      style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
      onMouseMove={handleMove}
    >
      <div className="card-top">
        <div className={`card-icon ${device.online ? 'on' : 'off'}`}>
          <PrimaryIcon size={22} />
        </div>
        <div className="card-title">
          <div className="card-name">{device.name}</div>
          <div className="card-key">{device.device_key}</div>
        </div>
        <div className="status">
          <span className={device.online ? 'live-dot' : 'offline-dot'} />
          <span>{device.online ? 'онлайн' : 'офлайн'}</span>
        </div>
        {onToggleFavorite && (
          <button
            className={`star ${favorite ? 'active' : ''}`}
            title={favorite ? 'Убрать из избранного' : 'Закрепить'}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleFavorite();
            }}
          >
            <StarIcon size={16} />
          </button>
        )}
        {isAdmin && onToggleEnabled && (
          <button
            className={`star power ${device.enabled ? 'active' : ''}`}
            title={device.enabled ? 'Выключить датчик' : 'Включить датчик'}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleEnabled(!device.enabled);
            }}
          >
            <PowerIcon size={15} />
          </button>
        )}
      </div>

      {(problem || !device.enabled) && (
        <div className="card-flags">
          {!device.enabled && <span className="flag offline">отключён</span>}
          {problem && !device.online && <span className="flag offline">нет связи</span>}
          {alertCount > 0 && (
            <span className="flag alert">
              <BellIcon size={11} /> {alertCount}
            </span>
          )}
        </div>
      )}

      <div className="card-location">
        <MapPinIcon size={13} />
        <span>{device.location || 'локация не указана'}</span>
      </div>

      <div className="metric-row">
        {METRICS.map((m) => {
          const Icon = METRIC_ICON[m.key];
          const value = device.last_values[m.key];
          return (
            <div
              key={m.key}
              className={`metric-mini ${m.key === primary ? 'primary' : ''}`}
              style={{ '--metric-color': METRIC_COLOR[m.key] } as CSSProperties}
            >
              <Icon size={14} />
              <span className="metric-mini-value">
                <AnimatedNumber value={value} decimals={1} />
              </span>
              <span className="metric-mini-unit">{m.unit}</span>
            </div>
          );
        })}
      </div>

      <div className="spark-wrap">
        {isLoading ? (
          <div className="skeleton" style={{ height: 44 }} />
        ) : (
          <Sparkline data={history} color={METRIC_COLOR[primary]} height={44} />
        )}
      </div>

      <div className="card-foot">
        <span>обновлено {formatAgo(device.last_seen)}</span>
        <ArrowRightIcon size={16} />
      </div>
    </Link>
  );
}
