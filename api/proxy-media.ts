import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleProxyMedia, sendNodeApiResult } from '../server/handlers.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET') {
    sendNodeApiResult(res, { status: 405, json: { error: 'Method not allowed.' } });
    return;
  }
  const urlObj = new URL(req.url || '/', 'http://localhost');
  const rawUrl = urlObj.searchParams.get('url') || '';
  const result = await handleProxyMedia(rawUrl);
  sendNodeApiResult(res, result);
}
