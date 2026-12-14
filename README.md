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
    index.js        # HTTP server + proxy + statik servis
    registry.js     # plugins.json yükleyici
    supervisor.js   # child process spawn/health/log yönetimi
    return-link.js  # ortak kabuğu kullanmayan pluginlere "Hub" dönüş bağlantısı
  plugins/
    retro-board/    # plugin kaynak kodu
  plugins.json      # plugin manifest'i ← yeni app buraya eklenir
  public/
    index.html      # hub kataloğu
    assets/         # ortak tasarım sistemi: hub.css, icons.svg, fontlar
  scripts/
    build-plugins.js   # build adımı olan plugin frontend'lerini derler
    build-pages.js     # GitHub Pages için statik kopya (dist/)
    preview-pages.js   # dist/ çıktısını /hub/ altında lokal sunar
  PRODUCT.md / DESIGN.md   # ürün ve tasarım kaydı (Impeccable)
  .claude/ .impeccable/    # Impeccable skill'i, ajanları ve ayarı
  Dockerfile / Jenkinsfile / k8s/
  .github/workflows/pages.yml
```

## Lokal çalıştırma

```bash
npm install
node scripts/build-plugins.js      # dist'i olmayan plugin frontend'lerini derler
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
  "description": "Swagger/OpenAPI tanımlarını Bruno koleksiyonlarıyla eşitler.",
  "icon": "bruno-syncer",
  "pages": false,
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

   - `description`: katalogda görünür; aracın ne yaptığını bir cümleyle söyle.
   - `icon`: `public/assets/icons.svg` içindeki bir sembolün adı. Yeni araç için oraya bir
     `<symbol>` ekle (24x24, sadece çizgi, 1.6 kalınlık); yoksa genel `tool` ikonu çıkar.
   - `pages`: GitHub Pages kopyasında ne olacağı. `true` tarayıcıda tam çalışır, `"local"`
     backend'i var ama onsuz da çalışır, `false` sunucu şart (katalogda "Sunucu gerekir" yazar).
     Yazmazsan backend'i olmayan plugin `true`, diğerleri `false` sayılır.
3. Arayüzü ortak tasarım sistemiyle kur: [Tasarım](#tasarım).
4. Yollar göreli olsun. Plugin `/apps/<id>/` altında da, Pages'te `/hub/apps/<id>/` altında da
   açılır: `../../assets/hub.css` yaz, `/assets/hub.css` yazma. Vite kullanıyorsan `base: "./"`.
5. Pipeline'ı çalıştır — hub image'ı yeniden build olur, tek deployment.

## Tasarım

Hub'ın ve bütün pluginlerin tek bir görünümü var. Kurallar [`DESIGN.md`](DESIGN.md) içinde,
ürünün kimin için ne yaptığı [`PRODUCT.md`](PRODUCT.md) içinde; ikisi de
[Impeccable](https://impeccable.style) ile tutuluyor.

- **Tek kaynak:** [`public/assets/hub.css`](public/assets/hub.css). Renk, köşe, boşluk ve yazı
  oradaki CSS değişkenlerinden gelir; plugin kendi rengini ya da fontunu getirmez.
- **Ortak üst bar:** her plugin sayfası `.hub-bar` ile başlar: solda hub'a dönüş, yanında
  aracın ikonu ve adı, sağda sayfanın aksiyonları. En kısa örnek için
  [`plugins/text-diff/dist/index.html`](plugins/text-diff/dist/index.html) dosyasına bak.
- **İkonlar:** [`public/assets/icons.svg`](public/assets/icons.svg). Emoji ikon olarak kullanılmaz.
- **Fontlar pakete gömülü** (Geist, Geist Mono): kurumsal ağda dış font sunucusu gerekmez.

Impeccable repoda hazır gelir (`.claude/skills/impeccable`, `.claude/agents/impeccable-*.md`,
`.impeccable/config.json`). Claude Code'da bir arayüz işi için `/impeccable` yaz; `polish`,
`audit`, `critique` gibi alt komutları var. Düzenleme sırasında otomatik tasarım denetimi
istersen kendi makinende bir kez çalıştır (ayar `.claude/settings.local.json` dosyasına yazılır,
commit'lenmez):

```bash
.claude/skills/impeccable/scripts/impeccable hooks on
```

Elle denetim:

```bash
.claude/skills/impeccable/scripts/impeccable detect public plugins/text-diff/dist plugins/dev-toolbox/dist
```

## GitHub Pages'te yayınlamak

Pages sadece dosya sunar; hub'ın Node sunucusu ve plugin backend'leri orada çalışmaz. Bu yüzden
Pages'e hub'ın **statik kopyası** gider: katalog ve tarayıcıda çalışan pluginler. Bugün:

| Plugin | Pages'te |
| --- | --- |
| Text Diff, Dev Toolbox | Tam çalışır |
| Retro Board | Tek cihaz modunda çalışır (pano tarayıcıda saklanır, canlı oda yok) |
| Mock API, Bruno Syncer | Katalogda "Sunucu gerekir" olarak görünür, açılmaz |

Tam sürüm (Jenkins → Kubernetes) bundan etkilenmez; ikisi ayrı yollardır.

**Bir kereliğine kurulum** (`ekipspace/hub` reposunda yönetici yetkisiyle):

1. Repo → Settings → Pages → Build and deployment → Source: **GitHub Actions**.
2. Repo herkese açık değilse: özel repodan Pages yayınlamak organizasyonun GitHub Team ya da
   Enterprise planında olmasını gerektirir. Organizasyon → Settings → Member privileges →
   Pages creation altında üyelerin site oluşturmasına izin verildiğinden emin ol.
3. `main` dalına ilk push'tan sonra Settings → Environments → `github-pages` altında dağıtıma
   izinli dallarda `main` olduğunu kontrol et (GitHub bunu kendisi ekler).

**Yayınlama:** `main` dalına her push'ta [`pages.yml`](.github/workflows/pages.yml) plugin
frontend'lerini derler, `dist/` klasörünü üretir ve yayınlar. Elle tetiklemek için Actions →
Deploy to GitHub Pages → Run workflow. Site `https://ekipspace.github.io/hub/` adresinde açılır.

**Yayınlamadan önce lokalde görmek:**

```bash
npm run build:pages
```

```bash
npm run preview:pages
```

`http://localhost:4173/hub/` adresi, yayındakiyle aynı alt yolun altında aynı dosyaları sunar.

Özel alan adı kullanacaksan (`hub.ekipspace.dev` gibi) Settings → Pages → Custom domain'e yaz;
bütün yollar göreli olduğu için kodda değişiklik gerekmez.

## Trade-off'lar

- **Ortak kader:** tüm pluginler aynı pod'da; bir crash restart'ı hepsini etkileyebilir.
- **Plugin ekleme = image rebuild** (sonraki adım: hub açılışta plugin'leri dışarıdan çeksin).
- **State:** in-memory pluginler pod restart'ında veri kaybeder (retro-board odaları gibi).
