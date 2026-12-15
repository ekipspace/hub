/* POC Hub tema seçimi: açık / koyu.
   Her sayfa bunu <head> içinde, hub.css'ten hemen sonra, düz (module olmayan) bir script
   olarak yükler; böylece tema sayfa çizilmeden önce <html data-theme="..."> ile konur ve
   açılışta beyaz parlama olmaz:
     <script src="../../assets/theme.js"></script>   (plugin: /apps/<id>/)

   Kural: kullanıcı bir seçim yapmadıysa işletim sisteminin tercihi izlenir. Anahtara
   basınca seçim localStorage'a ("hub-theme") yazılır; seçim sistem tercihiyle aynıysa
   kayıt silinir ve sayfa yeniden sistemi izler. Hub ve bütün pluginler aynı adreste
   yaşadığı için seçim her yerde geçerlidir; açık diğer sekmeler de anında değişir.

   Sayfada .hub-bar__in varsa sağ uca bir tema anahtarı eklenir. Pluginler değişikliği
   "hub-themechange" olayıyla (detail.theme) ya da window.hubTheme.onChange ile dinler. */
(function () {
  var KEY = "hub-theme";
  var root = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  var listeners = [];
  var printing = false;

  function stored() {
    try {
      var v = localStorage.getItem(KEY);
      return v === "dark" || v === "light" ? v : null;
    } catch (e) {
      return null;
    }
  }
  function system() { return mq && mq.matches ? "dark" : "light"; }
  function resolved() { return stored() || system(); }
  function current() { return root.getAttribute("data-theme") === "dark" ? "dark" : "light"; }

  function apply(theme) {
    if (printing) return;
    var changed = current() !== theme || !root.hasAttribute("data-theme");
    root.setAttribute("data-theme", theme);
    syncButtons();
    if (!changed) return;
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](theme); } catch (e) { console.error(e); }
    }
    try { window.dispatchEvent(new CustomEvent("hub-themechange", { detail: { theme: theme } })); } catch (e) {}
  }

  function save(theme) {
    try {
      if (theme === system()) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, theme);
    } catch (e) {}
  }

  function set(theme, origin) {
    if (theme !== "dark" && theme !== "light") return;
    save(theme);
    if (theme === current()) return;
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!document.startViewTransition || reduce || document.visibilityState !== "visible") {
      apply(theme);
      return;
    }
    /* Yeni tema, anahtardan (yoksa ekranın ortasından) büyüyen bir daire olarak açılır. */
    var x = innerWidth / 2, y = innerHeight / 2;
    if (origin && origin.getBoundingClientRect) {
      var r = origin.getBoundingClientRect();
      x = r.left + r.width / 2;
      y = r.top + r.height / 2;
    }
    var radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    var t = document.startViewTransition(function () {
      apply(theme);
      /* Vue gibi çatıların yeni renkleri DOM'a yazmasına bir tur izin ver */
      return new Promise(function (done) { setTimeout(done, 0); });
    });
    t.ready.then(function () {
      root.animate(
        { clipPath: ["circle(0px at " + x + "px " + y + "px)", "circle(" + radius + "px at " + x + "px " + y + "px)"] },
        { duration: 560, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", pseudoElement: "::view-transition-new(root)" }
      );
    }).catch(function () {});
  }

  /* ---- Üst bardaki anahtar ---- */
  var ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<mask id="hub-theme-bite"><rect width="24" height="24" fill="#fff"/>' +
        '<circle class="theme-toggle__bite" cx="22" cy="2" r="4.6" fill="#000"/></mask>' +
      '<g class="theme-toggle__sun">' +
        '<circle class="theme-toggle__core" cx="12" cy="12" r="4.5" fill="currentColor" mask="url(#hub-theme-bite)"/>' +
        '<g class="theme-toggle__rays" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">' +
          '<path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>' +
        '</g>' +
      '</g>' +
    '</svg>';
  var buttons = [];

  function syncButtons() {
    var dark = current() === "dark";
    for (var i = 0; i < buttons.length; i++) {
      var label = dark ? "Açık temaya geç" : "Koyu temaya geç";
      buttons[i].setAttribute("aria-label", label);
      buttons[i].setAttribute("title", label);
      buttons[i].setAttribute("aria-pressed", dark ? "true" : "false");
    }
  }

  function makeButton() {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "btn btn--ghost btn--icon theme-toggle";
    b.innerHTML = ICON;
    b.addEventListener("click", function () { set(current() === "dark" ? "light" : "dark", b); });
    buttons.push(b);
    syncButtons();
    return b;
  }

  function mount() {
    var bars = document.querySelectorAll(".hub-bar__in");
    for (var i = 0; i < bars.length; i++) {
      if (bars[i].querySelector(".theme-toggle")) continue;
      bars[i].appendChild(makeButton());
    }
  }

  /* ---- Başlangıç ---- */
  apply(resolved());

  if (mq) {
    var onSystem = function () { if (!stored()) apply(system()); };
    if (mq.addEventListener) mq.addEventListener("change", onSystem);
    else if (mq.addListener) mq.addListener(onSystem);
  }
  window.addEventListener("storage", function (e) { if (e.key === KEY || e.key === null) apply(resolved()); });

  /* Kâğıda her zaman açık tema basılır */
  window.addEventListener("beforeprint", function () { root.setAttribute("data-theme", "light"); printing = true; });
  window.addEventListener("afterprint", function () { printing = false; apply(resolved()); });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();

  window.hubTheme = {
    get: current,
    set: function (theme) { set(theme); },
    toggle: function () { set(current() === "dark" ? "light" : "dark"); },
    /* fn(theme) her değişimde çağrılır; dinlemeyi bırakmak için dönen fonksiyonu çağır */
    onChange: function (fn) {
      listeners.push(fn);
      return function () { listeners = listeners.filter(function (f) { return f !== fn; }); };
    },
    mountToggle: mount,
  };
})();
