import 'dotenv/config';
import express from 'express';
import path from 'path';
import { initSchema } from './suchak/backend/node/db.ts';
import { seedIfEmpty } from './suchak/backend/node/seed.ts';
import { apiRouter } from './suchak/backend/node/routes.ts';

async function startServer() {
  initSchema();
  seedIfEmpty();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  app.use('/api', apiRouter);

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`SUCHAK server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SUCHAK server:', err);
  process.exit(1);
});
