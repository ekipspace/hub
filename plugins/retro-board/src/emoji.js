/* Kartlarda emoji: seçiciden tıklanarak ya da yazarak (":)", ":fire:", "<3" gibi).
   Kısayollar yalnızca tek başına duran sözcüklerde çevrilir, "http://" gibi metinlere dokunulmaz. */

export const EMOJI_GROUPS = [
  { name: "Yüzler", list: ["😀", "😂", "🙂", "😉", "😍", "🥳", "😎", "🤔", "😴", "😢", "😡", "🤯", "🤦", "🙈"] },
  { name: "El ve kalp", list: ["👍", "👎", "👏", "🙌", "💪", "🙏", "👀", "❤️", "💔", "💯"] },
  { name: "Retro", list: ["🔥", "🚀", "🎉", "✅", "❌", "⚠️", "🐛", "💡", "📌", "⏰", "🧯", "🧠", "☕", "🥯"] },
];

const SHORTCODES = {
  ":)": "🙂",
  ":-)": "🙂",
  ":D": "😀",
  ";)": "😉",
  ":(": "😢",
  ":-(": "😢",
  ":P": "😜",
  ":O": "😮",
  "<3": "❤️",
  "</3": "💔",
  ":+1:": "👍",
  ":-1:": "👎",
  ":clap:": "👏",
  ":fire:": "🔥",
  ":rocket:": "🚀",
  ":tada:": "🎉",
  ":party:": "🥳",
  ":check:": "✅",
  ":x:": "❌",
  ":warning:": "⚠️",
  ":bug:": "🐛",
  ":idea:": "💡",
  ":eyes:": "👀",
  ":100:": "💯",
  ":heart:": "❤️",
  ":muscle:": "💪",
  ":thinking:": "🤔",
  ":facepalm:": "🤦",
  ":sleep:": "😴",
  ":cry:": "😢",
  ":laugh:": "😂",
  ":cool:": "😎",
  ":coffee:": "☕",
  ":cay:": "☕",
  ":çay:": "☕",
  ":simit:": "🥯",
};

/* Metindeki kısayolları emojiye çevirir: ":fire: deploy :)" -> "🔥 deploy 🙂" */
export function withEmoji(text) {
  return String(text || "")
    .split(/(\s+)/)
    .map((part) => SHORTCODES[part] || SHORTCODES[part.toLowerCase()] || part)
    .join("");
}

export const EMOJI_HINT = "Yazarak da eklenir: :) :D <3 :+1: :fire: :tada: :bug: :çay:";
