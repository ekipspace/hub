# ── Stage 1: plugin frontend'lerini build et ──
FROM node:20-alpine AS plugin-builder
WORKDIR /build
COPY plugins/ /build/plugins/
COPY plugins.json /build/plugins.json
COPY scripts/ /build/scripts/
COPY src/registry.js /build/src/registry.js
COPY package.json /build/package.json
RUN node scripts/build-plugins.js --force

# ── Stage 2: hub ──
FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY src/ ./src/
COPY public/ ./public/
COPY plugins.json ./
COPY --from=plugin-builder /build/plugins/ ./plugins/

ENV PORT=4100
EXPOSE 4100
CMD ["node", "src/index.js"]
