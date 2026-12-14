# POC Hub

POC'ları **tek Deployment altında** çalıştıran plugin host. Her POC için ayrı
deployment/ingress yok; hub tek image, pluginler onun içinde:

- **Frontend'li pluginler** → build çıktısı (`dist/`) hub tarafından
  `/apps/<id>/` altından servis edilir.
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
    retro-board/   # plugin kaynak kodu
  plugins.json     # plugin manifest'i ← yeni app buraya eklenir
  scripts/build-plugins.js
  public/          # hub landing sayfası
  Dockerfile / Jenkinsfile / k8s/
```

## Lokal çalıştırma

```bash
npm install
node scripts/build-plugins.js      # retro-board dist'ini üretir
npm start                          # http://localhost:4100
```

Landing sayfasından plugin'e tıkla → backend otomatik başlar, istek proxy'lenir.

## Yeni plugin ekleme

1. `plugins/<id>/` altına uygulamanın kaynağını koy
2. `plugins.json`'a kaydet:

```json
{
  "id": "bruno-syncer",
  "name": "Bruno Syncer",
  "description": "Swagger ↔ Bruno senkronizasyon",
  "root": "plugins/bruno-syncer",
  "dist": "plugins/bruno-syncer/dist",
  "backend": {
    "enabled": true,
    "command": "uvicorn",
    "args": ["bruno_syncer.server:app", "--port", "4102"],
    "port": 4102
  }
}
```

3. Frontend pluginse vite `base` ayarını `/apps/<id>/` yap (config değişikliği).
4. Pipeline'ı çalıştır — hub image'ı yeniden build olur, tek deployment.

## Trade-off'lar

- **Ortak kader:** tüm pluginler aynı pod'da; bir crash restart'ı hepsini etkileyebilir.
- **Plugin ekleme = image rebuild** (sonraki adım: hub açılışta plugin'leri dışarıdan çeksin).
- **State:** in-memory pluginler pod restart'ında veri kaybeder (retro-board odaları gibi).
