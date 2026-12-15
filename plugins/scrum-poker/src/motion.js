import { ref, watch, onBeforeUnmount } from "vue";

export const reducedMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Sayıyı hedefe doğru sayarak getirir (ortalama, oy sayısı). Hareket azaltılmışsa doğrudan atlar. */
export function useCountUp(source, ms = 900) {
  const value = ref(source() ?? 0);
  let raf = 0;
  watch(
    source,
    (to, from) => {
      cancelAnimationFrame(raf);
      if (to == null) return;
      if (reducedMotion()) {
        value.value = to;
        return;
      }
      const start = performance.now();
      const fromV = typeof from === "number" ? from : 0;
      const step = (now) => {
        const t = Math.min(1, (now - start) / ms);
        const eased = 1 - Math.pow(1 - t, 3);
        value.value = fromV + (to - fromV) * eased;
        if (t < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    },
    { immediate: true }
  );
  onBeforeUnmount(() => cancelAnimationFrame(raf));
  return value;
}
