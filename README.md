# POC Hub

POC'ları **tek Deployment altında** çalıştıran plugin host. Her POC için ayrı
deployment/ingress yok; hub tek image, pluginler onun içinde:

- **Frontend'li pluginler** → `plugins.json`'daki `dist` klasörü hub tarafından
  `/apps/<id>/` altından servis edilir. Bu klasör ya bir build çıktısıdır
  (retro-board, Vite) ya da elle yazılıp commit edilmiş statik dosyalardır
  (text-diff, dev-toolbox, mock-api, file-drop). Kodu başka bir repoda yaşayan plugin
  (gamehub) build sırasında oradan çekilir.
- **Backend'li pluginler** → hub tarafından child process olarak spawn edilir,
  `/apps/<id>/api/*` ve `/apps/<id>/ws` child'a proxy'lenir (lazy start).
- Pluginler kendi API'lerine ve ortak dosyalara **göreli yolla** gider
  (`api/...`, `ws`, `../../assets/hub.css`); aynı dosyalar hub altında da
  GitHub Pages kopyasında da çalışır.

## Yapı

```
hub/
  src/
    index.js        # HTTP server + proxy + statik servis
    registry.js     # plugins.json yükleyici
    supervisor.js   # child process spawn/health/log yönetimi
    return-link.js  # ortak kabuğu kullanmayan pluginlere "Hub" dönüş bağlantısı
  plugins/
    retro-board/   # Vue 3 (Vite build) + Node WS backend
    bruno-syncer/  # Python (FastAPI) backend, frontend'i backend servis eder
    mock-api/      # statik frontend (public/) + bağımlılıksız Node backend
    file-drop/     # statik frontend (public/) + bağımlılıksız Node backend; dosyalar diskte
    text-diff/     # sadece statik frontend (dist/ commit'li)
    dev-toolbox/   # sadece statik frontend (dist/ commit'li)
    gamehub/       # Kıraathane; repoda yok, build sırasında kendi reposundan çekilir
  plugins.json      # plugin manifest'i ← yeni app buraya eklenir
  public/
    index.html      # hub kataloğu
    assets/         # ortak tasarım sistemi: hub.css, icons.svg, fontlar; hub-config.json
  scripts/
    build-plugins.js   # build'li pluginleri derler, statikleri doğrular
    build-pages.js     # GitHub Pages için statik kopya (dist/)
    supabase-env.js    # derleme ortamındaki Supabase ayarını okur ve doğrular
    sync-mock-engine.js  # Mock API motorunu Edge Function'a kopyalar
    preview-pages.js   # dist/ çıktısını /hub/ altında lokal sunar
  supabase/
    migrations/     # veritabanı şeması ve fonksiyonları (SQL)
    functions/      # Edge Function'lar (gifs, mock, files)
    config.jsonc    # Supabase CLI ayarı
  PRODUCT.md / DESIGN.md   # ürün ve tasarım kaydı (Impeccable)
  .claude/ .impeccable/    # Impeccable skill'i, ajanları ve ayarı
  Dockerfile / Jenkinsfile / k8s/
  .github/workflows/pages.yml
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
  "description": "Backend beklemeden sahte endpoint: şablonlu JSON, gecikme ve durum kodu.",
  "icon": "mock-api",
  "pages": false,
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

   - `description`: katalogda görünür; aracın ne yaptığını bir cümleyle söyle.
   - `icon`: `public/assets/icons.svg` içindeki bir sembolün adı. Yeni araç için oraya bir
     `<symbol>` ekle (24x24, sadece çizgi, 1.6 kalınlık); yoksa genel `tool` ikonu çıkar.
   - `enabled`: `false` yazarsan plugin kapalıdır: katalogda listelenmez, derlenmez, sunulmaz
     (tam hub'da da Pages kopyasında da). Yayına almaya hazır olmayan bir plugini `main`'de
     bekletmek içindir; açmak için satırı sil. Kapalı plugini lokalde denemek için:
     `HUB_ENABLE_PLUGINS=<id> npm run build:plugins`, sonra aynı değişkenle `npm start`.
   - `pages`: GitHub Pages kopyasında ne olacağı. `true` tarayıcıda tam çalışır, `"local"`
     backend'i var ama onsuz da çalışır, `"supabase"` sunucu işini orada Supabase görür
     ([Supabase](#supabase); ayarlı değilse `"local"` gibi davranır), `"supabase-only"` aynısıdır
     ama tek cihaz modu yoktur (ayarlı değilse `false` gibi davranır), `false` sunucu şart
     (katalogda "Sunucu gerekir" yazar). Yazmazsan backend'i olmayan plugin `true`, diğerleri
     `false` sayılır.
3. Arayüzü ortak tasarım sistemiyle kur: [Tasarım](#tasarım).
4. Yollar göreli olsun. Plugin `/apps/<id>/` altında da, Pages'te `/hub/apps/<id>/` altında da
   açılır: `../../assets/hub.css` yaz, `/assets/hub.css` yazma. Vite kullanıyorsan `base: "./"`.
5. Pipeline'ı çalıştır — hub image'ı yeniden build olur, tek deployment.

### Frontend: dosyalar image'a nasıl girer

`scripts/build-plugins.js` plugin'in türüne `package.json`'daki `build`
script'ine bakarak karar verir:

| Tür | Koşul | Ne yapmalısın |
| --- | --- | --- |
| **Build'li** (retro-board) | `plugins/<id>/package.json` içinde `scripts.build` var | `dist` build çıktısını göstersin; vite `base` ayarı `"./"` olsun (hub'da da Pages'te de çalışsın). Image build'i `npm install && npm run build` çalıştırır, dist'i commit etmen gerekmez. |
| **Dış kaynaklı** (gamehub) | `plugins.json`'da `source` var | Aşağıya bak: [Başka bir repodaki uygulamayı plugin yapmak](#başka-bir-repodaki-uygulamayı-plugin-yapmak). |
| **Statik** (text-diff, dev-toolbox, mock-api, file-drop) | `build` script'i (veya `package.json`) yok | Dosyaları elle yaz, **git'e commit et**, `dist` o klasörü göstersin (adı `dist` olmak zorunda değil). İçinde `index.html` olmalı. |
| **Backend'den servis** (bruno-syncer) | `"dist": null`, `"pathRewrite": true` | HTML'i backend `/` altından döner; hub mutlak yolları `/apps/<id>/` ile yeniden yazar. |

Her iki frontend türünde de `dist/index.html` bulunamazsa script hata verir ve
image build'i durur — eksik dosya sessizce 404'e dönüşmez. `.dockerignore`
`dist` klasörlerini **dışlamaz** (statik pluginlerin kaynağı orada); yeni bir
ignore kuralı eklerken commit'li statik dosyaları kapsamadığından emin ol.

### Başka bir repodaki uygulamayı plugin yapmak

> **Gamehub şu an kapalı** (`plugins.json`'da `"enabled": false`): entegrasyon hazır ama yayına
> alınmadı. Katalogda görünmez, derlenmez. Açmak için o satırı silip PR açmak yeter; lokalde
> denemek için `HUB_ENABLE_PLUGINS=gamehub` kullan (yukarıda, `enabled`).

Gamehub, [Kıraathane](https://github.com/emirbugrataskin/kiraathane) uygulamasının kendisidir.
Kodu kendi reposunda kalır ve orada kendi sitesi olarak yayınlanmaya devam eder; hub onu
belirli bir commit'ten çekip kendi altında derler:

```json
{
  "id": "gamehub",
  "root": "plugins/gamehub",
  "dist": "plugins/gamehub/dist",
  "returnLink": "home",
  "source": {
    "repo": "https://github.com/emirbugrataskin/kiraathane",
    "commit": "<tam commit kimliği>"
  },
  "build": {
    "args": ["--base", "./"],
    "supabase": { "url": "VITE_SUPABASE_URL", "key": "VITE_SUPABASE_PUBLISHABLE_KEY" }
  },
  "backend": { "enabled": false }
}
```

- `source`: `scripts/build-plugins.js` repoyu bu commit'te `root` klasörüne çeker
  (`git fetch --depth 1`), `npm ci` ve `npm run build` çalıştırır. Klasör `.gitignore`'dadır,
  hub reposuna girmez. Dal adı yazılmaz, tam commit kimliği yazılır: aynı hub commit'i her
  zaman aynı Gamehub'ı üretir. **Kıraathane'deki bir değişikliği hub'a almak için bu kimliği
  yeni commit'le değiştir** ve PR aç.
- Git submodule kullanılmadı, çünkü Kıraathane reposu SHA-256 nesne biçiminde, hub ise SHA-1;
  git bu ikisini submodule olarak bağlayamıyor.
- `build.args`: `npm run build -- --base ./`. Çıktıdaki yollar göreli olur ve hub'ın altında da
  Pages kopyasında da çalışır. Derlenen `index.html` kökten başlayan bir adres (`/assets/...`)
  içerirse derleme durur.
- `build.supabase`: uygulama Supabase ayarını çalışma anında okumuyor, derlemesine gömüyorsa
  ortamdaki `SUPABASE_URL` ve `SUPABASE_PUBLISHABLE_KEY` bu adlarla build'e verilir. Ayar
  yoksa Gamehub tek tarayıcı modunda derlenir. Hangi ayarla derlendiği `dist/hub-build.json`'a
  yazılır; ayar değişince `--force` olmadan da yeniden derlenir, `build-pages.js` de uyuşmazlıkta durur.
- `returnLink: "home"`: kendi görünümünü getiren plugine eklenen sağ alttaki "Hub" bağlantısı
  yalnızca giriş ekranında durur. Gamehub telefonda oynanır; sabit bir düğme oyun ekranının
  üstüne binmesin ve yanlışlıkla oyundan çıkarmasın.
- Uygulamanın `package.json` içindeki `engines.node` sürümü build makinesinde yoksa derleme
  ne gerektiğini söyleyerek durur (Kıraathane Node 22 ister).

Lokalde üzerinde çalışmak için `plugins/gamehub` içinde istediğin commit'e geçebilirsin; ama
`build-plugins.js` her çalıştığında klasörü `plugins.json`'daki commit'e geri getirir.

### Backend: runtime image'da ne var

Final image `node:20-alpine` + Python 3 (Alpine paketi).

- **Node backend:** bağımlılık gerekmiyorsa (mock-api) yapılacak bir şey yok.
  Build'li pluginlerde `npm install` plugin klasöründe çalışır ve build'den
  sonra `npm prune --omit=dev` uygulanır; bu yüzden **backend'in runtime'da
  `require` ettiği paketler `dependencies`'te, yalnızca build'de bundle edilen
  frontend kütüphaneleri `devDependencies`'te** olmalı (retro-board: `ws` ↔
  vue/naive-ui/vite…). `build` script'i olmayan bir plugin için `npm install`
  çalıştırılmaz. Backend'i olmayan build'li pluginde (gamehub) build'den sonra
  `node_modules` tümüyle silinir; image'a yalnızca `dist` ve kaynak gider.
- **Python backend:** `Dockerfile` stage 2, `plugins/bruno-syncer/.venv`
  venv'ini kurup `pip install -e plugins/bruno-syncer` ile bağımlılıkları
  `pyproject.toml`'dan yükler. Yeni bir Python plugin'i için aynı adımı
  Dockerfile'a ekle ve `plugins.json`'da `command` olarak o venv'in
  `python`'unu ver (`cwd` plugin klasörü olmalı).

## Supabase

GitHub Pages kopyasında Node sunucusu yoktur. Orada sunucu isteyen işleri bir
[Supabase](https://supabase.com) projesi görür (free plan yeterli). Tam hub (Kubernetes) bundan
etkilenmez; kendi plugin backend'lerini kullanmaya devam eder.

| Plugin | Supabase'te ne var |
| --- | --- |
| Retro Board | Odalar ve kartlar Postgres'te, canlı senkron Realtime Broadcast ile, katılımcılar Presence ile, GIF araması `gifs` Edge Function'ında |
| Mock API | Endpoint tanımları Postgres'te, mock adresleri `mock` Edge Function'ında (`https://<ref>.supabase.co/functions/v1/mock/<id>/...`), veri üretici tarayıcıda |
| File Drop | Dosyalar özel `file-drop` Storage bucket'ında, kayıtlar (ad, parola özeti, bitiş) Postgres'te; yükleme ve indirme adreslerini parolayı denetleyen `files` Edge Function'ı verir |
| Gamehub | Yalnızca Realtime: masadaki cihazlar `room:<kod>` kanalında Broadcast ve Presence ile konuşur. Tablo, fonksiyon ya da migration yok; oyunun hakemi masayı açan kişinin tarayıcısı |

