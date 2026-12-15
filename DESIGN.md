---
name: POC Hub
description: Ekibin küçük geliştirici araçları için tek adres; bütün pluginler aynı görünümü paylaşır.
colors:
  bg: "#f3f5f7"
  surface: "#ffffff"
  surface-sunken: "#f7f9fa"
  border: "#dfe4ea"
  border-strong: "#c3cbd6"
  ink: "#14213d"
  muted: "#56617a"
  accent: "#0f766e"
  accent-hover: "#0c5f59"
  accent-pressed: "#094b46"
  accent-soft: "#e2f2ef"
  accent-ring: "#bfe3dc"
  accent-ink: "#ffffff"
  ok: "#0a7d55"
  ok-soft: "#e3f5ec"
  ok-border: "#a9d8c3"
  warn: "#8a5a00"
  warn-soft: "#fdf1d3"
  warn-border: "#e6cf94"
  danger: "#b42318"
  danger-hover: "#932017"
  danger-soft: "#fdecea"
  danger-border: "#e7b5af"
  idle: "#aab3c2"
typography:
  headline:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  subtitle:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.005em"
  body:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  body-sm:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  control:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1
  label:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.5
  caption:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.5
  mono:
    fontFamily: "Geist Mono, ui-monospace, SF Mono, Menlo, Consolas, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.6
  mono-sm:
    fontFamily: "Geist Mono, ui-monospace, SF Mono, Menlo, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1
rounded:
  r-sm: "6px"
  r-md: "10px"
  r-lg: "14px"
  pill: "999px"
spacing:
  s1: "4px"
  s2: "8px"
  s3: "12px"
  s4: "16px"
  s5: "20px"
  s6: "24px"
  s7: "32px"
  s8: "48px"
components:
  hub-bar:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    height: "56px"
    padding: "0 24px"
  hub-mark:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-ink}"
    rounded: "8px"
    size: "28px"
  icon-tile:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
    rounded: "{rounded.r-md}"
    size: "40px"
  icon-tile-sm:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
    rounded: "7px"
    size: "28px"
  button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.r-md}"
    height: "36px"
    padding: "0 14px"
  button-hover:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.ink}"
  button-active:
    backgroundColor: "{colors.border}"
  button-disabled:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.idle}"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-ink}"
    typography: "{typography.control}"
    rounded: "{rounded.r-md}"
    height: "36px"
    padding: "0 14px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
    textColor: "{colors.accent-ink}"
  button-primary-active:
    backgroundColor: "{colors.accent-pressed}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    rounded: "{rounded.r-md}"
    height: "36px"
    padding: "0 14px"
  button-ghost-hover:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.ink}"
  button-danger:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.danger}"
    rounded: "{rounded.r-md}"
    height: "36px"
    padding: "0 14px"
  button-danger-hover:
    backgroundColor: "{colors.danger-soft}"
    textColor: "{colors.danger-hover}"
  button-sm:
    typography: "{typography.label}"
    rounded: "8px"
    height: "30px"
    padding: "0 10px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.r-md}"
    height: "36px"
    padding: "0 12px"
  input-disabled:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.muted}"
  textarea:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r-md}"
    padding: "10px 12px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r-lg}"
    padding: "20px"
  tool-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r-lg}"
    padding: "18px"
  chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r-md}"
    padding: "7px 14px 7px 7px"
  tab:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    typography: "{typography.control}"
    height: "38px"
    padding: "0 12px"
  tab-active:
    textColor: "{colors.accent}"
  seg:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.muted}"
    rounded: "{rounded.r-md}"
    padding: "3px"
  seg-btn-active:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "7px"
    height: "28px"
  badge:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.muted}"
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    height: "22px"
    padding: "0 8px"
  badge-accent:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
  badge-ok:
    backgroundColor: "{colors.ok-soft}"
    textColor: "{colors.ok}"
  badge-warn:
    backgroundColor: "{colors.warn-soft}"
    textColor: "{colors.warn}"
  badge-danger:
    backgroundColor: "{colors.danger-soft}"
    textColor: "{colors.danger}"
  kbd:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted}"
    typography: "{typography.mono-sm}"
    rounded: "{rounded.r-sm}"
    height: "22px"
    padding: "0 6px"
  code-block:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.ink}"
    typography: "{typography.mono}"
    rounded: "{rounded.r-md}"
    padding: "12px 14px"
  note:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.muted}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.r-md}"
    padding: "10px 12px"
  empty:
    textColor: "{colors.muted}"
    rounded: "{rounded.r-lg}"
    padding: "32px 20px"
  dialog:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r-lg}"
    width: "min(560px, calc(100vw - 32px))"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.accent-ink}"
    typography: "{typography.control}"
    rounded: "{rounded.r-md}"
    padding: "10px 16px"
