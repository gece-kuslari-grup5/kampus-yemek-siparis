import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const IGNORE_DIRS = new Set(["node_modules", ".git", ".figma", "dist", "public"]);
const TEXT_EXTS = new Set([".html", ".css", ".js", ".mjs", ".json", ".yml", ".yaml"]);

let passed = 0;
let failed = 0;

function record(label, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${label}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL  ${label}`);
    console.error(`      ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function recordAsync(label, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${label}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL  ${label}`);
    console.error(`      ${error instanceof Error ? error.message : String(error)}`);
  }
}

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!IGNORE_DIRS.has(entry.name)) results.push(...walkFiles(path.join(dir, entry.name)));
    } else {
      results.push(path.join(dir, entry.name));
    }
  }
  return results.sort();
}

const rel = fullPath => path.relative(ROOT, fullPath).replaceAll("\\", "/");
const allFiles = walkFiles(ROOT);
const jsFiles = allFiles.filter(f => f.endsWith(".js") || f.endsWith(".mjs"));
const appJsFiles = jsFiles.filter(f => !rel(f).startsWith("scripts/"));

console.log(`Kampus Yemek - temel kontrol kosumu (${allFiles.length} dosya taraniyor)\n`);

// 1. Merge conflict marker kontrolü
record("Git cakisma (conflict) isareti yok", () => {
  const pattern = /^(<{7}|={7}|>{7})(\s|$)/m;
  const hits = [];
  for (const file of allFiles) {
    if (!TEXT_EXTS.has(path.extname(file))) continue;
    const text = fs.readFileSync(file, "utf8");
    if (pattern.test(text)) hits.push(rel(file));
  }
  assert.deepEqual(hits, [], `Cakisma isareti bulunan dosyalar: ${hits.join(", ")}`);
});

// 2. JSON doğrulama (kök JSON dosyaları)
const jsonFiles = allFiles.filter(f => f.endsWith(".json"));
for (const file of jsonFiles) {
  record(`JSON dogrulama: ${rel(file)}`, () => {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.ok(parsed && typeof parsed === "object", "JSON nesne olmali");
    if (rel(file) === "package.json") {
      assert.equal(parsed.type, "module", 'package.json "type": "module" olmali');
      assert.ok(parsed.scripts?.check, 'package.json "scripts.check" tanimli olmali');
      assert.ok(parsed.scripts?.test, 'package.json "scripts.test" tanimli olmali');
      assert.ok(parsed.scripts?.format, 'package.json "scripts.format" tanimli olmali');
    }
  });
}

// 3. JavaScript sözdizimi kontrolü (node --check)
for (const file of jsFiles) {
  record(`JS sozdizimi: ${rel(file)}`, () => {
    const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr || result.stdout || "node --check basarisiz");
  });
}

// 4. HTML yapı ve yerel kaynak kontrolü
record("HTML yapi ve yerel baglantilar: index.html", () => {
  const htmlPath = path.join(ROOT, "index.html");
  const html = fs.readFileSync(htmlPath, "utf8");
  assert.match(html, /^\s*<!doctype html>/i, "DOCTYPE eksik");
  assert.match(html, /<html[^>]+lang="tr"/i, 'lang="tr" eksik');
  assert.match(html, /<meta[^>]+charset="utf-8"/i, "UTF-8 meta etiketi eksik");
  assert.match(html, /<meta[^>]+name="viewport"/i, "viewport meta etiketi eksik");
  assert.match(html, /<title>.+<\/title>/i, "title etiketi eksik");

  for (const requiredId of ["view", "app-status", "account", "system-announcements", "tabNotifications", "notifBadge"]) {
    assert.ok(html.includes(`id="${requiredId}"`), `Gerekli element eksik: #${requiredId}`);
  }

  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  const seen = new Set();
  const dupes = [];
  for (const id of ids) {
    if (seen.has(id)) dupes.push(id);
    seen.add(id);
  }
  assert.deepEqual(dupes, [], `Yinelenen HTML id bulundu: ${dupes.join(", ")}`);

  for (const tag of ["html", "body", "header", "nav", "main", "footer"]) {
    const opens = (html.match(new RegExp(`<${tag}(?:\\s[^>]*)?>`, "gi")) || []).length;
    const closes = (html.match(new RegExp(`</${tag}\\s*>`, "gi")) || []).length;
    assert.equal(opens, closes, `<${tag}> etiketleri dengesiz (${opens} acilis, ${closes} kapanis)`);
  }

  const refs = [...html.matchAll(/\b(?:src|href)="([^"]+)"/gi)].map(match => match[1]);
  for (const ref of refs) {
    if (/^(?:data:|https?:|\/\/|#)/i.test(ref) || ref === "./") continue;
    const resolved = path.resolve(ROOT, ref.split("?")[0]);
    assert.ok(fs.existsSync(resolved), `HTML kaynak dosyasi bulunamadi: ${ref}`);
  }
});

// 5. CSS süslü parantez dengesi kontrolü
record("CSS blok dengesi: style.css", () => {
  const raw = fs.readFileSync(path.join(ROOT, "style.css"), "utf8");
  const stripped = raw
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, "");
  let depth = 0;
  for (const ch of stripped) {
    if (ch === "{") depth += 1;
    else if (ch === "}") depth -= 1;
    assert.ok(depth >= 0, "Fazladan kapanan '}' bulundu");
  }
  assert.equal(depth, 0, `Kapanmamis CSS blogu sayisi: ${depth}`);
});

