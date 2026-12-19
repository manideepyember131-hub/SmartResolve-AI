import { HindsightClient, HindsightError } from '@vectorize-io/hindsight-client';
import type { MemoryCategory, MemoryItem, ServiceHealth } from '../../shared/types.js';
import { deriveCustomerBankId } from '../security.js';

const DEFAULT_BASE_URL = 'https://api.hindsight.ai';
const ensuredBanks = new Set<string>();

function getConfig() {
  const apiKey = (process.env.HINDSIGHT_API_KEY || '').trim();
  const baseUrl = (process.env.HINDSIGHT_BASE_URL || DEFAULT_BASE_URL).trim();
  const bankPrefix = (process.env.HINDSIGHT_BANK_ID || 'smartresolve').trim();
  return { apiKey, baseUrl, bankPrefix, configured: apiKey.length > 0 };
}

function createClient(): HindsightClient | null {
  const cfg = getConfig();
  if (!cfg.configured) return null;
  return new HindsightClient({
    baseUrl: cfg.baseUrl,
    apiKey: cfg.apiKey,
    userAgent: 'smartresolve-ai/1.0.0',
    maxAttempts: 2,
  });
}

function formatError(err: unknown): string {
  if (err instanceof HindsightError) {
    if (err.statusCode === 401 || err.statusCode === 403) {
      return 'Hindsight rejected the API key. Check HINDSIGHT_API_KEY on the server.';
    }
    if (err.statusCode === 404) {
      return 'Memory bank not found in Hindsight Cloud yet.';
    }
    return `Hindsight API error (${err.statusCode || 'unknown'}): ${err.message}`;
  }
  if (err instanceof Error) {
    return `Unable to reach Hindsight Cloud: ${err.message}`;
  }
  return 'Unable to reach Hindsight Cloud.';
}

function classifyCategory(
  text: string,
  context?: string | null,
  tags?: string[] | null
): MemoryCategory {
  const tagList = (tags || []).map((t) => t.toLowerCase());
  if (tagList.includes('category:solution_failed')) return 'solution_failed';
  if (tagList.includes('category:solution_worked')) return 'solution_worked';
  if (tagList.includes('category:environment')) return 'environment';
  if (tagList.includes('category:frustration_context')) return 'frustration_context';
  if (tagList.includes('category:past_ticket')) return 'past_ticket';

  const haystack = `${context || ''} ${text}`.toLowerCase();
  if (
    haystack.includes('did not solve') ||
    haystack.includes('did not work') ||
    haystack.includes("didn't work") ||
    haystack.includes("didn't solve") ||
    haystack.includes('unsuccessful') ||
    haystack.includes('failed solution') ||
    haystack.includes('avoid recommending') ||
    haystack.includes('do not suggest')
  ) {
    return 'solution_failed';
  }
  if (
    haystack.includes('fixed') ||
    haystack.includes('resolved') ||
    haystack.includes('successful resolution') ||
    haystack.includes('worked') ||
    haystack.includes('solved')
  ) {
    return 'solution_worked';
  }
  if (
    haystack.includes('device') ||
    haystack.includes('laptop') ||
    haystack.includes('windows') ||
    haystack.includes('macos') ||
    haystack.includes('macbook') ||
    haystack.includes('operating system') ||
    haystack.includes('environment') ||
    haystack.includes('iphone') ||
    haystack.includes('android') ||
    haystack.includes('browser')
  ) {
    return 'environment';
  }
  if (
    haystack.includes('frustrat') ||
    haystack.includes('dissatisf') ||
    haystack.includes('prefers') ||
    haystack.includes('repeat') ||
    haystack.includes('experience note') ||
    haystack.includes('faster') ||
    haystack.includes('simpler') ||
    haystack.includes('step-by-step')
  ) {
    return 'frustration_context';
  }
  return 'past_ticket';
}

function detectSource(
  context?: string | null,
  tags?: string[] | null,
  documentId?: string | null
): 'customer' | 'synthetic_demo' {
  const tagList = (tags || []).map((t) => t.toLowerCase());
  if (
    tagList.includes('synthetic_demo') ||
    (documentId || '').startsWith('demo-') ||
    (context || '').toLowerCase().includes('synthetic demo')
  ) {
    return 'synthetic_demo';
  }
  return 'customer';
}

export async function checkHindsightHealth(): Promise<ServiceHealth['hindsight']> {
  const cfg = getConfig();
  if (!cfg.configured) {
    return {
      configured: false,
      reachable: false,
      error: 'HINDSIGHT_API_KEY is not configured on the server.',
    };
  }
  const client = createClient()!;
  try {
    const version = await client.getVersion({
      signal: AbortSignal.timeout(8000),
    });
    return {
      configured: true,
      reachable: true,
      version: version.api_version,
    };
  } catch (err) {
    return {
      configured: true,
      reachable: false,
      error: formatError(err),
    };
  }
}

