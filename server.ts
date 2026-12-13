import express from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_MEDIA_BYTES = 80 * 1024 * 1024; // 80 MB safety limit
const FETCH_TIMEOUT_MS = 15000;

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')) {
      return true;
    }
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice(7);
      if (net.isIPv4(mapped)) return isPrivateIp(mapped);
    }
    return false;
  }

  return true;
}

async function validateSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS URLs are permitted.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs containing embedded credentials are not allowed.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Local and internal network hostnames are blocked.');
  }

  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error('Private or loopback IP addresses are blocked.');
    }
    return parsed;
  }

  let addresses: { address: string; family: number }[];
  try {
    addresses = await dns.lookup(hostname, { all: true });
  } catch {
    throw new Error('Unable to resolve target hostname.');
  }

  if (!addresses || addresses.length === 0) {
    throw new Error('Hostname did not resolve to any address.');
  }

  for (const entry of addresses) {
    if (isPrivateIp(entry.address)) {
      throw new Error('Target resolves to a restricted network address.');
    }
  }

  return parsed;
}

async function fetchWithSafeRedirects(
  initialUrl: string,
  method: 'GET' | 'HEAD',
  maxRedirects = 3,
): Promise<{ response: Response; finalUrl: URL }> {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const safeUrl = await validateSafePublicUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(safeUrl.toString(), {
        method,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'KomaEdit-MediaImporter/1.0',
          Accept: 'video/*,audio/*,image/*,application/octet-stream;q=0.8',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          throw new Error('Redirect response missing Location header.');
        }
        currentUrl = new URL(location, safeUrl).toString();
        continue;
      }

      return { response, finalUrl: safeUrl };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Too many redirects while fetching media URL.');
}

function isAllowedMediaContentType(contentType: string, pathname: string): boolean {
  const ct = contentType.toLowerCase().split(';')[0].trim();
  if (ct.startsWith('video/') || ct.startsWith('audio/') || ct.startsWith('image/')) {
    return true;
  }
  const lowerPath = pathname.toLowerCase();
  const allowedExt = [
    '.mp4', '.mkv', '.webm', '.mov', '.m4v',
    '.mp3', '.wav', '.flac', '.ogg', '.aac', '.m4a',
    '.png', '.jpg', '.jpeg', '.webp',
  ];
  return (ct === 'application/octet-stream' || ct === 'binary/octet-stream' || ct === '') &&
    allowedExt.some((ext) => lowerPath.endsWith(ext));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/probe-media', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Media URL is required.' });
      return;
    }

    try {
      const { response, finalUrl } = await fetchWithSafeRedirects(rawUrl, 'HEAD');
      if (!response.ok) {
        res.status(400).json({ error: `Remote server returned HTTP ${response.status}.` });
        return;
      }

      const contentType = response.headers.get('content-type') || '';
      const contentLength = Number(response.headers.get('content-length') || '0');
      if (contentLength > MAX_MEDIA_BYTES) {
        res.status(413).json({ error: 'Remote media exceeds 80 MB import limit.' });
        return;
      }

      if (!isAllowedMediaContentType(contentType, finalUrl.pathname)) {
        res.status(415).json({
          error: `Unsupported media content-type (${contentType || 'unknown'}). Provide a direct video, audio, or image link.`,
        });
        return;
      }

      const basename = path.basename(finalUrl.pathname) || 'imported_media';
      res.json({
        filename: decodeURIComponent(basename),
        contentType,
        contentLength: Number.isFinite(contentLength) ? contentLength : 0,
      });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Failed to probe remote URL.',
      });
    }
  });

  app.get('/api/proxy-media', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Query parameter "url" is required.' });
      return;
    }

    try {
      const { response, finalUrl } = await fetchWithSafeRedirects(rawUrl, 'GET');
      if (!response.ok) {
        res.status(400).json({ error: `Remote server returned HTTP ${response.status}.` });
        return;
      }

      const contentType = response.headers.get('content-type') || 'application/octet-stream';
      if (!isAllowedMediaContentType(contentType, finalUrl.pathname)) {
        res.status(415).json({
          error: `Unsupported media content-type (${contentType}). Provide a direct MP4, WebM, MKV, MP3, WAV, FLAC, PNG, or JPG link.`,
        });
        return;
      }

      const declaredLength = Number(response.headers.get('content-length') || '0');
      if (declaredLength > MAX_MEDIA_BYTES) {
        res.status(413).json({ error: 'Remote media exceeds 80 MB import limit.' });
        return;
      }

      if (!response.body) {
        res.status(502).json({ error: 'Remote response contained no media body.' });
        return;
      }

      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_MEDIA_BYTES) {
            await reader.cancel();
            res.status(413).json({ error: 'Remote media stream exceeded 80 MB import limit.' });
            return;
          }
          chunks.push(value);
        }
      }

      const buffer = Buffer.concat(chunks);
      const basename = decodeURIComponent(path.basename(finalUrl.pathname) || 'remote_clip');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', String(buffer.byteLength));
      res.setHeader('X-Media-Filename', basename.replace(/[\r\n"]/g, ''));
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Failed to fetch media from URL.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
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
