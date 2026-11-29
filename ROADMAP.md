# Splitsy — Build Roadmap

Pace: **~4–5 h/day**, ~5 days/week → roughly a **5-week** plan (compresses to
~3.5–4 weeks at 6–7 days/week). Core app done by Week 4; Week 5 is polish +
real-world testing + buffer.

Principle: **build one full vertical slice first** (login → create bill → add
one item → see summary) before polishing any single screen.

---

## Milestones

- **M0** Foundations, deployed empty — _~1–1.5 days_
- **M1** Design system + component library — _~2–3 days_
- **M2** Data model + backend foundation — _~1.5–2 days_
- **M3** Vertical slice, end-to-end — _~3–4 days_
- **M4** Groups, invite/join, settlement — _~3–4 days_
- **M5** Polish, real test, ship — _~2–3 days_

Core total: ~13–18 focused dev-days.

---

## Week 1 — Foundations + Design System (M0 + M1)

- [x] **S1** Monorepo (pnpm + Turbo) + Next.js 16 + Tailwind v4 + lint/format; Git + GitHub
- [x] **S2** Deploy → Vercel (cle1, next to Neon us-east-2) + `live` / `preview` Neon branches + env wiring _(live in S20: https://splitsy-pi.vercel.app)_
- [x] **S3** `design-system` package: Figma tokens (colors, fonts, radii) + `/playground` _(image assets deferred to S4–S5)_
- [x] **S4** Components pt.1 on shadcn/ui: Button, Avatar/AvatarStack, Pill, Badge, Input, Checkbox + MemberRow → `/playground/components`
- [x] **S5** Components pt.2: ReceiptCard (torn edge), ItemRow, TotalDisplay, BottomSheet, DebtorRow, PhoneFrame
- **Done when:** every component themed and visible at `/playground`; app deploys.

## Week 2 — Data model + backend + start slice (M2 → M3)

- [x] **S6** Prisma schema (User, Group, GroupMember, Bill, Item, ItemSplit, Settlement, InviteToken) + migration + seed
- [x] **S7** Dev sign-in (tap a seeded user, dev-only) + protected routes; login screen from Figma _(Clerk moved to S14b)_
- [x] **S8** Server Actions: create bill, fetch bill, add item (+ split math, Vitest unit + DB tests)
- [x] **S9** Onboarding "name" + bills list + create-bill wired to DB; bill number + Thai date; read-only bill page
- [x] **S10** Add-items wired: rapid-entry sheet, optimistic items, running total; items locked once settling
- **Done when:** log in → create a bill → add items, all persisted.

## Week 3 — Vertical slice complete (finish M3 → start M4)

- [x] **S11** Item-detail split (self-report checkboxes) → persist ItemSplit, live per-head amounts
- [x] **S12** Bill summary (itemized, "shared by", subtotal/total) from DB
- [x] **S13** End-to-end pass of the slice; fix breakage; loading/error/empty states
- [x] **S14** Persistent groups + membership; attach bills to a group
- [x] **S15** Invite via share link (token) + join flow _(built on dev sign-in first)_
- [x] **S14b** Clerk Google auth replaces dev sign-in (invitees need real accounts); swap only `src/server/auth.ts` + login footer _(after S15 — external setup risk; can spill to S20)_
- **Done when:** full core loop works for a real multi-person bill.

## Week 4 — Settlement + debt simplification (finish M4)

- [x] **S16** Debt-simplification logic ("who owes whom") + Vitest tests
- [x] **S17** "You fronted it" settlement screen: who owes you, amounts, pending/paid
- [x] **S18** How to pay: bank account and/or uploaded QR image, display + copy, mark-as-paid
- [x] **S18b** Tests on a local Postgres 17 (Docker) instead of Neon, with guards against touching Neon — DB tests ~3s, e2e ~40s
- [x] **S19** Polish settlement + nudge; remaining states
- [x] **S20** Buffer → Figma refresh: sky/petal scenes + script fonts; new-group plate, group page, envelope invite, home restyle; summary → green, settle → sky. Live deploy fixed (new Neon `live` branch; Prisma client generated in the build)
- **Done when:** settle-up works; core feature-complete.

## Week 5 — Polish, real test, ship (M5 + buffer)

- [x] **S21** Full self-walkthrough; rough edges; mobile responsiveness — bigger type scale (2xs/xs 14, sm 16, base/md 18, lg 20; headings kept at Figma's 20/22/28/32), 44px tap targets, every screen checked at 320/390px, two-user walkthrough fixes (your part on bill cards, settle-up confirm, new-bill restyle, invite "Not now", claim hint, copy)
  - Still open from S20: Neon `preview` branch (preview deploys have no DB), 2x garden photo for the invite, expired-invite page in the new style
- [ ] **S22** 2–3 friends on a real bill; collect feedback
- [ ] **S23** Fix breakage; empty/error states; a11y pass
  - [x] Edit / delete items (a typo like ฿1200 couldn't be fixed) — anyone in the bill, while it's open; delete asks first
  - [x] Delete bills — anyone in the bill, until someone has paid the payer (a confirmed payment or an unconfirmed "I've paid" blocks it); a quick bill takes its hidden group with it. Trade-off accepted: a friend who owes can delete a settling bill before paying
  - Reopen a settling bill when someone forgot a dish (settle-up is one-way)
  - [x] a11y: split-sheet checkboxes have no accessible names
  - From the S22 friend test (2026-10-24):
    - [x] Couldn't fix an item after adding it (same as edit items above)
    - Picking who shared an item needs a second tap after adding it — let the people be chosen while adding the item
    - [x] "Can only tick myself" read as the biggest bug: self-report claiming (S11) meant everyone had to join and tick their own — slow at the table. **Decided: anyone in the bill can tick anyone in the bill** (the person ticked must be in the bill too). Trade-off accepted: friends can change each other's shares
    - [x] UX: disabled checkboxes for other people looked tappable — moot now that every row is tickable
    - [x] UX: the sheet never said what a tick means ("who had this?" vs "who paid?") — even the builder had to ask. Now headed "Who had this?"; checkboxes are named "<name> ฿<share>" (fixes the a11y item above)
  - [x] Sign-out leaves signed-in pages in the browser cache: Back after signing out could restore a settle page with bank details. Fixed in three layers: a full page load on sign-out, `/signed-out` sends `Clear-Site-Data: "cache"`, and pages restored from the back-forward cache reload (Safari)
- [ ] **S24** Final deploy; README + short case-study writeup
- [ ] **S25** Buffer / first stretch goal (receipt photo or QR)
- **Done when:** shipped, tested, documented.

---

## Stretch goals (after core is solid)

- [ ] Choose who paid (Figma "Who pays the bill?" — today the creator always pays)
- [ ] Receipt photo attachment on items
- [ ] Receipt scanning via OCR (manual entry always works as fallback)
- [ ] PromptPay QR generation
- [ ] Recurring bills (rent, subscriptions)
- [ ] Spending insights (per-group, per-month)
