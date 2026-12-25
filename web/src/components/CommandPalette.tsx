import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { sensorsApi } from '../api/sensors';
import { useAuth } from '../auth/AuthContext';
import { SearchIcon, XIcon } from './icons';

/**
 * Глобальный поиск по датчикам: Ctrl+K / Cmd+K. Работает из любой точки,
 * как «командная палитра» — без перехода на отдельную страницу.
 */
export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const { user } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);

  const { data: devices = [] } = useQuery({
    queryKey: ['sensors'],
    queryFn: sensorsApi.list,
    enabled: open && Boolean(user),
    staleTime: 10_000,
  });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuery('');
        setActive(0);
        setOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return devices;
    return devices.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.device_key.toLowerCase().includes(q) ||
        (d.location ?? '').toLowerCase().includes(q),
    );
  }, [devices, query]);

  if (!open) return null;

  const pick = (id: number) => {
    setOpen(false);
    navigate(`/sensors/${id}`);
  };

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const d = filtered[active];
      if (d) pick(d.id);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="palette-overlay" onClick={() => setOpen(false)}>
      <div className="palette" onClick={(e) => e.stopPropagation()}>
        <div className="palette-head">
          <SearchIcon size={16} />
          <input
            ref={inputRef}
            value={query}
            placeholder="Найти датчик по имени, ключу или локации…"
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
          />
          <button className="icon-button" onClick={() => setOpen(false)} title="Закрыть">
            <XIcon size={15} />
          </button>
        </div>
        <div className="palette-list">
          {filtered.length === 0 && <div className="empty">Ничего не найдено</div>}
          {filtered.map((d, i) => (
            <button
              key={d.id}
              className={`palette-item ${i === active ? 'active' : ''}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(d.id)}
            >
              <span className={d.online ? 'live-dot' : 'offline-dot'} />
              <span className="palette-name">{d.name}</span>
              <span className="muted small">{d.device_key}</span>
              <span className="muted small">{d.location ?? ''}</span>
            </button>
          ))}
        </div>
        <div className="palette-foot muted small">
          ↑↓ — выбор · Enter — открыть · Esc — закрыть
        </div>
      </div>
    </div>
  );
}
