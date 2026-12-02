import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';
import { urlIsValidMpArticle } from '../../../shared/utils/index.ts';
import type { KarakeepWechatFailureReason, KarakeepWechatImage, KarakeepWechatResponse } from '../../../types/karakeep';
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
  downloadImage?: (url: string, index: number, role: 'cover' | 'content') => Promise<DownloadedWechatImage>;
}

interface DownloadedWechatImage {
  path: string;
  fileName: string;
  mimeType: string;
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
    const downloadImage = dependencies.downloadImage || createDefaultImageDownloader(url);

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

    const cgiData = (await parseCgiData(rawHtml)) ?? extractMetadataFromHtml(rawHtml);
    if (!cgiData) {
      return createWechatResolverFailure(url, 'PARSE_FAILED', 'The article metadata could not be extracted.', true);
    }

    const normalized = await normalizeWechatArticleForKarakeep({
      url,
      finalUrl: pickString(cgiData.link, url),
      rawHtml,
      normalizedHtml: await normalizeHtml(rawHtml),
      cgiData,
    });

    try {
      return await attachDownloadedImages(normalized, downloadImage);
    } catch (error) {
      return createWechatResolverFailure(
        url,
        'DOWNLOAD_FAILED',
        error instanceof Error ? error.message : String(error),
        true
      );
    }
  } catch (error) {
    return createWechatResolverFailure(
      url,
      'UPSTREAM_ERROR',
      error instanceof Error ? error.message : String(error),
      true
    );
  }
}

function extractMetadataFromHtml(html: string) {
  const $ = cheerio.load(html);
  const body = $('#js_article #js_content');
  if (body.length !== 1) {
    return null;
  }

  body.find('script, style, noscript, template').remove();
  const hasBodyImage = body.find('img').toArray().some(element => {
    const image = $(element);
    return /^(?:https?:)?\/\//i.test(pickString(image.attr('src'), image.attr('data-src')));
  });
  if (!body.text().trim() && !hasBodyImage) {
    return null;
  }

  const meta = (property: string) => $(`meta[property="${property}"]`).first().attr('content');
  return {
    title: pickString(meta('og:title'), $('#activity-name').first().text()),
    author: pickString(meta('article:author'), $('#js_author_name').first().text()),
    nick_name: pickString($('#js_name').first().text()),
    digest: pickString(meta('og:description')),
    cdn_url: pickString(meta('og:image')),
    create_time: pickString(meta('article:published_time'), $('#publish_time').attr('datetime')),
  };
}

async function attachDownloadedImages(
  response: Extract<KarakeepWechatResponse, { success: true }>,
  downloadImage: (url: string, index: number, role: 'cover' | 'content') => Promise<DownloadedWechatImage>
): Promise<KarakeepWechatResponse> {
  const coverImageUrl = pickString(response.coverImageUrl);
  const coverImage = coverImageUrl
    ? await enrichImage(
        {
          url: coverImageUrl,
          originalUrl: coverImageUrl,
          alt: 'cover',
          index: -1,
        },
        downloadImage,
        'cover'
      )
    : undefined;

  const images: KarakeepWechatImage[] = [];
  for (const image of response.images) {
    images.push(await enrichImage(image, downloadImage, 'content'));
  }

  return {
    ...response,
    coverImage,
    images,
  };
}

async function enrichImage(
  image: KarakeepWechatImage,
  downloadImage: (url: string, index: number, role: 'cover' | 'content') => Promise<DownloadedWechatImage>,
  role: 'cover' | 'content'
): Promise<KarakeepWechatImage> {
  const downloaded = await downloadImage(image.url, image.index, role);
  return {
    ...image,
    path: downloaded.path,
    fileName: downloaded.fileName,
    mimeType: downloaded.mimeType,
    role,
  };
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

function createDefaultImageDownloader(articleUrl: string) {
  const articleDir = path.join(getWechatDownloadDir(), articleStorageKey(articleUrl));
  return async (url: string, index: number, role: 'cover' | 'content'): Promise<DownloadedWechatImage> => {
    const response = await fetch(url, {
      headers: {
        Referer: articleUrl,
      },
    });

    if (!response.ok) {
      throw new Error(`WeChat image download failed with status ${response.status}: ${url}`);
    }

    const mimeType = normalizeImageMimeType(response.headers.get('content-type'), url);
    const fileName =
      role === 'cover'
        ? `cover${extensionFromMimeType(mimeType)}`
        : `image-${index + 1}${extensionFromMimeType(mimeType)}`;
    const outputPath = path.join(articleDir, fileName);
    await fs.mkdir(articleDir, { recursive: true });
    await fs.writeFile(outputPath, Buffer.from(await response.arrayBuffer()));

    return {
      path: outputPath,
      fileName,
      mimeType,
    };
  };
}

function getWechatDownloadDir(): string {
  return process.env.WECHAT_ARTICLE_DOWNLOAD_DIR || '/app/.data/downloads/wechat';
}

function articleStorageKey(articleUrl: string): string {
  try {
    const url = new URL(articleUrl);
    const lastSegment = url.pathname.split('/').filter(Boolean).at(-1);
    if (lastSegment) {
      return sanitizePathSegment(lastSegment);
    }
  } catch {
    // Fall through to hash.
  }
  return crypto.createHash('sha256').update(articleUrl).digest('hex').slice(0, 16);
}

function sanitizePathSegment(value: string): string {
  const sanitized = value.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return sanitized || crypto.createHash('sha256').update(value).digest('hex').slice(0, 16);
}

function normalizeImageMimeType(contentType: string | null, url: string): string {
  const normalized = contentType?.split(';')[0]?.trim().toLowerCase();
  if (normalized?.startsWith('image/')) {
    return normalized;
  }

  try {
    const wxFmt = new URL(url).searchParams.get('wx_fmt')?.toLowerCase();
    if (wxFmt === 'jpg') {
      return 'image/jpeg';
    }
    if (wxFmt === 'jpeg' || wxFmt === 'png' || wxFmt === 'webp' || wxFmt === 'gif') {
      return `image/${wxFmt}`;
    }
  } catch {
    // Ignore malformed image URLs and use the safe default.
  }

  return 'image/jpeg';
}

function extensionFromMimeType(mimeType: string): string {
  switch (mimeType) {
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'image/gif':
      return '.gif';
    case 'image/jpeg':
    default:
      return '.jpeg';
  }
}
