import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Device, Metric, Condition } from '../types';
import { METRICS } from '../types';

interface Props {
  devices: Device[];
  onSubmit: (input: {
    device_id: number;
    metric: Metric;
    condition: Condition;
    threshold: number;
  }) => Promise<unknown>;
}

const CONDITIONS: { key: Condition; label: string }[] = [
  { key: 'gt', label: 'больше (>)' },
  { key: 'lt', label: 'меньше (<)' },
  { key: 'eq', label: 'равно (=)' },
];

export default function RuleForm({ devices, onSubmit }: Props) {
  const [deviceId, setDeviceId] = useState<number>(devices[0]?.id ?? 0);
  const [metric, setMetric] = useState<Metric>('temperature');
  const [condition, setCondition] = useState<Condition>('gt');
  const [threshold, setThreshold] = useState<string>('30');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const value = Number(threshold);
    if (!deviceId || !Number.isFinite(value)) {
      setError('Выберите датчик и укажите числовой порог');
      return;
    }
    setBusy(true);
    try {
      await onSubmit({ device_id: deviceId, metric, condition, threshold: value });
    } catch (err) {
      setError('Не удалось создать правило');
      console.error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="inline-form" onSubmit={submit}>
      <select value={deviceId} onChange={(e) => setDeviceId(Number(e.target.value))}>
        {devices.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
      <select value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>
        {METRICS.map((m) => (
          <option key={m.key} value={m.key}>
            {m.label}
          </option>
        ))}
      </select>
      <select
        value={condition}
        onChange={(e) => setCondition(e.target.value as Condition)}
      >
        {CONDITIONS.map((c) => (
          <option key={c.key} value={c.key}>
            {c.label}
          </option>
        ))}
      </select>
      <input
        type="number"
        step="any"
        value={threshold}
        onChange={(e) => setThreshold(e.target.value)}
        placeholder="Порог"
      />
      <button type="submit" disabled={busy || devices.length === 0}>
        {busy ? 'Создание…' : 'Создать правило'}
      </button>
      {error && <span className="error">{error}</span>}
    </form>
  );
}