// 6. ES Module import/export eşleşme kontrolü
function parseExports(source) {
  const names = new Set();
  for (const match of source.matchAll(/\bexport\s*\{([^}]+)\}/g)) {
    for (const part of match[1].split(",")) {
      const cleaned = part.trim();
      if (!cleaned) continue;
      const pieces = cleaned.split(/\s+as\s+/);
      names.add((pieces[1] || pieces[0]).trim());
    }
  }
  for (const match of source.matchAll(/\bexport\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) {
    names.add(match[1]);
  }
  return names;
}

record("ES Module import/export tutarliligi", () => {
  const exportCache = new Map();
  for (const file of appJsFiles) {
    exportCache.set(file, parseExports(fs.readFileSync(file, "utf8")));
  }
  for (const file of appJsFiles) {
    const source = fs.readFileSync(file, "utf8");
    for (const match of source.matchAll(/\bimport\s*\{([^}]+)\}\s*from\s*["'](\.[^"']+)["']/g)) {
      const target = path.resolve(path.dirname(file), match[2]);
      assert.ok(fs.existsSync(target), `${rel(file)}: import edilen dosya bulunamadi -> ${match[2]}`);
      const targetExports = exportCache.get(target) || parseExports(fs.readFileSync(target, "utf8"));
      for (const part of match[1].split(",")) {
        const cleaned = part.trim();
        if (!cleaned) continue;
        const importedName = cleaned.split(/\s+as\s+/)[0].trim();
        assert.ok(
          targetExports.has(importedName),
          `${rel(file)}: "${importedName}" adi ${rel(target)} dosyasindan export edilmiyor`
        );
      }
    }
  }
});

// 7. Bellek içi fonksiyonel duman (smoke) testleri
function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: key => (map.has(String(key)) ? map.get(String(key)) : null),
    setItem: (key, value) => { map.set(String(key), String(value)); },
    removeItem: key => { map.delete(String(key)); },
    clear: () => { map.clear(); }
  };
}

function escapeMock(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function installBrowserMocks() {
  globalThis.localStorage = createMemoryStorage();
  globalThis.sessionStorage = createMemoryStorage();
  globalThis.window = {
    dispatchEvent() {},
    addEventListener() {},
    removeEventListener() {}
  };
  if (typeof globalThis.CustomEvent !== "function") {
    globalThis.CustomEvent = class CustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    };
  }
  const createElement = (tag = "div") => {
    let text = "";
    return {
      tagName: tag.toUpperCase(),
      className: "",
      innerHTML: "",
      open: false,
      attributes: new Map(),
      setAttribute(k, v) { this.attributes.set(k, String(v)); },
      getAttribute(k) { return this.attributes.get(k) ?? null; },
      appendChild() {},
      addEventListener() {},
      removeEventListener() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
      set textContent(v) { text = String(v ?? ""); this.innerHTML = escapeMock(text); },
      get textContent() { return text; }
    };
  };
  globalThis.document = {
    body: createElement("body"),
    createElement,
    querySelector: () => null,
    querySelectorAll: () => []
  };
}

installBrowserMocks();
const loadModule = relativePath => import(pathToFileURL(path.join(ROOT, relativePath)).href);

await recordAsync("Smoke test: store.js ve src/menu-data.js", async () => {
  const store = await loadModule("store.js");
  const menuData = await loadModule("src/menu-data.js");
  assert.equal(store.DEFAULT_SETTINGS.dailyCapacity, 500);
  assert.ok(store.DEMO_USERS.some(u => u.role === "admin"));
  assert.ok(store.DEMO_USERS.some(u => u.role === "student"));
  assert.equal(menuData.getMenu(new Date(2026, 11, 21)).length, 5, "Pazartesi menusu 5 kategori olmali");
  assert.equal(menuData.getMenu(new Date(2026, 11, 20)), null, "Pazar gunu varsayilan olarak kapali olmali");
  assert.equal(menuData.getMenu(new Date(2026, 11, 20), true).length, 5);
});

