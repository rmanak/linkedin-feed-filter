/*
 * LinkedIn Feed Filter – content script.
 *
 * Strategy (see linkedin-feed-filter-spec_V2.md):
 *  - Watch the DOM with one MutationObserver. Map every mutation to its feed-item wrapper
 *    (a direct child of [data-testid="mainFeed"]) and re-classify only those dirty wrappers,
 *    batched once per animation frame so nothing flashes on screen.
 *  - Hide a matching post by setting data-lf-state on its wrapper. CSS keeps the wrapper in
 *    the layout at 1px height, because display:none or height:0 stops LinkedIn's lazy
 *    loader (spec §5). Nodes are never removed.
 *  - Use data-* attributes, not classes: React rewrites className on re-render.
 */
(() => {
  'use strict';
  if (globalThis.__lfFeedFilterLoaded) return;
  globalThis.__lfFeedFilterLoaded = true;

  const { classify, SEL } = globalThis.LF_CLASSIFIER;
  const DEFAULTS = globalThis.LF_DEFAULTS;
  const RESOLVE = globalThis.LF_RESOLVE;
  const SHORT = globalThis.LF_SHORT;
  const FEED_TAGS = ['promoted', 'notConnected', 'notConnectedContext', 'followedBy', 'recommended', 'socialActivity'];
  const COUNTED_STATES = new Set(['hidden', 'placeholder', 'debug']);
  const STYLE_ID = 'lf-dynamic-style';

  let settings = { ...DEFAULTS };
  let feed = null;
  let fullScan = true;
  let dirty = new Set();
  let frame = 0;
  let lastHref = location.href;
  let lastReported = -1;
  let observer = null;
  let urlTimer = 0;
  let dead = false;
  const records = new WeakMap(); // wrapper -> classify() result
  const warned = new Set(); // diagnostics already logged on this page

  // Right-rail ad state (optional feature).
  let railMarked = new Set();
  let railPending = false;
  let railTimer = 0;
  let railLast = 0;

  const onFeedPage = () => location.pathname.startsWith('/feed');

  function setAttr(el, name, value) {
    if (value == null) {
      if (el.hasAttribute(name)) el.removeAttribute(name);
    } else if (el.getAttribute(name) !== value) {
      el.setAttribute(name, value);
    }
  }

  // ---------------------------------------------------------------- scheduling

  function schedule() {
    if (frame || dead) return;
    frame = requestAnimationFrame(flush);
  }

  function onMutations(mutations) {
    if (!onFeedPage()) {
      if (location.href !== lastHref) schedule();
      return;
    }
    const f = feed && feed.isConnected ? feed : null;
    if (!f) {
      fullScan = true;
      schedule();
      return;
    }
    let touched = false;
    let seen = null;
    for (const m of mutations) {
      const target = m.target;
      if (target === f) {
        for (const n of m.addedNodes) if (n.nodeType === 1) dirty.add(n);
        touched = true;
        continue;
      }
      if (seen === null) seen = new Set();
      if (seen.has(target)) continue;
      seen.add(target);
      if (!f.contains(target)) {
        if (settings.rightRailAds && settings.enabled && target.id !== STYLE_ID) railPending = true;
        continue;
      }
      let n = target;
      while (n && n.parentNode !== f) n = n.parentNode;
      if (n) {
        dirty.add(n);
        touched = true;
      }
    }
    if (touched || railPending) schedule();
  }

  function flush() {
    frame = 0;
    if (dead) return;
    if (location.href !== lastHref) {
      lastHref = location.href;
      fullScan = true;
    }
    if (!onFeedPage()) {
      dirty = new Set();
      clearRail();
      report();
      return;
    }
    if (!feed || !feed.isConnected) {
      feed = document.querySelector(SEL.feed);
      fullScan = true;
      if (feed) updateGap();
    }
    const batch = dirty;
    dirty = new Set();
    if (feed) {
      const list = fullScan ? Array.from(feed.children) : batch;
      for (const w of list) if (w.parentNode === feed) processWrapper(w);
      if (fullScan) railPending = true;
    }
    fullScan = false;
    if (railPending) scheduleRail();
    if (settings.mode === 'debug') diagnose();
    report();
  }

  // ---------------------------------------------------------------- feed items

  function processWrapper(w) {
    let res = null;
    try {
      res = classify(w);
    } catch (e) {
      console.warn('[LinkedIn Feed Filter] classify failed', e);
    }
    // null means "not a post right now". Keep any earlier result so a card that briefly
    // empties during a React re-render doesn't flash back into view.
    if (res) records.set(w, res);
    applyState(w, records.get(w));
  }

  function applyState(w, rec) {
    let state = null;
    let label = null;
    const matched = settings.enabled && rec ? rec.tags.filter((t) => settings[t]) : [];
    if (matched.length) {
      const what = matched.map((t) => SHORT[t]).join(', ');
      const who = rec.name ? ` · ${rec.name}` : '';
      if (settings.mode === 'debug') {
        state = 'debug';
        label = `${what}${who}${rec.context ? ` ← ${rec.context}` : ''}`;
      } else if (w.hasAttribute('data-lf-revealed')) {
        state = 'revealed';
      } else if (settings.mode === 'placeholder') {
        state = 'placeholder';
        label = `Hidden: ${what}${who}  (click to show)`;
      } else {
        state = 'hidden';
      }
    }
    setAttr(w, 'data-lf-state', state);
    setAttr(w, 'data-lf-label', label);
    if (state === 'debug') {
      setAttr(w, 'title', `LinkedIn Feed Filter: ${label}`);
      w.setAttribute('data-lf-titled', '');
    } else if (w.hasAttribute('data-lf-titled')) {
      w.removeAttribute('title');
      w.removeAttribute('data-lf-titled');
    }
  }

  function reapplyAll() {
    if (feed && feed.isConnected) {
      for (const w of feed.children) {
        const rec = records.get(w);
        if (rec || w.hasAttribute('data-lf-state')) applyState(w, rec);
      }
    }
    scanRailNow();
    if (settings.mode === 'debug') diagnose();
    report();
  }

  // ---------------------------------------------------------------- diagnostics (debug mode)

  function feedRecords() {
    if (!feed || !feed.isConnected) return [];
    return Array.from(feed.children, (w) => [w, records.get(w)]).filter(([, rec]) => rec);
  }

  function warnOnce(msg) {
    if (warned.has(msg)) return;
    warned.add(msg);
    console.warn(`[LinkedIn Feed Filter] ${msg}`);
  }

  /** Say which hook broke when LinkedIn changes its markup again (spec V2 §9.6, §9.8). */
  function diagnose() {
    const recs = feedRecords().map(([, rec]) => rec);
    const actors = recs.filter((r) => r.hasActor);
    if (recs.length >= 10 && !actors.length) warnOnce('author row not found: check SEL.actor');
    if (actors.length >= 10 && !actors.some((r) => r.rel)) {
      warnOnce('no Follow/Connect/Join button found on any post: check RELATIONSHIP');
    }
    if (recs.some((r) => r.degree)) warnOnce('degree markers (2nd / 3rd+) are back in the feed');
  }

  // For the DevTools console, with this extension selected as the JavaScript context.
  globalThis.__lfTable = () =>
    console.table(
      feedRecords().map(([w, r]) => ({
        name: r.name,
        state: w.getAttribute('data-lf-state') || 'shown',
        tags: r.tags.join(', '),
        button: r.rel || '',
        context: r.context,
      }))
    );

  // ---------------------------------------------------------------- layout & clicks

  /** margin-bottom for collapsed items = -(row gap + 1px), so hidden posts leave no gap (spec §8). */
  function updateGap() {
    const raw = getComputedStyle(feed).rowGap;
    const parsed = raw === 'normal' ? 0 : parseFloat(raw);
    const gap = Number.isFinite(parsed) ? parsed : 4;
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(style);
    }
    const css = `${SEL.feed} > [data-lf-state="hidden"] { margin-bottom: ${-(gap + 1)}px !important; }`;
    if (style.textContent !== css) style.textContent = css;
  }

  // Placeholder mode: a click on the bar reveals that one post.
  function onClick(e) {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const w = t.closest('[data-lf-state="placeholder"]');
    if (!w || !feed || w.parentNode !== feed) return;
    e.preventDefault();
    e.stopPropagation();
    w.setAttribute('data-lf-revealed', '');
    applyState(w, records.get(w));
    report();
  }

  // ---------------------------------------------------------------- right-rail ads (optional)

  function scheduleRail() {
    railPending = false;
    if (railTimer) return;
    const wait = Math.max(0, 750 - (Date.now() - railLast));
    railTimer = setTimeout(() => {
      railTimer = 0;
      if (dead) return;
      scanRailNow();
      report();
    }, wait);
  }

  function clearRail() {
    for (const el of railMarked) el.removeAttribute('data-lf-rail');
    railMarked = new Set();
  }

  /** Smallest card-like ancestor of a "Promoted" label that sits outside the feed list. */
  function railCard(el) {
    const marked = el.closest('[data-lf-rail]');
    if (marked) return marked; // already hidden; its ancestors' geometry has changed, so don't climb again
    let n = el;
    for (let i = 0; i < 15; i++) {
      const p = n.parentElement;
      if (!p || p === document.body || p.matches('main, aside, [role="complementary"]')) break;
      if (feed && p.contains(feed)) break;
      if (p.getBoundingClientRect().height > 650) break;
      n = p;
      if (n.matches('section, article')) break;
    }
    return n === el ? null : n;
  }

  function scanRailNow() {
    railLast = Date.now();
    if (!(settings.enabled && settings.rightRailAds && onFeedPage() && document.body)) {
      clearRail();
      return;
    }
    const state = settings.mode === 'debug' ? 'debug' : 'hidden';
    const found = new Set();
    const snap = document.evaluate(
      '//body//*[text()[normalize-space()="Promoted"]]',
      document,
      null,
      XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
      null
    );
    for (let i = 0; i < snap.snapshotLength; i++) {
      const el = snap.snapshotItem(i);
      if (feed && feed.contains(el)) continue;
      const card = railCard(el);
      if (card) found.add(card);
    }
    for (const el of railMarked) if (!found.has(el)) el.removeAttribute('data-lf-rail');
    for (const el of found) setAttr(el, 'data-lf-rail', state);
    railMarked = found;
  }

  // ---------------------------------------------------------------- stats & badge

  function computeStats() {
    const byTag = Object.fromEntries(FEED_TAGS.map((t) => [t, 0]));
    let posts = 0;
    let hidden = 0;
    const active = onFeedPage() && feed && feed.isConnected;
    if (active) {
      for (const w of feed.children) {
        const rec = records.get(w);
        if (!rec) continue;
        posts++;
        if (!COUNTED_STATES.has(w.getAttribute('data-lf-state'))) continue;
        hidden++;
        for (const t of rec.tags) if (settings[t]) byTag[t]++;
      }
    }
    byTag.rightRailAds = railMarked.size;
    return { onFeed: onFeedPage(), feedFound: !!active, posts, hidden, rail: railMarked.size, byTag, mode: settings.mode, enabled: settings.enabled };
  }

  function report() {
    const s = computeStats();
    const count = s.hidden + s.rail;
    if (count === lastReported) return;
    lastReported = count;
    try {
      const p = chrome.runtime.sendMessage({ type: 'lf:count', count });
      if (p && p.catch) p.catch(() => {});
    } catch (_) {
      teardown(); // extension was reloaded/removed; this script is orphaned
    }
  }

  // ---------------------------------------------------------------- lifecycle

  function teardown() {
    dead = true;
    if (observer) observer.disconnect();
    clearInterval(urlTimer);
    clearTimeout(railTimer);
    if (frame) cancelAnimationFrame(frame);
    document.removeEventListener('click', onClick, true);
  }

  function onStorageChanged(changes, area) {
    if (area !== 'sync') return;
    let resetReveals = false;
    for (const [key, { newValue }] of Object.entries(changes)) {
      if (!(key in DEFAULTS)) continue;
      settings[key] = newValue === undefined ? DEFAULTS[key] : newValue;
      if (key === 'mode' || key === 'enabled') resetReveals = true;
    }
    if (resetReveals) {
      for (const el of document.querySelectorAll('[data-lf-revealed]')) el.removeAttribute('data-lf-revealed');
    }
    reapplyAll();
  }

  function onMessage(msg, _sender, sendResponse) {
    if (msg && msg.type === 'lf:stats') sendResponse(computeStats());
  }

  async function init() {
    try {
      settings = RESOLVE(await chrome.storage.sync.get(null));
    } catch (_) {
      /* keep defaults */
    }
    chrome.storage.onChanged.addListener(onStorageChanged);
    chrome.runtime.onMessage.addListener(onMessage);
    document.addEventListener('click', onClick, true);

    observer = new MutationObserver(onMutations);
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });

    // SPA navigation: pushState in the page's world is invisible to us, so poll the URL cheaply.
    urlTimer = setInterval(() => {
      try {
        if (!chrome.runtime || !chrome.runtime.id) return teardown();
      } catch (_) {
        return teardown();
      }
      if (location.href !== lastHref) {
        fullScan = true;
        schedule();
      }
    }, 1000);
    window.addEventListener('popstate', () => {
      fullScan = true;
      schedule();
    });

    fullScan = true;
    schedule();
  }

  init();
})();
