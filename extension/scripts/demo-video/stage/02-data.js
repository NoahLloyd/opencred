/* Feed contents. Tracked people: text and date verbatim from a claim in subjects.json whose source is
 * that X post, or from featured-posts.ts. Engagement counts on non-featured posts are illustrative.
 * Everyday accounts are fictional ordinary people; the extension gives them no ring. */

const EVERYDAY = {
  priya: { name: 'Priya Raman', handle: 'priya_ships', avatarSvg: AVATARS.peaks },
  tom: { name: 'Tom Okafor', handle: 'tokafor_maps', avatarSvg: AVATARS.bauhaus },
  lena: { name: 'Lena Fischer', handle: 'lenafischer_wx', avatarSvg: AVATARS.sea },
  jonah: { name: 'Jonah Weiss', handle: 'jonah_w', avatarSvg: AVATARS.leaf },
  ana: { name: 'Ana Costa', handle: 'anacosta_ux', avatarSvg: AVATARS.topo },
  maya: { name: 'Maya Chen', handle: 'mayachen_pm', avatarSvg: AVATARS.initials('MC', '#5E7D6A') },
  grace: { name: 'Grace Liu', handle: 'graceliu_reads', avatarSvg: AVATARS.sunflower },
  marta: { name: 'Marta Ruiz', handle: 'martaruiz.bsky.social', avatarSvg: AVATARS.kale },
  aiko: { name: 'Aiko Tanaka', handle: 'aikotanaka.bsky.social', avatarSvg: AVATARS.books },
  ollie: { name: 'Ollie Brandt', handle: 'olliebrandt.bsky.social', avatarSvg: AVATARS.pinmap },
  hannah: { name: 'Hannah Kim', headline: 'Data Engineer at Fernway Labs', avatarSvg: AVATARS.initials('HK', '#2F6F73') },
  daniel: { name: 'Daniel Osei', headline: 'Platform Engineer · Data infrastructure', avatarSvg: AVATARS.nodes },
  sofia: { name: 'Sofia Marin', headline: 'Design Lead at Tidewater Studio', avatarSvg: AVATARS.initials('SM', '#9E3B2F') },
};

