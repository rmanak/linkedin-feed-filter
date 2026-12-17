'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { F, N } = require('./fixtures');

const SRC = ['defaults.js', 'classifier.js', 'content.js'].map((f) =>
  fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8')
);

const open = [];
test.afterEach(async () => {
  // Detach the document first so jsdom's teardown doesn't fire our observer on a closed window,
  // then close (stops the content script's URL-poll interval).
  for (const d of open) d.window.document.documentElement.remove();
  await new Promise((r) => setTimeout(r, 5));
  while (open.length) open.pop().window.close();
});

function setup({ stored = {}, url = 'https://www.linkedin.com/feed/' } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  open.push(dom);
  const w = dom.window;
  const storageListeners = [];
  const msgListeners = [];
  const sent = [];
  w.chrome = {
    runtime: {
      id: 'test',
      sendMessage: (m) => (sent.push(m), Promise.resolve()),
      onMessage: { addListener: (fn) => msgListeners.push(fn) },
    },
    storage: {
      sync: { get: async (d) => ({ ...d, ...stored }) },
      onChanged: { addListener: (fn) => storageListeners.push(fn) },
    },
  };
  for (const code of SRC) w.eval(code);
  const doc = w.document;
  const change = (obj) => {
    const changes = Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, { newValue: v }]));
    storageListeners.forEach((fn) => fn(changes, 'sync'));
  };
  const stats = () => {
    let out;
    msgListeners.forEach((fn) => fn({ type: 'lf:stats' }, {}, (r) => (out = r)));
    return out;
  };
  return { dom, w, doc, sent, change, stats };
}

const frames = (w, n = 3) =>
  new Promise((res) => {
    const step = (k) => (k ? w.requestAnimationFrame(() => step(k - 1)) : setTimeout(res, 5));
    setTimeout(() => step(n), 5);
  });

function mountFeed(doc, items) {
  doc.body.innerHTML = `<main id="workspace"><section aria-label="Primary content">
    <div role="list" data-testid="mainFeed" data-component-type="LazyColumn"></div></section></main>`;
  const feed = doc.querySelector('[data-testid="mainFeed"]');
  feed.innerHTML = items.join('');
  return feed;
}
const states = (feed) => [...feed.children].map((c) => c.getAttribute('data-lf-state'));

test('hides the four categories, leaves everything else, counts on badge', async () => {
  const { w, doc, sent, stats } = setup();
  const feed = mountFeed(doc, [
    F.composer(), F.sortBar(),
    F.promoted(), F.secondDegree(), F.thirdDegree(), F.followedByCompany(),
    F.firstDegree(), F.recommendedModule(), F.likesThis(), F.emptyPlaceholder(),
  ]);
  await frames(w);
  assert.deepEqual(states(feed), [null, null, 'hidden', 'hidden', 'hidden', 'hidden', null, null, null, null]);
  assert.equal(sent.at(-1).count, 4);
  const s = stats();
  assert.equal(s.hidden, 4);
  assert.equal(s.posts, 7); // composer/sort bar/placeholder are not posts
  assert.deepEqual(
    { p: s.byTag.promoted, n: s.byTag.notConnected, f: s.byTag.followedBy },
    { p: 1, n: 2, f: 1 }
  );
  // dynamic gap style injected
  assert.ok(doc.getElementById('lf-dynamic-style'));
});

test('appended and late-filled wrappers are classified (infinite scroll)', async () => {
  const { w, doc } = setup();
  const feed = mountFeed(doc, [F.firstDegree()]);
  await frames(w);
  feed.insertAdjacentHTML('beforeend', F.promoted('Xylem') + F.emptyWrapper());
  await frames(w);
  assert.deepEqual(states(feed), [null, 'hidden', null]);
  // the empty wrapper gets its card later
  const late = feed.lastElementChild.firstElementChild;
  const tmp = doc.createElement('div');
  tmp.innerHTML = F.thirdDegree('Late Person');
  late.appendChild(tmp.firstElementChild.firstElementChild.firstElementChild);
  await frames(w);
  assert.deepEqual(states(feed), [null, 'hidden', 'hidden']);
});

test('feed element mounting after load and being replaced (SPA)', async () => {
  const { w, doc } = setup();
  await frames(w);
  let feed = mountFeed(doc, [F.promoted()]);
  await frames(w);
  assert.deepEqual(states(feed), ['hidden']);
  feed = mountFeed(doc, [F.secondDegree(), F.firstDegree()]);
  await frames(w);
  assert.deepEqual(states(feed), ['hidden', null]);
});

test('per-category toggles and master switch apply live', async () => {
  const { w, doc, change } = setup({ stored: { notConnected: false } });
  const feed = mountFeed(doc, [F.promoted(), F.secondDegree(), F.followedByPerson()]);
  await frames(w);
  // followedByPerson is also 2nd; still hidden because followedBy is on
  assert.deepEqual(states(feed), ['hidden', null, 'hidden']);
  change({ followedBy: false });
  assert.deepEqual(states(feed), ['hidden', null, null]);
  change({ notConnected: true });
  // followedByPerson has a network reason, so the "Not connected" toggle doesn't hide it
  assert.deepEqual(states(feed), ['hidden', 'hidden', null]);
  change({ notConnectedContext: true });
  assert.deepEqual(states(feed), ['hidden', 'hidden', 'hidden']);
  change({ enabled: false });
  assert.deepEqual(states(feed), [null, null, null]);
});

