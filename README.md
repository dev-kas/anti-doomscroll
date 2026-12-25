# Anti-Doomscroll

**Disclaimer:** This code does NOT belong to me. It was written by an AI.

A Firefox extension that puts YouTube Shorts on a token bucket: watch up to
**5 Shorts per rolling 30-minute window**. The 6th one is blocked, and you stay
locked out until a **30-minute cooldown** runs out. There is no override
button — that is the point.

## How the bucket works

- `LIMIT = 5` distinct Shorts URLs per 30-minute sliding window.
- The 6th Short redirects the tab to a local "blocked" page with a live countdown.
- The block is persisted in `storage.local`, so restarting Firefox or deleting
  your history does NOT skip the cooldown. It only lifts after 30 minutes.
- Because the cooldown equals the window (30 min), the bucket is guaranteed to
  be empty again exactly when the block lifts.
- On install/startup the bucket is seeded from your real browsing history
  (URLs matching `https://www.youtube.com/shorts/*`, plus `m.youtube.com`).
- Counting covers the YouTube SPA: swiping to the next Short inside an already
  open page counts too, not just fresh page loads.

## Install (temporary — works on any Firefox)

1. Open `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on...**
3. Pick `manifest.json` from this folder (or from the unzipped `anti-doomscroll.zip`)

Temporary add-ons are removed when Firefox restarts, so just re-load it after
a restart (or use the permanent route below).

## Install (permanent — unsigned)

Release Firefox only runs signed extensions. For a permanent install use
Firefox Developer Edition, Nightly or ESR:

1. Go to `about:config` and set `xpinstall.signatures.required` to `false`
2. Open `about:addons` → gear icon → **Install Add-on From File...**
3. Choose `anti-doomscroll.zip`

## Files

| File | Purpose |
| --- | --- |
| `manifest.json` | Extension manifest (Manifest V2) |
| `background.js` | Bucket logic, enforcement gates, history seeding |
| `blocked.html` / `blocked.js` | The "you're blocked" page with a live countdown |
| `popup.html` / `popup.js` | Toolbar popup: usage dots, countdown, re-sync button |
| `icons/icon.svg` | Icon |

## Tuning

Edit the constants at the top of `background.js`:

- `LIMIT` (default 5) — shorts allowed per window
- `WINDOW_MS` (default 30 min) — rolling window size
- `COOLDOWN_MS` (default 30 min) — how long a block lasts

## How it enforces (3 gates)

1. **webRequest gate** — new page loads of `/shorts/*` are redirected to the
   blocked page once the bucket is full.
2. **tabs gate** — in-page swipes (SPA navigation, i.e. doomscrolling inside
   one page) are counted, and the tab is redirected when the limit is hit.
3. **history gate** — anything that lands in history is deduped into the
   bucket; install/startup seeds it from history.

## Notes and limits

- Everything stays local: no network calls, no analytics, state only in
  `browser.storage.local`.
- Shorts embedded on other sites are not blocked.
- If you disable the extension, counting pauses (there is no way around that).
- Want a blank page instead of the countdown page? Change `blockedPageUrl()` in
  `background.js` to return `"about:blank"`, or make the webRequest gate return
  `{ cancel: true }` for Firefox's own error page.
