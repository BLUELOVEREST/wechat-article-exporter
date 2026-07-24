import { urlIsValidMpArticle } from '../../../shared/utils/index.ts';
import type { KarakeepWechatFailureReason, KarakeepWechatResponse } from '../../../types/karakeep';
import { normalizeWechatArticleForKarakeep } from './wechat-normalizer.ts';

type HtmlStatus = 'Success' | 'Deleted' | 'Exception' | 'Error';
type MaybePromise<T> = T | Promise<T>;

interface ResolveWechatArticleInput {
  url: string;
}

interface ResolveWechatArticleDependencies {
  fetchHtml?: (url: string) => Promise<string>;
  validateHtml?: (html: string) => MaybePromise<[HtmlStatus, string | null]>;
  parseCgiData?: (html: string) => Promise<Record<string, any> | null>;
  normalizeHtml?: (html: string) => MaybePromise<string>;
}

export async function resolveWechatArticleForKarakeep(
  input: ResolveWechatArticleInput,
  dependencies: ResolveWechatArticleDependencies = {}
): Promise<KarakeepWechatResponse> {
  const url = input.url.trim();

  if (!urlIsValidMpArticle(url)) {
    return createWechatResolverFailure(url, 'INVALID_URL', 'The URL is not a supported WeChat article URL.', false);
  }

  try {
    const fetchHtml = dependencies.fetchHtml || defaultFetchHtml;
    const validateHtml = dependencies.validateHtml || defaultValidateHtml;
    const parseCgiData = dependencies.parseCgiData || defaultParseCgiData;
    const normalizeHtml = dependencies.normalizeHtml || defaultNormalizeHtml;

    const rawHtml = await fetchHtml(url);
    const [status, detail] = await validateHtml(rawHtml);

    if (status === 'Deleted') {
      return createWechatResolverFailure(
        url,
        'ARTICLE_UNAVAILABLE',
        'The article was deleted by the publisher.',
        false,
        {
          detail,
        }
      );
    }

    if (status === 'Exception') {
      return createWechatResolverFailure(url, 'ARTICLE_UNAVAILABLE', detail || 'The article is unavailable.', false, {
        detail,
      });
    }

    if (status !== 'Success') {
      return createWechatResolverFailure(url, 'PARSE_FAILED', 'The article HTML could not be recognized.', true, {
        detail,
      });
    }

    const cgiData = await parseCgiData(rawHtml);
    if (!cgiData) {
      return createWechatResolverFailure(url, 'PARSE_FAILED', 'The article metadata could not be extracted.', true);
    }

    return await normalizeWechatArticleForKarakeep({
      url,
      finalUrl: pickString(cgiData.link, url),
      rawHtml,
      normalizedHtml: await normalizeHtml(rawHtml),
      cgiData,
    });
  } catch (error) {
    return createWechatResolverFailure(
      url,
      'UPSTREAM_ERROR',
      error instanceof Error ? error.message : String(error),
      true
    );
  }
}

export function createWechatResolverFailure(
  url: string,
  reason: KarakeepWechatFailureReason,
  message: string,
  retryable: boolean,
  raw: Record<string, unknown> = {}
): KarakeepWechatResponse {
  return {
    success: false,
    source: 'wechat',
    backend: 'wechat-article-exporter',
    url,
    reason,
    message,
    retryable,
    raw,
  };
}

async function defaultFetchHtml(url: string): Promise<string> {
  const { USER_AGENT } = await import('../../../config/index.ts');
  const response = await fetch(url, {
    headers: {
      Referer: 'https://mp.weixin.qq.com/',
      Origin: 'https://mp.weixin.qq.com',
      'User-Agent': USER_AGENT,
    },
  });

  if (!response.ok) {
    throw new Error(`WeChat article request failed with status ${response.status}`);
  }

  return response.text();
}

async function defaultParseCgiData(html: string): Promise<Record<string, any> | null> {
  const { parseCgiDataNew } = await import('../../../shared/utils/html.ts');
  return await parseCgiDataNew(html);
}

async function defaultValidateHtml(html: string): Promise<[HtmlStatus, string | null]> {
  const { validateHTMLContent } = await import('../../../shared/utils/html.ts');
  return validateHTMLContent(html);
}

async function defaultNormalizeHtml(html: string): Promise<string> {
  const { normalizeHtml } = await import('../../../shared/utils/html.ts');
  return normalizeHtml(html, 'html');
}

function pickString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return '';
}
