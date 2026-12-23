# Architecture

A NestJS API, a Next.js site and one Postgres database. There is no separate queue, and the language model is optional.

The browser only talks to the Next.js site, which passes `/api` calls to NestJS. That keeps the session cookie on one address.

```mermaid
flowchart LR
  C[Customer chat] --> N[Next.js site]
  D[Ops console] --> N
  N --> API
  G[Automated tests] --> API
  T((Timer or cron)) --> J[Jobs]
  W[TMS webhook] --> API
  API[NestJS API] --> CV[Conversations: one message at a time]
  J --> CV
  CV --> A[Agent: rules and fixed replies]
  A -. masked text, only if rules fail .-> M[Claude, optional]
  A --> Q[Write queue]
  Q --> TC[TMS client: retries and rate limit]
  J --> TC
  TC --> TMS[(Dellivery TMS)]
  CV --> DB[(Postgres)]
  Q --> DB
  TC --> DB
```

## What happens to one message

1. The conversation is locked, so a double tap cannot book twice.
2. Rules read the text for a day, slot, address, pincode, yes or no, STOP and so on.
3. If the rules find nothing and the model is on, the **masked** text is sent for a label from a fixed list.
4. The agent decides the next step and replies from a fixed template. The model never writes to customers.
5. A change goes to the TMS only after the customer confirms it. STOP is the one exception and acts at once.
6. The write and its idempotency key are saved, then sent, then compared with what we asked for.
7. Only then does the customer read "Done".

## Never booking twice, never losing a booking

| Problem | Answer |
|---|---|
| TMS applies a write but the response is lost | The key was saved first, so the retry returns the original result |
| A reused key with a different body returns the **old** result with a 200 | Each new decision gets a new key, and the response is checked against the request |
| Customer changes from morning to evening to morning | Three decisions, three keys. The last one wins |
| Old plan still waiting when a new one arrives | The old one is marked superseded and never sent |
| TMS down for a long time | The customer is told it is saved but not final. A job retries with the same key |
| STOP while the TMS is down | Blocked in our database first, then sent |

## Reaching customers within 30 minutes

- **Finding them.** The TMS adds new NDRs to the end of its list, so each run reads the last page first. Reading from the front would take 40 pages to reach a new one. One more page is re-read in turn, to catch changes and anything missed.
- **Messaging them.** Each first message costs one TMS call, so a run can send 14, or about 400 in 30 minutes. Those still inside their 30 minutes go first, the most urgent leading.
- **Measuring it.** The console shows the share of new failures reached in time.
- **Limits.** Messages go out from 9 am to 9 pm, so a failure late at night is contacted the next morning. Failures more than 12 hours old when first seen are left to the desk, who can start those chats by hand. Above about 400 failures in half an hour, the TMS limit of 30 calls a minute would need raising.

## Data model

| Table | Holds |
|---|---|
| `tenants` | TMS keys, encrypted. The ID is a hash of the key, so test runs stay separate from the pilot |
| `ndrs` | Latest copy of each failed delivery |
| `conversations` | Status, language, who is in charge, outcome, agent state, cost. At most one live chat per shipment |
| `events` | Append-only history: messages, checks, writes, takeovers. The timeline and the chat are both read from here |
| `writes` | Every TMS change with its key, attempts and result |
| `opt_outs` | Hashed phone numbers that said STOP |
| `rate_limits` | Recent TMS calls per key, shared by all server instances |
| `sign_in_failures` | Recent wrong passwords, by hashed address |
| `kv` | Sync page and job lease |

## Code map

`backend/src/`, one NestJS module per folder:

| Folder | Job |
|---|---|
| `agent/` | Decides the next step. Plain functions with no database or HTTP, so they are easy to test |
| `agent/language/` | Reads text: rules, dates, addresses, language, masking |
| `agent/replies.ts`, `agent/brands.ts` | Replies in four languages, settings per brand |
| `conversations/` | Start and receive, desk actions, follow-ups, the lock, opt-outs |
| `tms/` | Safe writes, retries, 30 calls a minute |
| `llm/` | The optional model |
| `jobs/` | Writes, reminders, handoffs, sync, first contact, in that order, on a timer |
| `ops/`, `auth/` | Console lists, metrics and actions, behind the sign-in guard |
| `hooks/` | Automated test hooks, TMS webhook, health check |
| `chat/` | The customer's chat API |
| `cli/` | Eval, smoke, demo and key scripts |

`frontend/`:

| Folder | Job |
|---|---|
| `app/` | The two pages, `/` and `/c/[token]`, and the styles |
| `components/console/` | Sidebar, metrics, table, shipment record |
| `components/sign-in/` | Sign-in form and the moving delivery story |
| `lib/` | API calls, polling, labels, formatting |

## Trade-offs

- **Rules before a model.** A wrong booking costs a delivery attempt, so behaviour must be predictable and testable. Rules cost nothing and answer at once. The price is that unusual phrasing gets a clarifying question or goes to the desk, and each new language needs work.
- **An extra "yes" before each change.** It adds a message, and some customers will drop off there. In return, every booking can be traced to a customer's own confirmation.
- **28 calls a minute, of which background work gets 18.** Customers never wait behind it. See the next section for what that allows.
- **Postgres for locks, limits and queue.** One thing to run. It would need a proper queue at far higher volume.
- **Polling the console every four seconds** instead of web sockets. Simpler, and it works through any proxy.
- **The webhook is a hint only.** It is unsigned, so we take the tracking number and read the record from the TMS.
- **STOP covers the phone number**, across shipments. In automated tests it covers one shipment, because every sandbox NDR shares one number.
- **Two apps instead of one.** Clear separation and familiar tools, but two things to deploy.

## Known limits

- One shared console login. Five wrong passwords in 15 minutes lock that visitor out, and 50 in total pause all sign-ins, because an address can be faked by calling the API directly. People already signed in are not affected. Real use needs a login per person.
- Messages and addresses are stored unmasked in the database, because the desk needs them. After 90 days without activity they are deleted (`RETENTION_DAYS`), which leaves only what the metrics need and the hashed STOP list. The 90 days are our assumption; Dellivery's legal team should set it. The TMS keeps its own copy. Logs and model prompts are masked.
- Anyone with a chat link can read that chat. The link holds a long random token.
- Masking uses patterns, so an unusual name or address could slip through to the model.
- Claude Opus 5.6 needs 30-day data retention. Check this with Dellivery before turning the model on.

## Deployment

| Part | Host | Why |
|---|---|---|
| Site | Vercel | Made for Next.js. Waits up to 120 seconds for the API; our slowest reply takes about 80 |
| API | Render, free, Singapore | One long-running Node process. `render.yaml` holds the settings |
| Postgres | Supabase, free, Singapore | No limit on hours, so jobs can run every minute. It pauses only after a week without use |

- **Render's free plan sleeps after 15 quiet minutes.** The API calls its own `/ping` every 10 minutes (`KEEP_AWAKE=1`). As a backup, an outside cron can call `/ping`. On a paid plan, remove the setting.
- **Supabase also serves tables over a public web API.** Row level security is on with no policies, so that API returns nothing. The server owns the tables and is not affected.

To deploy: create the Supabase project, create a Render Blueprint from this repository and give it the **session pooler** connection string, then deploy `frontend/` to Vercel with `BACKEND_URL` set to the Render address. The site reads that address when it is built.
