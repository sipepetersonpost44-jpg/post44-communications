# The Orderly Room: American Legion Sipe-Peterson Post 44 communications workspace

Post 44's workspace for turning Teamup events into the weekly member email ("This Week at Post 44"), daily Facebook posts, event graphics and OptiSigns screens. Powered by The Sensible Plan.

Layout: the workspace is in `site/` (`index.html`, `styles.css`, `app.js`, `assets/`); server functions are in `netlify/functions/` with shared code in `netlify/lib/`. No build step, no npm packages, no paid services.

## Server (Netlify Functions)

| Endpoint | What it does | Never does |
|---|---|---|
| `GET /api/teamup-sync` | Reads Post 44's Teamup iCalendar feed on the server and returns it to the workspace, which updates events by Teamup ID (no duplicates) | Write to Teamup; reveal the feed address |
| `GET/POST /api/store` | Shared workspace data in the Comms Queue Sheet (a `Workspace` tab it adds), plus Facebook rows on the `Queue` tab the Make publisher reads | Overwrite a record someone else changed first; mark anything Published; store pictures or the workspace key |
| `POST /api/handoff` | Passes an **approved** item (named approver) to the matching Make webhook, with only whitelisted fields | Send or schedule email, post directly to Facebook, pass internal notes. In test mode (default) it sends nothing at all |

Settings (Netlify › Project configuration › Environment variables). Set them there, never in code or chat:

| Variable | Needed for | Notes |
|---|---|---|
| `WORKSPACE_KEY` | Everything | A long random phrase (16+ characters). Officers enter it once per browser under Post Setup. Without it the server refuses all requests. |
| `TEAMUP_ICS_FEED_URL` | Teamup sync | The **read-only** iCalendar feed link from Teamup (Preferences › iCalendar feeds). Must be https on teamup.com. |
| `HANDOFF_MODE` | Hand-offs | Leave unset for test mode. Set to `live` only after the Make webhooks are approved and tested. |
| `MAKE_API_KEY` | Hand-offs (live) | The key in the Make webhook keychain; sent as `x-make-apikey`. |
| `MAKE_WEBHOOK_EMAIL`, `MAKE_WEBHOOK_FACEBOOK`, `MAKE_WEBHOOK_DRIVE` | Hand-offs (live) | Make webhook addresses (must be `https://hook.<zone>.make.com/...`). |
| `APPS_SCRIPT_URL` | Shared storage | The web-app link of the connector script inside the Comms Queue Sheet (`https://script.google.com/macros/s/.../exec`). |
| `APPS_SCRIPT_SECRET` | Shared storage | A long phrase (16+ characters); the same value goes in the script's **Script properties** as `SECRET`. |
| `COMMS_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_KEY` | Shared storage (alternative) | Only if a Google Cloud service account is used instead of the script. Post 44's Google Cloud organisation blocks key creation, so the script route is the one in use. |

OptiSigns upload is defined but switched off until a test playlist exists and it has been tested.

The workspace still works without the server: it shows "Not connected" and the manual Teamup file import remains.

**Deploying:** functions deploy only from Git (continuous deployment) or the Netlify CLI. Drag-and-drop deploys publish the pages but not the functions. Connect the Post 44 GitHub repository to the Post 44 Netlify account; every branch and pull request then gets its own preview link.

## How it fits together

| Job | Tool | What the workspace does |
|---|---|---|
| Event facts (title, date, time, place, description, repeats) | **Teamup** (the source) | Imports a Teamup **.ics** export. Re-importing updates events by Teamup's event ID and never creates copies. Teamup facts are read-only here. |
| Weekly member email | **Constant Contact** | Builds "This Week at Post 44" as Custom Code HTML. Constant Contact adds the unsubscribe link and address. |
| Daily posts | **Facebook** | Drafts one post per day from the events; volunteers edit, copy and post. |
| Graphics | Facebook / Teamup | 1080×1080 square post, 1920×1005 Facebook event cover, 1200×675 Teamup event image. |
| Screens | **OptiSigns** | 1920×1080 PNG slides to upload to OptiSigns. |

Nothing is sent, posted or uploaded automatically. A person reviews and publishes every item.

### Events added here first
If an event isn't in Teamup yet, it can be added here and downloaded as a Teamup CSV (Settings › Import Events in Teamup). Once downloaded it's marked "sent", so it can't be sent twice. The next Teamup import matches it by title and date and links it to the Teamup event rather than adding a copy.

