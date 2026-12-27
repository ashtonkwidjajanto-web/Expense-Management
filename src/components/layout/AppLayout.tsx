import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '@/auth/AuthProvider';
import { isAdmin } from '@/auth/permissions';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { clearUnsavedChanges, hasUnsavedChanges } from '@/lib/unsaved';
import { personName } from '@/lib/format';
import { DISCARD_DIALOG, UnsavedChangesGuard } from './UnsavedChangesGuard';

const NAV = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/receipts', label: 'Receipts' },
  { to: '/expenses', label: 'Expenses' },
  { to: '/reports', label: 'Reports' },
];

function navClass({ isActive }: { isActive: boolean }) {
  return `relative whitespace-nowrap px-1 py-3 text-sm font-medium transition-colors ${
    isActive
      ? 'text-ink after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-ledger'
      : 'text-ink-soft hover:text-ink'
  }`;
}

export function AppLayout() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const admin = isAdmin(profile);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  async function leaveAndSignOut() {
    clearUnsavedChanges();
    setConfirmSignOut(false);
    await signOut();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-paper">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 pt-3 sm:px-6">
          <NavLink to="/" className="flex items-center gap-2 font-semibold text-ink">
            <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
              <rect x="6" y="3" width="20" height="26" rx="2" fill="#1F5C4A" />
              <path d="M11 10h10M11 15h10M11 20h6" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
            </svg>
            Expenses
          </NavLink>
          <div className="flex items-center gap-3 text-sm">
            <NavLink to="/account" className="hidden text-ink-soft hover:text-ink sm:inline">
              {personName(profile)}
            </NavLink>
            <button
              type="button"
              className="text-ink-soft hover:text-ink"
              onClick={() => (hasUnsavedChanges() ? setConfirmSignOut(true) : void leaveAndSignOut())}
            >
              Sign out
            </button>
          </div>
        </div>
        <nav aria-label="Main" className="mx-auto max-w-6xl overflow-x-auto px-4 sm:px-6">
          <div className="flex gap-6">
            {NAV.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={navClass}>
                {item.label}
              </NavLink>
            ))}
            {admin && (
              <NavLink to="/admin" className={navClass}>
                Admin
              </NavLink>
            )}
            <NavLink to="/account" className={navClass}>
              Account
            </NavLink>
          </div>
        </nav>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <Outlet />
      </main>
      <UnsavedChangesGuard />
      <ConfirmDialog
        open={confirmSignOut}
        {...DISCARD_DIALOG}
        onConfirm={() => void leaveAndSignOut()}
        onCancel={() => setConfirmSignOut(false)}
      />
    </div>
  );
}
