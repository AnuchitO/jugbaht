# Pay requests: make paying back as easy as possible

Goal: the person owed money taps once; the person who owes taps once and pays in their bank app. No typing, no accounts.

## Version 1 (build first)

### 1. Receiver chooses how they get paid (once, in their profile, stored on their phone)
- **PromptPay**: phone number (default) or national ID. The app builds the QR itself, offline.
- **My own QR**: upload any bank or wallet QR image (screenshot or photo). Stored on the phone, shrunk to a small size.
- Either can be changed later. A trip member can have only one active method.

### 2. Show QR (in person)
- On **Settle up**, each row where someone owes you has **Show QR**.
- Full-screen, brightness up, large text: "Tom pays Nong ฿1,608.33".
- **Amount in the QR** switch:
  - On (PromptPay only): the QR carries the exact amount, so the payer cannot mistype it.
  - Off: a plain QR; the payer types the amount. The amount is still printed above it.
- Uploaded QR images cannot carry an amount, so the amount is always shown as text beside them.

### 3. Send the request
- **Send** uses the phone's share sheet (LINE, WhatsApp, Messages, email, anything installed). Fallbacks: copy link, mailto.
- Two ways to send, the person picks:
  - **As a picture**: the QR image with the amount and names drawn on it. Works in any chat and puts no phone number in a link.
  - **As a link**: opens a pay screen on the payer's phone (QR, **Save image**, amount). No account or install needed.
- Message text in Thai or English following the app language, e.g. "Nong asks for ฿1,608.33 for Chiang Mai".

### 4. Correctness
- PromptPay payload (EMVCo): tags 00, 01 (11 static / 12 with amount), 29 (AID A000000677010111, phone as 0066 + number without the leading 0), 53 = 764, 54 amount, 58 = TH, 63 CRC16. Test against known-good payloads.
- Phone numbers and IDs live only in the receiver's profile, and only enter a QR or link when they choose to show or send one.
- The payer sees "Pay Nong ฿X" before scanning; the bank app shows the receiver's name.

## Planned next (keep room for it now, do not lose it): confirm paid
Not in version 1, but version 1 must not paint us into a corner:
- Each suggested transfer in **Settle up** gets a status: `open` → `paid` (payer says "I paid") → `confirmed` (receiver says "Received"). Version 1 shows only `open`.
- Reserve space in each Settle-up row for a small status chip, and a place on the pay screen for an **I paid** button (hidden in v1).
- Store settlements as records with `from`, `to`, `amount`, `status`, `at`, so adding statuses later needs no data migration.
- Confirming creates the settlement entry that zeroes the balance. Until then balances still show the debt.

## Other ideas to consider
- **Request everyone at once**: one button sends each debtor their own message and QR.
- **Round to whole baht** option for the request, with the remainder noted.
- **Remind** a person who has not paid after a few days (a re-share, not a push notification).
- **Slip attach**: payer attaches the bank's transfer slip image to "I paid"; receiver sees it when confirming.
- **One payment for several trips** between the same two people.
- **Multiple receivers**: someone who paid most is the natural receiver, but any member with a method set can be.
- **Non-Thai currencies**: show bank or wallet details as text and a copy button instead of a QR.
- **Payment history** per trip: who paid whom, when.

## Decisions (made with the owner)
- Phone number only for PromptPay (no national ID).
- Request everyone at once is in version 1. No rounding to whole baht.
- Reminders: backlog, not now.
- Slip attach: optional, later, with confirm paid. Friends are trusted: "I paid" without a slip is fine.
- Non-Thai currencies: not now.
- Payment history: keep (settlements are records).

## Built in version 1
- Phone number or own QR picture, kept on the phone only (never in a trip, never synced).
- Show QR for one person, with an "amount in the code" switch.
- Send as a picture through the phone's share sheet (LINE, WhatsApp, email, anything installed); saves the picture where sharing is missing.
- Ask everyone: a list with Show QR and Send per person, plus one group picture listing everyone.
- Not yet: the pay link (version 1 sends pictures only, which carry no phone number in a URL), confirm paid, reminders, slips.

## Open questions
- Is national ID allowed, or phone number only? (Recommendation: phone number only at first.)
- Should an uploaded QR be shared as an image only (it may contain account details)?
