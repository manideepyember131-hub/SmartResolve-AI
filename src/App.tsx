/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import {
  Brain,
  Clock,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  CustomerProfile,
  DashboardAnalytics,
  ServiceHealth,
  SupportTicket,
} from '../shared/types';
import { api, setAuthToken } from './lib/api';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView } from './components/DashboardView';
import { ChatView } from './components/ChatView';
import { MemoryView } from './components/MemoryView';
import { HistoryView } from './components/HistoryView';
import { PrivacyView } from './components/PrivacyView';

type ViewId = 'dashboard' | 'chat' | 'memory' | 'history' | 'privacy';

const NAV_ITEMS: Array<{
  id: ViewId;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'dashboard', label: 'Home', icon: Home },
  { id: 'chat', label: 'AI Support Chat', icon: MessageSquare },
  { id: 'memory', label: 'My Customer Memory', icon: Brain },
  { id: 'history', label: 'My Support History', icon: Clock },
  { id: 'privacy', label: 'Privacy & Settings', icon: ShieldCheck },
];

export default function App() {
  const [user, setUser] = useState<CustomerProfile | null>(null);
  const [view, setView] = useState<ViewId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [health, setHealth] = useState<ServiceHealth | null>(null);
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [recentTickets, setRecentTickets] = useState<SupportTicket[]>([]);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [chatPrefill, setChatPrefill] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    try {
      const h = await api.health();
      setHealth(h);
    } catch {
      setHealth(null);
    }
  }, []);

  const loadDashboard = useCallback(async (customerId: string) => {
    setDashboardLoading(true);
    try {
      const res = await api.dashboard(customerId);
      setAnalytics(res.analytics);
      setRecentTickets(res.recentTickets);
      setUser(res.profile);
    } catch {
      // Keep UI usable even if dashboard fetch transiently fails
    } finally {
      setDashboardLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  useEffect(() => {
    if (user) {
      void loadDashboard(user.customerId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.customerId, loadDashboard]);

  async function handleLogout() {
    try {
      await api.logout();
    } catch {
      // Clear local session regardless
    }
    setAuthToken(null);
    setUser(null);
    setAnalytics(null);
    setRecentTickets([]);
    setView('dashboard');
    setMobileMenuOpen(false);
  }

  function handleStartChat(prefill?: string) {
    if (prefill) setChatPrefill(prefill);
    setView('chat');
    setMobileMenuOpen(false);
  }

  function handleNavigate(nextView: ViewId) {
    setView(nextView);
    setMobileMenuOpen(false);
  }

  if (!user) {
    return (
      <AuthScreen
        onAuthenticated={(profile) => {
          setUser(profile);
          setView('dashboard');
          void loadHealth();
        }}
      />
    );
  }

  const activeNavLabel =
    NAV_ITEMS.find((n) => n.id === view)?.label || 'Home';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#080D1A] border-r border-slate-800/80">
      <div className="px-5 h-16 flex items-center justify-between border-b border-slate-800/80">
        <button
          type="button"
          onClick={() => handleNavigate('dashboard')}
          className="flex items-center gap-2.5 text-left cursor-pointer"
        >
          <span className="h-8 w-8 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400 font-display font-bold text-xs shrink-0">
            SR
          </span>
          <span className="font-display font-bold text-[15px] tracking-tight text-white whitespace-nowrap">
            SmartResolve AI
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-lg cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-blue-600/15 text-blue-300'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Signed-in customer footer */}
      <div className="p-4 border-t border-slate-800/80 space-y-3">
        <div className="flex items-center gap-3 min-w-0">
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.fullName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover border border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-semibold text-slate-200 shrink-0">
              {user.fullName
                .split(' ')
                .map((s) => s[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">
              {user.fullName}
            </p>
            <p className="text-[11px] font-mono text-slate-400 truncate">
              {user.customerId}
              {user.isDemo ? ' · Demo' : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white bg-[#131D33] hover:bg-[#182540] border border-slate-800 rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile navigation drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/65"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-8 border-b border-slate-800/80 bg-[#0B1120]/95 backdrop-blur-sm sticky top-0 z-20 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-300 hover:text-white rounded-lg hover:bg-slate-800/60 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                SmartResolve AI
              </span>
              <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-white truncate">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {view !== 'chat' && (
              <button
                type="button"
                onClick={() => handleStartChat()}
                className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Start chat</span>
              </button>
            )}
          </div>
        </header>

        <main
          className={`flex-1 w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 ${
            view === 'chat' ? 'max-w-7xl' : 'max-w-6xl'
          }`}
        >
          {view === 'dashboard' && (
            <DashboardView
              user={user}
              analytics={analytics}
              recentTickets={recentTickets}
              health={health}
              loading={dashboardLoading}
              onStartChat={handleStartChat}
              onOpenView={handleNavigate}
            />
          )}
          {view === 'chat' && (
            <ChatView
              user={user}
              health={health}
              initialPrompt={chatPrefill}
              onInitialPromptConsumed={() => setChatPrefill(null)}
              onActivityChanged={() => void loadDashboard(user.customerId)}
            />
          )}
          {view === 'memory' && (
            <MemoryView user={user} onStartChat={handleStartChat} />
          )}
          {view === 'history' && (
            <HistoryView
              user={user}
              onActivityChanged={() => void loadDashboard(user.customerId)}
            />
          )}
          {view === 'privacy' && (
            <PrivacyView
              user={user}
              onLogout={() => void handleLogout()}
              onDataCleared={() => void loadDashboard(user.customerId)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
