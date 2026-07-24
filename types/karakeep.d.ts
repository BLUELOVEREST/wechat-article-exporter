export type KarakeepWechatFailureReason =
  | 'INVALID_URL'
  | 'AUTH_MISSING'
  | 'AUTH_EXPIRED'
  | 'PROXY_UNAVAILABLE'
  | 'RATE_LIMITED'
  | 'ARTICLE_UNAVAILABLE'
  | 'PARSE_FAILED'
  | 'DOWNLOAD_FAILED'
  | 'UPSTREAM_ERROR';

export interface KarakeepWechatImage {
  url: string;
  originalUrl: string;
  alt: string;
  index: number;
  path?: string;
  fileName?: string;
  mimeType?: string;
  role?: 'cover' | 'content';
}

export interface KarakeepWechatSuccessResponse {
  success: true;
  source: 'wechat';
  backend: 'wechat-article-exporter';
  url: string;
  finalUrl: string;
  title: string;
  author: string;
  accountName: string;
  accountId: string;
  summary: string;
  publishedAt: string | null;
  contentMarkdown: string;
  contentHtml: string;
  contentText: string;
  coverImageUrl: string;
  coverImage?: KarakeepWechatImage;
  images: KarakeepWechatImage[];
  raw: Record<string, unknown>;
}

export interface KarakeepWechatFailureResponse {
  success: false;
  source: 'wechat';
  backend: 'wechat-article-exporter';
  url: string;
  reason: KarakeepWechatFailureReason;
  message: string;
  retryable: boolean;
  raw: Record<string, unknown>;
}

export type KarakeepWechatResponse = KarakeepWechatSuccessResponse | KarakeepWechatFailureResponse;
