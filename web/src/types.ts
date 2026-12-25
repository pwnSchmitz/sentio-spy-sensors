export type Role = 'admin' | 'viewer';

export interface User {
  id: number;
  email: string;
  role: Role;
}

export interface Device {
  id: number;
  device_key: string;
  name: string;
  location: string | null;
  metadata: Record<string, unknown>;
  owner_id: number;
  enabled: boolean;
  created_at: string;
  last_values: Record<string, number>;
  last_seen: string | null;
  online: boolean;
}

export interface TelemetryPoint {
  ts: string;
  value: number;
}

export type Metric = 'temperature' | 'humidity' | 'pressure';
export type Condition = 'gt' | 'lt' | 'eq';

export interface Rule {
  id: number;
  device_id: number;
  device_key: string;
  device_name: string;
  metric: Metric;
  condition: Condition;
  threshold: number;
  enabled: boolean;
  created_by: number | null;
  created_at: string;
}

export interface Alert {
  id: number;
  rule_id: number;
  device_id: number;
  device_key: string;
  device_name: string;
  metric: Metric;
  value: number;
  triggered_at: string;
  acknowledged: boolean;
}

export interface WsMessage {
  device_id: number;
  metric: Metric;
  value: number;
  ts: string;
}

export interface MetricStat {
  metric: string;
  avg: number | null;
  min: number | null;
  max: number | null;
  count: number;
}

export interface HourCount {
  hour: string;
  count: number;
}

export interface TopRule {
  rule_id: number;
  device_name: string;
  metric: string;
  count: number;
}

export interface Stats {
  devices_total: number;
  devices_online: number;
  metrics: MetricStat[];
  alerts_active: number;
  alerts_per_hour: HourCount[];
  telemetry_per_hour: HourCount[];
  top_rules: TopRule[];
}

export const METRICS: { key: Metric; label: string; unit: string }[] = [
  { key: 'temperature', label: 'Температура', unit: '°C' },
  { key: 'humidity', label: 'Влажность', unit: '%' },
  { key: 'pressure', label: 'Давление', unit: 'гПа' },
];

export function metricLabel(metric: string): string {
  return METRICS.find((m) => m.key === metric)?.label ?? metric;
}

export function metricUnit(metric: string): string {
  return METRICS.find((m) => m.key === metric)?.unit ?? '';
}

export function formatValue(value: number | null | undefined): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '—';
  return String(Math.round(value * 100) / 100);
}
