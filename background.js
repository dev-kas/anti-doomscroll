"use strict";

/*
 * Anti-Doomscroll - background script
 *
 * The bucket model:
 *   - LIMIT distinct Shorts URLs are allowed per rolling WINDOW_MS window.
 *   - The 6th one triggers a hard block that lasts COOLDOWN_MS.
 *   - While blocked, every Shorts URL is redirected to blocked.html.
 *   - Because COOLDOWN_MS === WINDOW_MS, the bucket is guaranteed to be
 *     empty again exactly when the cooldown ends.
 *   - The blocked state and the bucket are persisted in storage.local,
 *     so restarting Firefox or clearing history does NOT skip the cooldown.
 *   - On install/startup the bucket is seeded from real browsing history.
 */

// ---------------- Tunables ----------------

const LIMIT = 5;                       // shorts allowed per window
const WINDOW_MS = 30 * 60 * 1000;      // rolling window (the bucket)
const COOLDOWN_MS = 30 * 60 * 1000;    // how long a block lasts

const SHORTS_RE = /^https?:\/\/(www\.|m\.)?youtube\.com\/shorts\/[^/?#]+/i;
const SHORTS_URL_PATTERNS = [
  "*://www.youtube.com/shorts/*",
  "*://m.youtube.com/shorts/*",
];
const ALARM = "antidoomscroll-tick";

// ---------------- State ----------------

let bucket = [];        // [{ url, time }] unique shorts watched inside the current window
let blockedUntil = 0;   // timestamp until which shorts are hard-blocked
let ready = false;

function now() {
  return Date.now();
}

function persist() {
  browser.storage.local.set({ bucket, blockedUntil }).catch(() => {});
}

function pruneBucket() {
  const t = now();
  const before = bucket.length;
  bucket = bucket.filter((e) => e && typeof e.time === "number" && t - e.time < WINDOW_MS);
  if (bucket.length !== before) persist();
}

function isBlocked() {
  return blockedUntil > 0 && now() < blockedUntil;
}

function blockedPageUrl() {
  return browser.runtime.getURL("blocked.html");
}

function triggerBlock() {
  if (!isBlocked()) {
    blockedUntil = now() + COOLDOWN_MS;
    persist();
  }
  sweepShortsTabs();
}

// Redirect every tab that is currently sitting on a Shorts page.
function sweepShortsTabs() {
  browser.tabs
    .query({ url: SHORTS_URL_PATTERNS })
    .then((tabs) => {
      for (const tab of tabs) {
        browser.tabs.update(tab.id, { url: blockedPageUrl() }).catch(() => {});
      }
    })
    .catch(() => {});
}

// Count one short (deduped by URL) and block if it pushes us over the limit.
function rememberShort(url, time) {
  pruneBucket();
  if (bucket.some((e) => e.url === url)) return;
  bucket.push({ url, time });
  persist();
  if (bucket.length > LIMIT) triggerBlock();
}

// ---------------- Gate 1: fresh page loads ----------------

browser.webRequest.onBeforeRequest.addListener(
  (details) => {
    if (!ready) return {};
    if (details.type !== "main_frame") return {};
    pruneBucket();
    if (isBlocked() || bucket.length >= LIMIT) {
      triggerBlock();
      return { redirectUrl: blockedPageUrl() };
    }
    return {}; // allowed; the URL gets counted when it lands (tabs/history events)
  },
  { urls: SHORTS_URL_PATTERNS },
  ["blocking"]
);

// ---------------- Gate 2: in-page swipes (Shorts is a SPA) ----------------

browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (!ready) return;
  const url = changeInfo.url;
  if (!url || !SHORTS_RE.test(url)) return;
  if (isBlocked()) {
    browser.tabs.update(tabId, { url: blockedPageUrl() }).catch(() => {});
    return;
  }
  rememberShort(url, now());
});

// ---------------- Gate 3: history fallback ----------------

browser.history.onVisited.addListener((page) => {
  if (!ready) return;
  if (!page.url || !SHORTS_RE.test(page.url)) return;
  if (isBlocked()) return;
  rememberShort(page.url, page.lastVisitTime || now());
});

// ---------------- Cooldown / window upkeep ----------------

browser.alarms.create(ALARM, { periodInMinutes: 1 });

browser.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM) return;
  pruneBucket();
  if (blockedUntil > 0 && now() >= blockedUntil) {
    blockedUntil = 0;
    pruneBucket(); // the whole window has aged out by now
    persist();
  }
});

// ---------------- Seeding from real history ----------------

async function seedFromHistory() {
  const t = now();
  let items = [];
  try {
    items = await browser.history.search({
      text: "youtube.com/shorts/",
      startTime: t - WINDOW_MS,
      maxResults: 2000,
    });
  } catch (e) {
    return;
  }
  for (const item of items) {
    if (!item.url || !SHORTS_RE.test(item.url)) continue;
    const time = item.lastVisitTime || t;
    if (t - time >= WINDOW_MS) continue;
    if (!bucket.some((e) => e.url === item.url)) {
      bucket.push({ url: item.url, time });
    }
  }
  pruneBucket();
  persist();
}

async function init() {
  const data = await browser.storage.local
    .get({ bucket: [], blockedUntil: 0 })
    .catch(() => ({ bucket: [], blockedUntil: 0 }));
  bucket = Array.isArray(data.bucket)
    ? data.bucket.filter((e) => e && e.url && typeof e.time === "number")
    : [];
  blockedUntil = Number(data.blockedUntil) || 0;
  pruneBucket();
  ready = true;
  await seedFromHistory();
}

init();
browser.runtime.onInstalled.addListener(() => {
  init();
});

// ---------------- Messaging (popup / blocked page) ----------------

function statusPayload() {
  pruneBucket();
  const t = now();
  const entries = [...bucket]
    .sort((a, b) => a.time - b.time)
    .map((e) => ({ url: e.url, freesInMs: Math.max(0, e.time + WINDOW_MS - t) }));
  return {
    limit: LIMIT,
    windowMs: WINDOW_MS,
    cooldownMs: COOLDOWN_MS,
    blockedUntil,
    blocked: isBlocked(),
    used: bucket.length,
    entries,
  };
}

browser.runtime.onMessage.addListener((msg) => {
  if (!msg || !ready) return undefined;
  if (msg.type === "getStatus") return Promise.resolve(statusPayload());
  if (msg.type === "resync") return seedFromHistory().then(() => statusPayload());
  return undefined;
});
