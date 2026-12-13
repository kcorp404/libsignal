# Signal Desktop renderer port

This directory contains selected files from [Signal Desktop at 9ba3cfac](https://github.com/signalapp/Signal-Desktop/tree/9ba3cfacff19d30252eb1e6006315ab8040180f2), copyright Signal Messenger, LLC, AGPL-3.0-only. Relative paths match upstream.

The browser build compiles the React components in ts/components, including registration step primitives, NavTabs, NavSidebar, SearchInput, BaseConversationListItem, TimelineDateHeader, MessageTimestamp and CallingButton. It compiles the SCSS with Sass and inlines the matching Desktop SVGs. The sidebar range attributes use the current width for accessibility. The conversation rows in _rows.scss and unread badge calculation are extracts from _modules.scss and countUnreadStats.std.ts. The width utility omits the upstream debug assertion.

The build redirects a small set of imports to ../browser.jsx. These include native drag regions, date formatting, avatars, tooltips, icon buttons and localization. Type-only imports are erased by esbuild. See ../shell.jsx for the registration and conversation header adaptations. The browser client does not run Electron's main process, preload bridge, SQL subsystem, account manager or native RingRTC bindings. See ../README.md for network and implementation differences.
