import express from 'express';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BLOCKED_FILES = new Set([
  '/server.js',
  '/server.test.mjs',
  '/package.json',
  '/package-lock.json',
  '/code.gs',
  '/metadata.json',
  '/readme.md',
]);

export function isBlockedPath(reqPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(reqPath);
  } catch {
    return true;
  }
  const normalized = path.posix.normalize(decoded).toLowerCase();
  if (normalized.split('/').some((seg) => seg.startsWith('.'))) {
    return true;
  }
  if (normalized.startsWith('/node_modules/') || normalized === '/node_modules') {
    return true;
  }
  return BLOCKED_FILES.has(normalized);
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    if (isBlockedPath(req.path)) {
      return res.status(404).type('text/plain').send('Not Found');
    }
    next();
  });

  app.use(
    express.static(__dirname, {
      dotfiles: 'deny',
      index: 'index.html',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('sw.js')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );

  app.use((req, res) => {
    if (req.method !== 'GET' || path.extname(req.path)) {
      return res.status(404).type('text/plain').send('Not Found');
    }
    res.sendFile(path.join(__dirname, 'index.html'));
  });

  return app;
}

const isMainModule =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = '0.0.0.0';
  const app = createApp();
  app.listen(PORT, HOST, () => {
    console.log(`Portal Persuratan Subdit 5 listening on http://${HOST}:${PORT}`);
  });
}
