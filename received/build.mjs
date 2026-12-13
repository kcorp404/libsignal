import { build } from 'esbuild';
import { readFileSync as read, writeFileSync as write, copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import * as sass from 'sass';
const icons = {};
for (const key of 'messages-square quote arrow-left chevron-left lock-keyhole key-round shield-check check copy log-out circle-help x loader-circle trash-2 circle-alert settings-2 pin pin-off archive archive-restore bell-off ban timer send mic plus smile search phone video edit more users paperclip square-pen file image download play pause reply forward pencil camera check-check message-square poll chart-no-axes-column bookmark sticky-note phone-incoming phone-outgoing phone-missed volume-2 contact user-round ellipsis-vertical moon monitor arrow-up circle-plus message-circle'.split(
  ' '
)) {
  const native = 'desktop/images/icons/v3/' + key + '/' + key + '.svg';
  const path = existsSync(native) ? native : 'node_modules/lucide-static/icons/' + key + '.svg';
  if (existsSync(path))
    icons[key] = read(path, 'utf8')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replaceAll('#000"', 'currentColor"');
}
icons.note = icons['sticky-note'];
icons.send = read('desktop/images/icons/v3/send/send-fill.svg', 'utf8').replaceAll('#000"', 'currentColor"');
const scss =
  ['NavSidebar', 'NavTabs', 'CallingButton', 'ConversationHeader', 'SearchInput']
    .map((k) => "@use 'components/" + k + "';")
    .join('\n') + "\n@use 'rows';";
const styles = sass.compileString(scss, {
  loadPaths: ['desktop/stylesheets'],
  style: 'compressed',
  logger: sass.Logger.silent,
}).css;
write(
  'public/style.css',
  styles.replace(
    /url\(["']?\.\.\/(images\/[^"')]+)["']?\)/g,
    (_, path) => 'url("data:image/svg+xml;base64,' + read('desktop/' + path).toString('base64') + '")'
  ) +
    '\n' +
    read('web.css', 'utf8') +
    '\n' +
    read('forums.css', 'utf8')
);
export async function bundle(entry, out) {
  await build({
    entryPoints: [entry],
    outfile: out,
    bundle: true,
    format: 'esm',
    jsx: 'automatic',
    minify: true,
    define: { ICONS: JSON.stringify(icons), 'process.env.NODE_ENV': '"production"' },
    plugins: [
      {
        name: 'desktop-web-adapters',
        setup(b) {
          b.onResolve(
            {
              filter:
                /^@signalapp\/axo\/|\/(Avatar.dom.tsx|Spinner.dom.tsx|Time.dom.tsx|formatTimestamp.dom.ts|durations\/index.std.ts|useNowThatUpdatesEveryMinute.std.ts)$/,
            },
            () => ({ path: resolve('browser.jsx') })
          );
        },
      },
    ],
  });
}
await bundle('client.jsx', 'public/app.js');
copyFileSync('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'public/font.woff2');
const deps = [
  '@fontsource-variable/inter',
  'lucide-static',
  '@noble/curves',
  '@noble/hashes',
  '@scure/bip39',
  'react',
  'react-dom',
  'react-aria',
  'react-aria-components',
  'classnames',
  'lodash',
  'uuid',
  'scheduler',
];
write(
  'public/credits.txt',
  'Received • AGPL-3.0-only\nhttps://github.com/kcorp404/libsignal/tree/codex/received/received\nSignal Desktop renderer components, styles and symbols © Signal Messenger, LLC\nhttps://github.com/signalapp/Signal-Desktop/tree/9ba3cfacff19d30252eb1e6006315ab8040180f2\n' +
    deps
      .map((d) => d + '\n' + read('node_modules/' + d + '/LICENSE' + (d === 'uuid' ? '.md' : ''), 'utf8'))
      .join('\n\n') +
    read('../LICENSE', 'utf8')
);

import { mkdirSync } from 'node:fs';
mkdirSync('local/static', { recursive: true });
await bundle('local/client.jsx', 'local/static/local.js');
for (const file of ['style.css', 'mark.svg', 'font.woff2', 'index.html'])
  copyFileSync('public/' + file, 'local/static/' + file);
