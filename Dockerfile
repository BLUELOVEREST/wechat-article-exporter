# 编译层
FROM node:22-alpine AS build-env

ARG NPM_CONFIG_REGISTRY

# 安装 Yarn (pin a specific Yarn version)
RUN if [ -n "${NPM_CONFIG_REGISTRY}" ]; then \
        npm config set registry "${NPM_CONFIG_REGISTRY}"; \
    fi && \
    corepack enable
RUN corepack prepare yarn@1.22.22 --activate


# 设置工作目录
WORKDIR /app

# 复制 package.json 和 lock 文件，安装依赖
COPY package.json yarn.lock ./
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
RUN if [ -n "${NPM_CONFIG_REGISTRY}" ]; then \
        npm config set registry "${NPM_CONFIG_REGISTRY}" && \
        yarn config set registry "${NPM_CONFIG_REGISTRY}"; \
    fi && \
    yarn install --frozen-lockfile --production=true && yarn cache clean

# 复制源代码
COPY . .

# 构建 Nuxt 应用（生成 .output 目录）
ENV NODE_ENV=production \
    NITRO_KV_DRIVER=fs \
    NITRO_KV_BASE=.data/kv

RUN yarn build


# 运行时层
FROM node:22-slim

ARG VERSION=unknown
ARG APT_MIRROR
ARG APT_SECURITY_MIRROR
ARG NPM_CONFIG_REGISTRY

# 添加 LABEL 元数据
LABEL maintainer="findsource@proton.me" \
      version="${VERSION}" \
      description="wechat-article-exporter Docker Image" \
      org.opencontainers.image.source="https://github.com/wechat-article/wechat-article-exporter" \
      org.opencontainers.image.description="一个在线的微信公众号文章批量下载工具，支持下载阅读量与评论数据，支持私有化部署，通过浏览器进行使用，无需进行安装" \
      org.opencontainers.image.licenses="MIT"

# 安装 Chromium、中文字体和 CA 证书
RUN if [ -n "${APT_MIRROR}" ]; then \
        SECURITY_MIRROR="${APT_SECURITY_MIRROR:-${APT_MIRROR}-security}" && \
        sed -i \
            -e "s|http://deb.debian.org/debian-security|${SECURITY_MIRROR}|g" \
            -e "s|http://security.debian.org/debian-security|${SECURITY_MIRROR}|g" \
            -e "s|http://deb.debian.org/debian|${APT_MIRROR}|g" \
            /etc/apt/sources.list /etc/apt/sources.list.d/*.sources 2>/dev/null || true; \
    fi && \
    apt-get update && apt-get install -y \
    chromium fonts-noto-cjk fonts-noto-color-emoji ca-certificates \
    --no-install-recommends && rm -rf /var/lib/apt/lists/*

ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true

# 设置工作目录
WORKDIR /app

# 复制构建输出
COPY --from=build-env /app/.output ./
# puppeteer 被 Rollup external 排除，运行时需要从 node_modules 加载（Chromium 已通过 apt 安装，跳过下载）
RUN if [ -n "${NPM_CONFIG_REGISTRY}" ]; then \
        npm config set registry "${NPM_CONFIG_REGISTRY}"; \
    fi && \
    npm install --no-save --ignore-scripts puppeteer@24

# 创建 KV 存储目录并设置权限（以 root 运行，确保 node 用户可写）
RUN mkdir -p .data/kv && chown -R node:node /app

# 创建非 root 用户（使用内置 node 用户）
USER node

# 暴露端口
EXPOSE 3000

# 设置环境变量：生产模式，监听所有接口
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000

# 启动命令：运行 Nitro 生成的服务器
ENTRYPOINT ["node", "server/index.mjs"]
