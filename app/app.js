/* GuardAnvil App — 12 browser-local tools. (c) 2026 Tom Coady / GuardAnvil — All Rights Reserved. Proprietary. */
(function () {
"use strict";

/* ---------- helpers ---------- */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
const STORE = "guardanvil.app.";
try { for (const [o, n] of [["safepaste", "scrubcloak"], ["tokentrim", "promptcrimp"], ["burnguard", "fusebrake"], ["threadvault", "chatstrongbox"], ["snaplock", "pointlatch"], ["quorum", "benchgavel"], ["voiceprint", "voiceetch"], ["mcpdoctor", "probegauge"]]) { const ov = localStorage.getItem(STORE + o); if (ov != null && localStorage.getItem(STORE + n) == null) localStorage.setItem(STORE + n, ov); } } catch (e) {}
function load(k, d) { try { const v = localStorage.getItem(STORE + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
function save(k, v) { try { localStorage.setItem(STORE + k, JSON.stringify(v)); } catch (e) { toast("Storage full or blocked"); } }
let toastT;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 1800); }
function download(name, text, type) {
  const blob = new Blob([text], { type: (type || "text/plain") + ";charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  toast("Downloaded " + name);
}
async function copyText(text) { try { await navigator.clipboard.writeText(text); toast("Copied"); } catch (e) { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); toast("Copied"); } catch (x) { toast("Copy failed"); } ta.remove(); } }
function pad(n) { return String(n).padStart(2, "0"); }
function stamp(d) { d = d || new Date(); return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + pad(d.getHours()) + pad(d.getMinutes()); }
function fmtDate(d) { return d.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }
async function sha256Hex(data) {
  const buf = typeof data === "string" ? new TextEncoder().encode(data) : data;
  if (!(window.crypto && crypto.subtle)) throw new Error("Web Crypto unavailable (needs HTTPS)");
  const h = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const GUM = "https://ttbnco.gumroad.com/";
const ALL_ACCESS = "https://ttbnco.gumroad.com/l/guardanvil-all-access-annual";

/* ---------- tool registry ---------- */
const TOOLS = [
  { id: "pocketdesk", name: "PocketDesk", ic: "🎙️", desc: "1-tap voice-to-action: ramble → notes, calendar, reminders, bot queue", pack: "https://ttbnco.gumroad.com/l/pocketdesk", page: null },
  { id: "scrubcloak", name: "ScrubCloak", ic: "🛡️", desc: "Reversible PII & secret scrubber", pack: "https://ttbnco.gumroad.com/l/safepaste-core", page: "/scrubcloak/" },
  { id: "draftguard", name: "DraftGuard", ic: "✉️", desc: "Pre-send lint score for outgoing messages", pack: ALL_ACCESS, page: "/draftguard/" },
  { id: "promptcrimp", name: "PromptCrimp", ic: "✂️", desc: "Stage 1 of the Two-Stage Token Pipeline: token estimate, compressor & savings calculator", pack: ALL_ACCESS, page: "/promptcrimp/" },
  { id: "fusebrake", name: "FuseBrake", ic: "🔥", desc: "API spend & runaway-loop budget guard", pack: ALL_ACCESS, page: "/fusebrake/" },
  { id: "chatstrongbox", name: "ChatStrongbox", ic: "🗄️", desc: "Local snippet vault with search, tags & export", pack: "https://ttbnco.gumroad.com/l/threadvault-core", page: "/chatstrongbox/" },
  { id: "pointlatch", name: "PointLatch", ic: "🔒", desc: "SHA-256 proof-of-existence receipts", pack: ALL_ACCESS, page: "/pointlatch/" },
  { id: "fileguard", name: "FileGuard", ic: "🧹", desc: "Dedupe, trim & clean messy CSV/text/logs", pack: ALL_ACCESS, page: "/fileguard/" },
  { id: "syncguard", name: "SyncGuard", ic: "📏", desc: "One rule list → .cursorrules, CLAUDE.md, AGENTS.md, copilot", pack: ALL_ACCESS, page: "/syncguard/" },
  { id: "probegauge", name: "ProbeGauge", ic: "🩺", desc: "mcp.json validator, leak scanner & linter", pack: ALL_ACCESS, page: "/probegauge/" },
  { id: "voiceetch", name: "VoiceEtch", ic: "🗣️", desc: "Voice-profile calibration checklist & phrase templates", pack: "https://ttbnco.gumroad.com/l/tulsij", page: null },
  { id: "benchgavel", name: "BenchGavel", ic: "⚖️", desc: "3-bot boardroom debate → Chair verdict & memo", pack: "https://ttbnco.gumroad.com/l/quorum-core", page: "/benchgavel/" }
];

/* =========================================================
   PocketDesk — 1-Tap Voice-to-Action
   ========================================================= */
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
function parseWhen(text, now) {
  now = now || new Date();
  const t = text.toLowerCase();
  let date = null, time = null, vague = null;
  // time: "at 8", "8am", "8:30 pm", "2 pm", "noon", "midnight"
  let m = t.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/);
  if (m) { let h = +m[1] % 12; if (/p/.test(m[3])) h += 12; time = { h, mi: +(m[2] || 0) }; }
  if (!time && (m = t.match(/\b(\d{1,2}):(\d{2})\b/))) { time = { h: +m[1], mi: +m[2] }; }
  if (!time && (m = t.match(/\bat\s+(\d{1,2})\b(?!\s*(?:dollars|bucks|percent|%))/))) {
    let h = +m[1];
    if (h <= 7 || /evening|tonight|afternoon|dinner|lunch/.test(t)) h = h < 12 ? h + 12 : h; // "at 2" -> 2 PM
    time = { h, mi: 0 };
  }
  if (!time && /\bnoon\b/.test(t)) time = { h: 12, mi: 0 };
  if (!time && /\bmidnight\b/.test(t)) time = { h: 0, mi: 0 };
  // relative minutes/hours
  if ((m = t.match(/\bin\s+(\d+|an?|one|two|three|five|ten|fifteen|twenty|thirty|forty|forty-five)\s+(minutes?|mins?|hours?|hrs?)\b/))) {
    const words = { a: 1, an: 1, one: 1, two: 2, three: 3, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, "forty-five": 45 };
    const n = /^\d+$/.test(m[1]) ? +m[1] : words[m[1]];
    const d = new Date(now.getTime() + n * (/h/.test(m[2]) ? 3600000 : 60000));
    return { date: d, hasTime: true, relative: true };
  }
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (/\bday after tomorrow\b/.test(t)) date = new Date(base.getTime() + 2 * 86400000);
  else if (/\btomorrow\b/.test(t)) date = new Date(base.getTime() + 86400000);
  else if (/\b(today|tonight|this (morning|afternoon|evening))\b/.test(t)) date = new Date(base);
  if (!date && (m = t.match(/\b(next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/))) {
    const target = DAYS.indexOf(m[2]); let diff = (target - base.getDay() + 7) % 7; if (diff === 0) diff = 7;
    if (m[1] && diff < 7) diff += 0;
    date = new Date(base.getTime() + diff * 86400000);
  }
  if (!date && (m = t.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?\b/))) {
    date = new Date(base.getFullYear(), MONTHS.indexOf(m[1]), +m[2]); if (date < base) date.setFullYear(date.getFullYear() + 1);
  }
  if (!date && (m = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) {
    let y = m[3] ? +m[3] : base.getFullYear(); if (y < 100) y += 2000;
    date = new Date(y, +m[1] - 1, +m[2]);
  }
  if (!date && /\bnext week\b/.test(t)) { date = new Date(base.getTime() + ((8 - base.getDay()) % 7 || 7) * 86400000); vague = "next week"; }
  if (!date && !time) return null;
  if (!date) { date = new Date(base); if (time) { const cand = new Date(base); cand.setHours(time.h, time.mi); if (cand <= now) date = new Date(base.getTime() + 86400000); } }
  const hasTime = !!time;
  if (time) date.setHours(time.h, time.mi, 0, 0); else date.setHours(/tonight|evening/.test(t) ? 19 : 9, 0, 0, 0);
  return { date, hasTime, vague };
}
function splitClauses(text) {
  let s = text.replace(/\s+/g, " ").trim();
  s = s.replace(/[.!?;]+\s+/g, " | ").replace(/,\s*(and\s+|then\s+|also\s+)?/gi, " | ").replace(/\s+(and then|then|and also|also)\s+/gi, " | ");
  s = s.replace(/\s+and\s+(?=(remind|remember|log|block|schedule|book|set|add|call|email|send|buy|pay|order|text|check|note|todo|to-do|tell|ask|meeting|inspection|appointment)\b)/gi, " | ");
  return s.split("|").map((x) => x.replace(/^[\s.]+|[\s.]+$/g, "")).filter((x) => x.length > 1);
}
function classifyClause(c) {
  const t = c.toLowerCase();
  if (/\b(remind|reminder|alarm|wake me|don'?t forget|remember to|ping me)\b/.test(t)) return "reminder";
  if (/\b(block|schedule|meeting|appointment|inspection|calendar|book|call with|meet|lunch with|dinner with|visit|site visit|estimate with)\b/.test(t)) return "event";
  if (/\b(log|record|track|expense|spent|paid|invoice|send|email|draft|order|buy|research|follow up|follow-up|bot|agent|quote|generate|create|update|file)\b/.test(t)) return "bot";
  if (parseWhen(c)) return "event";
  return "note";
}
function parseRamble(text, now) {
  const out = { notes: [], events: [], reminders: [], bot: [] };
  splitClauses(text).forEach((c, i) => {
    const kind = classifyClause(c); const when = parseWhen(c, now);
    const item = { id: Date.now().toString(36) + i, text: c, when: when ? when.date.toISOString() : null, hasTime: when ? when.hasTime : false };
    if (kind === "reminder") out.reminders.push(item);
    else if (kind === "event") out.events.push(item);
    else if (kind === "bot") { item.action = (c.match(/^\w+/) || ["task"])[0].toLowerCase(); out.bot.push(item); }
    else out.notes.push(item);
  });
  return out;
}
function icsDate(d, utc) { return utc ? d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "") : d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "T" + pad(d.getHours()) + pad(d.getMinutes()) + "00"; }
function icsEsc(s) { return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n"); }
function buildICS(items, alarm) {
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//GuardAnvil//PocketDesk//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  items.forEach((it) => {
    const start = it.when ? new Date(it.when) : new Date(Date.now() + 86400000);
    const end = new Date(start.getTime() + 3600000);
    L.push("BEGIN:VEVENT", "UID:" + it.id + "@guardanvil-pocketdesk", "DTSTAMP:" + icsDate(new Date(), true),
      "DTSTART:" + icsDate(start), "DTEND:" + icsDate(end), "SUMMARY:" + icsEsc(it.text), "DESCRIPTION:Captured with GuardAnvil PocketDesk");
    if (alarm) L.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + icsEsc(it.text), "TRIGGER:-PT0M", "END:VALARM");
    L.push("END:VEVENT");
  });
  L.push("END:VCALENDAR");
  return L.join("\r\n") + "\r\n";
}
function notesMarkdown(list, transcript) {
  return "# PocketDesk Notes — " + new Date().toLocaleString() + "\n\n" + (list.length ? list.map((n) => "- " + n.text).join("\n") : "_(no notes)_") +
    (transcript ? "\n\n## Original capture\n\n> " + transcript.replace(/\n/g, " ") + "\n" : "");
}
function PocketDesk(root) {
  const st = load("pocketdesk", { transcript: "", result: null });
  root.innerHTML = `<div class="tabs pdmodes" id="pdModes" role="tablist"><button data-pdmode="walkie" role="tab">📻 Walkie Mode (Hold-to-Talk)</button><button data-pdmode="standard" role="tab">🎙️ Standard Capture</button></div>
  <div id="pdWalkie"></div>
  <div id="pdStandard"><div class="card">
    <h2>🎙️ PocketDesk <span class="pill">1-Tap Voice-to-Action</span></h2>
    <p class="sub">Tap the mic (or type) and ramble. PocketDesk splits it into notes, calendar events, reminders and a bot action queue — all on this device. Records only while you tap; nothing is stored in the background. For your own dictation only.</p>
    <button id="emMic" class="mic" aria-label="Push to talk">🎙️</button>
    <div class="center small muted" id="emStatus">Tap to talk</div>
    <label for="emText">Your ramble (voice fills this in — you can also type or edit)</label>
    <textarea id="emText" placeholder="Remind me tomorrow at 8 to call Mike, log $450 lumber on the Norwich job, and block Thursday 2pm for inspection"></textarea>
    <div class="row"><button class="btn" id="emParse">Split into actions</button><button class="btn ghost" id="emSample">Try sample</button><button class="btn ghost" id="emClear">Clear</button></div>
  </div>
  <div id="emOut"></div>
  <div class="pack"><span>Want the full desktop/CLI pack? $39 one-time.</span><a class="btn sm" href="https://ttbnco.gumroad.com/l/pocketdesk" target="_blank" rel="noopener">Get PocketDesk →</a></div></div>`;
  const ta = $("#emText", root); ta.value = st.transcript || "";
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, listening = false;
  const mic = $("#emMic", root), status = $("#emStatus", root);
  if (!SR) status.textContent = "Voice capture isn't available in this browser — type or use your keyboard's mic button.";
  mic.onclick = () => {
    if (!SR) { ta.focus(); return; }
    if (listening && rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = navigator.language || "en-US"; rec.interimResults = true; rec.continuous = true;
    let finalText = ta.value ? ta.value.trim() + " " : "";
    rec.onstart = () => { listening = true; mic.classList.add("on"); mic.textContent = "⏹️"; status.textContent = "Listening… tap again to stop"; };
    rec.onresult = (e) => { let interim = ""; for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) finalText += r[0].transcript + " "; else interim += r[0].transcript; } ta.value = (finalText + interim).trim(); };
    rec.onerror = (e) => { status.textContent = e.error === "not-allowed" ? "Mic permission denied — type instead." : "Voice error: " + e.error + " — type instead."; };
    rec.onend = () => { listening = false; mic.classList.remove("on"); mic.textContent = "🎙️"; if (/Listening/.test(status.textContent)) status.textContent = "Done — tap “Split into actions”"; save("pocketdesk", Object.assign(load("pocketdesk", {}), { transcript: ta.value })); if (ta.value.trim()) run(); };
    try { rec.start(); } catch (e) { status.textContent = "Couldn't start the mic — type instead."; }
  };
  function run() {
    const text = ta.value.trim(); if (!text) { toast("Say or type something first"); return; }
    const result = parseRamble(text, new Date()); save("pocketdesk", { transcript: text, result }); render(result, text);
  }
  $("#emParse", root).onclick = run;
  $("#emSample", root).onclick = () => { ta.value = "Remind me tomorrow at 8 to call Mike, log $450 lumber on the Norwich job, and block Thursday 2pm for inspection. Idea: offer deck stain packages next spring"; run(); };
  $("#emClear", root).onclick = () => { ta.value = ""; save("pocketdesk", { transcript: "", result: null }); $("#emOut", root).innerHTML = ""; };
  function itemList(arr, kind) {
    if (!arr.length) return '<p class="muted small">None detected.</p>';
    return '<ul class="list">' + arr.map((it) => '<li><div class="grow">' + esc(it.text) + (it.when ? '<div class="small muted">🕒 ' + esc(fmtDate(new Date(it.when))) + (it.hasTime ? "" : " (default time)") + "</div>" : "") + '</div><button class="btn ghost sm" data-del="' + kind + ":" + it.id + '" aria-label="Remove">✕</button></li>').join("") + "</ul>";
  }
  function render(r, text) {
    const botJson = JSON.stringify({ source: "GuardAnvil PocketDesk", created: new Date().toISOString(), transcript: text, tasks: r.bot.map((b) => ({ id: b.id, action: b.action, text: b.text, due: b.when, status: "pending" })) }, null, 2);
    $("#emOut", root).innerHTML = `<div class="grid2" style="grid-template-columns:repeat(4,1fr)"><div class="stat"><b>${r.notes.length}</b><span>Notes</span></div><div class="stat"><b>${r.events.length}</b><span>Calendar</span></div><div class="stat"><b>${r.reminders.length}</b><span>Reminders</span></div><div class="stat"><b>${r.bot.length}</b><span>Bot tasks</span></div></div>
    <div class="card" style="margin-top:14px"><h3>📝 Notes (Markdown)</h3><div class="out" id="emNotes">${esc(notesMarkdown(r.notes, text))}</div>
      <div class="row"><button class="btn sm" data-dl="notes">Download .md</button><button class="btn ghost sm" data-cp="notes">Copy</button></div></div>
    <div class="card"><h3>📅 Calendar Events</h3>${itemList(r.events, "events")}
      <div class="row"><button class="btn sm" data-dl="ics" ${r.events.length ? "" : "disabled"}>Download .ics</button></div></div>
    <div class="card"><h3>⏰ Alarms / Reminders</h3>${itemList(r.reminders, "reminders")}
      <div class="row"><button class="btn sm" data-dl="rem" ${r.reminders.length ? "" : "disabled"}>Download reminders .ics (with alarm)</button></div>
      <p class="small muted">Open the .ics on your phone to add the reminder to your calendar, which alerts you at that time.</p></div>
    <div class="card"><h3>🤖 Bot Action Queue (bot-inbox.json)</h3>${itemList(r.bot, "bot")}<div class="out">${esc(botJson)}</div>
      <div class="row"><button class="btn sm" data-dl="bot">Download bot-inbox.json</button><button class="btn ghost sm" data-cp="bot">Copy</button></div></div>`;
    const out = $("#emOut", root);
    $$("[data-dl]", out).forEach((b) => b.onclick = () => {
      if (b.dataset.dl === "notes") download("pocketdesk-notes-" + stamp() + ".md", notesMarkdown(r.notes, text), "text/markdown");
      if (b.dataset.dl === "ics") download("pocketdesk-events-" + stamp() + ".ics", buildICS(r.events, false), "text/calendar");
      if (b.dataset.dl === "rem") download("pocketdesk-reminders-" + stamp() + ".ics", buildICS(r.reminders, true), "text/calendar");
      if (b.dataset.dl === "bot") download("bot-inbox.json", botJson, "application/json");
    });
    $$("[data-cp]", out).forEach((b) => b.onclick = () => copyText(b.dataset.cp === "notes" ? notesMarkdown(r.notes, text) : botJson));
    $$("[data-del]", out).forEach((b) => b.onclick = () => { const [k, id] = b.dataset.del.split(":"); r[k] = r[k].filter((x) => x.id !== id); save("pocketdesk", { transcript: text, result: r }); render(r, text); });
  }
  if (st.result) render(st.result, st.transcript);
  setupPocketDeskModes(root, (text, result) => { ta.value = text; save("pocketdesk", { transcript: text, result }); render(result, text); });
}


/* =========================================================
   PocketDesk — Walkie Mode (Hold-to-Talk). Media audio only; no WebRTC / call mode.
   ========================================================= */
function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
function walkieConfirm(r) {
  const parts = [[r.notes.length, "note"], [r.events.length, "calendar invite"], [r.reminders.length, "reminder"], [r.bot.length, "bot task"]].filter((x) => x[0] > 0).map((x) => plural(x[0], x[1]));
  if (!parts.length) return "Got it — saved your message, but found no notes, calendar invites, reminders, or bot tasks.";
  return "Got it — logged " + parts.slice(0, -1).join(", ") + ", and " + parts[parts.length - 1] + ".";
}
function botInboxJSON(text, r, source, extra) {
  return JSON.stringify(Object.assign({ source: "GuardAnvil PocketDesk", input_source: source || "typed_fallback", created: new Date().toISOString(), transcript: text,
    tasks: r.bot.map((b) => ({ id: b.id, action: b.action, text: b.text, due: b.when, status: "pending", input_source: source || "typed_fallback" })) }, extra || {}), null, 2);
}
let walkieAudio = null;
function walkieChirp(kind, muted) {
  if (muted) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    walkieAudio = walkieAudio || new AC(); if (walkieAudio.state === "suspended") walkieAudio.resume();
    const ctx = walkieAudio, t = ctx.currentTime;
    const seq = kind === "start" ? [[880, 0], [1320, 0.07]] : [[1320, 0], [880, 0.07]];
    seq.forEach(([f, off]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "square"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + off); g.gain.exponentialRampToValueAtTime(0.08, t + off + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + off + 0.065);
      o.connect(g); g.connect(ctx.destination); o.start(t + off); o.stop(t + off + 0.07);
    });
  } catch (e) { /* audio optional */ }
}
function speakMedia(text) {
  if (!("speechSynthesis" in window)) return false;
  try { window.speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = navigator.language || "en-US"; u.rate = 1.05; window.speechSynthesis.speak(u); return true; } catch (e) { return false; }
}
function setupPocketDeskModes(root, showInStandard) {
  const prefs = load("pocketdesk.walkie.prefs", { mode: "walkie", chirp: true, voice: true, webhookOn: false, webhookUrl: "" });
  let log = load("pocketdesk.walkie.log", []);
  const modes = $("#pdModes", root), walkieEl = $("#pdWalkie", root), stdEl = $("#pdStandard", root);
  function setMode(m) {
    prefs.mode = m; save("pocketdesk.walkie.prefs", prefs);
    walkieEl.hidden = m !== "walkie"; stdEl.hidden = m !== "standard";
    $$("[data-pdmode]", modes).forEach((b) => { b.classList.toggle("active", b.dataset.pdmode === m); b.setAttribute("aria-selected", b.dataset.pdmode === m); });
  }
  $$("[data-pdmode]", modes).forEach((b) => b.onclick = () => setMode(b.dataset.pdmode));

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  walkieEl.innerHTML = '<div class="card walkie">' +
    '<h2>📻 PocketDesk <span class="pill">Walkie Mode</span></h2>' +
    '<p class="sub">Hold the big button, talk, and let go. PocketDesk splits what you said into notes, calendar events, reminders and a bot queue, then confirms out loud over normal media audio — no phone-call mode. Listens only while you hold. For your own dictation only.</p>' +
    '<div class="pttwrap"><button id="wkPtt" class="ptt" aria-label="Hold to talk"><span class="pttic">📻</span><span class="pttlbl" id="wkLbl">HOLD<br>TO TALK</span></button></div>' +
    '<div class="center wkmeta"><span id="wkTimer" class="wktimer">0.0s</span></div>' +
    '<div class="out wkinterim center" id="wkInterim" aria-live="polite">Hold the button and speak…</div>' +
    '<div class="center small muted" id="wkStatus">' + (SR ? "Hold to talk · or hold Spacebar on desktop · or tap once to start, tap again to send" : "Voice capture isn't available in this browser — type your message below.") + '</div>' +
    '<div class="wktype"><label for="wkTyped">Or type a Walkie message</label><div class="row" style="margin-top:0"><input type="text" id="wkTyped" placeholder="Remind me tomorrow at 8 to call Mike, log $450 lumber…" autocomplete="off"><button class="btn" id="wkSend">Send</button></div></div>' +
    '<div class="row wktoggles">' +
      '<label style="margin:0"><input type="checkbox" id="wkVoice"> 🔊 Voice Reply</label>' +
      '<label style="margin:0"><input type="checkbox" id="wkChirp"> 🔔 Walkie chirp</label>' +
    '</div>' +
    '<details class="wkadv"><summary>Optional: send turns to a local / BYO webhook (off by default)</summary>' +
      '<label style="margin-top:8px"><input type="checkbox" id="wkHookOn"> Send each Walkie turn to this URL</label>' +
      '<input type="text" id="wkHookUrl" placeholder="http://localhost:11434/... or your local agent endpoint" autocomplete="off">' +
      '<p class="small muted">Off by default — Walkie Mode stays 100% offline unless you turn this on. When on, each turn POSTs JSON (including <code>input_source</code>) to the URL you enter.</p><div class="small" id="wkHookStat"></div>' +
    '</details>' +
    '</div>' +
    '<div class="card"><h3 style="margin-top:0">📻 Walkie Thread Log</h3><div class="small muted" id="wkLogCount"></div><ul class="list wklog" id="wkLog"></ul>' +
    '<div class="row"><button class="btn ghost sm" id="wkAllMd">Export log .md</button><button class="btn ghost sm" id="wkAllBot">Export all bot tasks (bot-inbox.json)</button><button class="btn ghost sm" id="wkClearLog">Clear log</button></div></div>';

  const g = (id) => $("#" + id, walkieEl);
  g("wkVoice").checked = prefs.voice !== false; g("wkChirp").checked = prefs.chirp !== false;
  g("wkHookOn").checked = !!prefs.webhookOn; g("wkHookUrl").value = prefs.webhookUrl || "";
  ["wkVoice", "wkChirp", "wkHookOn"].forEach((id) => g(id).onchange = () => { prefs.voice = g("wkVoice").checked; prefs.chirp = g("wkChirp").checked; prefs.webhookOn = g("wkHookOn").checked; save("pocketdesk.walkie.prefs", prefs); });
  g("wkHookUrl").onchange = () => { prefs.webhookUrl = g("wkHookUrl").value.trim(); save("pocketdesk.walkie.prefs", prefs); };

  const ptt = g("wkPtt"), lbl = g("wkLbl"), timer = g("wkTimer"), interim = g("wkInterim"), status = g("wkStatus");
  let rec = null, active = false, holdMode = false, finalText = "", interimText = "", t0 = 0, timerId = null, finishTimer = null, source = "speech_ptt";

  function tick() { timer.textContent = ((Date.now() - t0) / 1000).toFixed(1) + "s"; }
  function setLive(on) { ptt.classList.toggle("live", on); lbl.innerHTML = on ? "RELEASE<br>TO SEND" : "HOLD<br>TO TALK"; }
  function startListen(viaHold) {
    if (active) return;
    if (!SR) { status.textContent = "Voice capture isn't available in this browser — type your message below."; g("wkTyped").focus(); return; }
    active = true; holdMode = viaHold; finalText = ""; interimText = ""; source = "speech_ptt";
    walkieChirp("start", !g("wkChirp").checked);
    rec = new SR(); rec.lang = navigator.language || "en-US"; rec.interimResults = true; rec.continuous = true;
    rec.onresult = (e) => { interimText = ""; for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) finalText += r[0].transcript + " "; else interimText += r[0].transcript; } interim.textContent = (finalText + interimText).trim() || "Listening…"; };
    rec.onerror = (e) => { status.textContent = e.error === "not-allowed" ? "Mic permission denied — type your message below." : e.error === "no-speech" ? "Didn't catch anything — hold and try again, or type below." : "Voice error: " + e.error + " — type below."; };
    rec.onend = () => { if (active) finish(); };
    try { rec.start(); } catch (e) { active = false; status.textContent = "Couldn't start the mic — type below."; return; }
    t0 = Date.now(); tick(); timerId = setInterval(tick, 100);
    setLive(true); interim.textContent = "Listening…"; status.textContent = viaHold ? "Listening… release to send" : "Listening… tap again to send";
  }
  function stopListen() {
    if (!active) return;
    clearInterval(timerId); walkieChirp("end", !g("wkChirp").checked);
    status.textContent = "Sending…";
    try { rec.stop(); } catch (e) {}
    finishTimer = setTimeout(() => { if (active) finish(); }, 1200); // in case onend never fires
  }
  function finish() {
    if (!active) return;
    active = false; clearTimeout(finishTimer); clearInterval(timerId); setLive(false);
    const text = (finalText + " " + interimText).trim();
    if (!text) { interim.textContent = "Hold the button and speak…"; if (/Sending/.test(status.textContent)) status.textContent = "Nothing captured — try again."; return; }
    interim.textContent = text;
    handleTurn(text, "speech_ptt");
  }
  // Pointer hold
  let pointerHeld = false, downAt = 0, tapLatched = false;
  ptt.addEventListener("pointerdown", (e) => {
    e.preventDefault(); try { ptt.setPointerCapture(e.pointerId); } catch (x) {}
    if (active && tapLatched) { tapLatched = false; stopListen(); return; }
    if (active) return;
    pointerHeld = true; downAt = Date.now(); startListen(true);
  });
  const release = (e) => {
    if (!pointerHeld) return; pointerHeld = false;
    if (!active) return;
    if (Date.now() - downAt < 350) { tapLatched = true; holdMode = false; status.textContent = "Listening… tap again to send"; lbl.innerHTML = "TAP<br>TO SEND"; return; } // 1-tap toggle fallback
    stopListen();
  };
  ptt.addEventListener("pointerup", release);
  ptt.addEventListener("pointercancel", (e) => { if (pointerHeld) { pointerHeld = false; if (active) stopListen(); } });
  ptt.addEventListener("contextmenu", (e) => e.preventDefault());
  // Spacebar hold on desktop
  let spaceDown = false;
  const keyOK = () => !walkieEl.hidden && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "");
  const onKeyDown = (e) => { if (e.code !== "Space" || !keyOK() || spaceDown) return; e.preventDefault(); if (active && tapLatched) { tapLatched = false; stopListen(); return; } spaceDown = true; startListen(true); };
  const onKeyUp = (e) => { if (e.code !== "Space" || !spaceDown) return; e.preventDefault(); spaceDown = false; if (active) stopListen(); };
  document.addEventListener("keydown", onKeyDown); document.addEventListener("keyup", onKeyUp);

  function handleTurn(text, inputSource) {
    const r = parseRamble(text, new Date());
    const turn = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at: new Date().toISOString(), text, input_source: inputSource, result: r, webhook: null };
    const reply = walkieConfirm(r);
    turn.reply = reply;
    log.push(turn); if (log.length > 300) log = log.slice(-300); save("pocketdesk.walkie.log", log);
    showInStandard(text, r);
    if (g("wkVoice").checked) speakMedia(reply);
    status.innerHTML = '<span class="pill ok">SENT</span> ' + esc(reply);
    if (g("wkHookOn").checked && g("wkHookUrl").value.trim()) postWebhook(turn);
    drawLog();
  }
  async function postWebhook(turn) {
    const url = g("wkHookUrl").value.trim();
    const payload = { type: "pocketdesk.walkie.turn", id: turn.id, at: turn.at, input_source: turn.input_source, transcript: turn.text, counts: counts(turn.result), parsed: turn.result,
      bot_inbox: JSON.parse(botInboxJSON(turn.text, turn.result, turn.input_source)), notes_markdown: notesMarkdown(turn.result.notes, turn.text) };
    try { const res = await fetch(url, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: JSON.stringify(payload) }); turn.webhook = res.type === "opaque" ? "sent (delivery not confirmed by browser)" : res.ok ? "sent (" + res.status + ")" : "failed (" + res.status + ")"; }
    catch (e) { turn.webhook = "failed (unreachable or blocked)"; }
    save("pocketdesk.walkie.log", log); g("wkHookStat").textContent = "Webhook: " + turn.webhook; drawLog();
  }
  function counts(r) { return { notes: r.notes.length, events: r.events.length, reminders: r.reminders.length, bot: r.bot.length }; }
  function srcBadge(s) { return s === "speech_ptt" ? '<span class="pill src speech">SPEECH PTT</span>' : '<span class="pill src typed">TYPED</span>'; }
  function logMd() {
    return "# PocketDesk Walkie Thread Log\n\n" + log.map((t) => { const c = counts(t.result); return "## " + new Date(t.at).toLocaleString() + " — " + (t.input_source === "speech_ptt" ? "SPEECH PTT" : "TYPED") + "\n\n> " + t.text.replace(/\n/g, " ") + "\n\n- Notes: " + c.notes + "\n- Calendar events: " + c.events + "\n- Reminders: " + c.reminders + "\n- Bot tasks: " + c.bot + "\n- Reply: " + (t.reply || "") + "\n"; }).join("\n");
  }
  function drawLog() {
    g("wkLogCount").textContent = log.length + " turn(s) saved on this device";
    g("wkLog").innerHTML = log.length ? log.slice().reverse().map((t) => { const c = counts(t.result);
      return '<li><div class="grow"><div>' + srcBadge(t.input_source) + '<span class="small muted">' + esc(new Date(t.at).toLocaleString()) + (t.webhook ? " · webhook " + esc(t.webhook) : "") + '</span></div><div style="margin-top:4px">' + esc(t.text) + '</div>' +
        '<div class="small muted">📝 ' + c.notes + " notes · 📅 " + c.events + " events · ⏰ " + c.reminders + " reminders · 🤖 " + c.bot + " bot tasks</div>" + (t.reply ? '<div class="small" style="color:var(--amber2)">🔊 ' + esc(t.reply) + "</div>" : "") + '</div>' +
        '<div class="wkexp"><button class="btn ghost sm" data-wk="md:' + t.id + '">.md</button><button class="btn ghost sm" data-wk="ics:' + t.id + '" ' + (c.events ? "" : "disabled") + '>.ics</button><button class="btn ghost sm" data-wk="rem:' + t.id + '" ' + (c.reminders ? "" : "disabled") + '>⏰ .ics</button><button class="btn ghost sm" data-wk="bot:' + t.id + '">bot-inbox.json</button></div></li>'; }).join("") : '<li class="muted">No Walkie turns yet.</li>';
    $$("[data-wk]", g("wkLog")).forEach((b) => b.onclick = () => {
      const [k, id] = b.dataset.wk.split(":"); const t = log.find((x) => x.id === id); if (!t) return; const st = stamp(new Date(t.at));
      if (k === "md") download("pocketdesk-walkie-" + st + ".md", "# PocketDesk Walkie Turn — " + new Date(t.at).toLocaleString() + "\n\nInput source: " + t.input_source + "\n\n> " + t.text + "\n\n" + notesMarkdown(t.result.notes, "") + (t.result.events.length ? "\n## Calendar events\n\n" + t.result.events.map((e) => "- " + e.text + (e.when ? " (" + fmtDate(new Date(e.when)) + ")" : "")).join("\n") + "\n" : "") + (t.result.reminders.length ? "\n## Reminders\n\n" + t.result.reminders.map((e) => "- " + e.text + (e.when ? " (" + fmtDate(new Date(e.when)) + ")" : "")).join("\n") + "\n" : ""), "text/markdown");
      if (k === "ics") download("pocketdesk-walkie-events-" + st + ".ics", buildICS(t.result.events, false), "text/calendar");
      if (k === "rem") download("pocketdesk-walkie-reminders-" + st + ".ics", buildICS(t.result.reminders, true), "text/calendar");
      if (k === "bot") download("bot-inbox.json", botInboxJSON(t.text, t.result, t.input_source, { turn_id: t.id, captured: t.at }), "application/json");
    });
  }
  function sendTyped() { const v = g("wkTyped").value.trim(); if (!v) { toast("Type a message first"); return; } g("wkTyped").value = ""; interim.textContent = v; handleTurn(v, "typed_fallback"); }
  g("wkSend").onclick = sendTyped;
  g("wkTyped").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); sendTyped(); } };
  g("wkAllMd").onclick = () => { if (!log.length) { toast("Log is empty"); return; } download("pocketdesk-walkie-log-" + stamp() + ".md", logMd(), "text/markdown"); };
  g("wkAllBot").onclick = () => { if (!log.length) { toast("Log is empty"); return; } const tasks = []; log.forEach((t) => t.result.bot.forEach((b) => tasks.push({ id: b.id, action: b.action, text: b.text, due: b.when, status: "pending", input_source: t.input_source, turn_id: t.id, captured: t.at })));
    download("bot-inbox.json", JSON.stringify({ source: "GuardAnvil PocketDesk Walkie Mode", created: new Date().toISOString(), turns: log.map((t) => ({ id: t.id, at: t.at, input_source: t.input_source })), tasks }, null, 2), "application/json"); };
  g("wkClearLog").onclick = () => { if (log.length && confirm("Clear the Walkie Thread Log?")) { log = []; save("pocketdesk.walkie.log", log); drawLog(); } };
  drawLog();
  setMode(prefs.mode === "standard" ? "standard" : "walkie");
}

