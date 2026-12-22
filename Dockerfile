# Stage 1: Build React + Vite frontend
FROM node:20-bookworm-slim AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Production Node.js + Sharp (Pango/HarfBuzz) + English & Tamil fonts
FROM node:20-bookworm-slim AS runner
WORKDIR /app

# Install Noto Sans & Noto Sans Tamil fonts so personalized names render identically on Linux
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
     fontconfig \
     fonts-liberation \
     fonts-noto-core \
  && fc-cache -fv \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV PORT=10000

COPY backend/package*.json ./backend/
RUN npm --prefix backend ci --omit=dev

COPY backend/ ./backend/
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

EXPOSE 10000
CMD ["node", "backend/src/server.js"]
