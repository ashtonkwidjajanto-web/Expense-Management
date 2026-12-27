import type { ExtractionStatus, ReportStatus } from '@/types';

type Tone = 'neutral' | 'info' | 'success' | 'warn' | 'danger';

const TONES: Record<Tone, string> = {
  neutral: 'bg-ink/5 text-ink-soft',
  info: 'bg-sky-50 text-sky-800',
  success: 'bg-ledger-tint text-ledger-dark',
  warn: 'bg-warn-tint text-warn',
  danger: 'bg-danger-tint text-danger',
};

const DOTS: Record<Tone, string> = {
  neutral: 'bg-ink-faint',
  info: 'bg-sky-600',
  success: 'bg-ledger',
  warn: 'bg-warn',
  danger: 'bg-danger',
};

export function Badge({ tone, children }: { tone: Tone; children: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${DOTS[tone]}`} aria-hidden="true" />
      {children}
    </span>
  );
}

const REPORT: Record<ReportStatus, [Tone, string]> = {
  draft: ['neutral', 'Draft'],
  submitted: ['info', 'Submitted'],
  approved: ['success', 'Approved'],
  rejected: ['danger', 'Rejected'],
};

const EXTRACTION: Record<ExtractionStatus, [Tone, string]> = {
  pending: ['neutral', 'Waiting'],
  processing: ['info', 'Reading'],
  completed: ['success', 'Read'],
  failed: ['danger', 'Couldn’t read'],
};

export function ReportStatusBadge({ status }: { status: ReportStatus }) {
  const [tone, label] = REPORT[status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function ExtractionStatusBadge({ status }: { status: ExtractionStatus }) {
  const [tone, label] = EXTRACTION[status];
  return <Badge tone={tone}>{label}</Badge>;
}

/** A receipt with no expense yet. */
export function NeedsDetailsBadge() {
  return <Badge tone="warn">Needs details</Badge>;
}

export function ReviewStatusBadge({ reviewed }: { reviewed: boolean }) {
  return reviewed ? <Badge tone="success">Reviewed</Badge> : <Badge tone="warn">Needs review</Badge>;
}
