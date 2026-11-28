import { handleAdminPostsCollection } from '../../server/handlers';
import {
  sendUnifiedResponse,
  toUnifiedRequest,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from '../../server/vercelAdapter';

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  const unifiedReq = await toUnifiedRequest(req);
  const unifiedRes = await handleAdminPostsCollection(unifiedReq);
  sendUnifiedResponse(res, unifiedRes);
}
