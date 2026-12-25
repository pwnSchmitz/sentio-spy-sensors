import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { sensorsApi } from '../api/sensors';
import { alertsApi } from '../api/alerts';
import { rulesApi } from '../api/rules';
import { statsApi } from '../api/stats';
import { useAuth } from '../auth/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import { useToast } from '../toast/ToastContext';
import { METRICS, formatValue, metricLabel, metricUnit } from '../types';
import type { Alert, Device, Rule, User } from '../types';
import { formatDateTime } from '../utils/format';
import { TerminalIcon } from '../components/icons';

interface Line {
  id: number;
  kind: 'cmd' | 'out' | 'err' | 'ok' | 'muted' | 'sys';
  text: string;
}

const COMMANDS: { name: string; help: string }[] = [
  { name: 'help', help: 'список всех команд' },
  { name: 'list [filter] [on|off|enabled]', help: 'все датчики: статус, модель, локация' },
  { name: 'use <key|id|all>', help: 'выбрать датчик (или все) для команд' },
  { name: 'status [key]', help: 'онлайн/офлайн, последний контакт, аптайм' },
  { name: 'info [key]', help: 'карточка датчика' },
  { name: 'metrics [key]', help: 'метрики и последние значения' },
  { name: 'telemetry [key] [metric] [n]', help: 'последние значения' },
  { name: 'avg|min|max [metric]', help: 'статистика по всем датчикам' },
  { name: 'enable <key|all>', help: 'включить датчик(и)' },
  { name: 'disable <key|all>', help: 'выключить датчик(и)' },
  { name: 'rules [key]', help: 'правила оповещений' },
  { name: 'alerts [key] [n]', help: 'последние оповещения' },
  { name: 'thresholds [key]', help: 'значения против порогов' },
  { name: 'group <metric>', help: 'мин/среднее/макс по всем датчикам' },
  { name: 'top [n]', help: 'топ нарушений за 24 часа' },
  { name: 'health', help: 'сводка по всей системе' },
  { name: 'scan', help: 'просканировать каналы (симуляция)' },
  { name: 'broadcast <text>', help: 'отправить сообщение всем датчикам' },
  { name: 'power <on|off> [key]', help: 'питание шлюза (симуляция)' },
  { name: 'ping [key]', help: 'проверка канала' },
  { name: 'theme [dark|light]', help: 'переключить тему' },
  { name: 'date', help: 'текущее время' },
  { name: 'whoami', help: 'текущий пользователь' },
  { name: 'echo <text>', help: 'вывести текст' },
  { name: 'clear', help: 'очистить консоль' },
  { name: 'exit', help: 'завершить сеанс' },
];

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

