# Walkthrough notes

## Demo, about four minutes

1. Console: create a test NDR with an address issue, language Tamil.
2. Open the customer chat. Send a wrong pincode, then the right one, then confirm.
3. Back in the console: show the timeline, then **Check TMS now** to prove the change is in the TMS.
4. Take over, book a slot as the desk, hand back.
5. Send STOP. Show that the desk can no longer message.
6. Run `npm test` in `backend/` and point at the test where the TMS loses its response.

## Role-play: "Your bot rescheduled my customer to the wrong day"

**First, own it and fix the parcel.** "I'm sorry. Give me the tracking number and I'll fix this one while we talk." Take over the chat, confirm the day with the customer, book it.

**Then read the timeline aloud.** It shows what the customer wrote, what we asked them to confirm, their yes, and what the TMS accepted. That tells us which case it is:

| Timeline shows | Meaning | Next step |
|---|---|---|
| Confirmation had the wrong day and the customer said yes | We misread the message | Add the sentence as a test, fix the rule, look for other bookings it affected |
| Confirmation was right, TMS has another day | Changed after us, or the write went wrong | Compare the saved write with the TMS record |
| Both right, courier came on another day | Route problem | Pass to the hub with the evidence |

**Say what I will send and when.** "By this evening you'll have the cause, the number of customers affected and the fix. If it's our reading, I'll switch automatic first contact off until the fix is tested." (`AUTO_OUTREACH=0`)

**Do not** blame the customer for saying yes, or promise it will never happen again.

## Scoping choices

| Choice | Why |
|---|---|
| Confirm before every change | A wrong booking is worse than one more message |
| Rules first, model optional | Predictable, testable, free to run. The model can be judged on real chats later |
| Voice not built | It needs telephony and consent rules. Silent customers go to the desk, and week one shows how many there are |
| Chat page instead of WhatsApp | Template approval takes longer than the build. Only the sending layer changes |
| Brand settings in code | They change rarely in a pilot, and a code review is a useful check |

## Week one: what to measure

1. **Delivered on the next attempt**, chatted versus not chatted. This is the real result. "Rescued" in the console only means booked. Keep a random group of NDRs on the old process to compare.
2. **Wrong changes**: read 50 confirmed chats by hand and count any that do not match what the customer meant.
3. **Reply rate** by reason and language, and where people stop replying.
4. **Desk handoffs**: how many, why, and minutes spent on each.
5. **Opt-outs and complaints.** Pause a brand if they jump.
6. **Cost per delivered rescue**, from the real WhatsApp bill.
