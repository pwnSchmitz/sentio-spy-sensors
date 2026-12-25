import { useEffect, useRef, useState } from 'react';

interface Props {
  value: number | null | undefined;
  decimals?: number;
  className?: string;
}

/** Плавно анимирует число при изменении значения. */
export default function AnimatedNumber({ value, decimals = 1, className }: Props) {
  const target = value !== undefined && value !== null && Number.isFinite(value) ? value : 0;
  const [display, setDisplay] = useState(target);
  const displayRef = useRef(target);
  displayRef.current = display;

  useEffect(() => {
    if (displayRef.current === target) {
      setDisplay(target);
      return undefined;
    }
    let raf = 0;
    const from = displayRef.current;
    const start = performance.now();
    const duration = 600;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(from + (target - from) * eased);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  const text =
    value === undefined || value === null || !Number.isFinite(value)
      ? '—'
      : display.toFixed(decimals);
  return <span className={className}>{text}</span>;
}
