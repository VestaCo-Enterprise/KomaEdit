import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  handleAiChat,
  handleAnalyzeFrame,
  handleCutPlan,
  handleProbeMedia,
  handleProxyMedia,
} from './server/handlers.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/ai/cut-plan', async (req, res) => {
    const result = await handleCutPlan((req.body || {}) as Record<string, unknown>);
    res.status(result.status).json(result.json);
  });

  app.post('/api/ai/analyze-frame', async (req, res) => {
    const result = await handleAnalyzeFrame((req.body || {}) as Record<string, unknown>);
    res.status(result.status).json(result.json);
  });

  app.post('/api/ai/chat', async (req, res) => {
    const result = await handleAiChat((req.body || {}) as Record<string, unknown>);
    res.status(result.status).json(result.json);
  });

  app.post('/api/probe-media', async (req, res) => {
    const result = await handleProbeMedia((req.body || {}) as Record<string, unknown>);
    res.status(result.status).json(result.json);
  });

  app.get('/api/proxy-media', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const result = await handleProxyMedia(rawUrl);
    if (result.buffer) {
      for (const [k, v] of Object.entries(result.headers || {})) {
        res.setHeader(k, v);
      }
      res.status(result.status).send(result.buffer);
      return;
    }
    res.status(result.status).json(result.json);
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    app.use(express.static(path.resolve(__dirname, 'public')));
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`KomaEdit server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
