# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary (confirmed):** the owner's own software development team. They open the hub from a
  work computer, in a desktop browser, in the middle of other work, to reach a small tool: compare
  two texts, format a JSON, decode a JWT, mock an endpoint, sync a Bruno collection, run a retro.
- **Secondary (confirmed):** other teams in the same company may use it too. They are developers
  as well; the product may assume a developer's vocabulary (JSON, endpoint, JWT, Swagger).
- There are no accounts and no roles. Everyone who opens the hub sees the same catalog.

## Product Purpose

One address for the team's small developer tools and proofs of concept, so that a new tool does
not need its own deployment, ingress or bookmark. The owner's stated goal is **developer
experience**: the tool someone needs is one keystroke away, opens instantly and looks and behaves
like the one next to it. Success is a developer who reaches for the hub instead of an online
formatter or a one-off script.

## Positioning

A plugin host, not a portal of links. Every tool is a plugin in this repository: a static frontend
served from `/apps/<id>/`, optionally with a backend that the hub starts as a child process on
first use and proxies on the same origin. Adding a tool is one entry in `plugins.json`.

## Operating Context

- Used during work on a corporate network, sometimes over VPN: external font, script or image
  hosts may be blocked, so every plugin ships its own assets.
- Two ways to run it:
  - **Full hub** (Node server, one container, Jenkins to Kubernetes): every plugin works, backends
    included.
  - **Static copy on GitHub Pages** under the `ekipspace` organisation (confirmed plan): only what
    runs in the browser works there.
- Tools are opened for a minute or two at a time, many times a day, next to an editor and a
  terminal. Nobody reads the hub; they pass through it.

## Capabilities and Constraints

- Plugins today: Retro Board (Vue 3, WebSocket backend, falls back to a single-device mode without
  it), Bruno Syncer (FastAPI backend), Text Diff and Dev Toolbox (single static files, no
  backend), Mock API (Node backend).
- **Confirmed plan:** Kıraathane (the team's party-game site, a separate repository) will be added
  as a plugin.
- **Confirmed for the first stage:** on GitHub Pages, Mock API and Bruno Syncer may be missing.
  Making them work without a server (Supabase was named as a possibility) is later work and
  **undecided**.
- The interface is in Turkish.
- The hub keeps favourites and recently opened tools in the browser (`localStorage`); nothing
  about a visitor is stored on a server.
- Backends are in-memory: a restart loses Retro Board rooms and Mock API endpoints.
- The landing page has keyboard shortcuts: `/` focuses search, `1`–`9` open a tool.

## Brand Commitments

- Name: **POC Hub** (repository `ekipspace/hub`).
- The owner chose a visual identity of the hub's own, not Kıraathane's. All plugins share that
  identity; a plugin does not bring its own colours or type.

## Evidence on Hand

- `plugins.json`: the real catalog, with names and descriptions.
- The five plugin interfaces under `plugins/`.
- No user research, usage data or screenshots from real use exist. Do not invent any.

## Product Principles

1. **Developer experience first.** Speed to the tool matters more than how the catalog looks:
   search, keyboard, the last tools used.
2. **One hub, one look.** A plugin feels like a room of the same building, not a different site.
3. **Works where the team works.** No external hosts, no accounts, nothing to install.
4. **Honest about what runs where.** A tool that needs a server says so instead of failing.
5. **Adding a tool is one entry.** The catalog is generated from `plugins.json`, never hand-edited.

## Accessibility & Inclusion

- Every action is reachable from the keyboard, with a visible focus ring.
- Respect `prefers-reduced-motion`. No required standard has been set beyond that.
