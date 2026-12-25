import type { ReactNode } from 'react';
import { apiErrorMessage } from '../../api/client';
import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';

type IconName =
  | 'grid'
  | 'practice'
  | 'document'
  | 'chart'
  | 'briefcase'
  | 'settings'
  | 'arrow'
  | 'check'
  | 'close'
  | 'menu'
  | 'sun'
  | 'moon'
  | 'mic'
  | 'volume'
  | 'download'
  | 'upload'
  | 'logout'
  | 'clock'
  | 'plus'
  | 'chevron'
  | 'book'
  | 'search';
const icons: Record<IconName, ReactNode> = {
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </>
  ),
  practice: (
    <>
      <path d="M4 4h16v13H9l-5 4V4z" />
      <path d="m10 8 5 3-5 3z" />
    </>
  ),
  document: (
    <>
      <path d="M5 3h9l5 5v13H5zM14 3v6h5M8 13h8M8 17h6" />
    </>
  ),
  chart: (
    <>
      <path d="M3 3v18h18M7 16l4-5 4 2 5-7" />
    </>
  ),
  briefcase: (
    <>
      <rect x="3" y="7" width="18" height="14" rx="2" />
      <path d="M8 7V3h8v4M3 12h18M10 12v3h4v-3" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h16M4 17h16" />
      <circle cx="8" cy="7" r="3" fill="var(--surface)" />
      <circle cx="16" cy="17" r="3" fill="var(--surface)" />
    </>
  ),
  arrow: <path d="M3 12h17m-7-7 7 7-7 7" />,
  check: <path d="m4 12 5 5L20 6" />,
  close: <path d="m5 5 14 14M19 5 5 19" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2" />
    </>
  ),
  moon: <path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10z" />,
  mic: (
    <>
      <rect x="9" y="3" width="6" height="12" rx="3" />
      <path d="M5 11v1a7 7 0 0 0 14 0v-1m-7 8v3m-4 0h8" />
    </>
  ),
  volume: (
    <>
      <path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14" />
    </>
  ),
  download: <path d="M12 3v12m-5-5 5 5 5-5M3 17v4h18v-4" />,
  upload: <path d="M12 15V3m-5 5 5-5 5 5M3 17v4h18v-4" />,
  logout: <path d="M10 3H4v18h6m4-5 5-4-5-4m-5 4h11" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  chevron: <path d="m9 5 7 7-7 7" />,
  book: (
    <>
      <path d="M4 3h16v18H4zM8 3v18M12 8h5m-5 4h5" />
    </>
  ),
  search: (
    <>
      <circle cx="10" cy="10" r="6" />
      <path d="m15 15 6 6" />
    </>
  ),
};
export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name]}
    </svg>
  );
}
export function Brand() {
  return (
    <Link className="brand" to="/" aria-label="Roundcraft home">
      <span className="brand-mark" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <path
            d="M5 6h10a5 5 0 0 1 0 10H5V6Zm0 10 10-10M12 16l5 5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span>
        roundcraft<span className="brand-period">.</span>
      </span>
    </Link>
  );
}
export function PageHeading({
  kicker,
  title,
  description,
  action,
}: {
  kicker: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        <div className="eyebrow">{kicker}</div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="heading-action">{action}</div>}
    </header>
  );
}
export function Panel({
  title,
  note,
  action,
  children,
  className = '',
}: {
  title?: string;
  note?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      {title && (
        <header className="panel-heading">
          <div>
            <h2>{title}</h2>
            {note && <p>{note}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}
export function Notice({
  children,
  kind = 'info',
}: {
  children: ReactNode;
  kind?: 'error' | 'info' | 'success';
}) {
  return (
    <div className={`notice notice-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}
export function Empty({
  title,
  detail,
  link,
  label,
}: {
  title: string;
  detail: string;
  link?: string;
  label?: string;
}) {
  return (
    <div className="empty-state">
      <span className="empty-mark">
        <Icon name="document" size={24} />
      </span>
      <h3>{title}</h3>
      <p>{detail}</p>
      {link && (
        <Link className="button secondary" to={link}>
          {label || 'Get started'} <Icon name="arrow" />
        </Link>
      )}
    </div>
  );
}
export function Loading({ label = 'Working on it…' }: { label?: string }) {
  return (
    <div className="loading-state" role="status">
      <span className="spinner" aria-hidden="true" /> {label}
    </div>
  );
}
export function Consent({
  checked,
  onChange,
  children,
  provider = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  provider?: boolean;
}) {
  return (
    <label className="consent">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {children}
        {provider && (
          <small className="provider-consent">
            Free model providers may retain input and output or use it to improve their services or
            models. Use anonymized practice content only; remove personal and confidential
            information first. More than one provider may process data if fallback is needed.
          </small>
        )}
      </span>
    </label>
  );
}
export function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: ReactNode;
  detail?: string;
}) {
  return (
    <div className="metric">
      <div className="eyebrow">{label}</div>
      <strong>{value}</strong>
      {detail && <p>{detail}</p>}
    </div>
  );
}
export function SafeLink({ href, children }: { href: unknown; children: ReactNode }) {
  if (typeof href !== 'string') return <span>{children}</span>;
  try {
    const url = new URL(href);
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password)
      return (
        <a className="text-link" href={url.href} target="_blank" rel="noopener noreferrer">
          {children} <span aria-hidden="true">↗</span>
        </a>
      );
  } catch {
    /* Not an absolute web address. */
  }
  return <span>{children}</span>;
}
export function message(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  return apiErrorMessage(error, fallback);
}
export function duration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const m = Math.floor(seconds / 60),
    s = Math.floor(seconds % 60);
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}
export function dateLabel(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? '—'
    : parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
export function useRequest<T>(loader: () => Promise<T>, dependencies: unknown[]) {
  const [value, setValue] = useState<T | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setValue(null);
    setLoading(true);
    setError('');
    loader()
      .then((v) => {
        if (live) setValue(v);
      })
      .catch((e) => {
        if (live) setError(message(e));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [...dependencies, attempt]);
  return { value, loading, error, retry: () => setAttempt((n) => n + 1) };
}
