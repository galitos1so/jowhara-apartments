import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import express, { type Request, type Response, type NextFunction } from 'express';
import { getDb } from './db.js';
import { seedIfEmpty } from './seed.js';
import { publicRouter } from './routes/public.js';
import { portalRouter } from './routes/portal.js';
import { adminRouter } from './routes/admin.js';

export function createApp() {
  getDb();
  seedIfEmpty();

  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.use('/api/public', publicRouter);
  app.use('/api/portal', portalRouter);
  app.use('/api/admin', adminRouter);

  const distDir = path.join(process.cwd(), 'dist');
  const publicDir = path.join(process.cwd(), 'public');

  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
  } else if (fs.existsSync(publicDir)) {
    app.use(express.static(publicDir));
  }

  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
        return;
      }
    }
    next();
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Server Error]', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  });

  return app;
}

const isMainModule =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  const port = Number(process.env.PORT || 3001);
  const app = createApp();
  app.listen(port, () => {
    console.log(`Jowhara Apartments Property & Hospitality API running on http://localhost:${port}`);
  });
}
