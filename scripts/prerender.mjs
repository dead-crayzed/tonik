import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { readFile, writeFile } from 'node:fs/promises';

// Ship only the anonymous home layout. No catalogue data, requests or account details at build time.
const vite = await createServer({
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { default: App } = await vite.ssrLoadModule('/apps/web/App.tsx');
  const shell = renderToString(createElement(App));
  const template = await readFile('dist/index.html', 'utf8');
  const root = '<div id="root"></div>';
  if (!template.includes(root) || !shell.includes('hero-heading') || shell.includes('data-msg='))
    throw new Error('Не удалось собрать главную страницу.');
  await writeFile(
    'dist/index.html',
    template.replace(root, () => '<div id="root">' + shell + '</div>'),
  );
} finally {
  await vite.close();
}
