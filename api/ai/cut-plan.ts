import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleCutPlan, readNodeJsonBody, sendNodeApiResult } from '../../server/handlers.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') {
    sendNodeApiResult(res, { status: 405, json: { error: 'Method not allowed.' } });
    return;
  }
  const body = await readNodeJsonBody(req);
  const result = await handleCutPlan(body);
  sendNodeApiResult(res, result);
}
