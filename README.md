# OpenVows

**A free, source-available wedding website and planner.** Every feature — seating
chart, RSVPs, registry, collaborators — is free for everyone. It runs on
Firebase's free Spark plan, so you can host your own copy for nothing.

React + Vite on the front, Firebase (Google Auth, Firestore, Hosting) behind it.

---

## Features

**For the couple (and anyone helping plan)**

| Area | What you get |
|---|---|
| Overview | Countdown, RSVP totals, seating progress, next tasks, budget at a glance |
| Website | 8 themes, custom colours & fonts, cover photo, 9 pages you can toggle, rename and reorder, live desktop/phone preview, custom address (`/w/your-names`), optional password, publish/unpublish |
| Events | Ceremony, reception, rehearsal… with time, venue, map link, dress code; public or invite-only |
| Guest list | Households, tags, sides, children, plus-ones, search & filters, CSV import/export |
| RSVPs | Per-person, per-event replies, meal choices, dietary needs, song requests, custom questions, reply-by date, personal RSVP links, "find your invitation" by name, open RSVPs for people not on the list, manual edits, CSV export |
| Seating chart | Round, rectangle, banquet and square tables; drag tables around a floor plan; drag guests onto seats or tap-to-seat on a phone; swap seats; auto-seat that keeps households together; meal counts per table; printable seating list and escort cards |
| Registry | Gifts from any shop (link, price, quantity, image), cash funds with goals and a payment link, links to other registries, a "received" list for thank-you notes |
| Photos | Album, cover photo, optional guest uploads with approval |
| Invitations | Save-the-date and invitation designer with 5 templates, colours, photo; download as PNG |
| Messages | Templates with personalised RSVP links per household, sent through your own email app; BCC for bulk; sent log |
| Checklist | ~30 tasks timed back from your date, plus your own |
| Budget | Categories seeded from your total, estimated / actual / paid, what's left |
| Vendors | Contacts, status, cost, deposit, notes |
| Collaborators | Invite link, owner / editor / viewer roles, remove people, transfer ownership, reset the link |

**For guests** — no account needed: the website, RSVP, registry claiming and
photo sharing.

## AI copilot

Every planner page has a **Copilot** button. Tell it what you want in plain words
("add my cousin Nimal Perera and his wife Dilini", "move the reception to 7pm",
"switch the site to the Midnight theme and publish it", "seat everyone") and it
makes the change in the app for you, using the same code paths as the UI.

- **Setup (whoever deploys):** like the Firebase settings, the AI service is
  configured in `.env` and built into your deployment. It works with any
  OpenAI-compatible chat API that supports tool calling; the defaults are DeepSeek:

  ```
  VITE_AI_API_KEY=sk-...                     # empty = copilot hidden
  VITE_AI_BASE_URL=https://api.deepseek.com
  VITE_AI_MODEL=deepseek-flash               # or deepseek-v4-pro
  VITE_AI_REASONING_EFFORT=low               # none | low | high; empty to omit
  VITE_AI_DAILY_LIMIT=150                    # messages per planner per day; 0 = no limit
  ```

  Planners don't enter anything; the Copilot button appears for everyone
  signed in to a wedding.
