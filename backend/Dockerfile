ARG BASE_IMAGE=daodao-backend-base:24-alpine
FROM ${BASE_IMAGE}

WORKDIR /app

COPY package.json ./
COPY package-lock.json* ./
RUN npm config set fetch-retries 5 \
  && npm config set fetch-retry-mintimeout 20000 \
  && npm config set fetch-retry-maxtimeout 120000 \
  && npm ci

COPY prisma ./prisma
RUN npx prisma generate

COPY src ./src
COPY tests ./tests
COPY tsconfig.json ./
COPY tsconfig.build.json ./

RUN npx tsc -p tsconfig.build.json

EXPOSE 3001

CMD ["sh", "-c", "npx prisma migrate deploy && node dist/src/index.js"]
