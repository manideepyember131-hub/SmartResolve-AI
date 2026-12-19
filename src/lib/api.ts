import type {
  ChatMessage,
  Conversation,
  CustomerProfile,
  DashboardAnalytics,
  MemoryItem,
  ServiceHealth,
  SupportTicket,
  TicketStatus,
} from '../../shared/types';

// Keep session bearer token strictly in JavaScript memory (never in localStorage/sessionStorage).
let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export class ApiError extends Error {
  status: number;
  payload?: unknown;

  constructor(message: string, status: number, payload?: unknown) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  const res = await fetch(path, { ...init, headers });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }
  if (!res.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Request failed (${res.status})`;
    throw new ApiError(errMsg, res.status, data);
  }
  return data as T;
}

export const api = {
  health: () => request<ServiceHealth>('/api/health'),

  demoProfiles: () =>
    request<{ profiles: CustomerProfile[] }>('/api/demo/profiles'),

  signup: (payload: {
    fullName: string;
    email: string;
    customerId?: string;
    password: string;
  }) =>
    request<{ token: string; user: CustomerProfile }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { identifier: string; password: string }) =>
    request<{ token: string; user: CustomerProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  demoLogin: (customerId: 'CUST-DEMO-01' | 'CUST-DEMO-02') =>
    request<{ token: string; user: CustomerProfile }>('/api/auth/demo', {
      method: 'POST',
      body: JSON.stringify({ customerId }),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  dashboard: (customerId: string) =>
    request<{
      profile: CustomerProfile;
      analytics: DashboardAnalytics;
      recentTickets: SupportTicket[];
    }>(`/api/customers/${encodeURIComponent(customerId)}/dashboard`),

  history: (customerId: string) =>
    request<{ tickets: SupportTicket[] }>(
      `/api/customers/${encodeURIComponent(customerId)}/history`
    ),

  updateTicket: (
    customerId: string,
    ticketId: string,
    payload: { status: TicketStatus; solutionProvided?: string }
  ) =>
    request<{
      ticket: SupportTicket;
      retainedToHindsight: boolean;
      memoryError?: string;
    }>(
      `/api/customers/${encodeURIComponent(customerId)}/tickets/${encodeURIComponent(
        ticketId
      )}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  memories: (customerId: string) =>
    request<{
      configured: boolean;
      reachable: boolean;
      memories: MemoryItem[];
      total: number;
      error?: string;
    }>(`/api/customers/${encodeURIComponent(customerId)}/memories`),

  reflectMemories: (customerId: string) =>
    request<{
      ok: boolean;
      configured: boolean;
      reachable: boolean;
      text: string;
      abstained?: boolean;
      error?: string;
    }>(`/api/customers/${encodeURIComponent(customerId)}/memories/reflect`, {
      method: 'POST',
    }),

  deleteMemoryDocument: (customerId: string, documentId: string) =>
    request<{ ok: boolean }>(
      `/api/customers/${encodeURIComponent(
        customerId
      )}/memories/documents/${encodeURIComponent(documentId)}`,
      { method: 'DELETE' }
    ),

  deleteAllMemories: (customerId: string) =>
    request<{ ok: boolean }>(
      `/api/customers/${encodeURIComponent(customerId)}/memories`,
      { method: 'DELETE' }
    ),

  seedDemoMemories: () =>
    request<{
      ok: boolean;
      savedCount: number;
      totalCount: number;
      error?: string;
    }>('/api/demo/seed', { method: 'POST' }),

  listConversations: (customerId: string, q?: string) => {
    const query = q && q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
    return request<{ conversations: Conversation[] }>(
      `/api/customers/${encodeURIComponent(customerId)}/conversations${query}`
    );
  },

  createConversation: (customerId: string) =>
    request<{ conversation: Conversation }>(
      `/api/customers/${encodeURIComponent(customerId)}/conversations`,
      { method: 'POST' }
    ),

  getConversation: (customerId: string, conversationId: string) =>
    request<{ conversation: Conversation; messages: ChatMessage[] }>(
      `/api/customers/${encodeURIComponent(
        customerId
      )}/conversations/${encodeURIComponent(conversationId)}`
    ),

  deleteConversation: (customerId: string, conversationId: string) =>
    request<{
      ok: boolean;
      deletedConversationId: string;
      memoriesPreserved: boolean;
    }>(
      `/api/customers/${encodeURIComponent(
        customerId
      )}/conversations/${encodeURIComponent(conversationId)}`,
      { method: 'DELETE' }
    ),

  chatHistory: (customerId: string, conversationId?: string) => {
    const query = conversationId
      ? `?conversationId=${encodeURIComponent(conversationId)}`
      : '';
    return request<{ conversation?: Conversation; messages: ChatMessage[] }>(
      `/api/customers/${encodeURIComponent(customerId)}/chat${query}`
    );
  },

  clearChat: (customerId: string) =>
    request<{ ok: boolean; removed: number }>(
      `/api/customers/${encodeURIComponent(customerId)}/chat`,
      { method: 'DELETE' }
    ),

  sendMessage: (
    customerId: string,
    message: string,
    conversationId?: string
  ) =>
    request<{
      conversation?: Conversation;
      userMessage: ChatMessage;
      assistantMessage: ChatMessage;
      updatedTicket?: SupportTicket | null;
    }>(`/api/customers/${encodeURIComponent(customerId)}/chat`, {
      method: 'POST',
      body: JSON.stringify({ message, conversationId }),
    }),
};