test('default settings: plain 2nd hidden, 2nd liked by a connection kept', async () => {
  const { w, doc, change } = setup();
  const feed = mountFeed(doc, [F.secondDegree(), F.secondDegreeLiked(), F.secondDegreeCommentedOn()]);
  await frames(w);
  assert.deepEqual(states(feed), ['hidden', null, null]);
  change({ mode: 'debug', notConnectedContext: true });
  assert.match(feed.children[1].title, /Via network · Morgan Lee ← Rohan Mehta likes this/);
});

test('placeholder mode with click-to-reveal, and debug mode', async () => {
  const { w, doc, change } = setup({ stored: { mode: 'placeholder' } });
  const feed = mountFeed(doc, [F.promoted('Long Capture'), F.thirdDegree()]);
  await frames(w);
  assert.deepEqual(states(feed), ['placeholder', 'placeholder']);
  assert.match(feed.children[0].getAttribute('data-lf-label'), /Promoted · Long Capture/);
  feed.children[0].dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.deepEqual(states(feed), ['revealed', 'placeholder']);
  change({ mode: 'debug' });
  assert.deepEqual(states(feed), ['debug', 'debug']);
  assert.match(feed.children[1].title, /Not connected · Jordan Patel/);
  change({ mode: 'hide' });
  assert.deepEqual(states(feed), ['hidden', 'hidden'], 'mode change resets reveals');
  assert.equal(feed.children[1].hasAttribute('title'), false);
});

test('a card that briefly empties during re-render stays hidden', async () => {
  const { w, doc } = setup();
  const feed = mountFeed(doc, [F.promoted()]);
  await frames(w);
  const inner = feed.children[0].firstElementChild;
  const saved = [...inner.childNodes];
  inner.replaceChildren();
  await frames(w);
  assert.deepEqual(states(feed), ['hidden']);
  inner.replaceChildren(...saved);
  await frames(w);
  assert.deepEqual(states(feed), ['hidden']);
});

test('does nothing off the feed page', async () => {
  const { w, doc } = setup({ url: 'https://www.linkedin.com/in/someone/' });
  const feed = mountFeed(doc, [F.promoted()]);
  await frames(w);
  assert.deepEqual(states(feed), [null]);
});

test('right-rail ad (optional) is hidden only when enabled', async () => {
  const { w, doc, change } = setup();
  const feed = mountFeed(doc, [F.promoted()]);
  doc.body.insertAdjacentHTML('beforeend',
    `<aside><div class="rail"><section id="ad"><p><span>Promoted</span></p><span>FINTRX</span></section>
      <section id="news"><h2>LinkedIn News</h2></section></div></aside>`);
  await frames(w);
  await new Promise((r) => setTimeout(r, 800));
  assert.equal(doc.getElementById('ad').hasAttribute('data-lf-rail'), false);
  change({ rightRailAds: true });
  assert.equal(doc.getElementById('ad').getAttribute('data-lf-rail'), 'hidden');
  assert.equal(doc.getElementById('news').hasAttribute('data-lf-rail'), false);
  assert.equal(feed.children[0].hasAttribute('data-lf-rail'), false, 'in-feed ads are handled by the feed rule');
  change({ rightRailAds: false });
  assert.equal(doc.getElementById('ad').hasAttribute('data-lf-rail'), false);
});

test('new markup, default settings: standalone strangers hidden, network engagement kept', async () => {
  const { w, doc } = setup();
  const feed = mountFeed(doc, [
    N.connected(), N.follow(), N.post('Clem', { btn: 'follow', context: 'reposted this' }),
    N.post('Ravid', { btn: 'follow', context: 'finds this funny' }), N.post('Group', { btn: 'join' }),
    N.promoted(), N.followedBy(), N.recommended(), N.reshare(),
  ]);
  await frames(w);
  assert.deepEqual(states(feed), [null, 'hidden', null, null, 'hidden', 'hidden', 'hidden', null, null]);
});

test('Follow button rendering late, then turning into "Following"', async () => {
  const { w, doc } = setup();
  const feed = mountFeed(doc, [N.follow()]);
  const btn = feed.querySelector('[role="group"] [role="button"]');
  const parent = btn.parentNode;
  btn.remove();
  await frames(w);
  assert.deepEqual(states(feed), [null]);
  parent.appendChild(btn);
  await frames(w);
  assert.deepEqual(states(feed), ['hidden']);
  btn.lastElementChild.firstChild.nodeValue = 'Following';
  await frames(w);
  assert.deepEqual(states(feed), [null]);
});

test('v1.0 degree toggles carry over', async () => {
  for (const [stored, expected] of [
    [{ secondDegree: false, thirdDegree: false }, null],
    [{ secondDegree: false }, 'hidden'],
    [{ secondDegree: false, thirdDegree: false, notConnected: true }, 'hidden'],
  ]) {
    const { w, doc } = setup({ stored });
    const feed = mountFeed(doc, [N.follow()]);
    await frames(w);
    assert.deepEqual(states(feed), [expected], JSON.stringify(stored));
  }
});

test('debug mode warns once when the Follow button can no longer be found', async () => {
  const { w, doc } = setup({ stored: { mode: 'debug' } });
  const warnings = [];
  w.console.warn = (m) => warnings.push(m);
  const feed = mountFeed(doc, Array.from({ length: 10 }, () => N.connected()));
  await frames(w);
  feed.insertAdjacentHTML('beforeend', N.connected());
  await frames(w);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /RELATIONSHIP/);
});
