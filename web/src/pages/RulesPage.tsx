import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { sensorsApi } from '../api/sensors';
import { rulesApi } from '../api/rules';
import { useAuth } from '../auth/AuthContext';
import RuleForm from '../components/RuleForm';
import { CheckIcon, CopyIcon, XIcon } from '../components/icons';
import { metricLabel } from '../types';
import type { Condition } from '../types';
import { cx, formatDateTime } from '../utils/format';

const CONDITION_LABEL: Record<Condition, string> = {
  gt: '>',
  lt: '<',
  eq: '=',
};

type EnabledFilter = 'all' | 'enabled' | 'disabled';
type SortKey = 'device' | 'metric' | 'threshold' | 'created';

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'device', label: 'По датчику' },
  { value: 'metric', label: 'По метрике' },
  { value: 'threshold', label: 'По порогу' },
  { value: 'created', label: 'По дате создания' },
];

export default function RulesPage() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [enabledFilter, setEnabledFilter] = useState<EnabledFilter>('all');
  const [selected, setSelected] = useState<number[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [deviceFilter, setDeviceFilter] = useState<number | 'all'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('device');

  const { data: rules = [], isLoading } = useQuery({
    queryKey: ['rules'],
    queryFn: rulesApi.list,
  });
  const { data: devices = [] } = useQuery({
    queryKey: ['sensors'],
    queryFn: sensorsApi.list,
  });

  const toggleMut = useMutation({
    mutationFn: ({ id, enabled }: { id: number; enabled: boolean }) =>
      rulesApi.setEnabled(id, enabled),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rules'] }),
  });

  const batchMut = useMutation({
    mutationFn: async ({ ids, enabled }: { ids: number[]; enabled: boolean }) => {
      await Promise.all(ids.map((id) => rulesApi.setEnabled(id, enabled)));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rules'] }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => rulesApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rules'] }),
  });

  const createMut = useMutation({
    mutationFn: (input: {
      device_id: number;
      metric: 'temperature' | 'humidity' | 'pressure';
      condition: Condition;
      threshold: number;
    }) => rulesApi.create(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rules'] }),
  });

  const cloneMut = useMutation({
    mutationFn: (rule: (typeof rules)[number]) =>
      rulesApi.create({
        device_id: rule.device_id,
        metric: rule.metric,
        condition: rule.condition,
        threshold: rule.threshold,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rules'] }),
  });

  const visible = useMemo(() => {
    let list = rules;
    if (enabledFilter !== 'all') {
      list = list.filter((r) => (enabledFilter === 'enabled' ? r.enabled : !r.enabled));
    }
    if (deviceFilter !== 'all') list = list.filter((r) => r.device_id === deviceFilter);
    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortKey) {
        case 'metric':
          return a.metric.localeCompare(b.metric) || a.device_name.localeCompare(b.device_name);
        case 'threshold':
          return a.threshold - b.threshold;
        case 'created':
          return b.created_at.localeCompare(a.created_at);
        default:
          return a.device_name.localeCompare(b.device_name);
      }
    });
    return sorted;
  }, [rules, enabledFilter, deviceFilter, sortKey]);

  const coverage = useMemo(() => {
    const total = devices.length;
    return (['temperature', 'humidity', 'pressure'] as const).map((m) => {
      const covered = new Set(
        rules.filter((r) => r.metric === m && r.enabled).map((r) => r.device_id),
      ).size;
      return { metric: m, covered, total, pct: total ? Math.round((covered / total) * 100) : 0 };
    });
  }, [rules, devices]);

  const toggleAll = () => {
    const ids = new Set(selected);
    const targetIds = visible.map((r) => r.id);
    const next = targetIds.every((id) => ids.has(id))
      ? Array.from(ids).filter((id) => !targetIds.includes(id))
      : Array.from(new Set([...ids, ...targetIds]));
    setSelected(next);
  };

  const setAllEnabled = (enabled: boolean) => {
    if (selected.length === 0) return;
    batchMut.mutate({ ids: selected, enabled });
  };

  return (
    <section>
      <div className="page-head">
        <h2>Правила оповещений</h2>
        <span className="muted">{rules.length} всего</span>
        <select
          value={enabledFilter}
          onChange={(e) => {
            setEnabledFilter(e.target.value as EnabledFilter);
            setSelected([]);
          }}
          title="Фильтр по статусу"
        >
          <option value="all">Все правила</option>
          <option value="enabled">Включённые</option>
          <option value="disabled">Выключенные</option>
        </select>
        {isAdmin && (
          <button onClick={() => setShowForm((v) => !v)}>
            {showForm ? 'Скрыть форму' : 'Новое правило'}
          </button>
        )}
      </div>

      <div className="metric-tiles coverage">
        {coverage.map((c, i) => (
          <div
            key={c.metric}
            className="metric-tile fade-up"
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <div className="metric-tile-body">
              <div className="metric-tile-label">Покрытие · {metricLabel(c.metric)}</div>
              <div className="metric-tile-value">
                {c.pct}%
                <span className="metric-tile-unit">
                  {c.covered} из {c.total} датчиков
                </span>
              </div>
              <div className="coverage-bar">
                <div className="coverage-fill" style={{ width: `${c.pct}%` }} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {isAdmin && (
        <div className="toolbar">
          <button onClick={toggleAll}>
            {selected.length > 0 ? 'Снять выделение' : 'Выбрать видимые'}
          </button>
          <button onClick={() => setAllEnabled(true)} disabled={selected.length === 0}>
            <CheckIcon size={15} /> Включить ({selected.length})
          </button>
          <button onClick={() => setAllEnabled(false)} disabled={selected.length === 0}>
            <XIcon size={15} /> Выключить ({selected.length})
          </button>
          {selected.length > 0 && <span className="muted small">выбрано: {selected.length}</span>}
        </div>
      )}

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
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value as SortKey)}
          title="Сортировка"
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      {isAdmin && showForm && (
        <div className="card fade-up">
          <h3>Новое правило</h3>
          <RuleForm devices={devices} onSubmit={createMut.mutateAsync} />
        </div>
      )}

      {isLoading && <div className="loading">Загрузка…</div>}
      {rules.length === 0 && !isLoading && <div className="empty">Правил нет</div>}

      {visible.length > 0 && (
        <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              {isAdmin && <th style={{ width: 28 }} />}
              <th>ID</th>
              <th>Датчик</th>
              <th>Метрика</th>
              <th>Условие</th>
              <th>Порог</th>
              <th>Включено</th>
              <th>Создано</th>
              {isAdmin && <th />}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr
                key={r.id}
                className={cx(selected.includes(r.id) && 'row-selected')}
                onClick={() =>
                  setSelected((prev) =>
                    prev.includes(r.id) ? prev.filter((x) => x !== r.id) : [...prev, r.id],
                  )
                }
              >
                {isAdmin && (
                  <td>
                    <input
                      type="checkbox"
                      checked={selected.includes(r.id)}
                      onChange={() => {}}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Выбрать правило ${r.id}`}
                    />
                  </td>
                )}
                <td className="muted">{r.id}</td>
                <td>{r.device_name}</td>
                <td>{metricLabel(r.metric)}</td>
                <td>{CONDITION_LABEL[r.condition]}</td>
                <td>{r.threshold}</td>
                <td>
                  {isAdmin ? (
                    <input
                      type="checkbox"
                      checked={r.enabled}
                      onChange={(e) => {
                        e.stopPropagation();
                        toggleMut.mutate({ id: r.id, enabled: e.target.checked });
                      }}
                      onClick={(e) => e.stopPropagation()}
                    />
                  ) : r.enabled ? (
                    'да'
                  ) : (
                    'нет'
                  )}
                </td>
                <td className="muted">{formatDateTime(r.created_at)}</td>
                {isAdmin && (
                  <td onClick={(e) => e.stopPropagation()}>
                    <button
                      className="icon-button"
                      title="Дублировать правило"
                      onClick={() => cloneMut.mutate(r)}
                    >
                      <CopyIcon size={14} />
                    </button>
                    <button className="danger" onClick={() => deleteMut.mutate(r.id)}>
                      Удалить
                    </button>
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
