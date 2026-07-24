# Docker 部署

本文档说明如何使用 Docker 部署本 fork，以及如何通过 Git tag 触发 GitHub Actions 构建并发布镜像。

## 镜像地址

当前 fork 的 Docker workflow 会把镜像推送到当前 GitHub 仓库 owner 对应的 GHCR 命名空间：

```text
ghcr.io/blueloverest/wechat-article-exporter:<tag>
ghcr.io/blueloverest/wechat-article-exporter:latest
```

当前 Karakeep 适配版本 tag 示例：

```text
v2.3.21-eric.1
```

对应镜像：

```text
ghcr.io/blueloverest/wechat-article-exporter:v2.3.21-eric.1
```

## Tag 触发镜像构建

`.github/workflows/docker.yml` 在推送 `v*` tag 时触发多架构 Docker 构建：

```bash
git tag -a v2.3.21-eric.1 -m "Karakeep WeChat resolver v2.3.21-eric.1"
git push origin v2.3.21-eric.1
```

Workflow 会分别构建并推送：

```text
ghcr.io/blueloverest/wechat-article-exporter:v2.3.21-eric.1-amd64
ghcr.io/blueloverest/wechat-article-exporter:v2.3.21-eric.1-arm64
```

然后合并为多架构 manifest：

```text
ghcr.io/blueloverest/wechat-article-exporter:v2.3.21-eric.1
ghcr.io/blueloverest/wechat-article-exporter:latest
```

## 使用 Docker 运行

```bash
docker run -d \
  --name wechat-article-exporter \
  -p 3000:3000 \
  -e NITRO_KV_DRIVER=fs \
  -e NITRO_KV_BASE=.data/kv \
  -v wechat-article-exporter-data:/app/.data \
  ghcr.io/blueloverest/wechat-article-exporter:v2.3.21-eric.1
```

访问 Web UI：

```text
http://127.0.0.1:3000
```

Karakeep WeChat resolver endpoint：

```text
http://127.0.0.1:3000/api/karakeep/v1/wechat/article
```

## 使用 Docker Compose 运行

```yaml
services:
  wechat-article-exporter:
    image: ghcr.io/blueloverest/wechat-article-exporter:v2.3.21-eric.1
    container_name: wechat-article-exporter
    restart: unless-stopped
    ports:
      - "3000:3000"
    environment:
      NODE_ENV: production
      HOST: 0.0.0.0
      PORT: 3000
      NITRO_KV_DRIVER: fs
      NITRO_KV_BASE: .data/kv
      WECHAT_ARTICLE_DOWNLOAD_DIR: /downloads/wechat
      NUXT_AGGRID_LICENSE: ""
    volumes:
      - wechat-article-exporter-data:/app/.data
      - resolver-downloads:/downloads

volumes:
  wechat-article-exporter-data:
  resolver-downloads:
```

启动：

```bash
docker compose up -d
```

查看日志：

```bash
docker compose logs -f wechat-article-exporter
```

停止：

```bash
docker compose down
```

## Karakeep 集成配置

在 Karakeep 中配置 resolver endpoint 和 auth key：

```bash
WECHAT_ARTICLE_RESOLVER_ENDPOINT=http://wechat-article-exporter:3000/api/karakeep/v1/wechat/article
WECHAT_ARTICLE_AUTH_KEY=<wechat-article-exporter-auth-key>
```

Karakeep 和本服务需要挂载同一个下载目录。推荐把宿主机同一个目录同时挂到两个容器内的 `/downloads`：

```yaml
services:
  karakeep:
    volumes:
      - ./data/resolver-downloads:/downloads

  wechat-article-exporter:
    environment:
      WECHAT_ARTICLE_DOWNLOAD_DIR: /downloads/wechat
    volumes:
      - ./data/resolver-downloads:/downloads
```

这样 `/api/karakeep/v1/wechat/article` 返回的 `coverImage.path` 和 `images[].path` 会是 Karakeep 容器也能直接读取的本地路径，Karakeep 再导入到自己的资产库。

如果 Karakeep 和本服务不在同一个 Docker network 中，把 endpoint 改成服务实际可访问的地址：

```bash
WECHAT_ARTICLE_RESOLVER_ENDPOINT=http://<host>:3000/api/karakeep/v1/wechat/article
```

Resolver 请求格式：

```bash
curl -s \
  -H "Content-Type: application/json" \
  -H "X-Auth-Key: <wechat-article-exporter-auth-key>" \
  -d '{"url":"https://mp.weixin.qq.com/s/example"}' \
  http://127.0.0.1:3000/api/karakeep/v1/wechat/article
```

`X-Auth-Key` 来自本服务扫码登录后的会话。会话失效时，resolver 会返回：

```json
{
  "success": false,
  "reason": "AUTH_EXPIRED",
  "message": "X-Auth-Key is expired. Re-login to refresh the key.",
  "retryable": false
}
```

## 数据持久化

容器内 KV 文件存储路径是：

```text
/app/.data
```

建议始终挂载 volume：

```bash
-v wechat-article-exporter-data:/app/.data
```

不挂载 volume 时，容器删除后登录会话、KV 数据等会丢失。

Karakeep 专用 resolver 还会下载公众号文章图片。默认下载目录是：

```text
/app/.data/downloads/wechat
```

默认目录会随 `/app/.data` volume 持久化，适合只通过本服务访问下载结果。若 Karakeep 需要读取 resolver 返回的本地图片路径，请通过环境变量覆盖到两个容器都挂载的共享目录：

```bash
WECHAT_ARTICLE_DOWNLOAD_DIR=/downloads/wechat
```

共享目录应同时挂载到 Karakeep 容器和本服务容器，避免 Karakeep 无法读取 resolver 下载好的图片。

## 私有代理节点

本阶段不包含 Cloudflare Worker 私有代理部署。服务仍可使用项目原有公共代理或在 Web UI 的代理设置页填写私有代理节点。

代理节点地址在使用时会自动拼接：

```text
?url=...&headers=...&authorization=...
```

后续如果要稳定给 Karakeep 使用，建议再单独部署私有代理节点，并在本服务的设置页配置。

## 本地构建镜像

如果不使用 GHCR，可以本地构建：

```bash
docker build -t wechat-article-exporter:local .
```

运行本地镜像：

```bash
docker run -d \
  --name wechat-article-exporter \
  -p 3000:3000 \
  -e NITRO_KV_DRIVER=fs \
  -e NITRO_KV_BASE=.data/kv \
  -v wechat-article-exporter-data:/app/.data \
  wechat-article-exporter:local
```

首次本地构建会安装 Chromium 和中文字体，镜像构建耗时和网络质量强相关。

## 常见问题

### GHCR 镜像拉取失败

确认 GitHub Packages 中该镜像是 public，或者在部署机器登录 GHCR：

```bash
docker login ghcr.io
```

### API 返回 AUTH_MISSING

请求没有携带 `X-Auth-Key`。Karakeep 调用 resolver 时必须带上：

```text
X-Auth-Key: <wechat-article-exporter-auth-key>
```

### API 返回 AUTH_EXPIRED

登录会话已失效，需要重新打开本服务 Web UI 扫码登录并更新 Karakeep 中配置的 auth key。

### API 返回 PARSE_FAILED 或 ARTICLE_UNAVAILABLE

通常表示微信文章不可访问、已删除、需要登录态、页面结构变化，或微信返回了非正常文章页。先用同一个链接测试原项目的公开下载接口，再判断是否需要私有代理或更新解析逻辑。
