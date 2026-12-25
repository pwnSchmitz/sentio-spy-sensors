interface Props {
  size?: number;
  className?: string;
}

/**
 * Логотип Sentio: градиентная плашка с «пульсом» датчика.
 * Линия пульса рисуется и мягко светится (CSS-анимация, без JS).
 */
export default function Logo({ size = 30, className }: Props) {
  return (
    <svg
      className={`logo ${className ?? ''}`}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      role="img"
      aria-label="Sentio"
    >
      <defs>
        <linearGradient id="sentio-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#34d399" />
          <stop offset="1" stopColor="#0ea5e9" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#sentio-g)" />
      <rect width="32" height="32" rx="8" className="logo-glow" />
      <path
        className="logo-pulse"
        d="M6 17h5l3-7 4 12 3-7h5"
        fill="none"
        stroke="#0b1220"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle className="logo-dot" cx="26" cy="17" r="1.9" fill="#0b1220" />
    </svg>
  );
}
