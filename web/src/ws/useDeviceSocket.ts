import { useEffect, useRef, useState } from 'react';
import type { WsMessage } from '../types';

export function wsUrl(deviceKey: string, token: string): string {
  const base =
    import.meta.env.VITE_WS_URL ??
    `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.hostname}:8081`;
  return `${base}/ws?device_key=${encodeURIComponent(deviceKey)}&token=${encodeURIComponent(token)}`;
}

interface SocketState {
  connected: boolean;
  lastMessageAt: number | null;
}

/**
 * Открывает WebSocket к C++-сервису и передаёт кадры телеметрии в `onMessage`.
 * После обрыва переподключается через 3 секунды. Возвращает состояние
 * подключения и время последнего сообщения — для индикатора Live.
 */
export function useDeviceSocket(
  deviceKey: string | undefined,
  token: string | null,
  onMessage: (msg: WsMessage) => void,
  resetKey: number = 0,
): SocketState {
  const handlerRef = useRef(onMessage);
  handlerRef.current = onMessage;
  const [connected, setConnected] = useState(false);
  const [lastMessageAt, setLastMessageAt] = useState<number | null>(null);

  useEffect(() => {
    if (!deviceKey || !token) {
      setConnected(false);
      return undefined;
    }
    let socket: WebSocket | null = null;
    let retryTimer: number | undefined;
    let stopped = false;

    const connect = () => {
      if (stopped) return;
      socket = new WebSocket(wsUrl(deviceKey, token));
      socket.onopen = () => {
        if (!stopped) setConnected(true);
      };
      socket.onmessage = (event: MessageEvent) => {
        try {
          const data = JSON.parse(event.data as string) as WsMessage;
          if (typeof data.device_id === 'number' && typeof data.value === 'number') {
            handlerRef.current(data);
            if (!stopped) setLastMessageAt(Date.now());
          }
        } catch {
          // игнорируем повреждённые кадры
        }
      };
      socket.onclose = () => {
        if (!stopped) {
          setConnected(false);
          retryTimer = window.setTimeout(connect, 3000);
        }
      };
      socket.onerror = () => {
        socket?.close();
      };
    };

    connect();

    return () => {
      stopped = true;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      socket?.close();
    };
  }, [deviceKey, token, resetKey]);

  return { connected, lastMessageAt };
}
