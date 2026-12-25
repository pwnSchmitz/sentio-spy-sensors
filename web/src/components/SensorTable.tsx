import { Link } from 'react-router-dom';
import type { Device } from '../types';
import { METRICS, formatValue } from '../types';

interface Props {
  devices: Device[];
  isAdmin: boolean;
  alertCounts?: Map<number, number>;
  onToggleEnabled?: (id: number, enabled: boolean) => void;
  onDelete: (id: number) => void;
}

export default function SensorTable({
  devices,
  isAdmin,
  alertCounts,
  onToggleEnabled,
  onDelete,
}: Props) {
  if (devices.length === 0) {
    return <div className="empty">Датчиков пока нет</div>;
  }
  return (
    <div className="table-wrap">
        <table className="table">
      <thead>
        <tr>
          <th>Имя</th>
          <th>Локация</th>
          <th>Ключ</th>
          {METRICS.map((m) => (
            <th key={m.key}>{m.label}</th>
          ))}
          <th>Статус</th>
          <th>Включён</th>
          <th>Оповещения</th>
          {isAdmin && <th />}
        </tr>
      </thead>
      <tbody>
        {devices.map((d) => (
          <tr key={d.id}>
            <td>
              <Link to={`/sensors/${d.id}`}>{d.name}</Link>
            </td>
            <td>{d.location || '—'}</td>
            <td>
              <code>{d.device_key}</code>
            </td>
            {METRICS.map((m) => (
              <td key={m.key}>
                {d.last_values[m.key] !== undefined
                  ? `${formatValue(d.last_values[m.key])} ${m.unit}`
                  : '—'}
              </td>
            ))}
            <td>
              <span className={d.online ? 'badge online' : 'badge offline'}>
                {d.online ? 'онлайн' : 'офлайн'}
              </span>
            </td>
            <td>
              {isAdmin && onToggleEnabled ? (
                <input
                  type="checkbox"
                  checked={d.enabled}
                  onChange={() => onToggleEnabled(d.id, !d.enabled)}
                  title={d.enabled ? 'Выключить' : 'Включить'}
                />
              ) : d.enabled ? (
                'да'
              ) : (
                'нет'
              )}
            </td>
            <td>
              {(alertCounts?.get(d.id) ?? 0) > 0 ? (
                <span className="badge alert">{alertCounts?.get(d.id)}</span>
              ) : (
                <span className="muted">—</span>
              )}
            </td>
            {isAdmin && (
              <td>
                <button className="danger" onClick={() => onDelete(d.id)}>
                  Удалить
                </button>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
      </div>
  );
}
