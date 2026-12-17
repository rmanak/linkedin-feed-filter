/* Synthetic feed markup that reproduces the structures recorded in linkedin-feed-filter-spec_V2.md.
 * F = November markup (degree markers, no role="group"); N = December markup (§9). */
'use strict';

let uid = 0;
const wrap = (inner) => `
  <div data-lazy-mount-id="${++uid}" class="x${uid}">
    <div data-display-contents="true">
      <div id="expanded${uid}FeedType_MAIN" componentkey="expanded${uid}FeedType_MAIN">
        <div role="listitem" componentkey="update-card-focus-${uid}" class="f49mft">
          <div componentkey="${uid}">
            <h2><span>Feed post</span></h2>
            ${inner}
          </div>
        </div>
      </div>
    </div>
  </div>`;

const body = (text) => `
  <div><span data-testid="expandable-text-box">${text}</span>
  <button data-testid="expandable-text-button">…more</button></div>
  <div><button>Like</button><button>Comment</button></div>`;

const menu = (name) => `<button aria-label="Open control menu for post by ${name}"></button>`;

const personActor = (name, label, degree, { follow = true } = {}) => `
  <a href="/in/x"><div><div aria-label="${label}">
    <span>${name}</span><p><span>• ${degree}</span></p>
  </div></div></a>
  <p><span>Some headline @ Company</span></p>
  <p><span>27m</span></p>
  ${follow ? `<button aria-label="Follow ${name}"><span>Follow</span></button>` : ''}
  ${menu(name)}`;

const companyActor = (name, label) => `
  <svg role="img" aria-label="View company: ${name}"></svg>
  <div aria-label="${label}"><span>${name}</span></div>
  <span>2,886 followers</span>`;

const F = {
  composer: () => `<div data-lazy-mount-id="c"><div><div><button>Start a post</button></div></div></div>`,
  sortBar: () => `<div data-lazy-mount-id="s"><div><span>Sort by:</span><button>Top</button></div></div>`,
  emptyPlaceholder: () => `<div class="loading-placeholder"></div>`,

  promoted: (name = 'Long Capture') =>
    wrap(`${companyActor(name, `${name} Verified`)}
      <p><span>Promoted</span></p>
      ${menu(name)}
      ${body('Capture more leads with Long Capture.')}`),

  promotedWithFollow: (name = 'Intervisiehuis') =>
    wrap(`${companyActor(name, `${name} `)}
      <p><span>Promoted</span></p>
      <button aria-label="Follow ${name}"><span>Follow</span></button>
      ${menu(name)}
      ${body('Ad copy')}`),

  secondDegree: (name = 'Avery Morgan') =>
    wrap(`${personActor(name, `${name} Premium Profile 2nd`, '2nd')}${body('My thoughts on hiring.')}`),

  secondDegreeNoBadge: (name = 'Milan Novak') =>
    wrap(`${personActor(name, `${name}  2nd`, '2nd')}${body('Hello world')}`),

  thirdDegree: (name = 'Jordan Patel') =>
    wrap(`${personActor(name, `${name} Verified Profile 3rd+`, '3rd+')}${body('Some post body')}`),

  // Rule B: no actor aria-label, only "• 3rd+" text.
  thirdDegreeTextOnly: (name = 'Text Only') =>
    wrap(`<a><div><span>${name}</span><p><span>• 3rd+</span></p></div></a>
      <button aria-label="Follow ${name}"><span>Follow</span></button>${menu(name)}${body('x')}`),

  followedByPerson: (author = 'Casey Lin', conn = 'Sam Rivera') =>
    wrap(`<div><a><figure></figure></a></div>
      <p><span>Followed by <a aria-label="View ${conn}'s profile"><span>${conn}</span></a></span></p>
      ${personActor(author, `${author} Premium Profile 2nd`, '2nd')}
      <button aria-label="Hide post by ${author}"></button>
      ${body('Followed-by post body')}`),

  followedByCompany: (company = 'Unsloth AI', conn = 'Sam Rivera') =>
    wrap(`<div><a><figure></figure></a></div>
      <p><span>Followed by <a aria-label="View ${conn}'s profile"><span>${conn}</span></a></span></p>
      ${companyActor(company, `${company} Verified`)}
      ${menu(company)}
      ${body('We released a new model.')}`),

  firstDegree: (name = 'Good Friend') =>
    wrap(`${personActor(name, `${name} Premium Profile 1st`, '1st', { follow: false })}${body('Connection post')}`),

  // 1st-degree person reshares a 3rd+ author's post with no commentary: no text box before the inner author.
  reshareByFirst: () =>
    wrap(`${personActor('Good Friend', 'Good Friend  1st', '1st', { follow: false })}
      <div class="reshare">${personActor('Stranger Person', 'Stranger Person Verified Profile 3rd+', '3rd+')}</div>
      ${body('Original post text')}`),

  // A 1st-degree post whose body / embedded comment mentions degrees and "Promoted".
  firstDegreeNoisyBody: () =>
    wrap(`${personActor('Good Friend', 'Good Friend  1st', '1st', { follow: false })}
      ${body('Promoted')}
      <div class="comment"><div aria-label="Commenter Person 3rd+"></div><span>• 3rd+</span><span>Followed by</span></div>`),

  likesThis: (liker = 'Sky Park', company = 'Grow Therapy') =>
    wrap(`<p><span><a><span>${liker}</span></a> likes this</span></p>
      ${companyActor(company, `${company} `)}${menu(company)}${body('Company post')}`),

  commentedOnThird: () =>
    wrap(`<p><span><a><span>Dana Fischer</span></a> commented</span></p>
      ${personActor('Chris Holloway', 'Chris Holloway  3rd+', '3rd+')}${body('Post')}`),

  // 2nd-degree author surfaced by a 1st-degree connection's activity.
  secondDegreeLiked: (liker = 'Rohan Mehta', author = 'Morgan Lee') =>
    wrap(`<div><a><figure></figure></a></div>
      <p><span><a aria-label="View ${liker}'s profile"><span>${liker}</span></a> likes this</span></p>
      ${personActor(author, `${author}  2nd`, '2nd')}${body('Post')}`),

  secondDegreeTwoLike: () =>
    wrap(`<p><span><a><span>Ann A</span></a> and <a><span>Ben B</span></a> like this</span></p>
      ${personActor('Some Author', 'Some Author Premium Profile 2nd', '2nd')}${body('Post')}`),

  secondDegreeCommentedOn: () =>
    wrap(`<p><span><a><span>Ann A</span></a> commented on this</span></p>
      ${personActor('Some Author', 'Some Author  2nd', '2nd')}${body('Post')}`),

  secondDegreeReposted: () =>
    wrap(`<p><span><a><span>Ann A</span></a> reposted this</span></p>
      ${personActor('Some Author', 'Some Author  2nd', '2nd')}${body('Post')}`),

  // Plain 2nd whose BODY says "likes this": must stay "no context".
  secondDegreeBodyMentionsLike: () =>
    wrap(`${personActor('Some Author', 'Some Author  2nd', '2nd')}${body('Everyone likes this')}
      <div class="comment"><span><a>X</a> likes this</span></div>`),

  recommendedModule: () =>
    wrap(`<p><span>Recommended for you</span></p>
      <ul>
        <li><span>Alice A</span><span>Followed by 3 connections</span><button>Follow</button></li>
        <li><span>Bob B</span><span>Followed by 2 connections</span><button>Follow</button></li>
      </ul><button>Show more</button>`),

  // Wrapper that has mounted but has no card content yet.
  emptyWrapper: () => `<div data-lazy-mount-id="late"><div data-display-contents="true"></div></div>`,
};