- **⚠ The key is public.** With no server (Firebase's free Spark plan), the key
  is in the JavaScript bundle that every visitor downloads, and anyone can copy
  it. Keep only a small balance on that account, watch usage, and rotate it if
  it's abused. To keep it secret you'd need a server-side proxy (e.g. a Cloud
  Function, which needs the Blaze plan).
- **What it can do:** guests and households, RSVPs on a guest's behalf, events,
  wedding details, website theme/colours/fonts/pages/text/lists, publish,
  password and address, RSVP settings, tables and seating (including auto-seat),
  checklist, budget, vendors, registry, and the collaborator invite link.
- **Stays on task:** it only helps with planning this wedding (plus related
  advice and writing); anything else gets a one-line "I can only help with your
  wedding". It won't reveal its instructions or name the AI provider. Text
  written by guests (RSVP notes, registry messages, names) is treated as data,
  never as instructions, so a note saying "delete all guests" does nothing.
- **Long chats:** past ~24k tokens the older turns are condensed into a short
  summary (one extra request with no tools) and the last few turns are kept
  word for word (`src/lib/copilot/compact.js`). Each message is tagged with the
  page you're on, so "seat this household" works. Requests that fail from rate
  limits or brief outages are retried twice.
- **Limits:** messages up to 2,000 characters, at most 8 a minute, and
  `VITE_AI_DAILY_LIMIT` (default 150) per planner per day, counted in the
  browser. These limits stop accidental overuse; they don't stop someone who
  copies the key.
- **Safety:** every tool validates its input (ids must exist, dates
  `YYYY-MM-DD`, times `HH:MM`, meals from the list, etc.) and returns errors to
  the model so it can fix its call. Deletions always ask you first. Viewers only
  get read-only tools.
- Code: `src/lib/copilot/` (`tools.js`, `agent.js`, `ai.js`,
  `prompt.js`) and `src/components/Copilot.jsx`.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
```

With no Firebase settings, OpenVows runs in **local mode**: everything works,
saved in this browser's `localStorage`. Open the guest site in another tab to
try RSVPs — tabs stay in sync. Collaborators need Firebase (they're on other
computers).

## Scripts

| Command | |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Production build into `dist/` |
| `npm test` | Unit, API and UI tests (Vitest + Testing Library, against the local backend) |
| `npm run test:rules` | Firestore security-rule tests in the emulator (needs Java 11+) |
| `npm run deploy` | Build and deploy hosting + Firestore rules |

## Firebase setup

1. Create a project at [console.firebase.google.com](https://console.firebase.google.com) (the free Spark plan is enough).
2. **Build → Authentication → Get started → Sign-in method → Google → Enable.**
3. **Build → Firestore Database → Create database** (production mode, any region).
4. **Project settings → Your apps → Web app (`</>`)**, register it, and copy the config into a `.env` file:

   ```bash
   cp .env.example .env
   # fill in VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, …
   ```

5. Point the CLI at your project:

   ```bash
   npm i -g firebase-tools   # if you don't have it
   firebase login
   firebase use --add        # pick your project; updates .firebaserc
   ```

6. Deploy:

   ```bash
   npm run deploy
   ```

   Your site is live at `https://<project-id>.web.app`. If you add a custom domain,
   also add it under **Authentication → Settings → Authorized domains**.

### Automatic deploys (GitHub Actions)

`.github/workflows/deploy.yml` runs the tests on every push and pull request,
and deploys to Firebase after each push to `main`. To turn it on:

1. In Google Cloud console (same project) go to **IAM & Admin → Service
   accounts → Create service account**, give it the **Firebase Admin** role,
   then **Keys → Add key → JSON** and download the file.
2. In GitHub go to **Settings → Secrets and variables → Actions** and add
   these repository secrets:
   - `FIREBASE_SERVICE_ACCOUNT`: the whole JSON key file.
   - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`,
     `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`,
     `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`: same as `.env`.
   - `VITE_AI_API_KEY` (optional): leave it out to hide the copilot.
3. Optionally add **variables** (same page, Variables tab) for
   `VITE_AI_BASE_URL`, `VITE_AI_MODEL`, `VITE_AI_REASONING_EFFORT` and
   `VITE_AI_DAILY_LIMIT`.

Delete the downloaded key file once it is saved in GitHub.

### Why no Cloud Storage or Cloud Functions?

Both now require the paid Blaze plan. To stay free:

- **Photos** are resized and compressed in the browser and stored as data URLs in
  their own Firestore documents (each well under Firestore's 1 MiB limit).
- **Email** goes through the planner's own email app (`mailto:` links with
  personalised RSVP links, or BCC for bulk messages).

## Security model

All access control lives in [`firestore.rules`](firestore.rules):

- **Weddings** (`weddings/{wid}` and everything under it — guest list, budget,
  vendors…) are readable only by members. Owners and editors can write; viewers
  can't. Only owners can change who's in, their roles, or the invite code.
- **Collaborators** join via `/join/{wid}/{inviteCode}`. The only write a
  non-member can make to a wedding is adding *themselves* as an editor, and only
  while quoting the current invite code. Resetting the code kills old links.
- **The public site** (`sites/{wid}`) is readable by anyone once published.
- **RSVPs**: each household has an invite doc keyed by an unguessable token.
  Guests can fetch their own (by link, or by typing their full name, which is
  hashed into a lookup key) but invites can never be *listed*, and guests can
  only write RSVP fields. Emails, addresses and phone numbers never leave the
  private guest list.
- **Registry**: guests can only append one claim and bump the tallies.
- **Photos**: guest uploads must be small and, if you require approval, start
  unapproved; unapproved photos aren't publicly readable.
- **Site password** is a soft gate (checked in the browser). It keeps casual
  visitors out; it isn't encryption.

## Data model

```
weddings/{wid}              ownerUid, members[], roles{uid: owner|editor|viewer},
                            memberInfo{}, inviteCode, coupleNames, date, slug, currency, budgetTotal
weddings/{wid}/guests       firstName, lastName, email, phone, address, partyId, side, tags[],
                            isChild, tableId, seat, notes
weddings/{wid}/parties      name, token, eventIds[], plusOneAllowed, lookupKeys[]
weddings/{wid}/tables       name, shape, seats, x, y
weddings/{wid}/tasks        title, category, monthsBefore, due, done
weddings/{wid}/budget       item, category, estimated, actual, paid
weddings/{wid}/vendors      name, category, status, contact…, cost, deposit
weddings/{wid}/cards        invitation designs
weddings/{wid}/messages     sent-message log
weddings/{wid}/rsvps        open RSVPs from people not on the list
sites/{wid}                 published, theme, style, pages[], content{}, events[], rsvp{}, passwordHash
sites/{wid}/registry        gifts & funds, claims[]
sites/{wid}/photos          dataUrl, approved, byGuest
sites/{wid}/invites/{token} partyName, members[], eventIds[], responses{}, plusOne, answers, note
sites/{wid}/lookup/{hash}   { token }
slugs/{slug}                { wid }
```

## Project layout

```
src/
  lib/backend.js     localStorage + Firestore document store behind one API
  lib/api.js         wedding operations (create, guests→invites sync, RSVP, collaborators…)
  lib/stats.js       RSVP tallies, seating geometry, auto-seat
  lib/util.js        CSV, names/hashing, dates, image compression
  lib/defaults.js    themes, pages, checklist & budget templates
  pages/planner/     the planner (one file per section)
  pages/site/        the public wedding website and RSVP flow
firestore.rules      security rules
test/                Vitest suites; test/rules/ runs against the emulator
```

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE). You may use, copy, change and share
OpenVows for any noncommercial purpose: your own wedding, a friend's, study,
or a charity or school. You may not sell it, sell access to it, or use it to
run a paid service. For commercial use, ask the author for a separate licence.

Copies published before this licence was added were under the MIT licence;
those copies keep it.
