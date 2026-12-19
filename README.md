# SmartResolve AI

**Your support history remembered. Your problems understood.**

SmartResolve AI is a customer support application with persistent customer memory powered by **Groq** and **Hindsight Cloud**. It remembers each customer's past support tickets, device environment, explicitly stated preferences, successful fixes, and unsuccessful attempts—so customers never have to repeat their story.

---

## Features

- **Memory-Powered Resolution Intelligence**:
  1. Verifies customer identity with hashed passwords (`scrypt`) or clearly labeled synthetic Demo Mode accounts.
  2. Recalls relevant customer memories from an isolated per-customer **Hindsight Cloud** memory bank (`recall()` and `reflect()`).
  3. Generates personalized, plain-language responses with **Groq** (`openai/gpt-oss-120b` by default).
  4. Avoids repeating troubleshooting steps that already failed and highlights solutions that worked previously.
  5. Extracts and stores concise, non-sensitive support facts back into Hindsight (`retain()`).
- **Five Structured Memory Categories**:
  - Past support tickets
  - Device & setup environment
  - Customer frustration & preference notes
  - Solutions that worked
  - Solutions that did not work
- **Security & Privacy Safeguards**:
  - Strict customer isolation (server-derived Hindsight bank ID per customer + HTTP `403` ownership checks on every route).
  - Sensitive credential shield that blocks and redacts passwords, OTPs, API keys/tokens, payment card numbers (Luhn-checked), CVVs, bank details, IBANs, and SSNs before calling Groq or Hindsight.
  - Prompt-injection fencing wrapping retrieved memories and user messages as untrusted data.
  - Session bearer tokens kept in JS memory (not `localStorage`/`sessionStorage`).
  - Honest error reporting when Hindsight Cloud or Groq is unavailable—never fabricates memories.
- **Portable Full-Stack Setup**: Runs independently in Visual Studio Code with zero dependency on proprietary runtime services.

---

## Quick Setup in Visual Studio Code

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Create a `.env` file** from `.env.example`:
   ```bash
   cp .env.example .env
   ```

3. **Add your server-side API keys** to `.env`:
   ```env
   GROQ_API_KEY=your_groq_api_key_here
   GROQ_MODEL=openai/gpt-oss-120b
   HINDSIGHT_API_KEY=your_hindsight_cloud_api_key_here
   HINDSIGHT_BANK_ID=smartresolve
   HINDSIGHT_BASE_URL=https://api.hindsight.vectorize.io
   PORT=3000
   ```

4. **Start the application**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

5. **Optional production build**:
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```

---

## Demo Mode Walkthrough

1. Sign in as **Elena Vance (`CUST-DEMO-01`)** using the synthetic Demo Mode card.
2. Open **My Customer Memory** and click **Load demo memories** (stores Elena's Dell XPS 15, Windows 11, previous Wi-Fi ticket, failed router restart, and working driver update via real Hindsight `retain()` calls).
3. Open **AI Support Chat** and send: *"My Wi-Fi is disconnecting again."*
4. Observe the honest memory recall summary and personalized response skipping the failed router restart.
5. Test **sensitive data protection** by sending a message containing a sample password—verify the warning and that nothing is retained.
6. Open **Privacy & Settings** and run **Verify customer privacy protection** to see the backend reject cross-customer access (`CUST-DEMO-02`) with HTTP `403`.
7. Sign out and sign in as **Marcus Reed (`CUST-DEMO-02`)** to confirm Elena's memories are never visible.

---

## Verification Checklist

| Test Scenario | Status & How It Works |
| --- | --- |
| TEST 1: New customer reports problem, stored in Hindsight | Verified in code via `retainCustomerMemory()` using `@vectorize-io/hindsight-client` (requires live `HINDSIGHT_API_KEY`). |
| TEST 2: Returning customer retrieves memories | Verified in code via `recallCustomerMemories()` and `reflectOnCustomerMemories()`. |
| TEST 3: Avoids previously failed solutions | Enforced via Groq system rules grounded on `[solution_failed]` recalled memories. |
| TEST 4: Confirms resolution, stores outcome | Both chat extraction and Support History "Mark resolved" call `retainCustomerMemory()` with `solution_worked`. |
| TEST 5: Different customer cannot see prior memories | Separate server-derived Hindsight bank per customer ID (`deriveCustomerBankId`). |
| TEST 6: Cross-customer request rejected | `enforceCustomerOwnership()` returns HTTP `403` on any mismatched `:customerId`. |
| TEST 7: Sensitive credentials blocked & not retained | Verified via `scanAndRedactSensitiveInfo()` before Groq, transcript storage, and Hindsight `retain()`. |
| TEST 8: Hindsight unavailable fails honestly | Verified: returns `reachable: false` with honest UI warning and never fabricates memories. |
