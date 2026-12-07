# OpenVows — plan

An open-source, free-for-everyone wedding planning platform inspired by the
feature set of all-in-one wedding sites (website, guest list, RSVP, seating,
registry, etc.). Every "premium" feature is free. Original name, design and
copy — no third-party branding or assets.

Stack: React 19 + Vite + React Router, Firebase (Google Auth, Firestore,
Hosting) on the free Spark plan. No Cloud Functions and no Cloud Storage
(both need the paid Blaze plan now), so:

- Photos are resized/compressed in the browser and stored as data URLs in
  their own Firestore documents (< 900 KB each).
- Email is sent via the planner's own mail client (`mailto:` with BCC) plus
  copy / CSV export, instead of a mail server.

When Firebase isn't configured, the app runs fully on `localStorage` (same
API), which is how it is developed and tested locally — same pattern as Tabby.

## Features

Planner (signed in):
1. **Dashboard** — countdown, RSVP stats, checklist progress, budget summary.
2. **Website designer** — 8 themes, colours, fonts, cover photo; pages:
   Home, Our Story, Schedule, Travel & Stay, Wedding Party, Registry, Photos,
   Q&A, RSVP. Toggle/reorder pages, edit content, live preview, custom URL
   slug, optional password, publish/unpublish.
3. **Events** — ceremony, reception, etc. with time, venue, address, dress
   code, map link, and which guests are invited.
4. **Guest list** — parties/households, tags, side, contact & address,
   plus-ones, children, CSV import/export, search & filters.
5. **RSVP** — per-event attendance, meal choices, custom questions, deadline;
   personal RSVP links per party, "find your invitation" by full name,
   live tracking, manual overrides.
6. **Seating chart** — drag tables on a floor plan (round / rectangular /
   long), seat counts, drag-and-drop or tap-to-seat guests, auto-seat parties,
   meal counts per table, printable seating list and escort cards.
7. **Registry** — gifts with links/prices/quantity, cash funds with goals,
   external registry links; guests claim gifts / record contributions.
8. **Photos** — couple's album + optional guest uploads with approval.
9. **Invitations & save-the-dates** — card designer (templates, text, colours),
   download PNG / print.
10. **Messages** — compose to filtered guest groups via mailto/BCC, copy emails.
11. **Checklist** — pre-filled timeline of planning tasks, custom tasks.
12. **Budget** — categories, estimated vs actual, paid status.
13. **Vendors** — contacts, deposits, notes.
14. **Collaborators** — invite link (like Tabby's share link) with roles
    (owner / editor / viewer); owner can change roles and remove people.
15. **Settings** — names, date, slug, password, publish, delete wedding.

Guests (public, no account): `/w/:slug` — the wedding site, RSVP flow,
registry claiming, guest photo upload.

## Data model (Firestore)

```
weddings/{wid}            private: ownerUid, members[], roles{uid:role},
                          memberInfo{uid:{name,email,photo}}, inviteCode,
                          coupleNames, date, slug, budgetTotal, rsvpSettings
weddings/{wid}/guests     private guest records (partyId, tableId, seat, …)
weddings/{wid}/parties    households: name, inviteToken, eventIds
weddings/{wid}/tables     seating tables (shape, seats, x, y, rotation)
weddings/{wid}/tasks      checklist
weddings/{wid}/budget     budget lines
weddings/{wid}/vendors    vendors
weddings/{wid}/messages   sent-message log
weddings/{wid}/rsvps      open RSVP submissions (public create-only)
weddings/{wid}/cards      invitation designs

sites/{wid}               public when published: theme, pages, content,
                          events[], names, date
sites/{wid}/registry      gifts & funds (public read; guests may only touch
                          claim fields)
sites/{wid}/photos        album (public read; guest create when allowed)
sites/{wid}/invites/{token}  per-party RSVP doc (get-only, no list)
sites/{wid}/lookup/{hash}    sha256(name) → token (get-only)
slugs/{slug}              → { wid }
joinCodes/{code}          → { wid } (collaborator invite link)
```

## Collaborators

Mirrors Tabby: the owner shares a link `/join/:wid/:code`. Signed-in visitors
with the right code add themselves to `members` with the `editor` role (rules
check the code). Owner can rotate the code (kills old links), change roles,
and remove members. Viewers get read-only access.

## Testing

- Vitest + Testing Library against the localStorage backend: unit tests for
  CSV, RSVP stats, seating helpers, and app flows (create wedding, guests,
  RSVP via public site, seating, collaborators).
- Firestore rules tested against the emulator when Java is available.
- Manual run in the browser via `npm run dev`.

## Deploy

`firebase use --add` → `npm run deploy` (builds, deploys hosting + rules).
