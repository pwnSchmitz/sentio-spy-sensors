import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { sensorsApi } from '../api/sensors';
import type { Alert, Device, Rule, TelemetryPoint, User } from '../types';
import { METRICS, formatValue, metricLabel, metricUnit } from '../types';
import { formatDateTime } from '../utils/format';
import { TerminalIcon } from './icons';

interface Props {
  device: Device | undefined;
  deviceId: number;
  metric: string;
  history: TelemetryPoint[];
  rules: Rule[];
  alerts: Alert[];
  user: User | null;
  onTheme: (theme: 'dark' | 'light') => void;
}

interface Line {
  id: number;
  kind: 'cmd' | 'out' | 'err' | 'ok' | 'muted' | 'sys';
  text: string;
}

const COMMANDS: { name: string; help: string }[] = [
  { name: 'help', help: 'список всех команд' },
  { name: 'info', help: 'карточка датчика (имя, локация, модель, прошивка)' },
  { name: 'status', help: 'соединение: онлайн, last_seen, аптайм, сигнал, батарея' },
  { name: 'metrics', help: 'метрики устройства и последние значения' },
  { name: 'telemetry [n]', help: 'последние n значений текущей метрики (по умолчанию 5)' },
  { name: 'history <metric> [n]', help: 'последние значения указанной метрики' },
  { name: 'avg|min|max <metric>', help: 'статистика по метрике за загруженный период' },
  { name: 'rules', help: 'правила оповещений этого датчика' },
  { name: 'alerts [n]', help: 'последние оповещения датчика' },
  { name: 'thresholds', help: 'текущие значения против порогов (OK / WARN)' },
  { name: 'log [n]', help: 'последние строки журнала устройства' },
  { name: 'ping', help: 'проверка канала (3 пакета)' },
  { name: 'net', help: 'сеть: RSSI, SNR, шлюз, канал' },
  { name: 'battery', help: 'батарея: уровень, напряжение, ресурс' },
  { name: 'firmware', help: 'версия прошивки и дата сборки' },
  { name: 'uptime', help: 'время наработки устройства' },
  { name: 'config', help: 'метаданные устройства (JSON)' },
  { name: 'reboot', help: 'перезагрузка устройства (симуляция)' },
  { name: 'ota <version>', help: 'обновление прошивки (симуляция)' },
  { name: 'theme [dark|light]', help: 'переключить тему интерфейса' },
  { name: 'date', help: 'текущее время' },
  { name: 'whoami', help: 'текущий пользователь' },
  { name: 'echo <text>', help: 'вывести текст' },
  { name: 'clear', help: 'очистить консоль' },
  { name: 'exit', help: 'завершить сеанс' },
];

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) {
    h = (h * 31 + text.charCodeAt(i)) >>> 0;
  }
  return h;
}

