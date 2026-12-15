import { reactive } from "vue";

/* Tek satırlık geri bildirim (hub.css .toast). Kalıcı hata ve boş durumlar sayfada gösterilir. */
export const toast = reactive({ text: "", on: false });

let timer = null;

export function showToast(text, ms = 2600) {
  toast.text = text;
  toast.on = true;
  clearTimeout(timer);
  timer = setTimeout(() => (toast.on = false), ms);
}
