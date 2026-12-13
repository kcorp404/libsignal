// SPDX-License-Identifier: AGPL-3.0-only
// Adapts Signal Desktop registration and conversation header for the browser.
// Copyright 2021-2026 Signal Messenger, LLC
import React, { useState, useEffect, useRef } from 'react';
import { NavTabs } from './desktop/ts/components/NavTabs.dom.tsx';
import { NavSidebar, NavSidebarSearchHeader, NavSidebarEmpty } from './desktop/ts/components/NavSidebar.dom.tsx';
import { BaseConversationListItem } from './desktop/ts/components/conversationList/BaseConversationListItem.dom.tsx';
import { SearchInput } from './desktop/ts/components/SearchInput.dom.tsx';
import { TimelineDateHeader } from './desktop/ts/components/conversation/TimelineDateHeader.dom.tsx';
import { MessageTimestamp } from './desktop/ts/components/conversation/MessageTimestamp.dom.tsx';
import {
  Container,
  InputContainer,
  Title,
  Description,
  Buttons,
  TopMatter,
} from './desktop/ts/components/standaloneRegistration/util/StepComponents.dom.tsx';
import { AxoIconButton, Avatar, Btn, Icon, i18n } from './browser.jsx';
export {
  NavSidebarEmpty,
  NavSidebarSearchHeader,
  SearchInput,
  MessageTimestamp,
  TimelineDateHeader,
  BaseConversationListItem,
};
export function Setup({ name, heading, subtitle, children, back, actions, footer, help }) {
  return (
    <div className="setup">
      <div className="StandaloneRegistration--SignalLogo">
        <img width="34" src="/mark.svg" alt="" />
        {name}
      </div>
      <Container className="registration">
        <TopMatter i18n={i18n} onBackClick={back} rightContent={help} />
        <div className="intro">
          <Title text={heading} />
          <Description>{subtitle}</Description>
        </div>
        <InputContainer className="inputs">{children}</InputContainer>
        {actions && <Buttons leftSideContent={actions[0]}>{actions[1]}</Buttons>}
      </Container>
      <footer>{footer}</footer>
    </div>
  );
}
export function Desktop({ forums, tab, setTab, counts = {}, title, actions, side, children, reading, back }) {
  const [hidden, toggle] = useState(false),
    [width, widthChange] = useState(335);
  const props = {
    i18n,
    navTabsCollapsed: tab === 'Forums' ? false : hidden,
    onToggleNavTabsCollapse: tab === 'Forums' ? () => setTab('Chats') : toggle,
    hasPendingUpdate: false,
    hasFailedStorySends: false,
  };
  const panel = () => (
    <>
      <NavSidebar
        {...props}
        renderToastManager={() => null}
        title={title || tab}
        actions={actions}
        preferredLeftPaneWidth={width}
        savePreferredLeftPaneWidth={widthChange}
        requiresFullWidth={true}
        otherTabsUnreadCount={0}
        onBack={back}
      >
        {side}
      </NavSidebar>
      <section className="view">{children}</section>
    </>
  );
  return (
    <div className={'desktop ' + (reading ? 'reading' : '')}>
      <NavTabs
        {...props}
        selectedNavTab={tab}
        onChangeLocation={(v) => setTab(v.tab)}
        renderForumsTab={() => forums}
        renderChatsTab={tab === 'Chats' ? panel : () => null}
        renderCallsTab={tab === 'Calls' ? panel : () => null}
        renderStoriesTab={tab === 'Stories' ? panel : () => null}
        renderSettingsTab={tab === 'Settings' ? panel : () => null}
        storiesEnabled
        unreadConversationsStats={{ unreadCount: counts.chats || 0, readChatsMarkedUnreadCount: 0 }}
        unreadCallsCount={counts.calls || 0}
        unreadStoriesCount={counts.stories || 0}
      />
    </div>
  );
}
export function Row({ id, name, time, text, selected, count, onClick, group, self }) {
  return (
    <BaseConversationListItem
      id={id}
      i18n={i18n}
      buttonAriaLabel={name}
      isSelected={selected}
      headerName={name}
      title={name}
      conversationType={group ? 'group' : 'direct'}
      isNoteToSelf={self}
      messageText={text}
      unreadCount={count}
      headerDate={time || undefined}
      onClick={onClick}
    />
  );
}
export function Header({ name, sub, back, info, call, children, group }) {
  return (
    <header className="module-ConversationHeader">
      <Btn label="Back" symbol="arrow-left" onClick={back} id="back" />
      <button className="module-ConversationHeader__header module-ConversationHeader__header--clickable" onClick={info}>
        <span className="module-ConversationHeader__header__avatar">
          <Avatar size={36} title={name} conversationType={group ? 'group' : 'direct'} />
        </span>
        <div className="module-ConversationHeader__header__info">
          <div className="module-ConversationHeader__header__info__title">{name}</div>
          {sub && <div className="module-ConversationHeader__header__info__subtitle">{sub}</div>}
        </div>
      </button>
      {call && (
        <>
          <AxoIconButton.Root
            symbol="videocamera"
            onClick={() => call(true)}
            label={i18n('icu:makeOutgoingVideoCall')}
          />
          <AxoIconButton.Root symbol="phone" onClick={() => call(false)} label={i18n('icu:makeOutgoingCall')} />
        </>
      )}
      {children}
    </header>
  );
}
export function Dialog({ name, close, children }) {
  const ref = useRef();
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={close}>
      <header>
        <h2>{name}</h2>
        <Btn label="Close" symbol="x" onClick={close} />
      </header>
      {children}
    </dialog>
  );
}
export function TextComposer({ send, extra, voice, placeholder = 'Message', focusKey, disabled }) {
  const [text, setText] = useState(''),
    [busy, setBusy] = useState(false),
    [emoji, setEmoji] = useState(false);
  const ref = useRef();
  useEffect(() => {
    ref.current.focus();
  }, [focusKey]);
  async function submit(e) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await send(text.trim());
      setText('');
      setEmoji(false);
      ref.current.focus();
    } catch (e) {
      window.dispatchEvent(new CustomEvent('errorToast', { detail: e.message }));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="composer" onSubmit={submit}>
      {emoji && (
        <div className="emoji">
          {[...'😀🙂😂🥹😍😮😭😡🥳😆🤔😅😉😘😎😴👌👍👎👏🙏💪🔥💯🎉❤️⭐🐾🌈']
            .filter((x) => x !== '️')
            .map((x) => (
              <button
                type="button"
                key={x}
                onClick={() => {
                  setText((t) => t + x);
                  setEmoji(false);
                  ref.current.focus();
                }}
              >
                {x}
              </button>
            ))}
        </div>
      )}
      {extra}
      <div className="textinput">
        <textarea
          ref={ref}
          rows="1"
          id="body"
          aria-label="Message"
          maxLength={3500}
          placeholder={placeholder}
          value={text}
          disabled={busy || disabled}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form.requestSubmit();
            }
          }}
        />
        <Btn symbol="smile" label="Emoji" onClick={() => setEmoji(!emoji)} />
      </div>
      {!text.trim() && voice ? (
        voice
      ) : (
        <button type="submit" className="round accent" aria-label="Send" disabled={busy || !text.trim()}>
          <Icon name="send" />
        </button>
      )}
    </form>
  );
}
export function Timeline({ messages, render }) {
  const ref = useRef(),
    last = messages.at(-1);
  useEffect(() => {
    const el = ref.current;
    el.scrollTop = el.scrollHeight;
  }, [last?.id]);
  return (
    <div className="timeline" ref={ref}>
      {messages.map((m, i) => (
        <React.Fragment key={m.id}>
          {(!i || new Date(m.time).toDateString() !== new Date(messages[i - 1].time).toDateString()) && (
            <TimelineDateHeader i18n={i18n} timestamp={m.time} />
          )}
          {render(m)}
        </React.Fragment>
      ))}
    </div>
  );
}

export { NavSidebar };
