// SPDX-License-Identifier: AGPL-3.0-only
import React, { useState as use, useEffect, useRef } from 'react';
import { title } from './model.mjs';
import { Icon } from './browser.jsx';

const root = '#forums/',
  href = (page = 'home', key = '') => root + page + (key ? '/' + encodeURIComponent(key) : '');
const jump = (...args) => {
  location.hash = href(...args);
};
const net = (p) => p.up - p.down;
const by = (fn) => (a, b) => fn(b) - fn(a) || b.time - a.time;
function rank(p, sort) {
  const s = net(p),
    n = p.up + p.down;
  if (sort === 'new') return p.time;
  if (sort === 'top') return s;
  if (sort === 'controversial') return p.up && p.down ? n ** (Math.min(p.up, p.down) / Math.max(p.up, p.down)) : 0;
  if (sort === 'best') {
    if (!n) return 0;
    const r = p.up / n,
      z = 1.28155;
    return (r + (z * z) / (2 * n) - z * Math.sqrt((r * (1 - r) + (z * z) / (4 * n)) / n)) / (1 + (z * z) / n);
  }
  return Math.sign(s) * Math.log10(Math.max(1, Math.abs(s))) + (p.time / 1000 - 1134028003) / 45000;
}
function age(time) {
  const seconds = Math.max(0, (Date.now() - time) / 1000);
  for (const [unit, size] of [
    ['year', 31536000],
    ['month', 2592000],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ]) {
    const n = Math.floor(seconds / size);
    if (n) return n + ' ' + unit + (n > 1 ? 's' : '') + ' ago';
  }
  return 'just now';
}
function Mascot() {
  return (
    <svg
      width="55"
      height="49"
      viewBox="0 0 60 54"
      aria-hidden="true"
      fill="white"
      stroke="#202020"
      strokeWidth="2.1"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d="M28 17L35 5l14 3" fill="none" />
      <circle cx="51" cy="8" r="4.5" fill="#ff493d" />
      <path d="M8 32Q-1 25 6 20Q10 17 15 21M47 20Q53 15 57 22Q60 27 53 32" />
      <path d="M8 30C8 7 53 9 53 30Q53 45 30 45L16 51L18 43Q8 39 8 30Z" />
      <g fill="#ed273a" stroke="none">
        <circle cx="20" cy="28" r="4" />
        <circle cx="40" cy="28" r="4" />
      </g>
      <path d="M23 36q7 5 14 0" fill="none" />
    </svg>
  );
}
function Stamp({ sub, url }) {
  const kind = url ? 'link' : sub;
  return (
    <svg className="fr-stamp" viewBox="0 0 72 52" aria-hidden="true">
      {kind === 'link' ? (
        <g transform="rotate(-40 36 26)" fill="none" stroke="#5893bf" strokeWidth="5">
          <rect x="10" y="18" width="30" height="16" rx="8" />
          <rect x="32" y="18" width="30" height="16" rx="8" />
        </g>
      ) : kind === 'pics' ? (
        <>
          <circle cx="50" cy="14" r="7" fill="#ffca42" />
          <path fill="#70af95" d="M0 47L23 14L44 42L57 25L72 46V52H0Z" />
        </>
      ) : kind === 'AskReceived' ? (
        <>
          <path d="M14 7H57V38H39L25 47V38H14Z" fill="#76aadd" />
          <text x="36" y="33" fill="white" fontSize="30" textAnchor="middle" fontWeight="bold">
            ?
          </text>
        </>
      ) : kind === 'received' ? (
        <g transform="translate(7 -1)">
          <Mascot />
        </g>
      ) : (
        <g stroke="#8ba8bd" strokeWidth="2.5" fill="#fff">
          <path d="M20 6H43L53 16V46H20Z" />
          <path d="M43 6V16H53M26 23H46M26 29H46M26 35H38" />
        </g>
      )}
    </svg>
  );
}
function Medal({ count }) {
  return (
    <span className="fr-award" title="Received Gold">
      <i>★</i>
      {count > 1 ? ' ×' + count : ''}
    </span>
  );
}
function snapshot(p) {
  return {
    version: 1,
    thread: p.id,
    sub: p.sub,
    title: p.title,
    author: p.author,
    score: net(p),
    count: p.count,
    excerpt: p.body?.trim().slice(0, 220) || (p.url ? new URL(p.url).hostname : ''),
  };
}
export function Citation({ data: f, onOpen }) {
  const parts = (
    <>
      <span className="fc-by">
        <span>
          <Icon name="quote" />
        </span>
        r/{f.sub}
        <small>Forums In Received</small>
      </span>
      <strong dir="auto">{f.title}</strong>
      {f.excerpt && (
        <span className="fc-excerpt" dir="auto">
          {f.excerpt}
        </span>
      )}
      <span className="fc-author">by {f.author} · at time of citation</span>
      <span className="fc-foot">
        <Icon name="arrow-up" />
        {f.score}
        <Icon name="message-circle" />
        {f.count}
        <b>{onOpen ? 'Open thread ↗' : 'Thread citation'}</b>
      </span>
    </>
  );
  return onOpen ? (
    <button className="fc-card" onClick={onOpen}>
      {parts}
    </button>
  ) : (
    <div className="fc-card">{parts}</div>
  );
}
export function CiteDialog({ a, s, chats, active, initial, busy, send }) {
  const [q, query] = use(''),
    [posts, list] = use(null),
    [selected, select] = use(initial),
    [error, err] = use(''),
    [loading, wait] = use(false);
  useEffect(() => {
    if (!initial)
      a.api('forums')
        .then((r) => list(r.posts.filter((p) => p.sub !== 'lounge')))
        .catch((e) => err(e.message));
  }, []);
  async function pick(p) {
    wait(true);
    err('');
    try {
      const result = await a.api('forums', { thread: p.id });
      if (!result.thread) throw Error('This thread is no longer available.');
      select(result.thread);
    } catch (e) {
      err(e.message);
    } finally {
      wait(false);
    }
  }
  const matches = posts?.filter((p) =>
    (p.title + ' r/' + p.sub + ' ' + p.author).toLowerCase().includes(q.toLowerCase())
  );
  const data = selected && snapshot(selected);
  return (
    <div className="fc-dialog">
      {error && <p role="alert">{error}</p>}
      {!selected ? (
        <>
          <input
            type="search"
            placeholder="Search titles, communities or authors"
            aria-label="Search threads"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
          <div className="fc-list">
            {matches
              ? matches.length
                ? matches.map((p) => (
                    <button key={p.id} disabled={loading} onClick={() => pick(p)}>
                      <small>
                        r/{p.sub} · {p.count} comments
                      </small>
                      <strong>{p.title}</strong>
                    </button>
                  ))
                : 'No matching threads.'
              : !error && 'Loading threads…'}
          </div>
        </>
      ) : (
        <>
          <Citation data={data} />
          {active ? (
            <div className="fc-send">
              <button disabled={busy} onClick={() => select(null)}>
                Choose another
              </button>
              <button className="primary" disabled={busy} onClick={() => send(data, active)}>
                Send citation
              </button>
            </div>
          ) : (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send(data, '', new FormData(e.currentTarget).get('person').trim().replace(/^@/, '').toLowerCase());
                }}
              >
                <input
                  name="person"
                  required
                  pattern="@?[a-zA-Z][a-zA-Z0-9_]{2,23}"
                  aria-label="Received username"
                  placeholder="@username"
                />
                <button className="primary" disabled={busy}>
                  Send citation
                </button>
              </form>
              <div className="fc-list">
                {[...new Set([s.me, ...chats.filter(([, c]) => !c.blocked).map(([id]) => id)])].map((k) => (
                  <button
                    key={k}
                    disabled={busy}
                    onClick={() => send(data, k === s.me && !Object.hasOwn(s.chats, k) ? '' : k)}
                  >
                    <Icon name="send" /> {title(s, k)}
                  </button>
                ))}
              </div>
            </>
          )}
          <small>
            <Icon name="lock-keyhole" /> The snapshot stays in chat even if the post changes.
          </small>
        </>
      )}
    </div>
  );
}
function Gold({ me, user, act, busy }) {
  const [order, set] = use(null),
    [receipt, done] = use(null);
  function prepare(quantity) {
    done(null);
    set({ quantity, nonce: crypto.randomUUID() });
  }
  return (
    <div className="fr-gold">
      <h1>
        <Medal /> Received Gold
      </h1>
      <p>
        Current balance for <b>{user}</b> ·{' '}
        <strong>
          {me.creddits} creddit{me.creddits !== 1 ? 's' : ''}
        </strong>
      </p>
      <p>
        {me.until > Date.now()
          ? 'Gold through ' + new Date(me.until).toLocaleDateString()
          : 'One creddit buys 30 days of Gold for you or another user.'}{' '}
        Gold members get a profile trophy and access to <a href={href('r', 'lounge')}>r/lounge</a>.
      </p>
      {receipt && (
        <div role="status" className="fr-notice">
          {receipt.action === 'buy'
            ? 'Payment simulated. ' + receipt.delta + ' creddit(s) added to ' + user + '.'
            : 'Gold activated!'}{' '}
          Receipt #{receipt.nonce.slice(0, 8)} · $0 charged
        </div>
      )}
      {order ? (
        <div className="fr-review">
          <h3>{order.quantity ? 'Review simulated payment' : 'Activate Gold'}</h3>
          <p>
            {order.quantity
              ? order.quantity +
                ' creddit(s) · ' +
                (order.quantity * 3.99).toFixed(2) +
                ' pretend dollars · Very Imaginary Savings Account •••• 0000'
              : 'Spend 1 creddit for 30 days of Gold.'}
          </p>
          <p>Due today $0.00 · No payment information required.</p>
          <button
            className="fr-btn"
            disabled={busy}
            onClick={() =>
              act(order.quantity ? 'buy' : 'redeem', order, (r) => {
                done(r.receipt);
                set(null);
              })
            }
          >
            {order.quantity ? 'Confirm simulated payment' : 'Confirm activation'}
          </button>{' '}
          <button onClick={() => set(null)}>cancel</button>
        </div>
      ) : (
        <>
          <h3>Load creddits</h3>
          <p>Simulated checkout. No real money, subscriptions or automatic renewals.</p>
          {[1, 3, 12].map((n) => (
            <button key={n} className="fr-btn" onClick={() => prepare(n)}>
              {n} creddit{n > 1 ? 's' : ''} · ${(n * 3.99).toFixed(2)}
            </button>
          ))}
          {!!me.creddits && (
            <p>
              <button className="fr-btn" onClick={() => prepare(0)}>
                Use 1 creddit
              </button>{' '}
              or choose “give gold” on a post or comment.
            </p>
          )}
        </>
      )}
      <h3>Account history</h3>
      {me.receipts.length
        ? me.receipts.map((r) => (
            <p key={r.nonce}>
              #{r.nonce.slice(0, 8)} · {new Date(r.time).toLocaleString()} · {r.action} · {r.to} ·{' '}
              {r.delta > 0 ? '+' : ''}
              {r.delta} · balance {r.balance}
            </p>
          ))
        : 'No transactions yet.'}
    </div>
  );
}
function parseRoute() {
  const [, page = 'home', param = ''] = location.hash.split('/');
  try {
    return [page, decodeURIComponent(param)];
  } catch {
    return ['home', ''];
  }
}
const author = (p) =>
  p.author === 'Received HQ' ? (
    <b className="fr-staff">Received HQ</b>
  ) : p.deleted ? (
    '[deleted]'
  ) : (
    <a href={href('user', p.author)}>{p.author}</a>
  );
