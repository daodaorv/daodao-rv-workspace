ARG BASE_IMAGE=daodao-backend-base:24-alpine
FROM ${BASE_IMAGE}

WORKDIR /app

COPY package.json ./
COPY package-lock.json* ./
RUN npm ci

COPY prisma ./prisma
RUN npx prisma generate

COPY src ./src
COPY tests ./tests
COPY tsconfig.json ./

RUN npm run build

EXPOSE 3001

CMD ["sh", "-c", "npx prisma migrate deploy && node dist/src/index.js"]
