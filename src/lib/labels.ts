import type { MemoryCategory, TicketStatus } from '../../shared/types';

export const MEMORY_CATEGORY_META: Record<
  MemoryCategory,
  {
    title: string;
    shortLabel: string;
    description: string;
    toneClass: string;
  }
> = {
  past_ticket: {
    title: 'Past Support Issues',
    shortLabel: 'Past issue',
    description: 'Problems you reported before so you never have to re-explain them.',
    toneClass: 'text-blue-300',
  },
  environment: {
    title: 'Device & Setup Information',
    shortLabel: 'Device & setup',
    description: 'Your computer, operating system, or software details you shared.',
    toneClass: 'text-sky-300',
  },
  frustration_context: {
    title: 'Your Support Preferences',
    shortLabel: 'Preference note',
    description: 'Requests you made, like skipping repeats or keeping steps brief.',
    toneClass: 'text-amber-300',
  },
  solution_worked: {
    title: 'Solutions That Worked',
    shortLabel: 'Worked before',
    description: 'Fixes that resolved your issue previously and may help again.',
    toneClass: 'text-emerald-300',
  },
  solution_failed: {
    title: 'Solutions That Did Not Work',
    shortLabel: 'Did not work',
    description: 'Steps you already tried unsuccessfully so we do not repeat them.',
    toneClass: 'text-rose-300',
  },
};

export const MEMORY_CATEGORY_ORDER: MemoryCategory[] = [
  'environment',
  'past_ticket',
  'solution_failed',
  'solution_worked',
  'frustration_context',
];

export const TICKET_STATUS_META: Record<
  TicketStatus,
  { label: string; colorClass: string }
> = {
  open: { label: 'Open', colorClass: 'text-amber-300' },
  in_progress: { label: 'In progress', colorClass: 'text-sky-300' },
  resolved: { label: 'Resolved', colorClass: 'text-emerald-300' },
};

export function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}
