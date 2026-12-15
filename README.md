<div align="center">

<a href="https://openvows.web.app"><img src="docs/images/banner.png" alt="OpenVows: the free wedding website and planner you can host yourself" width="100%"></a>

# OpenVows

### Free wedding website builder and wedding planner you can host yourself

Wedding website · online RSVPs · guest list · drag-and-drop seating chart · gift registry · checklist · budget · vendors · AI copilot

[![Live demo](https://img.shields.io/badge/Live%20demo-openvows.web.app-b07d62?style=for-the-badge&logo=firebase&logoColor=white)](https://openvows.web.app)
[![Deploy](https://img.shields.io/github/actions/workflow/status/AsithaIndrajith/openvows/deploy.yml?branch=main&style=for-the-badge&label=deploy)](https://github.com/AsithaIndrajith/openvows/actions/workflows/deploy.yml)
[![License: PolyForm Noncommercial](https://img.shields.io/badge/license-PolyForm%20NC%201.0-7a5c4f?style=for-the-badge)](LICENSE)

![React](https://img.shields.io/badge/React%2019-20232a?logo=react&logoColor=61dafb)
![Vite](https://img.shields.io/badge/Vite-646cff?logo=vite&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Auth%20%7C%20Firestore%20%7C%20Hosting-ffca28?logo=firebase&logoColor=black)
![Free Spark plan](https://img.shields.io/badge/hosting%20cost-%240%20on%20Spark-5c7a5a)
![Tests](https://img.shields.io/badge/tests-Vitest-6e9f18?logo=vitest&logoColor=white)

**[Try it live](https://openvows.web.app)** · [Features](#features) · [Screenshots](#screenshots) · [Quick start](#quick-start) · [Deploy your own](#deploy-your-own-copy) · [For planners](#for-wedding-planners-and-organisers)

</div>

---

## Why OpenVows?

Many wedding website platforms lock the useful parts (seating charts, custom
domains, collaborators, no ads) behind a paywall, and keep your guests' data on
their servers. **OpenVows gives you every feature for free, on your own
Firebase project.**

- 💍 **Everything in one place:** the public wedding website, RSVPs, guest list,
  seating chart, registry, checklist, budget and vendors share one database, so
  an RSVP updates your meal counts and seating instantly.
- 🆓 **$0 to run:** built for Firebase's free Spark plan. No servers, no
  Cloud Functions, no paid storage.
- 🔒 **Your data, your project:** guest emails, phone numbers and addresses
  stay in your Firestore, behind [tested security rules](#security-model).
  Guests never need an account.
- 🤝 **Plan together:** invite your partner, family or a planner as an owner,
  editor or viewer with one link.
- 🤖 **AI copilot:** type "seat everyone and keep families together" or
  "add my cousin Nimal and his wife" and it does it.
- 📱 **Works on a phone:** tap-to-seat, mobile RSVP, a responsive site with 8 themes.
- 🧪 **Easy to hack on:** plain React + Vite, one document-store API, and a
  local mode that runs with no setup at all.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/images/overview.png" alt="Wedding planner dashboard with countdown, RSVP totals, checklist and budget"><br><sub><b>Planner overview:</b> countdown, RSVP totals, seating progress, next tasks and budget.</sub></td>
    <td width="50%"><img src="docs/images/seating.png" alt="Drag-and-drop wedding seating chart with round tables"><br><sub><b>Seating chart:</b> drag tables and guests, auto-seat households, print escort cards.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/website.png" alt="Wedding website builder with themes and live preview"><br><sub><b>Website builder:</b> 8 themes, colours, fonts, pages and a live desktop/phone preview.</sub></td>
    <td><img src="docs/images/site.png" alt="Published wedding website home page"><br><sub><b>Your wedding website:</b> at <code>/w/your-names</code>, with an optional password.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/guests.png" alt="Wedding guest list grouped by household with RSVP status and meal choice"><br><sub><b>Guest list:</b> households, sides, tags, meals, tables, CSV import and export.</sub></td>
    <td><img src="docs/images/rsvp.png" alt="RSVP tracker with per-event attendance and meal counts"><br><sub><b>RSVPs:</b> per-event replies, meal counts, custom questions and open RSVPs.</sub></td>
  </tr>
</table>

<p align="center"><img src="docs/images/mobile.png" alt="Mobile wedding website and RSVP form" width="520"><br><sub><b>On guests' phones:</b> the website and the "find your invitation" RSVP flow.</sub></p>

<sub>Screenshots show a fictional sample wedding.</sub>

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

**For guests:** no account needed. The website, RSVP, registry claiming and
photo sharing all work from a link.

## Quick start

Try it in under a minute, with no Firebase project and no keys:

```bash
git clone https://github.com/AsithaIndrajith/openvows.git
cd openvows
npm install
npm run dev        # http://localhost:5173
```

With no Firebase settings, OpenVows runs in **local mode**: every feature
works, saved in this browser's `localStorage`. Open the guest site in another
tab to try RSVPs; tabs stay in sync. Collaborators need Firebase (they're on
other computers).

| Command | |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Production build into `dist/` |
| `npm test` | Unit, API and UI tests (Vitest + Testing Library, against the local backend) |
| `npm run test:rules` | Firestore security-rule tests in the emulator (needs Java 11+) |
| `npm run deploy` | Build and deploy hosting + Firestore rules |

## Deploy your own copy

You need a Google account and about 10 minutes. Everything fits in Firebase's free Spark plan.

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

## AI copilot

Every planner page has a **Copilot** button. Tell it what you want in plain words
("add my cousin Nimal Perera and his wife Dilini", "move the reception to 7pm",
"switch the site to the Midnight theme and publish it", "seat everyone") and it
makes the change in the app for you, using the same code paths as the UI.

<details>
<summary><b>Setup, limits and safety</b></summary>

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

</details>

## For wedding planners and organisers

OpenVows handles many weddings per account, so you can run several couples
from one login:

- **One planner, many weddings:** switch between weddings from your list; each
  has its own guest list, site and seating chart.
- **Work with the couple:** invite them as editors or viewers, transfer
  ownership when you hand over, and reset the invite link at any time.
- **Day-of tools:** printable seating lists, escort cards, meal counts per
  table, and CSV exports for caterers and venues.
- **Bulk entry:** CSV import for guest lists, or tell the copilot what to add.

> **Using it in a business?** The licence allows free use for noncommercial
> purposes only. If you're a planner, venue or agency and want to use OpenVows
> for paying clients or offer it as a service,
> [open an issue](https://github.com/AsithaIndrajith/openvows/issues) to ask about a commercial licence.

## For developers

**Stack:** React 19 + Vite, React Router, Firebase (Google Auth, Firestore,
Hosting), Vitest + Testing Library, and the Firestore emulator for rules tests.

**Architecture in one paragraph:** every read and write goes through a small
document-store API (`src/lib/backend.js`) with two implementations, Firestore
and `localStorage`, so the whole app (and its tests) run without a network.
Wedding logic lives in `src/lib/api.js`; private data sits under
`weddings/{wid}` and the public site under `sites/{wid}`, and the security rules
keep the two apart. The AI copilot calls the same functions through tool
definitions in `src/lib/copilot/tools.js`.

<details>
<summary><b>Project layout</b></summary>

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

</details>

<details>
<summary><b>Data model</b></summary>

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

</details>

## Security model

All access control lives in [`firestore.rules`](firestore.rules):

- **Weddings** (`weddings/{wid}` and everything under it: guest list, budget,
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

## Contributing

Issues and pull requests are welcome: bug reports, new website themes,
translations, invitation templates, accessibility fixes.

1. Fork the repo and create a branch.
2. `npm install && npm test` (and `npm run test:rules` if you touch `firestore.rules`).
3. Open a pull request describing what changed and why.

If OpenVows helps you plan your wedding, please **⭐ star the repo** so other
couples and developers can find it.

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE). You may use, copy, change and share
OpenVows for any noncommercial purpose: your own wedding, a friend's, study,
or a charity or school. You may not sell it, sell access to it, or use it to
run a paid service. For commercial use, ask the author for a separate licence.

Copies published before this licence was added were under the MIT licence;
those copies keep it.
