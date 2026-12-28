# syntax=docker/dockerfile:1

# Stage 1: Build App and Pre-Compress Static Assets
FROM node:22-alpine AS vite-builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

COPY . .

RUN <<'EOF'
set -eu
npm run build
node -e '
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const dir = "/app/dist/assets";
for (const file of fs.readdirSync(dir)) {
  if (!/\.(js|css|svg)$/.test(file)) continue;
  const full = path.join(dir, file);
  const buf = fs.readFileSync(full);
  fs.writeFileSync(full + ".gz", zlib.gzipSync(buf, { level: 9 }));
  fs.writeFileSync(
    full + ".br",
    zlib.brotliCompressSync(buf, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 },
    })
  );
}
'
EOF

# Stage 2: Minimal Alpine + Nginx with pre-built Brotli module
FROM alpine:latest

RUN apk add --no-cache \
    nginx \
    nginx-mod-http-brotli \
    && mkdir -p \
        /usr/share/nginx/html \
        /var/log/nginx \
        /var/run \
        /var/cache/nginx/client_temp \
        /var/cache/nginx/proxy_temp \
        /var/cache/nginx/fastcgi_temp \
        /var/cache/nginx/uwsgi_temp \
        /var/cache/nginx/scgi_temp

COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=vite-builder /app/dist /usr/share/nginx/html/

RUN chmod -R 755 /usr/share/nginx/html \
    && chown -R root:root /usr/share/nginx/html \
    && nginx -t

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
