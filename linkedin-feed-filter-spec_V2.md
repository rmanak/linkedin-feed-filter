# LinkedIn Feed Filter – DOM Spec for a Chrome Extension

Investigated live on `https://www.linkedin.com/feed/` on 2026-11-06 (logged-in, desktop Chrome, English UI).
Goal: hide four kinds of feed posts and let the feed keep scrolling and loading.

1. **Promoted**: ads, e.g. "Long Capture … Promoted"
2. **2nd-degree**: author shows `• 2nd` and a Follow button, e.g. Avery Morgan
3. **3rd-degree**: author shows `• 3rd+` and a Follow button, e.g. Jordan Patel
4. **Followed by**: header line "Followed by <connection>", e.g. Casey Lin ("Followed by Sam Rivera")

All four examples were checked against the live DOM, and each matched the category the user gave it.

---

## 1. Important context: the new LinkedIn "SDUI" markup

The feed is LinkedIn's newer server-driven UI. **The old selectors are gone**: `.feed-shared-update-v2`, `data-urn="urn:li:activity…"`, `.update-components-actor__*` and similar no longer exist.

- **Class names are obfuscated hashes** (e.g. `f49mft f49k8o …`) that change between builds. **Do not use class names.**
- `componentkey` attributes are mostly random UUIDs or base64 IDs. Only some have stable prefixes (see below).
- The stable hooks are `data-testid`, `role`, `aria-label`, element structure, and visible text.

## 2. Page structure

```
main#workspace                          <-- the SCROLL CONTAINER (not window/document!)
  ...
  section[aria-label="Primary content"]
    div[role="list"][data-testid="mainFeed"][data-component-type="LazyColumn"]   <-- FEED LIST (flex column, gap 4px)
      div[data-lazy-mount-id]           <-- ONE WRAPPER PER FEED ITEM (direct child of the list)
        div[data-display-contents="true"]   (display: contents)
          div#expanded<id>FeedType_…  [componentkey="expanded<id>FeedType_…"]
            div[role="listitem"][componentkey^="update-card-focus"]   <-- THE POST CARD
              div[componentkey="<id>"]
                h2 > span "Feed post"            <-- visually-hidden heading, on every post card
                (optional) header/social-context row:  "Followed by X" | "X likes this" | "X commented" | "Recommended for you"
                actor block (avatar, name, degree, headline, time, Follow button)
                body:  span[data-testid="expandable-text-box"]  (+ button[data-testid="expandable-text-button"] "…more")
                media / reactions / comment bar
```

Notes:

- The first few children of `mainFeed` are not posts: "Start a post" composer, an empty spacer, "Sort by: Top", and "New posts". None of them contain `h2` with "Feed post", so they are never matched.
- The last child is often an **empty `div`** (only `class`), which is a loading placeholder.
- New items are **appended** to `mainFeed` as you scroll (48 → 83 → 138 → 183 children observed). Earlier items were **not** unmounted while I scrolled, but still handle re-renders defensively.
- Window `scrollHeight` stays about 957 px. Scrolling happens in **`main#workspace`**.

### Item wrapper vs. card

- **Wrapper to hide:** the direct child of `[data-testid="mainFeed"]`.
- **Card to inspect:** `wrapper.querySelector('[role="listitem"]')`. A post card also has `h2` whose text contains `Feed post`.

## 3. Detection rules per category

Define the **header region** of a card as all elements that come *before* `[data-testid="expandable-text-box"]` in document order. If there is no text box (image- or video-only post), use the whole card. This keeps names and degrees of people in embedded comments or reshares from causing false matches.

Helper: `ownText(el)` is the concatenated **direct** text-node children of `el`, trimmed. Exact-equality matching on own text is far more reliable than `innerText.includes()`.

### 3.1 Promoted

DOM observed (Long Capture, Xylem, GenderCool, Calamigos Ranch, Waites, Odaseva, Intuit QuickBooks, Foxtrot Services, Intervisiehuis…):

```
actor block
  svg[role=img][aria-label="View company: Long Capture"]
  div[aria-label="Long Capture Verified"] > … span "Long Capture"
  span "2,886 followers"
  p > span "Promoted"            <-- the marker (own text exactly "Promoted")
button[aria-label="Open control menu for post by Long Capture"]
```

