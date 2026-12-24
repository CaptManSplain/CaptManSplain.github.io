/*!
 * CT Web Rescue Hours Widget v1 — renders a live hours table, Snow/Holiday banner,
 * and Schema.org OpeningHoursSpecification JSON-LD from a canonical hours.json.
 * Copyright (c) 2026 Thomas Coady / CT Web Rescue. All Rights Reserved. Proprietary.
 *
 * Embed:
 *   <div data-ctwr-hours data-src="https://ctwebrescue.com/hours/sample-hours.json"></div>
 *   <script src="https://ctwebrescue.com/hours/hours-widget.js" defer></script>
 */
(function () {
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined") return;

  var DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
  var LABELS = { monday: "Monday", tuesday: "Tuesday", wednesday: "Wednesday", thursday: "Thursday", friday: "Friday", saturday: "Saturday", sunday: "Sunday" };
  var SCHEMA_DAYS = { monday: "Monday", tuesday: "Tuesday", wednesday: "Wednesday", thursday: "Thursday", friday: "Friday", saturday: "Saturday", sunday: "Sunday" };
  var STYLE_ID = "ctwr-hours-style";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function tz(data) { return (data && data.timezone) || "America/New_York"; }

  // Returns {date:"YYYY-MM-DD", day:"monday", minutes:int} for "now" in the business timezone.
  function nowInTz(zone, now) {
    now = now || new Date();
    var parts;
    try {
      parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
    } catch (e) {
      parts = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "2-digit", day: "2-digit", weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
    }
    var o = {};
    parts.forEach(function (p) { o[p.type] = p.value; });
    var h = parseInt(o.hour, 10); if (h === 24) h = 0;
    return { date: o.year + "-" + o.month + "-" + o.day, day: String(o.weekday).toLowerCase(), minutes: h * 60 + parseInt(o.minute, 10) };
  }

  function toMin(t) {
    if (!t || !/^\d{1,2}:\d{2}$/.test(t)) return null;
    var a = t.split(":"); return parseInt(a[0], 10) * 60 + parseInt(a[1], 10);
  }

  function fmt(t) {
    var m = toMin(t); if (m == null) return "";
    var h = Math.floor(m / 60), mm = m % 60;
    if (h === 24) return "Midnight";
    var ap = h >= 12 ? "PM" : "AM"; var h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ":" + (mm < 10 ? "0" : "") + mm + " " + ap;
  }

  function fmtDate(d) {
    var a = String(d).split("-");
    if (a.length !== 3) return d;
    var dt = new Date(Date.UTC(+a[0], +a[1] - 1, +a[2], 12));
    return dt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  }

  function specials(data) {
    return (Array.isArray(data.special_hours) ? data.special_hours : []).filter(function (s) { return s && /^\d{4}-\d{2}-\d{2}$/.test(s.date || ""); });
  }

  function effectiveFor(data, date, day) {
    var sp = specials(data).filter(function (s) { return s.date === date; })[0];
    if (sp) return { closed: !!sp.closed || !sp.open || !sp.close, open: sp.open, close: sp.close, special: sp };
    var r = (data.regular_hours || {})[day] || { closed: true };
    return { closed: !!r.closed || !r.open || !r.close, open: r.open, close: r.close, special: null };
  }

  function hoursText(e) { return e.closed ? "Closed" : fmt(e.open) + " – " + fmt(e.close); }

  function activeBanner(data, today) {
    var sp = specials(data).filter(function (s) { return s.date === today.date; })[0];
    if (sp) {
      var msg = sp.banner || (sp.closed ? "Closed today" : "Special hours today: " + hoursText({ closed: false, open: sp.open, close: sp.close }));
      return { kind: sp.kind || "holiday", message: msg };
    }
    var b = data.banner || {};
    if (b.enabled && b.message && (!b.date || b.date === today.date)) return { kind: b.kind || "notice", message: b.message };
    return null;
  }

  function buildJsonLd(data) {
    var biz = data.business || {};
    var ld = { "@context": "https://schema.org", "@type": "LocalBusiness", name: biz.name || "" };
    if (biz.phone) ld.telephone = biz.phone;
    if (biz.website) ld.url = biz.website;
    ld.openingHoursSpecification = [];
    DAYS.forEach(function (d) {
      var r = (data.regular_hours || {})[d];
      if (!r || r.closed || !r.open || !r.close) return;
      ld.openingHoursSpecification.push({ "@type": "OpeningHoursSpecification", dayOfWeek: "https://schema.org/" + SCHEMA_DAYS[d], opens: r.open, closes: r.close });
    });
    var sp = specials(data);
    if (sp.length) {
      ld.specialOpeningHoursSpecification = sp.map(function (s) {
        var closed = !!s.closed || !s.open || !s.close;
        return { "@type": "OpeningHoursSpecification", validFrom: s.date, validThrough: s.date, opens: closed ? "00:00" : s.open, closes: closed ? "00:00" : s.close };
      });
    }
    return ld;
  }

  function injectJsonLd(data, el) {
    if (el && el.getAttribute("data-jsonld") === "false") return;
    var id = "ctwr-hours-jsonld";
    var old = document.getElementById(id);
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var s = document.createElement("script");
    s.type = "application/ld+json"; s.id = id;
    s.text = JSON.stringify(buildJsonLd(data));
    (document.head || document.documentElement).appendChild(s);
  }

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var css = ".ctwr-hours{font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:inherit;max-width:520px;line-height:1.45}" +
      ".ctwr-hours *{box-sizing:border-box}" +
      ".ctwr-hours-banner{padding:12px 14px;border-radius:12px;margin:0 0 12px;font-weight:700;background:#F5B301;color:#0B1220;border:2px solid #0B1220}" +
      ".ctwr-hours-banner[data-kind=snow]{background:#DBEAFE;border-color:#1D4ED8;color:#0B1220}" +
      ".ctwr-hours-status{font-weight:700;margin:0 0 8px}" +
      ".ctwr-hours-status .open{color:#0F766E}.ctwr-hours-status .closed{color:#B91C1C}" +
      ".ctwr-hours table{width:100%;border-collapse:collapse}" +
      ".ctwr-hours td{padding:7px 4px;border-bottom:1px solid rgba(127,127,127,.3)}" +
      ".ctwr-hours td:last-child{text-align:right;white-space:nowrap}" +
      ".ctwr-hours tr.today td{font-weight:800}" +
      ".ctwr-hours tr.special td:last-child{color:#B45309}" +
      ".ctwr-hours-title{font-size:1.1em;font-weight:800;margin:0 0 6px}";
    var st = document.createElement("style"); st.id = STYLE_ID; st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }

  function render(el, data, now) {
    injectStyle();
    var today = nowInTz(tz(data), now);
    var eff = effectiveFor(data, today.date, today.day);
    var banner = activeBanner(data, today);
    var isOpen = !eff.closed && today.minutes >= toMin(eff.open) && today.minutes < toMin(eff.close);
    var html = '<div class="ctwr-hours">';
    if (banner) html += '<div class="ctwr-hours-banner" data-kind="' + esc(banner.kind) + '" role="status">' + esc(banner.message) + "</div>";
    if (data.business && data.business.name && el.getAttribute("data-show-name") !== "false") html += '<p class="ctwr-hours-title">' + esc(data.business.name) + "</p>";
    html += '<p class="ctwr-hours-status">Today: ' + esc(hoursText(eff)) + (eff.closed ? "" : ' · <span class="' + (isOpen ? "open" : "closed") + '">' + (isOpen ? "Open now" : "Closed now") + "</span>") + "</p>";
    html += "<table><tbody>";
    DAYS.forEach(function (d) {
      var r = (data.regular_hours || {})[d] || { closed: true };
      var e = { closed: !!r.closed || !r.open || !r.close, open: r.open, close: r.close };
      var isToday = d === today.day;
      var special = isToday && eff.special;
      if (special) e = eff;
      var cls = isToday ? (special ? ' class="today special"' : ' class="today"') : "";
      html += "<tr" + cls + "><td>" + LABELS[d] + (isToday ? " (today)" : "") + (special ? " · " + esc(eff.special.label || "Special hours") : "") + "</td><td>" + esc(hoursText(e)) + "</td></tr>";
    });
    html += "</tbody></table>";
    var upcoming = specials(data).filter(function (s) { return s.date >= today.date; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }).slice(0, 5);
    if (upcoming.length) {
      html += '<p class="ctwr-hours-title" style="margin-top:10px">Special hours</p><table><tbody>';
      upcoming.forEach(function (s) {
        var e = { closed: !!s.closed || !s.open || !s.close, open: s.open, close: s.close };
        html += '<tr class="special"><td>' + esc(fmtDate(s.date)) + (s.label ? " · " + esc(s.label) : "") + "</td><td>" + esc(hoursText(e)) + "</td></tr>";
      });
      html += "</tbody></table>";
    }
    html += '<p style="font-size:.8em;opacity:.75;margin:6px 0 0">All times Eastern.</p></div>';
    el.innerHTML = html;
    injectJsonLd(data, el);
  }

  function resolveSrc(el) {
    var src = el.getAttribute("data-src");
    if (src) return src;
    var scripts = document.querySelectorAll('script[src*="hours-widget.js"]');
    var base = scripts.length ? scripts[scripts.length - 1].src : window.location.href;
    return new URL("sample-hours.json", base).href;
  }

  function mount(el) {
    if (el.getAttribute("data-ctwr-mounted") === "1") return;
    if (el.getAttribute("data-manual") === "true") { el.setAttribute("data-ctwr-mounted", "1"); return; }
    el.setAttribute("data-ctwr-mounted", "1");
    var inline = el.getAttribute("data-hours");
    if (inline) { try { render(el, JSON.parse(inline)); } catch (e) { el.textContent = "Hours unavailable."; } return; }
    fetch(resolveSrc(el), { cache: "no-cache", credentials: "omit" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (data) { render(el, data); })
      .catch(function () { el.innerHTML = '<div class="ctwr-hours"><p>Hours unavailable right now. Please call us.</p></div>'; });
  }

  function init() {
    var els = document.querySelectorAll("[data-ctwr-hours]");
    for (var i = 0; i < els.length; i++) mount(els[i]);
  }

  window.CTWRHours = { render: render, buildJsonLd: buildJsonLd, nowInTz: nowInTz, init: init, version: "1.0.0" };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