/** An X post by a tracked person: the claim's own quote and date (its source is this post). */
function xTracked(slug, claimId, stats, extra = {}) {
  const s = subject(slug);
  const c = claimOf(slug, claimId);
  if (!/^https:\/\/x\.com\//.test(c.source_url)) throw new Error(`${claimId} is not an X post`);
  return { slug, subject: s, name: s.name, handle: s.x_handle, date: socialDate(c.said_on), text: c.quote, stats, ...extra };
}
function xFeatured(slug) {
  const p = featured(OC.FEATURED_X_POSTS, slug);
  const s = subject(slug);
  return { slug, subject: s, name: s.name, handle: s.x_handle, date: socialDateFromDisplay(p.date), text: p.body, stats: [p.replies, p.reposts, p.likes, p.views] };
}
function xEveryday(id, date, text, stats, extra = {}) {
  const e = EVERYDAY[id];
  return { everyday: id, name: e.name, handle: e.handle, avatarSvg: e.avatarSvg, date, text, stats, ...extra };
}

const X_FEED = [
  xTracked('sam-altman', 'c_f4afe2b12f9e', ['3.9K', '2.6K', '31K', '7.4M']),
  xEveryday('priya', '2h', "Shipped the new onboarding flow today. Six weeks of work, and the best part is how little you'll notice it.", ['4', '6', '52', '2.1K']),
  xTracked('demis-hassabis', 'c_147b1ad6d498', ['98', '1.1K', '5.2K', null], { social: 'Tom Okafor reposted' }),
  xEveryday('tom', '5h', 'Bike-share trips by month in our city. The winter dip is real, but look at that spring.', ['12', '31', '240', '18K'], { media: 'chart' }),
  xFeatured('warren-buffett'),
  xTracked('nate-silver', 'c_3727830f7f7d', ['1.2K', '1.4K', '6.1K', null]),
  xEveryday('lena', '8h', 'Good read on how forecasters check their own calibration.', ['3', '18', '96', '9.4K'], { media: 'link' }),
  xTracked('satya-nadella', 'c_0fb7aadb3cb4', ['640', '1.9K', '8.7K', '2.4M']),
  xTracked('dario-amodei', 'c_c79cb6f8b17f', ['1.1K', '2.9K', '14K', '3.2M']),
  xEveryday('jonah', 'Nov 29', 'Settle this for our team: best time for the daily standup?', ['41', '9', '88', '15K'], { media: 'poll' }),
  xTracked('steven-pinker', 'c_328a45694663', ['172', '301', '1.9K', '410K']),
  xTracked('yann-lecun', 'c_5244c2fbbbb3', ['24', '260', '1.1K', null]),
  xEveryday('ana', 'Nov 28', 'Saving this for every planning meeting.', ['2', '14', '120', '8.8K'], { media: 'quote' }),
  xFeatured('elon-musk'),
  xTracked('bill-gates', 'c_22f49d51ac18', ['1.4K', '2.2K', '11K', '2.1M']),
  xTracked('jeff-bezos', 'c_644d85f2181a', ['2.1K', '3.4K', '28K', '6.3M']),
  xTracked('tyler-cowen', 'c_a23c650a7a01', ['48', '61', '297', null]),
  xTracked('michael-burry', 'c_70c29db0626f', ['410', '1.2K', '6.6K', '1.8M']),
  xEveryday('grace', 'Nov 26', 'Reminder that most public libraries lend museum passes. Ours covers three museums and the aquarium.', ['9', '64', '410', '21K']),
  xTracked('eliezer-yudkowsky', 'c_d26a7193438b', ['160', '140', '1.3K', '230K']),
];

const POLL = {
  options: [
    ['9:00', 38],
    ['9:30', 27],
    ['10:00', 22],
    ['No standup', 13],
  ],
  meta: '1,204 votes · Final results',
};
const QUOTED = { ...EVERYDAY.maya, date: 'Nov 27', text: 'Write the decision down before you leave the room. Future you will thank you.' };
const LINK_CARD = { title: 'How forecasters keep score', domain: 'fieldnotes.blog' };

function bFeatured(slug) {
  const p = featured(OC.FEATURED_BLUESKY_POSTS, slug);
  const s = subject(slug);
  if (!s.bluesky_handle) throw new Error(`${slug} has no Bluesky handle`);
  return { kind: 'post', slug, subject: s, name: s.name, handle: s.bluesky_handle, date: socialDateFromDisplay(p.date), text: p.body, stats: [p.replies, p.reposts, p.likes] };
}
function bEveryday(id, date, text, stats, extra = {}) {
  const e = EVERYDAY[id];
  return { kind: 'post', everyday: id, name: e.name, handle: e.handle, avatarSvg: e.avatarSvg, date, text, stats, ...extra };
}

const BSKY_FEED = [
  bFeatured('gary-marcus'),
  bEveryday('marta', '3h', "First frost on the allotment this morning. The kale doesn't seem to mind.", ['3', '1', '46']),
  bFeatured('yann-lecun'),
  { kind: 'suggest', cards: [{ slug: 'nate-silver' }, { everyday: 'aiko' }, { everyday: 'ollie' }] },
  bFeatured('bill-gates'),
  bEveryday('ollie', '6h', 'Released v2.3 of our open-source map tiles. Faster rendering, and the hillshading finally looks right.', ['5', '12', '88'], { media: 'hillshade' }),
  bFeatured('rodney-brooks'),
  bEveryday('aiko', '9h', 'Library book sale this weekend. Came home with eleven books and no regrets.', ['2', '0', '34']),
];

function lFeatured(slug, counts) {
  const p = featured(OC.FEATURED_LINKEDIN_POSTS, slug);
  const s = subject(slug);
  if (!s.linkedin_slug) throw new Error(`${slug} has no LinkedIn profile`);
  return { kind: 'post', slug, subject: s, name: s.name, headline: p.linkedinHeadline, degree: p.linkedinDegree, age: linkedinAge(p.date), text: p.body, counts };
}
function lEveryday(id, degree, age, text, counts, extra = {}) {
  const e = EVERYDAY[id];
  return { kind: 'post', everyday: id, name: e.name, headline: e.headline, avatarSvg: e.avatarSvg, degree, age, text, counts, ...extra };
}

const LI_FEED = [
  { kind: 'start' },
  { kind: 'sort' },
  lFeatured('satya-nadella', ['3,912', '214 comments · 156 reposts']),
  lEveryday('hannah', '1st', '2d', "I'm happy to share that I'm starting a new position as Data Engineer at Fernway Labs!", ['86', '24 comments'], { media: 'position' }),
  lFeatured('ray-dalio', ['2,407', '318 comments · 201 reposts']),
  lEveryday('daniel', '2nd', '4d', 'We cut our nightly data pipeline from 3 hours to 22 minutes. No new tools, just fewer steps. Write-up in the comments.', ['142', '37 comments · 9 reposts'], { media: 'pipeline' }),
  lFeatured('bill-gates', ['41,856', '1,322 comments · 2,018 reposts']),
  lFeatured('yann-lecun', ['6,124', '402 comments · 388 reposts']),
  lEveryday('sofia', '2nd', '1w', "We're hiring two product designers in Lisbon. Hybrid, small team, real users. Message me if you'd like to chat.", ['58', '12 comments']),
];

/** The hook: four real claims, each an X post, with how it turned out. */
const HOOK_CARDS = [
  { slug: 'sam-altman', claim: 'c_40c3f94b025c' },
  { slug: 'gary-marcus', claim: 'c_cfcb4af12e3d' },
  { slug: 'rodney-brooks', claim: 'c_c1dc652a61e9' },
  { slug: 'balaji-srinivasan', claim: 'c_48d6cb348ec9' },
].map((k) => {
  const s = subject(k.slug);
  const c = claimOf(k.slug, k.claim);
  if (!/^https:\/\/x\.com\//.test(c.source_url)) throw new Error(`${k.claim} is not an X post`);
  return { ...k, subject: s, quote: c.quote, date: socialDate(c.said_on), outcome: c.outcome, sources: (c.evidence ?? []).length };
});
