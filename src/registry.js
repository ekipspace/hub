/* Plugin manifest yükleyici: plugins.json okur, yolları çözümler. */

const fs = require("fs");
const path = require("path");

const MANIFEST = path.resolve(__dirname, "..", "plugins.json");

class Registry {
  constructor() {
    this.plugins = new Map();
    this.load();
  }

  load() {
    const raw = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
    const baseDir = path.dirname(MANIFEST);
    for (const p of raw.plugins || []) {
      this.plugins.set(p.id, {
        ...p,
        root: path.resolve(baseDir, p.root),
        dist: p.dist ? path.resolve(baseDir, p.dist) : null,
      });
    }
    console.log(`[registry] ${this.plugins.size} plugin yüklendi: ${[...this.plugins.keys()].join(", ")}`);
  }

  get(id) {
    return this.plugins.get(id);
  }

  all() {
    return Object.fromEntries(this.plugins);
  }

  list() {
    return [...this.plugins.values()].map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      icon: p.icon,
      hasBackend: !!(p.backend && p.backend.enabled),
      hasFrontend: !!p.dist,
      port: p.backend ? p.backend.port : null,
    }));
  }
}

module.exports = { Registry };
