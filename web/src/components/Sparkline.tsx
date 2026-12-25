import { useId } from 'react';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import type { TelemetryPoint } from '../types';

interface Props {
  data: TelemetryPoint[];
  color?: string;
  height?: number;
}

/** Компактный график-полоска для карточек и плиток. */
export default function Sparkline({ data, color = '#4ade80', height = 44 }: Props) {
  const gradientId = useId();
  if (data.length < 2) {
    return <div className="spark-empty" style={{ height }} />;
  }
  return (
    <div style={{ height, width: '100%' }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="value"
            stroke={color}
            strokeWidth={2}
            fill={`url(#${gradientId})`}
            dot={false}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