- **Rule:** some element in the header region has `ownText === "Promoted"`.
- Usually there is **no** `button[aria-label^="Follow "]`. Some ads (e.g. Intervisiehuis) do show a Follow button, so don't rely on that.
- The right-rail ad card (`Promoted` next to "1819 Innovation Hub"/"FINTRX") is **outside** `mainFeed`. Hiding it is optional and needs a separate rule, because it's not part of the feed list.

### 3.2 Followed by

DOM observed (Drew Carter, Casey Lin, Quinn Murphy, Unsloth AI, Elliot Berg…):

```
h2 "Feed post"
div > a > figure (small avatar of your connection)
p
  span "Followed by"                          <-- own text exactly "Followed by"
    a[aria-label="View Taylor Brooks's profile"] > span "Taylor Brooks"
button[aria-label="Open control menu for post by Drew Carter"]
button[aria-label="Hide post by Drew Carter"]
```

- **Rule:** an element in the header region has `ownText === "Followed by"`.
- Don't use `startsWith("Followed by")`. The "Recommended for you" people module contains lines such as "Followed by 3 connections", which would be a false match.
- A Followed-by post can be from a person (with `• 2nd` / `• 3rd+`) or from a **company** with no degree (e.g. "Followed by Sam Rivera → Unsloth AI"). Decide category precedence (see §4).

### 3.3 2nd-degree and 3.4 3rd+-degree authors

DOM observed (Avery Morgan, Jordan Patel, Robin K., Kai Chen, Milan Novak…):

```
a (author link)
  div
    div[aria-label="Drew Carter Premium Profile 2nd"]      <-- ACTOR LABEL, ends with degree
      … span "Drew Carter"
      p > span "• 2nd"                                      <-- degree text ("• 3rd+" for 3rd)
p > span "General Partner @ ExampleCo"
p > span "27m"
button[aria-label="Follow Drew Carter"] … span "Follow"     <-- Follow button
```

Observed actor `aria-label` formats (name + optional badges + degree):

- `"Avery Morgan … 2nd"`, `"Milan Novak  2nd"` (double space when no badge)
- `"Elliot Berg Premium Profile 2nd"`, `"Blake Turner Executive Top Voice Profile 2nd"`
- `"Jamie Rahman Verified Profile 3rd+"`, `"Nina Shah Premium Profile 3rd+"`
- Company actors have no degree: `"Unsloth AI Verified"`, `"Waites Premium"`, `"Calamigos Ranch "`

**Rules (use either; A is the primary, B is the fallback):**

