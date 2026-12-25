"use strict";

let status = null;

const stateEl = document.getElementById("state");
const labelEl = stateEl.querySelector(".label");
const timerEl = stateEl.querySelector(".timer");
const dotsEl = document.getElementById("dots");
const subEl = document.getElementById("sub");
const entriesEl = document.getElementById("entries");
const emptyEl = document.getElementById("empty");

function formatMs(ms) {
  if (ms <= 0) return "0:00";
  const total = Math.ceil(ms / 1000);
  return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
}

function shortLabel(url) {
  try {
    const u = new URL(url);
    const id = (u.pathname.split("/")[2] || "").slice(0, 14);
    return "/shorts/" + id;
  } catch (e) {
    return url.slice(0, 24);
  }
}

function render() {
  if (!status) return;
  const t = Date.now();
  stateEl.className = "state " + (status.blocked ? "blocked" : "ok");

  if (status.blocked) {
    labelEl.textContent = "Blocked";
    timerEl.textContent = "unblocks in " + formatMs(status.blockedUntil - t);
  } else {
    labelEl.textContent = "Active";
    timerEl.textContent = "";
  }

  dotsEl.innerHTML = "";
  for (let i = 0; i < status.limit; i++) {
    const dot = document.createElement("span");
    dot.className = "dot" + (i < status.used ? " used" : "");
    dotsEl.appendChild(dot);
  }

  if (status.blocked) {
    subEl.textContent =
      "Limit is " + status.limit + " Shorts per " +
      Math.round(status.windowMs / 60000) + " min. The bucket only refills by waiting.";
  } else if (status.entries.length) {
    subEl.textContent = "Next slot frees in " + formatMs(status.entries[0].freesInMs);
  } else {
    subEl.textContent = "Bucket is empty. You have " + status.limit + " Shorts.";
  }

  entriesEl.innerHTML = "";
  const rows = [...status.entries].reverse();
  emptyEl.style.display = rows.length ? "none" : "block";
  for (const e of rows) {
    const li = document.createElement("li");
    const u = document.createElement("span");
    u.className = "u";
    u.textContent = shortLabel(e.url);
    const tm = document.createElement("span");
    tm.className = "t";
    tm.textContent = formatMs(e.freesInMs);
    li.appendChild(u);
    li.appendChild(tm);
    entriesEl.appendChild(li);
  }
}

async function refresh() {
  try {
    status = await browser.runtime.sendMessage({ type: "getStatus" });
    render();
  } catch (e) {
    labelEl.textContent = "Error";
  }
}

document.getElementById("resync").addEventListener("click", async () => {
  try {
    status = await browser.runtime.sendMessage({ type: "resync" });
    render();
  } catch (e) {
    /* background unavailable */
  }
});

refresh();
setInterval(refresh, 1000);
