'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { F } = require('./fixtures');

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

test('2nd-degree (rule A, incl. double-space label)', () => {
  assert.deepEqual(tags(F.secondDegree()), ['secondDegree']);
  assert.deepEqual(tags(F.secondDegreeNoBadge()), ['secondDegree']);
  assert.equal(one(F.secondDegree('Avery Morgan')).name, 'Avery Morgan');
});

test('3rd+-degree (rule A and fallback rule B)', () => {
  assert.deepEqual(tags(F.thirdDegree()), ['thirdDegree']);
  assert.deepEqual(tags(F.thirdDegreeTextOnly()), ['thirdDegree']);
});

test('Followed by: person (also 2nd) and company', () => {
  assert.deepEqual(tags(F.followedByPerson()), ['followedBy', 'secondDegreeContext']);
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
  assert.deepEqual(tags(F.commentedOnThird()), ['socialActivity', 'thirdDegree']);
});

test('2nd-degree split: via-network vs no-context', () => {
  assert.deepEqual(tags(F.secondDegree()), ['secondDegree']);
  assert.deepEqual(tags(F.secondDegreeBodyMentionsLike()), ['secondDegree'], 'text below the header is ignored');
  assert.deepEqual(tags(F.secondDegreeLiked()), ['secondDegreeContext', 'socialActivity']);
  assert.deepEqual(tags(F.secondDegreeTwoLike()), ['secondDegreeContext', 'socialActivity']);
  assert.deepEqual(tags(F.secondDegreeCommentedOn()), ['secondDegreeContext', 'socialActivity']);
  assert.deepEqual(tags(F.secondDegreeReposted()), ['secondDegreeContext', 'socialActivity']);
  assert.equal(one(F.secondDegreeLiked()).context, 'Rohan Mehta likes this');
});
