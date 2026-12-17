/* Shared by the content script and the popup. */
(function (root) {
  'use strict';

  root.LF_DEFAULTS = Object.freeze({
    enabled: true,
    mode: 'hide', // 'hide' | 'placeholder' | 'debug'
    promoted: true,
    // LinkedIn no longer puts the degree (2nd / 3rd+) in feed cards, so both are covered by
    // "not connected": the author row has a Follow / Connect / Join button (spec V2 §9.1).
    notConnected: true, // standalone post: nobody in your network engaged with it
    notConnectedContext: false, // a connection liked / commented on / reposted it: keep by default
    followedBy: true,
    // Optional extras (spec §3.5 / §7). Off by default.
    recommended: false,
    socialActivity: false,
    rightRailAds: false,
  });

  root.LF_CATEGORIES = Object.freeze([
    { key: 'promoted', group: 'core', label: 'Promoted', hint: 'Ads in the feed', short: 'Promoted' },
    { key: 'notConnected', group: 'core', label: 'Not connected', hint: 'Author has a Follow / Connect button', short: 'Not connected' },
    { key: 'notConnectedContext', group: 'core', label: 'Not connected, via network', hint: 'A connection liked / commented / reposted', short: 'Via network' },
    { key: 'followedBy', group: 'core', label: 'Followed by …', hint: 'Shown because a connection follows the author', short: 'Followed by' },
    { key: 'recommended', group: 'extra', label: 'Recommended for you', hint: 'People-suggestion modules', short: 'Recommended' },
    { key: 'socialActivity', group: 'extra', label: '… likes / commented', hint: 'Shown because a connection reacted', short: 'Activity' },
    { key: 'rightRailAds', group: 'extra', label: 'Right-rail ads', hint: 'Promoted card beside the feed', short: 'Rail ad' },
  ]);

  /**
   * Full settings from raw storage contents. Carries over the v1.0 degree toggles:
   * "not connected" is off only if both the 2nd and 3rd+ toggles had been turned off.
   */
  root.LF_RESOLVE = (raw) => {
    const s = { ...root.LF_DEFAULTS };
    for (const k of Object.keys(s)) if (raw[k] !== undefined) s[k] = raw[k];
    if (raw.notConnected === undefined) {
      s.notConnected = raw.secondDegree !== false || raw.thirdDegree !== false;
    }
    return s;
  };

  root.LF_SHORT = Object.freeze(
    Object.fromEntries(root.LF_CATEGORIES.map((c) => [c.key, c.short]))
  );
})(globalThis);
