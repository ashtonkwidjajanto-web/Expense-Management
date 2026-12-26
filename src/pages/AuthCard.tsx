import type { ReactNode } from 'react';

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2 font-semibold text-ink">
          <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
            <rect x="6" y="3" width="20" height="26" rx="2" fill="#1F5C4A" />
            <path d="M11 10h10M11 15h10M11 20h6" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
          </svg>
          Expenses
        </div>
        <div className="rounded-lg border border-line bg-white p-6">
          <h1 className="text-xl font-semibold text-ink">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-ink-soft">{subtitle}</p>}
          <div className="mt-5">{children}</div>
        </div>
      </div>
    </div>
  );
}
