ARG BASE_IMAGE=daodao-backend-base:24-alpine
FROM ${BASE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma/schema.prisma ./prisma/
RUN npm ci && ./node_modules/.bin/prisma generate
COPY prisma/manual-verification-seed.ts ./prisma/
COPY src ./src
COPY tsconfig.json tsconfig.build.json ./
# Prisma declares TypeScript as an optional peer, so npm prune alone keeps the compiler.
RUN ./node_modules/.bin/tsc -p tsconfig.build.json \
 && npm prune --omit=dev --ignore-scripts \
 && rm -rf node_modules/typescript node_modules/.bin/tsc node_modules/.bin/tsserver \
 && test -x node_modules/.bin/prisma && test -f node_modules/.prisma/client/index.js \
 && test ! -d node_modules/vitest && test ! -d node_modules/tsx

FROM ${BASE_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist/src ./dist/src
COPY --from=build /app/dist/prisma/manual-verification-seed.js ./dist/prisma/
COPY package.json docker-backend-entrypoint.mjs ./
COPY prisma/schema.prisma ./prisma/
COPY prisma/migrations ./prisma/migrations
RUN mkdir -p storage/uploads storage/private-contracts storage/private-vehicle-acceptance storage/private-cooperation-finance \
 && chown -R node:node storage && chmod 700 storage storage/*
USER node
EXPOSE 3001
CMD ["node", "docker-backend-entrypoint.mjs"]
