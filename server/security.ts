import crypto from 'node:crypto';

const SCRYPT_KEYLEN = 64;
const CUSTOMER_ID_REGEX = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;

/**
 * Hash a user password using scrypt with a unique random 16-byte salt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Constant-time password verification against a stored salt:hash string.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

/**
 * Generate an opaque session token and return both the raw token and its SHA-256 digest.
 */
export function createOpaqueToken(): { token: string; tokenHash: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  return { token, tokenHash };
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function normalizeCustomerId(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

export function isValidCustomerId(id: string): boolean {
  return CUSTOMER_ID_REGEX.test(id);
}

const DOCUMENT_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

export function isValidDocumentId(id: string): boolean {
  if (!DOCUMENT_ID_REGEX.test(id)) return false;
  if (id.includes('..')) return false;
  return true;
}

/**
 * Derive an isolated, server-controlled Hindsight memory bank ID for a single customer.
 * Customers can never pass or override a bank ID directly.
 */
export function deriveCustomerBankId(customerId: string): string {
  const prefix = (process.env.HINDSIGHT_BANK_ID || 'smartresolve')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32) || 'smartresolve';
  const safeId = customerId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const shortDigest = crypto
    .createHash('sha256')
    .update(`${prefix}:${safeId}`)
    .digest('hex')
    .slice(0, 8);
  return `${prefix}-${safeId}-${shortDigest}`;
}

export interface SensitiveDetectionResult {
  hasSensitiveData: boolean;
  detectedTypes: string[];
  redactedText: string;
}

function passesLuhn(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let alternate = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = parseInt(digits[i], 10);
    if (alternate) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

/**
 * Detect and redact credentials, OTPs, API keys, payment cards, banking numbers, and SSNs.
 * Used BEFORE sending user text to Groq, saving transcripts, or retaining facts in Hindsight.
 */
export function scanAndRedactSensitiveInfo(input: string): SensitiveDetectionResult {
  let redacted = input;
  const detected = new Set<string>();

  // API keys / tokens / JWTs (prefix-based and generic key/value labels)
  const tokenPatterns: Array<{ regex: RegExp; label: string; replacement: string }> = [
    {
      regex: /\b(?:sk|gsk|hs|ghp|gho|xoxb|xoxp|AIza)[_-]?[A-Za-z0-9_-]{12,}\b/g,
      label: 'API key or access token',
      replacement: '[REDACTED_TOKEN]',
    },
    {
      regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
      label: 'authentication token',
      replacement: '[REDACTED_TOKEN]',
    },
    {
      regex: /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}\b/gi,
      label: 'authentication token',
      replacement: 'Bearer [REDACTED_TOKEN]',
    },
    {
      regex:
        /\b((?:api|groq|hindsight|openai|secret|private|access|auth|client)[_\s-]*(?:key|token|secret))\s*(?:is|=|:)\s*(["']?)([A-Za-z0-9._~+/=:-]{8,})\2/gi,
      label: 'API key or secret token',
      replacement: '$1: [REDACTED_TOKEN]',
    },
  ];
  for (const p of tokenPatterns) {
    if (p.regex.test(redacted)) {
      detected.add(p.label);
      redacted = redacted.replace(p.regex, p.replacement);
    }
  }

  // Passwords shared inline (including shorthand pass: / pw:)
  const passwordRegex =
    /\b(password|passwd|pwd|pass|pw|passcode|pin\s*(?:code|number)?)\s*(?:is|=|:)\s*(["']?)([^\s"',;]{3,})\2/gi;
  if (passwordRegex.test(redacted)) {
    detected.add('password or passcode');
    redacted = redacted.replace(passwordRegex, '$1: [REDACTED_PASSWORD]');
  }

  // OTPs / 2FA / verification codes (including "OTP code is 123456" and "6-digit code 123456")
  const otpRegex =
    /\b((?:otp|one[-\s]?time|verification|2fa|security|mfa|auth|[468][-\s]?digit)(?:\s+(?:password|passcode|code))?)\s*(?:is|=|:)?\s*(\d{4,8})\b/gi;
  if (otpRegex.test(redacted)) {
    detected.add('one-time verification code (OTP)');
    redacted = redacted.replace(otpRegex, '$1: [REDACTED_CODE]');
  }

  // CVV / CVC
  const cvvRegex = /\b(cvv|cvc|card\s*security\s*code)\s*(?:is|=|:)?\s*(\d{3,4})\b/gi;
  if (cvvRegex.test(redacted)) {
    detected.add('card security code (CVV)');
    redacted = redacted.replace(cvvRegex, '$1: [REDACTED_CVV]');
  }

  // Payment card numbers (Luhn-checked 13-19 digits, allowing spaces/dashes)
  const cardCandidateRegex = /\b(?:\d[ -]*?){13,19}\b/g;
  redacted = redacted.replace(cardCandidateRegex, (match) => {
    const digitsOnly = match.replace(/\D/g, '');
    if (digitsOnly.length >= 13 && digitsOnly.length <= 19 && passesLuhn(digitsOnly)) {
      detected.add('payment card number');
      return '[REDACTED_CARD_NUMBER]';
    }
    return match;
  });

  // Bank account / routing / IBAN
  const bankRegex =
    /\b(routing\s*(?:number|#)|account\s*(?:number|#)|acct\s*(?:number|#)?|bank\s*account|sort\s*code)\s*(?:is|=|:)?\s*([A-Z0-9-]{6,20})\b/gi;
  if (bankRegex.test(redacted)) {
    detected.add('bank account details');
    redacted = redacted.replace(bankRegex, '$1: [REDACTED_BANK_INFO]');
  }
  const ibanRegex = /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g;
  if (ibanRegex.test(redacted)) {
    detected.add('IBAN bank number');
    redacted = redacted.replace(ibanRegex, '[REDACTED_IBAN]');
  }

  // US SSN format
  const ssnRegex = /\b\d{3}-\d{2}-\d{4}\b/g;
  if (ssnRegex.test(redacted)) {
    detected.add('Social Security number');
    redacted = redacted.replace(ssnRegex, '[REDACTED_SSN]');
  }

  return {
    hasSensitiveData: detected.size > 0,
    detectedTypes: Array.from(detected),
    redactedText: redacted,
  };
}

/**
 * Strip prompt-breaking delimiters so untrusted text stays strictly inside its data envelope.
 */
export function sanitizeForPromptEnvelope(text: string): string {
  return text
    .replace(/<\/?untrusted_customer_message>/gi, '[removed-tag]')
    .replace(/<\/?untrusted_customer_memory>/gi, '[removed-tag]')
    .replace(/<\/?system>/gi, '[removed-tag]')
    .trim();
}
