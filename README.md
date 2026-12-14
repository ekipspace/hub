# POC Hub

POC'ları **tek Deployment altında** çalıştıran plugin host. Her POC için ayrı
deployment/ingress yok; hub tek image, pluginler onun içinde:

- **Frontend'li pluginler** → `plugins.json`'daki `dist` klasörü hub tarafından
  `/apps/<id>/` altından servis edilir. Bu klasör ya bir build çıktısıdır
  (retro-board, Vite) ya da elle yazılıp commit edilmiş statik dosyalardır
  (text-diff, dev-toolbox, mock-api).
- **Backend'li pluginler** → hub tarafından child process olarak spawn edilir,
  `/apps/<id>/api/*` ve `/apps/<id>/ws` child'a proxy'lenir (lazy start).
- Aynı origin sayesinde pluginlerdeki göreli yollar (`/api/...`, `/ws`)
  **kod değişikliği gerektirmez**.

## Yapı

```
hub/
  src/
    index.js       # HTTP server + proxy + statik servis
    registry.js    # plugins.json yükleyici
    supervisor.js  # child process spawn/health/log yönetimi
  plugins/
    retro-board/   # Vue 3 (Vite build) + Node WS backend
    bruno-syncer/  # Python (FastAPI) backend, frontend'i backend servis eder
    mock-api/      # statik frontend (public/) + bağımlılıksız Node backend
    text-diff/     # sadece statik frontend (dist/ commit'li)
    dev-toolbox/   # sadece statik frontend (dist/ commit'li)
  plugins.json     # plugin manifest'i ← yeni app buraya eklenir
  scripts/build-plugins.js  # build'li pluginleri derler, statikleri doğrular
  public/          # hub landing sayfası
  Dockerfile / Jenkinsfile / k8s/
```

## Lokal çalıştırma

```bash
npm install
node scripts/build-plugins.js      # retro-board dist'ini üretir, statikleri doğrular

# bruno-syncer backend'i Python'dır; plugins.json onu .venv/bin/python ile başlatır
python3 -m venv plugins/bruno-syncer/.venv
plugins/bruno-syncer/.venv/bin/pip install -e plugins/bruno-syncer

npm start                          # http://localhost:4100
```

Landing sayfasından plugin'e tıkla → backend otomatik başlar, istek proxy'lenir.

## Yeni plugin ekleme

1. `plugins/<id>/` altına uygulamanın kaynağını koy
2. `plugins.json`'a kaydet (yollar repo köküne göredir):

```json
{
  "id": "mock-api",
  "name": "Mock API",
  "description": "Sahte endpoint'ler",
  "root": "plugins/mock-api",
  "dist": "plugins/mock-api/public",
  "backend": {
    "enabled": true,
    "command": "node",
    "args": ["server.js"],
    "port": 4103
  }
}
```

3. Pipeline'ı çalıştır — hub image'ı yeniden build olur, tek deployment.

### Frontend: dosyalar image'a nasıl girer

`scripts/build-plugins.js` plugin'in türüne `package.json`'daki `build`
script'ine bakarak karar verir:

| Tür | Koşul | Ne yapmalısın |
| --- | --- | --- |
| **Build'li** (retro-board) | `plugins/<id>/package.json` içinde `scripts.build` var | `dist` build çıktısını göstersin; vite `base` ayarını `/apps/<id>/` yap. Image build'i `npm install && npm run build` çalıştırır, dist'i commit etmen gerekmez. |
| **Statik** (text-diff, dev-toolbox, mock-api) | `build` script'i (veya `package.json`) yok | Dosyaları elle yaz, **git'e commit et**, `dist` o klasörü göstersin (adı `dist` olmak zorunda değil). İçinde `index.html` olmalı. |
| **Backend'den servis** (bruno-syncer) | `"dist": null`, `"pathRewrite": true` | HTML'i backend `/` altından döner; hub mutlak yolları `/apps/<id>/` ile yeniden yazar. |

Her iki frontend türünde de `dist/index.html` bulunamazsa script hata verir ve
image build'i durur — eksik dosya sessizce 404'e dönüşmez. `.dockerignore`
`dist` klasörlerini **dışlamaz** (statik pluginlerin kaynağı orada); yeni bir
ignore kuralı eklerken commit'li statik dosyaları kapsamadığından emin ol.

### Backend: runtime image'da ne var

Final image `node:20-alpine` + Python 3 (Alpine paketi).

- **Node backend:** bağımlılık gerekmiyorsa (mock-api) yapılacak bir şey yok.
  Build'li pluginlerde `npm install` plugin klasöründe çalışır ve build'den
  sonra `npm prune --omit=dev` uygulanır; bu yüzden **backend'in runtime'da
  `require` ettiği paketler `dependencies`'te, yalnızca build'de bundle edilen
  frontend kütüphaneleri `devDependencies`'te** olmalı (retro-board: `ws` ↔
  vue/naive-ui/vite…). `build` script'i olmayan bir plugin için `npm install`
  çalıştırılmaz.
- **Python backend:** `Dockerfile` stage 2, `plugins/bruno-syncer/.venv`
  venv'ini kurup `pip install -e plugins/bruno-syncer` ile bağımlılıkları
  `pyproject.toml`'dan yükler. Yeni bir Python plugin'i için aynı adımı
  Dockerfile'a ekle ve `plugins.json`'da `command` olarak o venv'in
  `python`'unu ver (`cwd` plugin klasörü olmalı).

## Deployment

`Jenkinsfile`: plugin frontend build → `docker build` → push → `kubectl apply`.

`docker build` iki aşamalıdır: stage 1 pluginleri derler/doğrular, stage 2 hub'ı,
Python'u ve bruno-syncer venv'ini kurar. Build sırasında şu kaynaklara erişim
gerekir (Jenkins agent'ı kurumsal ağdaysa proxy/mirror buna göre ayarlanmalı):

- Docker Hub — `node:20-alpine`
- npm registry — hub ve retro-board bağımlılıkları
- Alpine paket deposu (`dl-cdn.alpinelinux.org`) — `apk add python3`
- PyPI (`pypi.org`, `files.pythonhosted.org`) — bruno-syncer bağımlılıkları

## Trade-off'lar

- **Ortak kader:** tüm pluginler aynı pod'da; bir crash restart'ı hepsini etkileyebilir.
- **Plugin ekleme = image rebuild** (sonraki adım: hub açılışta plugin'leri dışarıdan çeksin).
- **State:** in-memory pluginler pod restart'ında veri kaybeder (retro-board odaları gibi).