/* =========================================================
   ScrubCloak
   ========================================================= */
const SP_PATTERNS = [
  { tag: "KEY", re: /\b(?:sk-(?:ant-|proj-|live-|test-)?[A-Za-z0-9_\-]{16,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xai-[A-Za-z0-9_\-]{16,}|xox[baprs]-[A-Za-z0-9\-]{10,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_\-]{30,})\b/g },
  { tag: "KEY", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { tag: "EMAIL", re: /\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b/g },
  { tag: "SSN", re: /\b\d{3}-\d{2}-\d{4}\b/g },
  { tag: "CARD", re: /\b(?:\d[ \-]?){13,19}\b/g, check: (s) => { const d = s.replace(/\D/g, ""); if (d.length < 13 || d.length > 19) return false; let sum = 0, alt = false; for (let i = d.length - 1; i >= 0; i--) { let n = +d[i]; if (alt) { n *= 2; if (n > 9) n -= 9; } sum += n; alt = !alt; } return sum % 10 === 0; } },
  { tag: "PHONE", re: /(?:\+?1[\s.\-]?)?\(?\b\d{3}\)?[\s.\-]?\d{3}[\s.\-]\d{4}\b/g },
  { tag: "IP", re: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g }
];
function safeScrub(text, names, prevMap) {
  const map = Object.assign({}, prevMap || {}); // placeholder -> value
  const rev = {}; Object.keys(map).forEach((p) => { rev[map[p]] = p; });
  const counters = {}; Object.keys(map).forEach((p) => { const m = p.match(/^\[([A-Z]+)_(\d+)\]$/); if (m) counters[m[1]] = Math.max(counters[m[1]] || 0, +m[2]); });
  const ph = (tag, val) => { if (rev[val]) return rev[val]; counters[tag] = (counters[tag] || 0) + 1; const p = "[" + tag + "_" + counters[tag] + "]"; map[p] = val; rev[val] = p; return p; };
  let out = text;
  SP_PATTERNS.slice(0, 3).forEach((p) => { out = out.replace(p.re, (v) => ph(p.tag, v)); });
  (names || []).filter(Boolean).sort((a, b) => b.length - a.length).forEach((n) => {
    const re = new RegExp("\\b" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "gi");
    out = out.replace(re, (v) => ph("CLIENT", v));
  });
  SP_PATTERNS.slice(3).forEach((p) => { out = out.replace(p.re, (v) => (p.check && !p.check(v) ? v : ph(p.tag, v))); });
  return { out, map };
}
function safeRestore(text, map) { let out = text; Object.keys(map || {}).sort((a, b) => b.length - a.length).forEach((p) => { out = out.split(p).join(map[p]); }); return out; }
function ScrubCloak(root) {
  const st = load("scrubcloak", { input: "", names: "", map: {}, output: "" });
  root.innerHTML = `<div class="card"><h2>🛡️ ScrubCloak</h2><p class="sub">Swap emails, phones, SSNs, card numbers, IPs and API keys (sk-, ghp_, xai-…) for stable placeholders like [EMAIL_1]. The same value always gets the same placeholder. Paste the bot's reply back and tap Restore.</p>
    <label for="spIn">Text to scrub — or a bot reply containing placeholders to restore</label><textarea id="spIn"></textarea>
    <label for="spNames">Client / private names to scrub too (comma-separated, optional)</label><input type="text" id="spNames">
    <div class="row"><button class="btn" id="spScrub">Scrub</button><button class="btn ghost" id="spRestore">Restore</button><button class="btn ghost" id="spSample">Sample</button><button class="btn ghost" id="spReset">Reset map</button></div>
    <h3>Output</h3><div class="out" id="spOut"></div>
    <div class="row"><button class="btn sm" id="spCopy">Copy output</button><button class="btn ghost sm" id="spUse">Move output → input</button><span class="small muted" id="spCount"></span></div>
    <h3>Placeholder map (stays on this device)</h3><div id="spMap"></div></div>` + packBox(TOOLS[1]);
  const inp = $("#spIn", root), names = $("#spNames", root), out = $("#spOut", root);
  inp.value = st.input; names.value = st.names; out.textContent = st.output;
  function persist(output) { save("scrubcloak", { input: inp.value, names: names.value, map: st.map, output }); out.textContent = output; st.output = output; drawMap(); }
  function drawMap() { const ks = Object.keys(st.map); $("#spCount", root).textContent = ks.length + " value(s) mapped"; $("#spMap", root).innerHTML = ks.length ? "<table><tr><th>Placeholder</th><th>Original</th></tr>" + ks.map((k) => "<tr><td>" + esc(k) + "</td><td>" + esc(st.map[k]) + "</td></tr>").join("") + "</table>" : '<p class="small muted">Empty.</p>'; }
  $("#spScrub", root).onclick = () => { const r = safeScrub(inp.value, names.value.split(",").map((s) => s.trim()), st.map); st.map = r.map; persist(r.out); toast("Scrubbed"); };
  $("#spRestore", root).onclick = () => { persist(safeRestore(inp.value, st.map)); toast("Restored"); };
  $("#spSample", root).onclick = () => { inp.value = "Hi, this is Jane Doe. Email me at jane.doe@example.com or call (860) 555-0142. SSN 123-45-6789. My key is sk-proj-abc123XYZ789def456GHI and token ghp_ABCDEFGHIJKLMNOPQRSTUVWX1234. Card 4111 1111 1111 1111."; names.value = "Jane Doe"; };
  $("#spReset", root).onclick = () => { st.map = {}; persist(""); };
  $("#spCopy", root).onclick = () => copyText(out.textContent);
  $("#spUse", root).onclick = () => { inp.value = out.textContent; };
  drawMap();
}

/* =========================================================
   DraftGuard
   ========================================================= */
function draftLint(text) {
  const issues = []; let score = 100;
  const add = (sev, pen, msg, fix) => { issues.push({ sev, msg, fix }); score -= pen; };
  const t = text, low = text.toLowerCase();
  if (!t.trim()) return { score: 0, issues: [{ sev: "bad", msg: "Nothing to check.", fix: "Paste a draft." }] };
  const risky = [[/\bguarantee[sd]?\b/i, "guarantee"], [/\b100% (safe|secure|guaranteed)\b/i, "100% safe/secure"], [/\bpromise\b/i, "promise"], [/\balways works\b/i, "always works"], [/\bno risk\b/i, "no risk"], [/\brisk[- ]free\b/i, "risk-free"], [/\bnever fails?\b/i, "never fails"], [/\blegally binding\b/i, "legally binding"], [/\bcertified\b/i, "certified"], [/\bcheapest\b/i, "cheapest"]];
  risky.forEach(([re, w]) => { if (re.test(t)) add("warn", 8, 'Risky claim: "' + w + '"', "Soften it or back it with proof."); });
  const ph = t.match(/\[(NAME|FIRST_NAME|CLIENT|COMPANY|DATE|AMOUNT|PRICE|LINK|X+|TODO|TBD|INSERT[^\]]*)\]|\{\{[^}]+\}\}|\bTODO\b|\bTBD\b|\bXXX+\b/gi);
  if (ph) add("bad", 20, "Unfilled placeholder(s): " + Array.from(new Set(ph)).join(", "), "Fill in every placeholder before sending.");
  if (/^(hi|hello|hey|dear)\s*[,!.]/im.test(t)) add("warn", 8, "Greeting has no name (e.g. “Hi,”)", "Add the recipient's name.");
  const secrets = [[/\bsk-[A-Za-z0-9_\-]{16,}/, "API key (sk-)"], [/\bghp_[A-Za-z0-9]{20,}/, "GitHub token"], [/\bxai-[A-Za-z0-9_\-]{16,}/, "xAI key"], [/\b\d{3}-\d{2}-\d{4}\b/, "SSN"], [/password\s*[:=]\s*\S+/i, "password"], [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"]];
  secrets.forEach(([re, w]) => { if (re.test(t)) add("bad", 25, "Possible secret leak: " + w, "Remove it or scrub with ScrubCloak."); });
  if (/\battach(ed|ment|ing)?\b/i.test(t)) add("warn", 6, "Mentions an attachment", "Double-check the file is actually attached.");
  if (/\breply[- ]all\b/i.test(t)) add("warn", 8, "Mentions reply-all", "Confirm every recipient should see this.");
  if (/\b(confidential|internal only|do not forward|off the record)\b/i.test(t)) add("warn", 6, "Confidential marker present", "Check the recipient list.");
  const harsh = low.match(/\b(stupid|idiot|useless|ridiculous|unacceptable|asap!!|you failed|whatever)\b/g);
  if (harsh) add("warn", 6, "Harsh tone: " + Array.from(new Set(harsh)).join(", "), "Rewrite more neutrally.");
  const excl = (t.match(/!/g) || []).length; if (excl > 3) add("warn", 4, excl + " exclamation marks", "Use fewer.");
  const caps = t.match(/\b[A-Z]{4,}\b/g); if (caps && caps.filter((w) => !/^(TODO|TBD|HTML|JSON|HTTP|PDF|LLC|USA|SSN)$/.test(w)).length > 1) add("warn", 4, "SHOUTY ALL-CAPS words", "Use normal case.");
  if (/\b(per my last email|as i said before|as previously stated)\b/i.test(t)) add("warn", 5, "Passive-aggressive phrase", "Restate the point plainly.");
  const words = t.trim().split(/\s+/).length; if (words > 400) add("warn", 4, "Long draft (" + words + " words)", "Trim to the ask.");
  if (!/\?|\b(let me know|please|could you|can you|would you|next step|looking forward)\b/i.test(t)) add("warn", 3, "No clear ask or next step", "End with a clear question or next step.");
  score = Math.max(0, Math.min(100, score));
  return { score, issues, words };
}
function DraftGuard(root) {
  const st = load("draftguard", { text: "" });
  root.innerHTML = `<div class="card"><h2>✉️ DraftGuard</h2><p class="sub">Paste an outgoing email or message. Get a pre-send score for risky claims, unfilled placeholders, attachment/reply-all cues, tone and secret leaks.</p>
  <label for="dgIn">Draft</label><textarea id="dgIn" placeholder="Hi [NAME], ..."></textarea>
  <div class="row"><button class="btn" id="dgRun">Check draft</button><button class="btn ghost" id="dgSample">Sample</button></div>
  <div id="dgOut"></div></div>` + packBox(TOOLS[2]);
  const ta = $("#dgIn", root); ta.value = st.text;
  function run() {
    save("draftguard", { text: ta.value }); const r = draftLint(ta.value);
    const grade = r.score >= 90 ? ["ok", "Ready to send"] : r.score >= 70 ? ["", "Review suggested"] : ["bad", "Fix before sending"];
    $("#dgOut", root).innerHTML = '<div class="grid2" style="margin-top:12px"><div class="stat"><b>' + r.score + '/100</b><span>Pre-send score</span></div><div class="stat"><b><span class="pill ' + grade[0] + '">' + grade[1] + '</span></b><span>' + (r.issues.length) + ' finding(s)</span></div></div><div class="bar" style="margin-top:10px"><i style="width:' + r.score + '%" class="' + (r.score >= 90 ? "" : r.score >= 70 ? "warn" : "bad") + '"></i></div>' +
      (r.issues.length ? '<ul class="list" style="margin-top:10px">' + r.issues.map((i) => '<li><div class="grow"><span class="pill ' + (i.sev === "bad" ? "bad" : "") + '">' + (i.sev === "bad" ? "FIX" : "CHECK") + "</span>" + esc(i.msg) + '<div class="small muted">' + esc(i.fix) + "</div></div></li>").join("") + "</ul>" : '<p style="color:var(--ok)">✓ No issues found.</p>');
  }
  $("#dgRun", root).onclick = run;
  $("#dgSample", root).onclick = () => { ta.value = "Hi [NAME],\n\nWe GUARANTEE this will 100% safe and never fails. I've attached the quote. Per my last email, reply-all if needed.\n\nAPI key: sk-proj-abc123XYZ789def456GHI"; run(); };
  if (st.text) run();
}

/* =========================================================
   PromptCrimp
   ========================================================= */
function estTokens(s) { if (!s) return 0; const words = s.trim() ? s.trim().split(/\s+/).length : 0; const chars = s.length; return Math.max(1, Math.round(Math.max(chars / 4, words * 1.3))); }
const BOILER = [/^\s*(sure|certainly|of course|absolutely)[!,.]?\s*(here(?:'s| is)[^\n]*)?$/gim, /^\s*(i hope this (helps|email finds you well))[!.]?\s*$/gim, /^\s*(let me know if you (have any|need) (questions|anything else|help))[!.]?\s*$/gim, /^\s*as an ai (language )?model[^\n]*$/gim, /^\s*(feel free to ask|happy to help)[^\n]*$/gim, /^\s*(great question)[!.]?\s*$/gim];
function trimPrompt(s, opt) {
  let out = s;
  if (opt.boiler) BOILER.forEach((re) => { out = out.replace(re, ""); });
  if (opt.dupes) { const seen = new Set(); out = out.split("\n").filter((l) => { const k = l.trim().toLowerCase(); if (!k) return true; if (seen.has(k)) return false; seen.add(k); return true; }).join("\n");
    // duplicate sentences inside paragraphs
    const ss = new Set(); out = out.split(/\n{2,}/).map((p) => p.split(/(?<=[.!?])\s+/).filter((x) => { const k = x.trim().toLowerCase(); if (k.length < 12) return true; if (ss.has(k)) return false; ss.add(k); return true; }).join(" ")).join("\n\n"); }
  if (opt.space) out = out.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return out;
}
function PromptCrimp(root) {
  const st = load("promptcrimp", { text: "", price: 3, boiler: true, dupes: true, space: true });
  root.innerHTML = `<div class="card"><h2>✂️ PromptCrimp</h2><p class="sub">Estimate tokens, strip repeated lines/sentences and filler, compress whitespace, and see exactly how many tokens and dollars you save.</p>
  <label for="ttIn">Prompt / context</label><textarea id="ttIn"></textarea>
  <div class="row"><label style="margin:0"><input type="checkbox" id="ttDupes"> Remove duplicates</label><label style="margin:0"><input type="checkbox" id="ttBoiler"> Strip filler/boilerplate</label><label style="margin:0"><input type="checkbox" id="ttSpace"> Compress whitespace</label></div>
  <div class="grid2"><div><label for="ttPrice">Price per 1M input tokens ($)</label><input type="number" id="ttPrice" step="0.01" min="0"></div><div><label for="ttCalls">Calls per month using this prompt</label><input type="number" id="ttCalls" min="1" value="1000"></div></div>
  <div class="row"><button class="btn" id="ttRun">Trim & calculate</button><button class="btn ghost" id="ttSample">Sample</button><button class="btn ghost" id="ttCopy">Copy trimmed</button><button class="btn ghost" id="ttDl">Download .txt</button></div>
  <div id="ttStats"></div><h3>Trimmed output</h3><div class="out" id="ttOut"></div></div>` + packBox(TOOLS[3]);
  const ta = $("#ttIn", root); ta.value = st.text; $("#ttPrice", root).value = st.price; $("#ttCalls", root).value = st.calls || 1000;
  $("#ttDupes", root).checked = st.dupes; $("#ttBoiler", root).checked = st.boiler; $("#ttSpace", root).checked = st.space;
  let trimmed = st.trimmed || "";
  function run() {
    const opt = { dupes: $("#ttDupes", root).checked, boiler: $("#ttBoiler", root).checked, space: $("#ttSpace", root).checked };
    trimmed = trimPrompt(ta.value, opt);
    const a = estTokens(ta.value), b = estTokens(trimmed), saved = Math.max(0, a - b), pct = a ? (saved / a * 100) : 0;
    const price = +$("#ttPrice", root).value || 0, calls = +$("#ttCalls", root).value || 1, usd = saved * calls * price / 1e6;
    save("promptcrimp", { text: ta.value, price, calls, dupes: opt.dupes, boiler: opt.boiler, space: opt.space, trimmed });
    $("#ttStats", root).innerHTML = '<div class="grid3" style="margin-top:12px;grid-template-columns:repeat(4,1fr)"><div class="stat"><b>' + a.toLocaleString() + '</b><span>Tokens before</span></div><div class="stat"><b>' + b.toLocaleString() + '</b><span>Tokens after</span></div><div class="stat"><b>' + pct.toFixed(1) + '%</b><span>Saved (' + saved.toLocaleString() + ' tok)</span></div><div class="stat"><b>$' + usd.toFixed(usd < 1 ? 4 : 2) + '</b><span>Saved / month</span></div></div><p class="small muted">Token counts are estimates (~4 characters or ~1.3 per word).</p>';
    $("#ttOut", root).textContent = trimmed;
  }
  $("#ttRun", root).onclick = run;
  $("#ttSample", root).onclick = () => { ta.value = "Sure! Here is the summary.\nYou are a helpful assistant.   You are a helpful assistant.\n\nPlease review the attached contract   and   list every deadline.\nPlease review the attached contract and list every deadline.\n\n\nLet me know if you have any questions!"; run(); };
  $("#ttCopy", root).onclick = () => copyText(trimmed);
  $("#ttDl", root).onclick = () => download("promptcrimp-" + stamp() + ".txt", trimmed);
  if (st.text) run();
}

/* =========================================================
   FuseBrake
   ========================================================= */
const BG_MODELS = [
  ["Budget model ($0.15 in / $0.60 out per 1M)", 0.15, 0.6], ["Mid model ($1 in / $5 out per 1M)", 1, 5],
  ["Standard model ($3 in / $15 out per 1M)", 3, 15], ["Premium model ($5 in / $25 out per 1M)", 5, 25],
  ["Frontier model ($15 in / $75 out per 1M)", 15, 75], ["Custom", 0, 0]
];
function FuseBrake(root) {
  const st = load("fusebrake", { model: 2, pin: 3, pout: 15, calls: 500, tin: 4000, tout: 800, budget: 50, cap: 40, loop: 25 });
  root.innerHTML = `<div class="card"><h2>🔥 FuseBrake</h2><p class="sub">Estimate daily and monthly API burn, set hard-cap alert thresholds, and see what a runaway loop would cost.</p>
  <label for="bgModel">Model price tier</label><select id="bgModel">${BG_MODELS.map((m, i) => '<option value="' + i + '">' + m[0] + "</option>").join("")}</select>
  <div class="grid2"><div><label for="bgPin">Input $ / 1M tokens</label><input type="number" id="bgPin" step="0.01" min="0"></div><div><label for="bgPout">Output $ / 1M tokens</label><input type="number" id="bgPout" step="0.01" min="0"></div></div>
  <div class="grid3"><div><label for="bgCalls">Calls / day</label><input type="number" id="bgCalls" min="0"></div><div><label for="bgTin">Avg input tokens / call</label><input type="number" id="bgTin" min="0"></div><div><label for="bgTout">Avg output tokens / call</label><input type="number" id="bgTout" min="0"></div></div>
  <div class="grid3"><div><label for="bgBudget">Monthly budget ($)</label><input type="number" id="bgBudget" min="0" step="0.01"></div><div><label for="bgCap">Hard daily cap ($)</label><input type="number" id="bgCap" min="0" step="0.01"></div><div><label for="bgLoop">Loop calls / minute (runaway)</label><input type="number" id="bgLoop" min="0"></div></div>
  <div class="row"><button class="btn" id="bgRun">Calculate burn</button></div><div id="bgOut"></div></div>` + packBox(TOOLS[4]);
  const g = (id) => $("#" + id, root);
  g("bgModel").value = st.model; ["Pin", "Pout", "Calls", "Tin", "Tout", "Budget", "Cap", "Loop"].forEach((k) => { g("bg" + k).value = st[k.toLowerCase()]; });
  g("bgModel").onchange = () => { const m = BG_MODELS[+g("bgModel").value]; if (m[1] || m[2]) { g("bgPin").value = m[1]; g("bgPout").value = m[2]; } run(); };
  function run() {
    const v = { model: +g("bgModel").value }; ["Pin", "Pout", "Calls", "Tin", "Tout", "Budget", "Cap", "Loop"].forEach((k) => { v[k.toLowerCase()] = +g(k === "Pin" || k === "Pout" ? "bg" + k : "bg" + k).value || 0; });
    save("fusebrake", v);
    const perCall = (v.tin * v.pin + v.tout * v.pout) / 1e6;
    const day = perCall * v.calls, month = day * 30;
    const pctMonth = v.budget ? month / v.budget * 100 : 0;
    const loopHour = perCall * v.loop * 60, loopDay = loopHour * 24;
    const hoursToCap = loopHour && v.cap ? v.cap / loopHour : Infinity;
    const maxCallsDay = perCall && v.cap ? Math.floor(v.cap / perCall) : 0;
    const cls = pctMonth > 100 ? "bad" : pctMonth > 80 ? "warn" : "";
    g("bgOut").innerHTML = '<div class="grid3" style="margin-top:12px;grid-template-columns:repeat(4,1fr)"><div class="stat"><b>$' + perCall.toFixed(4) + '</b><span>Per call</span></div><div class="stat"><b>$' + day.toFixed(2) + '</b><span>Per day</span></div><div class="stat"><b>$' + month.toFixed(2) + '</b><span>Per 30 days</span></div><div class="stat"><b>' + pctMonth.toFixed(0) + '%</b><span>Of monthly budget</span></div></div>' +
      '<div class="bar" style="margin-top:10px"><i style="width:' + Math.min(100, pctMonth) + '%" class="' + cls + '"></i></div>' +
      '<h3>Alert thresholds (monthly budget)</h3><ul class="list">' + [[50, "Heads-up"], [80, "Warning"], [100, "Stop / hard cap"]].map(([p, n]) => { const hit = pctMonth >= p; return '<li><div class="grow"><span class="pill ' + (hit ? (p === 100 ? "bad" : "") : "ok") + '">' + (hit ? "REACHED" : "OK") + "</span>" + p + "% — " + n + '</div><span class="muted">$' + (v.budget * p / 100).toFixed(2) + "</span></li>"; }).join("") + "</ul>" +
      '<h3>Hard daily cap</h3><p>' + (day > v.cap && v.cap ? '<span class="pill bad">OVER CAP</span> Projected $' + day.toFixed(2) + "/day exceeds your $" + v.cap.toFixed(2) + " daily cap." : '<span class="pill ok">WITHIN CAP</span> Projected $' + day.toFixed(2) + "/day vs $" + v.cap.toFixed(2) + " cap.") + ' Max calls/day at this cap: <b>' + maxCallsDay.toLocaleString() + "</b>.</p>" +
      '<h3>Runaway-loop scenario</h3><p>At ' + v.loop + " calls/min: <b>$" + loopHour.toFixed(2) + "/hour</b>, <b>$" + loopDay.toFixed(2) + "/day</b>. " + (isFinite(hoursToCap) ? "Would hit your daily cap in <b>" + (hoursToCap < 1 ? Math.round(hoursToCap * 60) + " min" : hoursToCap.toFixed(1) + " h") + "</b>." : "") + "</p>";
  }
  ["bgPin", "bgPout", "bgCalls", "bgTin", "bgTout", "bgBudget", "bgCap", "bgLoop"].forEach((id) => { g(id).oninput = run; });
  g("bgRun").onclick = run; run();
}

/* =========================================================
   ChatStrongbox
   ========================================================= */
function ChatStrongbox(root) {
  let items = load("chatstrongbox", []);
  let q = "", tag = "";
  root.innerHTML = `<div class="card"><h2>🗄️ ChatStrongbox</h2><p class="sub">Save note and thread snippets locally on this device. Search instantly, tag, and export to Markdown or JSON. Stored only in this browser's storage.</p>
  <div class="grid2"><div><label for="tvTitle">Title</label><input type="text" id="tvTitle" placeholder="e.g. Claude thread: deck quote"></div><div><label for="tvTags">Tags (comma-separated)</label><input type="text" id="tvTags" placeholder="client, quote"></div></div>
  <label for="tvBody">Snippet</label><textarea id="tvBody"></textarea>
  <div class="row"><button class="btn" id="tvAdd">Save snippet</button><button class="btn ghost" id="tvMd">Export Markdown</button><button class="btn ghost" id="tvJson">Export JSON</button><label class="btn ghost sm" style="margin:0;color:var(--fg)">Import JSON<input type="file" id="tvImp" accept="application/json,.json" hidden></label></div></div>
  <div class="card"><label for="tvSearch">Search vault</label><input type="search" id="tvSearch" placeholder="Search titles, text, tags…"><div class="tabs" id="tvTagsBar"></div><div class="small muted" id="tvCount"></div><ul class="list" id="tvList"></ul></div>` + packBox(TOOLS[5]);
  const g = (id) => $("#" + id, root);
  function draw() {
    const tags = Array.from(new Set(items.flatMap((i) => i.tags))).sort();
    g("tvTagsBar").innerHTML = (tags.length ? '<button data-tag="" class="' + (!tag ? "active" : "") + '">All</button>' : "") + tags.map((t) => '<button data-tag="' + esc(t) + '" class="' + (tag === t ? "active" : "") + '">#' + esc(t) + "</button>").join("");
    $$("[data-tag]", g("tvTagsBar")).forEach((b) => b.onclick = () => { tag = b.dataset.tag; draw(); });
    const ql = q.toLowerCase();
    const shown = items.filter((i) => (!tag || i.tags.includes(tag)) && (!ql || (i.title + " " + i.body + " " + i.tags.join(" ")).toLowerCase().includes(ql))).sort((a, b) => b.updated - a.updated);
    g("tvCount").textContent = shown.length + " of " + items.length + " snippet(s)";
    g("tvList").innerHTML = shown.length ? shown.map((i) => '<li><div class="grow"><b>' + esc(i.title || "Untitled") + "</b> " + i.tags.map((t) => '<span class="pill">#' + esc(t) + "</span>").join("") + '<div class="small" style="white-space:pre-wrap">' + esc(i.body) + '</div><div class="small muted">' + esc(new Date(i.updated).toLocaleString()) + '</div></div><div style="display:flex;flex-direction:column;gap:4px"><button class="btn ghost sm" data-copy="' + i.id + '">Copy</button><button class="btn ghost sm" data-edit="' + i.id + '">Edit</button><button class="btn ghost sm" data-rm="' + i.id + '">Delete</button></div></li>').join("") : '<li class="muted">No snippets yet.</li>';
    $$("[data-copy]", g("tvList")).forEach((b) => b.onclick = () => copyText(items.find((i) => i.id === b.dataset.copy).body));
    $$("[data-rm]", g("tvList")).forEach((b) => b.onclick = () => { if (confirm("Delete this snippet?")) { items = items.filter((i) => i.id !== b.dataset.rm); save("chatstrongbox", items); draw(); } });
    $$("[data-edit]", g("tvList")).forEach((b) => b.onclick = () => { const it = items.find((i) => i.id === b.dataset.edit); g("tvTitle").value = it.title; g("tvTags").value = it.tags.join(", "); g("tvBody").value = it.body; g("tvAdd").dataset.editing = it.id; g("tvAdd").textContent = "Update snippet"; g("tvTitle").focus(); });
  }
  g("tvAdd").onclick = () => {
    const body = g("tvBody").value.trim(); if (!body) { toast("Snippet is empty"); return; }
    const tags = g("tvTags").value.split(",").map((s) => s.trim().replace(/^#/, "")).filter(Boolean);
    const id = g("tvAdd").dataset.editing;
    if (id) { const it = items.find((i) => i.id === id); Object.assign(it, { title: g("tvTitle").value.trim(), body, tags, updated: Date.now() }); delete g("tvAdd").dataset.editing; g("tvAdd").textContent = "Save snippet"; }
    else items.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: g("tvTitle").value.trim(), body, tags, created: Date.now(), updated: Date.now() });
    save("chatstrongbox", items); g("tvTitle").value = ""; g("tvTags").value = ""; g("tvBody").value = ""; draw(); toast("Saved");
  };
  g("tvSearch").oninput = (e) => { q = e.target.value; draw(); };
  const toMd = () => "# ChatStrongbox export — " + new Date().toLocaleString() + "\n\n" + items.map((i) => "## " + (i.title || "Untitled") + "\n\n" + (i.tags.length ? "Tags: " + i.tags.map((t) => "#" + t).join(" ") + "\n\n" : "") + i.body + "\n\n_Saved " + new Date(i.updated).toISOString() + "_\n").join("\n---\n\n");
  g("tvMd").onclick = () => download("chatstrongbox-" + stamp() + ".md", toMd(), "text/markdown");
  g("tvJson").onclick = () => download("chatstrongbox-" + stamp() + ".json", JSON.stringify({ app: "GuardAnvil ChatStrongbox", exported: new Date().toISOString(), items }, null, 2), "application/json");
  g("tvImp").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { const d = JSON.parse(await f.text()); const arr = Array.isArray(d) ? d : d.items; if (!Array.isArray(arr)) throw new Error("bad"); const ids = new Set(items.map((i) => i.id)); arr.forEach((x) => { if (x && typeof x.body === "string" && !ids.has(x.id)) items.push({ id: x.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: x.title || "", body: x.body, tags: Array.isArray(x.tags) ? x.tags : [], created: x.created || Date.now(), updated: x.updated || Date.now() }); }); save("chatstrongbox", items); draw(); toast("Imported"); } catch (err) { toast("Not a valid ChatStrongbox JSON"); } e.target.value = ""; };
  draw();
}

/* =========================================================
   PointLatch
   ========================================================= */
function PointLatch(root) {
  let receipts = load("pointlatch", []);
  let fileInfo = null;
  root.innerHTML = `<div class="card"><h2>🔒 PointLatch</h2><p class="sub">Create a SHA-256 fingerprint of any text or file with a timestamp — proof it existed in this exact form at that moment. Hashes are computed on this device with Web Crypto.</p>
  <label for="slText">Text</label><textarea id="slText" placeholder="Paste text, contract, idea, code…"></textarea>
  <div class="drop" id="slDrop">Or drop a file here / <u>choose a file</u><input type="file" id="slFile" hidden></div>
  <div class="grid2"><div><label for="slLabel">Label (optional)</label><input type="text" id="slLabel"></div><div><label for="slOwner">Owner / author (optional)</label><input type="text" id="slOwner"></div></div>
  <div class="row"><button class="btn" id="slRun">Create receipt</button><button class="btn ghost" id="slClearFile">Use text instead</button></div>
  <div id="slOut"></div></div>
  <div class="card"><h3>Receipt history</h3><ul class="list" id="slHist"></ul><div class="row"><button class="btn ghost sm" id="slAll">Export all receipts (JSON)</button></div>
  <h3>Verify</h3><p class="small muted">Re-hash text or a file and compare it to a saved receipt hash.</p><label for="slVerify">Hash to verify against</label><input type="text" id="slVerify" placeholder="sha256 hex"><div class="row"><button class="btn ghost sm" id="slVerifyBtn">Verify current text/file</button><span id="slVerifyOut"></span></div></div>` + packBox(TOOLS[6]);
  const g = (id) => $("#" + id, root);
  const drop = g("slDrop");
  drop.onclick = () => g("slFile").click();
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); }; drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove("over"); if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]); };
  g("slFile").onchange = (e) => { if (e.target.files[0]) setFile(e.target.files[0]); };
  async function setFile(f) { fileInfo = { name: f.name, size: f.size, type: f.type, buf: await f.arrayBuffer() }; drop.textContent = "File: " + f.name + " (" + f.size.toLocaleString() + " bytes)"; }
  g("slClearFile").onclick = () => { fileInfo = null; drop.innerHTML = 'Or drop a file here / <u>choose a file</u><input type="file" id="slFile" hidden>'; g("slFile").onchange = (e) => { if (e.target.files[0]) setFile(e.target.files[0]); }; };
  async function currentHash() { if (fileInfo) return { hash: await sha256Hex(fileInfo.buf), kind: "file", name: fileInfo.name, size: fileInfo.size }; const t = g("slText").value; if (!t) return null; return { hash: await sha256Hex(t), kind: "text", name: "(pasted text)", size: new TextEncoder().encode(t).length }; }
  function receiptText(r) { return ["POINTLATCH PROOF-OF-EXISTENCE RECEIPT", "-----------------------------------", "Label:      " + (r.label || "-"), "Owner:      " + (r.owner || "-"), "Source:     " + r.name + " [" + r.kind + "]", "Bytes:      " + r.size, "Algorithm:  SHA-256", "Hash:       " + r.hash, "Timestamp:  " + r.iso + " (" + r.local + ")", "Generator:  GuardAnvil PointLatch (browser-local)"].join("\n"); }
  function drawHist() { g("slHist").innerHTML = receipts.length ? receipts.slice().reverse().map((r) => '<li><div class="grow"><b>' + esc(r.label || r.name) + '</b><div class="small" style="word-break:break-all">' + esc(r.hash) + '</div><div class="small muted">' + esc(r.local) + '</div></div><button class="btn ghost sm" data-rcpt="' + esc(r.hash + r.iso) + '">TXT</button></li>').join("") : '<li class="muted">No receipts yet.</li>';
    $$("[data-rcpt]", g("slHist")).forEach((b) => b.onclick = () => { const r = receipts.find((x) => x.hash + x.iso === b.dataset.rcpt); download("pointlatch-receipt-" + stamp(new Date(r.iso)) + ".txt", receiptText(r)); }); }
  g("slRun").onclick = async () => {
    try { const c = await currentHash(); if (!c) { toast("Paste text or choose a file"); return; }
      const now = new Date(); const r = Object.assign(c, { label: g("slLabel").value.trim(), owner: g("slOwner").value.trim(), iso: now.toISOString(), local: now.toString(), algorithm: "SHA-256", generator: "GuardAnvil PointLatch" });
      receipts.push(r); if (receipts.length > 200) receipts = receipts.slice(-200); save("pointlatch", receipts);
      g("slOut").innerHTML = '<h3>Receipt</h3><div class="out" id="slRcpt">' + esc(receiptText(r)) + '</div><div class="row"><button class="btn sm" id="slTxt">Download .txt</button><button class="btn ghost sm" id="slJson">Download .json</button><button class="btn ghost sm" id="slCp">Copy hash</button></div>';
      g("slTxt").onclick = () => download("pointlatch-receipt-" + stamp(now) + ".txt", receiptText(r));
      g("slJson").onclick = () => download("pointlatch-receipt-" + stamp(now) + ".json", JSON.stringify(r, null, 2), "application/json");
      g("slCp").onclick = () => copyText(r.hash); drawHist();
    } catch (e) { toast(e.message); }
  };
  g("slAll").onclick = () => download("pointlatch-receipts-" + stamp() + ".json", JSON.stringify(receipts, null, 2), "application/json");
  g("slVerifyBtn").onclick = async () => { try { const c = await currentHash(); const want = g("slVerify").value.trim().toLowerCase(); if (!c || !want) { toast("Need content and a hash"); return; } const ok = c.hash === want; g("slVerifyOut").innerHTML = ok ? '<span class="pill ok">MATCH — unchanged</span>' : '<span class="pill bad">NO MATCH — content differs</span>'; } catch (e) { toast(e.message); } };
  drawHist();
}

