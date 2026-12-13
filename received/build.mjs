import { build } from 'esbuild';
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
const icons = {};
for (const key of 'arrow-right arrow-left lock-keyhole key-round shield-check user-round check copy log-out plus send circle-help code-xml x loader-circle search message-circle-plus finger-print fingerprint trash-2 circle-alert eye eye-off chevron-right radio settings-2'.split(
  ' '
)) {
  const path = 'node_modules/lucide-static/icons/' + key + '.svg';
  try {
    icons[key] = readFileSync(path, 'utf8')
      .replace(/<!--[\s\S]*?-->/, '')
      .replace('<svg', '<svg aria-hidden="true"');
  } catch {
    if (!key.includes('print')) throw Error(path);
  }
}
await build({
  entryPoints: ['app.mjs'],
  outfile: 'public/app.js',
  bundle: true,
  format: 'esm',
  minify: true,
  define: { ICONS: JSON.stringify(icons) },
});
copyFileSync('node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2', 'public/font.woff2');
const deps = ['@fontsource-variable/manrope', 'lucide-static', '@noble/curves', '@noble/hashes', '@scure/bip39'];
writeFileSync(
  'public/credits.txt',
  'Received • AGPL-3.0-only\nhttps://github.com/kcorp404/libsignal/tree/codex/received/received\n\n' +
    deps.map((d) => d + '\n' + readFileSync('node_modules/' + d + '/LICENSE', 'utf8')).join('\n\n') +
    readFileSync('../LICENSE', 'utf8')
);
