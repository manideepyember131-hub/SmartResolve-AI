import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Database,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { CustomerProfile, MemoryItem } from '../../shared/types';
import { api, ApiError } from '../lib/api';
import {
  formatShortDate,
  MEMORY_CATEGORY_META,
  MEMORY_CATEGORY_ORDER,
} from '../lib/labels';

interface MemoryViewProps {
  user: CustomerProfile;
  onStartChat: (prefill?: string) => void;
}

export function MemoryView({ user, onStartChat }: MemoryViewProps) {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [configured, setConfigured] = useState(true);
  const [reachable, setReachable] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState<string | null>(null);
  const [reflecting, setReflecting] = useState(false);
  const [reflectionText, setReflectionText] = useState<string | null>(null);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);

  const loadMemories = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.memories(user.customerId);
      setMemories(res.memories);
      setConfigured(res.configured);
      setReachable(res.reachable);
      if (res.error) setError(res.error);
    } catch (err) {
      setReachable(false);
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not retrieve your saved memories right now.'
      );
    } finally {
      setLoading(false);
    }
  }, [user.customerId]);

  useEffect(() => {
    void loadMemories();
  }, [loadMemories]);

  async function handleSeedDemo() {
    setSeeding(true);
    setSeedMessage(null);
    setError(null);
    try {
      const res = await api.seedDemoMemories();
      setSeedMessage(
        `Saved ${res.savedCount} of ${res.totalCount} synthetic demo memories into your isolated memory bank.`
      );
      await loadMemories();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not load synthetic demo memories.'
      );
    } finally {
      setSeeding(false);
    }
  }

  async function handleReflect() {
    setReflecting(true);
    setError(null);
    try {
      const res = await api.reflectMemories(user.customerId);
      if (!res.ok) {
        setError(res.error || 'Could not summarize your memories right now.');
        setReflectionText(null);
      } else if (res.abstained || !res.text.trim()) {
        setReflectionText(
          'There is not enough saved history yet to summarize patterns. Start a support chat and check back later.'
        );
      } else {
        setReflectionText(res.text);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not summarize memories.'
      );
    } finally {
      setReflecting(false);
    }
  }

  async function handleDeleteDocument(documentId: string) {
    setDeletingDocId(documentId);
    setError(null);
    try {
      await api.deleteMemoryDocument(user.customerId, documentId);
      await loadMemories();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not delete that memory note.'
      );
    } finally {
      setDeletingDocId(null);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-800/80">
        <div className="max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            My Customer Memory
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Here is what SmartResolve AI remembers about your support experience so you never have to repeat yourself. Memories are kept strictly separate for your account ({user.customerId}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {user.isDemo && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedDemo}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#131D33] hover:bg-[#182540] border border-slate-700/80 text-slate-200 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <Database className="w-3.5 h-3.5 text-blue-300" />
              <span>{seeding ? 'Loading sample...' : 'Load demo memories'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={reflecting || !reachable}
            onClick={handleReflect}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Brain className="w-3.5 h-3.5" />
            <span>{reflecting ? 'Summarizing...' : 'Summarize my history'}</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadMemories()}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#131D33] hover:bg-[#182540] border border-slate-700/80 text-slate-300 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="Refresh memories"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {seedMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-200">
          {seedMessage}
        </div>
      )}

      {(!configured || !reachable || error) && (
        <div
          role="alert"
          className="flex items-start gap-3 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-sm text-amber-100"
        >
          <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-amber-200">
              {!configured
                ? 'Memory storage is not connected yet'
                : 'Could not retrieve saved memories'}
            </p>
            <p className="mt-1 text-xs text-amber-100/85 leading-relaxed">
              {error ||
                'Add HINDSIGHT_API_KEY in your server environment to store and retrieve persistent customer memories.'}
            </p>
          </div>
        </div>
      )}

      {reflectionText && (
        <section className="p-5 rounded-xl bg-[#131D33] border border-blue-500/30 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
            <Brain className="w-4 h-4" />
            <span>Memory-powered summary</span>
          </div>
          <p className="text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">
            {reflectionText}
          </p>
        </section>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-36 rounded-xl bg-[#131D33]/70 border border-slate-800/70 animate-pulse"
            />
          ))}
        </div>
      ) : reachable && memories.length === 0 ? (
        <div className="p-10 rounded-xl bg-[#131D33] border border-slate-800/80 text-center space-y-3">
          <p className="text-base font-semibold text-white">
            No memories saved for your account yet
          </p>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            {user.isDemo
              ? 'Click "Load demo memories" above to preload the synthetic sample scenario into persistent memory, or start a support chat.'
              : 'As you chat with SmartResolve AI, helpful facts like your device type, failed attempts, and working fixes will appear here.'}
          </p>
          <div className="pt-2 flex justify-center gap-3">
            {user.isDemo && (
              <button
                type="button"
                onClick={handleSeedDemo}
                className="px-4 py-2 bg-[#182540] hover:bg-slate-700/70 border border-slate-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Load demo memories
              </button>
            )}
            <button
              type="button"
              onClick={() => onStartChat()}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              Start support chat
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {MEMORY_CATEGORY_ORDER.map((category) => {
            const meta = MEMORY_CATEGORY_META[category];
            const items = memories.filter((m) => m.category === category);
            return (
              <section key={category} className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      {meta.title}
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {meta.description}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    {items.length} {items.length === 1 ? 'note' : 'notes'}
                  </span>
                </div>

                {items.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 border-t border-slate-800/70">
                    Nothing remembered in this category yet.
                  </p>
                ) : (
                  <div className="rounded-xl bg-[#131D33] border border-slate-800/80 divide-y divide-slate-800/80">
                    {items.map((item) => (
                      <div
                        key={item.id}
                        className="p-4 flex items-start justify-between gap-4"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                            <span className={`font-medium ${meta.toneClass}`}>
                              {meta.shortLabel}
                            </span>
                            {item.source === 'synthetic_demo' ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-slate-400">
                                  Synthetic demo sample
                                </span>
                              </>
                            ) : (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>From your support chats</span>
                              </>
                            )}
                            {(item.occurredAt || item.mentionedAt) && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">
                                  {formatShortDate(item.occurredAt || item.mentionedAt)}
                                </span>
                              </>
                            )}
                          </div>
                          <p className="text-sm leading-relaxed text-slate-100">
                            {item.text}
                          </p>
                        </div>

                        {item.documentId && (
                          <button
                            type="button"
                            disabled={deletingDocId === item.documentId}
                            onClick={() => handleDeleteDocument(item.documentId!)}
                            className="p-2 text-slate-500 hover:text-rose-300 rounded-lg hover:bg-rose-500/10 transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                            title="Remove this memory"
                            aria-label="Remove this memory"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
