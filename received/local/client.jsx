// SPDX-License-Identifier: AGPL-3.0-only
import React, { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Setup,
  Row,
  Header,
  Timeline,
  MessageTimestamp,
  TextComposer,
  SearchInput,
  NavSidebarSearchHeader,
  NavSidebar,
} from '../shell.jsx';
import { Btn, i18n } from '../browser.jsx';
const api = async (op, body = {}) => {
  const res = await fetch('/' + op, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Local': '1' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw Error('Request failed. Check that the device is linked and the recipient is on Signal.');
  return res.json();
};
function Local() {
  const [s, set] = useState({ status: 'Starting…' }),
    [id, choose] = useState(''),
    [text, query] = useState(''),
    [error, warn] = useState(''),
    [width, resize] = useState(340);
  async function refresh(op = 'state', data) {
    try {
      set(await api(op, data));
      warn('');
    } catch (e) {
      warn(e.message);
      if (op === 'send') throw e;
    }
  }
  useEffect(() => {
    refresh();
    const timer = setInterval(() => refresh(), 2500);
    return () => clearInterval(timer);
  }, []);
  if (!s.account)
    return (
      <Setup
        name="Received Local"
        heading="Link your Signal account"
        subtitle="Unofficial experiment on this computer. Open Signal on your phone, choose Linked devices and scan the code."
        footer="Local connection only · No Received account required"
      >
        {s.qr ? (
          <img src={s.qr} width="246" alt="Signal device linking QR code" />
        ) : (
          <button
            className="primary"
            disabled={s.linking || s.status.startsWith('Starting')}
            onClick={() => refresh('link')}
          >
            Generate QR code
          </button>
        )}
        <p>{error || s.status}</p>
        <small>
          Linking stores Signal device keys on this PC. Remove “Received Local” from Linked devices to revoke access.
        </small>
      </Setup>
    );
  const book = new Map(
    [...s.contacts, ...s.groups, { id: s.account, name: 'Note to Self' }].map((v) => [v.id, v.name])
  );
  for (const m of s.messages) if (!book.has(m.to)) book.set(m.to, m.to);
  const matches = [...book].filter(([n, name]) => (n + ' ' + name).toLowerCase().includes(text.toLowerCase()));
  const rows = s.messages.filter((m) => m.to === id);
  return (
    <div className={'desktop ' + (id ? 'reading' : '')}>
      <div className="NavTabs__Container">
        <div className="NavTabs__TabPanel">
          <NavSidebar
            title="Signal · Local"
            i18n={i18n}
            renderToastManager={() => null}
            preferredLeftPaneWidth={width}
            savePreferredLeftPaneWidth={resize}
            requiresFullWidth
            actions={<Btn symbol="users" label="Refresh contacts" onClick={() => refresh('refresh')} />}
          >
            <NavSidebarSearchHeader>
              <SearchInput
                i18n={i18n}
                value={text}
                onChange={(e) => query(e.target.value)}
                onClear={() => query('')}
                placeholder="Name or +country code and number"
              />
            </NavSidebarSearchHeader>
            <div className="module-conversation-list">
              {/^\+[1-9]\d{5,14}$/.test(text) && !book.has(text) && <Row name={text} onClick={() => choose(text)} />}
              {matches.map(([key, name]) => {
                const last = s.messages.filter((m) => m.to === key).at(-1);
                return (
                  <Row
                    key={key}
                    id={key}
                    name={name}
                    text={last?.body}
                    time={last?.time}
                    group={key.startsWith('group:')}
                    selected={id === key}
                    onClick={() => choose(key)}
                  />
                );
              })}
            </div>
            <div className="me">Linked locally</div>
          </NavSidebar>
          <section className="view">
            {id ? (
              <>
                <Header name={book.get(id) || id} back={() => choose('')} sub="Signal network" />
                <Timeline
                  messages={rows}
                  render={(m) => (
                    <div className={'line ' + (m.mine ? 'mine' : '')}>
                      <div className="bubble">
                        {m.body}
                        <span className="timestamp">
                          <MessageTimestamp timestamp={m.time} i18n={i18n} />
                        </span>
                      </div>
                    </div>
                  )}
                />
                {error && <p role="alert">{error}</p>}
                <TextComposer key={id} send={(body) => refresh('send', { to: id, body })} />
              </>
            ) : (
              <div className="blank">
                <h2>Received Local</h2>
                <p>New text messages will appear here. Previous history, media and calls are unavailable.</p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
createRoot(document.querySelector('#root')).render(<Local />);