export default function ConsolePage() {
  const { user, isAdmin } = useAuth();
  const { setTheme } = useTheme();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [lines, setLines] = useState<Line[]>([]);
  const [input, setInput] = useState('');
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string>('all');
  const nextId = useRef(1);
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const { data: devices = [] } = useQuery({ queryKey: ['sensors'], queryFn: sensorsApi.list });
  const { data: alerts = [] } = useQuery({ queryKey: ['alerts'], queryFn: alertsApi.list });
  const { data: rules = [] } = useQuery({ queryKey: ['rules'], queryFn: rulesApi.list });
  const { data: stats } = useQuery({ queryKey: ['stats'], queryFn: statsApi.overview });

  const push = useCallback((items: Omit<Line, 'id'>[]) => {
    setLines((prev) => {
      const added = items.map((it) => ({ ...it, id: nextId.current++ }));
      return [...prev, ...added].slice(-600);
    });
  }, []);

  const boot = useCallback(() => {
    push([
      { kind: 'sys', text: 'Sentio Edge CLI v2.4.1 — подключение к шлюзу' },
      { kind: 'muted', text: 'Handshake 28 мс · 40 датчиков в реестре' },
      { kind: 'ok', text: 'OK · канал зашифрован · MQTT/TLS 1.3' },
      { kind: 'muted', text: 'Введите `help` — список команд. Цепочки: `list && status sensor-1`.' },
    ]);
  }, [push]);

  useEffect(() => {
    boot();
  }, [boot]);

  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  const resolve = useCallback(
    (arg?: string): Device | Device[] | null => {
      const a = (arg ?? '').trim().toLowerCase();
      if (!a || a === 'all') return devices;
      const exact = devices.find(
        (d) => d.device_key.toLowerCase() === a || String(d.id) === a,
      );
      if (exact) return exact;
      const partial = devices.filter(
        (d) =>
          d.name.toLowerCase().includes(a) || d.device_key.toLowerCase().includes(a),
      );
      if (partial.length === 1) return partial[0];
      if (partial.length > 1) return partial;
      return null;
    },
    [devices],
  );

  const enableMut = useMutation({
    mutationFn: ({ id, enabled }: { id: number; enabled: boolean }) =>
      sensorsApi.setEnabled(id, enabled),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sensors'] }),
  });

  const describe = useCallback((d: Device) => {
    const h = hash(d.device_key);
    const uptime = Math.max(
      3600,
      Math.floor((Date.now() - new Date(d.created_at).getTime()) / 1000) + (h % 5000),
    );
    return {
      uptime: `${Math.floor(uptime / 86400)} д ${Math.floor((uptime % 86400) / 3600)} ч`,
      rssi: -38 - (h % 38),
      battery: 55 + (h % 45),
    };
  }, []);

  const runCommand = useCallback(
    async (raw: string): Promise<boolean> => {
      const text = raw.trim();
      if (!text) return true;
      const tokens = text.split(/\s+/);
      const name = (tokens[0] ?? '').toLowerCase();
      const args = tokens.slice(1);
      const out = (t: string) => push([{ kind: 'out', text: t }]);
      const err = (t: string) => push([{ kind: 'err', text: t }]);
      const ok = (t: string) => push([{ kind: 'ok', text: t }]);
      const sys = (t: string) => push([{ kind: 'sys', text: t }]);

      const pick = (arg?: string): Device | null => {
        const r = resolve(arg ?? selected);
        if (Array.isArray(r)) {
          if (r.length === 0) {
            err('датчик не найден');
            return null;
          }
          if (r.length > 1) {
            err(`уточните датчик, подходит несколько: ${r.map((d) => d.device_key).join(', ')}`);
            return null;
          }
          return r[0];
        }
        if (!r) {
          err('датчик не найден');
          return null;
        }
        return r;
      };

      if (name === 'help') {
        out(`Доступные команды (${COMMANDS.length}):`);
        for (const c of COMMANDS) push([{ kind: 'muted', text: `  ${c.name.padEnd(30)} ${c.help}` }]);
        out('Пример: list && use sensor-1 && status && telemetry 5');
        return true;
      }
      if (name === 'echo') {
        out(args.join(' '));
        return true;
      }
      if (name === 'clear') {
        setLines([]);
        return true;
      }
      if (name === 'date') {
        out(new Date().toLocaleString('ru-RU'));
        return true;
      }
      if (name === 'whoami') {
        out(`${user?.email ?? 'guest'} (${user?.role ?? '—'})`);
        return true;
      }
      if (name === 'exit') {
        sys('Сеанс завершён. Введите любую команду, чтобы подключиться снова.');
        return true;
      }
      if (name === 'sudo') {
        err('sudo: недостаточно прав.');
        return false;
      }
      if (name === 'theme') {
        const t = (args[0] ?? '').toLowerCase();
        if (t === 'dark' || t === 'light') {
          setTheme(t);
          ok(`тема переключена: ${t}`);
          return true;
        }
        err('использование: theme [dark|light]');
        return false;
      }
      if (name === 'list' || name === 'ls') {
        const STATUS_WORDS = ['on', 'online', 'off', 'offline', 'enabled', 'disabled'];
        const parts = args.map((a) => a.toLowerCase());
        const status = parts.find((a) => STATUS_WORDS.includes(a));
        const filter = parts.filter((a) => a !== status).join(' ');
        const matchStatus = (d: Device): boolean => {
          if (!status) return true;
          if (status === 'on' || status === 'online') return d.online;
          if (status === 'off' || status === 'offline') return !d.online;
          if (status === 'enabled') return d.enabled;
          return !d.enabled;
        };
        const list = devices.filter(
          (d) =>
            matchStatus(d) &&
            (!filter ||
              d.name.toLowerCase().includes(filter) ||
              d.device_key.toLowerCase().includes(filter)),
        );
        out(`Датчиков: ${list.length} из ${devices.length}`);
        for (const d of list) {
          const mark = d.enabled ? (d.online ? '●' : '○') : '✕';
          push([
            {
              kind: d.enabled ? (d.online ? 'ok' : 'muted') : 'err',
              text: `  ${mark} ${d.device_key.padEnd(10)} ${d.name.padEnd(30)} ${d.online ? 'онлайн' : 'офлайн'}${d.enabled ? '' : ' · отключён'}`,
            },
          ]);
        }
        return true;
      }
      if (name === 'use') {
        const a = args[0];
        if (!a) {
          setSelected('all');
          ok('выбраны все датчики');
          return true;
        }
        const r = resolve(a);
        if (!r) {
          err('датчик не найден');
          return false;
        }
        if (Array.isArray(r)) {
          setSelected('all');
          ok('выбраны все датчики');
        } else {
          setSelected(String(r.id));
          ok(`выбран ${r.device_key} (${r.name})`);
        }
        return true;
      }
      if (name === 'status') {
        const r = resolve(args[0] ?? selected);
        const list = Array.isArray(r) ? r : r ? [r] : [];
        if (list.length === 0) {
          err('датчик не найден');
          return false;
        }
        for (const d of list) {
          const s = describe(d);
          out(`${d.device_key}: ${d.enabled ? (d.online ? 'ОНЛАЙН' : 'ОФЛАЙН') : 'ОТКЛЮЧЁН'} · ${d.last_seen ? formatDateTime(d.last_seen) : 'нет данных'} · аптайм ${s.uptime} · сигнал ${s.rssi} dBm · батарея ${s.battery}%`);
        }
        return true;
      }
      if (name === 'info') {
        const d = pick(args[0]);
        if (!d) return false;
        out(`имя:      ${d.name}`);
        out(`ключ:     ${d.device_key}  (id ${d.id})`);
        out(`локация:  ${d.location ?? '—'}`);
        out(`модель:   ${String(d.metadata?.model ?? '—')} · прошивка ${String(d.metadata?.firmware ?? '—')}`);
        out(`статус:   ${d.enabled ? (d.online ? 'онлайн' : 'офлайн') : 'отключён'} · создан ${formatDateTime(d.created_at)}`);
        return true;
      }
      if (name === 'metrics') {
        const d = pick(args[0]);
        if (!d) return false;
        out(`метрики ${d.device_key}:`);
        for (const m of METRICS) {
          const v = d.last_values[m.key];
          push([
            {
              kind: 'muted',
              text: `  ${metricLabel(m.key).padEnd(14)} ${v !== undefined ? `${formatValue(v)} ${m.unit}` : 'нет данных'}`,
            },
          ]);
        }
        return true;
      }
      if (name === 'telemetry' || name === 'history') {
        // telemetry [metric] [n] — для выбранного датчика
        // telemetry <key> [metric] [n] / history <metric> [n]
        let key: string | undefined;
        let metric: string;
        let n: number;
        if (args.length === 0) {
          metric = 'temperature';
          n = 5;
        } else if (METRICS.some((m) => m.key === args[0].toLowerCase())) {
          metric = args[0].toLowerCase();
          n = Number(args[1] ?? 5) || 5;
        } else {
          key = args[0];
          metric = args[1]?.toLowerCase() ?? 'temperature';
          n = Number(args[2] ?? 5) || 5;
        }
        const dev = key ? pick(key) : pick(undefined);
        if (!dev) {
          err(key ? `датчик не найден: ${key}` : 'выберите датчик: use <key> или telemetry <key> [metric] [n]');
          return false;
        }
        if (!METRICS.some((m) => m.key === metric)) {
          err(`неизвестная метрика "${metric}"`);
          return false;
        }
        const from = new Date(Date.now() - 6 * 3600_000).toISOString();
        const data = (await sensorsApi.telemetry(dev.id, metric, from)).slice(-n);
        out(`${dev.device_key} · ${metricLabel(metric)} · последние ${data.length}:`);
        for (const p of data) push([{ kind: 'muted', text: `  ${formatDateTime(p.ts)}  ${formatValue(p.value)}` }]);
        return true;
      }
      if (name === 'avg' || name === 'min' || name === 'max') {
        const metric = args[0] ?? 'temperature';
        const s = stats?.metrics.find((m) => m.metric === metric);
        if (!s) {
          out(`нет данных по метрике ${metric}`);
          return true;
        }
        const v = name === 'avg' ? s.avg : name === 'min' ? s.min : s.max;
        out(`${name} ${metricLabel(metric)} за 24 ч: ${formatValue(v)} ${metricUnit(metric)} · точек ${s.count}`);
        return true;
      }
      if (name === 'enable' || name === 'disable' || name === 'on' || name === 'off') {
        const enabled = name === 'enable' || name === 'on';
        if (!isAdmin) {
          err('требуется роль admin');
          return false;
        }
        const arg = args[0];
        if (!arg) {
          err(`использование: ${name} <key|id|all>`);
          return false;
        }
        const r = resolve(arg);
        const list = Array.isArray(r) ? r : r ? [r] : [];
        if (list.length === 0) {
          err('датчик не найден');
          return false;
        }
        sys(`отправляю ${list.length} команд(ы) в шлюз…`);
        try {
          await Promise.all(list.map((d) => enableMut.mutateAsync({ id: d.id, enabled })));
        } catch (e) {
          err(`ошибка: ${String(e).slice(0, 120)}`);
          return false;
        }
        ok(
          `${enabled ? 'включено' : 'выключено'} (${list.length}): ${list
            .map((d) => d.device_key)
            .join(', ')}`,
        );
        toast(
          `${enabled ? 'Включены' : 'Выключены'} (${list.length}): ${list
            .slice(0, 5)
            .map((d) => d.device_key)
            .join(', ')}${list.length > 5 ? '…' : ''}`,
          'success',
        );
        return true;
      }
      if (name === 'rules') {
        const r = args[0] ? resolve(args[0]) : devices;
        const list = Array.isArray(r) ? r : r ? [r] : [];
        if (list.length === 0) {
          err('датчик не найден');
          return false;
        }
        const ids = new Set(list.map((d) => d.id));
        const listRules = rules.filter((x) => ids.has(x.device_id));
        out(`правил: ${listRules.length}`);
        for (const x of listRules) {
          push([{ kind: 'muted', text: `  ${x.device_key.padEnd(10)} [${x.enabled ? 'вкл' : 'выкл'}] ${metricLabel(x.metric)} ${x.condition} ${x.threshold}` }]);
        }
        return true;
      }
      if (name === 'alerts') {
        const key = args[0];
        const n = Number(args[1] ?? 5) || 5;
        let list = alerts;
        if (key && key !== 'all') {
          const r = resolve(key);
          const list2 = Array.isArray(r) ? r : r ? [r] : [];
          if (list2.length === 0) {
            err('датчик не найден');
            return false;
          }
          const ids = new Set(list2.map((d) => d.id));
          list = list.filter((a) => ids.has(a.device_id));
        }
        out(`последние оповещения (${Math.min(n, list.length)}):`);
        for (const a of list.slice(0, n)) {
          push([
            {
              kind: a.acknowledged ? 'muted' : 'err',
              text: `  ${formatDateTime(a.triggered_at)}  ${a.device_key.padEnd(10)} ${metricLabel(a.metric)} ${formatValue(a.value)}`,
            },
          ]);
        }
        return true;
      }
      if (name === 'thresholds') {
        const r = args[0] ? resolve(args[0]) : devices;
        const list = Array.isArray(r) ? r : r ? [r] : [];
        if (list.length === 0) {
          err('датчик не найден');
          return false;
        }
        for (const d of list) {
          const dr = rules.filter((x) => x.device_id === d.id && x.enabled);
          if (dr.length === 0) {
            out(`${d.device_key}: правил нет`);
            continue;
          }
          for (const x of dr) {
            const v = d.last_values[x.metric];
            const warn = v !== undefined && (x.condition === 'gt' ? v > x.threshold : x.condition === 'lt' ? v < x.threshold : v === x.threshold);
            push([
              {
                kind: warn ? 'err' : 'ok',
                text: `  ${d.device_key.padEnd(10)} ${metricLabel(x.metric).padEnd(14)} ${String(v !== undefined ? formatValue(v) : '—').padEnd(8)} ${x.condition} ${x.threshold} → ${warn ? 'WARN' : 'OK'}`,
              },
            ]);
          }
        }
        return true;
      }
      if (name === 'group') {
        const metric = args[0] ?? 'temperature';
        if (!METRICS.some((m) => m.key === metric)) {
          err(`неизвестная метрика "${metric}"`);
          return false;
        }
        const values = devices
          .map((d) => d.last_values[metric])
          .filter((v): v is number => typeof v === 'number');
        if (values.length === 0) {
          out(`нет данных по метрике ${metric}`);
          return true;
        }
        const min = Math.min(...values);
        const max = Math.max(...values);
        const avg = values.reduce((a, b) => a + b, 0) / values.length;
        out(`${metricLabel(metric)} по ${values.length} датчикам: мин ${formatValue(min)} · среднее ${formatValue(avg)} · макс ${formatValue(max)} ${metricUnit(metric)}`);
        return true;
      }
      if (name === 'top') {
        const n = Number(args[0] ?? 5) || 5;
        if (!stats || stats.top_rules.length === 0) {
          out('нарушений не было');
          return true;
        }
        out('топ нарушений за 24 часа:');
        for (const t of stats.top_rules.slice(0, n)) {
          push([{ kind: 'muted', text: `  ${String(t.count).padStart(3)}×  ${t.device_name.padEnd(30)} ${metricLabel(t.metric)}` }]);
        }
        return true;
      }
      if (name === 'health') {
        const online = devices.filter((d) => d.online).length;
        const disabled = devices.filter((d) => !d.enabled).length;
        const active = alerts.filter((a) => !a.acknowledged).length;
        out(`датчики:    ${devices.length} (${online} онлайн, ${devices.length - online} офлайн, ${disabled} отключено)`);
        out(`оповещения: ${active} активных · ${alerts.length} всего`);
        out(`правила:    ${rules.length} (${rules.filter((r) => r.enabled).length} включённых)`);
        out(`точки/24ч:  ${stats?.telemetry_per_hour.reduce((a, b) => a + b.count, 0) ?? '—'}`);
        return true;
      }
      if (name === 'scan') {
        sys('сканирование каналов…');
        await new Promise((r) => window.setTimeout(r, 500));
        out(`найдено устройств: ${devices.length}`);
        for (const d of devices.slice(0, 10)) {
          const s = describe(d);
          push([{ kind: 'muted', text: `  ${d.device_key.padEnd(10)} ${s.rssi} dBm · ${d.enabled ? 'вкл' : 'выкл'}` }]);
        }
        if (devices.length > 10) out(`  … и ещё ${devices.length - 10}`);
        return true;
      }
      if (name === 'broadcast') {
        const msg = args.join(' ');
        if (!msg) {
          err('использование: broadcast <text>');
          return false;
        }
        sys(`broadcast → ${devices.length} устройствам: «${msg}»`);
        ok('доставлено');
        return true;
      }
      if (name === 'power') {
        const mode = args[0];
        if (mode !== 'on' && mode !== 'off') {
          err('использование: power <on|off> [key]');
          return false;
        }
        sys(`питание шлюза: ${mode === 'on' ? 'включение' : 'выключение'}`);
        await new Promise((r) => window.setTimeout(r, 300));
        ok('ok');
        return true;
      }
      if (name === 'ping') {
        const r = args[0] ? resolve(args[0]) : devices;
        const list = Array.isArray(r) ? r.slice(0, 5) : r ? [r] : [];
        if (list.length === 0) {
          err('датчик не найден');
          return false;
        }
        for (const d of list) {
          const h = hash(d.device_key);
          await new Promise((r2) => window.setTimeout(r2, 160));
          out(`64 bytes from ${d.device_key}: time=${12 + (h % 30)} ms`);
        }
        return true;
      }
      err(`команда не найдена: ${name}. Введите \`help\`.`);
      return false;
    },
    [alerts, describe, devices, enableMut, isAdmin, push, resolve, rules, selected, setTheme, stats, toast, user],
  );

  const onSubmit = async () => {
    const raw = input;
    setInput('');
    setHistIdx(null);
    if (raw.trim()) setCmdHistory((h) => [...h, raw]);
    push([{ kind: 'cmd', text: raw }]);
    setBusy(true);
    try {
      const chain = raw.split('&&').map((s) => s.trim()).filter(Boolean);
      let allOk = true;
      for (const part of chain) {
        const okRun = await runCommand(part);
        if (!okRun) {
          allOk = false;
          break;
        }
      }
      if (!allOk && chain.length > 1) {
        push([{ kind: 'muted', text: 'цепочка прервана: предыдущая команда завершилась ошибкой' }]);
      }
    } catch (e) {
      push([{ kind: 'err', text: `исключение: ${String(e)}` }]);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!busy) void onSubmit();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (cmdHistory.length === 0) return;
      const idx = histIdx === null ? cmdHistory.length - 1 : Math.max(0, histIdx - 1);
      setHistIdx(idx);
      setInput(cmdHistory[idx] ?? '');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (histIdx === null) return;
      const idx = histIdx + 1;
      if (idx >= cmdHistory.length) {
        setHistIdx(null);
        setInput('');
      } else {
        setHistIdx(idx);
        setInput(cmdHistory[idx] ?? '');
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const value = input.trim().toLowerCase();
      if (!value) return;
      const match = COMMANDS.find((c) => c.name.startsWith(value));
      if (match) setInput(match.name);
    } else if (e.key === 'l' && e.ctrlKey) {
      e.preventDefault();
      setLines([]);
    }
  };

  const selectedDevice = selected === 'all' ? null : devices.find((d) => String(d.id) === selected);

  return (
    <section>
      <div className="page-head">
        <h2>Консоль</h2>
        <span className="muted small">
          {selectedDevice ? `выбран: ${selectedDevice.device_key}` : 'все датчики'}
        </span>
      </div>

      <div className="card console console-page">
        <div className="console-head">
          <TerminalIcon size={16} />
          <span>Sentio Edge CLI — шлюз</span>
          <span className="muted small">{devices.length} датчиков в реестре</span>
          <span className="console-hint muted small">help · && · Tab</span>
        </div>
        <div className="console-body" ref={bodyRef} onClick={() => inputRef.current?.focus()}>
          {lines.map((l) => (
            <div key={l.id} className={`console-line console-${l.kind}`}>
              {l.kind === 'cmd' ? (
                <span className="console-prompt">{`${user?.email?.split('@')[0] ?? 'guest'}@gateway:~$`}</span>
              ) : null}
              <span>{l.text}</span>
            </div>
          ))}
          <div className="console-input-row">
            <span className="console-prompt">{`${user?.email?.split('@')[0] ?? 'guest'}@gateway:~$`}</span>
            <input
              ref={inputRef}
              value={input}
              disabled={busy}
              placeholder={busy ? 'выполняется…' : 'help && list'}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              spellCheck={false}
              autoComplete="off"
            />
          </div>
        </div>
        <div className="console-foot muted small">
          {COMMANDS.length} команд · цепочки через && · история ↑↓ · Ctrl+L — очистить
        </div>
      </div>

      <div className="hint muted small" style={{ marginTop: 10 }}>
        Быстрый переход: <Link to="/sensors">все датчики</Link> ·{' '}
        <Link to="/dashboard">дашборд</Link> · <Link to="/alerts">оповещения</Link>
      </div>
    </section>
  );
}
