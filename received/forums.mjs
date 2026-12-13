// SPDX-License-Identifier: AGPL-3.0-only
import { randomUUID } from 'node:crypto';

const day = 86400000,
  staff = 'Received HQ';
const communities = [
  ['received', 'The unofficial official front page of Received. Announcements, bugs and pleas to bring back the blue.'],
  ['AskReceived', 'Questions that could have been a group chat.'],
  ['technology', 'Software, gadgets and the internet that was.'],
  ['pics', 'Share a link to a picture and tell us its story.'],
  ['Showerthoughts', 'Transmissions from the other side of the shower curtain.'],
  ['lounge', 'Gold members only. Please leave the monocle where you found it.'],
].map(([name, about]) => ({ name, about, count: 0, owner: staff }));
const prompts = [
  [
    'received',
    'Welcome to Forums In Received. Yes, the year is still 2026.',
    'This is the public side of Received. Start a community, post a link, or reply below. To quote a thread privately, choose “send to chat”. Your chat will get a card and the thread won’t see who received it.',
    'announcement',
  ],
  [
    'AskReceived',
    'What feature of the old internet would you bring back?',
    'Extra points for anything that made a noise when you logged in.',
    'discussion',
  ],
  [
    'technology',
    'The source code for the front page of the internet is still on GitHub',
    'https://github.com/reddit-archive/reddit',
    'source',
  ],
  [
    'Showerthoughts',
    'A silent group chat is technically a mailing list with read receipts.',
    'Counterexamples welcome.',
    '',
  ],
  [
    'pics',
    'Show us your oldest surviving screenshot',
    'Link a screenshot below. Please crop out personal information first.',
    'weekly thread',
  ],
  [
    'received',
    'Introducing Gold. We accept exactly zero forms of legal tender.',
    'Get simulated creddits under Gold. A creddit unlocks 30 days in r/lounge for you or someone else. The checkout is pretend. No payment details, no auto-renewal.',
    'announcement',
  ],
  [
    'technology',
    'What was the first program you ever wrote?',
    'And, more importantly, is it still running somewhere?',
    'discussion',
  ],
  [
    'AskReceived',
    'What’s the best name for a group chat you’ve seen?',
    'Keep it anonymous. The names, obviously, are the point.',
    '',
  ],
  ['lounge', 'The velvet rope worked. Now what?', 'Welcome to the world’s smallest luxury waiting room.', ''],
];
function item(author, time = Date.now()) {
  return { id: randomUUID(), author, time, up: 1, down: 0, gold: 0 };
}
function directory() {
  return {
    communities: structuredClone(communities),
    posts: prompts.map(([sub, title, body, flair], i) => ({
      ...item(staff, Date.UTC(2026, 11, 13, 4) - i * 1800000),
      id: 'hq-' + i,
      up: 0,
      sub,
      title,
      url: body.startsWith('https:') ? body : '',
      flair,
      count: 0,
      pin: i === 0,
    })),
  };
}
const profile = () => ({
  subscriptions: [],
  votes: {},
  saved: [],
  savedComments: {},
  reports: [],
  hidden: [],
  inbox: [],
  unread: 0,
  karma: 0,
  creddits: 0,
  until: 0,
  receipts: [],
  comments: [],
});
function notify(target, text, id) {
  target.inbox.unshift({ text, id, time: Date.now() });
  target.inbox.length = Math.min(target.inbox.length, 100);
  target.unread++;
}
function pack(data, check) {
  const json = JSON.stringify(data);
  check(Buffer.byteLength(json) < 900000, 413, 'This forum record has reached its trial storage limit.');
  return { json };
}
const parse = (doc, init) => (doc ? JSON.parse(doc.json) : init());
const toggle = (arr, id) => {
  const i = arr.indexOf(id);
  if (i < 0) arr.unshift(id);
  else arr.splice(i, 1);
  return i < 0;
};
const uuid = (x) => typeof x === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(x);
export function forums(transact, check, auth, name, b, token) {
  const { user: u, action = 'read', who, comment } = b;
  const text = (s, max, min = 0) => {
    check(
      typeof s === 'string' && s.length <= max && s.trim().length >= min,
      400,
      'Check the length of your submission.'
    );
    return s.trim();
  };
  const id = action === 'post' ? randomUUID() : b.thread;
  if (id !== undefined) check(uuid(id) || (typeof id === 'string' && /^hq-[0-8]$/.test(id)));
  if (comment !== undefined) check(uuid(comment) && id);
  if (who !== undefined) check(name(who) || who === staff);
  const other = who && who !== staff && who !== u;
  const keys = [u, '!directory', '!profile-' + u];
  const ti = id ? keys.push('!thread-' + id) - 1 : -1;
  const oi = other ? keys.push('!profile-' + who) - 1 : -1;
  const financial = ['buy', 'redeem', 'give'].includes(action);
  if (financial) check(uuid(b.nonce));
  const ri = financial ? keys.push('!order-' + u + '-' + b.nonce) - 1 : -1;
  return transact(keys, (...docs) => {
    auth(docs[0], token);
    const updates = keys.map(() => null),
      now = Date.now();
    const index = parse(docs[1], directory),
      me = parse(docs[2], profile);
    me.savedComments ??= {};
    me.reports ??= [];
    const recipient = other ? parse(docs[oi], profile) : me;
    const lounge = () => me.until > now;
    let post = index.posts.find((p) => p.id === id),
      thread,
      receipt;
    if (id && action !== 'post') {
      check(post && (!post.deleted || action === 'read'), 404, 'This post is no longer available.');
      check(post.sub !== 'lounge' || lounge(), 403, 'r/lounge requires Gold.');
      thread = parse(docs[ti], () => ({ body: post.url ? '' : prompts[Number(id.slice(3))]?.[2] || '', comments: [] }));
    }
    const room = index.communities.find((c) => c.name === (post?.sub || b.sub));
    const mod = room?.owner === u;
    const target = comment ? thread?.comments.find((c) => c.id === comment) : post;
    const live = () => check(target && !target.deleted, 404, 'This item is no longer available.');
    const match = () => {
      live();
      check(target.author === who, 409, 'Reload the thread and try again.');
    };
    let idx = false,
      th = false,
      own = false,
      peer = false;
    if (financial && docs[ri]) receipt = JSON.parse(docs[ri].json);
    else {
      switch (action) {
        case 'read':
          break;
        case 'inbox':
          me.unread = 0;
          own = true;
          break;
        case 'create': {
          const sub = text(b.sub, 21, 3);
          check(
            /^[a-zA-Z][a-zA-Z0-9_]+$/.test(sub),
            400,
            'Start with a letter and use letters, numbers or underscores.'
          );
          check(
            !index.communities.some((c) => c.name.toLowerCase() === sub.toLowerCase()),
            409,
            'That community already exists.'
          );
          index.communities.push({ name: sub, about: text(b.about, 1200, 1), owner: u, count: 1 });
          me.subscriptions.push(sub);
          idx = own = true;
          break;
        }
        case 'about':
          check(mod, 403);
          room.about = text(b.about, 1200, 1);
          idx = true;
          break;
        case 'subscribe':
          check(room && (room.name !== 'lounge' || lounge()));
          room.count += toggle(me.subscriptions, room.name) ? 1 : -1;
          own = idx = true;
          break;
        case 'post': {
          check(room && (room.name !== 'lounge' || lounge()));
          const url = text(b.url || '', 1000);
          if (url)
            check(
              URL.canParse(url) && ['http:', 'https:'].includes(new URL(url).protocol),
              400,
              'Use a valid http or https link.'
            );
          post = {
            ...item(u),
            id,
            sub: room.name,
            title: text(b.title, 250, 1),
            flair: text(b.flair || '', 32),
            count: 0,
            url,
          };
          index.posts.unshift(post);
          me.votes[id] = 1;
          thread = { comments: [], body: text(b.body || '', 12000, url ? 0 : 1) };
          idx = own = th = true;
          break;
        }
        case 'reply': {
          match();
          check(!post.locked, 403, 'This thread is locked.');
          const depth = (target.depth || 0) + 1;
          check(depth <= 15, 400, 'Reply higher up in the thread.');
          const c = { ...item(u), body: text(b.body, 6000, 1), parent: target.id, depth };
          thread.comments.push(c);
          post.count++;
          me.votes[c.id] = 1;
          me.comments = [...new Set([id, ...me.comments])].slice(0, 500);
          if (other) {
            notify(recipient, u + ' replied to you on “' + post.title + '”', id);
            peer = true;
          }
          idx = own = th = true;
          break;
        }
        case 'vote': {
          match();
          const v = b.vote;
          check([-1, 0, 1].includes(v));
          const prev = me.votes[target.id] || 0;
          target.up += Number(v === 1) - Number(prev === 1);
          target.down += Number(v === -1) - Number(prev === -1);
          if (other) {
            recipient.karma += v - prev;
            peer = true;
          }
          if (v) me.votes[target.id] = v;
          else delete me.votes[target.id];
          own = true;
          if (comment) th = true;
          else idx = true;
          break;
        }
        case 'save':
          live();
          const saved = toggle(me.saved, target.id);
          if (comment) {
            if (saved) me.savedComments[comment] = id;
            else delete me.savedComments[comment];
          }
          own = true;
          break;
        case 'hide':
          live();
          toggle(me.hidden, id);
          own = true;
          break;
        case 'report':
          live();
          if (!me.reports.includes(target.id)) {
            me.reports.push(target.id);
            own = true;
            target.flags = (target.flags || 0) + 1;
            if (comment) {
              th = true;
              post.commentFlags = (post.commentFlags || 0) + 1;
            }
            idx = true;
          }
          break;
        case 'approve':
          live();
          check(mod, 403);
          if (comment) {
            post.commentFlags = Math.max(0, (post.commentFlags || 0) - (target.flags || 0));
            th = true;
          }
          target.flags = 0;
          idx = true;
          break;
        case 'lock':
        case 'pin':
          live();
          check(mod, 403);
          if (action === 'pin') post.pin = !post.pin;
          else post.locked = !post.locked;
          idx = true;
          break;
        case 'edit':
          live();
          check(target.author === u, 403);
          target.edited = now;
          if (comment) target.body = text(b.body, 6000, 1);
          else thread.body = text(b.body, 12000, post.url ? 0 : 1);
          th = true;
          idx = !comment;
          break;
        case 'delete':
          live();
          check(target.author === u || mod, 403);
          target.deleted = true;
          target.author = '[deleted]';
          if (comment) {
            target.body = '[deleted]';
            post.commentFlags = Math.max(0, (post.commentFlags || 0) - (target.flags || 0));
            idx = true;
          } else {
            post.title = '[deleted]';
            post.flair = post.url = thread.body = '';
            idx = true;
          }
          th = true;
          break;
        case 'buy':
        case 'redeem':
        case 'give': {
          if (action === 'buy') {
            check([1, 3, 12].includes(b.quantity));
            me.creddits += b.quantity;
          } else {
            check(me.creddits >= 1, 409, 'You need a creddit first.');
            if (action === 'give') {
              match();
              check(other, 400, 'Choose another user to give Gold.');
              const note = text(b.note || '', 300);
              notify(recipient, (b.signed ? u : 'Someone') + ' gave you 30 days of Gold! ' + note, id);
              target.gold++;
              peer = true;
              if (comment) th = true;
              else idx = true;
            } else check(!who);
            me.creddits--;
            recipient.until = Math.max(recipient.until, now) + 30 * day;
          }
          receipt = {
            nonce: b.nonce,
            time: now,
            action,
            delta: action === 'buy' ? b.quantity : -1,
            to: action === 'give' ? who : u,
            balance: me.creddits,
          };
          me.receipts = [receipt, ...me.receipts].slice(0, 50);
          updates[ri] = pack(receipt, check);
          own = true;
          break;
        }
        default:
          check(false);
      }
    }
    if (idx) updates[1] = pack(index, check);
    if (own) updates[2] = pack(me, check);
    if (th) updates[ti] = pack(thread, check);
    if (peer) updates[oi] = pack(recipient, check);
    const visible = index.posts.filter((p) => !p.deleted && (p.sub !== 'lounge' || lounge()));
    const sanitize = (row, owner) => {
      const { flags, commentFlags, ...rest } = row;
      return owner === u ? row : rest;
    };
    const rooms = new Map(index.communities.map((c) => [c.name, c.owner]));
    const result = {
      me,
      communities: index.communities,
      posts: visible.map((p) => sanitize(p, rooms.get(p.sub))),
      receipt,
      profile: who && who !== staff ? { name: who, karma: recipient.karma, gold: recipient.until > now } : null,
    };
    if (post && !post.deleted)
      result.thread = {
        ...sanitize(post, rooms.get(post.sub)),
        body: thread.body,
        comments: thread.comments.map((c) => sanitize(c, rooms.get(post.sub))),
      };
    return [result, ...updates];
  });
}
