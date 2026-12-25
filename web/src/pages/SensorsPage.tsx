import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { sensorsApi } from '../api/sensors';
import { alertsApi } from '../api/alerts';
import { useAuth } from '../auth/AuthContext';
import { useFavorites } from '../favorites/FavoritesContext';
import SensorCard from '../components/SensorCard';
import SensorTable from '../components/SensorTable';
import { GridIcon, RefreshIcon, SearchIcon, TableIcon } from '../components/icons';
import { cx } from '../utils/format';

type View = 'grid' | 'table';
type StatusFilter = 'all' | 'online' | 'offline';
type SortKey = 'name' | 'status' | 'temperature' | 'humidity' | 'pressure' | 'alerts';

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'name', label: 'По имени' },
  { value: 'status', label: 'Сначала онлайн' },
  { value: 'alerts', label: 'По числу оповещений' },
  { value: 'temperature', label: 'По температуре' },
  { value: 'humidity', label: 'По влажности' },
  { value: 'pressure', label: 'По давлению' },
];

export default function SensorsPage() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const { isFavorite, toggle } = useFavorites();
  const [view, setView] = useState<View>('grid');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<SortKey>('name');
  const [problemsOnly, setProblemsOnly] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [form, setForm] = useState({ device_key: '', name: '', location: '' });
  const [formError, setFormError] = useState<string | null>(null);

  const { data: devices = [], isLoading, isError } = useQuery({
    queryKey: ['sensors'],
    queryFn: sensorsApi.list,
    refetchInterval: 10_000,
  });
  const { data: alerts = [] } = useQuery({
    queryKey: ['alerts'],
    queryFn: alertsApi.list,
    refetchInterval: 10_000,
  });

  const alertCounts = useMemo(() => {
    const map = new Map<number, number>();
    for (const a of alerts) {
      if (!a.acknowledged) map.set(a.device_id, (map.get(a.device_id) ?? 0) + 1);
    }
    return map;
  }, [alerts]);

  const createMut = useMutation({
    mutationFn: () =>
      sensorsApi.create({
        device_key: form.device_key.trim(),
        name: form.name.trim(),
        location: form.location.trim() || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sensors'] });
      setShowForm(false);
      setForm({ device_key: '', name: '', location: '' });
      setFormError(null);
    },
    onError: () => setFormError('Не удалось создать датчик (ключ уже занят?)'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => sensorsApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sensors'] }),
  });

  const toggleEnabledMut = useMutation({
    mutationFn: ({ id, enabled }: { id: number; enabled: boolean }) =>
      sensorsApi.setEnabled(id, enabled),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sensors'] }),
  });

  const submit = () => {
    if (!form.device_key.trim() || !form.name.trim()) {
      setFormError('Укажите ключ и имя датчика');
      return;
    }
    createMut.mutate();
  };

  const refresh = () => {
    setRefreshing(true);
    queryClient.invalidateQueries({ queryKey: ['sensors'] });
    queryClient.invalidateQueries({ queryKey: ['alerts'] });
    window.setTimeout(() => setRefreshing(false), 700);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = devices.filter((d) => {
      const matchesQuery =
        !q ||
        d.name.toLowerCase().includes(q) ||
        (d.location ?? '').toLowerCase().includes(q) ||
        d.device_key.toLowerCase().includes(q);
      const matchesStatus =
        status === 'all' || (status === 'online' ? d.online : !d.online);
      const count = alertCounts.get(d.id) ?? 0;
      const matchesProblems = !problemsOnly || !d.online || count > 0;
      return matchesQuery && matchesStatus && matchesProblems;
    });
    const metricValue = (d: (typeof devices)[number], key: string) => {
      const v = d.last_values[key];
      return typeof v === 'number' ? v : null;
    };
    list.sort((a, b) => {
      if (isFavorite(a.id) !== isFavorite(b.id)) return isFavorite(a.id) ? -1 : 1;
      if (sort === 'status') {
        if (a.online !== b.online) return a.online ? -1 : 1;
        return a.name.localeCompare(b.name);
      }
      if (sort === 'alerts') {
        const ac = alertCounts.get(a.id) ?? 0;
        const bc = alertCounts.get(b.id) ?? 0;
        if (ac !== bc) return bc - ac;
        return a.name.localeCompare(b.name);
      }
      if (sort === 'name') return a.name.localeCompare(b.name);
      const av = metricValue(a, sort);
      const bv = metricValue(b, sort);
      if (av === null && bv === null) return a.name.localeCompare(b.name);
      if (av === null) return 1;
      if (bv === null) return -1;
      return bv - av;
    });
    return list;
  }, [devices, query, status, sort, problemsOnly, alertCounts, isFavorite]);

  const onlineCount = devices.filter((d) => d.online).length;
  const problemCount = devices.filter(
    (d) => !d.online || (alertCounts.get(d.id) ?? 0) > 0,
  ).length;

  return (
    <section>
      <div className="page-head">
        <h2>Датчики</h2>
        <span className="muted">
          {devices.length} всего · {onlineCount} онлайн · {problemCount} с проблемами
        </span>
        <button className="icon-button" onClick={refresh} title="Обновить список">
          <RefreshIcon size={16} className={cx(refreshing && 'spin')} />
        </button>
        <div className="view-toggle">
          <button
            className={cx(view === 'grid' && 'active')}
            onClick={() => setView('grid')}
            title="Плитка"
          >
            <GridIcon size={16} />
          </button>
          <button
            className={cx(view === 'table' && 'active')}
            onClick={() => setView('table')}
            title="Таблица"
          >
            <TableIcon size={16} />
          </button>
        </div>
        {isAdmin && (
          <button onClick={() => setShowForm((v) => !v)}>
            {showForm ? 'Скрыть форму' : 'Создать датчик'}
          </button>
        )}
      </div>

      <div className="toolbar">
        <div className="search-box">
          <SearchIcon size={16} />
          <input
            placeholder="Поиск по имени, локации или ключу…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
          title="Фильтр по статусу"
        >
          <option value="all">Все статусы</option>
          <option value="online">Только онлайн</option>
          <option value="offline">Только офлайн</option>
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as SortKey)}
          title="Сортировка"
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <button
          className={cx(problemsOnly && 'active')}
          onClick={() => setProblemsOnly((v) => !v)}
          title="Офлайн или с активными оповещениями"
        >
          Проблемные
        </button>
        <span className="muted small">
          показано {filtered.length} из {devices.length}
        </span>
      </div>

      {showForm && isAdmin && (
        <div className="card form-card fade-up">
          <input
            placeholder="device_key (например sensor-41)"
            value={form.device_key}
            onChange={(e) => setForm({ ...form, device_key: e.target.value })}
          />
          <input
            placeholder="Имя"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <input
            placeholder="Локация"
            value={form.location}
            onChange={(e) => setForm({ ...form, location: e.target.value })}
          />
          <button onClick={submit} disabled={createMut.isPending}>
            Сохранить
          </button>
          {formError && <span className="error">{formError}</span>}
        </div>
      )}

      {isLoading && <div className="loading">Загрузка…</div>}
      {isError && <div className="error">Не удалось загрузить датчики</div>}

      {!isLoading && !isError && filtered.length === 0 && (
        <div className="empty">Ничего не найдено — измените фильтр</div>
      )}

      {!isLoading && !isError && view === 'grid' && (
        <div className="cards-grid">
          {filtered.map((d, i) => (
            <SensorCard
              key={d.id}
              device={d}
              index={i}
              favorite={isFavorite(d.id)}
              alertCount={alertCounts.get(d.id) ?? 0}
              problem
              isAdmin={isAdmin}
              onToggleFavorite={() => toggle(d.id)}
              onToggleEnabled={(enabled) =>
                toggleEnabledMut.mutate({ id: d.id, enabled })
              }
            />
          ))}
        </div>
      )}

      {!isLoading && !isError && view === 'table' && (
        <SensorTable
          devices={filtered}
          isAdmin={isAdmin}
          alertCounts={alertCounts}
          onToggleEnabled={(id, enabled) => toggleEnabledMut.mutate({ id, enabled })}
          onDelete={(id) => {
            if (window.confirm('Удалить датчик вместе с телеметрией?')) {
              deleteMut.mutate(id);
            }
          }}
        />
      )}
    </section>
  );
}
