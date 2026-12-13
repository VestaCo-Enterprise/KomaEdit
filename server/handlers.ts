import { GoogleGenAI, Type } from '@google/genai';
import dns from 'node:dns/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import net from 'node:net';
import path from 'node:path';

const MAX_MEDIA_BYTES = 80 * 1024 * 1024; // 80 MB safety limit
const FETCH_TIMEOUT_MS = 15000;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured in Settings > Secrets (or deployment Environment Variables).',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function parseGeminiJson(rawText: string | undefined): unknown {
  const trimmed = (rawText || '{}').trim();
  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned || '{}');
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0) return true;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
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
  return (
    (ct === 'application/octet-stream' || ct === 'binary/octet-stream' || ct === '') &&
    allowedExt.some((ext) => lowerPath.endsWith(ext))
  );
}

export interface ApiResult {
  status: number;
  json?: unknown;
  buffer?: Buffer;
  headers?: Record<string, string>;
}

export async function handleCutPlan(body: Record<string, unknown>): Promise<ApiResult> {
  try {
    const ai = getGeminiClient();
    const projectName = String(body?.projectName || 'AMV Edit').slice(0, 100);
    const bpm = Number(body?.bpm) || 128;
    const durationSec = Math.max(5, Math.min(600, Number(body?.durationSec) || 30));
    const stylePrompt = String(body?.stylePrompt || 'High-energy sakuga beat-sync').slice(0, 300);
    const mediaNames = Array.isArray(body?.mediaNames)
      ? body.mediaNames.slice(0, 20).map((s: unknown) => String(s).slice(0, 80))
      : [];

    const prompt = [
      `Design an AMV (Anime Music Video) editing blueprint for "${projectName}".`,
      `Tempo: ${bpm} BPM. Duration: ${durationSec}s. Style goal: ${stylePrompt}.`,
      mediaNames.length > 0 ? `Imported media clips: ${mediaNames.join(', ')}.` : '',
      'Return realistic timestamps aligned with the tempo, a recommended LUT id (one of: makoto-sky, cyberpunk-neon, retro-ova, crimson-noir, sakura-pastel, golden-hour), punchy opening title text, and 5-8 beat-synced cut/transition cues.',
    ]
      .filter(Boolean)
      .join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are an experienced AMV editor and motion director. Output concise, practical timeline cues.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            recommendedLut: { type: Type.STRING },
            titleSuggestion: { type: Type.STRING },
            suggestedCuts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  timeSec: { type: Type.NUMBER },
                  label: { type: Type.STRING },
                  beatTransition: { type: Type.STRING },
                  fxNote: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    });

    return { status: 200, json: parseGeminiJson(response.text) };
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'AI cut plan request failed.';
    return { status: msg.includes('GEMINI_API_KEY') ? 503 : 500, json: { error: msg } };
  }
}

export async function handleAnalyzeFrame(body: Record<string, unknown>): Promise<ApiResult> {
  try {
    const ai = getGeminiClient();
    const imageBase64 = typeof body?.imageBase64 === 'string' ? body.imageBase64 : '';
    const mimeType = typeof body?.mimeType === 'string' ? body.mimeType : 'image/jpeg';
    const userPrompt = String(
      body?.prompt || 'Analyze this anime frame for AMV color grading, FX, and title copy.',
    ).slice(0, 300);

    if (!imageBase64 || imageBase64.length > 6_000_000) {
      return {
        status: 400,
        json: { error: 'Valid frame image payload (under 4MB) is required.' },
      };
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          { inlineData: { mimeType, data: imageBase64 } },
          {
            text: `${userPrompt}\nChoose recommendedLut from: makoto-sky, cyberpunk-neon, retro-ova, crimson-noir, sakura-pastel, golden-hour. Suggest 0-100 intensities for glow, speedLines, glitch, vignette, and a short title/SFX text.`,
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            moodSummary: { type: Type.STRING },
            recommendedLut: { type: Type.STRING },
            glow: { type: Type.NUMBER },
            speedLines: { type: Type.NUMBER },
            glitch: { type: Type.NUMBER },
            vignette: { type: Type.NUMBER },
            suggestedTitle: { type: Type.STRING },
            suggestedSfx: { type: Type.STRING },
          },
        },
      },
    });

    return { status: 200, json: parseGeminiJson(response.text) };
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'AI frame analysis failed.';
    return { status: msg.includes('GEMINI_API_KEY') ? 503 : 500, json: { error: msg } };
  }
}

