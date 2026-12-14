---
version: 1
slug: "public-index-html"
primary_target: "public/index.html"
related_targets: []
---

# Surface brief: POC Hub catalog and plugin shell

- **Scope:** the hub landing page (`public/index.html`) and the shared shell every plugin wears.
- **Mode:** Operate.
- **Audience:** developers on the owner's team and neighbouring teams, at a work laptop, mid-task.
- **Job (confirmed):** see which tools exist and what each does, then open one. Returning visitors
  go straight to "Son açtıkların".
- **Constraints (confirmed):** no decoration that costs space or speed; must not look like a toy;
  must not look like a generic corporate admin panel. No external hosts.
- **Open decisions:** none.

## Direction contract

- **THESIS:** The incumbent hub, tidied: a calm catalog of tool cards where the description does
  the selling and one teal marks what can be acted on. It refuses the category's emoji tiles,
  gradient washes and per-plugin colour schemes.
- **OWN-WORLD:** Cool grey ground `#f3f5f7`, white surfaces with a hairline border, navy ink
  `#14213d`, one teal `#0f766e` for action, selection and tool marks, a soft teal tile behind every
  drawn icon. Geist for everything, Geist Mono for code, keys and times. Radii 6 / 10 / 14. No
  shadows on resting surfaces, no gradients, no emoji.
- **STORY:** The visitor sees every tool with a sentence on what it does and whether it is running,
  finds the one they need by reading or by typing, and opens it with a click or its number key.
  Inside a tool the same bar, type and controls tell them they are still in the hub.
- **FIRST VIEWPORT:** A 64px white bar: hub mark and name left, a 520px search field with a `/`
  key hint, quiet links right. Below it, on the grey ground in a 1168px column: "Son açtıkların"
  as a row of compact chips, then "Tüm araçlar" as a three-column grid of cards (icon tile, name,
  favourite star, description, then "Aç", status and number key). "Aç" is the primary action.
- **FORM:** Card catalog kept from the incumbent; user-pinned after a safer-register re-roll:
  seed: none (pinned) "Şu an ki tasarımı biraz daha geliştir o yönde gidelim bunu biraz daha
  toplayıp modern hale getirelim en son açtıklarımız kısmı olsun", then the choice "Toplanmış".
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
