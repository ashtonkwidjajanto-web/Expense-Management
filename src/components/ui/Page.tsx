import { formatMoney } from '@/lib/money';
import type { ReactNode } from 'react';

export function PageHeader({
  title,
  description,
  actions,
  meta,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
        {meta && <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft">{meta}</div>}
        {description && <p className="mt-1 text-sm text-ink-soft">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Section({
  title,
  action,
  children,
  className = '',
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`min-w-0 ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * White surface with a hairline border, used for tables and forms. `relative`
 * keeps visually hidden labels inside scrolling tables, so they can't make the
 * whole page wider than a phone screen.
 */
export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`relative rounded-lg border border-line bg-white ${className}`}>{children}</div>;
}

/** Formatted amount with tabular figures; shows the ISO code for clarity. */
export function Money({ amount, currency, className = '' }: { amount: number | string | null; currency: string | null; className?: string }) {
  return (
    <span className={`whitespace-nowrap tabular-nums ${className}`}>
      {formatMoney(amount, currency)}
      {currency && amount !== null && ' '}
      {currency && amount !== null && <span className="text-xs text-ink-faint">{currency}</span>}
    </span>
  );
}

/** Short warning shown under a table value. */
export function Flag({ children }: { children: string }) {
  return <span className="block text-xs font-medium text-warn">{children}</span>;
}
