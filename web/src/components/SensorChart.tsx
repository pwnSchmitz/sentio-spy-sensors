import { useId } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { metricUnit } from '../types';

export interface Threshold {
  value: number;
  label?: string;
  color?: string;
}

export interface SeriesDef {
  key: string;
  label: string;
  color: string;
  dashed?: boolean;
  fill?: boolean;
}

export interface ChartRow {
  ts: string;
  [key: string]: number | string;
}

interface Props {
  data: ChartRow[];
  series: SeriesDef[];
  height?: number;
  thresholds?: Threshold[];
  /** Ключ поля с линейным трендом — рисуется пунктиром. */
  trendKey?: string;
  /** Ключ поля с прогнозом — рисуется более бледным пунктиром. */
  forecastKey?: string;
}

export default function SensorChart({
  data,
  series,
  height = 360,
  thresholds = [],
  trendKey,
  forecastKey,
}: Props) {
  const gradientId = useId();
  if (data.length === 0) {
    return <div className="empty">Нет данных за выбранный период</div>;
  }
  const primary = series[0];
  const lineSeries = series.filter((s) => !s.fill && s.key !== trendKey && s.key !== forecastKey);
  const areaSeries = series.filter((s) => s.fill !== false && s.key !== trendKey && s.key !== forecastKey);

  return (
    <div className="chart">
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={data} margin={{ top: 10, right: 16, bottom: 10, left: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={primary?.color ?? '#4ade80'} stopOpacity={0.32} />
              <stop offset="100%" stopColor={primary?.color ?? '#4ade80'} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#2b3440" />
          <XAxis
            dataKey="ts"
            stroke="#8b98a9"
            minTickGap={50}
            tickFormatter={(value: unknown) => new Date(String(value)).toLocaleTimeString('ru-RU')}
          />
          <YAxis stroke="#8b98a9" domain={['auto', 'auto']} width={64} />
          <Tooltip
            labelFormatter={(label: unknown) => new Date(String(label)).toLocaleString('ru-RU')}
            formatter={(value: number | string, name: unknown) => {
              const key = String(name);
              const def = series.find((s) => s.key === key);
              const unit = def ? metricUnit(def.key) : '';
              return [`${value} ${unit}`.trim(), def?.label ?? key];
            }}
          />
          {areaSeries.map((s, i) => (
            <Area
              key={s.key}
              type="monotone"
              dataKey={s.key}
              stroke={s.color}
              strokeWidth={2.2}
              strokeDasharray={s.dashed ? '6 4' : undefined}
              fill={i === 0 ? `url(#${gradientId})` : 'transparent'}
              dot={false}
              isAnimationActive
              animationDuration={400}
            />
          ))}
          {lineSeries.map((s) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              stroke={s.color}
              strokeWidth={2}
              strokeDasharray={s.dashed ? '6 4' : undefined}
              dot={false}
              isAnimationActive={false}
            />
          ))}
          {trendKey && (
            <Line
              type="monotone"
              dataKey={trendKey}
              stroke="#e879f9"
              strokeWidth={1.6}
              strokeDasharray="2 5"
              dot={false}
              isAnimationActive={false}
            />
          )}
          {forecastKey && (
            <Line
              type="monotone"
              dataKey={forecastKey}
              stroke="#e879f9"
              strokeWidth={1.6}
              strokeDasharray="8 5"
              dot={false}
              isAnimationActive={false}
            />
          )}
          {thresholds.map((t, i) => (
            <ReferenceLine
              key={`${t.value}-${i}`}
              y={t.value}
              stroke={t.color ?? '#f87171'}
              strokeDasharray="6 4"
              label={{
                value: t.label ?? `порог ${t.value}`,
                position: 'insideTopRight',
                fill: t.color ?? '#f87171',
                fontSize: 11,
              }}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
