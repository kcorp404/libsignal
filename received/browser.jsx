// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import cls from 'classnames';
export const tw = cls,
  MINUTE = 60000;
export const AxoTooltip = { Root: ({ children, label }) => React.cloneElement(children, { title: label }) };
export const AxoDragRegion = { Root: React.Fragment };
export function Icon({ name }) {
  return <span className="icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] || '' }} />;
}
export function Btn({ label, symbol, ...props }) {
  return (
    <button type="button" aria-label={label} title={label} className="round" {...props}>
      <Icon name={symbol} />
    </button>
  );
}
export const AxoIconButton = {
  Root: ({ symbol, onClick, label, disabled }) => (
    <Btn
      label={label}
      symbol={{ videocamera: 'video', 'chevron-[start]': 'chevron-left' }[symbol] || symbol}
      onClick={onClick}
      disabled={disabled}
    />
  ),
};
export const AvatarSize = { FORTY_EIGHT: 48 };
export function Avatar({ title = '', conversationType, noteToSelf, size = 48 }) {
  return (
    <span className={'avatar s' + size + ' c' + ((title.charCodeAt(1) || 0) % 6)}>
      {noteToSelf ? (
        <Icon name="note" />
      ) : conversationType === 'group' ? (
        <Icon name="users" />
      ) : (
        title.replace(/^@/, '').slice(0, 1).toUpperCase()
      )}
    </span>
  );
}
export function Time({ timestamp, dateOnly, ...props }) {
  return <time dateTime={new Date(timestamp).toISOString()} {...props} />;
}
export const Spinner = () => <span>…</span>;
export const useNowThatUpdatesEveryMinute = () => Date.now();
export const formatTime = (_, t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const formatDate = (_, t) =>
  new Date(t).toDateString() === new Date().toDateString()
    ? 'Today'
    : new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
export const formatDateTimeShort = (_, t) =>
  formatDate(_, t) === 'Today'
    ? formatTime(_, t)
    : new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
const labels = {
  search: 'Search',
  cancel: 'Clear',
  'StandaloneRegistration--back': 'Back',
  NavSidebar__BackButtonLabel: 'Back',
  NavTabsToggle__showTabs: 'Show tabs',
  NavTabsToggle__hideTabs: 'Hide tabs',
  makeOutgoingCall: 'Voice call',
  makeOutgoingVideoCall: 'Video call',
  'audio-off': 'Mute',
  'audio-on': 'Unmute',
  'video-on': 'Turn camera on',
  'video-off': 'Turn camera off',
  'presenting-on': 'Share screen',
  'presenting-off': 'Stop sharing',
  minimize: 'Minimize',
  maximize: 'Maximize',
};
export const i18n = Object.assign(
  (k, p) =>
    k.includes('hangup')
      ? 'Hang up'
      : p?.title || labels[k.split('--').at(-1).replace('icu:', '')] || k.split('--').at(-1),
  { getLocaleDirection: () => 'ltr' }
);