await recordAsync("Smoke test: announcements.js (KYS-25)", async () => {
  const store = await loadModule("store.js");
  const ann = await loadModule("announcements.js");

  sessionStorage.setItem(store.SESSION_KEY, "demo-admin");
  assert.equal((await ann.addAnnouncement({ title: "", body: "Detay" })).ok, false);
  assert.equal((await ann.addAnnouncement({ title: "   ", body: "Detay" })).ok, false);
  assert.equal((await ann.addAnnouncement({ title: "Baslik", body: "   " })).ok, false);

  sessionStorage.setItem(store.SESSION_KEY, "local-student");
  assert.equal((await ann.addAnnouncement({ title: "Yetkisiz", body: "Deneme" })).ok, false);

  sessionStorage.setItem(store.SESSION_KEY, "demo-admin");
  const created = await ann.addAnnouncement({
    title: "Tatil Nedeniyle Yemekhane Kapalıdır",
    body: "Yarın hizmet verilmeyecektir.",
    active: true
  });
  assert.equal(created.ok, true);
  assert.equal(ann.getActiveAnnouncements().length, 1);

  const updated = await ann.updateAnnouncement(created.announcement.id, {
    title: "Tatil Duyurusu",
    body: "Güncel duyuru metni.",
    active: true
  });
  assert.equal(updated.ok, true);
  assert.equal(ann.getActiveAnnouncements()[0].title, "Tatil Duyurusu");

  const deactivated = await ann.toggleAnnouncement(created.announcement.id);
  assert.equal(deactivated.ok, true);
  assert.equal(ann.getActiveAnnouncements().length, 0);
  assert.equal(ann.loadAnnouncements().length, 1);

  const removed = await ann.deleteAnnouncement(created.announcement.id);
  assert.equal(removed.ok, true);
  assert.equal(ann.loadAnnouncements().length, 0);
});

await recordAsync("Smoke test: notifications.js (KYS-17)", async () => {
  const store = await loadModule("store.js");
  const features = await loadModule("features.js");
  const notif = await loadModule("notifications.js");

  localStorage.setItem(store.SETTINGS_KEY, JSON.stringify({
    ...store.DEFAULT_SETTINGS,
    days: [0, 1, 2, 3, 4, 5, 6],
    firstDay: 0,
    lastDay: 1,
    dailyCapacity: 500
  }));
  localStorage.setItem(features.RES_KEY, JSON.stringify([]));
  sessionStorage.setItem(store.SESSION_KEY, "local-student");

  assert.equal(await notif.toggleFavorite("Ayran"), true);
  assert.equal(notif.isFavorite("Ayran"), true);
  const initialCount = notif.getNotifications("local-student").length;
  assert.ok(initialCount >= 1, "Favori yemek menudeyken bildirim uretilmeli");
  assert.ok(notif.getNotifications("local-student").some(n => n.type === "in_menu"));

  await notif.syncFavoriteNotifications();
  assert.equal(notif.getNotifications("local-student").length, initialCount, "Degisiklik yokken cift bildirim olusmamali");

  // Kullanıcı izolasyonu kontrolü
  assert.equal(notif.getFavorites("demo-student").length, 0);
  assert.equal(notif.getNotifications("demo-student").length, 0);

  // 1 rezervasyon -> stok azalma bildirimi (500 -> 499)
  localStorage.setItem(features.RES_KEY, JSON.stringify([{
    version: 3,
    id: "check-res-1",
    userId: "demo-student",
    date: features.istanbulClock().date,
    items: [{ id: "Ayran", name: "Ayran", category: "extras" }],
    slot: "12:00",
    type: "ye",
    status: "active",
    created: Date.now()
  }]));
  await notif.syncFavoriteNotifications();
  assert.ok(notif.getNotifications("local-student").some(n => n.type === "stock"));

  // Günlük kapasite geçişleri (ok -> low -> out -> restocked)
  const setCap = cap => localStorage.setItem(store.SETTINGS_KEY, JSON.stringify({
    ...store.DEFAULT_SETTINGS,
    days: [0, 1, 2, 3, 4, 5, 6],
    firstDay: 0,
    lastDay: 1,
    dailyCapacity: cap
  }));
  setCap(100);
  await notif.syncFavoriteNotifications();
  assert.ok(notif.getNotifications("local-student").some(n => n.type === "low"));

  setCap(0);
  await notif.syncFavoriteNotifications();
  assert.ok(notif.getNotifications("local-student").some(n => n.type === "out"));

  setCap(500);
  await notif.syncFavoriteNotifications();
  assert.ok(notif.getNotifications("local-student").some(n => n.type === "restocked"));

  // Okundu ve temizlendi akışı
  const beforeUnread = notif.getUnreadCount("local-student");
  const sampleId = notif.getNotifications("local-student")[0].id;
  await notif.markNotificationRead(sampleId);
  assert.equal(notif.getUnreadCount("local-student"), beforeUnread - 1);

  await notif.markAllNotificationsRead();
  assert.equal(notif.getUnreadCount("local-student"), 0);

  const beforeLen = notif.getNotifications("local-student").length;
  await notif.clearNotification(sampleId);
  assert.equal(notif.getNotifications("local-student").length, beforeLen - 1);

  await notif.clearAllNotifications();
  assert.equal(notif.getNotifications("local-student").length, 0);

  await notif.syncFavoriteNotifications();
  assert.equal(notif.getNotifications("local-student").length, 0, "Temizlenen bildirim degisiklik yokken geri gelmemeli");

  assert.equal(await notif.toggleFavorite("Ayran"), false);
  assert.equal(notif.isFavorite("Ayran"), false);
});

console.log(`\nSonuc: ${passed} basarili, ${failed} basarisiz.`);
if (failed > 0) process.exitCode = 1;