export async function handleAiChat(body: Record<string, unknown>): Promise<ApiResult> {
  try {
    const ai = getGeminiClient();
    const rawMessages = Array.isArray(body?.messages) ? body.messages.slice(-10) : [];
    if (rawMessages.length === 0) {
      return { status: 400, json: { error: 'At least one chat message is required.' } };
    }

    const editingContext = body?.editingContext
      ? JSON.stringify(body.editingContext).slice(0, 12_000)
      : '{}';
    const frameImageBase64 =
      typeof body?.frameImageBase64 === 'string' && body.frameImageBase64.length <= 6_000_000
        ? body.frameImageBase64
        : '';
    const frameMimeType =
      typeof body?.frameMimeType === 'string' ? body.frameMimeType : 'image/jpeg';

    const contents = rawMessages.map((msg: { role?: unknown; text?: unknown }, idx: number) => {
      const role = msg?.role === 'model' ? 'model' : 'user';
      const text = String(msg?.text || '').slice(0, 2000);
      const isLastUser = idx === rawMessages.length - 1 && role === 'user';

      if (isLastUser) {
        const parts: Array<
          { text: string } | { inlineData: { mimeType: string; data: string } }
        > = [];
        if (frameImageBase64) {
          parts.push({ inlineData: { mimeType: frameMimeType, data: frameImageBase64 } });
        }
        parts.push({
          text: `Live Editing State & Process Log:\n${editingContext}\n\nEditor Question:\n${text}`,
        });
        return { role, parts };
      }

      return { role, parts: [{ text }] };
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents,
      config: {
        systemInstruction:
          'You are KomaEdit AI Edit Coach, a concise, practical AMV video editing assistant working side-by-side with the editor. Analyze their timeline structure, BPM beat alignment, clip durations, gaps, LUT/FX choices, active tool, and recent editing workflow actions. Give direct, actionable advice referencing exact timestamps and clips from their live context. Also populate suggestedTimestamps (0-4 relevant jump points) when specific timeline spots are discussed.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: { type: Type.STRING },
            suggestedTimestamps: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  timeSec: { type: Type.NUMBER },
                  label: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    });

    return { status: 200, json: parseGeminiJson(response.text) };
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'AI edit chat failed.';
    return { status: msg.includes('GEMINI_API_KEY') ? 503 : 500, json: { error: msg } };
  }
}

export async function handleProbeMedia(body: Record<string, unknown>): Promise<ApiResult> {
  const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
  if (!rawUrl) {
    return { status: 400, json: { error: 'Media URL is required.' } };
  }

  try {
    const { response, finalUrl } = await fetchWithSafeRedirects(rawUrl, 'HEAD');
    if (!response.ok) {
      return { status: 400, json: { error: `Remote server returned HTTP ${response.status}.` } };
    }

    const contentType = response.headers.get('content-type') || '';
    const contentLength = Number(response.headers.get('content-length') || '0');
    if (contentLength > MAX_MEDIA_BYTES) {
      return { status: 413, json: { error: 'Remote media exceeds 80 MB import limit.' } };
    }

    if (!isAllowedMediaContentType(contentType, finalUrl.pathname)) {
      return {
        status: 415,
        json: {
          error: `Unsupported media content-type (${contentType || 'unknown'}). Provide a direct video, audio, or image link.`,
        },
      };
    }

    const basename = path.basename(finalUrl.pathname) || 'imported_media';
    return {
      status: 200,
      json: {
        filename: decodeURIComponent(basename),
        contentType,
        contentLength: Number.isFinite(contentLength) ? contentLength : 0,
      },
    };
  } catch (error) {
    return {
      status: 400,
      json: {
        error: error instanceof Error ? error.message : 'Failed to probe remote URL.',
      },
    };
  }
}

export async function handleProxyMedia(rawUrl: string): Promise<ApiResult> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { status: 400, json: { error: 'Query parameter "url" is required.' } };
  }

  try {
    const { response, finalUrl } = await fetchWithSafeRedirects(trimmed, 'GET');
    if (!response.ok) {
      return { status: 400, json: { error: `Remote server returned HTTP ${response.status}.` } };
    }

    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    if (!isAllowedMediaContentType(contentType, finalUrl.pathname)) {
      return {
        status: 415,
        json: {
          error: `Unsupported media content-type (${contentType}). Provide a direct MP4, WebM, MKV, MP3, WAV, FLAC, PNG, or JPG link.`,
        },
      };
    }

    const declaredLength = Number(response.headers.get('content-length') || '0');
    if (declaredLength > MAX_MEDIA_BYTES) {
      return { status: 413, json: { error: 'Remote media exceeds 80 MB import limit.' } };
    }

    if (!response.body) {
      return { status: 502, json: { error: 'Remote response contained no media body.' } };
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
          return { status: 413, json: { error: 'Remote media stream exceeded 80 MB import limit.' } };
        }
        chunks.push(value);
      }
    }

    const buffer = Buffer.concat(chunks);
    const basename = decodeURIComponent(path.basename(finalUrl.pathname) || 'remote_clip');
    return {
      status: 200,
      buffer,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(buffer.byteLength),
        'X-Media-Filename': basename.replace(/[\r\n"]/g, ''),
        'Cache-Control': 'no-store',
      },
    };
  } catch (error) {
    return {
      status: 400,
      json: {
        error: error instanceof Error ? error.message : 'Failed to fetch media from URL.',
      },
    };
  }
}

export async function readNodeJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const preParsed = (req as IncomingMessage & { body?: unknown }).body;
  if (preParsed && typeof preParsed === 'object' && !Buffer.isBuffer(preParsed)) {
    return preParsed as Record<string, unknown>;
  }
  if (typeof preParsed === 'string') {
    try {
      return JSON.parse(preParsed) as Record<string, unknown>;
    } catch {
      return {};
    }
  }

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > 8 * 1024 * 1024) {
      throw new Error('Request payload too large.');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function sendNodeApiResult(res: ServerResponse, result: ApiResult): void {
  if (result.buffer) {
    res.statusCode = result.status;
    for (const [k, v] of Object.entries(result.headers || {})) {
      res.setHeader(k, v);
    }
    res.end(result.buffer);
    return;
  }
  res.statusCode = result.status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(result.json ?? {}));
}
