import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp, isBlockedPath } from './server.js';

function startTestServer() {
  return new Promise((resolve) => {
    const server = http.createServer(createApp());
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test('isBlockedPath blocks sensitive and hidden files while allowing public assets', () => {
  assert.equal(isBlockedPath('/server.js'), true);
  assert.equal(isBlockedPath('/package.json'), true);
  assert.equal(isBlockedPath('/Code.gs'), true);
  assert.equal(isBlockedPath('/.antislop-pixel/DESIGN.md'), true);
  assert.equal(isBlockedPath('/node_modules/express/package.json'), true);
  assert.equal(isBlockedPath('/index.html'), false);
  assert.equal(isBlockedPath('/manifest.json'), false);
  assert.equal(isBlockedPath('/sw.js'), false);
  assert.equal(isBlockedPath('/assets/kop-surat.jpeg'), false);
});

test('Express server serves index.html, PWA assets, and blocks internal files', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const home = await fetch(`${baseUrl}/`);
    assert.equal(home.status, 200);
    const html = await home.text();
    assert.match(html, /Portal Persuratan & BA Subdit 5 - 2026/);

    const manifest = await fetch(`${baseUrl}/manifest.json`);
    assert.equal(manifest.status, 200);
    const manifestJson = await manifest.json();
    assert.equal(manifestJson.short_name, 'Persuratan');
    assert.ok(manifestJson.icons.every((ic) => ic.src === './assets/icon-192.jpg' && ic.type === 'image/jpeg'));

    const sw = await fetch(`${baseUrl}/sw.js`);
    assert.equal(sw.status, 200);
    assert.equal(sw.headers.get('cache-control'), 'no-cache');

    const img = await fetch(`${baseUrl}/assets/kop-surat.jpeg`);
    assert.equal(img.status, 200);

    const logo = await fetch(`${baseUrl}/assets/icon-192.jpg`);
    assert.equal(logo.status, 200);
    assert.match(logo.headers.get('content-type') || '', /image\/jpeg/);

    const blockedServer = await fetch(`${baseUrl}/server.js`);
    assert.equal(blockedServer.status, 404);

    const blockedGas = await fetch(`${baseUrl}/Code.gs`);
    assert.equal(blockedGas.status, 404);

    const blockedPkg = await fetch(`${baseUrl}/package.json`);
    assert.equal(blockedPkg.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
