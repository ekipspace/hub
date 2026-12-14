# ── Stage 1: plugin frontend'lerini build et ──
# Build'li pluginler (retro-board) burada derlenir, sonra devDependencies
# silinir: final image'a node_modules'tan yalnızca backend'in runtime
# bağımlılıkları (retro-board için `ws`) gider. Statik pluginlerin commit'li
# dosyaları aynen geçer; eksikse script build'i durdurur.
#
# Node 22: Gamehub (Kıraathane) derlemesi en az bu sürümü ister. git: dış kaynaklı
# pluginler plugins.json'daki commit'ten çekilir (build context'te hazır değilse).
FROM node:22-alpine AS plugin-builder
RUN apk add --no-cache git
WORKDIR /build
# İsteğe bağlı Supabase ayarı (README, "Supabase"): ayarını derlemeye gömen pluginlere
# (Gamehub) gider. İkisi de tarayıcıya giden, gizli olmayan değerlerdir. Verilmezse
# Gamehub tek tarayıcı modunda derlenir.
#   docker build --build-arg SUPABASE_URL=... --build-arg SUPABASE_PUBLISHABLE_KEY=... .
ARG SUPABASE_URL=""
ARG SUPABASE_PUBLISHABLE_KEY=""
COPY plugins/ /build/plugins/
COPY plugins.json /build/plugins.json
COPY scripts/ /build/scripts/
COPY src/registry.js /build/src/registry.js
COPY package.json /build/package.json
RUN node scripts/build-plugins.js --force --prune-dev

# ── Stage 2: hub ──
FROM node:20-alpine
WORKDIR /app
# Python: bruno-syncer backend'i (FastAPI/uvicorn) için. Alpine paket deposu.
RUN apk add --no-cache python3
COPY package.json ./
RUN npm install --omit=dev
COPY src/ ./src/
COPY public/ ./public/
COPY plugins.json ./
COPY --from=plugin-builder /build/plugins/ ./plugins/

# bruno-syncer venv'i: plugins.json backend'i `.venv/bin/python` ile başlatır
# (cwd: plugins/bruno-syncer). venv taşınabilir olmadığı için çalışacağı yolda
# kurulur; bağımlılıklar pyproject.toml'dan gelir (PyPI).
RUN python3 -m venv plugins/bruno-syncer/.venv \
 && plugins/bruno-syncer/.venv/bin/pip install --no-cache-dir -e plugins/bruno-syncer

# File Drop'un dosya dizini. k8s'te buraya kalıcı disk (PVC) bağlanır; bağlanmazsa dosyalar
# konteyner yeniden başlayınca kaybolur.
RUN mkdir -p /data/file-drop
ENV FILE_DROP_DIR=/data/file-drop

ENV PORT=4100
EXPOSE 4100
CMD ["node", "src/index.js"]