/* =========================================================
   FileGuard
   ========================================================= */
function cleanText(s, o) {
  const stats = { linesIn: 0, linesOut: 0, dupes: 0, hidden: 0, quotes: 0, blanks: 0, trimmed: 0 };
  let t = s.replace(/\r\n?/g, "\n");
  if (o.hidden) { const before = t.length; t = t.replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/g, "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\u00A0/g, " "); stats.hidden = before - t.length + (s.match(/\u00A0/g) || []).length * 0; }
  if (o.quotes) { const b = t; t = t.replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB\u2033]/g, '"').replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'").replace(/[\u2013\u2014]/g, "-"); stats.quotes = Array.from(b).filter((c, i) => c !== t[i]).length; }
  let lines = t.split("\n"); stats.linesIn = lines.length;
  if (o.trim) lines = lines.map((l) => { const n = o.csv ? l.split(",").map((c) => c.trim()).join(",") : l.trim(); if (n !== l) stats.trimmed++; return n; });
  if (o.blanks) { const b = lines.length; lines = lines.filter((l) => l.trim() !== ""); stats.blanks = b - lines.length; }
  if (o.dedupe) { const seen = new Set(); const out = []; lines.forEach((l, i) => { const k = o.caseIns ? l.toLowerCase() : l; if (o.keepHeader && i === 0 && o.csv) { seen.add(k); out.push(l); return; } if (seen.has(k)) { stats.dupes++; return; } seen.add(k); out.push(l); }); lines = out; }
  stats.linesOut = lines.length;
  return { out: lines.join("\n"), stats };
}
function FileGuard(root) {
  const st = load("fileguard", { text: "" });
  root.innerHTML = `<div class="card"><h2>🧹 FileGuard</h2><p class="sub">Paste messy CSV, text or logs — or load a file. Deduplicate, trim, strip hidden/zero-width characters, normalize smart quotes, then download the clean result.</p>
  <label for="cfIn">Input</label><textarea id="cfIn"></textarea>
  <div class="row"><label class="btn ghost sm" style="margin:0;color:var(--fg)">Load file<input type="file" id="cfFile" hidden></label></div>
  <div class="row">
   <label style="margin:0"><input type="checkbox" id="cfDedupe" checked> Deduplicate lines</label>
   <label style="margin:0"><input type="checkbox" id="cfTrim" checked> Trim whitespace</label>
   <label style="margin:0"><input type="checkbox" id="cfHidden" checked> Strip hidden/control chars</label>
   <label style="margin:0"><input type="checkbox" id="cfQuotes" checked> Normalize quotes/dashes</label>
   <label style="margin:0"><input type="checkbox" id="cfBlanks"> Remove blank lines</label>
   <label style="margin:0"><input type="checkbox" id="cfCsv"> CSV mode (trim each cell, keep header)</label>
   <label style="margin:0"><input type="checkbox" id="cfCase"> Case-insensitive dedupe</label></div>
  <div class="row"><button class="btn" id="cfRun">Clean</button><button class="btn ghost" id="cfSample">Sample</button><button class="btn ghost" id="cfCopy">Copy</button><button class="btn" id="cfDl">Download clean file</button></div>
  <div id="cfStats"></div><h3>Clean output</h3><div class="out" id="cfOut"></div></div>` + packBox(TOOLS[7]);
  const g = (id) => $("#" + id, root); g("cfIn").value = st.text; let clean = "";
  function run() {
    const csv = g("cfCsv").checked;
    const o = { dedupe: g("cfDedupe").checked, trim: g("cfTrim").checked, hidden: g("cfHidden").checked, quotes: g("cfQuotes").checked, blanks: g("cfBlanks").checked, csv, keepHeader: csv, caseIns: g("cfCase").checked };
    const r = cleanText(g("cfIn").value, o); clean = r.out; save("fileguard", { text: g("cfIn").value });
    g("cfOut").textContent = clean; const s = r.stats;
    g("cfStats").innerHTML = '<div class="grid3" style="margin-top:12px;grid-template-columns:repeat(4,1fr)"><div class="stat"><b>' + s.linesIn + '</b><span>Lines in</span></div><div class="stat"><b>' + s.linesOut + '</b><span>Lines out</span></div><div class="stat"><b>' + s.dupes + '</b><span>Duplicates removed</span></div><div class="stat"><b>' + s.hidden + '</b><span>Hidden chars stripped</span></div></div>';
  }
  g("cfRun").onclick = run;
  g("cfSample").onclick = () => { g("cfIn").value = "name, email ,city\n  Tom , tom@example.com, Norwich\nJane,  jane@example.com ,Danielson \nJane,  jane@example.com ,Danielson \n“Smart quotes” and\u200B zero-width\n\nMike,mike@example.com, Putnam  "; g("cfCsv").checked = true; run(); };
  g("cfFile").onchange = async (e) => { const f = e.target.files[0]; if (f) { g("cfIn").value = await f.text(); if (/\.csv$/i.test(f.name)) g("cfCsv").checked = true; run(); } };
  g("cfCopy").onclick = () => copyText(clean);
  g("cfDl").onclick = () => download("fileguard-" + stamp() + (g("cfCsv").checked ? ".csv" : ".txt"), clean, g("cfCsv").checked ? "text/csv" : "text/plain");
  if (st.text) run();
}

