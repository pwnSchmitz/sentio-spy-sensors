import type { TelemetryPoint } from '../types';

export interface Trend {
  slope: number;
  intercept: number;
}

/** Линейная регрессия по времени (мс) — для пунктирной линии тренда. */
export function linearTrend(points: TelemetryPoint[]): Trend | null {
  if (points.length < 2) return null;
  const base = new Date(points[0].ts).getTime();
  const xs = points.map((p) => new Date(p.ts).getTime() - base);
  const ys = points.map((p) => p.value);
  const n = xs.length;
  const sumX = xs.reduce((a, b) => a + b, 0);
  const sumY = ys.reduce((a, b) => a + b, 0);
  const sumXY = xs.reduce((acc, x, i) => acc + x * ys[i], 0);
  const sumXX = xs.reduce((acc, x) => acc + x * x, 0);
  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return null;
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  return { slope, intercept };
}

/** Значение тренда в момент ts. */
export function trendValue(trend: Trend, ts: string, baseMs: number): number {
  return trend.intercept + trend.slope * (new Date(ts).getTime() - baseMs);
}

/**
 * Сохраняет SVG-график Recharts в PNG: сериализует <svg>, рисует на canvas
 * с тёмным фоном и отдаёт data URL через скачивание.
 */
export function downloadChartPng(container: HTMLElement | null, filename: string): boolean {
  const svg = container?.querySelector('svg');
  if (!svg) return false;
  const rect = svg.getBoundingClientRect();
  const width = Math.max(640, Math.round(rect.width));
  const height = Math.max(360, Math.round(rect.height));
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('width', '100%');
  bg.setAttribute('height', '100%');
  bg.setAttribute('fill', '#0f141b');
  clone.insertBefore(bg, clone.firstChild);
  const xml = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      URL.revokeObjectURL(url);
      return;
    }
    ctx.fillStyle = '#0f141b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      link.click();
      URL.revokeObjectURL(link.href);
    }, 'image/png');
  };
  img.onerror = () => URL.revokeObjectURL(url);
  img.src = url;
  return true;
}
