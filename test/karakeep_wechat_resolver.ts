import assert from 'node:assert/strict';
import { resolveWechatArticleForKarakeep } from '../server/utils/karakeep/wechat-resolver.ts';

async function run() {
  const invalid = await resolveWechatArticleForKarakeep({
    url: 'https://example.com/not-wechat',
  });

  assert.equal(invalid.success, false);
  assert.equal(invalid.reason, 'INVALID_URL');
  assert.equal(invalid.retryable, false);

  const parseFailed = await resolveWechatArticleForKarakeep(
    {
      url: 'https://mp.weixin.qq.com/s/example',
    },
    {
      fetchHtml: async () => '<html><body>not an article</body></html>',
      validateHtml: () => ['Error', null],
      parseCgiData: async () => null,
      normalizeHtml: html => html,
    }
  );

  assert.equal(parseFailed.success, false);
  assert.equal(parseFailed.reason, 'PARSE_FAILED');
  assert.equal(parseFailed.retryable, true);

  const sourceUrl = 'https://mp.weixin.qq.com/s/example';
  const articleHtml = `
    <meta property="og:title" content="HTML title">
    <meta property="og:description" content="HTML summary">
    <meta property="og:image" content="//mmbiz.qpic.cn/cover.jpg">
    <meta property="article:published_time" content="2026-07-21T08:30:00+08:00">
    <article id="js_article">
      <span id="js_author_name">HTML author</span>
      <a id="js_name">HTML account</a>
      <div id="js_content"><p>Article body.</p><img data-src="https://mmbiz.qpic.cn/a.jpg"></div>
    </article>`;
  const downloads: string[] = [];
  const htmlResult = await resolveWechatArticleForKarakeep(
    { url: sourceUrl },
    {
      fetchHtml: async () => articleHtml,
      validateHtml: () => ['Success', null],
      parseCgiData: async () => null,
      normalizeHtml: html => html,
      downloadImage: async (url, _index, role) => {
        downloads.push(url);
        return { path: `/downloads/${role}.jpg`, fileName: `${role}.jpg`, mimeType: 'image/jpeg' };
      },
    }
  );
  assert.equal(htmlResult.success, true);
  if (htmlResult.success) {
    assert.equal(htmlResult.title, 'HTML title');
    assert.equal(htmlResult.author, 'HTML author');
    assert.equal(htmlResult.accountName, 'HTML account');
    assert.equal(htmlResult.summary, 'HTML summary');
    assert.equal(htmlResult.publishedAt, '2026-07-21T00:30:00.000Z');
    assert.match(htmlResult.contentText, /Article body\./);
    assert.equal(htmlResult.coverImage?.path, '/downloads/cover.jpg');
    assert.equal(htmlResult.images[0]?.path, '/downloads/content.jpg');
  }
  assert.deepEqual(downloads, ['https://mmbiz.qpic.cn/cover.jpg', 'https://mmbiz.qpic.cn/a.jpg']);

  for (const status of ['Success', 'Deleted', 'Exception'] as const) {
    const missingBody = await resolveWechatArticleForKarakeep(
      { url: sourceUrl },
      {
        fetchHtml: async () => '<meta property="og:title" content="Unavailable"><article id="js_article"></article>',
        validateHtml: () => [status, null],
        parseCgiData: async () => {
          assert.equal(status, 'Success');
          return null;
        },
        downloadImage: async () => {
          throw new Error('Unavailable pages must not download images');
        },
      }
    );
    assert.equal(missingBody.success, false);
    assert.equal(missingBody.reason, status === 'Success' ? 'PARSE_FAILED' : 'ARTICLE_UNAVAILABLE');
  }

  const resolved = await resolveWechatArticleForKarakeep(
    {
      url: sourceUrl,
    },
    {
      fetchHtml: async () => '<html><body>article</body></html>',
      validateHtml: () => ['Success', null],
      parseCgiData: async () => ({
        title: '测试文章',
        nick_name: '测试公众号',
        create_time: '2026-07-21 08:30',
        link: sourceUrl,
        cdn_url: 'https://mmbiz.qpic.cn/cover.jpg?wx_fmt=jpeg',
      }),
      normalizeHtml: () =>
        '<!doctype html><html><body><article><p>正文</p><img src="https://mmbiz.qpic.cn/a.jpg?wx_fmt=jpeg"></article></body></html>',
      downloadImage: async (input, index) => ({
        path: index === -1 ? '/downloads/wechat/example/cover.jpeg' : '/downloads/wechat/example/image-1.jpeg',
        fileName: index === -1 ? 'cover.jpeg' : 'image-1.jpeg',
        mimeType: 'image/jpeg',
      }),
    }
  );

  assert.equal(resolved.success, true);
  if (resolved.success) {
    assert.deepEqual(resolved.coverImage, {
      url: 'https://mmbiz.qpic.cn/cover.jpg?wx_fmt=jpeg',
      originalUrl: 'https://mmbiz.qpic.cn/cover.jpg?wx_fmt=jpeg',
      alt: 'cover',
      index: -1,
      path: '/downloads/wechat/example/cover.jpeg',
      fileName: 'cover.jpeg',
      mimeType: 'image/jpeg',
      role: 'cover',
    });
    assert.deepEqual(
      resolved.images.map(image => ({
        path: image.path,
        fileName: image.fileName,
        mimeType: image.mimeType,
        role: image.role,
      })),
      [
        {
          path: '/downloads/wechat/example/image-1.jpeg',
          fileName: 'image-1.jpeg',
          mimeType: 'image/jpeg',
          role: 'content',
        },
      ]
    );
  }
}

run()
  .then(() => {
    console.log('karakeep wechat resolver tests passed');
  })
  .catch(error => {
    console.error(error);
    process.exit(1);
  });