/* =========================================================
   SyncGuard
   ========================================================= */
const RS_FILES = [["cursorrules", ".cursorrules"], ["claude", "CLAUDE.md"], ["agents", "AGENTS.md"], ["copilot", "copilot-instructions.md"]];
function rsRender(rules, meta, kind) {
  const list = rules.map((r) => r.trim()).filter(Boolean);
  const title = meta.title || "Project Rules";
  const bullets = list.map((r) => "- " + r.replace(/^[-*]\s+/, "")).join("\n");
  if (kind === "cursorrules") return "# " + title + "\n# Synced by GuardAnvil SyncGuard — edit the master list, not this file.\n\n" + bullets + "\n";
  if (kind === "claude") return "# " + title + "\n\nThis file provides guidance to Claude Code when working with code in this repository.\n\n## Rules\n\n" + bullets + "\n\n<!-- Synced by GuardAnvil SyncGuard -->\n";
  if (kind === "agents") return "# AGENTS.md — " + title + "\n\nInstructions for coding agents working in this repository.\n\n## Rules\n\n" + list.map((r, i) => (i + 1) + ". " + r.replace(/^[-*]\s+/, "")).join("\n") + "\n";
  return "# Copilot Instructions — " + title + "\n\nFollow these repository rules:\n\n" + bullets + "\n";
}
function SyncGuard(root) {
  const st = load("syncguard", { title: "My Project", rules: "Keep secrets and API keys out of code and commits.\nRun tests before every commit.\nPrefer small, focused changes with clear commit messages.\nNever delete files you did not create without asking." });
  let tab = "cursorrules";
  root.innerHTML = `<div class="card"><h2>📏 SyncGuard</h2><p class="sub">Write your master coding/bot rules once (one per line). Get live exports for .cursorrules, CLAUDE.md, AGENTS.md and copilot-instructions.md.</p>
  <label for="rsTitle">Project / rules title</label><input type="text" id="rsTitle">
  <label for="rsRules">Master rules (one per line)</label><textarea id="rsRules" style="min-height:170px"></textarea>
  <div class="tabs" id="rsTabs">${RS_FILES.map(([k, n]) => '<button data-rs="' + k + '">' + n + "</button>").join("")}</div>
  <div class="out" id="rsOut"></div>
  <div class="row"><button class="btn sm" id="rsDl">Download this file</button><button class="btn ghost sm" id="rsCopy">Copy</button><button class="btn ghost sm" id="rsAll">Download all 4</button></div></div>` + packBox(TOOLS[8]);
  const g = (id) => $("#" + id, root); g("rsTitle").value = st.title; g("rsRules").value = st.rules;
  const rules = () => g("rsRules").value.split("\n");
  function draw() { save("syncguard", { title: g("rsTitle").value, rules: g("rsRules").value }); $$("[data-rs]", root).forEach((b) => b.classList.toggle("active", b.dataset.rs === tab)); g("rsOut").textContent = rsRender(rules(), { title: g("rsTitle").value }, tab); }
  $$("[data-rs]", root).forEach((b) => b.onclick = () => { tab = b.dataset.rs; draw(); });
  g("rsTitle").oninput = draw; g("rsRules").oninput = draw;
  const fname = () => RS_FILES.find(([k]) => k === tab)[1];
  g("rsDl").onclick = () => download(fname(), g("rsOut").textContent, "text/markdown");
  g("rsCopy").onclick = () => copyText(g("rsOut").textContent);
  g("rsAll").onclick = () => RS_FILES.forEach(([k, n], i) => setTimeout(() => download(n, rsRender(rules(), { title: g("rsTitle").value }, k), "text/markdown"), i * 400));
  draw();
}

