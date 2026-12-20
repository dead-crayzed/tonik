FROM node:26-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*

FROM node:26-bookworm-slim AS build
WORKDIR /tonik
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM base
WORKDIR /tonik
COPY --from=build /tonik/node_modules ./node_modules
COPY --from=build /tonik/dist ./dist
COPY package.json ./
COPY apps/api ./apps/api
COPY packages ./packages
COPY database ./database
COPY catalog ./catalog
COPY scripts/catalog/seed-db.mjs ./scripts/catalog/
COPY scripts/admin.ts scripts/demo.mjs scripts/sandbox.mjs ./scripts/
COPY public ./public
USER node
EXPOSE 3030
CMD ["node","scripts/demo.mjs","--container"]
