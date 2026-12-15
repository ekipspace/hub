/* Naive UI bileşenlerini (input, modal, kart) hub tokenlarına eşitler.
   Değerler public/assets/hub.css içindeki açık ve koyu tema tokenlarının aynısıdır. Naive bu
   renklerden türev hesapladığı için CSS değişkeni değil, değerin kendisi verilmek zorunda.
   hub.css'te bir token değişirse karşılığı burada da güncellenmeli.
   Tema assets/theme.js'ten gelir; değişince themeOverrides yeniden kurulur. */
import { shallowRef } from "vue";

const font = '"Geist", system-ui, -apple-system, "Segoe UI", sans-serif';
const mono = '"Geist Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace';

const light = {
  bg: "#f3f5f7",
  surface: "#ffffff",
  sunken: "#f7f9fa",
  border: "#dfe4ea",
  borderStrong: "#c3cbd6",
  ink: "#14213d",
  muted: "#56617a",
  placeholder: "#56617a",
  idle: "#aab3c2",
  accent: "#0f766e",
  accentHover: "#0c5f59",
  accentPressed: "#094b46",
  focusRing: "#bfe3dc",
  ok: "#0a7d55",
  warn: "#8a5a00",
  danger: "#b42318",
  dangerHover: "#932017",
  dangerSoft: "#fdecea",
  overlayShadow: "0 12px 32px -8px rgba(0, 0, 0, 0.2), 0 2px 6px rgba(0, 0, 0, 0.07)",
  font,
  mono,
};

const dark = {
  bg: "#0b111c",
  surface: "#131b29",
  sunken: "#0f1622",
  border: "#233045",
  borderStrong: "#34445e",
  ink: "#e7ecf4",
  muted: "#98a4b9",
  placeholder: "#98a4b9",
  idle: "#56637a",
  accent: "#2fb8a8",
  accentHover: "#4fcabb",
  accentPressed: "#7bd9cd",
  focusRing: "#1d5a53",
  ok: "#3ccf91",
  warn: "#e8b04b",
  danger: "#f2766b",
  dangerHover: "#f8a39b",
  dangerSoft: "#351719",
  overlayShadow: "0 16px 40px -8px rgba(0, 0, 0, 0.6), 0 2px 8px rgba(0, 0, 0, 0.35)",
  font,
  mono,
};

function build(t) {
  return {
    common: {
      fontFamily: t.font,
      fontFamilyMono: t.mono,
      fontSize: "15px",
      fontSizeSmall: "14px",
      fontSizeMedium: "15px",
      fontSizeLarge: "15px",
      fontWeightStrong: "600",
      lineHeight: "1.5",

      primaryColor: t.accent,
      primaryColorHover: t.accentHover,
      primaryColorPressed: t.accentPressed,
      primaryColorSuppl: t.accent,
      infoColor: t.accent,
      infoColorHover: t.accentHover,
      infoColorPressed: t.accentPressed,
      infoColorSuppl: t.accent,
      successColor: t.ok,
      successColorHover: t.ok,
      successColorPressed: t.ok,
      successColorSuppl: t.ok,
      warningColor: t.warn,
      warningColorHover: t.warn,
      warningColorPressed: t.warn,
      warningColorSuppl: t.warn,
      errorColor: t.danger,
      errorColorHover: t.dangerHover,
      errorColorPressed: t.dangerHover,
      errorColorSuppl: t.danger,

      textColorBase: t.ink,
      textColor1: t.ink,
      textColor2: t.ink,
      textColor3: t.muted,
      textColorDisabled: t.muted,
      placeholderColor: t.placeholder,
      placeholderColorDisabled: t.placeholder,
      iconColor: t.muted,
      iconColorHover: t.ink,
      iconColorPressed: t.ink,
      iconColorDisabled: t.idle,
      closeIconColor: t.muted,
      closeIconColorHover: t.ink,
      closeIconColorPressed: t.ink,
      closeColorHover: t.bg,
      closeColorPressed: t.border,

      dividerColor: t.border,
      borderColor: t.borderStrong,
      bodyColor: t.bg,
      cardColor: t.surface,
      modalColor: t.surface,
      popoverColor: t.surface,
      inputColor: t.surface,
      inputColorDisabled: t.bg,
      actionColor: t.sunken,
      hoverColor: t.bg,

      borderRadius: "10px",
      borderRadiusSmall: "6px",
      heightSmall: "30px",
      heightMedium: "36px",

      boxShadow1: t.overlayShadow,
      boxShadow2: t.overlayShadow,
      boxShadow3: t.overlayShadow,
      cubicBezierEaseInOut: "cubic-bezier(0.2, 0.8, 0.2, 1)",
    },
    Input: {
      border: `1px solid ${t.borderStrong}`,
      borderHover: `1px solid ${t.muted}`,
      borderFocus: `1px solid ${t.accent}`,
      borderDisabled: `1px solid ${t.borderStrong}`,
      boxShadowFocus: `0 0 0 3px ${t.focusRing}`,
      borderError: `1px solid ${t.danger}`,
      borderHoverError: `1px solid ${t.dangerHover}`,
      borderFocusError: `1px solid ${t.danger}`,
      boxShadowFocusError: `0 0 0 3px ${t.dangerSoft}`,
      caretColor: t.accent,
    },
    Card: {
      borderRadius: "14px",
      borderColor: t.border,
      paddingMedium: "16px 20px 20px",
      titleFontSizeMedium: "17px",
      titleFontWeight: "600",
      closeBorderRadius: "8px",
      closeSize: "30px",
      closeIconSize: "18px",
    },
  };
}

const hub = typeof window !== "undefined" ? window.hubTheme : null;
const isDark = () => (hub ? hub.get() : document.documentElement.getAttribute("data-theme")) === "dark";

/* App.vue: <NConfigProvider :theme-overrides="themeOverrides"> (şablonda ref otomatik açılır) */
export const themeOverrides = shallowRef(build(isDark() ? dark : light));

if (hub) hub.onChange((theme) => { themeOverrides.value = build(theme === "dark" ? dark : light); });
