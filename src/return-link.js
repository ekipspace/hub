/* Hub'a dönüş: ortak kabuğu (assets/hub.css içindeki .hub-bar) kullanan pluginlerde
   dönüş bağlantısı zaten üst bardadır. Kendi görünümünü getiren bir plugin için hub,
   servis ettiği HTML'e sağ alta küçük bir "Hub" bağlantısı enjekte eder.

   homeOnly (plugins.json: "returnLink": "home"): bağlantı yalnızca pluginin giriş
   ekranında durur; içeride (#/... adresli bir ekranda) gizlenir. Telefonda oynanan
   Gamehub için: sabit bir düğme oyun ekranının üstüne binmesin, yanlışlıkla basılıp
   oyundan çıkılmasın. */
/* Tek sayfalık uygulamalar adresi history.pushState ile değiştirir; bu "hashchange"
   tetiklemez, o yüzden pushState/replaceState de izlenir. */
const HOME_ONLY = `
<script>(function(){var a=document.getElementById("hub-return");function s(){a.style.display=/^#?\\/?$/.test(location.hash)?"flex":"none"}["pushState","replaceState"].forEach(function(k){var f=history[k];history[k]=function(){var r=f.apply(this,arguments);s();return r}});addEventListener("popstate",s);addEventListener("hashchange",s);s()})()</script>`;

function withReturnLink(html, href = "/", { homeOnly = false } = {}) {
  if (html.includes("hub-bar")) return html;
  const link = `
<a id="hub-return" href="${href}" title="POC Hub kataloğuna dön" style="position:fixed;right:16px;bottom:16px;z-index:2147483000;display:flex;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:10px;background:#ffffff;border:1px solid #c3cbd6;color:#14213d;font:500 14px/1 system-ui,sans-serif;text-decoration:none">
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>Hub
</a>
<style>@media print{#hub-return{display:none}}</style>${homeOnly ? HOME_ONLY : ""}`;
  return html.includes("</body>") ? html.replace("</body>", `${link}</body>`) : html + link;
}

module.exports = { withReturnLink };
