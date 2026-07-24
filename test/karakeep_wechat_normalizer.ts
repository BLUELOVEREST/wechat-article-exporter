import assert from 'node:assert/strict';
import { normalizeWechatArticleForKarakeep } from '../server/utils/karakeep/wechat-normalizer.ts';

async function run() {
  const sourceUrl = 'https://mp.weixin.qq.com/s/example';
  const contentHtml = `
    <section>
      <p>第一段正文</p>
      <img data-src="https://mmbiz.qpic.cn/a.jpg?wx_fmt=jpeg" alt="第一张图" />
      <p>第二段正文</p>
      <img src="https://mmbiz.qpic.cn/b.jpg?wx_fmt=png" alt="第二张图" />
    </section>
  `;
  const normalizedHtml = `<!DOCTYPE html><html><body><div id="js_article">${contentHtml}</div></body></html>`;
  const cgiData = {
    item_show_type: 0,
    title: '测试文章',
    author: '张三',
    nick_name: '测试公众号',
    biz: 'MzExample',
    bizuin: 'MzExampleBizuin',
    digest: '这是一段摘要',
    create_time: '2026-07-21 08:30',
    link: sourceUrl,
    cdn_url: 'https://mmbiz.qpic.cn/cover.jpg?wx_fmt=jpeg',
    content_noencode: contentHtml,
  };

  const result = await normalizeWechatArticleForKarakeep({
    url: sourceUrl,
    finalUrl: sourceUrl,
    rawHtml: '<html></html>',
    normalizedHtml,
    cgiData,
  });

  assert.equal(result.success, true);
  assert.equal(result.source, 'wechat');
  assert.equal(result.backend, 'wechat-article-exporter');
  assert.equal(result.url, sourceUrl);
  assert.equal(result.finalUrl, sourceUrl);
  assert.equal(result.title, '测试文章');
  assert.equal(result.author, '张三');
  assert.equal(result.accountName, '测试公众号');
  assert.equal(result.accountId, 'MzExample');
  assert.equal(result.summary, '这是一段摘要');
  assert.equal(result.publishedAt, '2026-07-21T08:30:00.000Z');
  assert.equal(result.coverImageUrl, 'https://mmbiz.qpic.cn/cover.jpg?wx_fmt=jpeg');
  assert.match(result.contentHtml, /第一段正文/);
  assert.match(result.contentMarkdown, /第一段正文/);
  assert.match(result.contentText, /第二段正文/);
  assert.deepEqual(
    result.images.map(image => ({ url: image.url, alt: image.alt, index: image.index })),
    [
      { url: 'https://mmbiz.qpic.cn/a.jpg?wx_fmt=jpeg', alt: '第一张图', index: 0 },
      { url: 'https://mmbiz.qpic.cn/b.jpg?wx_fmt=png', alt: '第二张图', index: 1 },
    ]
  );
}

run()
  .then(() => {
    console.log('karakeep wechat normalizer tests passed');
  })
  .catch(error => {
    console.error(error);
    process.exit(1);
  });
