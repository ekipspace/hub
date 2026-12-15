/* Plugin kökü sayfanın adresinden türetilir, koda gömülmez:
     hub'da          /apps/scrum-poker
     GitHub Pages'te /hub/apps/scrum-poker
     vite dev'de     "" (kök)
   API, WebSocket, font ve paylaşım linkleri bu tabanla kurulur. */
export const BASE = new URL(".", location.href).pathname.replace(/\/$/, "");

export function withBase(path) {
  return `${BASE}${path}`;
}

export function wsUrl(path) {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${location.host}${BASE}${path}`;
}

/* Odasız açılış adresi (oda parametresi olmadan) */
export const HOME_URL = `${BASE}/`;
