# syntax=docker/dockerfile:1
FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY apps/platform/package.json apps/platform/
COPY apps/site/package.json apps/site/
COPY packages/core/package.json packages/core/
COPY packages/demo/package.json packages/demo/
COPY packages/ui/package.json packages/ui/
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/platform apps/platform
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3200 HOSTNAME=0.0.0.0 GUARDIAN_DATA_DIR=/data
RUN mkdir /data && chown node:node /data
COPY LICENSE NOTICE ./
COPY --from=build /app/apps/platform/.next/standalone ./
COPY --from=build /app/apps/platform/.next/static ./apps/platform/.next/static
USER node
VOLUME /data
EXPOSE 3200
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD wget -qO- http://127.0.0.1:3200/api/health || exit 1
CMD ["node", "apps/platform/server.js"]