// ---------------------------------------------------------------- December 2026 markup (spec V2 §9.2)

const wrapN = (inner) => wrap(inner).replace('<div data-lazy-mount-id', '<div style="display: contents" data-lazy-mount-id');

const BUTTONS = {
  follow: (n) => [`Follow ${n}`, 'Follow'],
  connect: (n) => [`Invite ${n} to connect`, 'Connect'],
  join: (n) => [`Join ${n}`, 'Join'],
  following: (n) => [`Following ${n}`, 'Following'],
};
const button = (kind, name) => {
  const [spoken, label] = BUTTONS[kind](name);
  return `<div role="button" tabindex="0" componentkey="auto-component-x"><span>${spoken}</span><span aria-hidden="true">${label}</span></div>`;
};
const actorN = (name, { btn = null, badge = '', time = '6h', headline = 'Founder at KindEd' } = {}) => `
  <a><figure><svg role="img" aria-label="View ${name}'s profile"></svg></figure></a>
  <div role="group">
    <a href="/in/x/">${badge ? `<div aria-label="${name} ${badge}">` : '<div>'}<p><span>${name}</span></p></div></a>
    <p>·</p>${btn ? button(btn, name) : ''}
    <a><p><span>${time}</span></p></a><p>·</p>
    <a><p><span>${headline}</span></p></a>
    <a aria-label="Visit my website"><span>Visit my website</span></a>
  </div>`;
const contextN = (text, who) => `
  <a><figure><svg aria-label="View ${who}'s profile"></svg></figure></a>
  <p><span>${text}</span><a aria-label="View ${who}'s profile"><span>${who}</span></a></p>
  <hr role="presentation">`;
const postN = (name, opts = {}) =>
  wrapN(`${opts.context ? contextN(opts.context, opts.who || 'Yann LeCun') : ''}
    ${actorN(name, opts)}${menu(name)}${opts.after || ''}${opts.noBody ? '' : body('text')}${opts.tail || ''}`);

const N = {
  post: postN,
  connected: (name = 'Dan Mazur') => postN(name, { badge: 'Verified' }),
  follow: (name = 'Jane Kim') => postN(name, { btn: 'follow', badge: 'Verified' }),
  promoted: (name = 'Jeff Perkins') => postN(name, { btn: 'connect', time: 'Promoted' }),
  followedBy: (name = 'Casey Lin') => postN(name, { btn: 'follow', context: 'Followed by', who: 'Sam Rivera' }),
  // A connection reshares a stranger's post: the second role=group is the embedded author.
  reshare: ({ commentary = true } = {}) =>
    wrapN(`${actorN('Eve Friend')}${menu('Eve Friend')}${commentary ? body('my comment') : ''}
      ${actorN('Zed Far', { btn: 'follow' })}${commentary ? '' : body('original')}`),
  recommended: () =>
    wrapN(`<p><span>Recommended for you</span></p><ul><li><span>Jan K</span><span>Followed by 3 connections</span>
      <button aria-label="Follow Jan K"><span>Follow</span></button></li></ul>`),
};

module.exports = { F, N, wrap, body, personActor };
