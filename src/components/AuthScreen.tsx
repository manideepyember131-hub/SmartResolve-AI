import { useState, type FormEvent } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import type { CustomerProfile } from '../../shared/types';
import { api, ApiError, setAuthToken } from '../lib/api';

interface AuthScreenProps {
  onAuthenticated: (user: CustomerProfile) => void;
}

const DEMO_CARDS = [
  {
    customerId: 'CUST-DEMO-01' as const,
    name: 'Elena Vance',
    role: 'Primary Demo · Dell XPS 15, Windows 11',
    detail: 'Has a previous Wi-Fi issue, failed router restart, and successful driver update.',
    avatarUrl: '/src/assets/images/avatar_demo_customer_1797688429047.jpg',
  },
  {
    customerId: 'CUST-DEMO-02' as const,
    name: 'Marcus Reed',
    role: 'Second Demo · MacBook Air M2, macOS',
    detail: 'Separate isolated customer account for verifying memory privacy between users.',
  },
];

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [loading, setLoading] = useState(false);
  const [demoLoadingId, setDemoLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await api.login({ identifier, password });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      } else {
        const res = await api.signup({
          fullName,
          email,
          customerId: customerId.trim() || undefined,
          password,
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Something went wrong. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoLogin(id: 'CUST-DEMO-01' | 'CUST-DEMO-02') {
    setError(null);
    setDemoLoadingId(id);
    try {
      const res = await api.demoLogin(id);
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to start demo session.'
      );
    } finally {
      setDemoLoadingId(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 grid lg:grid-cols-12 items-stretch">
      {/* Left column: Authentication & Demo Mode */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-between px-6 py-10 sm:px-12 lg:px-14">
        <div>
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400 font-display font-bold text-sm">
              SR
            </div>
            <span className="font-display font-bold text-lg tracking-tight text-white whitespace-nowrap">
              SmartResolve AI
            </span>
          </div>

          <div className="mt-10 max-w-md">
            <h1 className="text-3xl sm:text-[2.1rem] font-bold tracking-tight text-white leading-[1.15]">
              Your support history remembered. Your problems understood.
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-slate-400">
              Sign in to pick up right where you left off without repeating your device details or steps you already tried.
            </p>
          </div>

          {/* Mode tabs */}
          <div
            className="mt-8 inline-flex items-center gap-1 p-1 bg-[#131D33] border border-slate-800/80 rounded-lg"
            role="tablist"
            aria-label="Account access"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'login'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'signup'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 max-w-md space-y-4">
            {mode === 'signup' && (
              <>
                <div>
                  <label
                    htmlFor="full-name"
                    className="block text-sm font-medium text-slate-300 mb-1.5"
                  >
                    Full name
                  </label>
                  <input
                    id="full-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="w-full px-3.5 py-2.5 bg-[#131D33] border border-slate-700/80 rounded-lg text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="signup-email"
                      className="block text-sm font-medium text-slate-300 mb-1.5"
                    >
                      Email address
                    </label>
                    <input
                      id="signup-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 bg-[#131D33] border border-slate-700/80 rounded-lg text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="signup-custid"
                      className="block text-sm font-medium text-slate-300 mb-1.5"
                    >
                      Customer ID <span className="text-slate-500">(optional)</span>
                    </label>
                    <input
                      id="signup-custid"
                      type="text"
                      value={customerId}
                      onChange={(e) => setCustomerId(e.target.value)}
                      placeholder="CUST-1024"
                      className="w-full px-3.5 py-2.5 bg-[#131D33] border border-slate-700/80 rounded-lg text-sm text-white placeholder:text-slate-500 font-mono focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                </div>
              </>
            )}

            {mode === 'login' && (
              <div>
                <label
                  htmlFor="login-identifier"
                  className="block text-sm font-medium text-slate-300 mb-1.5"
                >
                  Email or Customer ID
                </label>
                <input
                  id="login-identifier"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="you@example.com or CUST-1024"
                  className="w-full px-3.5 py-2.5 bg-[#131D33] border border-slate-700/80 rounded-lg text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-password"
                className="block text-sm font-medium text-slate-300 mb-1.5"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={mode === 'signup' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === 'signup' ? 'At least 8 characters' : 'Enter your password'
                }
                className="w-full px-3.5 py-2.5 bg-[#131D33] border border-slate-700/80 rounded-lg text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              <span>
                {loading
                  ? mode === 'login'
                    ? 'Signing in...'
                    : 'Creating account...'
                  : mode === 'login'
                    ? 'Sign in'
                    : 'Create account'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Synthetic Demo Mode section */}
          <div className="mt-10 pt-8 border-t border-slate-800/80 max-w-md">
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <h2 className="text-sm font-semibold text-slate-200">
                Demo Mode · Synthetic customer accounts
              </h2>
            </div>
            <p className="text-xs text-slate-400 mb-4">
              Try returning-customer memory with synthetic sample profiles. No real personal data is used.
            </p>
            <div className="space-y-2.5">
              {DEMO_CARDS.map((card) => (
                <button
                  key={card.customerId}
                  type="button"
                  disabled={demoLoadingId !== null}
                  onClick={() => handleDemoLogin(card.customerId)}
                  className="w-full text-left flex items-center gap-3.5 p-3.5 rounded-xl bg-[#131D33] hover:bg-[#182540] border border-slate-800/90 hover:border-blue-500/40 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {card.avatarUrl ? (
                    <img
                      src={card.avatarUrl}
                      alt={card.name}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full object-cover shrink-0 border border-slate-700"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-semibold text-slate-200 shrink-0">
                      MR
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <span className="truncate">{card.name}</span>
                      <span className="text-xs font-mono font-normal text-slate-400">
                        · {card.customerId}
                      </span>
                    </div>
                    <p className="text-xs text-blue-300/90 mt-0.5 truncate">
                      {card.role}
                    </p>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      {card.detail}
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-10 flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />
          <span>
            Each customer’s memories are strictly isolated and protected from sensitive credential storage.
          </span>
        </div>
      </div>

      {/* Right column: Editorial dark navy architectural imagery */}
      <div className="hidden lg:block lg:col-span-6 xl:col-span-7 relative overflow-hidden bg-[#080D1A]">
        <img
          src="/src/assets/images/auth_hero_navy_1797688428224.jpg"
          alt="Calm modern support studio in deep navy lighting"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#080D1A] via-[#0B1120]/45 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B1120]/80 via-transparent to-transparent" />

        <div className="absolute bottom-14 left-12 right-12 max-w-xl">
          <p className="text-sm font-medium text-blue-300 tracking-wide">
            Memory-Powered Resolution Intelligence
          </p>
          <h2 className="mt-2.5 text-3xl font-bold text-white leading-tight">
            Nobody enjoys repeating the same story every time they ask for help.
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-slate-300">
            SmartResolve AI keeps track of your past issues, your device setup, what already failed, and what worked before—so support starts with understanding instead of starting over.
          </p>

          <div className="mt-8 grid grid-cols-3 gap-6 pt-6 border-t border-white/15">
            <div>
              <p className="text-sm font-semibold text-white">Isolated</p>
              <p className="mt-1 text-xs text-slate-300/80">
                Separate memory space per verified customer
              </p>
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Protected</p>
              <p className="mt-1 text-xs text-slate-300/80">
                Blocks passwords, codes, and payment details
              </p>
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Honest</p>
              <p className="mt-1 text-xs text-slate-300/80">
                Never guesses or fabricates past history
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