export async function ensureCustomerBank(customerId: string): Promise<{
  ok: boolean;
  bankId: string;
  error?: string;
}> {
  const bankId = deriveCustomerBankId(customerId);
  if (ensuredBanks.has(bankId)) {
    return { ok: true, bankId };
  }
  const client = createClient();
  if (!client) {
    return {
      ok: false,
      bankId,
      error: 'HINDSIGHT_API_KEY is not configured on the server.',
    };
  }
  try {
    await client.createBank(bankId, {
      name: `SmartResolve Customer ${customerId}`,
      retainMission:
        'Extract only non-sensitive customer support facts: past complaints and ticket status, device/OS environment, explicitly expressed dissatisfaction or communication preferences, solutions that worked, and solutions that failed. Never retain passwords, OTPs, tokens, card numbers, or banking secrets.',
      reflectMission:
        'Summarize returning customer support context accurately without inventing facts. Highlight previously failed troubleshooting steps to avoid repeating, previously successful solutions, device details, and respectful service preferences.',
      enableObservations: true,
      signal: AbortSignal.timeout(12000),
    });
    ensuredBanks.add(bankId);
    return { ok: true, bankId };
  } catch (err) {
    console.error(`[Hindsight] createBank failed for ${bankId}:`, err instanceof Error ? err.message : err);
    return { ok: false, bankId, error: formatError(err) };
  }
}

export async function recallCustomerMemories(
  customerId: string,
  query: string
): Promise<{
  configured: boolean;
  reachable: boolean;
  memories: MemoryItem[];
  error?: string;
}> {
  const cfg = getConfig();
  if (!cfg.configured) {
    return {
      configured: false,
      reachable: false,
      memories: [],
      error: 'HINDSIGHT_API_KEY is not configured on the server.',
    };
  }
  const client = createClient()!;
  const bankId = deriveCustomerBankId(customerId);
  try {
    const response = await client.recall(bankId, query, {
      maxTokens: 1600,
      budget: 'mid',
      includeEntities: true,
      signal: AbortSignal.timeout(12000),
    });
    const memories: MemoryItem[] = (response.results || []).map((r) => {
      const meta = (r.metadata || {}) as Record<string, string>;
      const tags = Array.isArray((r as { tags?: string[] }).tags)
        ? (r as { tags?: string[] }).tags
        : meta.category
          ? [`category:${meta.category}`]
          : [];
      return {
        id: r.id,
        documentId: r.document_id ?? null,
        text: r.text,
        category:
          (meta.category as MemoryCategory | undefined) ||
          classifyCategory(r.text, r.context, tags),
        context: r.context ?? null,
        occurredAt: r.occurred_start ?? null,
        mentionedAt: r.mentioned_at ?? null,
        source:
          meta.source === 'synthetic_demo'
            ? 'synthetic_demo'
            : detectSource(r.context, tags, r.document_id),
        type: r.type ?? null,
        entities: r.entities ?? undefined,
      };
    });
    return { configured: true, reachable: true, memories };
  } catch (err) {
    if (err instanceof HindsightError && err.statusCode === 404) {
      // Brand new customer with no bank created yet — reachable, simply empty
      ensuredBanks.delete(bankId);
      return { configured: true, reachable: true, memories: [] };
    }
    console.error(`[Hindsight] recall failed for ${bankId}:`, err instanceof Error ? err.message : err);
    return {
      configured: true,
      reachable: false,
      memories: [],
      error: formatError(err),
    };
  }
}

export async function reflectOnCustomerMemories(
  customerId: string,
  query: string
): Promise<{
  ok: boolean;
  configured: boolean;
  reachable: boolean;
  text: string;
  abstained?: boolean;
  error?: string;
}> {
  const cfg = getConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      configured: false,
      reachable: false,
      text: '',
      error: 'HINDSIGHT_API_KEY is not configured on the server.',
    };
  }
  const client = createClient()!;
  const bankId = deriveCustomerBankId(customerId);
  try {
    const response = await client.reflect(bankId, query, {
      budget: 'low',
      includeFacts: true,
      abstain: true,
      context:
        'Provide a concise, plain-language summary for a customer viewing their own support memory. Do not diagnose emotions or make psychological assumptions.',
      signal: AbortSignal.timeout(15000),
    });
    return {
      ok: true,
      configured: true,
      reachable: true,
      text: response.text || '',
      abstained: response.abstained,
    };
  } catch (err) {
    if (err instanceof HindsightError && err.statusCode === 404) {
      return {
        ok: true,
        configured: true,
        reachable: true,
        text: '',
        abstained: true,
      };
    }
    return {
      ok: false,
      configured: true,
      reachable: false,
      text: '',
      error: formatError(err),
    };
  }
}

