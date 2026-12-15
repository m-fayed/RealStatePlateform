FROM node:22-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm install --omit=dev

COPY . .
RUN npx prisma generate

RUN mkdir -p /app/uploads && chmod -R 777 /app

# Apply migrations and run seed explicitly before starting this image.
CMD ["node", "src/index.js"]
