import { currentUser, hasRole, settings, withLock } from "./store.js";
import { MAX_PORTIONS, getMenu } from "./src/menu-data.js";
import { dateKey, formatDate, getPortions, istanbulClock, loadRes, parseKey } from "./features.js";

const FAV_KEY = "kys_favorites";
const NOTIF_KEY = "kys_notifications";
const SNAP_KEY = "kys_fav_snapshots";
const MAX_NOTIFICATIONS = 50;
const MAX_WATCH_DAYS = 14;

const TYPE_META = {
  in_menu: ["Menüde", "act"],
  ok: ["Stok Yeterli", "ok"],
  restocked: ["Tekrar Stokta", "ok"],
  low: ["Azalıyor", "low"],
  out: ["Tükendi", "out"],
  stock: ["Stok Güncellendi", "act"],
  closed: ["Durum Değişti", "out"]
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatTimestamp(ts) {
  if (!ts) return "Kayıt yok";
  return new Date(ts).toLocaleString("tr-TR", {
    timeZone: "Europe/Istanbul",
    dateStyle: "short",
    timeStyle: "short"
  });
}

function readMap(key) {
  let raw;
  try { raw = JSON.parse(localStorage.getItem(key)); }
  catch { return {}; }
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* Tarayıcı depolaması kullanılamıyorsa sessizce geç */ }
}

function dispatchChange(key) {
  window.dispatchEvent(new CustomEvent("kys-change", { detail: key }));
}

const isValidDateKey = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));

function addDays(baseKey, offset) {
  const date = parseKey(baseKey);
  date.setDate(date.getDate() + offset);
  return dateKey(date);
}

function dishStatus(inMenu, left) {
  if (!inMenu) return "closed";
  if (left <= 0) return "out";
  if (left < MAX_PORTIONS * 0.3) return "low";
  return "ok";
}

function getFavorites(userId = currentUser().id) {
  const list = readMap(FAV_KEY)[userId];
  return Array.isArray(list) ? list.filter(id => typeof id === "string" && id.trim()) : [];
}

const isFavorite = (dishId, userId = currentUser().id) => getFavorites(userId).includes(dishId);

