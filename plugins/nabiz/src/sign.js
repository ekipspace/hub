/* Host mesajlarının imzası (ECDSA P-256, SHA-256).

   Zarf: { t: "signed", body: "<mesajın JSON metni>", sig: "<base64>", pk: <host'un açık anahtarı (JWK)> }
   İmza JSON metninin üzerindedir; metin olarak taşındığı için Realtime sunucusu anahtar sırasını
   değiştirse bile bozulmaz.

   Host: anahtar çifti oturum koduna bağlı olarak localStorage'da durur; sayfa yenilenince aynı
   anahtarla devam eder, katılımcıların sabitlediği anahtar değişmez.
   Katılımcı: ilk geçerli imzalı mesajın anahtarını sabitler (ilk gelen host'tur). Sonra başka bir
   anahtarla imzalanmış ya da imzasız mesajları yok sayar. */

import { readJson, writeJson } from "./base";

const ALG = { name: "ECDSA", namedCurve: "P-256" };
const SIGN = { name: "ECDSA", hash: "SHA-256" };
const KEY_PREFIX = "nabiz-sign:";

export function canSign() {
  return typeof crypto !== "undefined" && !!crypto.subtle;
}

function toB64(buf) {
  let s = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function fromB64(text) {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const enc = new TextEncoder();

export async function hostSigner(code) {
  let saved = readJson(KEY_PREFIX + code, null);
  let priv;
  if (saved && saved.priv && saved.pub) {
    try {
      priv = await crypto.subtle.importKey("jwk", saved.priv, ALG, false, ["sign"]);
    } catch {
      saved = null;
    }
  }
  if (!priv) {
    const pair = await crypto.subtle.generateKey(ALG, true, ["sign", "verify"]);
    const [privJwk, pubJwk] = await Promise.all([
      crypto.subtle.exportKey("jwk", pair.privateKey),
      crypto.subtle.exportKey("jwk", pair.publicKey),
    ]);
    saved = { priv: privJwk, pub: { kty: pubJwk.kty, crv: pubJwk.crv, x: pubJwk.x, y: pubJwk.y } };
    writeJson(KEY_PREFIX + code, saved);
    priv = pair.privateKey;
  }
  const pk = saved.pub;
  return {
    async wrap(msg) {
      const body = JSON.stringify(msg);
      const sig = await crypto.subtle.sign(SIGN, priv, enc.encode(body));
      return { t: "signed", body, sig: toB64(sig), pk };
    },
  };
}

export function hostVerifier() {
  let pinned = null; // { id, key }
  const fp = (pk) => `${pk.x}.${pk.y}`;
  return {
    /* Geçerliyse içteki mesajı, değilse null döner */
    async unwrap(raw) {
      if (!raw || raw.t !== "signed" || typeof raw.body !== "string" || typeof raw.sig !== "string") return null;
      const pk = raw.pk;
      if (!pk || pk.kty !== "EC" || pk.crv !== "P-256" || typeof pk.x !== "string" || typeof pk.y !== "string") return null;
      if (pinned && pinned.id !== fp(pk)) return null;
      let key = pinned && pinned.key;
      try {
        if (!key) key = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: pk.x, y: pk.y, ext: true }, ALG, false, ["verify"]);
        const ok = await crypto.subtle.verify(SIGN, key, fromB64(raw.sig), enc.encode(raw.body));
        if (!ok) return null;
        if (!pinned) pinned = { id: fp(pk), key };
        return JSON.parse(raw.body);
      } catch {
        return null;
      }
    },
  };
}
