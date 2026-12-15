/* Plugin kökü sayfanın adresinden türetilir, koda gömülmez:
     hub'da          /apps/nabiz
     GitHub Pages'te /hub/apps/nabiz
     vite dev'de     "" (kök) */
export const BASE = new URL(".", location.href).pathname.replace(/\/$/, "");

export function withBase(path) {
  return `${BASE}${path}`;
}

export function wsUrl(path) {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${location.host}${BASE}${path}`;
}

export function joinUrl(code) {
  return `${location.origin}${BASE}/?join=${code}`;
}

export function hostUrl(code) {
  return `${BASE}/?host=${code}`;
}

export const HOME_URL = `${BASE}/`;

/* localStorage kapalı olabilir (gizli pencere, kurum politikası): hata sayfayı düşürmesin */
export function readJson(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key) {
  try {
    localStorage.removeItem(key);
  } catch {}
}

export function makeId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export const reducedMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
