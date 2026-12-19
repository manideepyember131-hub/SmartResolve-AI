import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  ChatMessage,
  Conversation,
  CustomerProfile,
  DashboardAnalytics,
  SupportTicket,
} from '../shared/types.js';
import { hashToken } from './security.ts';

export interface StoredUser extends CustomerProfile {
  passwordHash?: string; // Absent on demo-only accounts signed in via /api/auth/demo allowlist
}

interface StoredSession {
  tokenHash: string;
  customerId: string;
  createdAt: string;
  expiresAt: string;
}

interface AnalyticsCounters {
  totalInteractions: number;
  successfulMemoryRetrievals: number;
  sensitiveBlocksCount: number;
}

interface StoreData {
  users: StoredUser[];
  sessions: StoredSession[];
  tickets: SupportTicket[];
  conversations: Conversation[];
  messages: ChatMessage[];
  analytics: AnalyticsCounters;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

// Verify path confinement strictly inside DATA_DIR
if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid store file path configuration.');
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

function createInitialStore(): StoreData {
  const now = new Date().toISOString();
  const earlier = new Date(Date.now() - 1000 * 60 * 60 * 24 * 4).toISOString();
  const earlier2 = new Date(Date.now() - 1000 * 60 * 60 * 24 * 2).toISOString();

  return {
    users: [
      {
        customerId: 'CUST-DEMO-01',
        email: 'elena.demo@smartresolve.example',
        fullName: 'Elena Vance',
        isDemo: true,
        avatarUrl: '/src/assets/images/avatar_demo_customer_1797688429047.jpg',
        createdAt: earlier,
        loginCount: 3,
        lastSeenAt: earlier2,
      },
      {
        customerId: 'CUST-DEMO-02',
        email: 'marcus.demo@smartresolve.example',
        fullName: 'Marcus Reed',
        isDemo: true,
        createdAt: earlier,
        loginCount: 2,
        lastSeenAt: earlier2,
      },
    ],
    sessions: [],
    tickets: [
      {
        id: 'TKT-1041',
        customerId: 'CUST-DEMO-01',
        title: 'Laptop Wi-Fi keeps disconnecting',
        description:
          'Synthetic demo ticket: Dell XPS 15 on Windows 11 drops Wi-Fi every 20 minutes during video calls. Restarting the router did not solve it.',
        status: 'resolved',
        solutionProvided:
          'Updated the Intel Wi-Fi network adapter driver to the latest version and restarted the laptop.',
        failedAttempts: ['Restarting the router did not solve the disconnections.'],
        isDemo: true,
        createdAt: earlier,
        updatedAt: earlier2,
        resolvedAt: earlier2,
      },
      {
        id: 'TKT-1048',
        customerId: 'CUST-DEMO-01',
        title: 'Intermittent Wi-Fi drop after sleep mode',
        description:
          'Synthetic demo ticket: Following up on brief drops after waking the Dell XPS 15 from sleep on Windows 11.',
        status: 'open',
        failedAttempts: ['Restarting the router'],
        isDemo: true,
        createdAt: earlier2,
        updatedAt: now,
      },
      {
        id: 'TKT-2019',
        customerId: 'CUST-DEMO-02',
        title: 'Bluetooth headset audio cutting out',
        description:
          'Synthetic demo ticket: MacBook Air M2 on macOS Sequoia drops audio on wireless headphones during calls.',
        status: 'resolved',
        solutionProvided:
          'Reset the Audio MIDI sample rate to 48 kHz and re-paired the headset.',
        failedAttempts: ['Toggling Bluetooth off and on did not fix the dropout.'],
        isDemo: true,
        createdAt: earlier,
        updatedAt: earlier2,
        resolvedAt: earlier2,
      },
    ],
    conversations: [],
    messages: [],
    analytics: {
      totalInteractions: 0,
      successfulMemoryRetrievals: 0,
      sensitiveBlocksCount: 0,
    },
  };
}

let state: StoreData | null = null;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadStore(): StoreData {
  if (state) return state;
  ensureDir();
  if (!fs.existsSync(STORE_PATH)) {
    state = createInitialStore();
    saveStore();
    return state;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as StoreData;
    if (!Array.isArray(parsed.users) || !Array.isArray(parsed.tickets)) {
      throw new Error('Malformed store file');
    }
    // Prune expired sessions on load
    const nowMs = Date.now();
    parsed.sessions = (parsed.sessions || []).filter(
      (s) => Date.parse(s.expiresAt) > nowMs
    );
    parsed.conversations = Array.isArray(parsed.conversations)
      ? parsed.conversations
      : [];
    parsed.messages = Array.isArray(parsed.messages) ? parsed.messages : [];
    parsed.analytics = parsed.analytics || {
      totalInteractions: 0,
      successfulMemoryRetrievals: 0,
      sensitiveBlocksCount: 0,
    };

    // Seamless migration: attach any legacy messages without a conversationId into a persisted conversation per customer
    let migrated = false;
    const orphanByCustomer = new Map<string, ChatMessage[]>();
    for (const msg of parsed.messages) {
      if (!msg.conversationId) {
        const list = orphanByCustomer.get(msg.customerId) || [];
        list.push(msg);
        orphanByCustomer.set(msg.customerId, list);
      }
    }
    for (const [customerId, msgs] of orphanByCustomer.entries()) {
      msgs.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
      const convId = `conv-legacy-${customerId.toLowerCase()}`;
      const firstUser = msgs.find((m) => m.role === 'user');
      const lastMsg = msgs[msgs.length - 1];
      for (const m of msgs) {
        m.conversationId = convId;
      }
      if (!parsed.conversations.some((c) => c.id === convId)) {
        parsed.conversations.push({
          id: convId,
          customerId,
          title: firstUser
            ? generateConversationTitle(firstUser.content)
            : 'Previous support chat',
          lastMessagePreview: truncatePreview(lastMsg?.content || ''),
          messageCount: msgs.length,
          createdAt: msgs[0].createdAt,
          updatedAt: lastMsg?.createdAt || msgs[0].createdAt,
        });
      }
      migrated = true;
    }

    state = parsed;
    if (migrated) {
      saveStore();
    }
    return state;
  } catch {
    state = createInitialStore();
    saveStore();
    return state;
  }
}

function saveStore() {
  if (!state) return;
  ensureDir();
  const tmpPath = path.resolve(DATA_DIR, `store.${crypto.randomUUID()}.tmp`);
  if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid temp store path.');
  }
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

export function toPublicProfile(user: StoredUser): CustomerProfile {
  const { passwordHash: _ignored, ...safe } = user;
  return safe;
}

export function findUserByCustomerId(customerId: string): StoredUser | undefined {
  return loadStore().users.find((u) => u.customerId === customerId);
}

export function findUserByEmail(email: string): StoredUser | undefined {
  const normalized = email.trim().toLowerCase();
  return loadStore().users.find((u) => u.email.toLowerCase() === normalized);
}

export function listDemoProfiles(): CustomerProfile[] {
  return loadStore()
    .users.filter((u) => u.isDemo)
    .map(toPublicProfile);
}

export function createUser(user: StoredUser): StoredUser {
  const store = loadStore();
  store.users.push(user);
  saveStore();
  return user;
}

export function recordUserLogin(customerId: string): StoredUser | undefined {
  const store = loadStore();
  const user = store.users.find((u) => u.customerId === customerId);
  if (!user) return undefined;
  user.loginCount += 1;
  user.lastSeenAt = new Date().toISOString();
  saveStore();
  return user;
}

export function createSession(rawToken: string, customerId: string): void {
  const store = loadStore();
  const now = Date.now();
  store.sessions = store.sessions.filter((s) => Date.parse(s.expiresAt) > now);
  store.sessions.push({
    tokenHash: hashToken(rawToken),
    customerId,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
  });
  saveStore();
}

export function resolveSession(rawToken: string): StoredUser | null {
  const store = loadStore();
  const digest = hashToken(rawToken);
  const now = Date.now();
  const session = store.sessions.find(
    (s) => s.tokenHash === digest && Date.parse(s.expiresAt) > now
  );
  if (!session) return null;
  return store.users.find((u) => u.customerId === session.customerId) || null;
}

export function deleteSession(rawToken: string): void {
  const store = loadStore();
  const digest = hashToken(rawToken);
  store.sessions = store.sessions.filter((s) => s.tokenHash !== digest);
  saveStore();
}

export function getTicketsForCustomer(customerId: string): SupportTicket[] {
  return loadStore()
    .tickets.filter((t) => t.customerId === customerId)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export function addOrUpdateTicket(
  customerId: string,
  update: {
    ticketId?: string;
    title: string;
    description: string;
    status: SupportTicket['status'];
    solutionProvided?: string;
    failedAttempt?: string;
    isDemo: boolean;
  }
): SupportTicket {
  const store = loadStore();
  const now = new Date().toISOString();
  let existing = update.ticketId
    ? store.tickets.find(
        (t) => t.id === update.ticketId && t.customerId === customerId
      )
    : undefined;

  if (!existing) {
    const incomingLower = update.title.toLowerCase();
    const stopWords = new Set(['the', 'and', 'for', 'with', 'not', 'issue', 'problem', 'error', 'help', 'laptop', 'computer', 'keeps']);
    const incomingWords = new Set(
      incomingLower
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !stopWords.has(w))
    );
    // Match exact title first, otherwise latest open ticket sharing meaningful keywords
    existing =
      store.tickets.find(
        (t) =>
          t.customerId === customerId &&
          t.status !== 'resolved' &&
          t.title.toLowerCase() === incomingLower
      ) ||
      store.tickets
        .filter((t) => t.customerId === customerId && t.status !== 'resolved')
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
        .find((t) => {
          const words = t.title
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter((w) => w.length >= 3 && !stopWords.has(w));
          return words.some((w) => incomingWords.has(w));
        });
  }

  if (existing) {
    existing.status = update.status;
    existing.updatedAt = now;
    if (update.description) {
      existing.description = update.description;
    }
    if (update.solutionProvided) {
      existing.solutionProvided = update.solutionProvided;
    }
    if (
      update.failedAttempt &&
      !existing.failedAttempts.some(
        (f) => f.toLowerCase() === update.failedAttempt!.toLowerCase()
      )
    ) {
      existing.failedAttempts.push(update.failedAttempt);
    }
    if (update.status === 'resolved') {
      existing.resolvedAt = now;
    }
    saveStore();
    return existing;
  }

  const nextNum = 1050 + store.tickets.length + Math.floor(Math.random() * 50);
  const ticket: SupportTicket = {
    id: `TKT-${nextNum}`,
    customerId,
    title: update.title.slice(0, 120),
    description: update.description.slice(0, 600),
    status: update.status,
    solutionProvided: update.solutionProvided?.slice(0, 400),
    failedAttempts: update.failedAttempt ? [update.failedAttempt.slice(0, 280)] : [],
    isDemo: update.isDemo,
    createdAt: now,
    updatedAt: now,
    resolvedAt: update.status === 'resolved' ? now : undefined,
  };
  store.tickets.push(ticket);
  saveStore();
  return ticket;
}

export function setTicketStatus(
  customerId: string,
  ticketId: string,
  status: SupportTicket['status'],
  solutionProvided?: string
): SupportTicket | null {
  const store = loadStore();
  const ticket = store.tickets.find(
    (t) => t.id === ticketId && t.customerId === customerId
  );
  if (!ticket) return null;
  const now = new Date().toISOString();
  ticket.status = status;
  ticket.updatedAt = now;
  if (solutionProvided) ticket.solutionProvided = solutionProvided.slice(0, 400);
  if (status === 'resolved') ticket.resolvedAt = now;
  saveStore();
  return ticket;
}

function truncatePreview(text: string, maxLen = 90): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

export function generateConversationTitle(firstMessage: string): string {
  const cleaned = firstMessage
    .replace(/\s+/g, ' ')
    .replace(/^(hi|hello|hey|good morning|good afternoon|good evening)[,!.\s]+/i, '')
    .replace(/^(i need help with|can you help me with|please help me with|help with)\s+/i, '')
    .replace(/^(my|our)\s+/i, '')
    .replace(/[.!?]+$/g, '')
    .trim();

  if (!cleaned) return 'Support conversation';

  // Common helpful topic normalizations
  const lower = cleaned.toLowerCase();
  if ((lower.includes('wi-fi') || lower.includes('wifi')) && (lower.includes('disconnect') || lower.includes('drop'))) {
    return 'Wi-Fi disconnection problem';
  }
  if (lower.includes('overheat') || lower.includes('too hot')) {
    return 'Laptop overheating';
  }
  if (lower.includes('printer') && (lower.includes('not responding') || lower.includes('offline') || lower.includes('print'))) {
    return 'Printer not responding';
  }
  if (lower.includes('bluetooth') && (lower.includes('audio') || lower.includes('head') || lower.includes('cut') || lower.includes('disconnect'))) {
    return 'Bluetooth audio issue';
  }
  if (lower.includes('internet') || lower.includes('no connection') || lower.includes('wi-fi') || lower.includes('wifi')) {
    return 'Internet connection issue';
  }

  const capitalized = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  if (capitalized.length <= 54) return capitalized;
  const shortened = capitalized.slice(0, 54);
  const lastSpace = shortened.lastIndexOf(' ');
  return `${(lastSpace > 24 ? shortened.slice(0, lastSpace) : shortened).trimEnd()}…`;
}

export function listConversationsForCustomer(
  customerId: string,
  searchQuery?: string
): Conversation[] {
  const store = loadStore();
  let items = store.conversations
    .filter((c) => c.customerId === customerId)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  const q = (searchQuery || '').trim().toLowerCase();
  if (q) {
    items = items.filter((c) => {
      if (
        c.title.toLowerCase().includes(q) ||
        c.lastMessagePreview.toLowerCase().includes(q)
      ) {
        return true;
      }
      return store.messages.some(
        (m) =>
          m.customerId === customerId &&
          m.conversationId === c.id &&
          m.content.toLowerCase().includes(q)
      );
    });
  }
  return items;
}

export function findConversationById(conversationId: string): Conversation | undefined {
  return loadStore().conversations.find((c) => c.id === conversationId);
}

export function createConversation(
  customerId: string,
  title = 'New conversation'
): Conversation {
  const store = loadStore();
  const now = new Date().toISOString();
  const conv: Conversation = {
    id: `conv-${crypto.randomUUID()}`,
    customerId,
    title,
    lastMessagePreview: '',
    messageCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  store.conversations.push(conv);
  saveStore();
  return conv;
}

export function getMessagesForCustomer(customerId: string): ChatMessage[] {
  return loadStore()
    .messages.filter((m) => m.customerId === customerId)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

export function getMessagesForConversation(
  customerId: string,
  conversationId: string
): ChatMessage[] {
  return loadStore()
    .messages.filter(
      (m) => m.customerId === customerId && m.conversationId === conversationId
    )
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

export function appendMessage(message: ChatMessage): void {
  const store = loadStore();
  store.messages.push(message);

  if (message.conversationId) {
    let conv = store.conversations.find(
      (c) => c.id === message.conversationId && c.customerId === message.customerId
    );
    if (!conv) {
      conv = {
        id: message.conversationId,
        customerId: message.customerId,
        title:
          message.role === 'user' && !message.sensitiveBlocked
            ? generateConversationTitle(message.content)
            : 'New conversation',
        lastMessagePreview: truncatePreview(message.content),
        messageCount: 0,
        createdAt: message.createdAt,
        updatedAt: message.createdAt,
      };
      store.conversations.push(conv);
    }

    const convMessages = store.messages.filter(
      (m) =>
        m.customerId === message.customerId &&
        m.conversationId === message.conversationId
    );
    conv.messageCount = convMessages.length;
    conv.updatedAt = message.createdAt;
    conv.lastMessagePreview = truncatePreview(message.content);

    if (
      message.role === 'user' &&
      !message.sensitiveBlocked &&
      (conv.title === 'New conversation' || conv.title === 'Support conversation')
    ) {
      conv.title = generateConversationTitle(message.content);
    }

    // Bound per-conversation transcript size to 200 messages
    if (convMessages.length > 200) {
      const removeIds = new Set(
        convMessages.slice(0, convMessages.length - 200).map((m) => m.id)
      );
      store.messages = store.messages.filter((m) => !removeIds.has(m.id));
      conv.messageCount = 200;
    }
  }

  saveStore();
}

export function deleteConversationForCustomer(
  customerId: string,
  conversationId: string
): boolean {
  const store = loadStore();
  const idx = store.conversations.findIndex(
    (c) => c.id === conversationId && c.customerId === customerId
  );
  if (idx === -1) return false;
  store.conversations.splice(idx, 1);
  store.messages = store.messages.filter(
    (m) => !(m.customerId === customerId && m.conversationId === conversationId)
  );
  saveStore();
  return true;
}

export function clearMessagesForCustomer(customerId: string): number {
  const store = loadStore();
  const before = store.messages.length;
  store.messages = store.messages.filter((m) => m.customerId !== customerId);
  store.conversations = store.conversations.filter(
    (c) => c.customerId !== customerId
  );
  const removed = before - store.messages.length;
  saveStore();
  return removed;
}

export function incrementAnalytics(patch: {
  interactions?: number;
  memoryRetrievals?: number;
  sensitiveBlocks?: number;
}): void {
  const store = loadStore();
  store.analytics.totalInteractions += patch.interactions || 0;
  store.analytics.successfulMemoryRetrievals += patch.memoryRetrievals || 0;
  store.analytics.sensitiveBlocksCount += patch.sensitiveBlocks || 0;
  saveStore();
}

export function getAnalytics(customerId: string): DashboardAnalytics {
  const store = loadStore();
  const customerTickets = store.tickets.filter((t) => t.customerId === customerId);
  const customerMessages = store.messages.filter(
    (m) => m.customerId === customerId && m.role === 'user'
  );
  const customerConversations = store.conversations.filter(
    (c) => c.customerId === customerId && c.messageCount > 0
  );
  const totalConversations = store.conversations.filter(
    (c) => c.messageCount > 0
  );
  const customerRetrievals = store.messages.filter(
    (m) =>
      m.customerId === customerId &&
      m.role === 'assistant' &&
      m.memoryStatus?.recalled
  ).length;

  return {
    totalInteractions: store.analytics.totalInteractions,
    totalConversations: totalConversations.length,
    resolvedIssues: store.tickets.filter((t) => t.status === 'resolved').length,
    unresolvedIssues: store.tickets.filter((t) => t.status !== 'resolved').length,
    returningCustomers: store.users.filter((u) => u.loginCount > 1).length,
    successfulMemoryRetrievals: store.analytics.successfulMemoryRetrievals,
    sensitiveBlocksCount: store.analytics.sensitiveBlocksCount,
    customerOpenIssues: customerTickets.filter((t) => t.status !== 'resolved').length,
    customerResolvedIssues: customerTickets.filter((t) => t.status === 'resolved')
      .length,
    customerTotalInteractions: customerMessages.length,
    customerTotalConversations: customerConversations.length,
    customerMemoryRetrievals: customerRetrievals,
  };
}