---

# Design System: POC Hub

## Overview

**Creative North Star: "Toplanmış"**

Ad, sahibin seçtiği taslağın adıdır: eski hub'ın kart kataloğu duruyor, yalnızca toplandı. Serin gri bir zemin, üstünde ince çizgiyle çevrili beyaz yüzeyler, lacivert yazı ve tek bir teal. Teal yalnızca üç şeyi işaretler: yapılabilecek işi, seçili olanı ve aracın kendi ikonunu. Geri kalan her şey gri ve beyazdır; sayfada göze çarpan şey aracın adı ve ne yaptığını söyleyen cümledir.

Hub bir bina, her plugin onun bir odasıdır. Odaya girildiğinde aynı 56px üst bar, aynı yazı, aynı buton ve aynı alanlar karşılar; plugin kendi rengini ya da fontunu getirmez. Araçlar gün içinde bir iki dakikalığına, editörün ve terminalin yanında açılır; bu yüzden yüzey yer ve zaman harcayan süs taşımaz: gradyan yok, duran yüzeyde gölge yok, emoji ikon yok. Kategori alışkanlıkları olan emoji kutucukları, gradyan geçişleri ve her plugin için ayrı renk şeması bilerek reddedildi; sistem oyuncak gibi de, sıradan bir kurumsal yönetim paneli gibi de görünmemelidir.

Sistemin tek kaynağı `public/assets/hub.css` dosyasıdır; ikonlar `public/assets/icons.svg`, fontlar `public/assets/fonts/` içindedir ve hepsi pakete gömülüdür. Kurumsal ağda dış sunucular kapalı olabildiği için hiçbir sayfa dışarıdan font, betik ya da görsel çağırmaz. Bütün yollar görelidir (`../../assets/hub.css`); aynı dosyalar hub'da `/apps/<id>/`, GitHub Pages'te `/hub/apps/<id>/` altında değişmeden çalışır.

**Key Characteristics:**
- Serin gri zemin, beyaz yüzey, 1px ince çizgi; derinlik ton farkıyla kurulur, gölgeyle değil.
- Tek aksiyon rengi: teal. Durum renkleri yalnızca anlam taşıdıkları yerde görünür.
- Her şey Geist, kod ve sayılar Geist Mono; ikisi de pakete gömülü.
- Emoji yerine çizilmiş, tek çizgili ikon seti; aracın ikonu yumuşak teal bir karonun içinde durur.
- Her plugin sayfası aynı `.hub-bar` ile başlar.
- Yollar göreli, dış sunucu yok.

## Colors

Renksiz sayılacak kadar sakin bir gri ve beyaz zemin üstünde tek bir teal; yeşil, sarı ve kırmızı yalnızca durum bildirir.