Supabase ayarlı değilse ya da ağdan ulaşılamıyorsa Retro Board tek cihaz moduna düşer. Mock API
ayarsız kopyada yer almaz (katalogda "Sunucu gerekir"); ulaşılamadığında yalnızca veri üretici çalışır.
File Drop da ayarsız kopyada yer almaz.

Gamehub'ın backend'i hiç yoktur, bu yüzden **tam hub'da da** cihazlar arası oyun için Supabase'e
ihtiyaç duyar: ayar image derlenirken verilir ([Deployment](#deployment)). Ayarsız derlemede
masa yalnızca aynı tarayıcının sekmeleri arasında çalışır. Gamehub hub'ın Supabase projesini
kullanır; Kıraathane'nin kendi sitesi başka bir projeye bağlıysa iki adresten girenler aynı
masada buluşmaz (masa kodları ayrı projelerde ayrı kanallardır).

Mock API'de endpoint listesi bir **çalışma alanına** aittir. Alan ilk açılışta tarayıcıda
üretilir ve adreste taşınır (`?ws=...`); "Alan linkini kopyala" ile paylaşılan herkes aynı listeyi
görür ve düzenler. Tam hub'daki gibi herkese ortak tek bir liste yoktur, çünkü statik kopya
internete açıktır.

### Kurulum (bir kez)

1. [supabase.com](https://supabase.com/dashboard) üzerinde bir proje aç. Bölge olarak Frankfurt
   (`eu-central-1`) yakın olandır. Veritabanı parolasını sakla.
2. GitHub'da repo ayarlarında, **Settings > Secrets and variables > Actions** altına ekle:

   | Tür | Ad | Değer |
   | --- | --- | --- |
   | Variable | `SUPABASE_PROJECT_REF` | Proje kimliği: `https://<ref>.supabase.co` içindeki `<ref>` |
   | Variable | `SUPABASE_URL` | `https://<ref>.supabase.co` |
   | Variable | `SUPABASE_PUBLISHABLE_KEY` | Project Settings > API Keys altındaki `sb_publishable_...` anahtarı |
   | Secret | `SUPABASE_ACCESS_TOKEN` | [Hesap erişim anahtarı](https://supabase.com/dashboard/account/tokens) |
   | Secret | `SUPABASE_DB_PASSWORD` | Veritabanı parolası |

3. **Actions > Deploy Supabase > Run workflow** ile şemayı ve fonksiyonları kur. Sonraki
   değişiklikler `supabase/` altındaki bir dosya `main`'e girince kendiliğinden uygulanır.
4. **Actions > Deploy to GitHub Pages > Run workflow** ile siteyi yeniden derle. Katalogda
   Retro Board'un etiketi "Tek cihaz modu" yerine, Mock API'ninki "Sunucu gerekir" yerine
   "Canlı" olur.
5. İsteğe bağlı, GIF araması için: `supabase secrets set GIPHY_API_KEY=... --project-ref <ref>`
   (ya da panelde Edge Functions > Secrets). Anahtar yoksa GIF düğmesi görünmez.

`SUPABASE_URL` ve `SUPABASE_PUBLISHABLE_KEY` gizli değildir: `scripts/build-pages.js` onları
`dist/assets/hub-config.json` dosyasına yazar ve tarayıcıya gider. Gizli anahtarı
(`sb_secret_...`, `service_role`) buraya koyarsan derleme durur.

### Veri nasıl korunuyor

Hub'da hesap yok; oda ya da çalışma alanı kimliği (uuid) linki bilenin girdiği anahtardır.
Yayınlanabilir anahtar herkese açık olduğu için tablolara doğrudan erişim kapalıdır (RLS açık,
politika yok). İstemci yalnızca `retro_*` ve `mock_*` fonksiyonlarını çağırabilir; onlar kimliği
ister ve sınırları uygular (Retro: kart 500 karakter, oda başına 500 kart, 2-5 kolon; Mock API:
body 20.000 karakter, gecikme en çok 10 sn, alan başına 100 endpoint). Yeni bir plugin Supabase
kullanacaksa aynı düzeni izlesin: tablo kapalı, erişim fonksiyonla.

File Drop'ta dosyalar özel bir bucket'tadır; tarayıcı bucket'a anahtarla erişemez. Linki
bilen yalnızca adı, boyutu ve bitiş tarihini görür (`file_drop_info`). Dosyayı almak için parola
gerekir: `files` Edge Function'ı parolayı denetler (bcrypt; 5 hatalı denemede 10 dakika kilit) ve
60 saniyelik imzalı bir indirme adresi döner. Satır açma ve parola denetimi yalnızca gizli
anahtarla (Edge Function) çağrılabilir; gizli anahtar tarayıcıya gitmez. İstenirse
`FILE_DROP_ALLOWED_ORIGINS` secret'ı (virgülle ayrılmış kaynaklar) ile fonksiyon yalnızca Pages
adresinden çağrılabilir hâle getirilir.

Mock adresleri bilerek herkese açıktır (frontend'ler anahtarsız çağırır): adresteki 16 haneli
kimliği bilen çağırabilir. Gerçek ya da gizli veri mock body'sine konmamalı.

### Free planın sınırları

- **Duraklatma:** bir hafta az kullanılan proje duraklatılır. `Supabase keepalive` iş akışı her
  gün küçük bir sorgu atar. Yine de duraklarsa panelden "Resume project" ile verisiyle geri gelir.
- **Yedek yok.** Retro kartları kalıcı kayıt sayılmamalı; saklanacaksa PDF alın.
- **Saklama süresi:** 30 gün dokunulmayan odalar ve 30 gündür ne çağrılan ne düzenlenen mock'lar
  her gece silinir (`pg_cron`, migration içinde).
- **File Drop:** dosyalar 7 gün sonra silinir. Storage nesneleri SQL'den silinemediği için temizlik
  cron'da değil `files` fonksiyonundadır: her yüklemede süresi dolanlardan küçük bir parti silinir.
  3 saatte yüklenmeyen paylaşımlar ve satırı olmayan nesneler de aynı temizlikte gider.
- 1 GB Storage, dosya başına 50 MB (File Drop). Bucket 900 MB'ı geçemez: yüklenmiş dosyalar
  gerçek boyutlarıyla, henüz yüklenmemiş paylaşımlar 50 MB sayılır; sınıra gelince yeni yükleme
  reddedilir.
- 500 MB veritabanı, 200 eşzamanlı Realtime bağlantısı, ayda 2 milyon Realtime mesajı, ayda
  500.000 Edge Function çağrısı. Gamehub'da her oyuncu ve her TV ekranı bir Realtime
  bağlantısıdır; oyun trafiği mesaj kotasından düşer.
  Her mock çağrısı bir Edge Function çağrısıdır; bir mock'u sürekli yoklayan (polling) bir
  frontend bu kotayı tüketebilir. Panelin kendi liste yenilemesi kotaya girmez.
- Edge Function, özel alan adı olmayan projede `text/html` yanıtı `text/plain` yapar; JSON ve düz
  metin mock'ları etkilenmez.

### Mock API motoru

Şablon ve veri üretici tek dosyadadır: `plugins/mock-api/public/engine.mjs`. Node backend'i,
panel ve `mock` Edge Function aynı kodu kullanır. Edge Function yalnızca `supabase/functions`
altını paketleyebildiği için orada bir kopya durur; motoru değiştirince
`node scripts/sync-mock-engine.js` çalıştır. Kopya eskiyse Pages derlemesi ve Supabase dağıtımı durur.

### Lokal deneme

Docker gerekir. Mac'te Docker Desktop yerine [Colima](https://github.com/abiosoft/colima) yeterli
(arayüz ve lisans gerektirmez). Bir kez kurulur; bilgisayar yeniden açılınca yalnızca
`colima start` gerekir:

```bash
brew install colima docker
colima start --cpu 4 --memory 6 --disk 60 --vm-type vz --mount-type virtiofs
```

Supabase CLI ayrıca kurulmaz: `npx supabase@3.6.0` CI'daki sürümün aynısını indirir. İlk `start`
Supabase imajlarını çeker (birkaç GB, birkaç dakika).

```bash
npx supabase@3.6.0 start      # lokal yığın; migration'lar uygulanır, adres ve anahtarı yazar
export SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_PUBLISHABLE_KEY=<yazdığı PUBLISHABLE_KEY>
npm run build:plugins         # Gamehub bu ayarla derlenir (ayar değiştiyse yeniden)
npm run build:pages
npm run preview:pages         # http://localhost:4173/hub/
node scripts/e2e-file-drop.js # File Drop'un Supabase tarafı: yükleme, parola, kilit, erişim, kota, temizlik
npx supabase@3.6.0 db reset   # şemayı migration'lardan baştan kur
npx supabase@3.6.0 stop       # yığını durdur (veri kalır); Docker'ı da kapatmak için: colima stop
```

- File Drop'u tarayıcıda denemek için `http://localhost:4173/hub/apps/file-drop/`. Dosyalar lokal
  yığının Storage'ına gider.
- Edge Function kodunu (`supabase/functions/`) değiştirdiysen yeni kodu yüklemek için:
  `docker restart supabase_edge_runtime_hub`.
- CLI "Cannot connect to the Docker daemon" derse Colima kapalıdır (`colima start`). Açıkken de
  bulamıyorsa: `export DOCKER_HOST=unix://$HOME/.colima/default/docker.sock`.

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
- **Tek istisna Gamehub:** Kıraathane kendi görünümüyle, olduğu gibi açılır (koyu tema, kendi
  fontları; onlar da pakete gömülüdür). Hub yalnızca giriş ekranına "Hub" dönüş bağlantısını ekler.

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
| Retro Board | Supabase ayarlıysa canlı; değilse tek cihaz modunda çalışır (pano tarayıcıda saklanır, canlı oda yok) |
| Gamehub | Şu an kapalı, katalogda yok. Açıldığında: Supabase ayarlıysa cihazlar arası oynanır; değilse yalnızca aynı tarayıcının sekmeleri arasında |
| Mock API | Supabase ayarlıysa çalışır; değilse katalogda "Sunucu gerekir" olarak görünür |
| File Drop | Supabase ayarlıysa çalışır (dosyalar Supabase Storage'da); değilse katalogda "Sunucu gerekir" olarak görünür |
| Bruno Syncer | Katalogda "Sunucu gerekir" olarak görünür, açılmaz |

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

**Yayınlamadan önce lokalde görmek** (ilk komut Gamehub'ı kendi reposundan çeker ve derler;
Node 22 ve GitHub erişimi gerekir):

```bash
npm run build:plugins
```

```bash
npm run build:pages
```

```bash
npm run preview:pages
```

`http://localhost:4173/hub/` adresi, yayındakiyle aynı alt yolun altında aynı dosyaları sunar.

Özel alan adı kullanacaksan (`hub.ekipspace.dev` gibi) Settings → Pages → Custom domain'e yaz;
bütün yollar göreli olduğu için kodda değişiklik gerekmez.

## Deployment

`Jenkinsfile`: plugin frontend build → `docker build` → push → `kubectl apply`.

`docker build` iki aşamalıdır: stage 1 pluginleri derler/doğrular, stage 2 hub'ı,
Python'u ve bruno-syncer venv'ini kurar. Build sırasında şu kaynaklara erişim
gerekir (Jenkins agent'ı kurumsal ağdaysa proxy/mirror buna göre ayarlanmalı):

- Docker Hub — `node:22-alpine` (plugin build'i), `node:20-alpine` (hub)
- npm registry — hub, retro-board ve gamehub bağımlılıkları
- GitHub (`github.com`) — Gamehub'ın kaynağı `plugins.json`'daki commit'ten çekilir
- Alpine paket deposu (`dl-cdn.alpinelinux.org`) — `apk add git`, `apk add python3`
- PyPI (`pypi.org`, `files.pythonhosted.org`) — bruno-syncer bağımlılıkları

Jenkins'in ilk adımı (`node scripts/build-plugins.js --force`) agent'ın kendi Node'uyla
çalışır; Gamehub açıldığında agent'ta **Node 22** ve GitHub erişimi gerekir. Yoksa adım ne
gerektiğini söyleyerek durur. Gamehub kapalıyken (bugün) derlenmez ve bunlar gerekmez.

**File Drop'un dosyaları** tam hub'da diskte durur (`FILE_DROP_DIR`, image'da `/data/file-drop`).
`k8s/deployment.yaml` bu dizine 5Gi'lik bir `PersistentVolumeClaim` bağlar; böylece pod yeniden
başlayınca dosyalar kaybolmaz. Disk `ReadWriteOnce` olduğu için Deployment tek replikada kalır ve
`Recreate` stratejisiyle güncellenir (yeni pod, eskisi kapanınca açılır; kısa bir kesinti olur).
Etkin dosyaların toplamı varsayılan 4 GB'ı (`FILE_DROP_MAX_TOTAL_BYTES`) geçerse yeni yükleme
reddedilir. Lokalde `FILE_DROP_DIR` verilmezse dosyalar `plugins/file-drop/data/` altına yazılır
(`.gitignore` ve `.dockerignore` sayesinde git'e de image'a da girmez).

**Gamehub'ın tam hub'da cihazlar arası çalışması için** Supabase ayarı image derlenirken
verilir. İkisi de tarayıcıya giden, gizli olmayan değerlerdir ([Supabase](#supabase)):

```bash
docker build --build-arg SUPABASE_URL=https://<ref>.supabase.co \
             --build-arg SUPABASE_PUBLISHABLE_KEY=sb_publishable_... .
```

`Jenkinsfile` bu iki değeri Jenkins ortamında tanımlıysa kendisi geçirir. Verilmezse Gamehub
tek tarayıcı modunda derlenir. Kurumsal ağdan `*.supabase.co` adresine (WebSocket dahil)
ulaşılabildiği ayrıca doğrulanmalı.

## Trade-off'lar

- **Ortak kader:** tüm pluginler aynı pod'da; bir crash restart'ı hepsini etkileyebilir.
- **Plugin ekleme = image rebuild** (sonraki adım: hub açılışta plugin'leri dışarıdan çeksin).
- **State:** in-memory pluginler pod restart'ında veri kaybeder (retro-board odaları gibi).
