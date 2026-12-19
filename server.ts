import dotenv from 'dotenv';
dotenv.config();

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import type { ChatMessage, MemoryCategory, MemoryStatusInfo } from './shared/types.js';
import {
  createOpaqueToken,
  hashPassword,
  isValidCustomerId,
  isValidDocumentId,
  normalizeCustomerId,
  scanAndRedactSensitiveInfo,
  verifyPassword,
} from './server/security.js';
import {
  addOrUpdateTicket,
  appendMessage,
  clearMessagesForCustomer,
  createConversation,
  createSession,
  createUser,
  deleteConversationForCustomer,
  deleteSession,
  findConversationById,
  findUserByCustomerId,
  findUserByEmail,
  getAnalytics,
  getMessagesForConversation,
  getMessagesForCustomer,
  getTicketsForCustomer,
  incrementAnalytics,
  listConversationsForCustomer,
  listDemoProfiles,
  recordUserLogin,
  resolveSession,
  setTicketStatus,
  toPublicProfile,
  type StoredUser,
} from './server/store.js';
import {
  checkHindsightHealth,
  deleteAllCustomerMemories,
  deleteCustomerDocument,
  listCustomerMemories,
  recallCustomerMemories,
  reflectOnCustomerMemories,
  retainCustomerMemory,
} from './server/services/hindsight.js';
import { generateSupportResponse, getGroqConfig } from './server/services/groq.js';
import { DEMO_SEEDS_BY_CUSTOMER } from './server/demoData.js';

interface AuthenticatedRequest extends Request {
  authUser?: StoredUser;
  authToken?: string;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

// Security headers suitable for embedded preview + standalone deployment
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in to access your support account.' });
    return;
  }
  const user = resolveSession(token);
  if (!user) {
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    return;
  }
  req.authUser = user;
  req.authToken = token;
  next();
}

function enforceCustomerOwnership(
  req: AuthenticatedRequest,
  res: Response,
  targetCustomerId: string
): boolean {
  const strictTarget = targetCustomerId.trim().toUpperCase();
  if (
    !req.authUser ||
    !isValidCustomerId(strictTarget) ||
    req.authUser.customerId !== strictTarget
  ) {
    res.status(403).json({
      error:
        'Access denied. You can only view or manage your own customer memory and support history.',
    });
    return false;
  }
  return true;
}

// ============================================================
// Health & Public Metadata
// ============================================================

app.get('/api/health', async (_req, res) => {
  const groq = getGroqConfig();
  const hindsight = await checkHindsightHealth();
  res.json({
    groq: {
      configured: groq.configured,
      model: groq.model,
    },
    hindsight,
  });
});

app.get('/api/demo/profiles', (_req, res) => {
  res.json({ profiles: listDemoProfiles() });
});

// ============================================================
// Authentication (Password-verified + Allowlisted Synthetic Demo)
// ============================================================

const signupSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  customerId: z.string().trim().optional(),
  password: z.string().min(8).max(128),
});

