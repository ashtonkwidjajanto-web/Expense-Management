// Domain types mirroring the database schema (supabase/migrations).

export type Role = 'member' | 'admin';
export type ReportStatus = 'draft' | 'submitted' | 'approved' | 'rejected';
export type ExtractionStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  created_at: string;
  updated_at: string;
}

export interface PersonRef {
  full_name: string;
  email: string;
}

export interface ExtractedData {
  fields: {
    merchant: string | null;
    transaction_date: string | null;
    currency: string | null;
    subtotal: number | null;
    tax: number | null;
    tip: number | null;
    discount: number | null;
    total: number | null;
    category: string | null;
  };
  warnings: string[];
  model?: string;
  extracted_at?: string;
}

export interface Receipt {
  id: string;
  user_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  extraction_status: ExtractionStatus;
  extraction_error: string | null;
  extracted: ExtractedData | null;
  extraction_started_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Expense {
  id: string;
  /** Advances on every change; saves must match it. */
  version: number;
  user_id: string;
  receipt_id: string | null;
  report_id: string | null;
  merchant: string | null;
  transaction_date: string | null;
  currency: string | null;
  subtotal: number | null;
  tax: number | null;
  tip: number | null;
  discount: number | null;
  total: number | null;
  /** Codes from the categories and factories lists; show their names, not these. */
  category: string | null;
  factory: string | null;
  business_purpose: string | null;
  notes: string | null;
  /** Why the amounts don't add up to the total, when they don't. */
  mismatch_reason: string | null;
  reviewed: boolean;
  created_at: string;
  updated_at: string;
}

export interface ExpenseWithRefs extends Expense {
  report: Pick<Report, 'id' | 'name' | 'status'> | null;
  owner?: PersonRef | null;
}

export interface Report {
  id: string;
  /** Advances on every change; saves must match it. */
  version: number;
  user_id: string;
  name: string;
  /** Snapshot of the employee's name, taken on submission. */
  employee_name: string | null;
  description: string | null;
  period_start: string | null;
  period_end: string | null;
  status: ReportStatus;
  submitted_at: string | null;
  decided_at: string | null;
  decided_by: string | null;
  feedback: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReportWithRefs extends Report {
  owner: PersonRef | null;
  reviewer: PersonRef | null;
}

export type ListName = 'categories' | 'factories';

export interface ListItem {
  /** Permanent. Expenses store this. */
  code: string;
  /** What people see. Can be changed at any time. */
  name: string;
  description: string;
  active: boolean;
  sort: number;
}

export interface CurrencyTotal {
  currency: string;
  total: number;
  count: number;
}

/** Editable expense fields (what the form and the database update accept). */
export type ExpenseInput = Pick<
  Expense,
  | 'merchant'
  | 'transaction_date'
  | 'currency'
  | 'subtotal'
  | 'tax'
  | 'tip'
  | 'discount'
  | 'total'
  | 'category'
  | 'factory'
  | 'business_purpose'
  | 'notes'
  | 'mismatch_reason'
>;
