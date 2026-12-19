import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Search } from 'lucide-react';
import type { CustomerProfile, SupportTicket } from '../../shared/types';
import { api, ApiError } from '../lib/api';
import { formatShortDate, TICKET_STATUS_META } from '../lib/labels';

interface HistoryViewProps {
  user: CustomerProfile;
  onActivityChanged: () => void;
}

type StatusFilter = 'all' | 'open' | 'resolved';

export function HistoryView({ user, onActivityChanged }: HistoryViewProps) {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [resolvingTicket, setResolvingTicket] = useState<SupportTicket | null>(null);
  const [solutionText, setSolutionText] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.history(user.customerId);
      setTickets(res.tickets);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not load support history.'
      );
    } finally {
      setLoading(false);
    }
  }, [user.customerId]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  async function handleResolveSubmit() {
    if (!resolvingTicket) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.updateTicket(user.customerId, resolvingTicket.id, {
        status: 'resolved',
        solutionProvided: solutionText.trim() || undefined,
      });
      setResolvingTicket(null);
      setSolutionText('');
      setNotice(
        res.retainedToHindsight
          ? 'Your issue has been marked as resolved and the solution was saved to your customer memory.'
          : res.memoryError
            ? `Your issue has been marked as resolved. (Note: the solution could not be saved to memory right now: ${res.memoryError})`
            : 'Your issue has been marked as resolved.'
      );
      await loadHistory();
      onActivityChanged();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not update the support ticket.'
      );
    } finally {
      setSaving(false);
    }
  }

  const filtered = tickets.filter((t) => {
    if (filter === 'open' && t.status === 'resolved') return false;
    if (filter === 'resolved' && t.status !== 'resolved') return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        (t.solutionProvided || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="pb-6 border-b border-slate-800/80">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
          My Support History
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          Review every complaint, its current status, steps that did not work, and solutions that resolved it.
        </p>
      </div>

      {/* Controls toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div
          className="inline-flex items-center gap-1 p-1 bg-[#131D33] border border-slate-800/80 rounded-lg self-start"
          role="group"
          aria-label="Filter support history"
        >
          {(
            [
              { id: 'all', label: 'All issues' },
              { id: 'open', label: 'Unresolved' },
              { id: 'resolved', label: 'Resolved' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tickets or solutions..."
            className="w-full pl-9 pr-3 py-2 bg-[#131D33] border border-slate-700/80 rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Table */}
      <div className="rounded-xl bg-[#131D33] border border-slate-800/80 overflow-x-auto">
        {loading ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-12 rounded-lg bg-slate-800/50 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-200">
              No matching support records
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Try clearing your filter or starting a new support chat.
            </p>
          </div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[720px]">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                <th className="px-5 py-3.5">Date</th>
                <th className="px-5 py-3.5">Complaint & description</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Solution provided</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-sm">
              {filtered.map((ticket) => {
                const statusMeta = TICKET_STATUS_META[ticket.status];
                return (
                  <tr
                    key={ticket.id}
                    className="hover:bg-[#182540]/60 transition-colors align-top"
                  >
                    <td className="px-5 py-4 text-xs text-slate-400 whitespace-nowrap tabular-nums">
                      <div className="font-mono text-slate-300">{ticket.id}</div>
                      <div className="mt-0.5">{formatShortDate(ticket.createdAt)}</div>
                    </td>
                    <td className="px-5 py-4 max-w-sm">
                      <p className="font-semibold text-white">{ticket.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">
                        {ticket.description}
                      </p>
                      {ticket.failedAttempts.length > 0 && (
                        <p className="mt-1.5 text-xs text-rose-300/90">
                          Did not work: {ticket.failedAttempts.join('; ')}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap text-xs">
                      <span className={`font-medium ${statusMeta.colorClass}`}>
                        {statusMeta.label}
                      </span>
                      {ticket.isDemo && (
                        <div className="text-slate-500 mt-0.5">Demo sample</div>
                      )}
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-300 max-w-xs leading-relaxed">
                      {ticket.solutionProvided || (
                        <span className="text-slate-500">Not resolved yet</span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-right whitespace-nowrap">
                      {ticket.status !== 'resolved' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setResolvingTicket(ticket);
                            setSolutionText(ticket.solutionProvided || '');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 rounded-lg transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Mark resolved</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-500">Completed</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Inline resolution dialog */}
      {resolvingTicket && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="resolve-dialog-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#131D33] border border-slate-700/90 p-6 space-y-4">
            <div>
              <h2 id="resolve-dialog-title" className="text-lg font-bold text-white">
                Mark issue as resolved
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {resolvingTicket.title}
              </p>
            </div>
            <div>
              <label
                htmlFor="solution-input"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                What fixed the problem? (saved so we can help you faster next time)
              </label>
              <textarea
                id="solution-input"
                rows={3}
                value={solutionText}
                onChange={(e) => setSolutionText(e.target.value)}
                placeholder="For example: Updating the network driver fixed the Wi-Fi drops."
                className="w-full px-3.5 py-2.5 bg-[#0B1120] border border-slate-700 rounded-lg text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setResolvingTicket(null);
                  setSolutionText('');
                }}
                className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleResolveSubmit}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save resolution'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