/* =========================================================
   ProbeGauge
   ========================================================= */
function jsonErrorLocation(text, err) {
  const m = /position (\d+)/.exec(err.message || "");
  if (!m) { const lm = /line (\d+) column (\d+)/.exec(err.message || ""); return lm ? { line: +lm[1], col: +lm[2] } : null; }
  const pos = +m[1]; const before = text.slice(0, pos); const line = before.split("\n").length; const col = pos - before.lastIndexOf("\n");
  return { line, col, pos };
}
function mcpDiagnose(text) {
  const findings = []; let cfg;
  try { cfg = JSON.parse(text); } catch (e) { return { ok: false, findings: [{ sev: "bad", msg: "JSON syntax error: " + e.message, loc: jsonErrorLocation(text, e) }], servers: 0 }; }
  findings.push({ sev: "ok", msg: "Valid JSON." });
  let servers = cfg && (cfg.mcpServers || cfg.servers || (cfg.mcp && cfg.mcp.servers));
  if (!servers && cfg && typeof cfg === "object" && !Array.isArray(cfg)) {
    const vals = Object.values(cfg);
    if (vals.length && vals.every((v) => v && typeof v === "object" && (v.command || v.url))) { servers = cfg; findings.push({ sev: "warn", msg: 'No "mcpServers" wrapper found — treating top-level keys as servers.' }); }
  }
  if (!servers || typeof servers !== "object" || Array.isArray(servers)) { findings.push({ sev: "bad", msg: 'No "mcpServers" object found.' }); return { ok: false, findings, servers: 0 }; }
  const names = Object.keys(servers);
  if (!names.length) findings.push({ sev: "warn", msg: "mcpServers is empty." });
  const seenCmd = {}; const lower = {};
  names.forEach((name) => {
    const s = servers[name];
    if (!s || typeof s !== "object" || Array.isArray(s)) { findings.push({ sev: "bad", msg: 'Server "' + name + '" is not an object.' }); return; }
    const ln = name.toLowerCase(); if (lower[ln] && lower[ln] !== name) findings.push({ sev: "warn", msg: 'Server names "' + lower[ln] + '" and "' + name + '" differ only by case.' }); lower[ln] = name;
    const hasCmd = typeof s.command === "string" && s.command.trim(); const hasUrl = typeof s.url === "string" && s.url.trim();
    if (!hasCmd && !hasUrl) findings.push({ sev: "bad", msg: 'Server "' + name + '" has neither "command" (stdio) nor "url" (remote).' });
    if (hasCmd && hasUrl) findings.push({ sev: "warn", msg: 'Server "' + name + '" sets both "command" and "url" — pick one transport.' });
    if (hasCmd) {
      if (/\s/.test(s.command.trim()) && !/[\\/]/.test(s.command)) findings.push({ sev: "warn", msg: 'Server "' + name + '": command contains spaces — put arguments in "args".' });
      if (s.args !== undefined && (!Array.isArray(s.args) || s.args.some((a) => typeof a !== "string"))) findings.push({ sev: "bad", msg: 'Server "' + name + '": "args" must be an array of strings.' });
      const sig = s.command + " " + JSON.stringify(s.args || []);
      if (seenCmd[sig]) findings.push({ sev: "warn", msg: 'Duplicate server: "' + name + '" runs the same command/args as "' + seenCmd[sig] + '".' }); else seenCmd[sig] = name;
      if (/^(npx|uvx)$/.test(s.command.trim()) && Array.isArray(s.args) && !s.args.includes("-y")) findings.push({ sev: "warn", msg: 'Server "' + name + '": ' + s.command + ' without "-y" may hang on an install prompt.' });
    }
    if (hasUrl) {
      try { const u = new URL(s.url); if (!/^https?:$/.test(u.protocol)) findings.push({ sev: "warn", msg: 'Server "' + name + '": url should be http(s).' }); if (u.protocol === "http:" && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname)) findings.push({ sev: "warn", msg: 'Server "' + name + '": remote url uses plain http.' }); }
      catch (e) { findings.push({ sev: "bad", msg: 'Server "' + name + '": url is not valid.' }); }
    }
    if (s.type && !["stdio", "http", "sse", "streamable-http", "streamableHttp"].includes(s.type)) findings.push({ sev: "warn", msg: 'Server "' + name + '": unknown transport type "' + s.type + '".' });
    if (s.transport && !["stdio", "http", "sse", "streamable-http"].includes(s.transport)) findings.push({ sev: "warn", msg: 'Server "' + name + '": unknown transport "' + s.transport + '".' });
    if (s.env !== undefined && (typeof s.env !== "object" || Array.isArray(s.env))) findings.push({ sev: "bad", msg: 'Server "' + name + '": "env" must be an object.' });
    if (s.disabled === true) findings.push({ sev: "warn", msg: 'Server "' + name + '" is disabled.' });
  });
  // secrets anywhere
  const secretRes = [[/\bsk-[A-Za-z0-9_\-]{16,}/g, "sk- API key"], [/\bgh[pousr]_[A-Za-z0-9]{20,}/g, "GitHub token"], [/\bxai-[A-Za-z0-9_\-]{16,}/g, "xAI key"], [/\bAKIA[0-9A-Z]{16}\b/g, "AWS access key"], [/\bxox[baprs]-[A-Za-z0-9\-]{10,}/g, "Slack token"], [/Bearer\s+[A-Za-z0-9._\-]{16,}/g, "Bearer token"]];
  secretRes.forEach(([re, label]) => { const m = text.match(re); if (m) findings.push({ sev: "bad", msg: "Secret leak: " + m.length + " " + label + "(s) in plain text — move to an environment variable." }); });
  const walk = (o, path) => { if (!o || typeof o !== "object") return; Object.keys(o).forEach((k) => { const v = o[k]; if (typeof v === "string" && /(key|token|secret|password|passwd|auth)/i.test(k) && v.length >= 8 && !/^\$\{|^\$env:|^env:|^<.*>$|^your[-_ ]/i.test(v) && !secretRes.some(([re]) => { re.lastIndex = 0; return re.test(v); })) findings.push({ sev: "warn", msg: 'Possible hard-coded credential in "' + path + k + '".' }); walk(v, path + k + "."); }); };
  walk(cfg, "");
  if (/\/\/|\/\*/.test(text.replace(/"[^"\n]*"/g, ""))) findings.push({ sev: "warn", msg: "Comments detected — strict JSON does not allow comments." });
  if (/",\s*[}\]]/.test(text)) findings.push({ sev: "warn", msg: "Trailing comma pattern detected." });
  const bad = findings.filter((f) => f.sev === "bad").length;
  if (!bad) findings.push({ sev: "ok", msg: "No blocking problems found." });
  return { ok: !bad, findings, servers: names.length };
}
function ProbeGauge(root) {
  const st = load("probegauge", { text: "" });
  root.innerHTML = `<div class="card"><h2>🩺 ProbeGauge</h2><p class="sub">Paste an mcp.json or config snippet: JSON syntax check with line/column, secret-leak scan, duplicate server check, and transport/command lint.</p>
  <label for="mdIn">mcp.json</label><textarea id="mdIn" style="min-height:200px"></textarea>
  <div class="row"><button class="btn" id="mdRun">Diagnose</button><button class="btn ghost" id="mdSample">Sample</button><button class="btn ghost" id="mdFmt">Format JSON</button></div>
  <div id="mdOut"></div></div>` + packBox(TOOLS[9]);
  const g = (id) => $("#" + id, root); g("mdIn").value = st.text;
  function run() {
    save("probegauge", { text: g("mdIn").value }); const r = mcpDiagnose(g("mdIn").value);
    const bad = r.findings.filter((f) => f.sev === "bad").length, warn = r.findings.filter((f) => f.sev === "warn").length;
    const health = Math.max(0, 100 - bad * 25 - warn * 8);
    g("mdOut").innerHTML = '<div class="grid3" style="margin-top:12px"><div class="stat"><b>' + health + '</b><span>Health score</span></div><div class="stat"><b>' + r.servers + '</b><span>Servers</span></div><div class="stat"><b>' + bad + " / " + warn + '</b><span>Errors / warnings</span></div></div><ul class="list" style="margin-top:10px">' + r.findings.map((f) => '<li><div class="grow"><span class="pill ' + (f.sev === "ok" ? "ok" : f.sev === "bad" ? "bad" : "") + '">' + (f.sev === "ok" ? "OK" : f.sev === "bad" ? "ERROR" : "WARN") + "</span>" + esc(f.msg) + (f.loc ? '<div class="small muted">Line ' + f.loc.line + ", column " + f.loc.col + "</div>" : "") + "</div></li>").join("") + "</ul>";
  }
  g("mdRun").onclick = run;
  g("mdSample").onclick = () => { g("mdIn").value = JSON.stringify({ mcpServers: { files: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "/home/me"] }, files2: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "/home/me"] }, remote: { url: "http://example.com/mcp", headers: { Authorization: "Bearer abcdefghijklmnopqrstuvwxyz" } }, broken: { args: [] }, github: { command: "npx", args: "-y server-github", env: { GITHUB_TOKEN: "ghp_ABCDEFGHIJKLMNOPQRSTUVWX1234" } } } }, null, 2); run(); };
  g("mdFmt").onclick = () => { try { g("mdIn").value = JSON.stringify(JSON.parse(g("mdIn").value), null, 2); run(); } catch (e) { toast("Can't format: invalid JSON"); } };
  if (st.text) run();
}

