FROM node:24.17.0-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/typing-core/package.json packages/typing-core/package.json
RUN npm ci
COPY . .
ARG PUBLIC_ORIGIN
ARG INDEXING_ENABLED=true
ENV PUBLIC_ORIGIN=$PUBLIC_ORIGIN INDEXING_ENABLED=$INDEXING_ENABLED
RUN npm run build:production
RUN npm prune --omit=dev

FROM node:24.17.0-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 COOKIE_SECURE=true
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=build --chown=node:node /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=build --chown=node:node /app/apps/api/migrations ./apps/api/migrations
COPY --from=build --chown=node:node /app/apps/web/dist ./apps/web/dist
COPY --from=build --chown=node:node /app/packages ./packages
COPY --from=build --chown=node:node /app/data/catalog.json ./data/catalog.json
USER node
EXPOSE 3000
CMD ["node", "apps/api/dist/main.js"]
