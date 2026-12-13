import type { IncomingMessage, ServerResponse } from 'node:http';
import { sendNodeApiResult } from '../server/handlers.ts';

export default function handler(_req: IncomingMessage, res: ServerResponse) {
  sendNodeApiResult(res, { status: 200, json: { ok: true } });
}
