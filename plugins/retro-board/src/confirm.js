import { reactive } from "vue";

/* Geri alınamayan işlemler için onay penceresi (tarayıcının confirm() kutusu yerine).
   askConfirm({ title, body, action }) çağrılır; kullanıcı onaylarsa true döner. */
export const confirmState = reactive({ show: false, title: "", body: "", action: "" });

let settle = null;

export function askConfirm({ title, body, action }) {
  if (settle) settle(false);
  Object.assign(confirmState, { show: true, title, body, action });
  return new Promise((resolve) => (settle = resolve));
}

export function answerConfirm(ok) {
  confirmState.show = false;
  if (settle) settle(ok);
  settle = null;
}
