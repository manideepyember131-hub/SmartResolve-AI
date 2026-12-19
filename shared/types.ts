export type MemoryCategory =
  | 'past_ticket'
  | 'environment'
  | 'frustration_context'
  | 'solution_worked'
  | 'solution_failed';

export type TicketStatus = 'open' | 'in_progress' | 'resolved';

export interface CustomerProfile {
  customerId: string;
  email: string;
  fullName: string;
  isDemo: boolean;
  avatarUrl?: string;
  createdAt: string;
  loginCount: number;
  lastSeenAt: string;
}

export interface MemoryItem {
  id: string;
  documentId?: string | null;
  text: string;
  category: MemoryCategory;
  context?: string | null;
  occurredAt?: string | null;
  mentionedAt?: string | null;
  source: 'customer' | 'synthetic_demo';
  type?: string | null;
  entities?: string[];
}

export interface SupportTicket {
  id: string;
  customerId: string;
  title: string;
  description: string;
  status: TicketStatus;
  solutionProvided?: string;
  failedAttempts: string[];
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
}

export interface MemoryStatusInfo {
  configured: boolean;
  reachable: boolean;
  recalled: boolean;
  recalledCount: number;
  retained: boolean;
  retainedCount: number;
  reflectionUsed?: boolean;
  error?: string;
}

export interface Conversation {
  id: string;
  customerId: string;
  title: string;
  lastMessagePreview: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId?: string;
  customerId: string;
  role: 'user' | 'assistant' | 'warning';
  content: string;
  createdAt: string;
  recalledMemories?: MemoryItem[];
  savedMemories?: Array<{
    category: MemoryCategory;
    text: string;
  }>;
  memoryStatus?: MemoryStatusInfo;
  suggestedNextSteps?: string[];
  sensitiveBlocked?: boolean;
  sensitiveTypes?: string[];
  modelUsed?: string;
}

export interface DashboardAnalytics {
  totalInteractions: number;
  totalConversations: number;
  resolvedIssues: number;
  unresolvedIssues: number;
  returningCustomers: number;
  successfulMemoryRetrievals: number;
  sensitiveBlocksCount: number;
  customerOpenIssues: number;
  customerResolvedIssues: number;
  customerTotalInteractions: number;
  customerTotalConversations: number;
  customerMemoryRetrievals: number;
}

export interface ServiceHealth {
  groq: {
    configured: boolean;
    model: string;
  };
  hindsight: {
    configured: boolean;
    reachable: boolean;
    baseUrl?: string;
    bankPrefix?: string;
    error?: string;
    version?: string;
  };
}
