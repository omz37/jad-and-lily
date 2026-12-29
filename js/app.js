/* Jad & Lily — engagement invitation.
   State machine ported from the mockup: stage 0 (closed) → 1 (seal broken) → 2 (flap open)
   → 3 (card slides out) → 4 (final card, RSVP). CSS reacts to the .st1…st4 classes on the scene. */
(() => {
  'use strict';

  // ---- Settings ---------------------------------------------------------------------------
  // Apps Script web app URL (ends with /exec). Empty = RSVPs are only logged in the console.
  const RSVP_URL = 'https://script.google.com/macros/s/AKfycbyzcUryaF9V2UtimFBegFrD61FzgP8FaSJUGvtJA6gqXNLGlfDrXAXvjJjIPZ83Shmo4Q/exec';
  // Countdown target: Friday 16 April 2027, 5 pm in France (UTC+2 in April), Château d'Hénonville.
  const EVENT_DATE = new Date('2027-04-16T17:00:00+02:00');
  // Haydn, String Quartet Op. 64 No. 5 "The Lark", I. Allegro moderato (Musopen String Quartet, public domain).
  // Ogg is half the size; MP3 for browsers that cannot play Ogg (older Safari).
  const MUSIC_URL = new Audio().canPlayType('audio/ogg; codecs="vorbis"') ? 'assets/haydn-lark.ogg' : 'assets/haydn-lark.mp3';
  const MUSIC_VOLUME = 0.6;
  const STAGE_TIMES = [600, 1450, 3050]; // ms after the tap → stages 2, 3, 4 (the seal dissolves first)
  const LANGS = ['en', 'fr', 'ar'];

  // ---- Helpers ----------------------------------------------------------------------------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const params = new URLSearchParams(location.search);
  const scene = $('#scene');
  const sealBtn = $('#seal');
  const musicBtn = $('#music');
  const I18N = window.I18N;

  const state = {
    stage: 0,
    lang: 'en',
    guest: { slug: '', name: '' },
    rsvp: null,       // response shown as selected
    confirmed: null,  // last response the server accepted (or loaded from localStorage)
    sentName: '',     // name sent with `confirmed` (generic page)
    error: false,
    music: true
  };
  let L = I18N.en;
  let timers = [];
  let finalEl = null;
  let sendChain = Promise.resolve();
  let sendSeq = 0;
  // Easter egg: ?g=golm (or /invite/golm) switches to a Moroccan theme. Nothing is sent to the sheet for it.
  let GOLM = false;

  // Seeded generator: the animation is identical on every visit (same seed and order as the mockup).
  let seed = 11;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };

  const toArabicDigits = (s) => String(s).replace(/[0-9]/g, (n) => '٠١٢٣٤٥٦٧٨٩'[n]);
  const digits = (s) => (state.lang === 'ar' ? toArabicDigits(s) : String(s));

  const fetchJSON = (url) => fetch(url, { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(url + ' ' + r.status);
    return r.json();
  });
  const delay = (ms) => new Promise((res) => setTimeout(res, ms));

  // ---- Guest (from the link) --------------------------------------------------------------
  // No guest list: the name comes from the link only.
  //   ?g=sarahKhoury → "Sarah Khoury" · ?g=tom-and-emma → "Tom and Emma" · ?g=Famille%20Haddad → "Famille Haddad"
  // The slug (lowercase name, words joined by "-") is the key of the guest's row in the Google Sheet,
  // so ?g=sarahKhoury and ?g=sarah-khoury land on the same row.
  const SMALL_WORDS = ['and', 'et', 'de', 'du', 'des', 'la', 'le', '&', 'و'];

  function readGuest() {
    const raw = (params.get('g') || '')
      .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2') // a capital letter starts a new word: sarahKhoury → sarah Khoury
      .replace(/[-_.+]+/g, ' ')                // separators that are handy in a link
      .replace(/[^\p{L}\p{M}\p{N}&' ]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    if (!raw) return { slug: '', name: '' };
    const name = raw.split(' ').map((w, i) =>
      i > 0 && SMALL_WORDS.includes(w.toLowerCase()) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1)
    ).join(' ');
    const slug = raw.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
    return { slug, name };
  }

  // Order: ?lang= in the link (to force one) → browser / device language (first of en, fr, ar
  // in the user's preferred list) → English.
  function pickLang() {
    const fromLink = (params.get('lang') || '').toLowerCase().slice(0, 2);
    if (LANGS.includes(fromLink)) return fromLink;
    const prefs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']);
    for (const p of prefs) {
      const code = String(p || '').toLowerCase().slice(0, 2);
      if (LANGS.includes(code)) return code;
    }
    return 'en';
  }

  // ---- Texts ------------------------------------------------------------------------------
  function applyTexts(root) {
    $$('[data-t]', root).forEach((el) => { el.textContent = L[el.dataset.t] ?? ''; });
    $$('[data-t-aria]', root).forEach((el) => { el.setAttribute('aria-label', L[el.dataset.tAria] ?? ''); });
  }

  function setLang(lang) {
    state.lang = lang;
    L = I18N[lang] || I18N.en;
    if (GOLM && window.I18N_GOLM) L = Object.assign({}, L, window.I18N_GOLM[lang] || {});
    const html = document.documentElement;
    html.lang = lang;
    html.dir = lang === 'ar' ? 'rtl' : 'ltr';
    html.classList.toggle('ar', lang === 'ar');
    document.title = L.envName;
    applyTexts(document);
    const dearWrap = $('#dear-wrap');
    if (state.guest.slug && state.guest.name) {
      // The name goes in a <bdi> so a Latin name inside Arabic text (or the reverse) stays in place.
      const dear = $('#dear');
      const [before, after = ''] = L.dear.split('{name}');
      const bdi = document.createElement('bdi');
      bdi.textContent = state.guest.name;
      dear.replaceChildren(before, bdi, after);
      dearWrap.hidden = false;
    } else {
      dearWrap.hidden = true;
    }
  }

  // ---- Card faces -------------------------------------------------------------------------
  function fillCard(slot) {
    slot.appendChild($(GOLM ? '#card-golm-tpl' : '#card-tpl').content.cloneNode(true));
    applyTexts(slot);
  }

  // ---- Gold dust, sparks, petals ----------------------------------------------------------
  let petalsHTML = '';
  let sparksHTML = '';

  function buildParticles(points) {
    const dust = $('#dust');
    const frag = document.createDocumentFragment();
    points.forEach((p) => {
      const a = rnd() * Math.PI * 2, d = 160 + rnd() * 280;
      const ex = p[0] - 180, ey = p[1] - 170, n = Math.hypot(ex, ey) || 1, k = 70 + rnd() * 120;
      const s = +(2.2 + rnd() * 1.2).toFixed(1);
      const el = document.createElement('span');
      el.className = 'mote';
      el.style.cssText =
        'left:' + (p[0] - s / 2) + 'px;top:' + (p[1] - s / 2) + 'px;width:' + s + 'px;height:' + s + 'px;' +
        '--sx:' + Math.round(Math.cos(a) * d) + 'px;--sy:' + Math.round(Math.sin(a) * d) + 'px;' +
        '--ex:' + Math.round(ex / n * k) + 'px;--ey:' + Math.round(ey / n * k + 40) + 'px;' +
        'animation-delay:' + (rnd() * 0.6).toFixed(2) + 's';
      frag.appendChild(el);
    });
    dust.appendChild(frag);

    // Petals use the generator right after the dust, like the mockup.
    // golm: mint leaves instead of rose petals.
    const fills = GOLM ? ['#2E8B57', '#3E9B66', '#5DB07A', '#24724A'] : ['#E6C3B8', '#D9A99C', '#EFD3C9', '#C9978A'];
    const vein = GOLM ? 'rgba(255,255,255,.35)' : 'rgba(150,90,80,.25)';
    const petals = [];
    for (let i = 0; i < 26; i++) {
      const w = 10 + Math.round(rnd() * 9);
      const css = 'left:' + Math.round(rnd() * 100) + '%;width:' + w + 'px;height:' + Math.round(w * 1.25) + 'px;' +
        '--sw:' + Math.round(rnd() * 160 - 80) + 'px;--rot:' + Math.round(rnd() * 720 - 360) + 'deg;' +
        'animation-duration:' + (6 + rnd() * 5).toFixed(1) + 's;animation-delay:' + (rnd() * 5).toFixed(1) + 's';
      const fl = 'animation-duration:' + (1.6 + rnd() * 1.6).toFixed(1) + 's';
      petals.push(
        '<span class="petal" style="' + css + '"><svg viewBox="0 0 24 30" style="' + fl + '">' +
        '<path d="M12 0 C21 6 23 19 12 30 C1 19 3 6 12 0 Z" fill="' + fills[i % 4] + '"></path>' +
        '<path d="M12 3 C13 12 13 20 12 27" stroke="' + vein + '" stroke-width=".8" fill="none"></path></svg></span>'
      );
    }
    petalsHTML = petals.join('');

    const sparks = [];
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + Math.sin(i * 7.3) * 0.3;
      const d = 130 + ((i * 53) % 90);
      const s = 3 + (i % 4);
      sparks.push(
        '<span class="spark" style="left:' + (180 - s / 2) + 'px;top:' + (234 - s / 2) + 'px;width:' + s + 'px;height:' + s + 'px;' +
        '--dx:' + Math.round(Math.cos(a) * d) + 'px;--dy:' + Math.round(Math.sin(a) * d * 1.25) + 'px;' +
        'animation-delay:' + (0.2 + (i % 6) * 0.06).toFixed(2) + 's"></span>'
      );
    }
    sparksHTML = sparks.join('');

    // Gold dust the seal dissolves into: starts spread over the seal, rises and fades.
    // Fixed formulas (not the seeded generator) so the dust and petals above stay unchanged.
    const sealDust = [];
    for (let i = 0; i < 40; i++) {
      const a = i * 2.39996;                      // golden angle: even spread over the seal
      const r = 6 + (i * 37 % 29);                // 6–34 px from the centre
      const x = Math.round(Math.cos(a) * r), y = Math.round(Math.sin(a) * r);
      const s = 3 + (i % 3);
      sealDust.push(
        '<span class="sd" style="left:' + (x - s / 2) + 'px;top:' + (y - s / 2) + 'px;width:' + s + 'px;height:' + s + 'px;' +
        '--dx:' + Math.round(x * 2.6 + Math.sin(i * 1.7) * 30) + 'px;--dy:' + Math.round(-110 - ((i * 53) % 150)) + 'px;' +
        'animation-delay:' + (0.05 + (i % 7) * 0.04).toFixed(2) + 's"></span>'
      );
    }
    $('.seal-dust').innerHTML = sealDust.join('');
  }

  // ---- Stage machine ----------------------------------------------------------------------
  function setStage(s) {
    state.stage = s;
    for (let i = 1; i <= 4; i++) scene.classList.toggle('st' + i, s >= i);
    sealBtn.disabled = s >= 1;
    if (s >= 1) document.body.classList.add('opened');
    document.body.classList.toggle('final-on', s >= 4);
    if (s >= 4 && !finalEl) mountFinal();
    if (s < 4 && finalEl) { finalEl.remove(); finalEl = null; }
  }

  function open() {
    if (state.stage > 0) return;
    setStage(1);
    if (state.music && (!audio || audio.paused)) startMusic(); // inside the tap: allowed on iPhone
    STAGE_TIMES.forEach((t, i) => timers.push(setTimeout(() => setStage(i + 2), t)));
  }

  function replay() {
    timers.forEach(clearTimeout);
    timers = [];
    setStage(0);
    sealBtn.focus({ preventScroll: true });
  }

  // ---- Final card + RSVP ------------------------------------------------------------------
  function mountFinal() {
    const frag = $('#final-tpl').content.cloneNode(true);
    finalEl = frag.querySelector('.final');
    fillCard(finalEl.querySelector('[data-card]'));
    applyTexts(finalEl);
    finalEl.querySelector('.sparks').innerHTML = sparksHTML;
    finalEl.querySelector('.petals').innerHTML = petalsHTML;

    // Tilt + light following the mouse (desktop only).
    const tilt = finalEl.querySelector('.tilt');
    tilt.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const b = tilt.getBoundingClientRect();
      const tx = (e.clientX - b.left) / b.width, ty = (e.clientY - b.top) / b.height;
      tilt.style.setProperty('--ry', ((tx - 0.5) * 10).toFixed(2) + 'deg');
      tilt.style.setProperty('--rx', ((0.5 - ty) * 8).toFixed(2) + 'deg');
      tilt.style.setProperty('--shx', Math.round(tx * 100) + '%');
      tilt.style.setProperty('--shy', Math.round(ty * 100) + '%');
    });
    tilt.addEventListener('pointerleave', () => {
      ['--ry', '--rx', '--shx', '--shy'].forEach((p) => tilt.style.removeProperty(p));
    });

    const input = finalEl.querySelector('.name-input');
    if (!state.guest.slug) {
      input.hidden = false;
      input.placeholder = L.askName;
      input.setAttribute('aria-label', L.askName);
      input.value = state.sentName;
      input.addEventListener('input', renderRsvp);
    }
    finalEl.querySelectorAll('.rsvp-btn').forEach((b) => b.addEventListener('click', () => choose(b.dataset.r)));

    scene.appendChild(frag);
    renderCountdown();
    renderRsvp();
  }

  function renderCountdown() {
    if (!finalEl) return;
    const t = Math.floor(Math.max(0, EVENT_DATE.getTime() - Date.now()) / 1000);
    const pad = (n) => (n < 10 ? '0' : '') + n;
    const vals = [Math.floor(t / 86400), pad(Math.floor(t / 3600) % 24), pad(Math.floor(t / 60) % 60), pad(t % 60)];
    finalEl.querySelectorAll('.cd-unit').forEach((u, i) => {
      u.querySelector('.cd-num').textContent = digits(vals[i]);
      u.querySelector('.cd-lab').textContent = L.units[i];
    });
  }

  function currentName() {
    if (state.guest.slug) return state.guest.name;
    const input = finalEl && finalEl.querySelector('.name-input');
    return input ? input.value.trim().slice(0, 120) : '';
  }

  function renderRsvp() {
    if (!finalEl) return;
    const needName = !state.guest.slug && !currentName();
    finalEl.querySelector('.btns').classList.toggle('chosen', !!state.rsvp);
    finalEl.querySelectorAll('.rsvp-btn').forEach((b) => {
      const on = b.dataset.r === state.rsvp;
      b.classList.toggle('sel', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.disabled = needName;
    });
    finalEl.querySelector('.msg').textContent = state.error
      ? L.rsvpError
      : state.rsvp === 'yes' ? L.msgYesS : state.rsvp === 'no' ? L.msgNoS : '';
  }

  const storeKey = () => 'jl-rsvp:' + (state.guest.slug || '_');

  function loadStoredRsvp() {
    try {
      const v = JSON.parse(localStorage.getItem(storeKey()) || 'null');
      if (v && (v.response === 'yes' || v.response === 'no')) {
        state.rsvp = state.confirmed = v.response;
        state.sentName = typeof v.name === 'string' ? v.name : '';
      }
    } catch (e) { /* private mode, corrupted value: ignore */ }
  }

  function storeRsvp(response, name) {
    try { localStorage.setItem(storeKey(), JSON.stringify({ response, name, at: Date.now() })); } catch (e) { /* ignore */ }
  }

  function choose(response) {
    const name = currentName();
    if (!state.guest.slug && !name) {
      const input = finalEl && finalEl.querySelector('.name-input');
      if (input) input.focus();
      return;
    }
    // Same answer already saved (or on its way): nothing to send.
    if (response === state.rsvp && !state.error && name === (state.sentName || name)) return;

    state.rsvp = response;
    state.error = false;
    renderRsvp();

    const seq = ++sendSeq;
    // Requests go out one after the other, so the sheet always ends with the last choice.
    sendChain = sendChain
      .then(() => sendRsvp({ slug: state.guest.slug, name, response, lang: state.lang }))
      .then(() => {
        state.confirmed = response;
        state.sentName = name;
        storeRsvp(response, name);
      }, (err) => {
        console.error('RSVP failed:', err);
        if (seq !== sendSeq) return; // a newer choice is already on its way
        state.rsvp = state.confirmed;
        state.error = true;
        renderRsvp();
      });
  }

  // Opening a personal link creates the guest's row in the sheet ("Opened"), once per browser
  // session. It never overwrites an answer already given.
  function recordVisit() {
    if (!state.guest.slug || !RSVP_URL || GOLM) return;
    const key = 'jl-open:' + state.guest.slug;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch (e) { /* ignore */ }
    sendRsvp({ slug: state.guest.slug, name: state.guest.name, response: 'opened', lang: state.lang })
      .catch((err) => console.warn('Visit not recorded:', err));
  }

  async function sendRsvp(payload) {
    if (GOLM) { await delay(300); return; } // easter egg: answers stay on this device only
    if (!RSVP_URL) {
      console.warn('RSVP_URL is not set in js/app.js — response not sent:', payload);
      await delay(300);
      return;
    }
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 15000);
    try {
      // text/plain = no CORS preflight (Apps Script cannot answer one).
      const res = await fetch(RSVP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        signal: ctrl.signal
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'rejected');
    } finally {
      clearTimeout(to);
    }
  }

  // ---- Music ------------------------------------------------------------------------------
  let audio = null;
  let fadeIv = null;
  let resumeOnShow = false;

  function ensureAudio() {
    if (!audio) {
      try {
        // golm: Moroccan music generated live (js/golm.js); otherwise the piano file.
        audio = GOLM && window.GolmMusic ? window.GolmMusic() : new Audio(MUSIC_URL);
        audio.loop = true;
        audio.preload = 'auto';
        // Show the sound button as soon as music is actually heard.
        audio.addEventListener('playing', () => document.body.classList.add('sound'));
      } catch (e) { audio = null; }
    }
    return audio;
  }

  // Autoplay: try at page load. Browsers (always on iPhone, usually on Android and on a first
  // visit on desktop) refuse sound before the visitor touches the page: then the music starts
  // on the very first tap / click / key press anywhere, not only on the seal.
  const UNLOCK_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
  function unlockOnGesture(e) {
    if (e.target && e.target.closest && e.target.closest('#music')) return; // the button handles itself
    removeUnlock();
    if (state.music && (!audio || audio.paused)) startMusic();
  }
  function removeUnlock() {
    UNLOCK_EVENTS.forEach((t) => document.removeEventListener(t, unlockOnGesture, true));
  }
  function tryAutoplay() {
    const a = ensureAudio();
    if (!a) return;
    try { a.volume = 0; } catch (e) { /* iOS */ }
    UNLOCK_EVENTS.forEach((t) => document.addEventListener(t, unlockOnGesture, true));
    const p = a.play();
    if (p && p.then) {
      p.then(() => { removeUnlock(); fadeTo(MUSIC_VOLUME); }, () => { /* blocked: wait for a gesture */ });
    }
  }

  // 16 steps of 70 ms. On iPhone `volume` is read-only: the loop still stops after 16 steps.
  function fadeTo(target) {
    const a = audio;
    if (!a) return;
    if (fadeIv) clearInterval(fadeIv);
    const from = a.volume;
    let step = 0;
    fadeIv = setInterval(() => {
      step += 1;
      try { a.volume = Math.max(0, Math.min(1, from + (target - from) * Math.min(step, 16) / 16)); } catch (e) { /* iOS */ }
      if (step >= 16) {
        clearInterval(fadeIv);
        fadeIv = null;
        if (target === 0) a.pause();
      }
    }, 70);
  }

  function startMusic() {
    const a = ensureAudio();
    if (!a) return;
    try { a.volume = 0; } catch (e) { /* iOS */ }
    const p = a.play();
    if (p && p.catch) p.catch(() => {});
    fadeTo(MUSIC_VOLUME);
  }

  function toggleMusic() {
    removeUnlock();
    state.music = !state.music;
    musicBtn.setAttribute('aria-pressed', state.music ? 'true' : 'false');
    if (state.music) startMusic(); else fadeTo(0);
  }

  document.addEventListener('visibilitychange', () => {
    if (!audio) return;
    if (document.hidden) {
      resumeOnShow = !audio.paused;
      if (fadeIv) { clearInterval(fadeIv); fadeIv = null; }
      audio.pause();
    } else if (resumeOnShow && state.music) {
      resumeOnShow = false;
      startMusic();
    }
  });

  // ---- Boot -------------------------------------------------------------------------------
  async function boot() {
    sealBtn.addEventListener('click', open);
    musicBtn.addEventListener('click', toggleMusic);
    $('#replay').addEventListener('click', replay);

    state.guest = readGuest();
    GOLM = state.guest.slug === 'golm';
    if (GOLM) {
      document.documentElement.classList.add('golm');
      $$('.seal-half').forEach((img) => { img.src = 'assets/golm-seal.svg'; });
      const tc = $('meta[name="theme-color"]');
      if (tc) tc.content = '#F6E6CB';
    }
    scene.classList.toggle('ask', !state.guest.slug);
    document.body.classList.toggle('ask-name', !state.guest.slug);
    setLang(pickLang());
    fillCard($('.inner-card-scale'));
    loadStoredRsvp();
    recordVisit();

    const points = await fetchJSON('data/monogram-points.json').catch((e) => { console.warn(e); return []; });
    buildParticles(points);

    // Wait (briefly) for the fonts used by the intro, so the texts do not jump.
    if (document.fonts && document.fonts.load) {
      const fonts = state.lang === 'ar'
        ? ['700 18px Amiri', '400 30px "Amiri Quran"']
        : ['600 14px Cinzel', '400 32px "Pinyon Script"', '700 13px Cinzel'];
      if (GOLM && state.lang !== 'ar') fonts.push('700 32px "El Messiri"', '600 16px "El Messiri"');
      await Promise.race([Promise.all(fonts.map((f) => document.fonts.load(f, L.envName))).catch(() => {}), delay(2000)]);
    }

    document.body.classList.add('ready');
    setInterval(renderCountdown, 1000);
    tryAutoplay();
  }

  boot();
})();
