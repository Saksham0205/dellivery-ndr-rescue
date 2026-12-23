# Discovery note: Dellivery NDR rescue pilot

**Sources:** client brief (Ritu Malhotra), kick-off call (Ritu, Karan, Fatima), 2,000 NDR events, 300 sample conversations, and hands-on probing of the TMS sandbox.

## 1. The problem in one paragraph

About 18% of COD shipments fail the first attempt. A 40-person desk phones customers from a spreadsheet, reaches about 35% of them, and usually gets through *after* the courier has already marked the parcel for return. Each return costs the brand ₹150–200. The root problem is **speed and reach**, not persuasion: most customers still want the parcel, but nobody asks them in time or in their language.

## 2. Users

| User | Needs |
|---|---|
| Customer (Hindi, Hinglish, Tamil, English) | Fix the delivery in one or two messages; be left alone when they say so |
| NDR desk (Fatima, 40 people) | See every chat, step in, and only handle the cases that need a person |
| Head of Ops (Ritu) | RTO rate, rescues, cost per rescue; no double-booked couriers |
| TMS team (Karan) | An integration that respects 30 requests/min and never duplicates a write |
| Legal, Finance and brands | No PII in third-party AI logs, STOP honoured, no promised discounts, under ₹10 per rescue |

## 3. Process today and with the pilot

**Today:** courier fails → NDR lands in the TMS → spreadsheet → manual call (35% reached) → notes typed back late → RTO.

**Pilot:** NDR polled or received by webhook → chat opened in the customer's language → problem fixed and confirmed → written to the TMS → courier app shows it on the next run. The desk handles only exceptions.

## 4. What the data says

| Failure reason | Events | Share | Conversation we open |
|---|---|---|---|
| Customer not reachable | 757 | 38% | Which day and slot? |
| Address issue | 462 | 23% | House number, landmark, pincode |
| Future delivery requested | 270 | 14% | Which day and slot? |
| Customer refused | 266 | 13% | Still want it? If not, confirm the return |
| COD not ready | 245 | 12% | Pay online, or pick a new day |

- Up to **87%** of events (all but refusals) are fixable by a slot, an address or a payment switch. That is a ceiling, not a forecast.
- **51% are already on attempt 2**, so there is little room for a wrong reschedule.
- **31% have no preferred language**, so language must be detected from the reply, not only read from the record.

## 5. Success metrics

| Metric | Today | 4-week target | How we measure it |
|---|---|---|---|
| RTO rate, pilot brands | 31% | < 24% | RTO shipments ÷ shipped, against a hold-out group |
| Re-attempt success | not known | > 70% | Delivered ÷ re-attempts booked by the agent |
| Median time to resolve | not known | < 2 h | First message → confirmed outcome |
| Contacted within 30 min | not tracked | > 95% | Attempt failed → first message |
| Cost per rescue | not known | < ₹10 | (AI + messaging cost) ÷ rescues |
| **Guardrails** | | **0** | Duplicate re-attempts, messages after STOP, promised discounts |

**"Rescued" in the console means a re-attempt is booked.** The sandbox never reports a delivery, so true re-attempt success can only be measured in the live pilot. We should not report bookings to finance as deliveries.

## 6. Scope

**In (5 days):** NDR intake by polling plus webhook; agent for all five reasons in four languages; pincode check before any address write; idempotent write-back; one reminder, then desk; STOP; desk console with takeover and metrics; per-brand settings; evaluation on the 300 conversations.

**Out, and why:**

- **Real WhatsApp Business number:** template approval takes longer than the placement. A web chat stands in, behind the same interface.
- **Voice calls:** the desk already phones non-repliers, so chat reach comes first.
- **Discounts, refunds, partial COD:** ruled out by the client.
- **Courier route changes, brand-facing portal, languages beyond four:** later phases.

## 7. Risks

| Risk | Response |
|---|---|
| A retried write books the courier twice (happened last quarter) | Idempotency key saved *before* the call and reused on every retry; result compared with what was asked |
| TMS slow, down or rate-limited | Backoff, a shared 30/min budget with room kept for customer writes, and a queue that finishes writes later |
| Webhook drops events | Polling is the source of truth; the webhook only makes it faster |
| Agent misreads a message | Nothing except STOP is written without the customer's explicit yes; two misses go to a person |
| AI promises money or leaks PII | The AI only labels *masked* text; every customer message comes from a fixed template |
| Customer says STOP but the TMS is down | Blocked locally first, then synced |
| Fewer replies than hoped | Compare with a hold-out group in week 1 before scaling |

## 8. Questions still open for Dellivery

1. Does STOP cover this shipment, or every brand the customer buys from? *Assumed: every shipment to that phone number.*
2. After an address fix, may we book the slot straight away? *Assumed: yes, once the customer confirms.*
3. What hours may we message? *Assumed: 9 am to 9 pm IST.*
4. How long may we keep names, addresses and chats? *Assumed: 90 days after the last activity.*
5. Can the TMS send us delivery results? Without them, re-attempt success is unmeasurable.
