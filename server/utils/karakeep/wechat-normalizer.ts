import * as cheerio from 'cheerio';
import { createTurndownService } from '../../../shared/utils/markdown.ts';
import type { KarakeepWechatImage, KarakeepWechatSuccessResponse } from '../../../types/karakeep';

interface NormalizeWechatArticleInput {
  url: string;
  finalUrl: string;
  rawHtml: string;
  normalizedHtml: string;
  cgiData: Record<string, any>;
}

export async function normalizeWechatArticleForKarakeep(
  input: NormalizeWechatArticleInput
): Promise<KarakeepWechatSuccessResponse> {
  const contentHtml = input.normalizedHtml;
  const contentText = extractText(contentHtml);
  const images = extractImages(contentHtml);
  const coverImageUrl = pickCoverImage(input.cgiData, images);

  return {
    success: true,
    source: 'wechat',
    backend: 'wechat-article-exporter',
    url: input.url,
    finalUrl: input.finalUrl,
    title: pickString(input.cgiData.title, input.cgiData.msg_title),
    author: pickString(input.cgiData.author),
    accountName: pickString(input.cgiData.nick_name),
    accountId: pickString(input.cgiData.biz, input.cgiData.bizuin, input.cgiData.__biz),
    summary: pickString(input.cgiData.digest, firstParagraph(contentText)),
    publishedAt: normalizePublishedAt(input.cgiData.create_time),
    contentMarkdown: createTurndownService().turndown(contentHtml).trim(),
    contentHtml,
    contentText,
    coverImageUrl,
    images,
    raw: {
      itemShowType: input.cgiData.item_show_type,
      isPaySubscribe: input.cgiData.is_pay_subscribe,
      sourceHtmlBytes: new Blob([input.rawHtml]).size,
    },
  };
}

function extractImages(html: string): KarakeepWechatImage[] {
  const $ = cheerio.load(html);
  const images: KarakeepWechatImage[] = [];

  $('img').each((index, element) => {
    const img = $(element);
    const originalUrl = pickString(img.attr('src'), img.attr('data-src'));
    if (!originalUrl) {
      return;
    }

    images.push({
      url: normalizeImageUrl(originalUrl),
      originalUrl,
      alt: pickString(img.attr('alt')),
      index,
    });
  });

  return images;
}

function extractText(html: string): string {
  const $ = cheerio.load(html);
  $('script, style, noscript, link, meta, title').remove();

  return $('body')
    .text()
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function firstParagraph(text: string): string {
  return (
    text
      .split('\n')
      .map(line => line.trim())
      .find(Boolean) || ''
  );
}

function normalizePublishedAt(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value * 1000).toISOString();
  }

  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }

  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    return new Date(Number(trimmed) * 1000).toISOString();
  }

  const match = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/);
  if (match) {
    const [, year, month, day, hour = '0', minute = '0', second = '0'] = match;
    return new Date(
      Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second))
    ).toISOString();
  }

  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function pickCoverImage(cgiData: Record<string, any>, images: KarakeepWechatImage[]): string {
  return normalizeImageUrl(
    pickString(
      cgiData.cdn_url,
      cgiData.cover,
      cgiData.cover_img,
      cgiData.coverImageUrl,
      cgiData.share_cover?.cdn_url,
      images[0]?.url
    )
  );
}

function normalizeImageUrl(url: string): string {
  const decoded = url.replace(/&amp;/g, '&').trim();
  if (decoded.startsWith('//')) {
    return `https:${decoded}`;
  }
  if (decoded.startsWith('http://mmbiz.qpic.cn/') || decoded.startsWith('http://mmbiz.qlogo.cn/')) {
    return decoded.replace(/^http:\/\//, 'https://');
  }
  return decoded;
}

function pickString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return '';
}
