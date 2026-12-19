import {
  AlertTriangle,
  ArrowRight,
  Brain,
  CheckCircle2,
  Clock,
  MessageSquare,
} from 'lucide-react';
import type {
  CustomerProfile,
  DashboardAnalytics,
  ServiceHealth,
  SupportTicket,
} from '../../shared/types';
import { formatShortDate, TICKET_STATUS_META } from '../lib/labels';

interface DashboardViewProps {
  user: CustomerProfile;
  analytics: DashboardAnalytics | null;
  recentTickets: SupportTicket[];
  health: ServiceHealth | null;
  loading: boolean;
  onStartChat: (prefill?: string) => void;
  onOpenView: (view: 'memory' | 'history' | 'privacy') => void;
}

export function DashboardView({
  user,
  analytics,
  recentTickets,
  health,
  loading,
  onStartChat,
  onOpenView,
}: DashboardViewProps) {
  const firstName = user.fullName.split(' ')[0] || user.fullName;
  const isReturning = user.loginCount > 1;
  const missingSetup =
    health && (!health.groq.configured || !health.hindsight.configured);
  const hindsightDown =
    health && health.hindsight.configured && !health.hindsight.reachable;

  return (
    <div className="space-y-8">
      {/* Honest setup notice only when backend keys are missing or unreachable */}
      {(missingSetup || hindsightDown) && (
        <div
          role="status"
          className="flex flex-col sm:flex-row sm:items-start gap-3 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-100"
        >
          <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
          <div className="text-sm leading-relaxed space-y-1">
            <p className="font-semibold text-amber-200">
              {hindsightDown
                ? 'Previous history cannot be reached right now'
                : 'Finish connecting your AI and memory keys'}
            </p>
            <p className="text-amber-100/85">
              {missingSetup && (
                <>
                  Add{' '}
                  {!health?.groq.configured && (
                    <span className="font-mono text-xs bg-black/25 px-1.5 py-0.5 rounded">
                      GROQ_API_KEY
                    </span>
                  )}
                  {!health?.groq.configured && !health?.hindsight.configured && ' and '}
                  {!health?.hindsight.configured && (
                    <span className="font-mono text-xs bg-black/25 px-1.5 py-0.5 rounded">
                      HINDSIGHT_API_KEY
                    </span>
                  )}{' '}
                  in your server environment (<span className="font-mono text-xs">.env</span>) to turn on live responses and persistent memory. SmartResolve AI never fakes saved memories.
                </>
              )}
              {!missingSetup && hindsightDown && (
                <>
                  {health?.hindsight.error ||
                    'Your support history service is temporarily unavailable. You can still open chat, and we will be transparent when history cannot be loaded.'}
                </>
              )}
            </p>
          </div>
        </div>
      )}

      {/* Hero welcome band */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-slate-800/80">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-blue-300">
            {isReturning ? 'Welcome back' : 'Welcome'}
            {user.isDemo ? ' · Demo Mode (Synthetic sample account)' : ''}
          </p>
          <h1 className="mt-2 text-3xl sm:text-[2.15rem] font-bold tracking-tight text-white">
            {isReturning
              ? `Good to see you again, ${firstName}.`
              : `How can we help today, ${firstName}?`}
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-slate-400">
            You do not need to explain everything from the beginning. SmartResolve AI checks your past support history, what device you use, and which steps already failed before suggesting what to try next.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onStartChat()}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
            <span>Start support chat</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenView('memory')}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#131D33] hover:bg-[#182540] border border-slate-700/80 text-slate-200 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Brain className="w-4 h-4 text-blue-300" />
            <span>View my memory</span>
          </button>
        </div>
      </section>

      {/* Personal summary strip (single-level horizontal grid) */}
      <section aria-label="Your support overview">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl bg-[#131D33] border border-slate-800/80">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Support conversations</span>
              <MessageSquare className="w-4 h-4 text-blue-300" />
            </div>
            <p className="mt-3 text-3xl font-bold text-white tabular-nums font-display">
              {loading ? '—' : analytics?.customerTotalConversations ?? 0}
            </p>
            <p className="mt-1.5 text-xs text-slate-400">
              Separate chats sharing your memory
            </p>
          </div>

          <div className="p-5 rounded-xl bg-[#131D33] border border-slate-800/80">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Previous issues</span>
              <Clock className="w-4 h-4 text-slate-500" />
            </div>
            <p className="mt-3 text-3xl font-bold text-white tabular-nums font-display">
              {loading ? '—' : (analytics?.customerOpenIssues ?? 0) + (analytics?.customerResolvedIssues ?? 0)}
            </p>
            <p className="mt-1.5 text-xs text-slate-400">
              Saved across your support visits
            </p>
          </div>

          <div className="p-5 rounded-xl bg-[#131D33] border border-slate-800/80">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Resolved issues</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            </div>
            <p className="mt-3 text-3xl font-bold text-white tabular-nums font-display">
              {loading ? '—' : analytics?.customerResolvedIssues ?? 0}
            </p>
            <p className="mt-1.5 text-xs text-emerald-300/90">
              Working fixes remembered for next time
            </p>
          </div>

          <div className="p-5 rounded-xl bg-[#131D33] border border-slate-800/80">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Unresolved issues</span>
              <AlertTriangle className="w-4 h-4 text-amber-400" />
            </div>
            <p className="mt-3 text-3xl font-bold text-white tabular-nums font-display">
              {loading ? '—' : analytics?.customerOpenIssues ?? 0}
            </p>
            <p className="mt-1.5 text-xs text-amber-300/90">
              Ready to continue whenever you are
            </p>
          </div>
        </div>
      </section>

      {/* Main split: Recent activity + Real application analytics */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        <section className="xl:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold text-white">Recent activity</h2>
            <button
              type="button"
              onClick={() => onOpenView('history')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-300 hover:text-blue-200 transition-colors cursor-pointer"
            >
              <span>See all history</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-20 rounded-xl bg-[#131D33]/70 border border-slate-800/70 animate-pulse"
                />
              ))}
            </div>
          ) : recentTickets.length === 0 ? (
            <div className="p-8 rounded-xl bg-[#131D33] border border-slate-800/80 text-center">
              <p className="text-sm font-medium text-slate-200">
                No past support requests yet
              </p>
              <p className="mt-1.5 text-xs text-slate-400 max-w-sm mx-auto">
                Start a conversation and SmartResolve AI will remember your device and solutions so you never have to repeat them.
              </p>
              <button
                type="button"
                onClick={() => onStartChat()}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Start your first chat
              </button>
            </div>
          ) : (
            <div className="rounded-xl bg-[#131D33] border border-slate-800/80 divide-y divide-slate-800/80">
              {recentTickets.map((ticket) => {
                const statusMeta = TICKET_STATUS_META[ticket.status];
                return (
                  <div
                    key={ticket.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#182540]/60 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span className="font-mono">{ticket.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatShortDate(ticket.updatedAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-medium ${statusMeta.colorClass}`}>
                          {statusMeta.label}
                        </span>
                        {ticket.isDemo && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-500">Demo sample</span>
                          </>
                        )}
                      </div>
                      <h3 className="mt-1.5 text-[15px] font-semibold text-white truncate">
                        {ticket.title}
                      </h3>
                      <p className="mt-1 text-xs text-slate-400 line-clamp-2">
                        {ticket.solutionProvided
                          ? `Solution that worked: ${ticket.solutionProvided}`
                          : ticket.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onStartChat(`I want to follow up on "${ticket.title}".`)
                      }
                      className="self-start sm:self-center inline-flex items-center gap-1.5 text-xs font-medium text-blue-300 hover:text-blue-200 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Continue</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Live application statistics (strictly real stored counts) */}
        <section className="xl:col-span-5 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Live support metrics</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Actual counts recorded by this application across sessions.
            </p>
          </div>

          <div className="rounded-xl bg-[#131D33] border border-slate-800/80 divide-y divide-slate-800/80">
            {[
              {
                label: 'Total support conversations',
                value: analytics?.totalConversations ?? 0,
              },
              {
                label: 'Total support interactions',
                value: analytics?.totalInteractions ?? 0,
              },
              {
                label: 'Resolved issues',
                value: analytics?.resolvedIssues ?? 0,
              },
              {
                label: 'Unresolved issues',
                value: analytics?.unresolvedIssues ?? 0,
              },
              {
                label: 'Returning customers',
                value: analytics?.returningCustomers ?? 0,
              },
              {
                label: 'Successful memory retrievals',
                value: analytics?.successfulMemoryRetrievals ?? 0,
              },
            ].map((stat) => (
              <div
                key={stat.label}
                className="px-5 py-3.5 flex items-center justify-between gap-4"
              >
                <span className="text-sm text-slate-300">{stat.label}</span>
                <span className="text-base font-mono font-semibold text-white tabular-nums">
                  {loading ? '—' : stat.value}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-2">
            <h3 className="text-xs font-semibold text-slate-300 mb-2.5">
              Quick ways to test memory
            </h3>
            <div className="space-y-2">
              {user.customerId === 'CUST-DEMO-01' ? (
                <>
                  <button
                    type="button"
                    onClick={() => onStartChat('My Wi-Fi is disconnecting again.')}
                    className="w-full text-left px-4 py-2.5 rounded-lg bg-[#131D33] hover:bg-[#182540] border border-slate-800/80 text-xs text-slate-200 transition-colors cursor-pointer flex items-center justify-between gap-2"
                  >
                    <span>“My Wi-Fi is disconnecting again.”</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onStartChat('Updating the network driver fixed my Wi-Fi issue.')
                    }
                    className="w-full text-left px-4 py-2.5 rounded-lg bg-[#131D33] hover:bg-[#182540] border border-slate-800/80 text-xs text-slate-200 transition-colors cursor-pointer flex items-center justify-between gap-2"
                  >
                    <span>“Updating the network driver fixed my Wi-Fi issue.”</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    onStartChat(
                      'My laptop keeps losing audio during calls. I prefer short, clear steps.'
                    )
                  }
                  className="w-full text-left px-4 py-2.5 rounded-lg bg-[#131D33] hover:bg-[#182540] border border-slate-800/80 text-xs text-slate-200 transition-colors cursor-pointer flex items-center justify-between gap-2"
                >
                  <span>“My laptop keeps losing audio during calls.”</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                </button>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
