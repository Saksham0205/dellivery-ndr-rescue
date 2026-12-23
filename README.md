# Dellivery NDR Rescue

When a delivery fails, this app chats with the customer in English, Hindi, Hinglish or Tamil, finds out what went wrong, gets a clear "yes", and books the fix in the TMS. The NDR desk watches every chat in a console and can take over at any moment.

- **Discovery:** [docs/discovery.md](docs/discovery.md)
- **Design and trade-offs:** [ARCHITECTURE.md](ARCHITECTURE.md)
- **Walkthrough notes:** [docs/walkthrough.md](docs/walkthrough.md)

| Folder | What it is |
|---|---|
| `backend/` | NestJS API in TypeScript: the agent, TMS client, background jobs and test hooks |
| `frontend/` | Next.js site in TypeScript: sign-in, ops console and customer chat |

## Run it locally

Needs Node 22 or newer. No database to install: with `DATABASE_URL` empty it uses an embedded Postgres. Use two terminals.

```bash
# Terminal 1: the API on http://localhost:4000
cd backend
npm install
npm run sandbox-key     # creates a TMS sandbox key and writes a complete .env
npm run dev
```

```bash
# Terminal 2: the site on http://localhost:3000
cd frontend
npm install
npm run dev
```

Open http://localhost:3000 and sign in as `ops` with the `CONSOLE_PASSWORD` from `backend/.env`. To fill in settings by hand instead, copy `backend/.env.example` to `backend/.env`; every setting is explained there.

In the console, press **New test NDR**, then **Open customer chat** and reply as the customer.

Run these in `backend/`:

| Command | What it does |
|---|---|
| `npm test` | 155 tests: hard conversations, safety, and end-to-end runs against a TMS that fails on purpose |
| `npm run test:pg` | The end-to-end tests again, through the `pg` driver used in production |
| `npm run eval` | Scores the agent on the 300 sample conversations and prints ₹ per rescued shipment |
| `npm run smoke -- <url>` | Plays the automated grader against a running app and the real TMS sandbox |
| `npm run demo -- 20` | Fills the console by playing 20 sample chats through the real pipeline. Stop the local server first: the embedded database allows one process |

## Test logins

| What | Value |
|---|---|
| Live app | _added after deployment_ |
| Ops console | _added after deployment_ |
| Customer chat | No login. Open it from any shipment in the console |

## Automated test hooks

Enabled with `EVAL_HOOKS=1`. They work on the site's address, which passes them to the API, and on the API's own address.

```
POST /api/eval/conversations                {"awb","tms_api_key"} -> {"conversation_id","messages":[{"text"}]}
POST /api/eval/conversations/{id}/messages  {"text"}              -> {"messages":[{"text"}]}
```

The second call answers after the TMS write-back has finished. If the TMS stays down for more than about 80 seconds, the customer is told the change is saved, and a background job finishes it with the same idempotency key.

## Feature status

| Item | Status |
|---|---|
| M1 Discovery document | Done |
| M2 TMS client: retries, rate limit, pagination, idempotent writes | Done |
| M3 Conversation agent, 5 reasons, 4 languages, one reminder | Done |
| First message within 30 minutes of a failed delivery, 9 am to 9 pm | Done. Needs `AUTO_OUTREACH=1` |
| M4 Write-back and per-shipment timeline | Done |
| M5 Ops console with filters, takeover and metrics | Done |
| M6 PII masking, no promises, STOP | Done |
| Wrong-password lockout, and personal data deleted after 90 quiet days | Done |
| G1 Eval harness and cost per rescue | Done |
| G2 Per-brand tone, actions and languages | Done, in `backend/src/agent/brands.ts`. No editing screen |
| Bonus: pincode serviceability check | Done |
| Bonus: Hindi and Tamil script replies | Done. Not yet checked by a native Tamil speaker |
| Bonus: voice call for customers who do not reply | Not built. They go to the desk after one reminder |
| Real WhatsApp | Not connected. The chat page simulates it |

## Results

- **Sample conversations:** 300 of 300 match the expected outcome, with the model switched off. The samples are written from templates, so this shows the basics work. It does not predict accuracy with real customers.
- **Hard conversations:** about 130 more were written by hand, with typos, changed minds, mixed languages and split pincodes. All pass, but the rules were tuned on them, so they are regression tests and not an independent score.
- **Cost:** ₹0.75 per rescued shipment, estimated. This is WhatsApp at ₹0.145 a message plus 18% GST, with no model cost. The rate comes from a reseller's price page, so check it against Meta's rate card.
- **"Rescued" means a re-attempt was booked.** The sandbox cannot tell us whether the parcel was then delivered.
- **Optional model:** its safety boundary is tested with a stand-in. It has not been run against the live API, so it is off by default.

## AI usage log

Built with Claude Code (Claude Opus 5.6), which the rules allow.

| Area | What AI did |
|---|---|
| Discovery | Read the brief and dataset, computed the numbers, drafted the document |
| TMS behaviour | Probed the sandbox. Found that a reused idempotency key returns the old answer with a 200, even when the body is different |
| Code | Wrote the server, agent, console and tests. The first version was Express and plain JavaScript |
| Move to NestJS and Next.js | Converted it at my request, in TypeScript, and checked it with the same tests, samples and live sandbox chats |
| Replies | Drafted all English, Hindi, Hinglish and Tamil templates |
| Console design | Restyled the console and chat with a clean, Attio-inspired look, directed by me |
| Testing | Wrote the fault-injecting TMS and hard conversations, and fixed the bugs they exposed |

Mistakes caught on the way: a pincode typed as "4000 21" was read as house number 21; street names slipped through masking; the cost estimate assumed replies were free, which stopped being true on 1 October 2026.
