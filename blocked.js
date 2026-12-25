"use strict";

const countdownEl = document.getElementById("countdown");
const reasonEl = document.getElementById("reason");
const hintEl = document.getElementById("hint");

function formatMs(ms) {
  if (ms <= 0) return "0:00";
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m + ":" + String(s).padStart(2, "0");
}

let blockedUntil = 0;

function tick() {
  const remaining = blockedUntil - Date.now();
  if (remaining > 0) {
    countdownEl.textContent = formatMs(remaining);
    return;
  }
  countdownEl.textContent = "Unblocked";
  countdownEl.classList.add("done");
  reasonEl.textContent = "Cooldown finished. Your Shorts bucket is empty again.";
  hintEl.textContent = "Close this tab and go be free. Or just don't come back.";
}

browser.runtime
  .sendMessage({ type: "getStatus" })
  .then((status) => {
    if (status && status.blocked) {
      reasonEl.textContent =
        "You've watched " + status.limit + " Shorts in the last " +
        Math.round(status.windowMs / 60000) + " minutes. That's the limit.";
      blockedUntil = status.blockedUntil || 0;
    } else {
      reasonEl.textContent = "You're not blocked right now.";
      blockedUntil = 0;
    }
    tick();
  })
  .catch(() => {
    tick();
  });

setInterval(tick, 1000);