const fields = (e) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};
const byline = (p) => (
  <>
    {author(p)} {p.gold > 0 && <Medal count={p.gold} />} {p.edited && <i>(edited)</i>}
  </>
);
function Prose({ body }) {
  return (
    <div className="fr-prose">
      {body.split(/(https?:\/\/[^\s]+)/gi).map((s, i) =>
        i % 2 ? (
          <a key={i} href={s} target="_blank" rel="noreferrer">
            {s}
          </a>
        ) : (
          s
        )
      )}
    </div>
  );
}

export function Forums({ a, me: user, share, dm, back }) {
  const [[page, key], route] = use(parseRoute),
    [data, set] = use(null),
    [error, err] = use(''),
    [busy, wait] = use(false),
    [sort, order] = use('hot'),
    [csort, sortComments] = use('best'),
    [panel, open] = use(null),
    [folded, fold] = use([]),
    [notice, say] = use(''),
    [expand, peek] = use(null),
    [offset, move] = use(0),
    [showSide, more] = use(false);
  const box = useRef(),
    seq = useRef(0);
  const thread = page === 'thread' ? key : undefined;
  useEffect(() => {
    const change = () => route(parseRoute());
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  async function act(action, params = {}, then) {
    const stamp = ++seq.current;
    wait(true);
    err('');
    say('');
    try {
      const result = await a.api('forums', { action, thread, who: page === 'user' ? key : undefined, ...params });
      if (stamp !== seq.current) return;
      set(result);
      if (then) then(result);
    } catch (e) {
      if (stamp === seq.current) err(e.message);
    } finally {
      if (stamp === seq.current) wait(false);
    }
  }
  useEffect(() => {
    open(null);
    peek(null);
    fold([]);
    order('hot');
    move(0);
    more(false);
    set(null);
    box.current.scrollTop = 0;
    act(page === 'inbox' ? 'inbox' : 'read');
    return () => {
      seq.current++;
    };
  }, [page, key]);
  const m = data?.me,
    p = thread && data?.thread?.id === thread ? data.thread : null;
  const rooms = data?.communities || [],
    sub = p?.sub || (['r', 'submit', 'link'].includes(page) ? key : ''),
    room = rooms.find((c) => c.name === sub);
  const joined = m?.subscriptions.includes(sub),
    gold = m?.until > Date.now();
  function toggle(row, kind) {
    open(panel?.id === row.id && panel.kind === kind ? null : { id: row.id, kind, nonce: crypto.randomUUID() });
  }
  const warning = (
    <div className="fr-notice">
      Posting as <b>{user}</b>. {sub === 'lounge' ? 'Visible to Gold members.' : 'Visible to all Received users.'} Forum
      content is stored on the server. Keep private messages in chat.
    </div>
  );
  function rowActions(post, c) {
    const r = c || post,
      params = { thread: post.id, comment: c?.id, who: r.author };
    const mod = rooms.find((x) => x.name === post.sub)?.owner === user;
    const run = (action, extra = {}, cb) =>
      act(action, { ...params, ...extra }, (res) => {
        open(null);
        cb?.(res);
      });
    const mode = panel?.id === r.id && panel.kind;
    const canReply = !post.locked && !r.deleted && (r.depth || 0) < 15;
    function vote(v) {
      return (
        <button
          className={'fr-arrow ' + (v === 1 ? 'fr-up' : 'fr-down') + (m.votes[r.id] === v ? ' fr-chosen' : '')}
          aria-label={v === 1 ? 'upvote' : 'downvote'}
          aria-pressed={m.votes[r.id] === v}
          disabled={busy}
          onClick={() => run('vote', { vote: m.votes[r.id] === v ? 0 : v })}
        />
      );
    }
    const votes = (
      <div className="fr-votes">
        {!r.deleted && (
          <>
            {vote(1)}
            {!c && (
              <b className={m.votes[r.id] === 1 ? 'fr-orange' : m.votes[r.id] === -1 ? 'fr-violet' : ''}>{net(r)}</b>
            )}
            {vote(-1)}
          </>
        )}
      </div>
    );
    const actions = !r.deleted && (
      <>
        <div className="fr-actions">
          {!c && (
            <a href={href('thread', post.id)}>
              {post.count} comment{post.count !== 1 ? 's' : ''}
            </a>
          )}
          {c && canReply && <button onClick={() => toggle(r, 'reply')}>reply</button>}
          {!c && post.sub !== 'lounge' && (
            <button
              className="fr-share"
              onClick={() =>
                p ? share(p) : run('read', {}, (res) => (res.thread ? share(res.thread) : err('Post unavailable.')))
              }
            >
              send to chat
            </button>
          )}
          <button onClick={() => run('save')}>{m.saved.includes(r.id) ? 'unsave' : 'save'}</button>
          {!c && <button onClick={() => run('hide')}>{m.hidden.includes(r.id) ? 'unhide' : 'hide'}</button>}
          {r.author !== user && r.author !== 'Received HQ' && (
            <button onClick={() => toggle(r, 'give')}>give gold</button>
          )}
          {r.author === user ? (
            c || p ? (
              <button onClick={() => toggle(r, 'edit')}>edit</button>
            ) : null
          ) : m.reports.includes(r.id) ? (
            <span>reported</span>
          ) : (
            <button onClick={() => run('report', {}, () => say('Report recorded.'))}>report</button>
          )}
          {(r.author === user || mod) && <button onClick={() => toggle(r, 'delete')}>delete</button>}
          {mod && !c && (
            <>
              <button onClick={() => run('pin')}>{r.pin ? 'unpin' : 'pin'}</button>
              <button onClick={() => run('lock')}>{r.locked ? 'unlock' : 'lock'}</button>
            </>
          )}
          {r.flags > 0 && (
            <>
              <em>{r.flags} report(s)</em>
              <button onClick={() => run('approve')}>approve</button>
            </>
          )}
          {r.commentFlags > 0 && <a href={href('thread', post.id)}>{r.commentFlags} comment report(s)</a>}
        </div>
        {mode === 'delete' && (
          <div className="fr-notice">
            Delete publicly? Sent citations may still exist.{' '}
            <button
              onClick={() =>
                run('delete', {}, () => {
                  if (!c) jump('r', post.sub);
                })
              }
            >
              yes, delete
            </button>{' '}
            / <button onClick={() => open(null)}>cancel</button>
          </div>
        )}
        {mode === 'give' && (
          <form
            className="fr-mini"
            onSubmit={(e) => {
              const values = fields(e);
              run('give', { nonce: panel.nonce, note: values.note, signed: !!values.signed }, () =>
                say('Gold delivered to ' + r.author + '.')
              );
            }}
          >
            <strong>Give {r.author} 30 days of Gold</strong>
            {m.creddits ? (
              <>
                <input aria-label="Gift note" name="note" placeholder="Optional gift message" maxLength="300" />
                <label>
                  <input type="checkbox" name="signed" /> include my username
                </label>{' '}
                <button className="fr-btn" disabled={busy}>
                  Spend 1 creddit
                </button>
              </>
            ) : (
              <a href={href('gold')}>Load creddits · simulated checkout</a>
            )}
          </form>
        )}
        {(mode === 'reply' || mode === 'edit') && (
          <form className="fr-mini" onSubmit={(e) => run(mode, fields(e))}>
            {warning}
            <textarea
              autoFocus
              rows="4"
              aria-label={mode + ' text'}
              maxLength="6000"
              required
              name="body"
              defaultValue={mode === 'edit' ? r.body : ''}
            />
            <button className="fr-btn" disabled={busy}>
              save
            </button>{' '}
            <button type="button" onClick={() => open(null)}>
              cancel
            </button>
          </form>
        )}
      </>
    );
    return { votes, actions };
  }
  function listing(row, i) {
    const { votes, actions } = rowActions(row),
      target = href('thread', row.id);
    return (
      <div key={row.id} className="fr-post">
        {!p && <span className="fr-rank">{offset + i + 1}</span>}
        {votes}
        <a href={target} tabIndex="-1">
          <Stamp {...row} />
        </a>
        <div className="fr-entry">
          <div className="fr-title">
            {row.flair && <span>{row.flair}</span>}{' '}
            <a href={row.url || target} target={row.url ? '_blank' : undefined} rel="noreferrer">
              {row.title}
            </a>{' '}
            <small>({row.url ? new URL(row.url).hostname : 'self.' + row.sub})</small>{' '}
            {row.gold > 0 && <Medal count={row.gold} />}
          </div>
          {!p && (
            <button
              className="fr-expand"
              aria-label="Expand post"
              onClick={() =>
                expand?.id === row.id ? peek(null) : act('read', { thread: row.id }, (res) => peek(res.thread))
              }
            >
              {expand?.id === row.id ? '−' : '+'}
            </button>
          )}
          <div className="fr-meta">
            submitted {age(row.time)} by {author(row)} to <a href={href('r', row.sub)}>r/{row.sub}</a>{' '}
            {Object.values(m.savedComments).includes(row.id) && <b>· saved comments </b>}{' '}
            {row.pin && <b>· stickied post</b>} {row.locked && ' · locked'} {row.edited && ' · edited'}
          </div>
          {(p || expand?.id === row.id) && (p || expand).body && (
            <div className="fr-self">
              <Prose body={(p || expand).body} />
            </div>
          )}
          {actions}
        </div>
      </div>
    );
  }
  function replies(parent) {
    return p.comments
      .filter((c) => c.parent === parent)
      .sort(by((c) => rank(c, csort)))
      .map((c) => {
        const { votes, actions } = rowActions(p, c),
          collapsed = folded.includes(c.id);
        return (
          <div className={'fr-comment ' + (c.depth % 2 ? 'odd' : '')} key={c.id}>
            {!collapsed && votes}
            <div className="fr-entry">
              <div className="fr-meta">
                <button onClick={() => fold(collapsed ? folded.filter((id) => id !== c.id) : [...folded, c.id])}>
                  {collapsed ? '[+]' : '[–]'}
                </button>{' '}
                {m.saved.includes(c.id) && <b>saved · </b>} {byline(c)}{' '}
                <strong>
                  {net(c)} point{net(c) === 1 ? '' : 's'}
                </strong>{' '}
                {age(c.time)}
              </div>
              {!collapsed && (
                <>
                  <Prose body={c.body} />
                  {actions}
                  {replies(c.id)}
                </>
              )}
            </div>
          </div>
        );
      });
  }
  function content() {
    if (!data) return busy ? 'loading…' : <a href={href()}>return home</a>;
    if (page === 'gold') return <Gold user={user} me={m} act={act} busy={busy} />;
    if (page === 'inbox')
      return (
        <>
          <h1>messages</h1>
          {m.inbox.length
            ? m.inbox.map((n, i) => (
                <div key={i} className="fr-notice">
                  <a href={href('thread', n.id)}>{n.text}</a> · {age(n.time)}
                </div>
              ))
            : 'there doesn’t seem to be anything here'}
        </>
      );
    if (page === 'create')
      return (
        <form
          className="fr-form"
          onSubmit={(e) => {
            const v = fields(e);
            act('create', v, () => jump('r', v.sub));
          }}
        >
          <h1>create a community</h1>
          {warning}
          <label>
            name <small>3–21 letters, digits or underscores</small>
            <input required pattern="[a-zA-Z][a-zA-Z0-9_]{2,20}" name="sub" aria-label="community name" />
          </label>
          <label>
            description and rules
            <textarea name="about" rows="6" required maxLength="1200" />
          </label>
          <button className="fr-btn" disabled={busy}>
            create community
          </button>
        </form>
      );
    if (page === 'submit' || page === 'link')
      return (
        <form
          key={page}
          className="fr-form"
          onSubmit={(e) => act('post', fields(e), (r) => jump('thread', r.thread.id))}
        >
          <h1>submit to Received</h1>
          <label>
            community
            <select name="sub" defaultValue={room?.name || 'received'}>
              {rooms
                .filter((c) => gold || c.name !== 'lounge')
                .map((c) => (
                  <option key={c.name} value={c.name}>
                    r/{c.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            title
            <input name="title" required maxLength="250" />
          </label>
          {page === 'link' && (
            <label>
              url
              <input name="url" required type="url" placeholder="https://" maxLength="1000" />
            </label>
          )}
          <label>
            text
            <textarea name="body" aria-label="post text" required={page === 'submit'} rows="7" maxLength="12000" />
          </label>
          <label>
            flair (optional)
            <input name="flair" maxLength="32" />
          </label>
          <div className="fr-notice">
            Posting as <b>{user}</b>. All Received users can read public posts. Only Gold members can read r/lounge.
            Forum content is stored on the server.
          </div>
          <button className="fr-btn" disabled={busy}>
            submit
          </button>
        </form>
      );
    if (page === 'thread')
      return p ? (
        <>
          {listing(p, 0)}
          <h3 className="fr-comments">all {p.count} comments</h3>
          sorted by{' '}
          <select value={csort} onChange={(e) => sortComments(e.target.value)}>
            {['best', 'top', 'new', 'controversial'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>{' '}
          · <button onClick={() => act('read')}>refresh</button>
          {p.locked ? (
            <p>locked by moderator</p>
          ) : (
            <form
              className="fr-mini"
              onSubmit={(e) => {
                const f = e.currentTarget;
                act('reply', { ...fields(e), who: p.author }, () => f.reset());
              }}
            >
              {warning}
              <textarea aria-label="comment" name="body" rows="4" required maxLength="6000" />
              <button className="fr-btn" disabled={busy}>
                save comment
              </button>
            </form>
          )}
          {replies(p.id)}
        </>
      ) : (
        <div className="fr-notice">Thread unavailable. It may have been deleted. Sent citations are snapshots.</div>
      );
    if (page === 'communities')
      return (
        <>
          <h1>communities</h1>
          {rooms.map((c) => (
            <div key={c.name} className="fr-room">
              <a href={href('r', c.name)}>r/{c.name}</a> · {c.count} subscribers<p>{c.about}</p>
            </div>
          ))}
        </>
      );
    if (sub === 'lounge' && !gold)
      return (
        <div className="fr-notice">
          Members only. Please present your <a href={href('gold')}>Gold</a> at the door.
        </div>
      );
    const search = key.toLowerCase();
    let rows = data.posts.filter((row) =>
      page === 'hidden'
        ? m.hidden.includes(row.id)
        : page === 'saved'
          ? m.saved.includes(row.id) || Object.values(m.savedComments).includes(row.id)
          : page === 'reports'
            ? row.flags || row.commentFlags
            : page === 'upvoted'
              ? m.votes[row.id] === 1
              : page === 'downvoted'
                ? m.votes[row.id] === -1
                : page === 'user'
                  ? row.author === key
                  : page === 'replied'
                    ? m.comments.includes(row.id)
                    : !m.hidden.includes(row.id) &&
                      (page === 'r'
                        ? row.sub === sub
                        : page === 'search'
                          ? (row.title + ' ' + row.flair + ' ' + row.sub + ' ' + row.author + ' ' + row.url)
                              .toLowerCase()
                              .includes(search)
                          : page === 'home' && m.subscriptions.length
                            ? m.subscriptions.includes(row.sub)
                            : true)
    );
    rows.sort(by((row) => rank(row, sort)));
    if (sort === 'hot') rows.sort((a, b) => Number(!!b.pin) - Number(!!a.pin));
    return (
      <>
        {page === 'user' && (
          <div className="fr-profile">
            <h1>
              {key} {data.profile?.gold && <Medal />}
            </h1>
            {data.profile?.karma || 0} karma ·{' '}
            {key !== user ? (
              <button onClick={() => dm(key)}>send encrypted message</button>
            ) : (
              <>
                <a href={href('replied')}>participated</a> · <a href={href('hidden')}>hidden</a>
              </>
            )}
          </div>
        )}
        {page === 'search' && (
          <>
            <h1>search results for “{key}”</h1>
            {rooms
              .filter((c) => c.name.toLowerCase().includes(search))
              .map((c) => (
                <a key={c.name} href={href('r', c.name)}>
                  r/{c.name}{' '}
                </a>
              ))}
          </>
        )}
        {['reports', 'upvoted', 'downvoted', 'hidden', 'saved', 'replied'].includes(page) && (
          <h1>{page === 'replied' ? 'participated in' : page}</h1>
        )}
        {!rows.length ? (
          <div className="fr-nothing">
            there doesn’t seem to be anything here
            <br />
            <a href={href('submit', sub)}>submit the first post</a>
          </div>
        ) : (
          rows.slice(offset, offset + 25).map(listing)
        )}
        {offset > 0 && (
          <button
            className="fr-btn"
            onClick={() => {
              move(offset - 25);
              box.current.scrollTop = 0;
            }}
          >
            ‹ prev
          </button>
        )}
        {rows.length > offset + 25 && (
          <button
            className="fr-btn"
            onClick={() => {
              move(offset + 25);
              box.current.scrollTop = 0;
            }}
          >
            next ›
          </button>
        )}
      </>
    );
  }
  const feed = [
    'home',
    'all',
    'r',
    'search',
    'saved',
    'user',
    'reports',
    'upvoted',
    'downvoted',
    'hidden',
    'replied',
  ].includes(page);
  return (
    <div className="fir" ref={box}>
      <div className="fr-strip">
        <a href={href('communities')}>MY COMMUNITIES ▼</a> | <a href={href()}>HOME</a> - <a href={href('all')}>ALL</a> -{' '}
        <button
          onClick={() => {
            const list = rooms.filter((c) => c.name !== sub && c.name !== 'lounge');
            if (list.length) jump('r', list[Math.floor(Math.random() * list.length)].name);
          }}
        >
          RANDOM
        </button>{' '}
        |{' '}
        {rooms.map((c) => (
          <a key={c.name} href={href('r', c.name)}>
            {c.name}
          </a>
        ))}
      </div>
      <div className="fr-head">
        <a className="fr-logo" href={href()}>
          <Mascot />
          <span>
            Forums <i>In</i> Received
          </span>
        </a>
        {room && (
          <a className="fr-roomname" href={href('r', sub)}>
            r/{sub}
          </a>
        )}
        <div className="fr-tabs">
          {feed ? (
            ['hot', 'new', 'controversial', 'top'].map((s) => (
              <button
                key={s}
                aria-pressed={s === sort}
                onClick={() => {
                  order(s);
                  move(0);
                }}
              >
                {s}
              </button>
            ))
          ) : (
            <a className="fr-tab" href={location.hash}>
              {thread ? 'comments' : page}
            </a>
          )}
        </div>
        <div className="fr-identity">
          <a href={href('user', user)}>{user}</a> ({m?.karma || 0}) |{' '}
          <a href={href('inbox')} aria-label="forum inbox" className={m?.unread ? 'fr-orange' : ''}>
            ✉ {m?.unread || ''}
          </a>{' '}
          | <a href={href('saved')}>saved</a> |{' '}
          <a href={href('gold')}>
            <Medal /> gold
          </a>
        </div>
      </div>
      {back && (
        <button className="fr-back" onClick={back}>
          ← back to chat
        </button>
      )}
      <button className="fr-mobile" onClick={() => more(!showSide)}>
        {showSide ? 'hide sidebar ▲' : 'search · submit · community ▼'}
      </button>
      <div className="fr-layout">
        <aside className={showSide ? 'fr-visible' : ''}>
          <form className="fr-search" onSubmit={(e) => jump('search', fields(e).q)}>
            <input
              name="q"
              type="search"
              required
              maxLength="100"
              placeholder="search forums"
              aria-label="search forums"
            />
            <button aria-label="search">
              <Icon name="search" />
            </button>
          </form>
          <a className="fr-submit" href={href('link', sub)}>
            Submit a new link
          </a>
          <a className="fr-submit" href={href('submit', sub)}>
            Submit a new text post
          </a>
          {room && (
            <div className="fr-info">
              <h2>r/{room.name}</h2>
              {(gold || sub !== 'lounge') && (
                <button
                  className={'fr-join ' + (joined ? 'fr-leave' : '')}
                  disabled={busy}
                  onClick={() => act('subscribe', { sub })}
                >
                  {joined ? 'unsubscribe' : '+ subscribe'}
                </button>
              )}{' '}
              {room.count} subscribers
              <Prose body={room.about} />
              <small>created by {room.owner}</small>
              {room.owner === user && (
                <details key={room.name}>
                  <summary>community settings</summary>
                  <form
                    className="fr-mini"
                    onSubmit={(e) => act('about', { ...fields(e), sub }, () => say('Community updated.'))}
                  >
                    <textarea
                      aria-label="Description and rules"
                      required
                      name="about"
                      maxLength="1200"
                      rows="6"
                      defaultValue={room.about}
                    />
                    <button className="fr-btn" disabled={busy}>
                      update sidebar
                    </button>
                  </form>
                </details>
              )}
            </div>
          )}
          <div className="fr-box">
            <h3>
              <Medal /> received gold
            </h3>
            <p>{gold ? 'Your monocle is waiting in r/lounge.' : 'Give someone 30 days of internet prestige.'}</p>
            <div className="fr-meter">
              <span style={{ width: Math.min(100, (m?.creddits || 0) * 10) + '%' }} />
            </div>
            <p>
              <b>{m?.creddits || 0} creddits</b> · 0 seconds of server time paid for
            </p>
            <a href={href('gold')}>get gold · simulated checkout</a>
          </div>
          <a className="fr-submit" href={href('create')}>
            Create your own community
          </a>
          <div className="fr-info">
            <h3>MY COMMUNITIES</h3>
            {m?.subscriptions.map((name) => (
              <div key={name}>
                <a href={href('r', name)}>r/{name}</a>
              </div>
            ))}
            <a href={href('communities')}>browse all communities »</a>
          </div>
          <div className="fr-info">
            <h3>YOUR ACCOUNT</h3>
            <a href={href('user', user)}>submitted</a> · <a href={href('replied')}>participated</a> ·{' '}
            <a href={href('hidden')}>hidden</a> · <button onClick={() => act('read')}>refresh</button>
          </div>
          <div className="fr-info">
            <a href={href('upvoted')}>upvoted</a> · <a href={href('downvoted')}>downvoted</a>
            {rooms.some((c) => c.owner === user) && (
              <>
                {' '}
                · <a href={href('reports')}>mod reports</a>
              </>
            )}
          </div>
          <div className="fr-credits">
            Inspired by{' '}
            <a href="https://github.com/reddit-archive/reddit" target="_blank" rel="noreferrer">
              the archived reddit source
            </a>
            .<br />
            Same Received account. Different decade.
          </div>
        </aside>
        <main>{content()}</main>
      </div>
      {(error || notice) && (
        <button
          role="alert"
          className="fr-alert"
          onClick={() => {
            err('');
            say('');
          }}
        >
          {error || notice} ×
        </button>
      )}
    </div>
  );
}
