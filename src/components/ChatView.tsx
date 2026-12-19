import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  MessageSquarePlus,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  Conversation,
  CustomerProfile,
  ServiceHealth,
} from '../../shared/types';
import { api, ApiError } from '../lib/api';
import { formatShortDate, formatTime, MEMORY_CATEGORY_META } from '../lib/labels';

interface ChatViewProps {
  user: CustomerProfile;
  health: ServiceHealth | null;
  initialPrompt?: string | null;
  onInitialPromptConsumed: () => void;
  onActivityChanged: () => void;
}

function formatConversationTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return formatTime(iso);
  return `${formatShortDate(iso)} · ${formatTime(iso)}`;
}

export function ChatView({
  user,
  health,
  initialPrompt,
  onInitialPromptConsumed,
  onActivityChanged,
}: ChatViewProps) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [input, setInput] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [creatingChat, setCreatingChat] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [expandedMemoryId, setExpandedMemoryId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Conversation | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const initialLoadDoneRef = useRef(false);

  const loadConversationMessages = useCallback(
    async (conv: Conversation) => {
      setLoadingMessages(true);
      setError(null);
      setNotice(null);
      setExpandedMemoryId(null);
      try {
        const res = await api.getConversation(user.customerId, conv.id);
        setActiveConversation(res.conversation);
        setMessages(res.messages);
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : 'Could not load that conversation.'
        );
      } finally {
        setLoadingMessages(false);
      }
    },
    [user.customerId]
  );

  const refreshConversations = useCallback(
    async (query?: string) => {
      try {
        const res = await api.listConversations(user.customerId, query);
        setConversations(res.conversations);
        return res.conversations;
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : 'Could not load your previous conversations.'
        );
        return [] as Conversation[];
      }
    },
    [user.customerId]
  );

  // Initial load for this authenticated customer
  useEffect(() => {
    let active = true;
    initialLoadDoneRef.current = false;
    setLoadingList(true);
    setError(null);
    setNotice(null);

    api
      .listConversations(user.customerId)
      .then(async (res) => {
        if (!active) return;
        setConversations(res.conversations);
        if (res.conversations.length > 0) {
          // Reopen most recent conversation automatically unless user starts a new one with a prefill
          const latest = res.conversations[0];
          const detail = await api.getConversation(user.customerId, latest.id);
          if (!active) return;
          setActiveConversation(detail.conversation);
          setMessages(detail.messages);
        } else {
          setActiveConversation(null);
          setMessages([]);
        }
        initialLoadDoneRef.current = true;
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof ApiError
              ? err.message
              : 'Could not load your conversation history.'
          );
        }
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });

    return () => {
      active = false;
    };
  }, [user.customerId]);

  // Debounced server-side conversation search
  useEffect(() => {
    if (!initialLoadDoneRef.current) return;
    const handle = setTimeout(() => {
      void refreshConversations(searchQuery);
    }, 220);
    return () => clearTimeout(handle);
  }, [searchQuery, refreshConversations]);

  useEffect(() => {
    if (initialPrompt) {
      setInput(initialPrompt);
      onInitialPromptConsumed();
    }
  }, [initialPrompt, onInitialPromptConsumed]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  async function handleNewChat() {
    if (creatingChat || sending) return;
    setError(null);
    setNotice(null);
    setCreatingChat(true);
    setExpandedMemoryId(null);
    setMobileDrawerOpen(false);
    try {
      const res = await api.createConversation(user.customerId);
      setActiveConversation(res.conversation);
      setMessages([]);
      setConversations((prev) => [
        res.conversation,
        ...prev.filter((c) => c.id !== res.conversation.id),
      ]);
      onActivityChanged();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not start a new chat right now.'
      );
    } finally {
      setCreatingChat(false);
    }
  }

  async function handleSelectConversation(conv: Conversation) {
    setMobileDrawerOpen(false);
    if (activeConversation?.id === conv.id && !loadingMessages) return;
    await loadConversationMessages(conv);
  }

  async function handleConfirmDelete() {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    setError(null);
    setNotice(null);
    const target = pendingDelete;
    try {
      await api.deleteConversation(user.customerId, target.id);
      const updatedList = conversations.filter((c) => c.id !== target.id);
      setConversations(updatedList);
      setPendingDelete(null);

      if (activeConversation?.id === target.id) {
        if (updatedList.length > 0) {
          await loadConversationMessages(updatedList[0]);
        } else {
          setActiveConversation(null);
          setMessages([]);
        }
      }
      setNotice(
        'Conversation deleted. Your saved customer memory in SmartResolve AI remains intact.'
      );
      onActivityChanged();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not delete that conversation.'
      );
    } finally {
      setDeleting(false);
    }
  }

  async function sendText(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setError(null);
    setNotice(null);
    setSending(true);
    setInput('');

    try {
      const res = await api.sendMessage(
        user.customerId,
        trimmed,
        activeConversation?.id
      );
      if (res.conversation) {
        setActiveConversation(res.conversation);
      }
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      await refreshConversations(searchQuery);
      onActivityChanged();
    } catch (err) {
      if (err instanceof ApiError) {
        const payload = err.payload as
          | {
              conversation?: Conversation;
              userMessage?: ChatMessage;
              assistantMessage?: ChatMessage;
            }
          | undefined;
        if (payload?.conversation) {
          setActiveConversation(payload.conversation);
        }
        if (payload?.userMessage && payload?.assistantMessage) {
          setMessages((prev) => [
            ...prev,
            payload.userMessage!,
            payload.assistantMessage!,
          ]);
          await refreshConversations(searchQuery);
        } else {
          setError(err.message);
          setInput(trimmed);
        }
      } else {
        setError('Unable to send message right now. Please try again.');
        setInput(trimmed);
      }
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendText(input);
  }

  const starterPrompts =
    user.customerId === 'CUST-DEMO-01'
      ? [
          'My Wi-Fi is disconnecting again.',
          'Restarting the router did not solve it.',
          'Updating the network driver fixed it.',
          'My password is MySecretPass123! please check my account.',
        ]
      : [
          'My laptop Wi-Fi keeps disconnecting. I use a Dell laptop with Windows 11.',
          'Restarting the router did not solve it.',
          'My Wi-Fi is disconnecting again.',
          'My password is DemoPassword99 please fix it.',
        ];

  const latestAssistantWithMemory = [...messages]
    .reverse()
    .find((m) => m.role === 'assistant' && m.memoryStatus);

  const sidebarPanel = (
    <div className="flex flex-col h-full bg-[#0E1628] border border-slate-800/80 rounded-2xl overflow-hidden">
      <div className="p-4 border-b border-slate-800/80 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-white">Conversations</h2>
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-white rounded-md cursor-pointer"
            aria-label="Close conversations drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          disabled={creatingChat || sending}
          onClick={() => void handleNewChat()}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <MessageSquarePlus className="w-4 h-4 shrink-0" />
          <span>{creatingChat ? 'Starting...' : '+ New Chat'}</span>
        </button>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search conversations..."
            aria-label="Search conversations"
            className="w-full pl-8 pr-3 py-2 bg-[#131D33] border border-slate-700/80 rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {loadingList ? (
          <div className="space-y-2 p-1">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-16 rounded-xl bg-[#131D33]/70 animate-pulse"
              />
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <div className="p-4 text-center space-y-1">
            <p className="text-xs font-medium text-slate-300">
              {searchQuery.trim()
                ? 'No matching conversations'
                : 'No previous conversations yet'}
            </p>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {searchQuery.trim()
                ? 'Try a different search word.'
                : 'Send a message to start your first saved chat.'}
            </p>
          </div>
        ) : (
          conversations.map((conv) => {
            const isActive = activeConversation?.id === conv.id;
            return (
              <div
                key={conv.id}
                className={`group relative rounded-xl transition-colors border ${
                  isActive
                    ? 'bg-blue-600/15 border-blue-500/35'
                    : 'bg-transparent border-transparent hover:bg-[#131D33] hover:border-slate-800/80'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void handleSelectConversation(conv)}
                  className="w-full text-left pl-3 pr-9 py-2.5 cursor-pointer"
                >
                  <p
                    className={`text-xs font-semibold truncate ${
                      isActive ? 'text-white' : 'text-slate-200'
                    }`}
                  >
                    {conv.title}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400 truncate">
                    {conv.lastMessagePreview || 'Ready for your first message'}
                  </p>
                  <p className="mt-1 text-[10px] text-slate-500 tabular-nums">
                    {formatConversationTimestamp(conv.updatedAt)}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPendingDelete(conv);
                  }}
                  aria-label={`Delete conversation ${conv.title}`}
                  title="Delete conversation"
                  className="absolute right-2 top-2.5 p-1.5 rounded-md text-slate-500 hover:text-rose-300 hover:bg-rose-500/10 opacity-75 lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100 transition-all cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="px-4 py-2.5 border-t border-slate-800/80 text-[11px] text-slate-400 leading-relaxed">
        Your customer memory stays shared across every conversation.
      </div>
    </div>
  );

  return (
    <div className="flex gap-5 h-[calc(100vh-7.5rem)] min-h-[560px] max-h-[920px] relative">
      {/* Desktop Conversation History Sidebar */}
      <aside className="hidden lg:block w-72 shrink-0 h-full">
        {sidebarPanel}
      </aside>

      {/* Mobile Conversation Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/65"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative w-80 max-w-[88vw] h-full p-3 z-10 bg-[#0B1120]">
            {sidebarPanel}
          </aside>
        </div>
      )}

      {/* Active Chat Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Chat header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-white truncate">
              {activeConversation?.title && activeConversation.title !== 'New conversation'
                ? activeConversation.title
                : 'AI Support Chat'}
            </h1>
            <p className="mt-0.5 text-xs text-slate-400 truncate">
              {activeConversation
                ? `Updated ${formatConversationTimestamp(activeConversation.updatedAt)} · Shared customer memory active`
                : 'Start a fresh chat — your saved support history stays remembered.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#131D33] hover:bg-[#182540] border border-slate-700/80 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
              <span>History ({conversations.length})</span>
            </button>
            <button
              type="button"
              disabled={creatingChat || sending}
              onClick={() => void handleNewChat()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>+ New Chat</span>
            </button>
          </div>
        </div>

        {/* Honest live memory banner */}
        {health && !health.hindsight.reachable && (
          <div className="mt-3 flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
            <span>
              Previous history could not be retrieved right now ({health.hindsight.error || 'memory service unavailable'}). Responses will not pretend to remember earlier visits.
            </span>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="mt-3 px-3.5 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200"
          >
            {notice}
          </div>
        )}

        {latestAssistantWithMemory?.memoryStatus &&
          latestAssistantWithMemory.memoryStatus.reachable && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <Brain className="w-3.5 h-3.5 text-blue-300" />
              <span>
                {latestAssistantWithMemory.memoryStatus.recalled
                  ? `Last reply recalled ${latestAssistantWithMemory.memoryStatus.recalledCount} saved memory note(s) across your history`
                  : 'Connected to your shared customer memory'}
              </span>
              {latestAssistantWithMemory.memoryStatus.retained && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-300">
                    Saved {latestAssistantWithMemory.memoryStatus.retainedCount} new fact(s)
                  </span>
                </>
              )}
            </div>
          )}

        {/* Message stream */}
        <div className="flex-1 overflow-y-auto py-6 space-y-5 pr-1">
          {loadingList || loadingMessages ? (
            <div className="space-y-4">
              <div className="h-16 w-2/3 rounded-xl bg-[#131D33] animate-pulse" />
              <div className="h-16 w-1/2 ml-auto rounded-xl bg-blue-600/20 animate-pulse" />
            </div>
          ) : messages.length === 0 ? (
            <div className="max-w-xl py-4 space-y-5">
              <div className="rounded-2xl rounded-tl-sm px-4 py-3.5 bg-[#131D33] border border-slate-800/85 space-y-2">
                <p className="text-sm font-semibold text-white">
                  {user.loginCount > 1 || conversations.length > 1
                    ? `Welcome back, ${user.fullName.split(' ')[0]}! I’m SmartResolve AI.`
                    : `Hello, ${user.fullName.split(' ')[0]}! I’m SmartResolve AI.`}
                </p>
                <p className="text-sm leading-relaxed text-slate-300">
                  This is a fresh conversation, and you do not need to repeat earlier details. I automatically check your saved customer memory across all previous chats—including your device setup, failed attempts, and fixes that worked.
                </p>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-400">
                  Try a sample message
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendText(prompt)}
                      className="text-left p-3 rounded-xl bg-[#131D33] hover:bg-[#182540] border border-slate-800/80 hover:border-blue-500/40 text-xs leading-relaxed text-slate-200 transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[82%] sm:max-w-[70%] rounded-2xl rounded-tr-sm px-4 py-3 bg-blue-600 text-white">
                      <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                        {msg.content}
                      </p>
                      <p className="mt-1.5 text-[11px] text-blue-100/80 tabular-nums text-right">
                        {formatTime(msg.createdAt)}
                        {msg.sensitiveBlocked ? ' · Sensitive data redacted' : ''}
                      </p>
                    </div>
                  </div>
                );
              }

              if (msg.role === 'warning') {
                return (
                  <div key={msg.id} className="flex justify-start">
                    <div className="max-w-[88%] sm:max-w-[76%] rounded-xl px-4 py-3.5 bg-amber-500/10 border border-amber-500/35 text-amber-100">
                      <div className="flex items-center gap-2 text-xs font-semibold text-amber-200 mb-1.5">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        <span>Sensitive information protected</span>
                      </div>
                      <p className="text-sm leading-relaxed whitespace-pre-wrap">
                        {msg.content}
                      </p>
                      <p className="mt-2 text-[11px] text-amber-200/80">
                        Not saved to memory · {formatTime(msg.createdAt)}
                      </p>
                    </div>
                  </div>
                );
              }

              const recalled = msg.recalledMemories || [];
              const saved = msg.savedMemories || [];
              const status = msg.memoryStatus;
              const isExpanded = expandedMemoryId === msg.id;

              return (
                <div key={msg.id} className="flex justify-start">
                  <div className="max-w-[88%] sm:max-w-[78%] space-y-2.5">
                    <div className="rounded-2xl rounded-tl-sm px-4 py-3.5 bg-[#131D33] border border-slate-800/85 text-slate-100">
                      {status && (
                        <div className="mb-2.5 pb-2 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                          {status.recalled ? (
                            <span className="inline-flex items-center gap-1.5 text-blue-300 font-medium">
                              <Brain className="w-3.5 h-3.5" />
                              <span>
                                I remembered {status.recalledCount} note(s) from your history
                              </span>
                            </span>
                          ) : !status.reachable ? (
                            <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>Previous history could not be retrieved</span>
                            </span>
                          ) : (
                            <span className="text-slate-400">
                              No earlier history matched this question
                            </span>
                          )}

                          {recalled.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedMemoryId(isExpanded ? null : msg.id)
                              }
                              className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
                            >
                              <span>
                                {isExpanded ? 'Hide details' : 'See what was recalled'}
                              </span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      )}

                      {isExpanded && recalled.length > 0 && (
                        <div className="mb-3 pb-3 border-b border-slate-800/80 space-y-2">
                          {recalled.map((mem) => {
                            const cat = MEMORY_CATEGORY_META[mem.category];
                            return (
                              <div key={mem.id} className="text-xs leading-relaxed">
                                <span className={`font-medium ${cat.toneClass}`}>
                                  {cat.shortLabel}
                                </span>
                                {mem.source === 'synthetic_demo' && (
                                  <span className="text-slate-500"> · Demo sample</span>
                                )}
                                <span className="text-slate-400"> — </span>
                                <span className="text-slate-200">{mem.text}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                        {msg.content}
                      </p>

                      <div className="mt-3 pt-2 border-t border-slate-800/70 flex flex-wrap items-center gap-2 text-[11px] text-slate-400 tabular-nums">
                        <span>{formatTime(msg.createdAt)}</span>
                        {status?.retained && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-emerald-300">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>
                                Saved {saved.length} new memory note(s)
                              </span>
                            </span>
                          </>
                        )}
                        {status &&
                          !status.retained &&
                          (status.error || !status.reachable) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-300">
                                {status.error
                                  ? `Memory was not saved: ${status.error}`
                                  : 'Memory was not saved (service unavailable)'}
                              </span>
                            </>
                          )}
                      </div>
                    </div>

                    {msg.suggestedNextSteps && msg.suggestedNextSteps.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {msg.suggestedNextSteps.map((step) => (
                          <button
                            key={step}
                            type="button"
                            disabled={sending}
                            onClick={() => void sendText(step)}
                            className="px-3 py-1.5 text-xs font-medium text-blue-200 bg-[#131D33] hover:bg-[#182540] border border-slate-700/80 hover:border-blue-500/40 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {step}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-tl-sm px-4 py-3 bg-[#131D33] border border-slate-800/85 text-xs text-slate-300">
                Checking your saved history and preparing a helpful reply...
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {error && (
          <div
            role="alert"
            className="mb-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200"
          >
            {error}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="pt-3 border-t border-slate-800/80 flex items-end gap-3"
        >
          <div className="flex-1">
            <label htmlFor="chat-input" className="sr-only">
              Describe your support problem
            </label>
            <textarea
              id="chat-input"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendText(input);
                }
              }}
              placeholder="Describe your problem or tell us what worked or failed..."
              className="w-full resize-none px-4 py-2.5 bg-[#131D33] border border-slate-700/80 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
            <p className="mt-1.5 text-[11px] text-slate-500">
              Please never share passwords, verification codes, or card numbers.
            </p>
          </div>
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="mb-5 inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Send</span>
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* Delete conversation confirmation modal */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-conv-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#131D33] border border-slate-700 p-6 space-y-4">
            <h3 id="delete-conv-title" className="text-lg font-bold text-white">
              Delete this conversation?
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              “{pendingDelete.title}” and its messages will be removed from your conversation list. Your saved customer memory in SmartResolve AI (devices, failed steps, and fixes that worked) will <strong className="text-white">not</strong> be deleted.
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-4 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Delete conversation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