/* =========================================================
   VoiceEtch
   ========================================================= */
const VP_STEPS = [
  ["Quiet room", "Calibrate in the room where you'll normally use it, with typical background noise."],
  ["Same mic every time", "Use the same phone/headset mic you plan to trigger with."],
  ["Record 5–10 samples", "Say your wake phrase and 2–3 normal commands naturally, not shouted."],
  ["Vary your voice", "Include one softer and one faster sample so the profile tolerates real use."],
  ["Add impostor checks", "Test with a recording or another person speaking — they should be rejected."],
  ["Set the threshold", "Pick a match threshold that accepts you every time but rejects impostors."],
  ["Re-calibrate after changes", "New mic, cold/illness, or a new room → capture fresh samples."],
  ["Keep it local", "Store the voice profile only on your own device; never upload raw audio."]
];
function VoiceEtch(root) {
  const st = load("voiceetch", { checks: {}, phrases: [{ say: "Hey desk, take a note", does: "Start PocketDesk capture" }, { say: "Desk, log expense", does: "Add a bot-inbox expense task" }], samples: [] });
  root.innerHTML = `<div class="card"><h2>🗣️ VoiceEtch</h2><p class="sub">Interactive voice-profile calibration and speaker-gate checklist, plus a local phrase-template builder. Nothing leaves this device.</p>
  <h3>Calibration & speaker-gate checklist</h3><ul class="list" id="vpList"></ul><div class="bar"><i id="vpBar"></i></div><div class="small muted" id="vpPct" style="margin-top:4px"></div>
  <h3>Sample recorder (optional)</h3><p class="small muted">Records short samples in your browser to count calibration takes and play them back for review. Audio stays in memory on this device and is not uploaded.</p>
  <div class="row"><button class="btn" id="vpRec">● Record sample</button><button class="btn ghost" id="vpStop" disabled>■ Stop</button><span class="small muted" id="vpRecStat"></span></div><ul class="list" id="vpSamples"></ul></div>
  <div class="card"><h3>Phrase-template builder</h3>
  <div class="grid2"><div><label for="vpSay">When I say…</label><input type="text" id="vpSay" placeholder="Hey desk, start inspection"></div><div><label for="vpDoes">Do this…</label><input type="text" id="vpDoes" placeholder="Open inspection checklist and log time"></div></div>
  <div class="row"><button class="btn" id="vpAdd">Add phrase</button></div><ul class="list" id="vpPhrases"></ul>
  <div class="row"><button class="btn ghost sm" id="vpJson">Export JSON</button><button class="btn ghost sm" id="vpYaml">Export YAML</button><button class="btn ghost sm" id="vpMd">Export checklist .md</button></div></div>` + packBox(TOOLS[10]);
  const g = (id) => $("#" + id, root);
  function drawChecks() {
    g("vpList").innerHTML = VP_STEPS.map(([t, d], i) => '<li><label style="margin:0;display:flex;gap:10px;color:var(--fg);font-weight:400;cursor:pointer"><input type="checkbox" data-vp="' + i + '" ' + (st.checks[i] ? "checked" : "") + ' style="margin-top:4px"><span><b>' + esc(t) + '</b><div class="small muted">' + esc(d) + "</div></span></label></li>").join("");
    $$("[data-vp]", g("vpList")).forEach((c) => c.onchange = () => { st.checks[c.dataset.vp] = c.checked; save("voiceetch", st); drawChecks(); });
    const done = VP_STEPS.filter((_, i) => st.checks[i]).length, pct = Math.round(done / VP_STEPS.length * 100);
    g("vpBar").style.width = pct + "%"; g("vpPct").textContent = done + " / " + VP_STEPS.length + " complete (" + pct + "%)" + (pct === 100 ? " — speaker gate ready" : "");
  }
  function drawPhrases() {
    g("vpPhrases").innerHTML = st.phrases.length ? st.phrases.map((p, i) => '<li><div class="grow"><span class="pill">SAY</span>' + esc(p.say) + '<div><span class="pill ok">DO</span>' + esc(p.does) + '</div></div><button class="btn ghost sm" data-vprm="' + i + '">✕</button></li>').join("") : '<li class="muted">No phrases yet.</li>';
    $$("[data-vprm]", g("vpPhrases")).forEach((b) => b.onclick = () => { st.phrases.splice(+b.dataset.vprm, 1); save("voiceetch", st); drawPhrases(); });
  }
  g("vpAdd").onclick = () => { const say = g("vpSay").value.trim(), does = g("vpDoes").value.trim(); if (!say || !does) { toast("Fill both fields"); return; } st.phrases.push({ say, does }); save("voiceetch", st); g("vpSay").value = ""; g("vpDoes").value = ""; drawPhrases(); };
  let mr = null, chunks = [], t0 = 0;
  function drawSamples() { g("vpSamples").innerHTML = st.samples.map((s, i) => '<li><div class="grow">Sample ' + (i + 1) + ' <span class="small muted">' + s.secs + "s · " + esc(s.at) + "</span>" + (s.url ? '<audio controls src="' + s.url + '" style="width:100%;margin-top:4px"></audio>' : '<div class="small muted">(playback available only in this session)</div>') + "</div></li>").join("") + (st.samples.length ? '<li><button class="btn ghost sm" id="vpClearS">Clear samples</button></li>' : ""); const c = $("#vpClearS", root); if (c) c.onclick = () => { st.samples = []; save("voiceetch", Object.assign({}, st, { samples: [] })); drawSamples(); }; }
  g("vpRec").onclick = async () => {
    if (!navigator.mediaDevices || !window.MediaRecorder) { g("vpRecStat").textContent = "Recording not supported here — use the checklist."; return; }
    try { const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); chunks = []; mr = new MediaRecorder(stream); t0 = Date.now();
      mr.ondataavailable = (e) => chunks.push(e.data);
      mr.onstop = () => { stream.getTracks().forEach((t) => t.stop()); const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" }); st.samples.push({ secs: ((Date.now() - t0) / 1000).toFixed(1), at: new Date().toLocaleTimeString(), url: URL.createObjectURL(blob) }); save("voiceetch", Object.assign({}, st, { samples: st.samples.map((s) => ({ secs: s.secs, at: s.at })) })); g("vpRecStat").textContent = st.samples.length + " sample(s) — aim for 5–10"; g("vpRec").disabled = false; g("vpStop").disabled = true; drawSamples(); };
      mr.start(); g("vpRec").disabled = true; g("vpStop").disabled = false; g("vpRecStat").textContent = "Recording…";
    } catch (e) { g("vpRecStat").textContent = "Mic unavailable or denied."; }
  };
  g("vpStop").onclick = () => { if (mr && mr.state !== "inactive") mr.stop(); };
  const exportObj = () => ({ app: "GuardAnvil VoiceEtch", exported: new Date().toISOString(), calibration: VP_STEPS.map(([t], i) => ({ step: t, done: !!st.checks[i] })), phrases: st.phrases });
  g("vpJson").onclick = () => download("voiceetch-templates-" + stamp() + ".json", JSON.stringify(exportObj(), null, 2), "application/json");
  g("vpYaml").onclick = () => { const y = "app: GuardAnvil VoiceEtch\nphrases:\n" + st.phrases.map((p) => "  - say: " + JSON.stringify(p.say) + "\n    does: " + JSON.stringify(p.does)).join("\n") + "\n"; download("voiceetch-templates-" + stamp() + ".yaml", y, "text/yaml"); };
  g("vpMd").onclick = () => download("voiceetch-checklist-" + stamp() + ".md", "# VoiceEtch — Calibration Checklist\n\n" + VP_STEPS.map(([t, d], i) => "- [" + (st.checks[i] ? "x" : " ") + "] **" + t + "** — " + d).join("\n") + "\n\n## Phrase templates\n\n| Say | Do |\n|---|---|\n" + st.phrases.map((p) => "| " + p.say + " | " + p.does + " |").join("\n") + "\n", "text/markdown");
  drawChecks(); drawPhrases(); drawSamples();
}

