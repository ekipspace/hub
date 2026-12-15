import { totalPoints, fmt } from "./scales";

/* Odanın sonuçları Markdown tablosu olarak (Jira/Confluence/Slack'e yapıştırmak için) */
export function resultsMarkdown(store) {
  const esc = (s) => String(s || "").replace(/\|/g, "\\|").replace(/\n/g, " ");
  const status = { pending: "Bekliyor", voting: "Oylanıyor", revealed: "Açıldı", done: "Tahmin edildi" };
  const lines = [
    `## ${esc(store.title)} · ${store.scale.name}`,
    "",
    "| Task | Tahmin | Oylar | Durum |",
    "| --- | --- | --- | --- |",
  ];
  for (const t of store.tasks) {
    const votes = t.status === "done" || t.status === "revealed"
      ? t.votes.map((v) => `${esc(v.name)}: ${v.value}`).join(", ")
      : "";
    lines.push(`| ${esc(t.title)} | ${t.estimate || ""} | ${votes} | ${status[t.status] || t.status} |`);
  }
  const total = totalPoints(store.tasks);
  if (total != null) lines.push("", `**Toplam:** ${fmt(total)}`);
  return lines.join("\n") + "\n";
}