### Cancellations
- Cancelled in Teamup (status Cancelled) → shown as cancelled everywhere.
- Cancelled here → whole event, or single dates of a repeating event. The email shows "CANCELLED", Facebook gives a "Please note" line and signage shows a Cancelled slide. Also remove the date in Teamup.
- Events that disappear from a later Teamup file are flagged "Not in latest Teamup file", never silently deleted.

### Privacy
Internal notes are never included in the email, the Facebook drafts, the Teamup file, the graphics or the slides. The Sensible Plan credit appears only in the workspace footer, never in member-facing outputs.

## Shared storage (Post 44 Comms Queue Sheet)

- Workspace data is shared through the Sheet: settings, events (without picture files), Facebook drafts, email reviews. One row per item on a `Workspace` tab, with who changed it and when.
- If two people change the same item, the first save wins and the second person is told; nothing is silently overwritten.
- Facebook approvals write to the existing `Queue` tab in the same format the Make Drafter uses (`FBDAY-YYYY-MM-DD`), so there are never two rows for one day. The workspace can set Needs review, APPROVED - FACEBOOK or Skip, never Published.
- Approved pictures can be linked to a private Post-owned Drive folder using the Apps Script connector. Local-only pictures stay in the browser.
- Anyone who can open the Sheet can read internal notes on the `Workspace` tab. Share it only with officers.

