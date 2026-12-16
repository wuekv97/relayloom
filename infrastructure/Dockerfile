FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070 AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY sdk/package.json sdk/
COPY engine/package.json engine/
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY sdk/src/ sdk/src/
COPY engine/src/ engine/src/
COPY sdk/tsconfig.json sdk/
COPY engine/tsconfig.json engine/
RUN npm run build -w sdk && npm run build -w engine && npm ci -w engine -w sdk --omit=dev --ignore-scripts --no-audit

FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules/ node_modules/
COPY --from=build /app/sdk/dist/ sdk/dist/
COPY --from=build /app/sdk/package.json sdk/
COPY --from=build /app/engine/dist/ engine/dist/
COPY --from=build /app/engine/package.json engine/
USER node
ENTRYPOINT ["node","engine/dist/main.js"]