app.post('/api/auth/signup', (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Please enter your name, a valid email, and a password of at least 8 characters.',
    });
    return;
  }
  const { fullName, email, password } = parsed.data;
  if (findUserByEmail(email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  let customerId = parsed.data.customerId
    ? normalizeCustomerId(parsed.data.customerId)
    : `CUST-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  if (!isValidCustomerId(customerId)) {
    res.status(400).json({
      error: 'Customer ID must be 3-32 letters, numbers, dashes, or underscores.',
    });
    return;
  }
  if (findUserByCustomerId(customerId)) {
    res.status(409).json({ error: 'That Customer ID is already registered.' });
    return;
  }

  const now = new Date().toISOString();
  const newUser: StoredUser = {
    customerId,
    email: email.toLowerCase(),
    fullName,
    isDemo: false,
    passwordHash: hashPassword(password),
    createdAt: now,
    loginCount: 1,
    lastSeenAt: now,
  };
  createUser(newUser);
  const { token } = createOpaqueToken();
  createSession(token, newUser.customerId);

  res.status(201).json({
    token,
    user: toPublicProfile(newUser),
  });
});

const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(120), // email or customerId
  password: z.string().min(1).max(128),
});

app.post('/api/auth/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter your email or customer ID and password.' });
    return;
  }
  const { identifier, password } = parsed.data;
  const user = identifier.includes('@')
    ? findUserByEmail(identifier)
    : findUserByCustomerId(normalizeCustomerId(identifier));

  if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid credentials. Please check your details and try again.' });
    return;
  }

  const updated = recordUserLogin(user.customerId) || user;
  const { token } = createOpaqueToken();
  createSession(token, updated.customerId);

  res.json({
    token,
    user: toPublicProfile(updated),
  });
});

const demoLoginSchema = z.object({
  customerId: z.enum(['CUST-DEMO-01', 'CUST-DEMO-02']),
});

app.post('/api/auth/demo', (req, res) => {
  const parsed = demoLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Unknown synthetic demo account.' });
    return;
  }
  const user = findUserByCustomerId(parsed.data.customerId);
  if (!user || !user.isDemo) {
    res.status(404).json({ error: 'Synthetic demo account not found.' });
    return;
  }
  const updated = recordUserLogin(user.customerId) || user;
  const { token } = createOpaqueToken();
  createSession(token, updated.customerId);

  res.json({
    token,
    user: toPublicProfile(updated),
  });
});

app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.authToken) {
    deleteSession(req.authToken);
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: toPublicProfile(req.authUser!) });
});

// ============================================================
// Dashboard & Support History (Customer-Isolated)
// ============================================================

app.get(
  '/api/customers/:customerId/dashboard',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const paramId = String(req.params.customerId || '');
    if (!enforceCustomerOwnership(req, res, paramId)) return;
    const customerId = req.authUser!.customerId;
    res.json({
      profile: toPublicProfile(req.authUser!),
      analytics: getAnalytics(customerId),
      recentTickets: getTicketsForCustomer(customerId).slice(0, 5),
    });
  }
);

app.get(
  '/api/customers/:customerId/history',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const paramId = String(req.params.customerId || '');
    if (!enforceCustomerOwnership(req, res, paramId)) return;
    const tickets = getTicketsForCustomer(req.authUser!.customerId);
    res.json({ tickets });
  }
);

const ticketStatusSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved']),
  solutionProvided: z.string().max(400).optional(),
});

app.patch(
  '/api/customers/:customerId/tickets/:ticketId',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    const paramId = String(req.params.customerId || '');
    if (!enforceCustomerOwnership(req, res, paramId)) return;
    const parsed = ticketStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid ticket update.' });
      return;
    }
    const solutionClean = parsed.data.solutionProvided
      ? scanAndRedactSensitiveInfo(parsed.data.solutionProvided)
      : null;

    if (solutionClean?.hasSensitiveData) {
      incrementAnalytics({ sensitiveBlocks: 1 });
      res.status(400).json({
        error:
          'Sensitive credentials were detected in the solution note and were not saved. Please remove passwords, codes, or payment numbers.',
      });
      return;
    }

    const updated = setTicketStatus(
      req.authUser!.customerId,
      String(req.params.ticketId || ''),
      parsed.data.status,
      solutionClean?.redactedText
    );
    if (!updated) {
      res.status(404).json({ error: 'Support ticket not found.' });
      return;
    }

    let retainedToHindsight = false;
    let memoryError: string | undefined;
    if (parsed.data.status === 'resolved' && solutionClean?.redactedText) {
      const saveRes = await retainCustomerMemory(req.authUser!.customerId, {
        content: `Issue "${updated.title}" was marked resolved. Solution that worked: ${solutionClean.redactedText}`,
        category: 'solution_worked',
        context: `Confirmed resolution for ticket ${updated.id}`,
        isDemo: req.authUser!.isDemo,
      });
      retainedToHindsight = saveRes.ok;
      memoryError = saveRes.error;
    }

    res.json({
      ticket: updated,
      retainedToHindsight,
      memoryError,
    });
  }
);

// ============================================================
// Customer Memory (Real Hindsight Cloud Operations)
// ============================================================

app.get(
  '/api/customers/:customerId/memories',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    const paramId = String(req.params.customerId || '');
    if (!enforceCustomerOwnership(req, res, paramId)) return;
    const customerId = req.authUser!.customerId;
    const result = await listCustomerMemories(customerId);
    res.json({
      configured: result.configured,
      reachable: result.reachable,
      memories: result.memories,
      total: result.total,
      error: result.error,
    });
  }
);

app.post(
  '/api/customers/:customerId/memories/reflect',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    const paramId = String(req.params.customerId || '');
    if (!enforceCustomerOwnership(req, res, paramId)) return;
    const customerId = req.authUser!.customerId;
    const result = await reflectOnCustomerMemories(
      customerId,
      'Summarize this customer’s device setup, recurring issues, solutions that did not work, solutions that worked, and how support can help them faster next time.'
    );
    res.json(result);
  }
);

app.delete(
  '/api/customers/:customerId/memories/documents/:documentId',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    const paramId = String(req.params.customerId || '');
    if (!enforceCustomerOwnership(req, res, paramId)) return;
    const documentId = String(req.params.documentId || '').trim();
    if (!documentId || !isValidDocumentId(documentId)) {
      res.status(400).json({ error: 'Invalid memory document ID.' });
      return;
    }
    const result = await deleteCustomerDocument(req.authUser!.customerId, documentId);
    if (!result.ok) {
      res.status(502).json({ error: result.error || 'Could not delete memory from Hindsight.' });
      return;
    }
    res.json({ ok: true });
  }
);

app.delete(
  '/api/customers/:customerId/memories',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    const paramId = String(req.params.customerId || '');
    if (!enforceCustomerOwnership(req, res, paramId)) return;
    const result = await deleteAllCustomerMemories(req.authUser!.customerId);
    if (!result.ok) {
      res.status(502).json({
        error: result.error || 'Could not delete memories from Hindsight Cloud.',
      });
      return;
    }
    res.json({ ok: true });
  }
);

// Real Hindsight seeding for synthetic demo customers
app.post('/api/demo/seed', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  if (!user.isDemo) {
    res.status(400).json({
      error: 'Demo memory seeding is only available for synthetic demo accounts.',
    });
    return;
  }
  const seeds = DEMO_SEEDS_BY_CUSTOMER[user.customerId] || [];
  let savedCount = 0;
  let lastError: string | undefined;

  for (const seed of seeds) {
    const r = await retainCustomerMemory(user.customerId, {
      content: seed.content,
      category: seed.category,
      context: seed.context,
      documentId: seed.documentId,
      isDemo: true,
    });
    if (r.ok) {
      savedCount += 1;
    } else {
      lastError = r.error;
      break;
    }
  }

  if (savedCount === 0 && lastError) {
    res.status(503).json({
      ok: false,
      savedCount: 0,
      totalCount: seeds.length,
      error: lastError,
    });
    return;
  }

  res.json({
    ok: savedCount === seeds.length,
    savedCount,
    totalCount: seeds.length,
    error: lastError,
  });
});

// ============================================================
// Chat & Memory-Powered Resolution Intelligence
// ============================================================

// ============================================================
// Conversations (Multi-Chat with Shared Customer Hindsight Memory)
// ============================================================

app.get(
  '/api/customers/:customerId/conversations',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const paramId = String(req.params.customerId || '');
    if (!enforceCustomerOwnership(req, res, paramId)) return;
    const search = typeof req.query.q === 'string' ? req.query.q : undefined;
    const conversations = listConversationsForCustomer(
      req.authUser!.customerId,
      search
    );
    res.json({ conversations });
  }
);

app.post(
  '/api/customers/:customerId/conversations',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const paramId = String(req.params.customerId || '');
    if (!enforceCustomerOwnership(req, res, paramId)) return;
    const conversation = createConversation(req.authUser!.customerId);
    res.status(201).json({ conversation });
  }
);

app.get(
  '/api/customers/:customerId/conversations/:conversationId',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const paramId = String(req.params.customerId || '');
    if (!enforceCustomerOwnership(req, res, paramId)) return;
    const convId = String(req.params.conversationId || '');
    const conv = findConversationById(convId);
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    if (conv.customerId !== req.authUser!.customerId) {
      res.status(403).json({
        error: 'Access denied. You can only open your own conversations.',
      });
      return;
    }
    res.json({
      conversation: conv,
      messages: getMessagesForConversation(req.authUser!.customerId, conv.id),
    });
  }
);

app.delete(
  '/api/customers/:customerId/conversations/:conversationId',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const paramId = String(req.params.customerId || '');
    if (!enforceCustomerOwnership(req, res, paramId)) return;
    const convId = String(req.params.conversationId || '');
    const conv = findConversationById(convId);
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    if (conv.customerId !== req.authUser!.customerId) {
      res.status(403).json({
        error: 'Access denied. You can only delete your own conversations.',
      });
      return;
    }
    // Intentionally deletes ONLY this conversation transcript — customer-level Hindsight memories remain intact.
    deleteConversationForCustomer(req.authUser!.customerId, conv.id);
    res.json({
      ok: true,
      deletedConversationId: conv.id,
      memoriesPreserved: true,
    });
  }
);

app.get(
  '/api/customers/:customerId/chat',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const paramId = String(req.params.customerId || '');
    if (!enforceCustomerOwnership(req, res, paramId)) return;
    const convId =
      typeof req.query.conversationId === 'string'
        ? req.query.conversationId.trim()
        : '';
    if (convId) {
      const conv = findConversationById(convId);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      if (conv.customerId !== req.authUser!.customerId) {
        res.status(403).json({
          error: 'Access denied. You can only open your own conversations.',
        });
        return;
      }
      res.json({
        conversation: conv,
        messages: getMessagesForConversation(req.authUser!.customerId, conv.id),
      });
      return;
    }
    res.json({ messages: getMessagesForCustomer(req.authUser!.customerId) });
  }
);

app.delete(
  '/api/customers/:customerId/chat',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const paramId = String(req.params.customerId || '');
    if (!enforceCustomerOwnership(req, res, paramId)) return;
    const removed = clearMessagesForCustomer(req.authUser!.customerId);
    res.json({ ok: true, removed });
  }
);

const chatMessageSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  conversationId: z.string().trim().min(1).max(120).optional(),
});

app.post(
  '/api/customers/:customerId/chat',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    const paramId = String(req.params.customerId || '');
    if (!enforceCustomerOwnership(req, res, paramId)) return;
    const parsed = chatMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a message before sending.' });
      return;
    }

    const user = req.authUser!;
    const rawMessage = parsed.data.message;

    // Resolve or create the target conversation (strictly scoped to the authenticated customer)
    let activeConversation = parsed.data.conversationId
      ? findConversationById(parsed.data.conversationId)
      : undefined;

    if (parsed.data.conversationId) {
      if (!activeConversation) {
        res.status(404).json({ error: 'Conversation not found. Start a new chat and try again.' });
        return;
      }
      if (activeConversation.customerId !== user.customerId) {
        res.status(403).json({
          error: 'Access denied. You cannot send messages to another customer’s conversation.',
        });
        return;
      }
    } else {
      activeConversation = createConversation(user.customerId);
    }

    const convId = activeConversation.id;

    // Step 1: Sensitive Information Shield BEFORE Groq or Hindsight
    const sensitiveCheck = scanAndRedactSensitiveInfo(rawMessage);
    if (sensitiveCheck.hasSensitiveData) {
      incrementAnalytics({ sensitiveBlocks: 1, interactions: 1 });

      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        conversationId: convId,
        customerId: user.customerId,
        role: 'user',
        content: sensitiveCheck.redactedText,
        createdAt: new Date().toISOString(),
        sensitiveBlocked: true,
        sensitiveTypes: sensitiveCheck.detectedTypes,
      };
      appendMessage(userMsg);

      const typesLabel = sensitiveCheck.detectedTypes.join(', ');
      const warningMsg: ChatMessage = {
        id: crypto.randomUUID(),
        conversationId: convId,
        customerId: user.customerId,
        role: 'warning',
        content: `For your safety, please never share sensitive credentials such as ${typesLabel} in support chat. We redacted this message and did NOT save it to your customer memory. You can safely describe your problem without sharing private passwords, codes, or payment numbers.`,
        createdAt: new Date().toISOString(),
        sensitiveBlocked: true,
        sensitiveTypes: sensitiveCheck.detectedTypes,
        memoryStatus: {
          configured: Boolean(process.env.HINDSIGHT_API_KEY),
          reachable: Boolean(process.env.HINDSIGHT_API_KEY),
          recalled: false,
          recalledCount: 0,
          retained: false,
          retainedCount: 0,
        },
      };
      appendMessage(warningMsg);

      res.json({
        conversation: findConversationById(convId),
        userMessage: userMsg,
        assistantMessage: warningMsg,
      });
      return;
    }

    // Save clean user message immediately inside the active conversation
    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      conversationId: convId,
      customerId: user.customerId,
      role: 'user',
      content: rawMessage,
      createdAt: new Date().toISOString(),
    };
    appendMessage(userMsg);
    incrementAnalytics({ interactions: 1 });

    // Step 2: Recall relevant memories from the customer's SHARED isolated Hindsight bank
    // (independent of conversationId so memories persist across all chats!)
    const recall = await recallCustomerMemories(user.customerId, rawMessage);
    if (recall.reachable && recall.memories.length > 0) {
      incrementAnalytics({ memoryRetrievals: 1 });
    }

    // Step 3: Optionally run Hindsight reflect() when memories exist for pattern insight
    let reflectionText: string | undefined;
    let reflectionUsed = false;
    if (recall.reachable && recall.memories.length >= 2) {
      const reflection = await reflectOnCustomerMemories(
        user.customerId,
        `Given the customer's latest message: "${rawMessage.slice(0, 200)}", what past tickets, device details, failed solutions to avoid, and successful solutions are relevant?`
      );
      if (reflection.ok && reflection.text && !reflection.abstained) {
        reflectionText = reflection.text;
        reflectionUsed = true;
      }
    }

    // Step 4: Generate personalized response via Groq using THIS conversation's history + SHARED customer memory
    const recentMessages = getMessagesForConversation(user.customerId, convId);
    const groqRes = await generateSupportResponse({
      customer: toPublicProfile(user),
      userMessage: rawMessage,
      recalledMemories: recall.memories,
      reflectionText,
      memoryReachable: recall.reachable,
      recentMessages,
    });

    if (!groqRes.ok) {
      const errMsg: ChatMessage = {
        id: crypto.randomUUID(),
        conversationId: convId,
        customerId: user.customerId,
        role: 'assistant',
        content:
          groqRes.error ||
          'I could not generate a response right now. Please try again in a moment.',
        createdAt: new Date().toISOString(),
        recalledMemories: recall.memories,
        memoryStatus: {
          configured: recall.configured,
          reachable: recall.reachable,
          recalled: recall.reachable && recall.memories.length > 0,
          recalledCount: recall.memories.length,
          retained: false,
          retainedCount: 0,
          reflectionUsed,
          error: recall.error,
        },
        modelUsed: groqRes.model,
      };
      appendMessage(errMsg);
      res.status(503).json({
        error: groqRes.error,
        conversation: findConversationById(convId),
        userMessage: userMsg,
        assistantMessage: errMsg,
      });
      return;
    }

    // Step 5: Update local support ticket ledger (non-sensitive summary)
    let updatedTicket = null;
    if (groqRes.ticketUpdate) {
      const descCheck = scanAndRedactSensitiveInfo(groqRes.ticketUpdate.description);
      const titleCheck = scanAndRedactSensitiveInfo(groqRes.ticketUpdate.title);
      const solCheck = groqRes.ticketUpdate.solutionProvided
        ? scanAndRedactSensitiveInfo(groqRes.ticketUpdate.solutionProvided)
        : null;
      const failCheck = groqRes.ticketUpdate.failedAttempt
        ? scanAndRedactSensitiveInfo(groqRes.ticketUpdate.failedAttempt)
        : null;

      updatedTicket = addOrUpdateTicket(user.customerId, {
        title: titleCheck.redactedText,
        description: descCheck.redactedText,
        status: groqRes.ticketUpdate.status,
        solutionProvided: solCheck && !solCheck.hasSensitiveData ? solCheck.redactedText : undefined,
        failedAttempt: failCheck && !failCheck.hasSensitiveData ? failCheck.redactedText : undefined,
        isDemo: user.isDemo,
      });
    }

    // Step 6: Retain extracted non-sensitive insights into Hindsight Cloud
    const insightsToRetain = [...groqRes.memoryInsights];
    if (
      updatedTicket &&
      !insightsToRetain.some((i) => i.category === 'past_ticket')
    ) {
      insightsToRetain.push({
        category: 'past_ticket',
        fact: `Support issue "${updatedTicket.title}" (status: ${updatedTicket.status}): ${updatedTicket.description}`,
      });
    }

    const savedMemories: Array<{ category: MemoryCategory; text: string }> = [];
    let retainError: string | undefined;

    if (recall.configured && recall.reachable && insightsToRetain.length > 0) {
      for (const insight of insightsToRetain) {
        const doubleCheck = scanAndRedactSensitiveInfo(insight.fact);
        if (doubleCheck.hasSensitiveData) continue;
        const retained = await retainCustomerMemory(user.customerId, {
          content: doubleCheck.redactedText,
          category: insight.category,
          context: `SmartResolve support chat (${insight.category.replace('_', ' ')})`,
          isDemo: user.isDemo,
        });
        if (retained.ok) {
          savedMemories.push({
            category: insight.category,
            text: doubleCheck.redactedText,
          });
        } else {
          retainError = retained.error;
        }
      }
    } else if (!recall.configured || !recall.reachable) {
      retainError = recall.error;
    }

    const memoryStatus: MemoryStatusInfo = {
      configured: recall.configured,
      reachable: recall.reachable,
      recalled: recall.reachable && recall.memories.length > 0,
      recalledCount: recall.memories.length,
      retained: savedMemories.length > 0,
      retainedCount: savedMemories.length,
      reflectionUsed,
      error: retainError || recall.error,
    };

    const assistantMsg: ChatMessage = {
      id: crypto.randomUUID(),
      conversationId: convId,
      customerId: user.customerId,
      role: 'assistant',
      content: groqRes.reply,
      createdAt: new Date().toISOString(),
      recalledMemories: recall.memories,
      savedMemories,
      memoryStatus,
      suggestedNextSteps: groqRes.suggestedNextSteps,
      modelUsed: groqRes.model,
    };
    appendMessage(assistantMsg);

    res.json({
      conversation: findConversationById(convId),
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      updatedTicket,
    });
  }
);

