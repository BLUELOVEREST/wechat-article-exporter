import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dockerfile = readFileSync('Dockerfile', 'utf8');
const dockerignore = readFileSync('.dockerignore', 'utf8');

assert.match(dockerfile, /ARG APT_MIRROR/);
assert.match(dockerfile, /ARG APT_SECURITY_MIRROR/);
assert.match(dockerfile, /ARG NPM_CONFIG_REGISTRY/);
assert.match(dockerfile, /http:\/\/deb\.debian\.org\/debian/);
assert.match(dockerfile, /npm config set registry/);
assert.match(dockerfile, /yarn config set registry/);
assert.match(dockerfile, /PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true/);

const workflow = readFileSync('.gitea/workflows/release-image.yml', 'utf8');

assert.match(workflow, /name: Build And Push Release Image/);
assert.match(workflow, /tags:\n\s+- "v\*"/);
assert.match(workflow, /runs-on: ci/);
assert.match(workflow, /REGISTRY: 192\.168\.200\.101:54453/);
assert.match(workflow, /IMAGE_REPOSITORY: zhangzhicheng\/eric-wechat-article-exporter/);
assert.match(workflow, /APT_MIRROR: http:\/\/mirrors\.tuna\.tsinghua\.edu\.cn\/debian/);
assert.match(
  workflow,
  /APT_SECURITY_MIRROR: http:\/\/mirrors\.tuna\.tsinghua\.edu\.cn\/debian-security/
);
assert.match(workflow, /NPM_CONFIG_REGISTRY: https:\/\/registry\.npmmirror\.com/);
assert.match(workflow, /--platform linux\/amd64/);
assert.match(workflow, /--build-arg VERSION=\$\{GITHUB_REF_NAME\}/);
assert.match(workflow, /--build-arg APT_MIRROR=\$\{APT_MIRROR\}/);
assert.match(workflow, /--build-arg NPM_CONFIG_REGISTRY=\$\{NPM_CONFIG_REGISTRY\}/);
assert.match(workflow, /\$\{REGISTRY\}\/\$\{IMAGE_REPOSITORY\}:\$\{GITHUB_REF_NAME\}/);
assert.match(workflow, /\$\{REGISTRY\}\/\$\{IMAGE_REPOSITORY\}:latest/);
assert.match(workflow, /\$\{REGISTRY\}\/\$\{IMAGE_REPOSITORY\}:sha-\$\{GITHUB_SHA\}/);

assert.equal(
  dockerignore
    .split('\n')
    .filter(line => line.trim() && !line.trimStart().startsWith('#'))
    .some(line => line.includes('#')),
  false
);

console.log('docker config tests passed');
