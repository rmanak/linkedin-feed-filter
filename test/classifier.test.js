'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { F, N } = require('./fixtures');

const dom = new JSDOM('<!doctype html><body></body>');
global.Node = dom.window.Node;
const { classify } = require('../src/classifier.js');

function one(html) {
  const host = dom.window.document.createElement('div');
  host.innerHTML = html.trim();
  return classify(host.firstElementChild);
}
const tags = (html) => {
  const r = one(html);
  return r ? [...r.tags].sort() : null;
};

test('non-post items are ignored', () => {
  assert.equal(one(F.composer()), null);
  assert.equal(one(F.sortBar()), null);
  assert.equal(one(F.emptyPlaceholder()), null);
  assert.equal(one(F.emptyWrapper()), null);
});

test('Promoted', () => {
  assert.deepEqual(tags(F.promoted()), ['promoted']);
  assert.deepEqual(tags(F.promotedWithFollow()), ['promoted']);
  assert.equal(one(F.promoted('Long Capture')).name, 'Long Capture');
});

test('legacy 2nd-degree (rule A, incl. double-space label)', () => {
  assert.deepEqual(tags(F.secondDegree()), ['notConnected']);
  assert.deepEqual(tags(F.secondDegreeNoBadge()), ['notConnected']);
  assert.equal(one(F.secondDegree('Avery Morgan')).name, 'Avery Morgan');
});

test('legacy 3rd+-degree (rule A and fallback rule B)', () => {
  assert.deepEqual(tags(F.thirdDegree()), ['notConnected']);
  assert.deepEqual(tags(F.thirdDegreeTextOnly()), ['notConnected']);
});

test('Followed by: person (also 2nd) and company', () => {
  assert.deepEqual(tags(F.followedByPerson()), ['followedBy', 'notConnectedContext']);
  assert.deepEqual(tags(F.followedByCompany()), ['followedBy']);
  assert.equal(one(F.followedByCompany('Unsloth AI')).name, 'Unsloth AI');
});

test('1st-degree and noisy bodies are not matched', () => {
  assert.deepEqual(tags(F.firstDegree()), []);
  assert.deepEqual(tags(F.firstDegreeNoisyBody()), []);
  assert.deepEqual(tags(F.reshareByFirst()), [], 'first actor label (1st) decides the degree');
});

test('"Recommended for you" module: not Followed-by, tagged recommended', () => {
  assert.deepEqual(tags(F.recommendedModule()), ['recommended']);
});

test('social activity rows', () => {
  assert.deepEqual(tags(F.likesThis()), ['socialActivity']);
  assert.deepEqual(tags(F.commentedOnThird()), ['notConnectedContext', 'socialActivity']);
});

test('legacy degree split: via-network vs no-context', () => {
  assert.deepEqual(tags(F.secondDegree()), ['notConnected']);
  assert.deepEqual(tags(F.secondDegreeBodyMentionsLike()), ['notConnected'], 'text below the header is ignored');
  assert.deepEqual(tags(F.secondDegreeLiked()), ['notConnectedContext', 'socialActivity']);
  assert.deepEqual(tags(F.secondDegreeTwoLike()), ['notConnectedContext', 'socialActivity']);
  assert.deepEqual(tags(F.secondDegreeCommentedOn()), ['notConnectedContext', 'socialActivity']);
  assert.deepEqual(tags(F.secondDegreeReposted()), ['notConnectedContext', 'socialActivity']);
  assert.equal(one(F.secondDegreeLiked()).context, 'Rohan Mehta likes this');
});

// ---------------------------------------------------------------- December 2026 markup (spec V2 §9)

test('new markup: the relationship button decides, badge or not', () => {
  assert.deepEqual(tags(N.connected()), []);
  assert.deepEqual(tags(N.follow()), ['notConnected']);
  assert.deepEqual(tags(N.post('Bob Stranger', { btn: 'follow' })), ['notConnected'], 'no badge, so no aria-label');
  assert.deepEqual(tags(N.post('Some Person', { btn: 'connect' })), ['notConnected']);
  assert.deepEqual(tags(N.post('Some Group', { btn: 'join' })), ['notConnected']);
  assert.deepEqual(tags(N.post('Just Followed', { btn: 'following' })), []);
  assert.equal(one(N.follow('Jane Kim')).name, 'Jane Kim');
  assert.equal(one(N.post('G', { btn: 'join' })).rel, 'join');
});

test('new markup: any engagement by a connection moves the post to "via network"', () => {
  for (const context of [
    'likes this', 'loves this', 'celebrates this', 'supports this', 'finds this funny', 'finds this insightful',
    'is curious about this', 'commented on this', 'commented', 'reposted this',
  ]) {
    assert.deepEqual(tags(N.post('Clem', { btn: 'follow', context })), ['notConnectedContext', 'socialActivity'], context);
    assert.deepEqual(tags(N.post('Friend', { context })), ['socialActivity'], context);
  }
  assert.equal(one(N.post('Clem', { btn: 'follow', context: 'reposted this' })).context, 'Yann LeCun reposted this');
});

test('new markup: Followed by, Promoted, Recommended', () => {
  assert.deepEqual(tags(N.followedBy()), ['followedBy', 'notConnectedContext']);
  assert.deepEqual(tags(N.promoted()), ['notConnected', 'promoted']);
  assert.deepEqual(tags(N.recommended()), ['recommended']);
});

test('new markup: only the first author row before the body counts', () => {
  assert.deepEqual(tags(N.reshare()), []);
  assert.deepEqual(tags(N.reshare({ commentary: false })), []);
});

test('new markup: a headline or comment cannot fake network engagement', () => {
  assert.deepEqual(tags(N.post('A', { btn: 'follow', headline: 'My mom loves this' })), ['notConnected']);
  const tail = '<div data-testid="x-commentList"><span>Sam likes this</span><span>Followed by</span><span>• 3rd+</span></div>';
  assert.deepEqual(tags(N.post('A', { btn: 'follow', noBody: true, tail })), ['notConnected']);
  assert.deepEqual(tags(N.post('Friend', { noBody: true, tail })), []);
});