### Primary
- **Teal** (`accent`, #0f766e): Birincil buton, seçili sekme, bağlantılar, odak halkası, imleç, hub işareti ve favori yıldızı. Üstündeki yazı `accent-ink` (#ffffff).
- **Koyu Teal** (`accent-hover` #0c5f59, `accent-pressed` #094b46): Birincil butonun ve bağlantıların üzerine gelinmiş ve basılı hâli.
- **Yumuşak Teal** (`accent-soft`, #e2f2ef): İkon karosunun zemini, `.badge--accent`, sürükle bırak ipucu.
- **Teal Halka** (`accent-ring`, #bfe3dc): Odaktaki alanın 3px dış halkası ve metin seçimi rengi.

### Neutral
- **Serin Gri Zemin** (`bg`, #f3f5f7): Sayfa zemini; ayrıca beyaz butonların hover zemini, `.seg` yuvası, nötr rozet ve devre dışı alan.
- **Beyaz Yüzey** (`surface`, #ffffff): Üst bar, kart, alan, buton, dialog.
- **Çökük Yüzey** (`surface-sunken`, #f7f9fa): Kod kutusu, satır içi `code`, nötr `.note`, salt okunur alan, diff satır numarası sütunu.
- **İnce Çizgi** (`border`, #dfe4ea): Kart, bar, satır ve tablo ayırıcıları.
- **Belirgin Çizgi** (`border-strong`, #c3cbd6): Etkileşimli öğelerin kenarı (buton, alan, `.kbd`), kesikli boş durum çerçevesi, kartın hover kenarı.
- **Lacivert Mürekkep** (`ink`, #14213d): Bütün ana metin; toast zemini; dialog arkasındaki perde (%38 opaklık).
- **Soluk Mürekkep** (`muted`, #56617a): İkincil metin, etiket, placeholder, hayalet buton, beyaz butonun hover kenarı.
- **Bekleyen Gri** (`idle`, #aab3c2): Durum noktasının varsayılan rengi ve devre dışı buton yazısı.

### Durum renkleri
- **Tamam** (`ok` #0a7d55, `ok-soft` #e3f5ec, `ok-border` #a9d8c3): Çalışıyor noktası, başarılı çıktı, diff'te eklenen satır.
- **Uyarı** (`warn` #8a5a00, `warn-soft` #fdf1d3, `warn-border` #e6cf94): Başlatılıyor noktası (yanıp söner), uyarı notu. Uyarı notunun metni #6b4600, tamam notunun metni #075c3f.
- **Tehlike** (`danger` #b42318, `danger-hover` #932017, `danger-soft` #fdecea, `danger-border` #e7b5af): Silme butonu, hata metni, çökmüş sunucu, geçersiz alan kenarı, diff'te silinen satır.

`accent-pressed`, `accent-ring`, üç `*-border`, `ok-ink`/`warn-ink` (not metni), `backdrop` (dialog perdesi), `toast-bg`/`toast-ink` ve `chevron` (select oku) da `hub.css` içinde CSS değişkenidir; böylece iki temada da doğru değeri alırlar.

### Koyu tema
Aynı tokenlar `[data-theme="dark"]` altında gece tonlarına döner: zemin #0b111c, yüzey #131b29, çökük #0f1622, çizgi #233045 / #34445e, mürekkep #e7ecf4, soluk #98a4b9. Teal koyu zeminde okunsun diye açılır (#2fb8a8, hover #4fcabb); üstündeki yazı (`accent-ink`) bu yüzden koyudur (#04201d). Durum renkleri de açılır (ok #3ccf91, warn #e8b04b, danger #f2766b), `*-soft` zeminleri koyulaşır.

Tema `assets/theme.js` ile seçilir: her sayfa onu `<head>` içinde hub.css'ten hemen sonra düz bir script olarak yükler. Seçim yoksa işletim sistemi izlenir; üst bardaki ay/güneş anahtarı seçimi `localStorage` (`hub-theme`) içine yazar, hub ve bütün pluginler aynı seçimi kullanır. Değişim, anahtardan yayılan bir daireyle açılır (View Transitions; azaltılmış hareket tercihinde anında). Plugin kendi renginde sabit bir değer kullanıyorsa koyu karşılığını `[data-theme="dark"]` altında verir. PDF ve yazdırma her zaman açık temayla çizilir: PDF kodu tokenları `[data-theme="light"]` taşıyan bir öğeden okur.

### Named Rules
**The Tek Teal Rule.** Sayfada aksiyonu, seçimi ve aracın işaretini gösteren tek renk tealdir. İkinci bir vurgu rengi eklenmez; bir şeyin öne çıkması gerekiyorsa teal olur ya da öne çıkmaz.

**The Anlam Rule.** Yeşil, sarı ve kırmızı yalnızca durum bildirir: çalışıyor, bekliyor, bozuldu, silinecek. Süs, kategori ya da marka rengi olarak kullanılmaz. Sınama: rengi griye çevirince bilgi kaybolmuyorsa o renk orada olmamalı.

**The Misafir Rule.** Plugin kendi rengini ve fontunu getirmez. Kendi `<style>` bloğunda yalnızca yerleşim yazar; renk, köşe, boşluk ve yazı `hub.css` tokenlarından gelir. Bir kütüphane CSS değişkeni okuyamıyorsa (Retro Board'daki Naive UI gibi) token değerlerinin aynısı elle verilir.

## Typography

**Display Font:** Ayrı bir başlık yüzü yoktur; başlıklar da Geist'tir.
**Body Font:** Geist (yedek: system-ui, -apple-system, "Segoe UI", sans-serif). Değişken ağırlık 400–600; latin ve latin-ext dosyaları pakete gömülüdür, Türkçe harfler latin-ext'ten gelir.
**Label/Mono Font:** Geist Mono (yedek: ui-monospace, "SF Mono", Menlo, Consolas, monospace). Ağırlık 400–500. Kod, tuş ipuçları, zaman damgaları, HTTP metodu ve yolu, hizalanması gereken sayılar.

Ölçek dar ve sıkıdır: 12 ile 20px arasında altı basamak, üç ağırlık (400, 500, 600). Hiyerarşi boyuttan çok ağırlık ve renkle (mürekkep / soluk mürekkep) kurulur. Geist seçimi sahibin "Toplanmış" taslağından gelir; bu yüzden `.impeccable/config.json` içinde `overused-font` kuralı için `geist` ve `geist mono` değerlerine ortak bir dedektör istisnası tanımlıdır.

### Hierarchy
- **Headline** (600, 20px, satır 1.3, -0.015em): `h1`. Katalogda marka adı ve plugin barındaki araç adı bunu küçültür (17px ve 15px); sayfa içinde tek başına büyük başlık nadirdir.
- **Title** (600, 17px, satır 1.35, -0.01em): `h2`, katalogdaki araç adı, dialog başlığı.
- **Subtitle** (600, 15px, satır 1.4, -0.005em): `h3`, bölüm başlıkları ("Son açtıkların", "Tüm araçlar"), panel başlıkları.
- **Body** (400, 15px, satır 1.5): Gövde metni, alan içi metin, açıklamalar.
- **Body-sm** (400, 14px): `.small`, `.note`, `.status`, tablo hücresi, yardımcı satırlar.
- **Control** (500, 14px, satır 1): Buton, sekme, toast.
- **Label** (500, 13px): Alan etiketi, ipucu, hata metni, tablo başlığı, küçük buton, `.seg` seçeneği.
- **Caption** (500, 12px): Rozet.
- **Mono** (400, 13px, satır 1.6): `code`, `.code`, `.textarea--code`, `.input--code`. `.num` tablo rakamlarını eşit genişlikte hizalar.
- **Mono-sm** (500, 12px): `.kbd`, HTTP metot etiketi, diff satır numarası.

### Named Rules
**The Mono Rule.** Geist Mono yalnızca makinenin okuduğu ya da ürettiği şeyler içindir: kod, tuş, yol, kimlik, zaman, sayı. Başlık ya da etiket süslemek için kullanılmaz.

## Layout

- **Kabuk:** Üstte yapışkan, 56px yüksekliğinde beyaz bar (`--bar-h`), altında 1px çizgi. Bar içeriği sayfa kolonuyla aynı genişlikte ortalanır; `.hub-bar--wide` bu sınırı kaldırır (Text Diff, Retro Board).
- **Sayfa kolonu:** `.wrap` 1168px (`--wrap`), yanlarda 24px, üstte 24px, altta 48px boşluk. `.wrap--narrow` 880px (tanımlı, bugün kullanan sayfa yok), `.wrap--wide` 1440px. Retro Board kolonu tamamen serbest bırakır ve 901px üstünde board görünen yüksekliği doldurur.
- **Boşluk ölçeği:** 4, 8, 12, 16, 20, 24, 32, 48px (`--s1`–`--s8`). Öğe içi aralık 8–12px, kartlar arası 16px, bölümler arası 32px. `.stack` dikey 16px, `.row` yatay 12px aralık verir.
- **Katalog ızgarası:** `repeat(auto-fill, minmax(320px, 1fr))`, 16px aralık; 1168px kolonda üç sütun, 390px'te tek sütun.
- **Araç yerleşimleri:** Girdi solda, çıktı sağda iki eşit sütun (Text Diff, Dev Toolbox); form solda en çok 460px, sonuç sağda (Bruno Syncer). Dar ekranda hepsi alt alta iner.
- **Kırılma noktaları:** 720px ortak kırılmadır (bar ve kolon boşluğu 16px'e iner, hub adı gizlenip yalnızca işaret kalır, sekmeler yatay kayar). Pluginler iki sütunlu yerleşimlerini 800px (Text Diff, Dev Toolbox) ya da 900px'te (Bruno Syncer, Retro Board) tek sütuna indirir.
- **Yoğunluk:** Kontroller 36px, küçükleri 30px; rozet ve tuş 22px. Sayfa bir çalışma aracı yoğunluğundadır, tanıtım sayfası ferahlığında değil.

## Elevation & Depth

Sistem düzdür. Derinlik üç tonla kurulur: gri zemin, onun üstünde beyaz yüzey, yüzeyin içinde çökük alan; sınırları 1px çizgi çizer. Duran hiçbir yüzeyin gölgesi yoktur; hover yalnızca kenar rengini koyulaştırır, öğeyi kaldırmaz.

**Shadow Vocabulary**
- **overlay** (`box-shadow: 0 12px 32px -8px rgba(0, 0, 0, 0.2), 0 2px 6px rgba(0, 0, 0, 0.07)`): Yalnızca sayfanın üstüne çıkan katmanlar; bugün tek kullanıcısı dialogdur. Nötr siyah, renksiz.
- **focus-ring** (`box-shadow: 0 0 0 3px #bfe3dc`): Odaktaki alanın halkası. Gölge değil, bulanıklığı olmayan bir halkadır.
- **seg-ring** (`box-shadow: 0 0 0 1px #c3cbd6`): `.seg` içindeki seçili seçeneğin çerçevesi; yine bulanıksız.

Toast gölgesizdir: lacivert zemini açık sayfadan kendiliğinden ayrılır.

### Named Rules
**The Tek Gölge Rule.** Gölge yalnızca sayfanın üstünde yüzen katmana aittir ve tek bir tanımı vardır (`--overlay-shadow`). Kart, bar, buton, toast ve hover durumları gölge almaz.

## Shapes

Köşeler üç basamaklıdır ve boyutla büyür: küçük etiketler 6px (`code`, `.kbd`, metot etiketi), kontroller ve iç kutular 10px (buton, alan, `.note`, `.code`, çip, toast), kaplar 14px (kart, dialog, boş durum). Rozet tam yuvarlaktır (999px); durum noktası 8px'lik bir dairedir. Bir kabın içine oturan küçük kareler köşeyi bir kademe daraltır: küçük buton ve hub işareti 8px, küçük ikon karosu ve `.seg` seçeneği 7px.

Kenar her zaman 1px ve düzdür: kaplarda `border`, etkileşimli öğelerde `border-strong`. Kesikli çizgi iki anlam taşır ve başka yerde kullanılmaz: henüz dolmamış yer (`.empty`, boş kolon) ve bırakma hedefi (dosya sürüklerken). Renkli yan şerit, gradyan kenar ve çift çerçeve yoktur.

İkonlar 24'lük viewBox üzerine tek çizgiyle çizilir: dolgu yok, `currentColor`, 1.6 kalınlık, yuvarlak uç ve birleşim. Üç boyutta kullanılır: 16px (buton ve bar içi), 20px (varsayılan), 22px. Sette 40 sembol vardır; her aracın kendi `id`'siyle bir ikonu bulunur.

## Components

### Üst bar (`.hub-bar`)
Her sayfanın ilk öğesi ve hub'ın imzasıdır.
- **Biçim:** Yapışkan, beyaz, 56px, altında 1px `border`; içerik 16px aralıkla hizalı, yanlarda 24px.
- **Plugin sayfasında:** Solda `.hub-home` (28px teal `.hub-mark` + "POC Hub", kataloğa göreli `../../` bağlantısı), soluk bir `/` ayırıcı, ardından `.hub-title` (28px ikon karosu + araç adı, 15px 600). Sağda `.hub-bar__actions`: sayfanın aksiyonları (ör. "Endpoint ekle", "Yeni board"); aksiyon yoksa boş kalır.
- **Katalogda:** Solda işaret ve "POC Hub" (17px 600), ortada en çok 520px genişliğinde, 38px yüksekliğinde arama alanı ve `/` tuş ipucu, sağda hayalet bağlantılar.
- **Durumlar:** `.hub-home` hover'da `bg` zemini ve `ink` yazı alır. 720px altında "POC Hub" yazısı gizlenir, işaret kalır. Baskıda bar yapışkanlığını bırakır, aksiyonlar gizlenir.

### İkon karosu (`.icon-tile`)
Aracın işaretidir: `accent-soft` zemin, `accent` ikon. 40px ve 10px köşe (katalog kartı), 28px ve 7px köşe (bar, çip). Açılamayan aracın karosu griye döner (`bg` zemin, `muted` ikon).

### Butonlar (`.btn`)
Sakin ve düz; sayfada genellikle tek bir dolu teal buton bulunur.
- **Biçim:** 36px yükseklik, yatayda 14px, 10px köşe, 14px 500 yazı, ikonla arası 8px.
- **Varsayılan:** Beyaz zemin, `border-strong` kenar, `ink` yazı. Hover: `bg` zemin, `muted` kenar. Basılı: `border` zemin.
- **Birincil (`.btn--primary`):** `accent` zemin ve kenar, beyaz yazı. Hover `accent-hover`, basılı `accent-pressed`.
- **Hayalet (`.btn--ghost`):** Kenarsız, şeffaf, `muted` yazı; hover'da `bg` zemin ve `ink` yazı.
- **Tehlike (`.btn--danger`):** Beyaz zemin, `danger` yazı, `danger-border` kenar; hover'da `danger-soft` zemin. Dolu kırmızı buton yoktur.
- **Boyutlar:** `.btn--sm` 30px, 13px yazı, 8px köşe. `.btn--icon` kare (36 ya da 30px); `aria-label` taşır.
- **Durumlar:** Odakta 2px `accent` dış çizgi, 2px boşlukla. Devre dışı: `bg` zemin, `border` kenar, `idle` yazı. `aria-busy`: %75 opaklık, bekleme imleci.

### Alanlar (`.field`, `.input`, `.select`, `.textarea`)
- **Biçim:** Etiket üstte (13px 500, `muted`), alan altta, arası 6px. Alan 36px, yatayda 12px, 10px köşe, beyaz zemin, `border-strong` kenar. `.textarea` 10px 12px iç boşluk; `--code` türevleri Geist Mono 13px.
- **Durumlar:** Hover'da kenar `muted`. Odakta kenar `accent` ve 3px `accent-ring` halka. `aria-invalid` kenarı `danger` yapar; `.field__error` (13px, `danger`) alanın hemen altında durur. Devre dışı: `bg` zemin, `muted` yazı.
- **Seçim:** `.select` kendi çizilmiş okunu taşır. `.check` onay kutusu `accent-color: accent` kullanır.
- **Arama (katalog):** `bg` zeminli, `border` kenarlı; odakta beyaza döner ve aynı halkayı alır.

### Kartlar (`.card`, `.tool`, `.chip`, `.rows`)
- **Kart:** Beyaz, 1px `border`, 14px köşe, 20px iç boşluk, gölgesiz. `.card--flush` iç boşluğu kaldırır; `.card__head` (12px 16px, alt çizgi) ve `.card__body` (16px) ile bölünür.
- **Araç kartı (katalog):** 18px iç boşluk, 10px aralıklı dikey dizilim: ikon karosu + ad + favori yıldızı; açıklama (`muted`); altta "Aç" birincil butonu, varsa "Başlat", durum ve sağda sayı tuşu. Hover ve içeride odak: kenar `border-strong`.
- **Çip (Son açtıkların):** 10px köşeli yatay kutu: küçük ikon karosu, ad (600), soluk zaman. Hover'da kenar `accent`.
- **Satır listesi (`.rows`):** Kart içinde 1px çizgiyle ayrılan satırlar (10px 16px); son satırda çizgi yok.

### Sekmeler ve anahtar (`.tabs`, `.seg`)
- **Sekme:** 38px, `muted` 14px 500 yazı, altta 2px şeffaf çizgi. Seçili: yazı ve alt çizgi `accent`. 720px altında tek satırda yatay kayar.
- **Anahtar (`.seg`):** İki üç seçenek için. `bg` zeminli, 3px iç boşluklu yuva; seçenekler 28px, 13px 500. Seçili seçenek beyaz zemin, `ink` yazı ve 1px `border-strong` halka alır.

### Rozet, durum, tuş (`.badge`, `.status`, `.kbd`)
- **Rozet:** 22px, tam yuvarlak, 12px 500. Nötr: `bg` zemin, `border` kenar, `muted` yazı. `--accent`, `--ok`, `--warn`, `--danger` türevleri yumuşak zemin ve koyu yazı alır, kenarsızdır.
- **Durum:** 8px nokta + 14px metin. Varsayılan nokta `idle` ("Uykuda"); `--on` `ok` nokta ve `ink` yazı; `--busy` `warn` nokta, 1 saniyelik nabız; `--bad` `danger` nokta ve yazı. Renk her zaman bir sözcükle birlikte gelir.
- **Tuş:** 22px, 6px köşe, beyaz zemin, `border-strong` kenar, Geist Mono 12px 500. Klavye kısayolunu aksiyonun yanında gösterir.

### Kod, not, boş durum, tablo
- **Kod kutusu (`.code`):** `surface-sunken` zemin, `border` kenar, 10px köşe, 12px 14px iç boşluk, Geist Mono 13px/1.6. `--ok` ve `--bad` türevleri durum zeminine geçer.
- **Not (`.note`):** Solda 16px ikon, 14px metin; nötr, `--ok`, `--warn`, `--bad`. Tam çerçevelidir; yan şerit taşımaz.
- **Boş durum (`.empty`):** 1px kesikli `border-strong`, 14px köşe, ortalı `muted` metin; vurgulanan sözcük `ink` 600. Ne olmadığını ve sıradaki adımı söyler.
- **Tablo (`.table`):** 14px; başlık 13px 500 `muted`; satırlar 1px `border` ile ayrılır, zebra yoktur.

### Dialog ve toast
- **Dialog (`.dialog`):** Yerel `<dialog>`. En çok 560px genişlik (küçük onaylar 400–440px), 14px köşe, 1px `border`, overlay gölgesi; perde `ink` %38. Baş (16px 20px, alt çizgi), gövde (20px), ayak (12px 20px, üst çizgi, butonlar sağda: önce "Vazgeç", sonra aksiyon).
- **Onay:** Geri alınamayan işlemler (silme, board'u temizleme) tarayıcının `confirm()` kutusuyla değil dialogla onaylanır; onay butonu `.btn--danger` olur ve ne yapacağını adıyla söyler ("Sil").
- **Toast (`.toast`):** Altta ortada, `ink` zemin, beyaz 14px 500 yazı, 10px köşe; 180ms'de belirir ve 12px yukarı kayar. Tek satırlık geçici onaylar içindir ("Link kopyalandı", "Endpoint eklendi").

### Hareket
Geçişler durum değişikliğini bildirir, başka bir şey yapmaz: renk ve kenar 150ms, toast ve kart girişi 180ms, hepsi `cubic-bezier(0.2, 0.8, 0.2, 1)` eğrisiyle. Tek sürekli hareket `.status--busy` noktasının nabzıdır. `prefers-reduced-motion` bütün animasyon ve geçişleri kapatır.

## Do's and Don'ts

### Do:
- **Do** her plugin sayfasını `.hub-bar` ile başlat: solda kataloğa dönüş, yanında aracın ikon karosu ve adı, sağda sayfanın aksiyonları. Tam genişlik isteyen araçta `.hub-bar--wide` kullan.
- **Do** rengi, köşeyi, boşluğu ve yazıyı `public/assets/hub.css` tokenlarından al; plugin'in kendi `<style>` bloğunda yalnızca yerleşim yaz.
- **Do** bütün yolları göreli yaz (`../../assets/hub.css`, `../../assets/icons.svg#ad`); aynı dosya `/apps/<id>/` ve `/hub/apps/<id>/` altında çalışmalı.
- **Do** ikonları `public/assets/icons.svg` setinden kullan; yeni ikon gerekiyorsa 24'lük viewBox'a, dolgusuz tek çizgiyle çizip sete ekle.
- **Do** sayfanın asıl işini tek bir `.btn--primary` ile göster; diğer aksiyonlar varsayılan ya da hayalet buton olsun.
- **Do** geri alınamayan işlemi dialogla onaylat; onay butonu `.btn--danger` olsun ve işi adıyla söylesin.
- **Do** geçici onayı `.toast` ile ver; düzeltilmesi gereken hatayı ilgili alanın ya da aksiyonun yanında tut (`.field__error`, `.note--bad`, `.code--bad`). Toast'a yalnızca tek seferlik, sayfada yeri olmayan hatalar düşer (kopyalanamadı, PDF oluşturulamadı gibi).
- **Do** durum rengini her zaman bir sözcükle birlikte kullan ("Çalışıyor", "Çöktü"); renk tek başına bilgi taşımasın.
- **Do** kodu, yolu, tuşu, zamanı ve hizalanan sayıyı Geist Mono ile yaz.
- **Do** her etkileşimli öğede görünür odak halkası bırak (2px `accent`, 2px boşluk) ve `prefers-reduced-motion` ayarına uy.

### Don't:
- **Don't** plugin'e kendi rengini ya da fontunu getirme; ikinci bir vurgu rengi tanımlama.
- **Don't** arayüzün ikonu olarak emoji kullanma.
- **Don't** gradyan kullanma: zeminde, butonda, yazıda ya da kenarda.
- **Don't** duran yüzeye gölge verme; hover'da kartı kaldırma. Gölge yalnızca `--overlay-shadow` ile dialoga aittir.
- **Don't** yeşili, sarıyı ya da kırmızıyı süs ya da kategori rengi olarak kullanma.
- **Don't** tarayıcının `confirm()` ya da `alert()` kutusunu çağırma.
- **Don't** dış sunucudan font, betik, stil ya da görsel yükleme.
- **Don't** `/assets/hub.css` gibi kökten başlayan yol yazma.
- **Don't** `hub.css` içine DESIGN.md'ye bakmadan yeni token ekleme; önce var olan ölçeğin yetip yetmediğine bak.
- **Don't** hub'ı oyuncak gibi ya da sıradan bir kurumsal yönetim paneli gibi gösterecek süs ekleme; yer ve hız harcayan hiçbir şey sayfaya girmez.
