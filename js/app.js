// PadiPadi app: views, games and progress. No frameworks; renders with plain DOM.
(function () {
  "use strict";

  const DATA = window.PP_DATA;
  const B = window.PPBuilder;
  const view = document.getElementById("view");

  // ---------- saved state ----------
  const KEY = "padipadi-v1";
  const DEFAULTS = {
    settings: { theme: "light", showTl: true, showTe: true, adult: false, goal: 50, lTamilOnly: false, lSlow: true, lPause: "med", mLang: "en" },
    xp: 0,
    days: {}, // day number -> XP earned that day
    streak: { count: 0, last: -1, best: 0 },
    cards: {}, // sentence id -> { b: box 0..5, due: day number }
  };
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || "{}");
      return {
        settings: Object.assign({}, DEFAULTS.settings, s.settings),
        xp: s.xp || 0,
        days: s.days || {},
        streak: Object.assign({}, DEFAULTS.streak, s.streak),
        cards: s.cards || {},
      };
    } catch (e) {
      return JSON.parse(JSON.stringify(DEFAULTS));
    }
  }
  let S = load();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage full/blocked */ }
  }

  const today = () => {
    const d = new Date();
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  };
  const xpToday = () => S.days[today()] || 0;

  function addXP(n) {
    const t = today();
    S.xp += n;
    S.days[t] = (S.days[t] || 0) + n;
    // Keep ~2 months of day history.
    Object.keys(S.days).forEach((k) => { if (Number(k) < t - 60) delete S.days[k]; });
    if (S.streak.last !== t) {
      S.streak.count = S.streak.last === t - 1 ? S.streak.count + 1 : 1;
      S.streak.last = t;
      S.streak.best = Math.max(S.streak.best, S.streak.count);
    }
    save();
    updateHeader(true);
    if (S.days[t] >= S.settings.goal && S.days[t] - n < S.settings.goal) {
      toast("🎯 Daily goal reached!");
      confetti();
    }
  }

  // ---------- spaced repetition (Leitner boxes) ----------
  const INTERVALS = [0, 1, 2, 4, 7, 15]; // days until a card is due again, per box
  const MASTERED = 3;
  function markCard(id, ok) {
    const c = S.cards[id] || { b: 0, due: today() };
    c.b = ok ? Math.min(c.b + 1, 5) : 1;
    c.due = today() + (ok ? INTERVALS[c.b] : 0);
    S.cards[id] = c;
    save();
  }
  const isMastered = (id) => (S.cards[id] ? S.cards[id].b >= MASTERED : false);
  // Due and new cards first, then the weakest; shuffled within each group.
  function pickCards(list, n) {
    const t = today();
    const scored = list.map((s) => {
      const c = S.cards[s.id];
      const due = !c || c.due <= t ? 0 : 1;
      return { s, k: due * 10 + (c ? c.b : -1) + Math.random() * 0.9 };
    });
    scored.sort((a, b) => a.k - b.k);
    return scored.slice(0, n).map((x) => x.s);
  }

  // ---------- helpers ----------
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => {
      if (v === null || v === undefined || v === false) return;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k === "style") el.setAttribute("style", v);
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    });
    kids.flat(Infinity).forEach((c) => {
      if (c === null || c === undefined || c === false) return;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    });
    return el;
  }
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const stripPunct = (w) => w.replace(/^[.,!?]+|[.,!?]+$/g, "");
  const catVars = (c) => `--c1:${c.colors[0]};--c2:${c.colors[1]}`;
  const visibleCats = () => DATA.categories.filter((c) => !c.adult || S.settings.adult);
  const catById = (id) => DATA.categories.find((c) => c.id === id);
  const allVisibleSentences = () => visibleCats().flatMap((c) => c.sentences.map((s) => Object.assign({ cat: c.id }, s)));
  const tlLine = (text) => (S.settings.showTl ? h("p", { class: "tl-line" }, text) : null);
  // Telugu is only a reference next to the English meaning (Tamil is what's being learned).
  const teLine = (s, tag) => (S.settings.showTe && s.te ? h(tag || "p", { class: "te-line", lang: "te" }, s.te) : null);

  let toastTimer;
  function toast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
  }

  function updateHeader(bump) {
    document.getElementById("xp").textContent = S.xp;
    document.getElementById("streak").textContent = S.streak.last >= today() - 1 ? S.streak.count : 0;
    if (bump) {
      const p = document.getElementById("xp-pill");
      p.classList.remove("bump");
      void p.offsetWidth;
      p.classList.add("bump");
    }
  }

  // ---------- speech ----------
  let taVoice = null;
  function findVoice() {
    if (!("speechSynthesis" in window)) return;
    taVoice = speechSynthesis.getVoices().find((v) => /^ta(-|_|$)/i.test(v.lang)) || null;
  }
  if ("speechSynthesis" in window) {
    findVoice();
    speechSynthesis.addEventListener("voiceschanged", findVoice);
  }
  function speak(text) {
    if (!("speechSynthesis" in window) || !taVoice) {
      toast("No Tamil voice on this device. Chrome on Android usually has one.");
      return;
    }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = taVoice;
    u.lang = taVoice.lang;
    u.rate = 0.9;
    speechSynthesis.speak(u);
  }
  const speakBtn = (text) =>
    h("button", { type: "button", class: "icon-btn", "aria-label": "Play the Tamil audio", onclick: (e) => { e.stopPropagation(); speak(text); } }, "🔊");

  // ---------- confetti ----------
  function confetti() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = document.getElementById("confetti");
    const ctx = canvas.getContext("2d");
    const W = (canvas.width = innerWidth), H = (canvas.height = innerHeight);
    const colors = ["#7c3aed", "#ec4899", "#f59e0b", "#10b981", "#3b82f6"];
    const parts = Array.from({ length: 140 }, () => ({
      x: W / 2 + (Math.random() - 0.5) * W * 0.3, y: H * 0.35,
      vx: (Math.random() - 0.5) * 12, vy: -Math.random() * 12 - 4,
      r: Math.random() * 6 + 3, c: colors[Math.floor(Math.random() * colors.length)], a: Math.random() * 6,
    }));
    const start = performance.now();
    (function frame(now) {
      const t = now - start;
      ctx.clearRect(0, 0, W, H);
      parts.forEach((p) => {
        p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.a += 0.2;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a);
        ctx.globalAlpha = Math.max(0, 1 - t / 1800);
        ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * 1.6);
        ctx.restore();
      });
      if (t < 1800) requestAnimationFrame(frame); else ctx.clearRect(0, 0, W, H);
    })(start);
  }

  // ---------- theme ----------
  function applyTheme() {
    const dark = S.settings.theme === "dark";
    if (dark) document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    const b = document.getElementById("theme-toggle");
    b.textContent = dark ? "☀️" : "🌙";
    b.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
  }
  document.getElementById("theme-toggle").addEventListener("click", () => {
    S.settings.theme = S.settings.theme === "dark" ? "light" : "dark";
    save();
    applyTheme();
  });

  // ---------- listen: passive audio, like a music player ----------
  // Each sentence plays Telugu meaning -> Tamil slow -> Tamil normal, with silent gaps
  // between. Gaps are real (silent) audio so the page keeps "playing" with the screen
  // locked. Clips come from audio/<id>.{te,tas,ta}.mp3 (tools/gen_audio.py).
  const PAUSES = { short: [500, 1000], med: [1200, 1800], long: [2200, 3200] }; // [between clips, between sentences] ms
  const ICON = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 6h2v12H6zM9.5 12L18 18V6z"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16 6h2v12h-2zM14.5 12L6 6v12z"/></svg>',
    shuffle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg>',
    moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg>',
  };
  const icon = (name, cls, label, onclick) => {
    const b = h("button", { type: "button", class: cls, "aria-label": label, onclick });
    b.innerHTML = ICON[name];
    return b;
  };
  const setIcon = (b, name) => { b.innerHTML = ICON[name]; };
  const L = {
    audio: new Audio(), cat: null, list: [], i: 0, steps: [], step: 0,
    playing: false, shuffle: false, sleepMin: 0, sleepTimer: 0, errors: 0, silence: {},
  };
  L.audio.preload = "auto";
  const lListeners = new Set();
  const lEmit = () => lListeners.forEach((f) => f());
  const lCur = () => L.list[L.i];
  const audioCats = () => visibleCats().filter((c) => c.audio);
  function listenCat(id) {
    if (id === "mix") {
      return {
        id: "mix", name: "Shuffle all", ta: "கலவை", tl: "Kalavai", emoji: "🎧", colors: ["#C4B5FD", "#EC4899"], adult: false,
        sentences: audioCats().flatMap((c) => c.sentences.map((s) => Object.assign({ cat: c.id }, s))),
      };
    }
    const c = catById(id);
    if (!c || !c.audio || (c.adult && !S.settings.adult)) return null;
    return Object.assign({}, c, { sentences: c.sentences.map((s) => Object.assign({ cat: c.id }, s)) });
  }
  // A silent WAV of the right length (cached), used for the pauses.
  function silenceUrl(ms) {
    if (L.silence[ms]) return L.silence[ms];
    const n = Math.round(ms * 8); // 8 kHz, 8-bit mono
    const buf = new ArrayBuffer(44 + n);
    const v = new DataView(buf);
    const str = (o, t) => { for (let k = 0; k < t.length; k++) v.setUint8(o + k, t.charCodeAt(k)); };
    str(0, "RIFF"); v.setUint32(4, 36 + n, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true);
    v.setUint16(32, 1, true); v.setUint16(34, 8, true); str(36, "data"); v.setUint32(40, n, true);
    new Uint8Array(buf, 44).fill(128);
    return (L.silence[ms] = URL.createObjectURL(new Blob([buf], { type: "audio/wav" })));
  }
  function stepsFor(s) {
    const [clipGap, sentGap] = PAUSES[S.settings.lPause] || PAUSES.med;
    const out = [];
    const clip = (kind) => out.push({ kind, url: `./audio/${s.id}.${kind}.mp3` });
    const gap = (ms) => out.push({ kind: "gap", url: silenceUrl(ms) });
    if (!S.settings.lTamilOnly && s.te) { clip("te"); gap(clipGap); }
    if (S.settings.lSlow) { clip("tas"); gap(clipGap); }
    clip("ta"); gap(sentGap);
    return out;
  }
  function lLoad(i) {
    L.i = (i + L.list.length) % L.list.length;
    L.steps = stepsFor(lCur());
    L.step = 0;
    updateMediaSession();
  }
  function lStart(cat) {
    L.cat = cat;
    L.shuffle = cat.id === "mix"; // "Shuffle all" starts shuffled; other playlists start in order
    L.list = L.shuffle ? shuffle(cat.sentences) : cat.sentences.slice();
    L.errors = 0;
    lLoad(0);
    L.audio.pause();
    L.playing = false;
    L.audio.removeAttribute("src");
    lEmit();
  }
  function runStep() {
    const st = L.steps[L.step];
    if (!st) { lNext(true); return; }
    L.audio.src = st.url;
    const p = L.audio.play();
    if (p && p.catch) p.catch(() => { if (L.playing) { L.playing = false; lEmit(); toast("Couldn't play the audio. Tap play again."); } });
    lEmit();
  }
  function lPlay() {
    if (!L.cat) return;
    fPause();
    bPause();
    L.playing = true;
    if (L.audio.getAttribute("src") && !L.audio.ended && L.audio.currentTime > 0) L.audio.play().catch(() => {});
    else runStep();
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing";
    lEmit();
  }
  function lPause() {
    L.playing = false;
    L.audio.pause();
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
    lEmit();
  }
  function lNext(finished) {
    if (finished) addXP(1); // one sentence heard
    if (L.shuffle && L.list.length > 1 && L.i === L.list.length - 1) {
      // End of a shuffled pass: reshuffle everything for the next pass (never repeat the last one first).
      const last = lCur();
      const again = shuffle(L.cat.sentences);
      if (again[0].id === last.id) again.push(again.shift());
      L.list = again;
      lLoad(0);
    } else lLoad(L.i + 1);
    if (L.playing) { L.audio.removeAttribute("src"); runStep(); } else lEmit();
  }
  function lPrev() {
    // Past the first 3 seconds of a sentence, "previous" restarts it.
    lLoad(L.step > 0 || L.audio.currentTime > 3 ? L.i : L.i - 1);
    if (L.playing) { L.audio.removeAttribute("src"); runStep(); } else lEmit();
  }
  L.audio.addEventListener("ended", () => { if (!L.playing) return; L.errors = 0; L.step++; runStep(); });
  L.audio.addEventListener("error", () => {
    if (!L.playing || !L.audio.getAttribute("src")) return;
    if (++L.errors > 6) { lPause(); toast("Audio files not found for this playlist."); return; }
    L.step++; runStep();
  });
  function lSetShuffle(on) {
    L.shuffle = on;
    if (!L.cat) return;
    const cur = lCur();
    if (on) {
      // Shuffle the whole playlist; the sentence playing now stays first, everything else is random.
      L.list = [cur].concat(shuffle(L.cat.sentences.filter((x) => x.id !== cur.id)));
      L.i = 0;
    } else {
      L.list = L.cat.sentences.slice();
      L.i = Math.max(0, L.list.findIndex((x) => x.id === cur.id));
    }
    lEmit();
  }
  function lRefreshSteps() { // after changing pause length or Tamil-only
    if (!L.cat) return;
    const kind = (L.steps[L.step] || {}).kind;
    L.steps = stepsFor(lCur());
    const k = L.steps.findIndex((x) => x.kind === kind);
    L.step = k < 0 ? 0 : k;
  }
  function lSleep(min) {
    clearTimeout(L.sleepTimer);
    L.sleepMin = min;
    if (min) L.sleepTimer = setTimeout(() => { lPause(); L.sleepMin = 0; lEmit(); toast("😴 Sleep timer: paused"); }, min * 6e4);
    lEmit();
  }
  function updateMediaSession() {
    if (!("mediaSession" in navigator) || !L.cat) return;
    const s = lCur();
    const c = catById(s.cat) || L.cat;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: s.ta, artist: s.te || s.en, album: `PadiPadi · ${c.name}`,
      artwork: [{ src: "./icons/icon-512.png", sizes: "512x512", type: "image/png" }],
    });
    [["play", lPlay], ["pause", lPause], ["nexttrack", () => lNext(false)], ["previoustrack", lPrev]].forEach(([a, f]) => {
      try { navigator.mediaSession.setActionHandler(a, f); } catch (e) { /* unsupported action */ }
    });
  }
  // Save for offline: copies a playlist's clips into the "pp-audio" cache (read by sw.js).
  const AUDIO_CACHE = "pp-audio";
  const canSave = () => /^https?:$/.test(location.protocol) && "caches" in window;
  const clipUrls = (cat) => cat.sentences.flatMap((s) =>
    ["tas", "ta"].concat(s.te ? ["te"] : []).map((k) => new URL(`./audio/${s.id}.${k}.mp3`, location.href).href));
  async function savedSet() {
    const c = await caches.open(AUDIO_CACHE);
    return new Set((await c.keys()).map((r) => r.url));
  }
  async function saveClips(urls, onProgress) {
    const c = await caches.open(AUDIO_CACHE);
    const have = await savedSet();
    const todo = urls.filter((u) => !have.has(u));
    let done = urls.length - todo.length, next = 0;
    onProgress(done);
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (next < todo.length) {
        const u = todo[next++];
        try { const r = await fetch(u); if (r.ok) await c.put(u, r); } catch (e) { /* offline or missing: counted below */ }
        onProgress(++done);
      }
    }));
  }
  async function removeClips(urls) {
    const c = await caches.open(AUDIO_CACHE);
    await Promise.all(urls.map((u) => c.delete(u)));
  }
  // Listen home: playlists
  function viewListen() {
    const cats = audioCats();
    const open = (id) => () => {
      const cat = listenCat(id);
      if (!L.cat || L.cat.id !== id) { lStart(cat); }
      lPlay(); // inside the tap, so browsers allow audio
    };
    const total = cats.reduce((n, c) => n + c.sentences.length, 0);
    return h("section", { class: "stack" },
      h("div", { class: "hero" },
        h("h1", {}, "Listen 🎧"),
        h("p", { class: "muted" }, "Put it on in the background. You hear the Telugu meaning, then the Tamil slowly, then at normal speed.")),
      cats.length ? h("a", { class: "album album-wide", href: "#/listen/mix", style: "--c1:#7c3aed;--c2:#ec4899", onclick: open("mix") },
        h("span", { class: "album-emoji", "aria-hidden": "true" }, "🎧"),
        h("span", { class: "album-text" }, h("b", {}, "Shuffle all"), h("small", {}, `${total} sentences · ${cats.length} playlists`)),
        h("span", { class: "album-play", "aria-hidden": "true" }, "▶")) : null,
      cats.length ? h("h2", {}, "Playlists") : h("p", { class: "muted" }, "No audio yet. Run tools/gen_audio.py, then python3 build.py."),
      h("div", { class: "album-grid" }, cats.map((c) =>
        h("a", { class: "album", href: `#/listen/${c.id}`, style: catVars(c), onclick: open(c.id) },
          h("span", { class: "album-emoji", "aria-hidden": "true" }, c.emoji),
          h("span", { class: "album-text" }, h("b", {}, c.name), h("small", {}, `${c.sentences.length} sentences`)),
          h("span", { class: "album-play", "aria-hidden": "true" }, "▶")))));
  }
  // Full-screen player
  function viewPlayer(id) {
    const cat = listenCat(id);
    if (!cat) return viewNotFound();
    if (!L.cat || L.cat.id !== id) lStart(cat);
    const cover = h("div", { class: "cover", "aria-hidden": "true" }, cat.emoji);
    const prevP = h("p", { class: "lyr lyr-side" });
    const nextP = h("p", { class: "lyr lyr-side" });
    const curTa = h("p", { class: "lyr-ta", lang: "ta" });
    const curTl = h("p", { class: "lyr-tl" });
    const curTe = h("p", { class: "lyr-te", lang: "te" });
    const curEn = h("p", { class: "lyr-en" });
    const stages = ["te", "tas", "ta"].map((k) => h("span", { class: "stage", "data-k": k }, k === "te" ? "తెలుగు" : k === "tas" ? "Tamil · slow" : "Tamil · normal"));
    const bar = h("span", { style: "width:0%" });
    const count = h("span", { class: "small" });
    const playBtn = icon("play", "ctl ctl-main", "Play", () => (L.playing ? lPause() : lPlay()));
    const shuf = icon("shuffle", "ctl ctl-sm", "Shuffle", () => lSetShuffle(!L.shuffle));
    const sleepBtn = h("button", { type: "button", class: "ctl ctl-sm ctl-sleep", onclick: () => lSleep({ 0: 15, 15: 30, 30: 60, 60: 0 }[L.sleepMin]) });
    const slowBtn = h("button", { type: "button", class: "chip-toggle", onclick: () => { S.settings.lSlow = !S.settings.lSlow; save(); lRefreshSteps(); lEmit(); } });
    const tOnly = h("button", { type: "button", class: "chip-toggle", onclick: () => { S.settings.lTamilOnly = !S.settings.lTamilOnly; save(); lRefreshSteps(); lEmit(); } });
    const pauseBtns = ["short", "med", "long"].map((k) =>
      h("button", { type: "button", class: "seg", "data-k": k, onclick: () => { S.settings.lPause = k; save(); lRefreshSteps(); lEmit(); } }, k === "med" ? "Medium" : k[0].toUpperCase() + k.slice(1)));
    const urls = canSave() ? clipUrls(cat) : [];
    const mb = Math.max(1, Math.round(urls.length * 0.015));
    const saveNote = h("span", { class: "small", role: "status" });
    let saving = false, saved = false, alive = true;
    const saveBtn = h("button", { type: "button", class: "chip-toggle", onclick: async () => {
      if (saving) return;
      if (saved) { await removeClips(urls); refreshSave(); return; }
      saving = true;
      saveBtn.disabled = true;
      await saveClips(urls, (n) => { if (alive) saveNote.textContent = `Saving… ${Math.round((n / urls.length) * 100)}%`; });
      saving = false;
      saveBtn.disabled = false;
      refreshSave();
    } });
    async function refreshSave() {
      if (!alive || !canSave()) return;
      const have = await savedSet();
      const n = urls.filter((u) => have.has(u)).length;
      saved = n === urls.length;
      saveBtn.textContent = saved ? "✓ Saved offline" : "⬇ Save for offline";
      saveBtn.setAttribute("aria-pressed", String(saved));
      saveNote.textContent = saved ? "Tap to remove" : n ? `${n} of ${urls.length} clips saved · about ${mb} MB in total` : `About ${mb} MB`;
    }
    const root = h("section", { class: "player", style: catVars(cat) },
      h("a", { class: "back", href: "#/listen" }, "← Playlists"),
      cover,
      h("div", { class: "player-title" }, h("b", {}, cat.name), h("span", {}, `${cat.ta} · ${cat.tl}`)),
      h("div", { class: "lyrics", "aria-live": "off" }, prevP, curTa, curTl, curTe, curEn, nextP),
      h("div", { class: "stages" }, stages),
      h("div", { class: "prog" }, h("div", { class: "bar" }, bar), count),
      h("div", { class: "controls" }, shuf, icon("prev", "ctl", "Previous sentence", lPrev), playBtn, icon("next", "ctl", "Next sentence", () => lNext(false)), sleepBtn),
      canSave() ? h("div", { class: "save-row" }, saveBtn, saveNote) : null,
      h("div", { class: "opts" },
        h("div", { class: "toggles" }, slowBtn, tOnly),
        h("div", { class: "segs", role: "group", "aria-label": "Pause length" }, h("span", { class: "small" }, "Pauses"), pauseBtns)));
    function update() {
      const s = lCur();
      const n = L.list.length;
      const at = (d) => L.list[(L.i + d + n) % n];
      prevP.textContent = n > 1 ? at(-1).ta : "";
      nextP.textContent = n > 1 ? at(1).ta : "";
      curTa.textContent = s.ta;
      curTl.textContent = S.settings.showTl ? s.tl : "";
      curTe.textContent = s.te || "";
      curEn.textContent = s.en;
      const k = (L.steps[L.step] || {}).kind;
      root.dataset.stage = k === "gap" ? (root.dataset.stage || "") : k || "";
      stages.forEach((el) => { el.hidden = (el.dataset.k === "te" && (S.settings.lTamilOnly || !s.te)) || (el.dataset.k === "tas" && !S.settings.lSlow); el.classList.toggle("on", el.dataset.k === root.dataset.stage); });
      bar.style.width = `${((L.i + 1) / n) * 100}%`;
      count.textContent = `${L.i + 1} / ${n}`;
      setIcon(playBtn, L.playing ? "pause" : "play");
      playBtn.setAttribute("aria-label", L.playing ? "Pause" : "Play");
      root.classList.toggle("playing", L.playing);
      shuf.classList.toggle("on", L.shuffle);
      shuf.setAttribute("aria-pressed", String(L.shuffle));
      sleepBtn.innerHTML = ICON.moon + (L.sleepMin ? `<small>${L.sleepMin}m</small>` : "");
      sleepBtn.classList.toggle("on", !!L.sleepMin);
      sleepBtn.setAttribute("aria-label", L.sleepMin ? `Sleep timer ${L.sleepMin} minutes` : "Sleep timer off");
      slowBtn.textContent = S.settings.lSlow ? "Slow Tamil ✓" : "Slow Tamil";
      slowBtn.setAttribute("aria-pressed", String(S.settings.lSlow));
      tOnly.textContent = S.settings.lTamilOnly ? "Tamil only ✓" : "Tamil only";
      tOnly.setAttribute("aria-pressed", String(S.settings.lTamilOnly));
      pauseBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === S.settings.lPause)));
    }
    lListeners.add(update);
    cleanup = () => { alive = false; lListeners.delete(update); };
    update();
    refreshSave();
    return root;
  }
  // Mini player: stays at the bottom while you browse other tabs
  const mini = document.getElementById("mini");
  const miniBtn = h("button", { type: "button", class: "mini-btn", "aria-label": "Play", onclick: (e) => { e.stopPropagation(); if (BQ.id && BQ.playing) { bPause(); } else if (F.id && (F.playing || !L.cat)) { F.playing ? fPause() : fPlay(F.id); } else { L.playing ? lPause() : lPlay(); } } });
  const miniEmoji = h("span", { class: "mini-emoji", "aria-hidden": "true" });
  const miniTa = h("b", { lang: "ta" });
  const miniSub = h("small", {});
  const miniOpen = h("a", { class: "mini-open", href: "#/listen" }, miniEmoji, h("span", { class: "mini-text" }, miniTa, miniSub));
  mini.append(miniOpen, miniBtn);
  function updateMini() {
    const onPlayer = /^#\/(listen|boost)\/./.test(location.hash) || location.hash === "#/music";
    const showBoost = BQ.id && BQ.playing;
    const showFocus = !showBoost && F.id && (F.playing || !L.cat);
    mini.hidden = (!L.cat && !F.id && !showBoost) || onPlayer;
    document.body.classList.toggle("has-mini", !mini.hidden);
    if (mini.hidden) return;
    if (showBoost) {
      const t = bItem();
      miniOpen.href = `#/boost/${t.id}`;
      miniEmoji.textContent = t.emoji;
      miniTa.textContent = t.title;
      miniSub.textContent = "Motivation";
      setIcon(miniBtn, "pause");
      miniBtn.setAttribute("aria-label", "Pause");
      mini.style.cssText = catVars(t);
      return;
    }
    if (showFocus) {
      const t = fTrack();
      miniOpen.href = "#/music";
      miniEmoji.textContent = t.emoji;
      miniTa.textContent = t.name;
      miniSub.textContent = F.playing ? "Looping" : "Paused";
      setIcon(miniBtn, F.playing ? "pause" : "play");
      miniBtn.setAttribute("aria-label", F.playing ? "Pause" : "Play");
      mini.style.cssText = catVars(t);
      return;
    }
    const s = lCur();
    miniOpen.href = `#/listen/${L.cat.id}`;
    miniEmoji.textContent = (catById(s.cat) || L.cat).emoji;
    miniTa.textContent = s.ta;
    miniSub.textContent = s.te || s.en;
    setIcon(miniBtn, L.playing ? "pause" : "play");
    miniBtn.setAttribute("aria-label", L.playing ? "Pause" : "Play");
    mini.style.cssText = catVars(L.cat);
  }
  lListeners.add(updateMini);
  // ---------- focus: background music loops for working ----------
  // Synthesized by tools/gen_focus.py (no samples). One <audio loop> element, so it keeps
  // playing with the screen locked. Tracks are saved for offline the first time they play.
  const FOCUS_GROUPS = ["Focus", "Nature & noise", "Moods"];
  const FOCUS = [
    { g: 0, id: "calm", name: "Calm", emoji: "🌿", desc: "Slow pads and soft bells", colors: ["#99F6E4", "#0D9488"] },
    { g: 0, id: "deepfocus", name: "Deep focus", emoji: "🎯", desc: "Low drone, a slow pulse", colors: ["#A5B4FC", "#3730A3"] },
    { g: 0, id: "lofi", name: "Lo-fi", emoji: "☕", desc: "Warm keys, soft beat, vinyl dust", colors: ["#FDBA74", "#C2410C"] },
    { g: 0, id: "electronic", name: "Electronic", emoji: "⚡", desc: "Steady pulse, deep and minimal", colors: ["#93C5FD", "#4F46E5"] },
    { g: 0, id: "synthwave", name: "Synthwave", emoji: "🌆", desc: "Retro pulse and arpeggios", colors: ["#F0ABFC", "#7E22CE"] },
    { g: 0, id: "piano", name: "Piano", emoji: "🎹", desc: "Solo piano for studying", colors: ["#E7E5E4", "#78716C"] },
    { g: 0, id: "baroque", name: "Baroque", emoji: "🎼", desc: "Harpsichord patterns for study", colors: ["#FDE68A", "#92400E"] },
    { g: 0, id: "jazz", name: "Jazz café", emoji: "🎷", desc: "Swing, walking bass, brushes", colors: ["#FCD34D", "#B45309"] },
    { g: 0, id: "guitar", name: "Acoustic guitar", emoji: "🎸", desc: "Gentle fingerpicking", colors: ["#FDBA74", "#9A3412"] },
    { g: 0, id: "harp", name: "Harp", emoji: "🪕", desc: "Slow, flowing strings", colors: ["#FBCFE8", "#9D174D"] },
    { g: 0, id: "space", name: "Space ambient", emoji: "🪐", desc: "Wide, slow, weightless", colors: ["#C4B5FD", "#1E1B4B"] },
    { g: 0, id: "indian", name: "South Indian", emoji: "🪈", desc: "Tanpura drone and a flute raga", colors: ["#FDE68A", "#B45309"] },
    { g: 1, id: "thunder", name: "Thunderstorm", emoji: "⛈️", desc: "Rain with soft distant thunder", colors: ["#CBD5E1", "#334155"] },
    { g: 1, id: "ocean", name: "Ocean", emoji: "🌊", desc: "Waves rolling in and out", colors: ["#67E8F9", "#0E7490"] },
    { g: 1, id: "wind", name: "Wind", emoji: "🍃", desc: "A steady breeze with gusts", colors: ["#D9F99D", "#4D7C0F"] },
    { g: 1, id: "crickets", name: "Night crickets", emoji: "🌌", desc: "A field at night", colors: ["#A5B4FC", "#1E3A8A"] },
    { g: 1, id: "noise", name: "Brown noise", emoji: "📻", desc: "Deep, even sound that masks distractions", colors: ["#D6BCA0", "#78350F"] },
    { g: 1, id: "pink", name: "Pink noise", emoji: "🎚️", desc: "Balanced, softer than white", colors: ["#FBCFE8", "#BE185D"] },
    { g: 1, id: "white", name: "White noise", emoji: "📺", desc: "Bright, even hiss", colors: ["#E5E7EB", "#6B7280"] },
    { g: 2, id: "happy", name: "Happy", emoji: "😊", desc: "Bright and bouncy", colors: ["#FDE68A", "#F59E0B"] },
    { g: 2, id: "morning", name: "Morning", emoji: "🌅", desc: "Gentle and rising", colors: ["#FDE68A", "#EA580C"] },
    { g: 2, id: "energetic", name: "Energetic", emoji: "🚀", desc: "Fast, driving, 140 BPM", colors: ["#FCA5A5", "#DC2626"] },
    { g: 2, id: "chiptune", name: "Gaming", emoji: "🎮", desc: "Retro 8-bit and a steady beat", colors: ["#86EFAC", "#15803D"] },
    { g: 2, id: "roadtrip", name: "Road trip", emoji: "🚗", desc: "Warm, upbeat strumming", colors: ["#FDBA74", "#0369A1"] },
    { g: 2, id: "sad", name: "Sad", emoji: "😢", desc: "Slow, quiet piano", colors: ["#BFDBFE", "#1D4ED8"] },
    { g: 2, id: "romantic", name: "Romantic", emoji: "💞", desc: "Warm keys and strings", colors: ["#FBCFE8", "#BE185D"] },
    { g: 2, id: "dark", name: "Mysterious", emoji: "🌑", desc: "Low drones, distant bells", colors: ["#C4B5FD", "#312E81"] },
    { g: 2, id: "cinematic", name: "Cinematic", emoji: "🎬", desc: "Big strings and slow hits", colors: ["#FDBA74", "#7C2D12"] },
    { g: 2, id: "nostalgic", name: "Nostalgic", emoji: "🧸", desc: "Music box and tape", colors: ["#FED7AA", "#A16207"] },
    { g: 2, id: "winter", name: "Cozy winter", emoji: "❄️", desc: "Soft bells and warm keys", colors: ["#BAE6FD", "#1E40AF"] },
    { g: 2, id: "rainyjazz", name: "Rainy jazz", emoji: "☔", desc: "Jazz café with rain outside", colors: ["#93C5FD", "#1E3A8A"] },
    { g: 2, id: "sleep", name: "Sleep", emoji: "🌙", desc: "Very slow and low", colors: ["#C7D2FE", "#1E1B4B"] },
  ];
  const F = { audio: new Audio(), id: null, playing: false, endAt: 0, timerMin: 0, timer: 0 };
  F.audio.loop = true;
  const fListeners = new Set();
  const fEmit = () => { fListeners.forEach((f) => f()); updateMini(); };
  const fTrack = () => FOCUS.find((t) => t.id === F.id);
  function fPlay(id) {
    if (L.playing) lPause();
    bPause();
    if (F.id !== id) {
      F.id = id;
      F.audio.src = `./audio/focus/${id}.mp3`;
      if (canSave()) saveClips([new URL(F.audio.src, location.href).href], () => {}).catch(() => {});
    }
    F.playing = true;
    F.audio.play().catch(() => { F.playing = false; fEmit(); toast("Couldn't play the music. Tap play again."); });
    if ("mediaSession" in navigator) {
      const t = fTrack();
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.name, artist: "PadiPadi", album: "Music", artwork: [{ src: "./icons/icon-512.png", sizes: "512x512", type: "image/png" }] });
      navigator.mediaSession.playbackState = "playing";
      try { navigator.mediaSession.setActionHandler("play", () => fPlay(F.id)); navigator.mediaSession.setActionHandler("pause", fPause); } catch (e) { /* unsupported */ }
    }
    fEmit();
  }
  function fPause() {
    if (!F.playing) return;
    F.playing = false;
    F.audio.pause();
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
    fEmit();
  }
  function fSetTimer(min) {
    clearTimeout(F.timer);
    F.timerMin = min;
    F.endAt = min ? Date.now() + min * 6e4 : 0;
    if (min) F.timer = setTimeout(() => { fPause(); F.endAt = 0; F.timerMin = 0; toast("⏰ Focus time is up"); fEmit(); }, min * 6e4);
    fEmit();
  }
  function viewFocus() {
    const status = h("p", { class: "muted small", role: "status" });
    const nowBtn = icon("play", "ctl ctl-main focus-main", "Play", () => (F.playing ? fPause() : fPlay(F.id || FOCUS[0].id)));
    const timerBtns = [[0, "No timer"], [25, "25 min"], [50, "50 min"], [90, "90 min"]].map(([m, label]) =>
      h("button", { type: "button", class: "ftimer", onclick: () => fSetTimer(m), "data-m": String(m) }, label));
    const cards = FOCUS.map((t) =>
      h("button", { type: "button", class: "album focus-album", style: catVars(t), "data-id": t.id, onclick: () => (F.playing && F.id === t.id ? fPause() : fPlay(t.id)) },
        h("span", { class: "album-emoji", "aria-hidden": "true" }, t.emoji),
        h("span", { class: "album-text" }, h("b", {}, t.name), h("small", {}, t.desc)),
        h("span", { class: "album-play", "aria-hidden": "true" }, "▶")));
    function update() {
      setIcon(nowBtn, F.playing ? "pause" : "play");
      nowBtn.setAttribute("aria-label", F.playing ? "Pause" : "Play");
      cards.forEach((c) => {
        const on = c.dataset.id === F.id && F.playing;
        c.classList.toggle("on", on);
        c.querySelector(".album-play").textContent = on ? "❚❚" : "▶";
        c.setAttribute("aria-pressed", String(on));
      });
      timerBtns.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.m) === F.timerMin)));
      const min = F.endAt ? Math.max(1, Math.ceil((F.endAt - Date.now()) / 6e4)) : 0;
      const t = fTrack();
      status.textContent = F.playing ? `Playing ${t.name} on loop${F.endAt ? ` · stops in ${min} min` : " · until you stop it"}` : "Pick a sound. It loops until you stop it.";
    }
    fListeners.add(update);
    const tick = setInterval(update, 30000);
    cleanup = () => { fListeners.delete(update); clearInterval(tick); };
    update();
    return h("section", { class: "stack" },
      h("div", { class: "hero" },
        h("h1", {}, "Music 🎵"),
        h("p", { class: "muted" }, "Background loops for working and for every mood. No ads, no videos, nothing to click on. It plays on a loop, even with the screen locked.")),
      h("div", { class: "card stack focus-now" },
        h("div", { class: "focus-row" }, nowBtn, status),
        h("div", { class: "ftimers", role: "group", "aria-label": "Stop after" }, timerBtns)),
      FOCUS_GROUPS.map((name, gi) => [h("h2", {}, name), h("div", { class: "album-grid" }, cards.filter((c, i) => FOCUS[i].g === gi))]),
      h("p", { class: "muted small" }, "Each track is saved on your phone the first time you play it, so it works offline after that. Volume follows your phone's volume buttons."));
  }
  // ---------- motivation: a spoken script over a soft music bed ----------
  // Made by tools/gen_motivation.py. Each audio has a .json with the start time of every
  // paragraph, so the text can follow the voice like lyrics.
  const BOOST_ALL = [
    { id: "start", title: "I can't start", emoji: "🚀", desc: "Beat the fear of beginning", colors: ["#FDBA74", "#C2410C"] },
    { id: "failed", title: "I failed", emoji: "🌱", desc: "Get back up after a bad result", colors: ["#BFDBFE", "#1D4ED8"] },
    { id: "morning", title: "Morning kickstart", emoji: "🌅", desc: "Start the day on your terms", colors: ["#FDE68A", "#EA580C"] },
    { id: "burnout", title: "I'm tired and burnt out", emoji: "🔋", desc: "Rest, recover, keep going", colors: ["#99F6E4", "#0F766E"] },
    { id: "bigday", title: "Before a big moment", emoji: "🎤", desc: "Turn nerves into focus", colors: ["#C4B5FD", "#5B21B6"] },
    { id: "compare", title: "I keep comparing myself", emoji: "🪞", desc: "Your lane, your timeline", colors: ["#FBCFE8", "#BE185D"] },
    { id: "grind", title: "The late-night grind", emoji: "🌙", desc: "Stay locked in, finish strong", colors: ["#A5B4FC", "#312E81"] },
    { id: "low", title: "I'm feeling low and stuck", emoji: "🕯️", desc: "One small step in the fog", colors: ["#E7E5E4", "#57534E"] },
    { id: "money", title: "Money and career pressure", emoji: "📈", desc: "Build skill, steady progress", colors: ["#BBF7D0", "#15803D"] },
    { id: "consistency", title: "When motivation dies", emoji: "🔁", desc: "Show up on the boring days", colors: ["#FED7AA", "#9A3412"] },
  ];
  // Audios that build.py found generated (data.js "motivation": lang -> {id: minutes}).
  const M_LANGS = [["en", "English"], ["te", "తెలుగు"], ["ta", "தமிழ்"]];
  const mMins = (lang, id) => ((DATA.motivation || {})[lang] || {})[id];
  const mLangsFor = (id) => M_LANGS.filter(([l]) => mMins(l, id));
  const mLang = (id) => (mMins(S.settings.mLang, id) ? S.settings.mLang : "en");
  const mBase = (lang) => (lang === "en" ? "./audio/motivation/" : `./audio/motivation/${lang}/`);
  const BOOST = BOOST_ALL.filter((t) => M_LANGS.some(([l]) => mMins(l, t.id)));
  const bDesc = (t) => `${t.desc} · ${mMins(mLang(t.id), t.id) || mMins("en", t.id)} min`;
  const BQ = { audio: new Audio(), id: null, lang: null, playing: false, meta: null };
  // Point the player at one audio in one language (does not start playback).
  function bLoad(id, lang) {
    if (BQ.id === id && BQ.lang === lang) return;
    BQ.id = id;
    BQ.lang = lang;
    BQ.meta = null;
    BQ.playing = false;
    BQ.audio.pause();
    BQ.audio.src = `${mBase(lang)}${id}.mp3`;
    fetch(`${mBase(lang)}${id}.json`).then((r) => r.json()).then((j) => { if (BQ.id === id && BQ.lang === lang) { BQ.meta = j; bEmit(); } }).catch(() => {});
  }
  const bListeners = new Set();
  const bEmit = () => { bListeners.forEach((f) => f()); updateMini(); };
  const bItem = () => BOOST.find((t) => t.id === BQ.id);
  function bPause() {
    if (!BQ.playing) return;
    BQ.playing = false;
    BQ.audio.pause();
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
    bEmit();
  }
  function bPlay(id) {
    if (L.playing) lPause();
    fPause();
    if (BQ.id !== id || BQ.lang !== mLang(id)) bLoad(id, mLang(id));
    if (canSave()) saveClips([new URL(BQ.audio.src, location.href).href, new URL(`${mBase(BQ.lang)}${id}.json`, location.href).href], () => {}).catch(() => {});
    BQ.playing = true;
    BQ.audio.play().catch(() => { BQ.playing = false; bEmit(); toast("Couldn't play the audio. Tap play again."); });
    if ("mediaSession" in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: bItem().title, artist: "PadiPadi", album: "Motivation", artwork: [{ src: "./icons/icon-512.png", sizes: "512x512", type: "image/png" }] });
      navigator.mediaSession.playbackState = "playing";
      try {
        navigator.mediaSession.setActionHandler("play", () => bPlay(BQ.id));
        navigator.mediaSession.setActionHandler("pause", bPause);
        navigator.mediaSession.setActionHandler("seekbackward", () => { BQ.audio.currentTime = Math.max(0, BQ.audio.currentTime - 15); });
        navigator.mediaSession.setActionHandler("seekforward", () => { BQ.audio.currentTime += 15; });
      } catch (e) { /* unsupported */ }
    }
    bEmit();
  }
  BQ.audio.addEventListener("ended", () => { BQ.playing = false; bEmit(); });
  BQ.audio.addEventListener("timeupdate", () => bListeners.forEach((f) => f()));
  const mmss = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
  function langSwitch(langs, current, onPick) {
    return h("div", { class: "lang-switch", role: "group", "aria-label": "Language" }, langs.map(([l, label]) =>
      h("button", { type: "button", class: "lang-btn", lang: l, "aria-pressed": String(l === current), onclick: () => onPick(l) }, label)));
  }
  function viewMotivation() {
    const avail = M_LANGS.filter(([l]) => (DATA.motivation || {})[l]);
    return h("section", { class: "stack" },
      h("div", { class: "hero" },
        h("h1", {}, "Motivation 💪"),
        h("p", { class: "muted" }, "Pick what you're going through. About ten to fifteen minutes each: a calm voice over soft music, with the words on screen.")),
      avail.length > 1 ? langSwitch(avail, S.settings.mLang, (l) => { S.settings.mLang = l; save(); render(); }) : null,
      BOOST.length ? h("div", { class: "album-grid" }, BOOST.map((t) =>
        h("a", { class: "album", href: `#/boost/${t.id}`, style: catVars(t) },
          h("span", { class: "album-emoji", "aria-hidden": "true" }, t.emoji),
          h("span", { class: "album-text" }, h("b", {}, t.title), h("small", {}, bDesc(t))),
          h("span", { class: "album-play", "aria-hidden": "true" }, "▶"))))
        : h("p", { class: "muted" }, "No audios yet. Run tools/gen_motivation.py, then python3 build.py."));
  }
  function viewBoost(id) {
    const item = BOOST.find((t) => t.id === id);
    if (!item) return viewNotFound();
    if (BQ.id !== id || BQ.lang !== mLang(id)) {
      // Opened in a different language than the one loaded: switch, and keep playing if it was.
      const was = BQ.playing && BQ.id === id;
      bLoad(id, mLang(id));
      if (was) setTimeout(() => bPlay(id), 0);
    }
    const lines = h("div", { class: "boost-lines", "aria-live": "off" });
    const seek = h("input", { type: "range", class: "seek", min: "0", max: "1000", value: "0", "aria-label": "Seek", oninput: () => { if (BQ.audio.duration) BQ.audio.currentTime = (seek.value / 1000) * BQ.audio.duration; } });
    const cur = h("span", { class: "small" }, "0:00");
    const tot = h("span", { class: "small" }, "");
    const playBtn = icon("play", "ctl ctl-main", "Play", () => (BQ.playing ? bPause() : bPlay(id)));
    const back = h("button", { type: "button", class: "ctl ctl-sm skip", "aria-label": "Back 15 seconds", onclick: () => { BQ.audio.currentTime = Math.max(0, BQ.audio.currentTime - 15); } }, "−15");
    const fwd = h("button", { type: "button", class: "ctl ctl-sm skip", "aria-label": "Forward 15 seconds", onclick: () => { BQ.audio.currentTime += 15; } }, "+15");
    let shown = null, active = -1;
    const root = h("section", { class: "player boost-player", style: catVars(item) },
      h("a", { class: "back", href: "#/motivation" }, "← Motivation"),
      h("div", { class: "player-title" }, h("b", {}, `${item.emoji} ${item.title}`), h("span", {}, item.desc)),
      mLangsFor(id).length > 1 ? langSwitch(mLangsFor(id), BQ.lang, (l) => {
        const was = BQ.playing;
        S.settings.mLang = l; save();
        bLoad(id, l);
        render();
        if (was) bPlay(id);
      }) : null,
      lines,
      h("div", { class: "prog" }, seek, h("div", { class: "seek-times" }, cur, tot)),
      h("div", { class: "controls boost-controls" }, back, playBtn, fwd));
    function update() {
      if (BQ.meta && shown !== BQ.meta) {
        shown = BQ.meta;
        lines.lang = BQ.lang;
        lines.replaceChildren(...BQ.meta.paras.map((p) => h("p", { class: "boost-p" }, p.text)));
        active = -1;
      }
      const t = BQ.audio.currentTime || 0;
      if (shown) {
        let idx = -1;
        shown.paras.forEach((p, i) => { if (t >= p.t - 0.2) idx = i; });
        if (idx !== active) {
          active = idx;
          [...lines.children].forEach((el, i) => el.classList.toggle("on", i === idx));
          if (idx >= 0 && !matchMedia("(prefers-reduced-motion: reduce)").matches) lines.children[idx].scrollIntoView({ block: "center", behavior: "smooth" });
          else if (idx >= 0) lines.children[idx].scrollIntoView({ block: "center" });
        }
      }
      const d = BQ.audio.duration || (shown && shown.duration) || 0;
      seek.value = d ? String(Math.round((t / d) * 1000)) : "0";
      cur.textContent = mmss(t);
      tot.textContent = d ? mmss(d) : "";
      setIcon(playBtn, BQ.playing ? "pause" : "play");
      playBtn.setAttribute("aria-label", BQ.playing ? "Pause" : "Play");
      root.classList.toggle("playing", BQ.playing);
    }
    bListeners.add(update);
    cleanup = () => bListeners.delete(update);
    update();
    return root;
  }
  // ---------- router ----------
  let cleanup = null;
  function render() {
    if (cleanup) { cleanup(); cleanup = null; }
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    const tab = parts[0] === "builder" ? "me" : parts[0] === "focus" ? "music" : parts[0] === "boost" ? "motivation" : ["me", "listen", "find", "music", "motivation"].includes(parts[0]) ? parts[0] : "learn";
    document.querySelectorAll(".tabbar a").forEach((a) => {
      if (a.dataset.tab === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    view.replaceChildren();
    let node;
    if (!parts.length) node = viewHome();
    else if (parts[0] === "builder") node = viewBuilder();
    else if (parts[0] === "boost") node = viewBoost(parts[1]);
    else if (parts[0] === "motivation") node = viewMotivation();
    else if (parts[0] === "music" || parts[0] === "focus") node = viewFocus();
    else if (parts[0] === "find") node = viewFind(parts[1] ? decodeURIComponent(parts[1]) : "");
    else if (parts[0] === "listen") node = parts[1] ? viewPlayer(parts[1]) : viewListen();
    else if (parts[0] === "me") node = viewMe();
    else if (parts[0] === "c" || parts[0] === "mix") {
      const cat = parts[0] === "mix" ? mixCategory() : catById(parts[1]);
      const mode = parts[0] === "mix" ? parts[1] : parts[2];
      if (!cat) node = viewNotFound();
      else if (cat.adult && !S.settings.adult) node = viewAdultGate(cat);
      else if (!mode) node = viewCategory(cat);
      else if (mode === "cards") node = viewFlashcards(cat);
      else if (mode === "quiz") node = viewQuiz(cat);
      else if (mode === "build") node = viewBuild(cat);
      else if (mode === "match") node = viewMatch(cat);
      else node = viewNotFound();
    } else node = viewNotFound();
    view.append(node);
    updateMini();
    window.scrollTo(0, 0);
    view.focus({ preventScroll: true });
  }
  window.addEventListener("hashchange", render);

  // A pseudo-category mixing every visible category, for "Quick practice".
  function mixCategory() {
    return {
      id: "mix", name: "Quick mix", ta: "கலவை", tl: "Kalavai", emoji: "🎲", colors: ["#C4B5FD", "#EC4899"],
      adult: false, sentences: allVisibleSentences(), mix: true,
    };
  }
  const catHref = (cat, mode) => (cat.mix ? `#/mix/${mode || "quiz"}` : `#/c/${cat.id}${mode ? "/" + mode : ""}`);

  function viewNotFound() {
    return h("section", { class: "stack" },
      h("h1", {}, "Page not found"),
      h("a", { class: "btn btn-primary", href: "#/" }, "Go home"));
  }
  function viewAdultGate(cat) {
    return h("section", { class: "stack" },
      h("a", { class: "back", href: "#/" }, "← Back"),
      h("div", { class: "card stack" },
        h("h1", {}, `${cat.emoji} ${cat.name} is 18+`),
        h("p", { class: "muted" }, "Turn on 18+ categories in Me → Settings to see this one."),
        h("a", { class: "btn btn-primary", href: "#/me" }, "Open settings")));
  }

  // ---------- home ----------
  function phraseOfTheDay() {
    const pool = DATA.categories.filter((c) => !c.adult).flatMap((c) => c.sentences);
    return pool[today() % pool.length];
  }
  function catProgress(cat) {
    const m = cat.sentences.filter((s) => isMastered(s.id)).length;
    return { m, total: cat.sentences.length, pct: cat.sentences.length ? Math.round((m / cat.sentences.length) * 100) : 0 };
  }

  function viewHome() {
    const goal = S.settings.goal;
    const done = Math.min(xpToday(), goal);
    const potd = phraseOfTheDay();
    let revealed = false;
    const potdTa = h("p", { class: "ta-line", lang: "ta", style: "filter: blur(6px)" }, potd.ta);
    const potdTl = S.settings.showTl ? h("p", { class: "tl-line", style: "filter: blur(6px)" }, potd.tl) : null;
    const reveal = h("button", { type: "button", class: "btn", onclick: () => {
      revealed = !revealed;
      [potdTa, potdTl].forEach((el) => el && (el.style.filter = revealed ? "none" : "blur(6px)"));
      reveal.textContent = revealed ? "Hide" : "Reveal Tamil";
    } }, "Reveal Tamil");

    const results = h("div", { class: "stack" });
    const search = h("input", {
      class: "search", type: "search", placeholder: "Search English, Tamil or Tanglish…", "aria-label": "Search sentences",
      oninput: () => {
        const q = search.value.trim().toLowerCase();
        results.replaceChildren();
        if (q.length < 2) return;
        const hits = allVisibleSentences().filter((s) =>
          s.en.toLowerCase().includes(q) || s.tl.toLowerCase().includes(q) || s.ta.includes(search.value.trim()) ||
          (s.te && s.te.includes(search.value.trim())));
        results.append(h("p", { class: "muted small" }, `${hits.length} match${hits.length === 1 ? "" : "es"}`));
        hits.slice(0, 25).forEach((s) => results.append(sentenceCard(s)));
      },
    });

    return h("section", { class: "stack" },
      h("div", { class: "hero" },
        h("h1", {}, "வணக்கம்! ", h("span", { class: "wave", "aria-hidden": "true" }, "👋")),
        h("p", { class: "muted" }, "Vanakkam! Pick a mood and start talking in spoken Tamil.")),
      h("div", { class: "card goal" },
        h("div", { class: "goal-top" },
          h("h2", {}, "Today's goal"),
          h("span", { class: "muted small" }, `${done} / ${goal} XP`)),
        h("div", { class: "bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(goal), "aria-valuenow": String(done), "aria-label": "Daily goal" },
          h("span", { style: `width:${(done / goal) * 100}%` })),
        h("div", { class: "btn-row" },
          h("a", { class: "btn btn-primary", href: "#/mix/quiz" }, "⚡ Quick practice"),
          h("a", { class: "btn", href: "#/builder" }, "🧩 Sentence builder"))),
      h("div", { class: "card potd stack" },
        h("span", { class: "label-chip" }, "Phrase of the day"),
        h("p", { class: "en", style: "font-size:1.15rem;font-weight:700" }, potd.en),
        teLine(potd),
        potdTa, potdTl,
        h("div", { class: "btn-row" }, reveal, speakBtn(potd.ta))),
      search, results,
      h("h2", {}, "Moods & topics"),
      h("div", { class: "cat-grid" }, visibleCats().map(catCard)),
      !S.settings.adult ? h("p", { class: "muted small" }, "Two 18+ categories (Lust, Sex) are hidden. Turn them on in Me → Settings.") : null);
  }

  function catCard(c) {
    const p = catProgress(c);
    return h("a", { class: "cat", href: `#/c/${c.id}`, style: catVars(c) },
      c.adult ? h("span", { class: "badge-18" }, "18+") : null,
      h("span", { class: "cat-emoji", "aria-hidden": "true" }, c.emoji),
      h("span", { class: "cat-name" }, c.name),
      h("span", { class: "cat-ta", lang: "ta" }, c.ta),
      h("span", { class: "muted small" }, `${p.total} phrases · ${p.m} mastered`),
      h("span", { class: "bar", "aria-hidden": "true" }, h("span", { style: `width:${p.pct}%` })));
  }

  // ---------- category ----------
  // "நான் · naan · I", then the Telugu equivalent with a ≈ (sounds alike) or ⚠ (false friend) note.
  function glossLine(ta, tl, g) {
    const out = [h("p", {}, h("b", { lang: "ta" }, ta), ` · ${tl} · ${g ? g.m : "not in the word list yet"}`)];
    if (g && g.te && S.settings.showTe) {
      out.push(h("p", { class: "te-compare" },
        "Telugu: ", h("b", { lang: "te", class: "te" }, g.te),
        g.sim ? h("span", { class: "sim-badge" }, "≈ sounds alike") : null));
      if (g.warn) out.push(h("p", { class: "warn-line" }, "⚠ False friend: " + g.warn));
    }
    return out;
  }

  function sentenceCard(s, opts) {
    const gloss = h("div", { class: "gloss-line", "aria-live": "polite" }, "Tap a word to see what it means.");
    const taWords = s.ta.split(" ");
    const tlWords = s.tl.split(" ");
    const chips = h("div", { class: "chips" }, taWords.map((w, i) => {
      const g = DATA.glossary[stripPunct(w)];
      const showTe = S.settings.showTe && g && g.te;
      const chip = h("button", { type: "button", class: "chip", "aria-pressed": "false", onclick: () => {
        chips.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", "false"));
        chip.setAttribute("aria-pressed", "true");
        gloss.replaceChildren(...glossLine(stripPunct(w), stripPunct(tlWords[i]), g));
      } },
        h("span", { class: "ta", lang: "ta" }, w),
        h("span", { class: "tl" }, tlWords[i]),
        showTe && g.sim ? h("span", { class: "sim-badge", title: "Sounds like the Telugu word" }, "≈ తె") : null,
        showTe && g.warn ? h("span", { class: "warn-badge", title: "False friend: different meaning in Telugu" }, "⚠") : null);
      return chip;
    }));
    const words = h("div", { class: "words", hidden: true }, chips, gloss);
    const toggle = h("button", { type: "button", class: "icon-btn", "aria-label": "Show word by word", "aria-expanded": "false", onclick: () => {
      const open = words.hidden;
      words.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
    } }, "🔎");
    return h("article", { class: "card sent" },
      h("div", {},
        h("p", { class: "en" }, s.en, isMastered(s.id) ? h("span", { class: "mastered" }, "  ✓ mastered") : null),
        teLine(s),
        h("p", { class: "ta-line", lang: "ta" }, s.ta),
        tlLine(s.tl)),
      h("div", { class: "sent-actions" }, opts && opts.clip ? [clipBtn(s, "ta", "🔊", "Play the Tamil"), clipBtn(s, "tas", "🐢", "Play the Tamil slowly")] : speakBtn(s.ta), toggle),
      words);
  }

  function viewCategory(cat) {
    const p = catProgress(cat);
    const mode = (m, emoji, label) => h("a", { class: "mode", href: catHref(cat, m) }, h("span", { "aria-hidden": "true" }, emoji), h("span", {}, label));
    return h("section", { class: "stack" },
      h("a", { class: "back", href: "#/" }, "← All topics"),
      h("div", { class: "banner", style: catVars(cat) },
        h("span", { class: "cat-emoji", "aria-hidden": "true" }, cat.emoji),
        h("div", {},
          h("h1", {}, cat.name),
          h("p", { lang: "ta", class: "ta", style: "font-size:1.15rem" }, `${cat.ta} · ${cat.tl}`),
          h("p", { class: "muted small" }, `${p.total} phrases · ${p.m} mastered`))),
      h("div", { class: "modes" },
        mode("cards", "🃏", "Flashcards"), mode("quiz", "❓", "Quiz"), mode("build", "🧱", "Build it"), mode("match", "🔗", "Match")),
      h("h2", {}, "All phrases"),
      cat.sentences.map(sentenceCard));
  }

  // ---------- practice: shared bits ----------
  function sessionHeader(cat, title) {
    const bar = h("span", { style: "width:0%" });
    const combo = h("span", { class: "combo", "aria-live": "polite" });
    const el = h("div", { class: "stack" },
      h("a", { class: "back", href: cat.mix ? "#/" : catHref(cat) }, cat.mix ? "← Home" : `← ${cat.name}`),
      h("h1", {}, `${cat.emoji} ${title}`),
      h("div", { class: "progress-top" },
        h("div", { class: "bar", role: "progressbar", "aria-label": "Round progress", "aria-valuemin": "0", "aria-valuemax": "100" }, bar),
        combo));
    return {
      el,
      progress(done, total) {
        bar.style.width = `${(done / total) * 100}%`;
        bar.parentNode.setAttribute("aria-valuenow", String(Math.round((done / total) * 100)));
      },
      combo(n) { combo.textContent = n >= 2 ? `🔥 x${n}` : ""; },
    };
  }

  function resultScreen(container, opts) {
    const great = opts.score / opts.total >= 0.7;
    if (great) confetti();
    container.replaceChildren(h("div", { class: "card result" },
      h("div", { class: "big-emoji", "aria-hidden": "true" }, great ? "🎉" : "💪"),
      h("h2", {}, great ? "Semma! Great job." : "Nalla try! Keep going."),
      h("p", { class: "muted" }, opts.line),
      h("p", { style: "font-weight:800;font-size:1.2rem" }, `+${opts.xp} XP`),
      h("div", { class: "btn-row", style: "width:100%" },
        h("button", { type: "button", class: "btn btn-primary", onclick: () => render() }, "Play again"),
        h("a", { class: "btn", href: opts.back }, "Done"))));
    container.querySelector(".btn-primary").focus();
  }

  const answerLines = (s) => h("div", {},
    h("p", { class: "ta-line", lang: "ta", style: "font-size:1.2rem;font-weight:600" }, s.ta),
    tlLine(s.tl));

  // ---------- flashcards ----------
  function viewFlashcards(cat) {
    const deck = pickCards(cat.sentences, 10);
    const head = sessionHeader(cat, "Flashcards");
    const area = h("div", { class: "stack" });
    let i = 0, known = 0, xp = 0;

    function show() {
      head.progress(i, deck.length);
      if (i >= deck.length) {
        resultScreen(area, { score: known, total: deck.length, xp, back: catHref(cat),
          line: `You knew ${known} of ${deck.length}. The ones you missed will come back sooner.` });
        return;
      }
      const s = deck[i];
      let flipped = false;
      const card = h("div", { class: "flash-card", tabindex: "0", role: "button", "aria-label": "Flip card" },
        h("div", { class: "flash-face" },
          h("span", { class: "label-chip" }, "English"),
          h("p", { class: "big" }, s.en),
          teLine(s),
          h("p", { class: "hint" }, "Say it in Tamil, then tap to flip")),
        h("div", { class: "flash-face back", "aria-hidden": "true" },
          h("span", { class: "label-chip" }, "Tamil"),
          h("p", { class: "big ta", lang: "ta" }, s.ta),
          S.settings.showTl ? h("p", { class: "muted" }, s.tl) : null,
          h("p", { class: "hint" }, "Swipe right if you knew it, left to see it again")));
      const again = h("button", { type: "button", class: "btn btn-bad", disabled: true, onclick: () => answer(false) }, "✗ Again");
      const got = h("button", { type: "button", class: "btn btn-good", disabled: true, onclick: () => answer(true) }, "✓ Got it");
      const listen = h("button", { type: "button", class: "btn", disabled: true, onclick: () => speak(s.ta) }, "🔊 Listen");

      function flip() {
        flipped = !flipped;
        card.classList.toggle("flipped", flipped);
        card.children[0].setAttribute("aria-hidden", String(flipped));
        card.children[1].setAttribute("aria-hidden", String(!flipped));
        [again, got, listen].forEach((b) => (b.disabled = !flipped));
      }
      function answer(ok) {
        markCard(s.id, ok);
        if (ok) { known++; xp += 5; addXP(5); }
        i++;
        show();
      }
      card.addEventListener("click", () => { if (!dragged) flip(); });
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); }
        if (flipped && e.key === "ArrowRight") answer(true);
        if (flipped && e.key === "ArrowLeft") answer(false);
      });
      // Swipe (after flipping): right = got it, left = again.
      let startX = null, dx = 0, dragged = false;
      card.addEventListener("pointerdown", (e) => { if (flipped) { startX = e.clientX; dx = 0; dragged = false; } });
      card.addEventListener("pointermove", (e) => {
        if (startX === null) return;
        dx = e.clientX - startX;
        if (Math.abs(dx) > 8) dragged = true;
        card.style.transform = `rotateY(180deg) translateX(${-dx}px) rotate(${-dx / 25}deg)`;
      });
      const end = () => {
        if (startX === null) return;
        card.style.transform = "";
        startX = null;
        if (Math.abs(dx) > 90) answer(dx > 0);
        setTimeout(() => (dragged = false), 0);
      };
      card.addEventListener("pointerup", end);
      card.addEventListener("pointercancel", end);

      area.replaceChildren(h("div", { class: "flash" }, card), h("div", { class: "btn-row" }, again, listen, got));
      card.focus();
    }
    show();
    return h("section", { class: "stack" }, head.el, area);
  }

  // ---------- quiz ----------
  function distractors(s, pool, n) {
    const others = shuffle(pool.filter((x) => x.id !== s.id && x.ta !== s.ta && x.en !== s.en));
    return others.slice(0, n);
  }
  function viewQuiz(cat) {
    const qs = pickCards(cat.sentences, 10);
    const pool = cat.sentences.length >= 4 ? cat.sentences : allVisibleSentences();
    const head = sessionHeader(cat, cat.mix ? "Quick practice" : "Quiz");
    const area = h("div", { class: "stack" });
    let i = 0, score = 0, combo = 0, xp = 0;

    function show() {
      head.progress(i, qs.length);
      if (i >= qs.length) {
        resultScreen(area, { score, total: qs.length, xp, back: cat.mix ? "#/" : catHref(cat), line: `${score} of ${qs.length} correct.` });
        return;
      }
      const s = qs[i];
      const toTamil = i % 2 === 0; // alternate directions
      const opts = shuffle([s, ...distractors(s, pool, 3)]);
      const feedback = h("p", { class: "feedback", "aria-live": "polite" });
      const next = h("button", { type: "button", class: "btn btn-primary", hidden: true, onclick: () => { i++; show(); } }, "Next →");
      let answered = false;
      const buttons = opts.map((o) => {
        const b = h("button", { type: "button", class: "option", onclick: () => choose(o, b) },
          toTamil ? [h("span", { class: "ta", lang: "ta" }, o.ta), S.settings.showTl ? h("span", { class: "tl" }, o.tl) : null]
            : [h("span", {}, o.en), teLine(o, "span")]);
        return b;
      });
      function choose(o, b) {
        if (answered) return;
        answered = true;
        const ok = o.id === s.id;
        markCard(s.id, ok);
        buttons.forEach((x, k) => { if (opts[k].id === s.id) x.classList.add("correct"); x.disabled = true; });
        if (ok) {
          combo++;
          const gain = 10 + (combo >= 3 ? 5 : 0);
          score++; xp += gain; addXP(gain);
          feedback.className = "feedback good";
          feedback.textContent = combo >= 3 ? `Correct! Combo bonus +5 🔥` : "Correct! 👏";
          speakQuietly(s.ta);
          setTimeout(() => { if (area.isConnected) { i++; show(); } }, 1100);
        } else {
          combo = 0;
          b.classList.add("wrong");
          feedback.className = "feedback bad";
          feedback.textContent = "Not quite. The right answer is highlighted.";
          next.hidden = false;
          next.focus();
        }
        head.combo(combo);
      }
      area.replaceChildren(
        h("div", { class: "card stack" },
          h("span", { class: "label-chip" }, toTamil ? "Pick the Tamil" : "What does this mean?"),
          toTamil ? h("div", {}, h("p", { class: "prompt" }, s.en), teLine(s))
            : h("div", {}, h("p", { class: "prompt ta", lang: "ta" }, s.ta), tlLine(s.tl)),
          h("div", { class: "options" }, buttons),
          feedback, next));
      buttons[0].focus();
    }
    show();
    return h("section", { class: "stack" }, head.el, area);
  }
  // Only speak on success if a voice exists; never nag with a toast here.
  const speakQuietly = (text) => { if (taVoice) speak(text); };

  // ---------- build the sentence ----------
  function viewBuild(cat) {
    const usable = cat.sentences.filter((s) => { const n = s.ta.split(" ").length; return n >= 2 && n <= 8; });
    const rounds = pickCards(usable.length ? usable : cat.sentences, 8);
    const head = sessionHeader(cat, "Build it");
    const area = h("div", { class: "stack" });
    let i = 0, score = 0, xp = 0;

    function show() {
      head.progress(i, rounds.length);
      if (i >= rounds.length) {
        resultScreen(area, { score, total: rounds.length, xp, back: catHref(cat), line: `You built ${score} of ${rounds.length} perfectly.` });
        return;
      }
      const s = rounds[i];
      const taW = s.ta.split(" ");
      const tlW = s.tl.split(" ");
      const tiles = shuffle(taW.map((w, k) => ({ w, t: tlW[k], k })));
      const placed = [];
      let hinted = false, checked = false;
      const zone = h("div", { class: "answer-zone", "aria-label": "Your sentence" });
      const bank = h("div", { class: "chips" });
      const feedback = h("p", { class: "feedback", "aria-live": "polite" });
      const check = h("button", { type: "button", class: "btn btn-primary", disabled: true, onclick: doCheck }, "Check");
      const hint = h("button", { type: "button", class: "btn", onclick: doHint }, "💡 Hint");
      const next = h("button", { type: "button", class: "btn btn-primary", hidden: true, onclick: () => { i++; show(); } }, "Next →");

      const tileEl = (tile, inZone) => h("button", { type: "button", class: "tile", onclick: () => (inZone ? remove(tile) : add(tile)) },
        h("span", { class: "ta", lang: "ta" }, tile.w), S.settings.showTl ? h("span", { class: "tl" }, tile.t) : null);
      function draw() {
        zone.replaceChildren(...placed.map((t) => tileEl(t, true)));
        bank.replaceChildren(...tiles.map((t) => {
          const el = tileEl(t, false);
          if (placed.includes(t)) { el.classList.add("used"); el.disabled = true; }
          return el;
        }));
        check.disabled = placed.length !== tiles.length || checked;
      }
      function add(t) { if (!checked) { placed.push(t); draw(); } }
      function remove(t) { if (!checked) { placed.splice(placed.indexOf(t), 1); draw(); } }
      function doHint() {
        if (checked) return;
        hinted = true;
        // Keep the correct prefix, then add the next right word.
        let n = 0;
        while (n < placed.length && placed[n].w === taW[n]) n++;
        placed.splice(n);
        const nextTile = tiles.find((t) => !placed.includes(t) && t.w === taW[n]);
        if (nextTile) placed.push(nextTile);
        draw();
      }
      function doCheck() {
        checked = true;
        const ok = placed.map((t) => t.w).join(" ") === s.ta;
        markCard(s.id, ok && !hinted);
        zone.classList.add(ok ? "good" : "bad");
        if (ok) {
          const gain = hinted ? 5 : 10;
          score += hinted ? 0 : 1; xp += gain; addXP(gain);
          feedback.className = "feedback good";
          feedback.textContent = hinted ? "Correct, with a hint. +5" : "Perfect! +10";
          speakQuietly(s.ta);
        } else {
          feedback.className = "feedback bad";
          feedback.replaceChildren("Not quite. It should be: ", answerLines(s));
        }
        check.hidden = true; hint.hidden = true; next.hidden = false;
        draw();
        next.focus();
      }
      draw();
      area.replaceChildren(h("div", { class: "card stack" },
        h("span", { class: "label-chip" }, "Put the Tamil words in order"),
        h("p", { class: "prompt" }, s.en),
        teLine(s),
        zone, bank, feedback,
        h("div", { class: "btn-row" }, hint, check, next)));
    }
    show();
    return h("section", { class: "stack" }, head.el, area);
  }

  // ---------- match pairs ----------
  function viewMatch(cat) {
    const short = cat.sentences.filter((s) => s.ta.split(" ").length <= 4);
    const set = pickCards(short.length >= 5 ? short : cat.sentences, 5);
    const head = sessionHeader(cat, "Match");
    const area = h("div", { class: "stack" });
    const started = Date.now();
    let picked = null, matched = 0, mistakes = 0;
    const timer = h("span", { class: "muted small", "aria-live": "off" }, "0s");
    const tick = setInterval(() => (timer.textContent = `${Math.round((Date.now() - started) / 1000)}s`), 1000);
    cleanup = () => clearInterval(tick);

    const item = (s, side) => {
      const b = h("button", { type: "button", class: `match-item${side === "ta" ? " ta" : ""}`, "aria-pressed": "false", lang: side === "ta" ? "ta" : null,
        onclick: () => pick(b, s, side) }, side === "ta" ? s.ta : [s.en, teLine(s, "span")]);
      return b;
    };
    function pick(b, s, side) {
      if (b.classList.contains("done")) return;
      if (!picked || picked.side === side) {
        if (picked) picked.b.setAttribute("aria-pressed", "false");
        picked = { b, s, side };
        b.setAttribute("aria-pressed", "true");
        return;
      }
      const other = picked;
      picked = null;
      other.b.setAttribute("aria-pressed", "false");
      if (other.s.id === s.id) {
        [b, other.b].forEach((x) => x.classList.add("done"));
        markCard(s.id, true);
        matched++;
        head.progress(matched, set.length);
        if (matched === set.length) finish();
      } else {
        mistakes++;
        [b, other.b].forEach((x) => { x.classList.remove("wrong"); void x.offsetWidth; x.classList.add("wrong"); });
      }
    }
    function finish() {
      clearInterval(tick);
      const secs = Math.round((Date.now() - started) / 1000);
      const gain = Math.max(10, 30 - mistakes * 4);
      addXP(gain);
      setTimeout(() => resultScreen(area, { score: set.length - Math.min(mistakes, set.length), total: set.length, xp: gain, back: catHref(cat),
        line: `All ${set.length} pairs in ${secs}s with ${mistakes} mistake${mistakes === 1 ? "" : "s"}.` }), 350);
    }
    area.append(h("div", { class: "card stack" },
      h("div", { class: "goal-top" }, h("span", { class: "label-chip" }, "Tap an English line, then its Tamil"), timer),
      h("div", { class: "match-grid" },
        h("div", { class: "match-col" }, shuffle(set).map((s) => item(s, "en"))),
        h("div", { class: "match-col" }, shuffle(set).map((s) => item(s, "ta"))))));
    head.progress(0, set.length);
    return h("section", { class: "stack" }, head.el, area);
  }

  // ---------- sentence builder ----------
  const builderState = { person: "naan", phrase: "a:eat-rice", tense: "present", neg: false, time: false };

  function viewBuilder() {
    const st = builderState;
    const out = h("div", { class: "card output", "aria-live": "polite" });
    const practice = h("div", { class: "stack" });

    // Who
    const whoBtns = B.persons.map((p) => h("button", { type: "button", "aria-pressed": "false", onclick: () => { st.person = p.id; update(); } },
      h("span", { class: "ta", lang: "ta" }, p.ta),
      h("span", { class: "small" }, p.label + (p.tag ? ` · ${p.tag}` : ""))));
    // What
    const groups = {};
    B.phrases.forEach((ph) => (groups[ph.group] = groups[ph.group] || []).push(ph));
    const select = h("select", { class: "select", "aria-label": "What to say", onchange: () => { st.phrase = select.value; update(); } },
      Object.entries(groups).map(([g, list]) => h("optgroup", { label: g }, list.map((ph) => h("option", { value: ph.id }, ph.label)))));
    // When
    const tenseBtns = B.TENSES.map((t) => h("button", { type: "button", "aria-pressed": "false", onclick: () => { st.tense = t; update(); } },
      t.charAt(0).toUpperCase() + t.slice(1)));
    const negBox = h("input", { type: "checkbox", onchange: () => { st.neg = negBox.checked; update(); } });
    const timeBox = h("input", { type: "checkbox", onchange: () => { st.time = timeBox.checked; update(); } });
    const dice = h("button", { type: "button", class: "btn", onclick: () => { Object.assign(st, B.random()); update(); } }, "🎲 Surprise me");

    // Pick the nearest valid option when a choice isn't available for this phrase.
    function normalize() {
      const ph = B.phraseById[st.phrase];
      if (!B.personAllowed(ph, st.person)) st.person = B.persons.find((p) => B.personAllowed(ph, p.id)).id;
      if (!B.formAvailable(ph, st.tense, st.neg)) {
        const t = B.TENSES.find((x) => B.formAvailable(ph, x, st.neg));
        if (t) st.tense = t; else st.neg = !st.neg;
      }
    }

    function update() {
      normalize();
      const ph = B.phraseById[st.phrase];
      whoBtns.forEach((b, k) => {
        const p = B.persons[k];
        b.setAttribute("aria-pressed", String(p.id === st.person));
        b.disabled = !B.personAllowed(ph, p.id);
      });
      select.value = st.phrase;
      tenseBtns.forEach((b, k) => {
        const t = B.TENSES[k];
        b.setAttribute("aria-pressed", String(t === st.tense));
        b.disabled = !B.formAvailable(ph, t, st.neg) && !B.formAvailable(ph, t, !st.neg);
      });
      negBox.checked = st.neg;
      negBox.disabled = !B.formAvailable(ph, st.tense, !st.neg);
      timeBox.checked = st.time;
      timeBox.disabled = !B.timeAllowed(ph);
      const r = B.generate(st);
      out.replaceChildren(...renderResult(r));
      practice.replaceChildren();
    }

    function renderResult(r) {
      const taLine = h("p", { class: "ta-out", lang: "ta" });
      const tlLine2 = h("p", { class: "tl-out" });
      r.words.forEach((w, k) => {
        if (k) { taLine.append(" "); tlLine2.append(" "); }
        if (w.taHl !== undefined) {
          taLine.append(w.taBase, h("mark", { class: "hl" }, w.taHl));
          const tl = k === 0 ? w.tl.charAt(0).toUpperCase() + w.tl.slice(1) : w.tl;
          tlLine2.append(w.tlHl ? tl.slice(0, tl.length - w.tlHl.length) : tl, w.tlHl ? h("mark", { class: "hl" }, w.tlHl) : "");
        } else {
          taLine.append(w.ta);
          tlLine2.append(k === 0 ? w.tl.charAt(0).toUpperCase() + w.tl.slice(1) : w.tl);
        }
      });
      taLine.append(".");
      tlLine2.append(".");
      return [
        h("p", { class: "en-out" }, r.en, r.tag ? h("span", { class: "muted small" }, `  (${r.tag})`) : null),
        teLine({ te: B.generateTe(st) }),
        taLine,
        S.settings.showTl ? tlLine2 : null,
        h("div", { class: "chips" }, r.words.map((w) => h("span", { class: "chip" },
          h("span", { class: "ta", lang: "ta" }, w.ta), h("span", { class: "tl" }, w.tl), h("span", { class: "gl" }, w.gloss || "·")))),
        h("p", { class: "rule" }, "💡 " + r.rule),
        h("div", { class: "btn-row" },
          speakBtn(r.ta),
          h("button", { type: "button", class: "btn btn-primary", onclick: startPractice }, "🧱 Practice random sentences")),
      ];
    }

    // Random builder sentences as "put the words in order" drills.
    function startPractice() {
      let n = 0, score = 0;
      function round() {
        if (n >= 5) {
          practice.replaceChildren(h("div", { class: "card result" },
            h("div", { class: "big-emoji", "aria-hidden": "true" }, score >= 4 ? "🎉" : "💪"),
            h("h2", {}, `${score} of 5 perfect`),
            h("button", { type: "button", class: "btn btn-primary", onclick: startPractice }, "Another 5")));
          if (score >= 4) confetti();
          return;
        }
        const combo = B.random();
        const r = B.generate(combo);
        const rTe = B.generateTe(combo);
        const target = r.words.map((w) => w.ta);
        const tiles = shuffle(r.words.map((w, k) => ({ w: w.ta, t: w.tl, k })));
        const placed = [];
        const zone = h("div", { class: "answer-zone" });
        const bank = h("div", { class: "chips" });
        const fb = h("p", { class: "feedback", "aria-live": "polite" });
        const check = h("button", { type: "button", class: "btn btn-primary", disabled: true, onclick: () => {
          const ok = placed.map((t) => t.w).join(" ") === target.join(" ");
          zone.classList.add(ok ? "good" : "bad");
          fb.className = "feedback " + (ok ? "good" : "bad");
          fb.textContent = ok ? "Perfect! +10" : "Not quite: " + r.ta;
          if (ok) { score++; addXP(10); speakQuietly(r.ta); }
          check.hidden = true; nextB.hidden = false; nextB.focus();
          draw(true);
        } }, "Check");
        const nextB = h("button", { type: "button", class: "btn btn-primary", hidden: true, onclick: () => { n++; round(); } }, "Next →");
        const tileEl = (t, inZone, locked) => h("button", { type: "button", class: "tile", disabled: locked || null,
          onclick: () => { if (inZone) placed.splice(placed.indexOf(t), 1); else placed.push(t); draw(); } },
          h("span", { class: "ta", lang: "ta" }, t.w), S.settings.showTl ? h("span", { class: "tl" }, t.t) : null);
        function draw(locked) {
          zone.replaceChildren(...placed.map((t) => tileEl(t, true, locked)));
          bank.replaceChildren(...tiles.map((t) => { const el = tileEl(t, false, locked); if (placed.includes(t)) { el.classList.add("used"); el.disabled = true; } return el; }));
          check.disabled = placed.length !== tiles.length;
        }
        draw();
        practice.replaceChildren(h("div", { class: "card stack" },
          h("div", { class: "goal-top" }, h("span", { class: "label-chip" }, `Practice ${n + 1} / 5`), h("span", { class: "muted small" }, r.tag ? `you = ${r.tag}` : "")),
          h("p", { class: "prompt" }, r.en), teLine({ te: rTe }), zone, bank, fb, h("div", { class: "btn-row" }, check, nextB)));
        practice.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      round();
    }

    const node = h("section", { class: "stack" },
      h("div", {},
        h("h1", {}, "🧩 Sentence builder"),
        h("p", { class: "muted" }, "Pick who, what and when, and watch the Tamil change. The highlighted part is the ending that changed."),
        h("p", { style: "margin-top:0.5rem" }, h("span", { class: "count-badge" }, `${B.count().toLocaleString()} combinations`))),
      h("div", { class: "card controls" },
        h("div", { class: "stack" }, h("span", { class: "field-label" }, "Who"), h("div", { class: "who" }, whoBtns)),
        h("label", { class: "stack" }, h("span", { class: "field-label" }, "What"), select),
        h("div", { class: "stack" },
          h("span", { class: "field-label" }, "When"),
          h("div", { class: "control-row" },
            h("div", { class: "seg", role: "group", "aria-label": "Tense" }, tenseBtns),
            h("label", { class: "switch" }, negBox, "Negative"),
            h("label", { class: "switch" }, timeBox, "Add now / yesterday / tomorrow"))),
        h("div", { class: "btn-row" }, dice)),
      out, practice);
    update();
    return node;
  }

  // ---------- me: stats & settings ----------
  // ---------- find: type English / Telugu / Tanglish, get the Tamil ----------
  const STOP = new Set("a an the is are am was be been to of in on at for and or it its i you he she we they my me your our this that these those do does did can will would with so very just m s t ll re ve d".split(" "));
  const enStem = (w) => (w.length > 4 && w.endsWith("ing") ? w.slice(0, -3) : w.length > 3 && w.endsWith("ed") ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
  const enTokens = (t) => (t.toLowerCase().match(/[a-z]+/g) || []).filter((w) => !STOP.has(w)).map(enStem);
  const scriptTokens = (t) => t.split(/[\s,.!?;:()/\-+…"“”']+/).filter(Boolean);
  const hasTe = (t) => /[\u0C00-\u0C7F]/.test(t);
  const hasTa = (t) => /[\u0B80-\u0BFF]/.test(t);
  // 1 for an exact word, 0.6 when one starts with the other (endings: ఆకలి / ఆకలిగా, hungry / hunger)
  const tokHit = (q, words) => {
    let best = 0;
    for (const w of words) {
      if (w === q) return 1;
      if (best < 0.6 && Math.min(w.length, q.length) >= 3 && (w.startsWith(q) || q.startsWith(w))) best = 0.6;
    }
    return best;
  };
  let findIndex = null;
  function buildFindIndex() {
    findIndex = allVisibleSentences().map((s) => {
      const taWords = scriptTokens(s.ta);
      const glEn = new Set(), glTe = new Set();
      taWords.forEach((w) => {
        const g = DATA.glossary[w];
        if (!g) return;
        enTokens(g.m).forEach((x) => glEn.add(x));
        if (g.te) scriptTokens(g.te).forEach((x) => glTe.add(x));
      });
      return { s, en: enTokens(s.en), tl: (s.tl.toLowerCase().match(/[a-z]+/g) || []), te: s.te ? scriptTokens(s.te) : [], ta: taWords, glEn: [...glEn], glTe: [...glTe] };
    });
  }
  function findPhrases(query) {
    const q = query.trim();
    if (!q) return [];
    if (!findIndex) buildFindIndex();
    const lower = q.toLowerCase();
    const latin = enTokens(q), latinRaw = (lower.match(/[a-z]+/g) || []);
    const teQ = hasTe(q) ? scriptTokens(q).filter((w) => hasTe(w)) : [];
    const taQ = hasTa(q) ? scriptTokens(q).filter((w) => hasTa(w)) : [];
    const n = latin.length + teQ.length + taQ.length;
    if (!n) return [];
    const hits = [];
    findIndex.forEach((e) => {
      let total = 0, matched = 0;
      latin.forEach((w, i) => {
        const v = Math.max(tokHit(w, e.en) * 3, tokHit(latinRaw[i] || w, e.tl) * 2, tokHit(w, e.glEn) * 1.5);
        if (v) { total += v; matched++; }
      });
      teQ.forEach((w) => { const v = Math.max(tokHit(w, e.te) * 3, tokHit(w, e.glTe) * 1.5); if (v) { total += v; matched++; } });
      taQ.forEach((w) => { const v = tokHit(w, e.ta) * 3; if (v) { total += v; matched++; } });
      if (!matched || (n >= 2 && matched < Math.ceil(n * 0.5))) return;
      total += (matched / n) * 2;
      if (e.s.en.toLowerCase().includes(lower) || (e.s.te && e.s.te.includes(q)) || e.s.ta.includes(q)) total += 4;
      hits.push({ s: e.s, score: total - e.en.length * 0.05 });
    });
    return hits.sort((a, b) => b.score - a.score).slice(0, 20).map((x) => x.s);
  }
  const clipAudio = new Audio();
  function clipBtn(s, kind, label, aria) {
    return h("button", { type: "button", class: "icon-btn", "aria-label": aria, onclick: (e) => {
      e.stopPropagation();
      if (L.playing) lPause();
      fPause();
      bPause();
      if ("speechSynthesis" in window) speechSynthesis.cancel();
      clipAudio.onerror = () => { if (kind === "ta") speak(s.ta); else toast("Audio isn't available for this one."); };
      clipAudio.src = `./audio/${s.id}.${kind}.mp3`;
      clipAudio.play().catch(() => {});
    } }, label);
  }
  function viewFind(initial) {
    const results = h("div", { class: "stack", "aria-live": "polite" });
    const input = h("input", { class: "search", type: "search", placeholder: "I'm hungry · ఆకలిగా ఉంది · enga poreenga", "aria-label": "Type a phrase in English, Telugu or Tanglish", autocomplete: "off", autocapitalize: "off" });
    const examples = ["I'm hungry", "how much", "ఆకలి", "late", "I love you", "where is", "ఎంత"];
    function run() {
      const q = input.value;
      results.replaceChildren();
      history.replaceState(null, "", q.trim() ? `#/find/${encodeURIComponent(q.trim())}` : "#/find");
      if (!q.trim()) {
        results.append(h("div", { class: "card stack" },
          h("p", { class: "muted" }, "Try one of these:"),
          h("div", { class: "btn-row" }, examples.map((x) => h("button", { type: "button", class: "chip-toggle find-ex", onclick: () => { input.value = x; run(); } }, x)))));
        return;
      }
      const hits = findPhrases(q);
      if (!hits.length) {
        results.append(h("div", { class: "card stack" },
          h("p", {}, "No close phrase found."),
          h("p", { class: "muted small" }, "Try fewer or simpler words, or the Telugu word. This searches the 1,894 phrases in the app. It doesn't translate new sentences.")));
        return;
      }
      results.append(h("p", { class: "muted small" }, `${hits.length} closest phrase${hits.length === 1 ? "" : "s"}`));
      hits.forEach((s) => {
        const c = catById(s.cat);
        results.append(h("div", { class: "find-hit", style: catVars(c) },
          h("a", { class: "find-cat", href: `#/c/${c.id}` }, `${c.emoji} ${c.name}`),
          sentenceCard(s, { clip: true })));
      });
    }
    let timer;
    input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(run, 120); });
    input.value = initial;
    run();
    if (!initial && matchMedia("(hover: hover)").matches) setTimeout(() => input.focus(), 0);
    return h("section", { class: "stack" },
      h("div", { class: "hero" },
        h("h1", {}, "Find a phrase 🔍"),
        h("p", { class: "muted" }, "Type what you want to say in English, Telugu or Tanglish. You get the closest spoken Tamil, with audio.")),
      input, results);
  }
  function viewMe() {
    const mastered = Object.values(S.cards).filter((c) => c.b >= MASTERED).length;
    const setting = (label, control) => h("div", { class: "setting" }, h("span", { style: "font-weight:600" }, label), control);
    const box = (key, onchange) => {
      const el = h("input", { type: "checkbox", class: "switch-input", onchange: () => { onchange(el.checked); } });
      el.checked = !!S.settings[key];
      return el;
    };
    const tl = box("showTl", (v) => { S.settings.showTl = v; save(); });
    const te = box("showTe", (v) => { S.settings.showTe = v; save(); });
    const adult = box("adult", (v) => {
      if (v && !confirm("Show the 18+ categories (Lust, Sex)? Only turn this on if you're 18 or older.")) { adult.checked = false; return; }
      S.settings.adult = v; save(); toast(v ? "18+ categories are visible" : "18+ categories are hidden");
    });
    const goal = h("select", { class: "select", style: "width:auto", "aria-label": "Daily goal", onchange: () => { S.settings.goal = Number(goal.value); save(); } },
      [20, 50, 100, 200].map((g) => h("option", { value: String(g) }, `${g} XP`)));
    goal.value = String(S.settings.goal);
    const reset = h("button", { type: "button", class: "btn btn-bad", onclick: () => {
      if (!confirm("Reset all progress (XP, streak and mastered phrases)? This can't be undone.")) return;
      const settings = S.settings;
      S = JSON.parse(JSON.stringify(DEFAULTS));
      S.settings = settings;
      save(); updateHeader(); render(); toast("Progress reset");
    } }, "Reset progress");

    return h("section", { class: "stack" },
      h("h1", {}, "🏆 Your progress"),
      h("div", { class: "stat-grid" },
        h("div", { class: "card stat" }, h("b", {}, String(S.xp)), h("span", { class: "muted small" }, "total XP")),
        h("div", { class: "card stat" }, h("b", {}, `${S.streak.last >= today() - 1 ? S.streak.count : 0}🔥`), h("span", { class: "muted small" }, `streak · best ${S.streak.best}`)),
        h("div", { class: "card stat" }, h("b", {}, String(mastered)), h("span", { class: "muted small" }, "mastered"))),
      h("div", { class: "card stack" },
        h("h2", {}, "By topic"),
        visibleCats().map((c) => {
          const p = catProgress(c);
          return h("a", { class: "cat-progress", href: `#/c/${c.id}`, style: catVars(c) + ";text-decoration:none" },
            h("span", { "aria-hidden": "true" }, c.emoji),
            h("span", {}, h("span", { class: "small", style: "font-weight:600" }, c.name),
              h("span", { class: "bar", style: "display:block;margin-top:0.25rem" }, h("span", { style: `width:${p.pct}%` }))),
            h("span", { class: "muted small" }, `${p.m}/${p.total}`));
        })),
      h("a", { class: "card builder-link", href: "#/builder" },
        h("span", { "aria-hidden": "true", style: "font-size:1.6rem" }, "🧩"),
        h("span", {}, h("b", {}, "Sentence builder"), h("span", { class: "muted small", style: "display:block" }, "Pick who, what and when. See the verb change."))),
      installCard(),
      h("div", { class: "card" },
        h("h2", { style: "margin-bottom:0.4rem" }, "Settings"),
        setting("Show Tanglish (romanized) text", tl),
        setting("Show Telugu meaning next to English", te),
        setting("Daily goal", goal),
        setting("Show 18+ categories", adult),
        setting("Progress is saved in this browser only", reset)),
      h("p", { class: "muted small" },
        "Sentences are written in spoken Tamil. They were not reviewed by a native speaker yet, so some may sound unnatural. Audio uses your device's Tamil voice when it has one."));
  }

  // ---------- install & offline ----------
  // Service workers only run over http(s); opened from file:// the app still works, just not installable.
  const canOffline = "serviceWorker" in navigator && /^https?:$/.test(location.protocol);
  let installPrompt = null;
  let offlineReady = false;
  const isInstalled = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const rerenderMe = () => { if (location.hash.startsWith("#/me")) render(); };

  if (canOffline) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then(() => { offlineReady = true; rerenderMe(); })
        .catch(() => { /* offline mode unavailable; the app still works online */ });
    });
  }
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; rerenderMe(); });
  window.addEventListener("appinstalled", () => { installPrompt = null; toast("PadiPadi is installed"); rerenderMe(); });

  function installCard() {
    let body;
    if (isInstalled()) {
      body = h("p", { class: "muted" }, "✓ Installed. Open PadiPadi from your home screen or app list.");
    } else if (installPrompt) {
      body = h("button", { type: "button", class: "btn btn-primary", onclick: async () => {
        const p = installPrompt;
        installPrompt = null;
        p.prompt();
        await p.userChoice.catch(() => null);
        render();
      } }, "📲 Install PadiPadi");
    } else if (!canOffline) {
      body = h("p", { class: "muted" }, "Open PadiPadi from its web address (not a saved file) to install it and use it offline.");
    } else if (isIOS()) {
      body = h("p", { class: "muted" }, "In Safari, tap the Share button, then “Add to Home Screen”.");
    } else {
      body = h("p", { class: "muted" }, "Use your browser menu: “Install app” or “Add to Home screen”.");
    }
    const status = !canOffline ? null
      : h("p", { class: "muted small" }, offlineReady
        ? "✓ Ready offline: every sentence, game and the builder work without internet. Audio uses your device's voice, so it may need the Tamil voice downloaded."
        : "Saving the app for offline use…");
    return h("div", { class: "card stack" }, h("h2", {}, "Install the app"), body, status);
  }

  // ---------- start ----------
  applyTheme();
  updateHeader();
  render();
})();
