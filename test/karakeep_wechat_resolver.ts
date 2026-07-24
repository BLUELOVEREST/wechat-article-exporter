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
}

run()
  .then(() => {
    console.log('karakeep wechat resolver tests passed');
  })
  .catch(error => {
    console.error(error);
    process.exit(1);
  });
