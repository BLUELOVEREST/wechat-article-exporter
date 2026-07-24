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
