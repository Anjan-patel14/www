import { handleAdminPostItem } from '../../../server/handlers.js';
import {
  sendUnifiedResponse,
  toUnifiedRequest,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from '../../../server/vercelAdapter.js';

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  const unifiedReq = await toUnifiedRequest(req);
  const rawId = req.query?.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId || '';
  const unifiedRes = await handleAdminPostItem(unifiedReq, id);
  sendUnifiedResponse(res, unifiedRes);
}