/* =========================================================
   BenchGavel — local 3-bot boardroom
   ========================================================= */
const Q_BOARDS = {
  founder: { name: "Founder C-Suite", roles: [["Strategist", "growth"], ["CFO", "money"], ["Skeptic", "risk"]] },
  redteam: { name: "Red-Team Idea Killer", roles: [["Market Skeptic", "demand"], ["Operator", "execution"], ["Devil's Advocate", "risk"]] },
  pricing: { name: "Offer & Pricing Board", roles: [["Pricing Analyst", "money"], ["Buyer Voice", "demand"], ["Margin Hawk", "money"]] },
  code: { name: "Code / PR Review", roles: [["Architect", "execution"], ["Security Reviewer", "risk"], ["Maintainer", "quality"]] },
  launch: { name: "Launch & Growth Sprint", roles: [["Growth Lead", "growth"], ["Customer Advocate", "demand"], ["Risk Officer", "risk"]] }
};
const Q_LENS = {
  growth: { pro: ["opens a new revenue channel", "can be tested cheaply with a landing page first", "compounds if early buyers refer others"], con: ["needs a clear distribution channel", "growth stalls without proof of demand"] },
  money: { pro: ["upfront payment keeps cash flow positive", "near-zero overhead protects margin", "pricing can be tiered to lift average order"], con: ["price must cover support time and refunds", "watch fee drag on small transactions"] },
  risk: { pro: ["risk is manageable if claims stay honest", "a small pilot limits downside"], con: ["check legal, platform and refund risk before launch", "a single bad review can hurt trust early", "avoid anything that depends on one platform"] },
  demand: { pro: ["solves a pain people already pay to fix", "buyers understand the benefit in one sentence"], con: ["is the buyer actually searching for this?", "free alternatives may cap willingness to pay"] },
  execution: { pro: ["scope is small enough to ship fast", "can run mostly automated"], con: ["support load could grow with users", "edge cases need testing before launch"] },
  quality: { pro: ["clear scope makes quality measurable", "simple design is easier to maintain"], con: ["needs tests for failure cases", "documentation must match what ships"] }
};
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function benchgavelRun(boardKey, pitch, maxTurns) {
  const board = Q_BOARDS[boardKey]; const p = pitch.trim();
  const words = p.toLowerCase().match(/[a-z][a-z'-]{3,}/g) || [];
  const stop = new Set(["that", "this", "with", "from", "have", "will", "would", "should", "about", "their", "there", "they", "them", "into", "your", "what", "when", "make", "just", "like", "than", "then", "also", "been", "were", "more", "some", "only", "very", "want", "need"]);
  const kw = Array.from(new Set(words.filter((w) => !stop.has(w)))).slice(0, 4);
  const topic = "\u201c" + (p.length > 70 ? p.slice(0, 67).replace(/\s+\S*$/, "") + "\u2026" : p) + "\u201d";
  const seed = hashStr(boardKey + "|" + p);
  const signals = { money: /\$|price|pricing|profit|revenue|cost|margin|sell/i.test(p), demand: /customer|buyer|client|user|market/i.test(p), risk: /legal|risk|privacy|refund|ban/i.test(p), auto: /automat|offline|bot/i.test(p) };
  const turns = []; const votes = {};
  board.roles.forEach((r) => { votes[r[0]] = 0; });
  const rounds = Math.max(1, Math.floor(maxTurns / board.roles.length));
  let n = 0;
  for (let round = 0; round < rounds && n < maxTurns; round++) {
    for (let ri = 0; ri < board.roles.length && n < maxTurns; ri++, n++) {
      const [role, lens] = board.roles[ri]; const L = Q_LENS[lens];
      const pick = (arr, k) => arr[(seed + k * 7 + round * 3 + ri) % arr.length];
      let stance, text;
      const bias = (lens === "risk" ? -1 : 0) + (signals.money && lens === "money" ? 1 : 0) + (signals.demand && lens === "demand" ? 1 : 0) + (signals.auto && lens === "execution" ? 1 : 0) + (signals.risk && lens === "risk" ? -1 : 0);
      const roll = ((seed >> (round + ri)) % 5) + bias;
      if (round === 0) {
        if (roll >= 3) { stance = "FOR"; text = "On " + topic + ": this " + pick(L.pro, 1) + ". I'd back a small first version."; votes[role] += 1; }
        else if (roll <= 1) { stance = "AGAINST"; text = "On " + topic + ": " + pick(L.con, 2) + ". I'd hold until that's answered."; votes[role] -= 1; }
        else { stance = "MIXED"; text = "On " + topic + ": it " + pick(L.pro, 3) + ", but " + pick(L.con, 4) + "."; }
      } else {
        const prev = turns[turns.length - 1];
        if (roll >= 2) { stance = "FOR"; text = "Building on " + prev.role + "'s point, the upside is that it " + pick(L.pro, round + 5) + ". Suggest: define one success metric before launch."; votes[role] += 1; }
        else { stance = "AGAINST"; text = "Pushing back on " + prev.role + ": " + pick(L.con, round + 6) + ". Suggest: run a no-cost test first."; votes[role] -= 1; }
      }
      turns.push({ n: n + 1, role, stance, text });
    }
  }
  const total = Object.values(votes).reduce((a, b) => a + b, 0);
  const verdict = total >= 2 ? "GO" : total <= -2 ? "NO-GO" : "GO WITH CONDITIONS";
  const risks = Array.from(new Set(turns.filter((t) => t.stance !== "FOR").map((t) => t.text.replace(/^.*?On [^:]+: /, "").replace(/^(Pushing back on [^.]+\. )/, "")))).slice(0, 3);
  return { board: board.name, pitch: p, turns, votes, total, verdict, risks, maxTurns };
}
function benchgavelMemo(r) {
  return "# BenchGavel Decision Memo — " + r.board + "\n\n_Generated " + new Date().toLocaleString() + " by GuardAnvil BenchGavel (browser-local)_\n\n## Pitch\n\n> " + r.pitch.replace(/\n/g, "\n> ") + "\n\n## Debate (" + r.turns.length + " turns, cap " + r.maxTurns + ")\n\n" + r.turns.map((t) => t.n + ". **" + t.role + "** _(" + t.stance + ")_ — " + t.text).join("\n") + "\n\n## Votes\n\n| Role | Score |\n|---|---|\n" + Object.keys(r.votes).map((k) => "| " + k + " | " + (r.votes[k] > 0 ? "+" : "") + r.votes[k] + " |").join("\n") + "\n| **Total** | **" + (r.total > 0 ? "+" : "") + r.total + "** |\n\n## Chair Verdict: " + r.verdict + "\n\n" + (r.verdict === "GO" ? "The board supports moving ahead. Ship a small version and measure." : r.verdict === "NO-GO" ? "The board does not support this as pitched. Rework the weak points below before revisiting." : "Proceed only after addressing the conditions below with a low-cost test.") + "\n\n### Conditions / open risks\n\n" + (r.risks.length ? r.risks.map((x) => "- " + x).join("\n") : "- None raised.") + "\n\n_Note: the in-app board uses local rule-based debate roles. The full BenchGavel desktop pack runs real model-backed boards with your own keys._\n";
}
function BenchGavel(root) {
  const st = load("benchgavel", { board: "founder", pitch: "", turns: 6, last: null });
  root.innerHTML = `<div class="card"><h2>⚖️ BenchGavel</h2><p class="sub">Quick 3-bot boardroom debate. Pick a board, type your pitch, and run a turn-capped local debate for a Chair verdict and a downloadable decision memo. Runs entirely on this device.</p>
  <label for="qBoard">Board</label><select id="qBoard">${Object.keys(Q_BOARDS).map((k) => '<option value="' + k + '">' + Q_BOARDS[k].name + " — " + Q_BOARDS[k].roles.map((r) => r[0]).join(", ") + "</option>").join("")}</select>
  <label for="qPitch">Your pitch / decision</label><textarea id="qPitch" placeholder="e.g. Sell a $29 offline voice-to-action tool to contractors"></textarea>
  <label for="qTurns">Max turns (turn cap)</label><select id="qTurns"><option>3</option><option>6</option><option>9</option><option>12</option></select>
  <div class="row"><button class="btn" id="qRun">Run boardroom</button><button class="btn ghost" id="qSample">Sample pitch</button></div></div><div id="qOut"></div>` + packBox(TOOLS[11]);
  const g = (id) => $("#" + id, root); g("qBoard").value = st.board; g("qPitch").value = st.pitch; g("qTurns").value = String(st.turns);
  function render(r) {
    g("qOut").innerHTML = '<div class="card"><h3>' + esc(r.board) + " debate</h3>" + r.turns.map((t) => '<div class="turn"><b>' + esc(t.role) + '</b> <span class="pill ' + (t.stance === "FOR" ? "ok" : t.stance === "AGAINST" ? "bad" : "") + '">' + t.stance + "</span><div>" + esc(t.text) + "</div></div>").join("") +
      '<h3>Chair Verdict</h3><div class="stat"><b>' + r.verdict + "</b><span>Board score " + (r.total > 0 ? "+" : "") + r.total + "</span></div>" +
      '<div class="row"><button class="btn sm" id="qDl">Download Decision Memo (.md)</button><button class="btn ghost sm" id="qCp">Copy memo</button></div><h3>Memo preview</h3><div class="out">' + esc(benchgavelMemo(r)) + "</div></div>";
    g("qDl").onclick = () => download("benchgavel-decision-memo-" + stamp() + ".md", benchgavelMemo(r), "text/markdown");
    g("qCp").onclick = () => copyText(benchgavelMemo(r));
  }
  g("qRun").onclick = () => { const pitch = g("qPitch").value.trim(); if (pitch.length < 8) { toast("Describe your pitch first"); return; } const r = benchgavelRun(g("qBoard").value, pitch, +g("qTurns").value); save("benchgavel", { board: g("qBoard").value, pitch, turns: +g("qTurns").value, last: r }); render(r); };
  g("qSample").onclick = () => { g("qPitch").value = "Sell a $29 offline voice-to-action tool to contractors who dictate notes while driving."; };
  if (st.last) render(st.last);
}

/* =========================================================
   Shell: nav, routing, install, offline
   ========================================================= */
function packBox(tool) {
  const links = [];
  if (tool.page) links.push('<a class="btn ghost sm" href="' + tool.page + '">Product page</a>');
  links.push('<a class="btn sm" href="' + tool.pack + '" target="_blank" rel="noopener">Get the full ' + esc(tool.name) + ' desktop/CLI pack →</a>');
  return '<div class="pack"><span>This in-app version runs locally in your browser. ' + (tool.pack === ALL_ACCESS ? "The full pack is included in GuardAnvil All-Access ($119/yr or $199 Lifetime)." : "") + '</span><span class="row" style="margin:0">' + links.join("") + "</span></div>";
}
const RENDER = { pocketdesk: PocketDesk, scrubcloak: ScrubCloak, draftguard: DraftGuard, promptcrimp: PromptCrimp, fusebrake: FuseBrake, chatstrongbox: ChatStrongbox, pointlatch: PointLatch, fileguard: FileGuard, syncguard: SyncGuard, probegauge: ProbeGauge, voiceetch: VoiceEtch, benchgavel: BenchGavel };
function home() {
  $("#view").innerHTML = '<div class="card"><h2>GuardAnvil App Suite</h2><p class="sub">12 offline tools in one installable app for Android, iPhone, Mac and Windows. Everything runs in your browser — no account, no uploads, works offline once installed.</p><div class="home-grid">' + TOOLS.map((t) => '<button class="tile" data-go="' + t.id + '"><span class="ic">' + t.ic + "</span><b>" + esc(t.name) + "</b><span>" + esc(t.desc) + "</span></button>").join("") + "</div><div class='card' style='margin-top:12px'><b>&#8618; PayHop</b> <span class='sub'>Mobile Checkout-Hop Audit &amp; Client Leak-Report Kit — read-only GET checkout redirect &amp; latency audit, HTML + 2-page PDF report. Included in GuardAnvil All-Access.</span> <a class='btn ghost sm' href='/payhop/'>PayHop product page →</a></div></div>";
  $$("[data-go]").forEach((b) => b.onclick = () => go(b.dataset.go));
}
function go(id) { if (location.hash.slice(1) !== id) location.hash = id; else route(); }
const LEGACY_IDS = { safepaste: "scrubcloak", tokentrim: "promptcrimp", burnguard: "fusebrake", threadvault: "chatstrongbox", snaplock: "pointlatch", quorum: "benchgavel", voiceprint: "voiceetch", "voiceprint-macro": "voiceetch", mcpdoctor: "probegauge", "mcp-doctor": "probegauge" };
function route() {
  let id = location.hash.slice(1);
  if (LEGACY_IDS[id]) { id = LEGACY_IDS[id]; history.replaceState(null, "", "#" + id); }
  const tool = TOOLS.find((t) => t.id === id);
  $$(".tool").forEach((b) => b.classList.toggle("active", b.dataset.id === (tool ? id : "home")));
  if (!tool) { home(); document.title = "GuardAnvil — Tools That Stay Yours"; window.scrollTo(0, 0); return; }
  $("#view").innerHTML = "";
  try { RENDER[id]($("#view")); } catch (e) { $("#view").innerHTML = '<div class="card"><h2>' + esc(tool.name) + '</h2><p class="pill bad">Error: ' + esc(e.message) + "</p></div>"; console.error(e); }
  document.title = tool.name + " · GuardAnvil";
  window.scrollTo(0, 0);
}
function buildNav() {
  $("#toolNav").innerHTML = '<button class="tool" data-id="home"><span class="ic">🏠</span>All tools</button>' + TOOLS.map((t) => '<button class="tool" data-id="' + t.id + '" data-name="' + esc((t.name + " " + t.desc).toLowerCase()) + '"><span class="ic">' + t.ic + "</span>" + esc(t.name) + "</button>").join("");
  $$(".tool").forEach((b) => b.onclick = () => go(b.dataset.id));
  $("#search").oninput = (e) => { const q = e.target.value.trim().toLowerCase(); $$(".tool[data-name]").forEach((b) => b.classList.toggle("hidden", !!q && !b.dataset.name.includes(q))); };
  $("#search").onkeydown = (e) => { if (e.key === "Enter") { const first = $(".tool[data-name]:not(.hidden)"); if (first) { go(first.dataset.id); e.target.blur(); } } };
}
window.addEventListener("hashchange", route);

/* Install */
let deferredPrompt = null;
const installBtn = $("#installBtn");
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredPrompt = e; if (!isStandalone()) installBtn.hidden = false; });
window.addEventListener("appinstalled", () => { installBtn.hidden = true; deferredPrompt = null; toast("GuardAnvil installed"); });
if (isIOS && !isStandalone()) { installBtn.hidden = false; }
installBtn.onclick = async () => {
  if (deferredPrompt) { deferredPrompt.prompt(); const c = await deferredPrompt.userChoice; deferredPrompt = null; if (c && c.outcome === "accepted") installBtn.hidden = true; return; }
  if (isIOS) { $("#iosHint").hidden = !$("#iosHint").hidden; return; }
  toast("Use your browser menu → Install app / Add to Home screen");
};
if (!isStandalone() && !isIOS) { /* show fallback install hint button on desktop browsers without prompt yet */ setTimeout(() => { if (!deferredPrompt && !isStandalone()) installBtn.hidden = false; }, 2500); }

/* Offline badge + service worker */
const badge = $("#offlineBadge");
let swReady = false;
function updateBadge() {
  if (!navigator.onLine) { badge.textContent = "● Offline — app works"; badge.className = "badge off"; }
  else if (swReady) { badge.textContent = "● Offline Ready"; badge.className = "badge ok"; }
  else { badge.textContent = "● Online"; badge.className = "badge"; }
}
window.addEventListener("online", updateBadge); window.addEventListener("offline", updateBadge);
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js", { scope: "./" }).then((reg) => navigator.serviceWorker.ready.then(() => { swReady = true; updateBadge(); })).catch(() => updateBadge());
  });
}
updateBadge();

buildNav();
route();

/* expose pure functions for testing */
window.GuardAnvilApp = { walkieConfirm, botInboxJSON, parseRamble, buildICS, safeScrub, safeRestore, draftLint, trimPrompt, estTokens, cleanText, rsRender, mcpDiagnose, benchgavelRun, benchgavelMemo, TOOLS };
})();