export async function retainCustomerMemory(
  customerId: string,
  item: {
    content: string;
    category: MemoryCategory;
    context: string;
    documentId?: string;
    isDemo: boolean;
  }
): Promise<{ ok: boolean; error?: string }> {
  const cfg = getConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      error: 'HINDSIGHT_API_KEY is not configured on the server.',
    };
  }
  const bankReady = await ensureCustomerBank(customerId);
  if (!bankReady.ok) {
    return { ok: false, error: bankReady.error };
  }
  const client = createClient()!;
  const tags = [
    `category:${item.category}`,
    item.isDemo ? 'synthetic_demo' : 'live_customer',
  ];
  try {
    await client.retain(bankReady.bankId, item.content, {
      documentId: item.documentId,
      context: item.context,
      tags,
      metadata: {
        category: item.category,
        source: item.isDemo ? 'synthetic_demo' : 'customer',
      },
      updateMode: item.documentId ? 'replace' : undefined,
      async: false,
      signal: AbortSignal.timeout(25000),
    });
    return { ok: true };
  } catch (err) {
    if (err instanceof HindsightError && err.statusCode === 404) {
      ensuredBanks.delete(bankReady.bankId);
    }
    console.error(
      `[Hindsight] retain failed for ${bankReady.bankId} (${item.category}):`,
      err instanceof Error ? err.message : err
    );
    return { ok: false, error: formatError(err) };
  }
}

export async function listCustomerMemories(customerId: string): Promise<{
  configured: boolean;
  reachable: boolean;
  memories: MemoryItem[];
  total: number;
  error?: string;
}> {
  const cfg = getConfig();
  if (!cfg.configured) {
    return {
      configured: false,
      reachable: false,
      memories: [],
      total: 0,
      error: 'HINDSIGHT_API_KEY is not configured on the server.',
    };
  }
  const client = createClient()!;
  const bankId = deriveCustomerBankId(customerId);
  try {
    const res = await client.listMemories(bankId, {
      limit: 100,
      signal: AbortSignal.timeout(12000),
    });
    const memories: MemoryItem[] = (res.items || []).map((item) => {
      const anyItem = item as {
        id: string;
        text: string;
        context?: string | null;
        document_id?: string | null;
        type?: string | null;
        tags?: string[] | null;
        metadata?: Record<string, string> | null;
        mentioned_at?: string | null;
        occurred_start?: string | null;
        entities?: string[] | null;
      };
      const meta = anyItem.metadata || {};
      const tags = anyItem.tags || [];
      return {
        id: anyItem.id,
        documentId: anyItem.document_id ?? null,
        text: anyItem.text,
        category:
          (meta.category as MemoryCategory | undefined) ||
          classifyCategory(anyItem.text, anyItem.context, tags),
        context: anyItem.context ?? null,
        occurredAt: anyItem.occurred_start ?? null,
        mentionedAt: anyItem.mentioned_at ?? null,
        source:
          meta.source === 'synthetic_demo'
            ? 'synthetic_demo'
            : detectSource(anyItem.context, tags, anyItem.document_id),
        type: anyItem.type ?? null,
        entities: anyItem.entities ?? undefined,
      };
    });
    return {
      configured: true,
      reachable: true,
      memories,
      total: res.total ?? memories.length,
    };
  } catch (err) {
    if (err instanceof HindsightError && err.statusCode === 404) {
      return { configured: true, reachable: true, memories: [], total: 0 };
    }
    return {
      configured: true,
      reachable: false,
      memories: [],
      total: 0,
      error: formatError(err),
    };
  }
}

export async function deleteCustomerDocument(
  customerId: string,
  documentId: string
): Promise<{ ok: boolean; error?: string }> {
  const cfg = getConfig();
  if (!cfg.configured) {
    return { ok: false, error: 'HINDSIGHT_API_KEY is not configured.' };
  }
  const client = createClient()!;
  const bankId = deriveCustomerBankId(customerId);
  try {
    await client.deleteDocument(bankId, documentId, {
      signal: AbortSignal.timeout(12000),
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function deleteAllCustomerMemories(customerId: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  const cfg = getConfig();
  if (!cfg.configured) {
    return { ok: false, error: 'HINDSIGHT_API_KEY is not configured.' };
  }
  const client = createClient()!;
  const bankId = deriveCustomerBankId(customerId);
  try {
    await client.deleteBank(bankId, {
      signal: AbortSignal.timeout(15000),
    });
    ensuredBanks.delete(bankId);
    return { ok: true };
  } catch (err) {
    if (err instanceof HindsightError && err.statusCode === 404) {
      ensuredBanks.delete(bankId);
      return { ok: true };
    }
    console.error(`[Hindsight] deleteBank failed for ${bankId}:`, err instanceof Error ? err.message : err);
    return { ok: false, error: formatError(err) };
  }
}