function getNotifications(userId = currentUser().id) {
  const list = readMap(NOTIF_KEY)[userId];
  if (!Array.isArray(list)) return [];
  return list
    .filter(item => item && typeof item.id === "string" && typeof item.message === "string")
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

const getUnreadCount = (userId = currentUser().id) =>
  getNotifications(userId).filter(item => !item.read).length;

function getWatchedDates(config, todayKey, userSnapshot, preferredDateKey) {
  const dates = new Set();
  const first = Number.isInteger(config.firstDay) ? Math.max(0, config.firstDay) : 0;
  const last = Number.isInteger(config.lastDay) ? Math.min(config.lastDay, first + MAX_WATCH_DAYS - 1) : first;
  for (let offset = first; offset <= last; offset += 1) {
    dates.add(addDays(todayKey, offset));
  }
  for (const snapKey of Object.keys(userSnapshot)) {
    const [d] = snapKey.split("::");
    if (isValidDateKey(d) && d >= todayKey) dates.add(d);
  }
  if (preferredDateKey && isValidDateKey(preferredDateKey) && preferredDateKey >= todayKey) {
    if (getMenu(parseKey(preferredDateKey))) dates.add(preferredDateKey);
  }
  return [...dates].sort();
}

function buildNotification(type, dishId, key, title, message, extra = {}) {
  return {
    id: crypto.randomUUID(),
    type,
    dishId,
    dateKey: key,
    title,
    message,
    createdAt: Date.now(),
    read: false,
    ...extra
  };
}

function removeDishSnapshots(allSnaps, userId, dishId) {
  const userSnap = allSnaps[userId];
  if (!userSnap || typeof userSnap !== "object") return false;
  let changed = false;
  const cleaned = {};
  for (const [k, v] of Object.entries(userSnap)) {
    if (k.endsWith(`::${dishId}`)) changed = true;
    else cleaned[k] = v;
  }
  if (changed) allSnaps[userId] = cleaned;
  return changed;
}

function syncFavoriteNotifications(preferredDateKey = "") {
  const user = currentUser();
  if (!user || user.role !== "student") return Promise.resolve(false);
  const userId = user.id;

  return withLock(`kys_notifications_${userId}`, () => {
    if (!hasRole("student") || currentUser().id !== userId) return false;
    const favs = getFavorites(userId);
    const allSnaps = readMap(SNAP_KEY);
    const prevSnap = allSnaps[userId] && typeof allSnaps[userId] === "object" ? allSnaps[userId] : {};

    if (!favs.length) {
      if (Object.keys(prevSnap).length) {
        allSnaps[userId] = {};
        writeJson(SNAP_KEY, allSnaps);
      }
      return false;
    }

    const todayKey = istanbulClock().date;
    const config = settings();
    const records = loadRes();
    const watchedDates = getWatchedDates(config, todayKey, prevSnap, preferredDateKey);
    const menuByDate = new Map(watchedDates.map(key => {
      const dateObj = parseKey(key);
      const menu = getMenu(dateObj);
      return [key, { dateObj, dishes: menu ? menu.flatMap(category => category.dishes) : null }];
    }));

    const allNotifs = readMap(NOTIF_KEY);
    const list = Array.isArray(allNotifs[userId]) ? [...allNotifs[userId]] : [];
    const nextSnap = {};
    let snapChanged = false;
    let notifsChanged = false;

    for (const snapKey of Object.keys(prevSnap)) {
      const [d] = snapKey.split("::");
      if (!isValidDateKey(d) || d < todayKey) snapChanged = true;
    }

    for (const key of watchedDates) {
      const { dateObj, dishes } = menuByDate.get(key);
      const formattedDate = formatDate(key);
      for (const dishId of favs) {
        const snapKey = `${key}::${dishId}`;
        const prev = prevSnap[snapKey];
        const found = dishes ? dishes.find(item => item.id === dishId) : null;
        const inMenu = Boolean(found);
        const left = inMenu ? getPortions(dateObj, dishId, records) : 0;
        const status = dishStatus(inMenu, left);

        if (!prev) {
          if (inMenu) {
            if (status === "out") {
              list.unshift(buildNotification("out", dishId, key, `Stok tükendi: ${dishId}`, `${formattedDate} menüsündeki favori yemeğin şu an tükendi.`));
            } else if (status === "low") {
              list.unshift(buildNotification("low", dishId, key, `Stok azalıyor: ${dishId}`, `${formattedDate} menüsündeki favori yemeğin stoğu azalıyor (${left} porsiyon kaldı).`));
            } else {
              list.unshift(buildNotification("in_menu", dishId, key, `Favori yemeğin menüde: ${dishId}`, `${formattedDate} menüsünde yer alıyor (${left} porsiyon kaldı).`));
            }
            notifsChanged = true;
          }
          nextSnap[snapKey] = { inMenu, status, left };
          snapChanged = true;
          continue;
        }

        if (prev.inMenu && !inMenu) {
          list.unshift(buildNotification("closed", dishId, key, `Menü durumu değişti: ${dishId}`, `${formattedDate} tarihi artık hizmete kapalı olduğundan favori yemeğin menüde görünmüyor.`));
          notifsChanged = true;
          snapChanged = true;
        } else if (!prev.inMenu && inMenu) {
          list.unshift(buildNotification("in_menu", dishId, key, `Tekrar menüde: ${dishId}`, `${formattedDate} menüsünde yeniden yer alıyor (${left} porsiyon kaldı).`));
          notifsChanged = true;
          snapChanged = true;
        } else if (prev.inMenu && inMenu && prev.status !== status) {
          if (status === "out") {
            list.unshift(buildNotification("out", dishId, key, `Stok tükendi: ${dishId}`, `${formattedDate} menüsünde tükendi (önceki: ${prev.left} porsiyon).`));
          } else if (prev.status === "out") {
            list.unshift(buildNotification("restocked", dishId, key, `Tekrar stokta: ${dishId}`, `${formattedDate} menüsünde yeniden uygun (${left} porsiyon kaldı).`));
          } else if (status === "low") {
            list.unshift(buildNotification("low", dishId, key, `Stok azalıyor: ${dishId}`, `${formattedDate} menüsünde ${left} porsiyon kaldı (önceki: ${prev.left}).`));
          } else {
            list.unshift(buildNotification("ok", dishId, key, `Stok yenilendi: ${dishId}`, `${formattedDate} menüsünde yeterli stok var (${left} porsiyon kaldı).`));
          }
          notifsChanged = true;
          snapChanged = true;
        } else if (prev.inMenu && inMenu && prev.left !== left) {
          const existingIdx = list.findIndex(item =>
            !item.read && item.type === "stock" && item.dishId === dishId && item.dateKey === key
          );
          if (existingIdx >= 0) {
            const existing = list.splice(existingIdx, 1)[0];
            const fromLeft = typeof existing.fromLeft === "number" ? existing.fromLeft : prev.left;
            const message = fromLeft === left
              ? `${formattedDate} menüsünde tekrar ${left} porsiyon mevcut.`
              : `${formattedDate} menüsünde ${left} porsiyon kaldı (önceki: ${fromLeft}).`;
            list.unshift({ ...existing, fromLeft, toLeft: left, message, createdAt: Date.now() });
          } else {
            list.unshift(buildNotification(
              "stock",
              dishId,
              key,
              `Stok güncellendi: ${dishId}`,
              `${formattedDate} menüsünde ${left} porsiyon kaldı (önceki: ${prev.left}).`,
              { fromLeft: prev.left, toLeft: left }
            ));
          }
          notifsChanged = true;
          snapChanged = true;
        }

        nextSnap[snapKey] = { inMenu, status, left };
      }
    }

    const prevKeys = Object.keys(prevSnap);
    const nextKeys = Object.keys(nextSnap);
    if (prevKeys.length !== nextKeys.length) snapChanged = true;

    if (snapChanged) {
      allSnaps[userId] = nextSnap;
      writeJson(SNAP_KEY, allSnaps);
    }
    if (notifsChanged) {
      allNotifs[userId] = list
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        .slice(0, MAX_NOTIFICATIONS);
      writeJson(NOTIF_KEY, allNotifs);
      dispatchChange(NOTIF_KEY);
    }
    return notifsChanged;
  });
}

async function toggleFavorite(dishId, preferredDateKey = "") {
  const user = currentUser();
  if (!user || user.role !== "student" || !dishId) return false;
  const userId = user.id;
  let added = false;

  await withLock(`kys_notifications_${userId}`, () => {
    const allFavs = readMap(FAV_KEY);
    const list = Array.isArray(allFavs[userId]) ? allFavs[userId].filter(id => typeof id === "string") : [];
    const idx = list.indexOf(dishId);
    if (idx >= 0) {
      list.splice(idx, 1);
      allFavs[userId] = list;
      writeJson(FAV_KEY, allFavs);
      const allSnaps = readMap(SNAP_KEY);
      if (removeDishSnapshots(allSnaps, userId, dishId)) writeJson(SNAP_KEY, allSnaps);
      added = false;
    } else {
      list.push(dishId);
      allFavs[userId] = list;
      writeJson(FAV_KEY, allFavs);
      added = true;
    }
    dispatchChange(FAV_KEY);
  });

  if (added) await syncFavoriteNotifications(preferredDateKey);
  return added;
}

function removeFavorite(dishId) {
  const user = currentUser();
  if (!user || user.role !== "student" || !dishId) return Promise.resolve(false);
  const userId = user.id;

  return withLock(`kys_notifications_${userId}`, () => {
    const allFavs = readMap(FAV_KEY);
    const list = Array.isArray(allFavs[userId]) ? allFavs[userId].filter(id => typeof id === "string") : [];
    const next = list.filter(id => id !== dishId);
    if (next.length === list.length) return false;
    allFavs[userId] = next;
    writeJson(FAV_KEY, allFavs);
    const allSnaps = readMap(SNAP_KEY);
    if (removeDishSnapshots(allSnaps, userId, dishId)) writeJson(SNAP_KEY, allSnaps);
    dispatchChange(FAV_KEY);
    return true;
  });
}

function mutateNotifications(mutator) {
  const user = currentUser();
  if (!user || user.role !== "student") return Promise.resolve(false);
  const userId = user.id;

  return withLock(`kys_notifications_${userId}`, () => {
    const allNotifs = readMap(NOTIF_KEY);
    const current = Array.isArray(allNotifs[userId]) ? [...allNotifs[userId]] : [];
    const next = mutator(current);
    if (!next) return false;
    allNotifs[userId] = next;
    writeJson(NOTIF_KEY, allNotifs);
    dispatchChange(NOTIF_KEY);
    return true;
  });
}

const markNotificationRead = id => mutateNotifications(list => {
  let changed = false;
  const next = list.map(item => {
    if (item.id === id && !item.read) { changed = true; return { ...item, read: true }; }
    return item;
  });
  return changed ? next : null;
});

const markAllNotificationsRead = () => mutateNotifications(list =>
  list.some(item => !item.read) ? list.map(item => ({ ...item, read: true })) : null
);

const clearNotification = id => mutateNotifications(list => {
  const next = list.filter(item => item.id !== id);
  return next.length === list.length ? null : next;
});

const clearAllNotifications = () => mutateNotifications(list => (list.length ? [] : null));

let notifDialog = null;
let onNotifChange = null;

function ensureNotifDialog() {
  if (notifDialog) return notifDialog;
  notifDialog = document.createElement("dialog");
  notifDialog.className = "booking-dialog notif-dialog";
  notifDialog.setAttribute("aria-labelledby", "notif-title");
  notifDialog.addEventListener("close", () => { onNotifChange?.(); });
  document.body.appendChild(notifDialog);
  return notifDialog;
}

function renderNotifDialog() {
  const dlg = ensureNotifDialog();
  const scroll = dlg.scrollTop;
  const userId = currentUser().id;
  const favs = getFavorites(userId);
  const items = getNotifications(userId);
  const unread = items.filter(item => !item.read).length;

  dlg.innerHTML = `<div class="dialog-heading">
    <h2 id="notif-title">Favori Bildirimleri</h2>
    <button type="button" class="btn" data-notif-close aria-label="Kapat">×</button>
  </div>
  <section class="notif-favs">
    <h3>Favori yemeklerim (${favs.length})</h3>
    ${favs.length
      ? `<div class="fav-chip-list">${favs.map(name => `<span class="fav-chip">★ ${escapeHtml(name)} <button type="button" class="fav-chip-remove" data-fav-remove="${escapeHtml(name)}" aria-label="${escapeHtml(name)} favorilerden çıkar">×</button></span>`).join("")}</div>`
      : '<p class="sub">Menüdeki yemek kartlarında ★ simgesine tıklayarak favori ekleyebilirsin.</p>'}
  </section>
  <section>
    <div class="notif-toolbar">
      <h3>Bildirimler (${unread} okunmamış)</h3>
      <div class="notif-bulk-actions">
        <button type="button" class="btn sm" data-notif-read-all ${unread ? "" : "disabled"}>Tümünü Okundu İşaretle</button>
        <button type="button" class="btn sm danger" data-notif-clear-all ${items.length ? "" : "disabled"}>Tümünü Temizle</button>
      </div>
    </div>
    ${items.length ? `<ul class="notif-list">
      ${items.map(item => {
        const [label, cls] = TYPE_META[item.type] || ["Bilgi", "act"];
        const idAttr = escapeHtml(item.id);
        return `<li class="notif-item${item.read ? " is-read" : " is-unread"}">
          <div class="notif-item-head">
            <span class="pill ${cls}">${label}</span>
            <small class="sub">${formatTimestamp(item.createdAt)}</small>
          </div>
          <strong>${escapeHtml(item.title)}</strong>
          <p class="sub">${escapeHtml(item.message)}</p>
          <div class="actions">
            ${item.read ? '<span class="sub notif-read-label">Okundu</span>' : `<button type="button" class="btn sm" data-notif-read="${idAttr}">Okundu İşaretle</button>`}
            <button type="button" class="btn sm danger" data-notif-clear="${idAttr}">Temizle</button>
          </div>
        </li>`;
      }).join("")}
    </ul>` : '<p class="closed">Henüz bildirimin yok.</p>'}
  </section>`;

  dlg.scrollTop = scroll;
  dlg.querySelector("[data-notif-close]").onclick = () => dlg.close();
  dlg.querySelector("[data-notif-read-all]").onclick = async () => {
    await markAllNotificationsRead();
    onNotifChange?.();
  };
  dlg.querySelector("[data-notif-clear-all]").onclick = async () => {
    await clearAllNotifications();
    onNotifChange?.();
  };
  dlg.querySelectorAll("[data-notif-read]").forEach(button => {
    button.onclick = async () => {
      button.disabled = true;
      await markNotificationRead(button.dataset.notifRead);
      onNotifChange?.();
    };
  });
  dlg.querySelectorAll("[data-notif-clear]").forEach(button => {
    button.onclick = async () => {
      button.disabled = true;
      await clearNotification(button.dataset.notifClear);
      onNotifChange?.();
    };
  });
  dlg.querySelectorAll("[data-fav-remove]").forEach(button => {
    button.onclick = async () => {
      button.disabled = true;
      await removeFavorite(button.dataset.favRemove);
      onNotifChange?.();
    };
  });
}

function openNotificationsDialog({ onChange } = {}) {
  if (!hasRole("student")) return;
  onNotifChange = onChange || null;
  const dlg = ensureNotifDialog();
  renderNotifDialog();
  if (!dlg.open) {
    dlg.showModal();
    dlg.scrollTop = 0;
  }
}

function refreshNotificationsDialogIfOpen() {
  if (notifDialog?.open) renderNotifDialog();
}

function closeNotificationsDialog() {
  if (notifDialog?.open) notifDialog.close();
}

export {
  FAV_KEY,
  NOTIF_KEY,
  clearAllNotifications,
  clearNotification,
  closeNotificationsDialog,
  getFavorites,
  getNotifications,
  getUnreadCount,
  isFavorite,
  markAllNotificationsRead,
  markNotificationRead,
  openNotificationsDialog,
  refreshNotificationsDialogIfOpen,
  removeFavorite,
  syncFavoriteNotifications,
  toggleFavorite
};
