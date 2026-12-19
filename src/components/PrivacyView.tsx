import { useState } from 'react';
import {
  CheckCircle2,
  Lock,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { CustomerProfile } from '../../shared/types';
import { api, ApiError } from '../lib/api';
import { formatShortDate } from '../lib/labels';

interface PrivacyViewProps {
  user: CustomerProfile;
  onLogout: () => void;
  onDataCleared: () => void;
}

export function PrivacyView({
  user,
  onLogout,
  onDataCleared,
}: PrivacyViewProps) {
  const [confirmAction, setConfirmAction] = useState<'chat' | 'memories' | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const [isolationCheck, setIsolationCheck] = useState<{
    testedId: string;
    status: number;
    message: string;
  } | null>(null);
  const [checkingIsolation, setCheckingIsolation] = useState(false);

  const otherCustomerId =
    user.customerId === 'CUST-DEMO-01' ? 'CUST-DEMO-02' : 'CUST-DEMO-01';

  async function runConfirmedAction() {
    if (!confirmAction) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (confirmAction === 'chat') {
        const res = await api.clearChat(user.customerId);
        setFeedback({
          tone: 'success',
          text: `Cleared ${res.removed} chat message(s) from your conversation history.`,
        });
      } else {
        await api.deleteAllMemories(user.customerId);
        setFeedback({
          tone: 'success',
          text: 'All saved customer memories for your account have been permanently deleted.',
        });
      }
      onDataCleared();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text:
          err instanceof ApiError
            ? err.message
            : 'That action could not be completed right now.',
      });
    } finally {
      setBusy(false);
      setConfirmAction(null);
    }
  }

  async function handleTestIsolation() {
    setCheckingIsolation(true);
    setIsolationCheck(null);
    try {
      await api.memories(otherCustomerId);
      setIsolationCheck({
        testedId: otherCustomerId,
        status: 200,
        message: 'Unexpected: cross-account access was allowed.',
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setIsolationCheck({
          testedId: otherCustomerId,
          status: err.status,
          message: err.message,
        });
      } else {
        setIsolationCheck({
          testedId: otherCustomerId,
          status: 0,
          message: 'Request could not be completed.',
        });
      }
    } finally {
      setCheckingIsolation(false);
    }
  }

  return (
    <div className="space-y-8 max-w-4xl">
      <div className="pb-6 border-b border-slate-800/80">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Privacy & Settings
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          See exactly what SmartResolve AI remembers, control your saved data, and verify that your account stays private.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-4 rounded-xl border text-sm ${
            feedback.tone === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Account info */}
      <section className="p-6 rounded-xl bg-[#131D33] border border-slate-800/80 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-white">Your account</h2>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 pt-2 border-t border-slate-800/80 text-sm">
          <div>
            <dt className="text-xs text-slate-400">Name</dt>
            <dd className="mt-1 font-medium text-white">{user.fullName}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-400">Customer ID</dt>
            <dd className="mt-1 font-mono text-white">{user.customerId}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-400">Email</dt>
            <dd className="mt-1 text-slate-200">{user.email}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-400">Account type & activity</dt>
            <dd className="mt-1 text-slate-200 tabular-nums">
              {user.isDemo ? 'Synthetic demo account' : 'Standard customer account'} · Joined{' '}
              {formatShortDate(user.createdAt)} · {user.loginCount} visits
            </dd>
          </div>
        </dl>
      </section>

      {/* Plain-language privacy explanation */}
      <section className="p-6 rounded-xl bg-[#131D33] border border-slate-800/80 space-y-4">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-blue-300 shrink-0" />
          <h2 className="text-base font-semibold text-white">
            What we remember and what we never save
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-slate-800/80 text-sm leading-relaxed">
          <div className="space-y-2">
            <p className="font-semibold text-emerald-300 text-xs">
              Information we keep to help you
            </p>
            <ul className="space-y-1.5 text-slate-300 text-xs list-disc list-inside">
              <li>Past support complaints and resolution status</li>
              <li>Device type, model, and operating system you share</li>
              <li>Solutions that fixed your issues before</li>
              <li>Troubleshooting steps that did not work</li>
              <li>Your requests for simpler or shorter steps</li>
            </ul>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-rose-300 text-xs">
              Information we block and never store
            </p>
            <ul className="space-y-1.5 text-slate-300 text-xs list-disc list-inside">
              <li>Passwords, passcodes, and PINs</li>
              <li>One-time verification codes (OTPs / 2FA)</li>
              <li>Access tokens or secret keys</li>
              <li>Payment card numbers and security codes</li>
              <li>Bank account numbers, IBANs, or SSNs</li>
            </ul>
          </div>
        </div>
      </section>

      {/* Account isolation self-check for hackathon demos */}
      <section className="p-6 rounded-xl bg-[#131D33] border border-slate-800/80 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 max-w-xl">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-blue-300 shrink-0" />
              <h2 className="text-base font-semibold text-white">
                Verify customer privacy protection
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              Try requesting another customer’s saved memories ({otherCustomerId}). The server must block this request so nobody else can ever read your history.
            </p>
          </div>
          <button
            type="button"
            disabled={checkingIsolation}
            onClick={handleTestIsolation}
            className="px-4 py-2 text-xs font-semibold text-slate-200 bg-[#182540] hover:bg-slate-700/80 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {checkingIsolation ? 'Checking...' : 'Run privacy check'}
          </button>
        </div>

        {isolationCheck && (
          <div
            className={`mt-3 p-3.5 rounded-lg border text-xs flex items-start gap-2.5 ${
              isolationCheck.status === 403
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
            }`}
          >
            {isolationCheck.status === 403 ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <p className="font-semibold">
                {isolationCheck.status === 403
                  ? `Protected: Access to ${isolationCheck.testedId} was denied (HTTP 403)`
                  : `Check result: HTTP ${isolationCheck.status}`}
              </p>
              <p className="opacity-90">{isolationCheck.message}</p>
            </div>
          </div>
        )}
      </section>

      {/* Data controls */}
      <section className="p-6 rounded-xl bg-[#131D33] border border-slate-800/80 space-y-5">
        <h2 className="text-base font-semibold text-white">Manage your data</h2>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800/80">
          <div>
            <p className="text-sm font-medium text-white">Clear conversation history</p>
            <p className="mt-0.5 text-xs text-slate-400">
              Removes chat messages stored for your current view without deleting your saved customer memory.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmAction('chat')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-200 bg-[#182540] hover:bg-slate-700 border border-slate-700 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear chat history</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-rose-200">
              Delete all customer memories
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              Permanently deletes your isolated memory bank in Hindsight Cloud, including past devices and solutions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmAction('memories')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-rose-200 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/35 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete my memories</span>
          </button>
        </div>
      </section>

      {/* In-app confirmation modal */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#131D33] border border-slate-700 p-6 space-y-4">
            <h3 className="text-lg font-bold text-white">
              {confirmAction === 'chat'
                ? 'Clear your conversation history?'
                : 'Delete all your saved memories?'}
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              {confirmAction === 'chat'
                ? 'This clears your visible support chat messages. Saved facts in My Customer Memory will remain until you delete them separately.'
                : 'This permanently deletes your saved memories from Hindsight Cloud. Next time you reach out, SmartResolve AI will start fresh without remembering earlier issues.'}
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={runConfirmedAction}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {busy
                  ? 'Deleting...'
                  : confirmAction === 'chat'
                    ? 'Clear messages'
                    : 'Delete permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
