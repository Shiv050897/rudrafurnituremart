import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const BLOCKED_PREFIXES = [
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/metadata.json',
  '/_headers',
  '/node_modules',
  '/supabase',
  '/README.md',
];

app.use((req, res, next) => {
  const reqPath = req.path || '/';
  if (
    reqPath.split('/').some((seg) => seg.startsWith('.') && seg !== '') ||
    BLOCKED_PREFIXES.some((prefix) => reqPath === prefix || reqPath.startsWith(`${prefix}/`))
  ) {
    return res.status(404).send('Not found');
  }

  if (reqPath.endsWith('.webmanifest')) {
    res.setHeader('Content-Type', 'application/manifest+json');
  }
  if (reqPath === '/app/sw.js') {
    res.setHeader('Service-Worker-Allowed', '/app/');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  } else if (reqPath === '/sw.js') {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  } else if (reqPath === '/' || reqPath.endsWith('.html')) {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  } else if (reqPath.endsWith('.js') || reqPath.endsWith('.css')) {
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  }

  next();
});

app.use(
  express.static(__dirname, {
    extensions: ['html'],
    index: 'index.html',
  })
);

app.listen(PORT, HOST, () => {
  console.log(`Rudra Furniture Mart server listening on http://${HOST}:${PORT}`);
});
