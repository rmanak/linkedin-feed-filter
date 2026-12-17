/*
 * LinkedIn Feed Filter – post classifier.
 * Pure DOM logic (no chrome.* APIs) so it can be unit-tested and pasted into DevTools.
 * Implements spec V2 §9, with the older §3 degree markers as a fallback: works on LinkedIn's SDUI
 * markup, never on obfuscated class names.
 */
(function (root) {
  'use strict';

  const SEL = Object.freeze({
    feed: '[data-testid="mainFeed"]',
    card: '[role="listitem"]',
    body: '[data-testid="expandable-text-box"]',
    actor: '[role="group"]', // author row. The first one is the author; a second is an embedded reshare
    menuButton: 'button[aria-label^="Open control menu for post by "]',
  });
  const MENU_PREFIX = 'Open control menu for post by ';
  const PROFILE_LINK_RE = /^View (.+)['’]s profile$/;

  const TEXT = Object.freeze({
    feedPost: /Feed post/,
    promoted: 'Promoted',
    followedBy: 'Followed by', // exact: "Followed by 3 connections" must NOT match
    recommended: 'Recommended for you',
  });

  // Relationship button in the author row. Present only when you are neither connected to the
  // author nor following them. `label` is the visible text, `spoken` the screen-reader text.
  const RELATIONSHIP = Object.freeze([
    { kind: 'follow', label: /^Follow$/, spoken: /^Follow\s+\S/ },
    { kind: 'connect', label: /^Connect$/, spoken: /^Invite\s.+\sto connect$/ },
    { kind: 'join', label: /^Join$/, spoken: /^Join\s+\S/ },
  ]);
  // Labels after you act on the button; these win over any leftover screen-reader text.
  const SETTLED_RE = /^(Following|Pending|Requested|Joined|Message)$/;

  // Legacy degree markers (removed by LinkedIn in late 2026; kept in case they come back).
  // Actor label, e.g. "Drew Carter Premium Profile 2nd". "1st" is accepted too, so the FIRST
  // actor label in the header decides the degree. Otherwise, in a reshare with no commentary,
  // a 1st-degree resharer would pick up the reshared author's "3rd+".
  const ACTOR_LABEL_RE = /\s(1st|2nd|3rd\+)$/;
  const DEGREE_TEXT_RE = /^•\s*(1st|2nd|3rd\+)$/;
  // Social-context row above the actor, i.e. a connection's activity that surfaced the post.
  // Own text only, so the linked names drop out: "<a>Rohan Mehta</a> likes this" -> "likes this",
  // "<a>A</a> and <a>B</a> like this" -> "and  like this".
  const SOCIAL_RE = new RegExp(
    '(?:^|\\s)(?:' +
      '(?:likes?|loves?|celebrates?|supports?|appreciates?) this' +
      '|finds? this (?:insightful|funny|interesting|curious|helpful)' +
      '|(?:is|are) curious about this' +
      '|(?:commented|replied|reposted)(?: on this| this| to a comment| to this)?' +
      '|shared this' +
    ')$'
  );

  /** Concatenated direct text-node children, trimmed. */
  function ownText(el) {
    let s = '';
    for (let n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) s += n.nodeValue;
    }
    return s.trim();
  }

  /** All card elements before the post body (document order); whole card if there is no body. */
  function headerRegion(card) {
    const all = card.querySelectorAll('*');
    const body = card.querySelector(SEL.body);
    if (!body) return Array.from(all);
    const head = [];
    for (const el of all) {
      if (el === body) break;
      head.push(el);
    }
    return head;
  }

  /** 'follow' | 'connect' | 'join' if the author row offers it, else null. */
  function relationship(actor) {
    const text = (el) => el.textContent.trim();
    for (const btn of actor.querySelectorAll('[role="button"], button')) {
      const labels = [text(btn), ...Array.from(btn.querySelectorAll('[aria-hidden="true"]'), text)];
      if (labels.some((t) => SETTLED_RE.test(t))) continue;
      const spoken = Array.from(btn.querySelectorAll('span:not([aria-hidden])'), text);
      spoken.push((btn.getAttribute('aria-label') || '').trim());
      for (const r of RELATIONSHIP) {
        if (labels.some((t) => r.label.test(t)) || spoken.some((t) => r.spoken.test(t))) return r.kind;
      }
    }
    return null;
  }

  /**
   * Classify one feed item wrapper (a direct child of [data-testid="mainFeed"]).
   * @returns {null | {tags: string[], rel: string|null, degree: string|null, hasActor: boolean, name: string, context: string}}
   *   null when the wrapper is not (yet) a post card: composer, sort bar, spacer, or a card still mounting.
   */
  function classify(wrapper) {
    const card = wrapper.matches(SEL.card) ? wrapper : wrapper.querySelector(SEL.card);
    if (!card) return null;
    const h2 = card.querySelector('h2');
    if (!h2 || !TEXT.feedPost.test(h2.textContent)) return null;

    const head = headerRegion(card);
    const actor = head.find((el) => el.matches(SEL.actor)) || null;

    let promoted = false;
    let followedBy = false;
    let recommended = false;
    let social = '';
    let socialText = '';
    let socialName = '';
    let labelDegree = null;
    let textDegree = null;
    let actorLabel = null;

    // Where we are relative to the author row. Old markup has no role="group", so there the
    // first actor label ends the context zone instead.
    let zone = 'context'; // 'context' | 'actor' | 'after'
    for (const el of head) {
      if (el === actor) zone = 'actor';
      else if (zone === 'actor' && actor && !actor.contains(el)) zone = 'after';

      const t = ownText(el);
      if (t === TEXT.promoted) promoted = true;
      // Below the author row: embedded reshare, or (if there is no text box) media and comments.
      if (zone === 'after') continue;

      const label = el.getAttribute('aria-label') || '';
      if (actorLabel === null && el.tagName === 'DIV') {
        const m = ACTOR_LABEL_RE.exec(label);
        if (m) {
          actorLabel = label;
          labelDegree = m[1];
        }
      }
      if (textDegree === null) {
        const m = DEGREE_TEXT_RE.exec(t);
        if (m) textDegree = m[1];
      }
      if (zone !== 'context') continue;

      if (t === TEXT.followedBy) followedBy = true;
      else if (t === TEXT.recommended) recommended = true;
      else if (actorLabel === null && !social && SOCIAL_RE.test(t)) {
        social = t;
        socialText = el.textContent.replace(/\s+/g, ' ').trim();
      }
      if (!socialName && el.tagName === 'A') {
        const m = PROFILE_LINK_RE.exec(label);
        if (m) socialName = m[1];
      }
    }

    const rel = actor ? relationship(actor) : null;
    const degree = labelDegree || textDegree;
    const tags = [];
    if (promoted) tags.push('promoted');
    if (followedBy) tags.push('followedBy');
    // Split by whether your network is the reason the post is shown. "Followed by" has its own
    // toggle, so it counts as a reason here and the two toggles stay independent.
    // The "Recommended for you" module lists several people and has no author of its own.
    if (!recommended && (rel || degree === '2nd' || degree === '3rd+')) {
      tags.push(social || followedBy ? 'notConnectedContext' : 'notConnected');
    }
    if (recommended) tags.push('recommended');
    if (social) tags.push('socialActivity');

    let name = '';
    const menu = card.querySelector(SEL.menuButton);
    if (menu) name = menu.getAttribute('aria-label').slice(MENU_PREFIX.length).trim();
    else if (actorLabel) name = actorLabel.replace(ACTOR_LABEL_RE, '').trim();

    let context = followedBy ? 'Followed by …' : '';
    // New markup keeps the connection's name in a sibling link: put it back for the debug label.
    if (social) context = socialText === social && socialName ? `${socialName} ${social}` : socialText;
    return { tags, rel, degree, hasActor: !!actor, name, context };
  }

  const api = Object.freeze({ classify, ownText, headerRegion, SEL, TEXT });
  root.LF_CLASSIFIER = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