export default function SensorConsole({
  device,
  deviceId,
  metric,
  history,
  rules,
  alerts,
  user,
  onTheme,
}: Props) {
  const [lines, setLines] = useState<Line[]>([]);
  const [input, setInput] = useState('');
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const nextId = useRef(1);
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const push = useCallback((items: Omit<Line, 'id'>[]) => {
    setLines((prev) => {
      const added = items.map((it) => ({ ...it, id: nextId.current++ }));
      return [...prev, ...added].slice(-400);
    });
  }, []);

  const boot = useCallback(() => {
    const key = device?.device_key ?? `sensor-${deviceId}`;
    push([
      { kind: 'sys', text: 'Sentio Edge CLI v2.4.1 — сеанс с датчиком' },
      { kind: 'muted', text: `подключение к ${key}…` },
      { kind: 'ok', text: `OK · handshake 42 мс · канал зашифрован` },
      { kind: 'muted', text: 'Введите `help` — список команд. Команды можно объединять через `&&`.' },
    ]);
  }, [device, deviceId, push]);

  useEffect(() => {
    boot();
  }, [boot]);

  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  const deviceRules = useMemo(
    () => rules.filter((r) => r.device_id === deviceId),
    [rules, deviceId],
  );
  const deviceAlerts = useMemo(
    () => alerts.filter((a) => a.device_id === deviceId),
    [alerts, deviceId],
  );

  const fetchMetric = useCallback(
    async (m: string, n: number): Promise<TelemetryPoint[]> => {
      const from = new Date(Date.now() - 6 * 3600 * 1000).toISOString();
      const data = await sensorsApi.telemetry(deviceId, m, from);
      return data.slice(-n);
    },
    [deviceId],
  );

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

      if (name === 'help') {
        out('Доступные команды:');
        for (const c of COMMANDS) {
          push([{ kind: 'muted', text: `  ${c.name.padEnd(20)} ${c.help}` }]);
        }
        out(`Всего команд: ${COMMANDS.length}. Пример: status && telemetry 5`);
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
        err('sudo: недостаточно прав. Обратитесь к администратору.');
        return false;
      }
      if (name === 'ls') {
        out('config.json  firmware.bin  telemetry.db  journal.log  network.conf');
        return true;
      }
      if (name === 'cat') {
        const file = args[0];
        if (file === 'firmware.bin') {
          out(`Sentio Edge firmware ${device?.metadata?.firmware ?? '1.4.2'} (build 2026-12-01)`);
        } else if (file === 'telemetry.db') {
          out('база телеметрии: партиционирована по месяцам, сжатие zstd');
        } else if (file === 'journal.log') {
          out('используйте команду `log`');
        } else if (file === 'network.conf' || file === 'config.json') {
          out(JSON.stringify(device?.metadata ?? {}, null, 2));
        } else {
          err(`cat: ${file ?? ''}: нет такого файла`);
          return false;
        }
        return true;
      }
      if (name === 'theme') {
        const t = (args[0] ?? '').toLowerCase();
        if (t === 'dark' || t === 'light') {
          onTheme(t);
          ok(`тема переключена: ${t}`);
          return true;
        }
        err('использование: theme [dark|light]');
        return false;
      }
      if (name === 'info') {
        if (!device) {
          err('устройство не найдено');
          return false;
        }
        out(`имя:       ${device.name}`);
        out(`ключ:      ${device.device_key}`);
        out(`локация:   ${device.location ?? '—'}`);
        out(`модель:    ${String(device.metadata?.model ?? '—')}`);
        out(`прошивка:  ${String(device.metadata?.firmware ?? '—')}`);
        out(`владелец:   ${user?.email ?? '—'}`);
        out(`создан:    ${formatDateTime(device.created_at)}`);
        return true;
      }
      if (name === 'status') {
        if (!device) {
          err('устройство не найдено');
          return false;
        }
        const h = hash(device.device_key);
        const rssi = -38 - (h % 38);
        const battery = 55 + (h % 45);
        const uptimeSec = Math.max(
          3600,
          Math.floor((Date.now() - new Date(device.created_at).getTime()) / 1000) + (h % 5000),
        );
        out(`состояние:  ${device.online ? 'ОНЛАЙН' : 'ОФЛАЙН'}`);
        out(`last_seen: ${device.last_seen ? formatDateTime(device.last_seen) : '—'}`);
        out(`аптайм:    ${Math.floor(uptimeSec / 86400)} д ${Math.floor((uptimeSec % 86400) / 3600)} ч`);
        out(`сигнал:    ${rssi} dBm`);
        out(`батарея:   ${battery}%`);
        out(`частота:   каждые 1.5 с`);
        return true;
      }
      if (name === 'metrics') {
        const metaMetrics = Array.isArray(device?.metadata?.metrics)
          ? (device.metadata.metrics as string[])
          : METRICS.map((m) => m.key);
        out('метрики устройства:');
        for (const m of metaMetrics) {
          const v = device?.last_values[m];
          const label = METRICS.find((x) => x.key === m)?.label ?? m;
          const unit = METRICS.find((x) => x.key === m)?.unit ?? '';
          push([
            {
              kind: 'muted',
              text: `  ${label.padEnd(14)} ${v !== undefined ? `${formatValue(v)} ${unit}` : 'нет данных'}`,
            },
          ]);
        }
        return true;
      }
      if (name === 'telemetry' || name === 'history') {
        let m = metric;
        let n = 5;
        if (name === 'history') {
          m = args[0] ?? metric;
          if (!METRICS.some((x) => x.key === m)) {
            err(`неизвестная метрика "${m}". Доступны: ${METRICS.map((x) => x.key).join(', ')}`);
            return false;
          }
          n = Number(args[1] ?? 10) || 10;
        } else {
          n = Number(args[0] ?? 5) || 5;
        }
        const data = m === metric ? history.slice(-n) : await fetchMetric(m, n);
        if (data.length === 0) {
          out(`нет данных по метрике ${m}`);
          return true;
        }
        out(`последние ${data.length} значений · ${metricLabel(m)} (${metricUnit(m)}):`);
        for (const p of data) {
          push([{ kind: 'muted', text: `  ${formatDateTime(p.ts)}  ${formatValue(p.value)}` }]);
        }
        return true;
      }
      if (name === 'avg' || name === 'min' || name === 'max') {
        const m = args[0] ?? metric;
        if (!METRICS.some((x) => x.key === m)) {
          err(`неизвестная метрика "${m}"`);
          return false;
        }
        const data = m === metric ? history : await fetchMetric(m, 500);
        if (data.length === 0) {
          out(`нет данных по метрике ${m}`);
          return true;
        }
        const values = data.map((p) => p.value);
        const v =
          name === 'avg'
            ? values.reduce((a, b) => a + b, 0) / values.length
            : name === 'min'
              ? Math.min(...values)
              : Math.max(...values);
        out(`${name} ${metricLabel(m)} за ${data.length} точек: ${formatValue(v)} ${metricUnit(m)}`);
        return true;
      }
      if (name === 'rules') {
        if (deviceRules.length === 0) {
          out('правил нет');
          return true;
        }
        out(`правил: ${deviceRules.length}`);
        for (const r of deviceRules) {
          push([
            {
              kind: 'muted',
              text: `  [${r.enabled ? 'вкл' : 'выкл'}] ${metricLabel(r.metric)} ${r.condition} ${r.threshold}`,
            },
          ]);
        }
        return true;
      }
      if (name === 'alerts') {
        const n = Number(args[0] ?? 5) || 5;
        const list = deviceAlerts.slice(0, n);
        if (list.length === 0) {
          out('оповещений нет');
          return true;
        }
        out(`последние оповещения (${list.length}):`);
        for (const a of list) {
          push([
            {
              kind: a.acknowledged ? 'muted' : 'err',
              text: `  ${formatDateTime(a.triggered_at)}  ${metricLabel(a.metric)} ${formatValue(a.value)}  ${a.acknowledged ? 'подтверждено' : 'новое'}`,
            },
          ]);
        }
        return true;
      }
      if (name === 'thresholds') {
        if (!device) {
          err('устройство не найдено');
          return false;
        }
        if (deviceRules.length === 0) {
          out('правил нет — пороги не заданы');
          return true;
        }
        for (const r of deviceRules) {
          const v = device.last_values[r.metric];
          const state =
            v === undefined ? 'нет данных' : r.enabled ? (r.condition === 'gt' ? (v > r.threshold ? 'WARN' : 'OK') : r.condition === 'lt' ? (v < r.threshold ? 'WARN' : 'OK') : (v === r.threshold ? 'WARN' : 'OK')) : 'выключено';
          push([
            {
              kind: state === 'WARN' ? 'err' : state === 'OK' ? 'ok' : 'muted',
              text: `  ${metricLabel(r.metric).padEnd(14)} ${String(v !== undefined ? formatValue(v) : '—').padEnd(8)} ${r.condition} ${r.threshold}  → ${state}`,
            },
          ]);
        }
        return true;
      }
      if (name === 'log') {
        const n = Number(args[0] ?? 8) || 8;
        const entries = deviceAlerts
          .slice(0, n)
          .map((a) => `${formatDateTime(a.triggered_at)} alert ${metricLabel(a.metric)}=${formatValue(a.value)}`);
        const fill = [`${formatDateTime(device?.last_seen ?? new Date().toISOString())} telemetry flush ok`];
        out(`журнал (последние ${n} событий):`);
        for (const e of [...entries, ...fill].slice(0, n)) {
          push([{ kind: 'muted', text: `  ${e}` }]);
        }
        return true;
      }
      if (name === 'ping') {
        const h = hash(device?.device_key ?? String(deviceId));
        for (let i = 1; i <= 3; i += 1) {
          await new Promise((r) => window.setTimeout(r, 180));
          out(`64 bytes from ${device?.device_key ?? deviceId}: seq=${i} time=${(12 + ((h + i * 7) % 30))} ms`);
        }
        return true;
      }
      if (name === 'net') {
        const h = hash(device?.device_key ?? String(deviceId));
        out(`RSSI:   ${-38 - (h % 38)} dBm`);
        out(`SNR:    ${8 + (h % 18)} dB`);
        out(`шлюз:   10.0.0.1`);
        out(`канал:  ${(h % 11) + 1}`);
        out(`proto:  MQTT/TLS 1.3`);
        return true;
      }
      if (name === 'battery') {
        const h = hash(device?.device_key ?? String(deviceId));
        const level = 55 + (h % 45);
        out(`уровень:  ${level}%`);
        out(`напряжение: ${(3.3 + (level / 100) * 0.9).toFixed(2)} V`);
        out(`ресурс:   ${Math.round(400 + (level / 100) * 600)} циклов`);
        return true;
      }
      if (name === 'firmware') {
        out(`Sentio Edge ${String(device?.metadata?.firmware ?? '1.4.2')}`);
        out('build: 2026-12-01 · channel: stable');
        return true;
      }
      if (name === 'uptime') {
        const h = hash(device?.device_key ?? String(deviceId));
        const sec = Math.max(
          3600,
          Math.floor((Date.now() - new Date(device?.created_at ?? Date.now()).getTime()) / 1000) + (h % 5000),
        );
        out(`${Math.floor(sec / 86400)} д ${Math.floor((sec % 86400) / 3600)} ч ${Math.floor((sec % 3600) / 60)} мин`);
        return true;
      }
      if (name === 'config') {
        out(JSON.stringify(device?.metadata ?? {}, null, 2));
        return true;
      }
      if (name === 'reboot') {
        sys('перезагрузка устройства…');
        await new Promise((r) => window.setTimeout(r, 700));
        out(' Sentio Edge: отключение передатчика');
        await new Promise((r) => window.setTimeout(r, 600));
        ok('устройство снова на связи · 42 мс');
        return true;
      }
      if (name === 'ota') {
        const version = args[0];
        if (!version) {
          err('использование: ota <version>');
          return false;
        }
        sys(`загрузка прошивки ${version}…`);
        for (const p of [25, 50, 75, 100]) {
          await new Promise((r) => window.setTimeout(r, 260));
          out(`  ${p}%`);
        }
        ok(`прошивка обновлена до ${version}`);
        return true;
      }
      err(`команда не найдена: ${name}. Введите \`help\`.`);
      return false;
    },
    [alerts, device, deviceAlerts, deviceId, deviceRules, fetchMetric, history, metric, push, user],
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
      let okAll = true;
      for (const part of chain) {
        const ok = await runCommand(part);
        if (!ok) {
          okAll = false;
          break;
        }
      }
      if (!okAll && chain.length > 1) {
        push([{ kind: 'muted', text: 'цепочка прервана: предыдущая команда завершилась ошибкой' }]);
      }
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

  const prompt = `${user?.email?.split('@')[0] ?? 'guest'}@${device?.device_key ?? deviceId}:~$`;

  return (
    <div className="card console fade-up" style={{ animationDelay: '300ms' }}>
      <div className="console-head">
        <TerminalIcon size={16} />
        <span>Консоль датчика</span>
        <span className="muted small">{device?.device_key ?? `sensor-${deviceId}`}</span>
        <span className="console-hint muted small">help · цепочки через &&</span>
      </div>
      <div
        className="console-body"
        ref={bodyRef}
        onClick={() => inputRef.current?.focus()}
      >
        {lines.map((l) => (
          <div key={l.id} className={`console-line console-${l.kind}`}>
            {l.kind === 'cmd' ? <span className="console-prompt">{prompt}</span> : null}
            <span>{l.text}</span>
          </div>
        ))}
        <div className="console-input-row">
          <span className="console-prompt">{prompt}</span>
          <input
            ref={inputRef}
            value={input}
            disabled={busy}
            placeholder={busy ? 'выполняется…' : 'help && status'}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            spellCheck={false}
            autoComplete="off"
          />
        </div>
      </div>
      <div className="console-foot muted small">
        {COMMANDS.length} команд · Tab — автодополнение · ↑↓ — история · Ctrl+L — очистить
      </div>
    </div>
  );
}
