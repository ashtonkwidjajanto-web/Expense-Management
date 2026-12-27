import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, Link, Outlet, RouterProvider } from 'react-router-dom';
import type { ReactNode } from 'react';
import { UnsavedChangesGuard } from '@/components/layout/UnsavedChangesGuard';
import { ToastProvider } from '@/components/ui/Toast';
import type { ExpenseWithRefs } from '@/types';

export const expense = (patch: Partial<ExpenseWithRefs> = {}): ExpenseWithRefs => ({
  id: 'e1', version: 1, user_id: 'me', receipt_id: null, report_id: null, merchant: 'Cafe', transaction_date: '2026-12-05',
  currency: 'CAD', subtotal: null, tax: null, tip: null, discount: null, total: 10, category: 'Meals',
  business_purpose: null, notes: null, mismatch_reason: null, reviewed: true, created_at: '', updated_at: 't1',
  report: null, owner: null, ...patch,
});

export const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
export const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
export const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

/** Render a page inside the real navigation guard, with a menu link and a page to go back to. */
export function renderPage(page: ReactNode) {
  const router = createMemoryRouter(
    [
      {
        element: (<><Link to="/reports">Reports menu</Link><Outlet /><UnsavedChangesGuard /></>),
        children: [
          { path: '/start', element: <p>Start page</p> },
          { path: '/form', element: page },
          { path: '/expenses', element: <p>Expenses page</p> },
          { path: '/receipts', element: <p>Receipts page</p> },
          { path: '/reports', element: <p>Reports page</p> },
        ],
      },
    ],
    { initialEntries: ['/start', '/form'], initialIndex: 1 },
  );
  render(<ToastProvider><RouterProvider router={router} /></ToastProvider>);
  return router;
}