// Clean error handler so malformed JSON or unexpected API errors never expose stack traces
app.use('/api', (err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const anyErr = err as { type?: string; status?: number };
  if (anyErr?.type === 'entity.parse.failed' || anyErr?.status === 400) {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }
  if (anyErr?.type === 'entity.too.large' || anyErr?.status === 413) {
    res.status(413).json({ error: 'Request payload is too large.' });
    return;
  }
  console.error('[API Error]', err instanceof Error ? err.message : 'Unexpected error');
  res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
});

// Handle malformed JSON even if matched before /api error boundary
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  const anyErr = err as { type?: string; status?: number };
  if (anyErr?.type === 'entity.parse.failed' && !res.headersSent) {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }
  next(err);
});

// ============================================================
// Serve Vite Dev Middleware or Built SPA
// ============================================================

const PORT = Number(process.env.PORT || 3000);

async function start() {
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(distDir, 'index.html'));
      });
    }
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    const groqCfg = getGroqConfig();
    if (groqCfg.overriddenFrom) {
      console.warn(
        `[Groq] Overrode deprecated/restricted GROQ_MODEL="${groqCfg.overriddenFrom}" with "${groqCfg.model}".`
      );
    }
    console.log(
      `SmartResolve AI server listening on http://localhost:${PORT} (Groq model: ${groqCfg.model})`
    );
  });
}

start().catch((err) => {
  console.error('Failed to start SmartResolve AI server:', err);
  process.exit(1);
});
