import { getTokenFromStore } from '~/server/utils/CookieStore';
import { createWechatResolverFailure, resolveWechatArticleForKarakeep } from '~/server/utils/karakeep/wechat-resolver';

interface KarakeepWechatArticleRequestBody {
  url?: unknown;
}

export default defineEventHandler(async event => {
  let body: KarakeepWechatArticleRequestBody;
  try {
    body = await readBody<KarakeepWechatArticleRequestBody>(event);
  } catch (error) {
    setResponseStatus(event, 400);
    return createWechatResolverFailure(
      '',
      'INVALID_URL',
      error instanceof Error ? `Invalid JSON request body: ${error.message}` : 'Invalid JSON request body.',
      false
    );
  }

  const url = typeof body?.url === 'string' ? body.url.trim() : '';

  try {
    if (!url) {
      setResponseStatus(event, 400);
      return createWechatResolverFailure('', 'INVALID_URL', 'Request body must include a non-empty url string.', false);
    }

    const authKey = getRequestHeader(event, 'X-Auth-Key');
    if (!authKey) {
      setResponseStatus(event, 401);
      return createWechatResolverFailure(url, 'AUTH_MISSING', 'X-Auth-Key was not provided.', false);
    }

    const token = await getTokenFromStore(event);
    if (!token) {
      setResponseStatus(event, 401);
      return createWechatResolverFailure(
        url,
        'AUTH_EXPIRED',
        'X-Auth-Key is expired. Re-login to refresh the key.',
        false
      );
    }

    return await resolveWechatArticleForKarakeep({ url });
  } catch (error) {
    setResponseStatus(event, 500);
    return createWechatResolverFailure(
      '',
      'UPSTREAM_ERROR',
      error instanceof Error ? error.message : String(error),
      true
    );
  }
});