- **A:** the first `div[aria-label]` in the header region whose label matches `/\s(2nd|3rd\+)$/`. `2nd` → category 2, `3rd+` → category 3.
- **B:** an element in the header region with `ownText` matching `/^•\s*2nd$/` or `/^•\s*3rd\+$/`.
- Confirming signal: `button[aria-label^="Follow "]` is present (you don't follow them). Use it to confirm, not to detect.
- 1st-degree authors would show `• 1st` and no Follow button. None appeared in this session, but the same rule extends if needed.

### 3.5 Other variants seen (not requested, but worth knowing)

| Header text (own text) | Example | Notes |
|---|---|---|
| `"<Name> likes this"` | "Lee Zhang likes this → Morgan Lee • 2nd" | Social-context row. The author is often 2nd/3rd, so it gets caught by rules 3.3/3.4. |
| `"<Name> commented"` | "Dana Fischer commented → Chris Holloway • 3rd+" | Same as above. |
| `"Recommended for you"` | People-suggestion module (3 people + "Show more") | Still has `h2 "Feed post"`; no `expandable-text-box`. Good candidate for a 5th toggle. |
| Company post with only `likes this` | "Sky Park likes this → Grow Therapy" | No degree, not promoted; it is **not** caught by any of the 4 rules. |

## 4. Reference classifier (tested live)

This is the logic I ran on the page. On 180+ loaded items it classified all of the user's examples correctly and left the composer, sort bar, and "Recommended for you" module alone.

```js
const ownText = el =>
  [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE)
    .map(n => n.nodeValue).join('').trim();

function classify(wrapper) {
  const card = wrapper.querySelector('[role="listitem"]');
  if (!card) return null;
  const h2 = card.querySelector('h2');
  if (!h2 || !/Feed post/.test(h2.textContent)) return null;

  const body = card.querySelector('[data-testid="expandable-text-box"]');
  const all = [...card.querySelectorAll('*')];
  const head = body ? all.slice(0, all.indexOf(body)) : all;
  const texts = head.map(ownText);

  if (texts.includes('Promoted'))    return 'promoted';
  if (texts.includes('Followed by')) return 'followedBy';

  const actor = head.find(e => e.tagName === 'DIV' &&
                 /\s(2nd|3rd\+)$/.test(e.getAttribute('aria-label') || ''));
  if (actor) return /3rd\+$/.test(actor.getAttribute('aria-label')) ? 'thirdDegree' : 'secondDegree';

  if (texts.some(t => /^•\s*3rd\+$/.test(t))) return 'thirdDegree';
  if (texts.some(t => /^•\s*2nd$/.test(t)))   return 'secondDegree';
  return null;
}
```

Precedence used: Promoted > Followed by > degree. A post can be both "Followed by" and "2nd". With per-category toggles, compute **all** matching tags and hide the post if *any* enabled tag matches. Returning only the first match is not enough.

## 5. How to hide: critical findings about infinite scroll

I tested three hiding methods live:

| Method | Visual result | Infinite scroll |
|---|---|---|
| `wrapper.style.display = 'none'` | Clean | **BROKEN.** No new posts load (stuck at 48 items even with real wheel scrolling). |
| Wrapper `height: 0; overflow: hidden` | Clean | **BROKEN.** Same as above. |
| Card (`[role=listitem]`) `height: 1px` | Large blank gaps remain | Works |
| **Wrapper `height: 1px; overflow: hidden; opacity: 0; margin-bottom: -5px`** | **Clean, no visible gaps** | **Works** (153 → 183 items while hiding) |

LazyColumn appears to trigger the next page load from item visibility (IntersectionObserver-style). Elements with zero size or `display: none` never "intersect", so loading stalls. **Keep every hidden wrapper in the layout with at least 1px of height.**

Recommended CSS (apply via a class so it's easy to toggle off):

```css
[data-testid="mainFeed"] > .lf-hidden {
  display: block !important;
  height: 1px !important;
  overflow: hidden !important;
  opacity: 0 !important;
  pointer-events: none !important;
  margin-bottom: -5px !important;   /* cancels the list's 4px flex gap + the 1px */
}
```

Do not remove the nodes from the DOM. React will re-render or throw, and it also breaks loading.
Do not click LinkedIn's own "Hide post" (`button[aria-label^="Hide post by"]`). That sends feedback to LinkedIn and is slow.

## 6. Observing changes

- Feed root: `document.querySelector('[data-testid="mainFeed"]')`. It may not exist at `document_idle` and can be replaced on SPA navigation. Observe `document.body` (or `main#workspace`) with a `MutationObserver({childList: true, subtree: true})`, re-resolve `mainFeed` when it's missing, and debounce processing (~100–200 ms) or use `requestAnimationFrame`.
- Wrappers may first mount **empty** and fill in later, and the card text can arrive after the wrapper. Re-classify a wrapper whenever its subtree changes. Mark processed wrappers with a data attribute (e.g. `data-lf-checked`), but re-check if `classify()` returned `null` and the card was incomplete (no `h2` yet).
- LinkedIn is a SPA (`/feed/` ↔ `/in/…`, `/jobs/` …). Run only when `location.pathname.startsWith('/feed')`, and watch URL changes (patch `history.pushState` or poll `location.href`).
- Content script: `matches: ["https://www.linkedin.com/*"]`, `run_at: "document_idle"`, and inject the CSS above.

## 7. Suggested extension features

- Popup or options page with four toggles (Promoted, 2nd, 3rd+, Followed by), plus optional ones ("Recommended for you", "X likes/commented this", right-rail ads). Store them in `chrome.storage.sync` and apply live through `storage.onChanged`.
- Counter badge showing how many posts were hidden.
- Optional "show placeholder" mode: instead of collapsing, render a thin bar like "Hidden: Promoted (Long Capture)" with a click-to-reveal. That also keeps the item visible for the scroll trigger.
- Debug mode: outline matched items in red instead of hiding them, with a `title` showing the category, so selectors can be verified after LinkedIn UI changes.

## 8. Fragility and maintenance notes

- **Language:** detection uses English strings ("Promoted", "Followed by", "Feed post", "2nd", "3rd+", "Follow "). Other UI languages need a string table.
- If LinkedIn changes again, check these first: `data-testid="mainFeed"`, `role="listitem"`, `h2 "Feed post"`, `data-testid="expandable-text-box"`, actor `aria-label` ending in the degree, and the scroll container `main#workspace`.
- The `componentkey="update-card-focus…"` prefix on the card is a useful secondary hook, but it's undocumented.
- `margin-bottom: -5px` assumes the list's `gap: 4px`. If gaps appear, read `getComputedStyle(mainFeed).rowGap` at runtime and set the margin to `-(gap + 1px)`.

---

## 9. New changes (re-investigated live on 2026-12-16)

Checked on `https://www.linkedin.com/feed/` with the extension running. The feed held 87 items (82 post cards) after scrolling.

### 9.1 What broke, and why

| Item in the user's feed | Expected | Extension did | Cause |
|---|---|---|---|
| Dan Mazur, PhD | show (1st) | shown ✅ | no relationship button |
| "Yann LeCun reposted this" → Clem Delangue | show (user confirmed) | shown ✅ | see §9.5 |
| Jane Kim (Follow) | hide | **shown ❌** | degree markers removed |
| Jyoti Mann (Follow) | hide | **shown ❌** | degree markers removed |
| Nicolai G. (Follow) | hide | **shown ❌** | degree markers removed |
| Jared Robin (Follow) | hide | **shown ❌** | degree markers removed |

Promoted and Followed-by detection still work. All 21 items the extension had hidden were correct.

**Root cause: LinkedIn removed the connection degree from feed cards.**

- Across all 82 post cards, `outerHTML` contains no `1st`, `2nd` or `3rd` (no `• 2nd`, no `• 3rd+`, nothing in any `aria-label`). Rules 3.3 A and B can no longer match.
- The actor `aria-label` now holds only the name and badges: `"Jane Kim Verified"`, `"Jyoti Mann Premium"`, `"Nicolai G. Verified"`, `"Jared Robin Premium"`, `"Clem Delangue 🤗 Executive Top Voice"`.
- **When the author has no badge, the actor `div[aria-label]` is missing entirely.** Example: Etienne Cuvelier, whose name is a plain `span`.
- The Follow button is no longer `button[aria-label^="Follow "]`. It is now a `div[role="button"]` (see §9.2). In the feed, the only `button[aria-label^="Follow "]` elements left are inside the "Recommended for you" module, so the old "confirming signal" now points at the wrong place.

**The one signal left in the DOM** is the relationship button in the author row. **Follow**, **Connect** or **Join** means you are neither connected to this author nor following them. No button means a 1st-degree connection, or a person, company or group you already follow or belong to.

Consequences:

- The feed can no longer tell 2nd-degree from 3rd+ authors. **Merge the "2nd" and "3rd+" toggles into one: "Not connected (has Follow/Connect button)".** Keep the old degree rules as a fallback, in case LinkedIn A/B-tests the markers back.
- The feed can no longer tell a 1st-degree connection from someone you follow without being connected (e.g. Sebastian Raschka, Yann LeCun). Both show no button, so both are kept. This seems to match what the user wants ("Follow link next to her name → filter"). Do **not** try to recover the real degree by fetching profiles or hovercards: it is slow and fragile, and LinkedIn rate-limits it.

### 9.2 New card DOM (Jane Kim, trimmed)

```
div[role="listitem"][componentkey^="update-card-focus"]          <-- card (unchanged)
  h2 > span "Feed post"                                           <-- unchanged
  ── optional social-context header ──────────────────────────
  │ a > figure > svg[aria-label="View Yann LeCun's profile"]
  │ span "reposted this"            (own text; name is in a sibling <a>)
  │ a[aria-label="View Yann LeCun's profile"] > span "Yann LeCun"
  │ button[aria-label="Open control menu for post by …"], button[aria-label="Hide post by …"]
  │ hr[role="presentation"]         <-- header/actor separator (only when a header exists)
  ────────────────────────────────────────────────────────────
  a > figure > svg[role="img"][aria-label="View Jane Kim's profile"]   (avatar)
  div[role="group"]                                               <-- NEW STABLE HOOK: ACTOR BLOCK
    a[href^="/in/"] > … div[aria-label="Jane Kim Verified"]      (aria-label MISSING if no badge)
          … p > span "Jane Kim"
    p "·"
    div[role="button"][tabindex][componentkey="auto-component-<random>"]   <-- RELATIONSHIP BUTTON
      span "Follow Jane Kim"              (no attributes, screen-reader text)
      span[aria-hidden="true"] "Follow"   (visible label)
    a > p > span "6h"                     ("Promoted" sits here on ads)
    p "·"
    a > p > span "Founder at KindEd | Social Media | AI Literacy"
    (optional) a[aria-label="View my newsletter"] / "Visit my website"   (creator links, ignore)
  button[aria-label="Open control menu for post by Jane Kim"]
  button[aria-label="Hide post by Jane Kim"]
  span[data-testid="expandable-text-box"] …                       <-- body (unchanged)
  … reactions bar, then div[data-testid$="commentList…"] (comments; no role="group" inside)
```

Relationship button variants observed (visible label, then screen-reader text):

| Visible | Screen-reader span | Seen on | Count |
|---|---|---|---|
| `Follow` | `Follow <Name>` | people and companies | ~68 |
| `Connect` | `Invite <Name> to connect` | a promoted person (Jeff Perkins) | 1 |
| `Join` | `Join <Group name>` | group post; componentkey starts `GroupsJoinButton` | 1 |
| *(none)* | – | 1st-degree (Dan Mazur, Arman Jabbari), followed people (Sebastian Raschka), followed companies (DeepLearning.AI) | – |

Never use the button's `componentkey` (`auto-component-<random>`) or its classes.

### 9.3 Other structural facts confirmed

- **One `div[role="group"]` per normal post card.** A reshare with commentary has **two**: the first is the resharer and the second is the embedded original post (e.g. "Cortney Freshwater [Follow]" resharing "Ollama"). **Use only the first `[role="group"]` that comes before the first `expandable-text-box` in document order.** Never search the whole card for Follow buttons: embedded posts and the Recommended module also contain them.
- The comment section contains no `[role="group"]`, so it cannot be mistaken for the actor.
- 3 of 82 cards have no `expandable-text-box` (image- or ad-only, plus the Recommended module). The "first group" rule still works for them.
- "Recommended for you" module: `h2 "Feed post"`, own text `Recommended for you`, **no** `[role="group"]`, and old-style `button[aria-label="Follow <Name>"]` per suggestion. Tag it `recommended` only, never `notConnected`.
- Promoted cards may also show Follow or Connect (Zach Levey, Jeff Perkins), and "Promoted" now appears inside the actor group next to the time. The existing pre-body `ownText === "Promoted"` rule still works.
- One promoted card has a header like `"<A>, <B> and 45 other connections follow this page"` (HubSpot). It is already caught as promoted.
- Social-context header own texts observed: `Followed by` ×20, `likes this` ×17, `finds this funny` ×3, `reposted this`, `loves this`, `finds this insightful`, `Recommended for you`. Expect also `celebrates this`, `supports this`, `is curious about this` and `commented on this`. Match exact own text, never `includes()`.
- **Feed item wrappers (`[data-lazy-mount-id]`) now have inline `style="display: contents"`** (computed `contents`). The hiding CSS in §5 still works because it forces `display: block !important`. **Keep that line.** Without it, `height: 1px` does nothing on a `display: contents` box. Verified: the hidden wrapper computes to `height: 1px; opacity: 0; margin-bottom: -5px; display: block`, the list `rowGap` is still `4px`, and infinite scroll went from 48 to 87 items with the extension running.
- These are unchanged: `[data-testid="mainFeed"][role="list"][data-component-type="LazyColumn"]` inside `section[aria-label="Primary content"]`, scroll container `main#workspace`, card `componentkey^="update-card-focus"`, `h2 "Feed post"`, and `[data-testid="expandable-text-box"]`.

### 9.4 Updated classifier (tested live, replaces §4)

```js
const ownText = el =>
  [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE)
    .map(n => n.nodeValue).join('').trim();

// Put every UI string here, so a string table can localise it later.
const STR = {
  feedPost: /Feed post/,
  promoted: 'Promoted',
  followedBy: 'Followed by',
  recommended: 'Recommended for you',
  repost: /^reposted this$/,
  reaction: /^(likes this|loves this|celebrates this|supports this|finds this funny|finds this insightful|is curious about this|commented on this|commented)$/,
  ctrl: {                                   // relationship button in the actor row
    follow:  { vis: /^Follow$/,  sr: /^Follow\s+\S/ },          // NOT "Following"
    connect: { vis: /^Connect$/, sr: /^Invite\s.+\sto connect$/ },
    join:    { vis: /^Join$/,    sr: /^Join\s+\S/ },
  },
  legacy2nd: /^•\s*2nd$/, legacy3rd: /^•\s*3rd\+$/,
};

function relationshipControl(actor) {
  for (const b of actor.querySelectorAll('[role="button"], button')) {
    const visEl = b.querySelector('span[aria-hidden="true"]');
    const srEl  = b.querySelector('span:not([aria-hidden])');
    const vis = (visEl ? visEl.textContent : b.textContent).trim();
    const sr  = (srEl ? srEl.textContent : b.getAttribute('aria-label') || '').trim();
    for (const [kind, re] of Object.entries(STR.ctrl))
      if (re.vis.test(vis) || re.sr.test(sr)) return kind;
  }
  return null;
}

function classify(wrapper) {
  const card = wrapper.querySelector('[role="listitem"]');
  if (!card) return null;
  const h2 = card.querySelector('h2');
  if (!h2 || !STR.feedPost.test(h2.textContent)) return null;

  const all = [...card.querySelectorAll('*')];
  const body = card.querySelector('[data-testid="expandable-text-box"]');
  const bodyIdx = body ? all.indexOf(body) : all.length;
  // Actor = FIRST role=group before the body (2nd group = embedded reshared post).
  const actor = [...card.querySelectorAll('[role="group"]')]
                  .find(g => all.indexOf(g) < bodyIdx) || null;
  const actorIdx = actor ? all.indexOf(actor) : bodyIdx;

  // Social-context header = everything before the actor, excluding link text (names).
  const ctxTexts = all.slice(0, actorIdx).filter(e => !e.closest('a')).map(ownText).filter(Boolean);
  const preBodyTexts = all.slice(0, bodyIdx).map(ownText);

  const tags = new Set();
  if (preBodyTexts.includes(STR.promoted))      tags.add('promoted');
  if (ctxTexts.includes(STR.followedBy))        tags.add('followedBy');
  if (ctxTexts.includes(STR.recommended))       tags.add('recommended');
  if (ctxTexts.some(t => STR.repost.test(t)))   tags.add('repost');
  if (ctxTexts.some(t => STR.reaction.test(t))) tags.add('reaction');

  if (actor) {
    const rel = relationshipControl(actor);
    if (rel) { tags.add('notConnected'); tags.add('rel:' + rel); }
    // Legacy fallback, in case degree markers come back:
    const actorTexts = [...actor.querySelectorAll('*')].map(ownText);
    const lbl = actor.querySelector('div[aria-label]')?.getAttribute('aria-label') || '';
    if (/\s2nd$/.test(lbl)   || actorTexts.some(t => STR.legacy2nd.test(t))) tags.add('secondDegree');
    if (/\s3rd\+$/.test(lbl) || actorTexts.some(t => STR.legacy3rd.test(t))) tags.add('thirdDegree');
  }
  const name = actor?.querySelector('span')?.textContent.trim() || '';
  // "complete" = safe to cache. A post card without an actor group may still be rendering.
  return { tags, name, complete: !!actor || tags.has('recommended') };
}

const DEFAULTS = {
  promoted: true,
  followedBy: true,
  notConnected: true,      // replaces the old "2nd" + "3rd+" toggles
  keepReposts: true,       // "X reposted this" → keep even if original author shows Follow (user-confirmed)
  keepReactions: false,    // "X likes/finds this funny…" → judged by the original author (old behaviour)
  hideGroups: true,        // group posts with a "Join" button count as notConnected
  recommended: false,      // optional 5th toggle
};

function hideReason(tags, s = DEFAULTS) {
  if (s.promoted    && tags.has('promoted'))    return 'promoted';
  if (s.followedBy  && tags.has('followedBy'))  return 'followedBy';
  if (s.recommended && tags.has('recommended')) return 'recommended';
  const nc = tags.has('notConnected') || tags.has('secondDegree') || tags.has('thirdDegree');
  if (s.notConnected && nc) {
    if (tags.has('rel:join') && !s.hideGroups)   return null;
    if (tags.has('repost')   && s.keepReposts)   return null;
    if (tags.has('reaction') && s.keepReactions) return null;
    return 'notConnected';
  }
  return null;
}
```

Settings migration: `notConnected = old.secondDegree || old.thirdDegree`. Keep the old keys readable for one version.

**Live result with DEFAULTS** (82 post cards). 75 would be hidden (the 21 already hidden plus 35 more that are visible now), and 0 previously hidden items would change. 7 would stay visible:

| Kept | Why |
|---|---|
| Dan Mazur, PhD | 1st-degree, no button |
| Clem Delangue (via "Yann LeCun reposted this") | `keepReposts` |
| Recommended for you module | `recommended` toggle off |
| Arman Jabbari | no button (1st or followed) |
| Sebastian Raschka, PhD | no button (followed) |
| DeepLearning.AI, adaption | companies you follow |

Jane Kim, Jyoti Mann, Nicolai G. and Jared Robin are all tagged `notConnected, rel:follow` and get hidden.

### 9.5 Reposts versus reactions (decide in options UI)

- The user marked `"Yann LeCun reposted this" → Clem Delangue [Follow]` as **correct to show**. In a repost, the reposter (someone you follow or are connected to) is the one effectively sharing the post. So `keepReposts` defaults to **true**.
- For reactions (`likes this`, `finds this funny`, …) the old extension already hid them whenever the original author was 2nd/3rd. `keepReactions` defaults to **false** to keep that behaviour. With this default, these get hidden: "Yann LeCun finds this funny → Ravid Shwartz Ziv", "… likes this → Matt Zimmerman / Antje Barth / Amir Abdi …", and "Stefan Ianta finds this funny → [group post with Join]".
- Expose both as checkboxes under the "Not connected" toggle.

### 9.6 Timing and robustness rules

1. **Don't cache a "show" result too early.** The relationship button can render after the name. Only mark a wrapper final (`data-lf-checked`) when `complete === true` **and** the card has a body or reactions bar. Otherwise re-run on the next subtree mutation. `hideReason` is idempotent, so re-running on every mutation batch is cheap and safe.
2. **Re-evaluate shown cards when their actor group mutates.** For example, after the user clicks Follow the label becomes `Following`. That is not a match, so the post stays visible, which is the desired result.
3. **Scope strictly:** use only the first `[role="group"]` before the body (§9.3). Never use `card.querySelector('[role="button"]')`.
4. **Self-diagnostics** (log once per page load, behind the debug flag):
   - At least 10 post cards and none has `[role="group"]` → warn "actor hook missing".
   - At least 10 cards with an actor and **zero** relationship buttons found → warn "relationship button selector broken". This is very unlikely on a real feed: 68 of 82 cards had one.
   - Any `• 2nd` / `• 3rd+` seen → log "legacy degree markers are back".
5. **Debug overlay** (§7): outline cards in red and set `title` to the tags joined (e.g. `notConnected,rel:follow,reaction`). Expose `window.__lfTable()` that runs `console.table` of index, name, tags and reason. This made today's diagnosis quick.
6. **Heavy hiding:** with these defaults about 90% of cards are hidden. Each hidden wrapper stays 1px tall, so the LazyColumn keeps loading. Expect LinkedIn to fetch pages faster as you scroll. If loading ever stalls, switch the item to "placeholder" mode (§7), a thin visible bar, which always keeps the scroll trigger alive.
7. **Localisation:** the new English strings are `Follow`, `Connect`, `Join`, `Invite … to connect`, `reposted this` and the reaction phrases. Add them to the string table.

### 9.7 Unit-test fixtures (minimal HTML; build with jsdom or a test page)

Each fixture goes inside `<div data-lazy-mount-id style="display:contents">…</div>`, which is the child of `<div role="list" data-testid="mainFeed">`. The relevant skeletons:

```html
<!-- A. 1st-degree → show -->
<div role="listitem" componentkey="update-card-focus-a">
  <h2><span>Feed post</span></h2>
  <div role="group"><a href="/in/a/"><div aria-label="Ann First Verified"><p><span>Ann First</span></p></div></a>
    <p>·</p><a><p><span>20h</span></p></a></div>
  <span data-testid="expandable-text-box">hello</span></div>

<!-- B. Not connected, no badge (no aria-label) → hide (notConnected) -->
<div role="listitem" componentkey="update-card-focus-b">
  <h2><span>Feed post</span></h2>
  <div role="group"><a href="/in/b/"><p><span>Bob Stranger</span></p></a><p>·</p>
    <div role="button" tabindex="0"><span>Follow Bob Stranger</span><span aria-hidden="true">Follow</span></div>
    <a><p><span>3h</span></p></a></div>
  <span data-testid="expandable-text-box">text</span></div>

<!-- C. Repost by followed person of a not-connected author → show (keepReposts) -->
<div role="listitem" componentkey="update-card-focus-c">
  <h2><span>Feed post</span></h2>
  <div><span>reposted this</span><a aria-label="View Yan's profile"><span>Yan</span></a></div>
  <hr role="presentation">
  <div role="group"><a href="/in/c/"><p><span>Cleo Far</span></p></a>
    <div role="button"><span>Follow Cleo Far</span><span aria-hidden="true">Follow</span></div></div>
  <span data-testid="expandable-text-box">x</span></div>

<!-- D. Reaction → hide (keepReactions=false); show if keepReactions=true -->
<!--    same as C, but with <span>likes this</span> in place of "reposted this" -->

<!-- E. 1st-degree reshares a not-connected post (two groups) → show -->
<div role="listitem" componentkey="update-card-focus-e">
  <h2><span>Feed post</span></h2>
  <div role="group"><a href="/in/e/"><p><span>Eve Friend</span></p></a></div>
  <span data-testid="expandable-text-box">my comment</span>
  <div role="group"><a href="/in/z/"><p><span>Zed Far</span></p></a>
    <div role="button"><span>Follow Zed Far</span><span aria-hidden="true">Follow</span></div></div></div>

<!-- F. Group post with Join → hide when hideGroups -->
<!--    actor group holds <div role="button"><span>Join Some Group</span><span aria-hidden="true">Join</span></div> -->

<!-- G. Promoted with Connect → hide (promoted) -->
<!--    actor group holds the Connect button ("Invite X to connect" / "Connect") and <span>Promoted</span> -->

<!-- H. Recommended module → tags {recommended} only; NOT notConnected even though it holds
        <button aria-label="Follow Jan K">; no role="group" -->

<!-- I. Followed company (no button) → show. "Following" label → show. -->

<!-- J. Legacy markup (old §3.3 actor label "… 3rd+" with "• 3rd+") → hide via fallback -->
```

### 9.8 Checklist if it breaks again

Check these in order:

1. Does `[role="group"]` still wrap the author row?
2. Is the Follow button still a `[role="button"]` with an `aria-hidden` "Follow" span?
3. Do the header phrases still appear as own text of a `span` before `hr[role="presentation"]`?
4. Is `data-lazy-mount-id` still the direct child of `mainFeed`, and still `display: contents`?
5. Run `window.__lfTable()` on the live feed.
