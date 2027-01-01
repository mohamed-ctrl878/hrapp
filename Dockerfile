# One file for all three apps: docker build --target server|web|sync-service
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY server/package.json server/
COPY web/package.json web/
COPY sync-service/package.json sync-service/

FROM base AS build
RUN npm ci
COPY . .
RUN npm run db:generate -w server && npm run build

FROM base AS server
ENV NODE_ENV=production UPLOAD_DIR=/data/uploads
RUN npm ci --omit=dev -w server && npm cache clean --force
COPY server/prisma server/prisma
RUN npm run db:generate -w server
COPY --from=build /app/server/dist server/dist
WORKDIR /app/server
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
VOLUME /data/uploads
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:4000/api/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/index.js"]

FROM base AS sync-service
ENV NODE_ENV=production TZ=UTC DATA_DIR=/data DEVICES_FILE=/config/devices.json
RUN npm ci --omit=dev -w sync-service && npm cache clean --force
COPY --from=build /app/sync-service/dist sync-service/dist
WORKDIR /app/sync-service
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
CMD ["node", "dist/index.js"]

FROM nginx:1.27-alpine AS web
RUN apk add --no-cache openssl
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY deploy/certificate.sh /docker-entrypoint.d/10-certificate.sh
RUN chmod +x /docker-entrypoint.d/10-certificate.sh
COPY --from=build /app/web/dist /usr/share/nginx/html
EXPOSE 80 443
HEALTHCHECK --interval=15s --timeout=5s CMD wget -q --no-check-certificate -O /dev/null https://127.0.0.1/ || exit 1