Connecting the Sheet (about 5 minutes, signed in as the Post's Google account; no Google Cloud needed):
1. Open the Comms Queue Sheet (the TEST copy for previews) → **Extensions › Apps Script**.
2. Delete what's in the editor, paste the contents of `apps-script/Code.gs`, and click **Save**.
3. **Project Settings** (gear) › **Script properties** › Add: `SECRET` = a long phrase, and `SHEET_ID` = the intended spreadsheet's ID. Put the same phrase in Netlify as `APPS_SCRIPT_SECRET`.
4. **Deploy › New deployment** › type **Web app** › Execute as **Me** › Who has access **Anyone** › **Deploy**, and allow access when Google asks.
5. Copy the **Web app URL** into Netlify as `APPS_SCRIPT_URL`.

"Anyone" means anyone can reach the link, but the script refuses every request without the secret, can only touch the Sheet it lives in, and never deletes tabs or rows.

## Brand
- Primary American Legion brand mark (`assets/american-legion-brandmark.png`, TAL-brand-primary-RGB as supplied, unchanged), locked up with "Sipe-Peterson / Post 44" following the Legion sub-branding guidelines (mark, thin rule, two-line label).
- Legion Blue `#1B3D6D`, Legion Red `#D72131`.
- "The Heart of Old Town Scottsdale": Roboto (bold) with Great Vibes script for "Heart". Both are free, open-licence fonts, self-hosted in `assets/fonts`, chosen as the closest free match to the Post 44 badge lettering.
- "Best Damn Post in the West" on This Week, the email footer and the workspace footer.
- Icons: Lucide (ISC licence), `assets/icons/lucide-sprite.svg`.
- In emails the brand mark appears only once its web address is added under Post Setup (upload it to Constant Contact's Library and copy the image link). Until then the email uses "American Legion" in text.

## Where the data lives

| Data | Where | Shared? |
|---|---|---|
| Event facts (title, date, time, place, repeats) | Teamup | Yes: Teamup is the source |
| Workspace data: settings, channels, cancellations marked here, internal notes, Facebook drafts, email reviews | Comms Queue Sheet, `Workspace` tab (when `APPS_SCRIPT_URL` and `APPS_SCRIPT_SECRET` are set) | Yes, for everyone with the workspace key |
| Facebook approvals | Comms Queue Sheet, `Queue` tab | Yes, and read by the Make publisher |
| Pictures added to events | Dedicated Post-owned Drive folder when linked; otherwise browser | Shared only when linked |
| Workspace key, your name, sync bookkeeping | That browser only | No, and never in backups |

Without the Sheet settings, the workspace falls back to storing everything in that browser, and Post Setup says so. Backups (Post Setup › Save a Backup) still work in both modes and include internal notes, so keep them private. The Sheet's own version history (File › Version history) is the backup for shared data.

## Deploying
Preview first: push to a branch or open a pull request in the Post 44 GitHub repository; Netlify builds a deploy preview with its own link. Merge to the main branch only after approval. (For a pages-only look without the server, `site/` can still be dragged onto https://app.netlify.com/drop.)

## Rollback

- **Before merging:** close pull request #1 or leave it unmerged; the live site is unaffected.
- **After merging:** in Netlify, Deploys › pick the previous production deploy › Publish deploy (instant). Or revert the merge commit on GitHub, which redeploys `main`.
- **Settings only, no redeploy needed:** set `APPS_SCRIPT_URL` to `off` to stop shared storage (each browser falls back to its own copy; nothing in the Sheet is deleted); leave `HANDOFF_MODE` unset to keep hand-offs in test mode; remove `WORKSPACE_KEY` to make the server refuse everything.
- **Script:** in the Sheet, Extensions › Apps Script › Deploy › Manage deployments › Archive stops the connector immediately.
- **Data:** older saved data upgrades automatically and without loss; older versions ignore the new fields.

## Easy mode for volunteers (Today page)

Volunteers open the site and land on **Today**: tomorrow's Facebook post, this week's email and the screens, each with one big button and a plain status (To do, Approved, Done). Nothing pops up, messages stay until dismissed, and approvals can be undone.

- **Help contact:** Officer tools › Post Setup › "Who volunteers text for help" and "Their mobile number". If something isn't connected, Today says "Please text Lisa" with a tap-to-text number. Technical details only appear in Officer tools.
- **Setting up a volunteer:** Officer tools › "Set up a volunteer's computer or phone" makes a personal link holding the workspace key and their name. Opening it once sets up that device and removes the link from the address bar. Treat links like house keys; if one leaks, change `WORKSPACE_KEY` and send new links.
- Graphics is in the main menu for everyone. Teamup, Screens, Post Setup and backups are under **Officer tools**.
## Editorial safeguards and shared artwork

- Monday–Sunday newsletter periods, a featured event and two upcoming save-the-date selections are saved per week. Changes invalidate the approved email.
- TeamUp remains the source of event facts. Use the public title and copy overrides and audience classification for promotion; clearly internal setup, staff and appointment entries are automatically excluded. Unknown events require classification. Member-only entries may appear in the email but are excluded from public channels.
- Keep `WORKSPACE_KEY` as the admin credential. In Netlify configure distinct, high-entropy `WORKSPACE_EDITOR_KEY` and `WORKSPACE_REVIEWER_KEY` values before sharing with volunteers. Editors maintain content and submit; reviewers approve and hand off; admin manages settings. These are shared role credentials, not individual identities; names are self-reported. Rotate shared keys when access changes.
- To enable shared artwork, create a private Post-owned Drive folder. Update the existing Apps Script using this repository's `apps-script/Code.gs`, add script property `DRIVE_FOLDER_ID` with the folder ID and `SHEET_ID` with the intended Comms Queue spreadsheet ID (the TEST spreadsheet for previews), and deploy a new version of the existing web-app deployment. The Post's owner must authorize the Drive scope. The API lists only images in that folder, serves them only to authorized role holders, and never grants public sharing. Use the picker to select existing artwork, confirm permission and save the event. For email, use a separately approved publicly hosted Constant Contact library image URL.
- A deploy preview is always test-only: it cannot write publish-ready queue statuses or invoke external handoffs, even if `HANDOFF_MODE=live`. Production live handoffs also require explicit configuration and reviewer/admin approval. Keep live handoffs disabled until tested separately.
- Run policy/authorization regression tests with `node --test tests/editorial.test.mjs`.

## Going live checklist (combined version)

1. Real Comms Queue Sheet: paste `apps-script/Code.gs`, set Script property `SECRET` (new phrase); `SHEET_ID` is optional when the script is attached to that Sheet. Deploy as a web app (Execute as Me, Anyone).
2. Netlify › Keys and secrets, **Live app** values: `APPS_SCRIPT_URL` (the /exec link), `APPS_SCRIPT_SECRET` (that phrase).
3. Approvals and email hand-offs only reach the Sheet and Make on the live site **and** when `HANDOFF_MODE` = `live` there. Previews never queue or send anything.
4. Optional: `WORKSPACE_EDITOR_KEY` and `WORKSPACE_REVIEWER_KEY` (16+ characters) for people who should edit or approve but not change settings. `WORKSPACE_KEY` stays the officer key.
5. Optional: `DRIVE_FOLDER_ID` Script property for the shared pictures folder.

Rollback: Netlify › Deploys › pick the previous published deploy › Publish deploy, or revert the merge commit on `main`. Tag `pre-combine-simple-today` marks The Orderly Room before the two lines of work were combined.
