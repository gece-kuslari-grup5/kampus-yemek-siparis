import { SETTINGS_KEY, DEMO_USERS, DEFAULT_SETTINGS, writeLocal, settings, currentUser, hasRole, withLock, STATUSES } from "./store.js";
import { ROTATION, CATEGORIES, COMPLEMENTARY_PRODUCTS, MAX_PORTIONS, getMenu } from "./src/menu-data.js";
import { bindWalletSection, renderWalletSection } from "./wallet.js";
import { bindPasswordResetSection, renderPasswordResetSection } from "./password-reset.js";

const dateKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parseKey = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const RES_KEY = "kys_reservations";
const SERVICE_SLOTS = Object.keys(DEFAULT_SETTINGS.slots).map(id => ({
  id, end: `${Number(id.slice(0, 2)) + 1}:00`
}));
const DELIVERY = {
  ye: { label: "Yemekhanede Ye", icon: "🍽️", description: "Yemeğini yemekhanede tüket." },
  goturu: { label: "Al Götür", icon: "🥡", description: "Yemeğini paket olarak teslim al." }
};
const findSlot = id => SERVICE_SLOTS.find(slot => slot.id === id);
const configuredSlots = () => SERVICE_SLOTS.map(slot => ({ ...slot, capacity: settings().slots[slot.id] }));
const slotLabel = id => {
  const slot = findSlot(id);
  return slot ? `${slot.id} – ${slot.end}` : id;
};
const ISTANBUL_CLOCK = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23"
});

function istanbulClock(now = new Date()) {
  const parts = Object.fromEntries(ISTANBUL_CLOCK.formatToParts(now).map(part => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

function bookingDateAllowed(date, current = istanbulClock().date) {
  const config = settings();
  const day = parseKey(date).getDay();
  const offset = (Date.parse(date) - Date.parse(current)) / 864e5;
  return config.days.includes(day) && offset >= config.firstDay && offset <= config.lastDay;
}

function timePassed(date, time) {
  const now = istanbulClock();
  return date < now.date || (date === now.date && time <= now.time);
}

const DATE_NOTICE = "Bu tarih rezervasyona açık değil.";
const DUPLICATE_NOTICE = "Bu tarih için günlük rezervasyon sınırına ulaştın.";
const slotEnded = (date, id) => timePassed(date, findSlot(id)?.end || id);
const formatDate = date => parseKey(date).toLocaleDateString("tr-TR", { dateStyle: "full" });
const capacityRecords = (date, records) => records.filter(r =>
  r.date === date && ["active", "delivered", "noShow"].includes(r.status));
const studentLimitReached = (date, records) => records.filter(r =>
  r.date === date && r.userId === currentUser().id).length >= settings().studentLimit;
const dailyRemaining = (date, records) => Math.max(0, settings().dailyCapacity - capacityRecords(date, records).length);
const slotRemaining = (date, slot, records) => Math.max(0,
  slot.capacity - capacityRecords(date, records).filter(r => r.slot === slot.id).length);

function getPortions(date, dishId, records) {
  const key = dateKey(date);
  const reserved = capacityRecords(key, records).filter(r => r.items.some(item => item.id === dishId)).length;
  return Math.min(dailyRemaining(key, records), Math.max(0, MAX_PORTIONS - reserved));
}

function loadRes() {
  let raw;
  try { raw = JSON.parse(localStorage.getItem(RES_KEY)); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  const entries = raw.filter(r => r && typeof r.id === "string" && typeof r.date === "string" && Array.isArray(r.items));
  const occupied = new Set(entries.filter(r => r.version >= 2 && r.userId === DEMO_USERS[0].id && r.status === "active")
    .map(r => r.date));
  return entries.map(r => {
    if (r.version >= 2) {
      const items = r.items.map(item => COMPLEMENTARY_PRODUCTS.includes(item.id) && item.category !== "extras"
        ? { ...item, category: "extras" }
        : item);
      return { ...r, items, status: r.status === "completed" ? "active" : r.status };
    }
    const mapped = r.slot?.replace(/:..$/, ":00");
    const menu = getMenu(parseKey(r.date), true);
    const slot = findSlot(mapped);
    const dishes = menu?.flatMap(category => category.dishes) || [];
    const items = r.items.map(name => {
      const match = dishes.find(dish => dish.id === name);
      return { id: name, name, category: match?.category || legacyCategory(name) };
    });
    let status = r.status;
    let migratedSlot = r.slot;
    if (status === "active") {
      if (!slot || !menu || occupied.has(r.date)) status = "legacy";
      else {
        occupied.add(r.date);
        migratedSlot = mapped;
      }
    }
    return { version: 2, id: r.id, userId: r.userId || DEMO_USERS[0].id, date: r.date, items,
      slot: migratedSlot, legacyTime: migratedSlot === r.slot && status !== "active",
      type: r.type, status: status === "completed" ? "active" : status, created: r.created, cancelledAt: r.cancelledAt, deliveredAt: r.deliveredAt };
  });
}

function legacyCategory(name) {
  if (COMPLEMENTARY_PRODUCTS.includes(name)) return "extras";
  if (["Sütlaç", "Revani"].includes(name)) return "dessert";
  return CATEGORIES.find(category => ROTATION.some(row => row[category.position] === name))?.id || "side";
}

function escapedText(value) {
  const span = document.createElement("span");
  span.textContent = value;
  return span.innerHTML;
}

function saveRes(records) {
  writeLocal(RES_KEY, records);
}

function updateRecords(task) {
  return withLock(RES_KEY, () => task(loadRes()));
}

const dlg = document.createElement("dialog");
dlg.className = "booking-dialog";
dlg.setAttribute("aria-labelledby", "booking-title");
document.body.appendChild(dlg);

function openReserve(date, { editing, onClose }) {
  const key = dateKey(date);
  const userId = currentUser().id;
  const menu = getMenu(date, Boolean(editing));
  const openingError = creationError(loadRes());
  if (openingError) return openingError;

  function creationError(records) {
    if (!hasRole("student") || currentUser().id !== userId) return "Öğrenci hesabı değişti.";
    if (editing) return menu ? "" : DATE_NOTICE;
    if (!menu || !bookingDateAllowed(key)) return DATE_NOTICE;
    return studentLimitReached(key, records) ? DUPLICATE_NOTICE : "";
  }
  const dishes = menu.flatMap(category => category.dishes);
  const selected = new Map();
  for (const item of editing?.items || []) {
    const dish = dishes.find(d => d.id === item.id);
    if (dish) selected.set(dish.category, dish);
  }
  let slotId = editing?.slot || "";
  let type = editing?.type || "";
  let busy = false;

  function validate(records) {
    const error = creationError(records);
    if (error) return error;
    if (editing && !records.some(r => r.id === editing.id && canEditReservation(r, userId))) return "Bu rezervasyon artık düzenlenemiyor.";
    if (!selected.size) return "En az bir yemek seç.";
    const inventory = records.filter(r => r.id !== editing?.id);
    if (!dailyRemaining(key, inventory)) return "Günlük porsiyon kapasitesi doldu.";
    if ([...selected.values()].some(dish => !getPortions(date, dish.id, inventory))) return "Seçtiğin yemeklerden biri tükendi.";
    const slot = configuredSlots().find(option => option.id === slotId);
    if (!slot) return "Bir saat aralığı seç.";
    if (slotEnded(key, slot.id) || slotRemaining(key, slot, inventory) === 0) return "Seçtiğin saat aralığı artık uygun değil.";
    if (!Object.hasOwn(DELIVERY, type)) return "Teslim şeklini seç.";
    return "";
  }

  function paint(message = "") {
    const records = loadRes();
    const inventory = records.filter(r => r.id !== editing?.id);
    dlg.innerHTML = `<div class="dialog-heading"><h2 id="booking-title">${editing ? "Rezervasyonu Düzenle" : "Rezervasyon Yap"}</h2>
      <button type="button" class="btn" data-close aria-label="Kapat">×</button></div>
      <p class="booking-date">${formatDate(key)}</p>
      <section><h3>Yemek seçimi <small>En az bir yemek seç</small></h3>
      ${menu.map(category => `<fieldset class="category-${category.id}"><legend>${category.label}</legend><div class="choice-grid">
        ${category.dishes.map((dish, index) => {
          const left = getPortions(date, dish.id, inventory);
          return `<button class="choice" data-food="${category.id}-${index}" aria-pressed="${selected.get(category.id)?.id === dish.id}" ${left ? "" : "disabled"}>
            <span aria-hidden="true">${dish.icon}</span> <strong>${dish.name}</strong><small>${left ? left + " porsiyon kaldı" : "Tükendi"}</small></button>`;
        }).join("")}</div></fieldset>`).join("")}</section>
      <section><h3>Saat aralığı <small>Zorunlu</small></h3><div class="choice-grid">
        ${configuredSlots().map(slot => {
          const left = slotRemaining(key, slot, inventory);
          const ended = slotEnded(key, slot.id);
          return `<button class="choice slot" data-slot="${slot.id}" aria-pressed="${slotId === slot.id}" ${ended || !left ? "disabled" : ""}>
            <strong>${slotLabel(slot.id)}</strong><small>${ended ? "Saat aralığı sona erdi" : left ? left + "/" + slot.capacity + " kişilik yer kaldı" : "Kontenjan dolu"}</small>
            <progress aria-label="Doluluk" value="${slot.capacity - left}" max="${slot.capacity || 1}"></progress></button>`;
        }).join("")}</div></section>
      <section><h3>Teslim şekli <small>Zorunlu</small></h3><div class="choice-grid">
        ${Object.entries(DELIVERY).map(([id, opt]) => `<button class="choice" data-type="${id}" aria-pressed="${type === id}">
          <span aria-hidden="true">${opt.icon}</span> <strong>${opt.label}</strong><small>${opt.description}</small></button>`).join("")}
      </div></section>
      <section class="booking-summary" aria-live="polite"><h3>Rezervasyon özeti</h3>
        <dl><dt>Tarih</dt><dd>${formatDate(key)}</dd>
        <dt>Yemekler</dt><dd>${[...selected.values()].map(dish => dish.name).join(", ") || "Seçilmedi"}</dd>
        <dt>Saat aralığı</dt><dd>${slotId ? slotLabel(slotId) : "Seçilmedi"}</dd>
        <dt>Teslim şekli</dt><dd>${DELIVERY[type]?.label || "Seçilmedi"}</dd></dl>
      </section>
      <p class="sub" role="status">${message || validate(records)}</p>
      <div class="actions"><button class="btn" data-close>Vazgeç</button>
      <button id="confirm-booking" class="btn primary" ${busy || validate(records) ? "disabled" : ""}>${editing ? "Değişiklikleri Kaydet" : "Rezervasyonu Onayla"}</button></div>`;

    function refresh(button, attribute) {
      const anchor = button.getAttribute(attribute);
      const scroll = dlg.scrollTop;
      paint();
      dlg.scrollTop = scroll;
      [...dlg.querySelectorAll("[" + attribute + "]")].find(el => el.getAttribute(attribute) === anchor)?.focus({ preventScroll: true });
    }
    dlg.querySelectorAll("[data-close]").forEach(button => button.onclick = () => dlg.close());
    dlg.querySelectorAll("[data-food]").forEach(button => button.onclick = () => {
      const [category, index] = button.dataset.food.split("-");
      const dish = menu.find(group => group.id === category).dishes[index];
      if (selected.get(category)?.id === dish.id) selected.delete(category);
      else selected.set(category, dish);
      refresh(button, "data-food");
    });
    dlg.querySelectorAll("[data-slot]").forEach(button => button.onclick = () => {
      slotId = button.dataset.slot;
      refresh(button, "data-slot");
    });
    dlg.querySelectorAll("[data-type]").forEach(button => button.onclick = () => {
      type = button.dataset.type;
      refresh(button, "data-type");
    });
    dlg.querySelector("#confirm-booking").onclick = async event => {
      if (busy) return;
      busy = true;
      event.currentTarget.disabled = true;
      dlg.inert = true;
      try {
        const result = await updateRecords(current => {
          const error = validate(current);
          if (error) return { error };
          const record = {
            version: 3, id: editing?.id || crypto.randomUUID(), userId,
            date: key, items: [...selected.values()].map(({ id, name, category }) => ({ id, name, category })),
            slot: slotId, type, status: "active", created: editing?.created || Date.now()
          };
          saveRes([...current.filter(r => r.id !== editing?.id), record]);
          return { record };
        });
        dlg.inert = false;
        if (!dlg.open) return;
        if (result.error) { busy = false; paint(result.error); return; }
        dlg.innerHTML = `<h2 id="booking-title">${editing ? "Rezervasyon güncellendi" : "Rezervasyon onaylandı"}</h2>
          <p>${formatDate(key)} · ${slotLabel(slotId)}</p><p class="sub">Kod: ${escapedText(result.record.id)}</p><div class="actions"><button class="btn primary">Kapat</button></div>`;
        busy = false;
        dlg.querySelector("button").onclick = () => dlg.close();
        dlg.querySelector("button").focus();
      } catch {
        dlg.inert = false;
        if (!dlg.open) return;
        busy = false;
        paint("Rezervasyon kaydedilemedi. Tekrar dene.");
      }
    };
  }

  paint();
  dlg.oncancel = event => { if (busy) event.preventDefault(); };
  const refresh = event => {
    const changed = event.key ?? event.detail;
    if (!busy && [RES_KEY, SETTINGS_KEY].includes(changed) && dlg.querySelector("#confirm-booking")) {
      const scroll = dlg.scrollTop;
      paint();
      dlg.scrollTop = scroll;
    }
  };
  window.addEventListener("storage", refresh);
  window.addEventListener("kys-change", refresh);
  dlg.addEventListener("close", () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener("kys-change", refresh);
    onClose();
  }, { once: true });
  dlg.showModal();
  dlg.scrollTop = 0;
}

const resStatus = r => STATUSES[r.status] || STATUSES.legacy;
const reservationSlot = r => r.legacyTime ? r.slot : slotLabel(r.slot);
const pickupEnded = r => r.legacyTime ? timePassed(r.date, r.slot) : slotEnded(r.date, r.slot);
const canEditReservation = (r, userId) => r.userId === userId && r.status === "active" && !pickupEnded(r);
const newestReservations = (a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0)
  || String(b.slot).localeCompare(String(a.slot));
let profileMessage = "";
const clearProfileMessage = () => { profileMessage = ""; };

function renderProfile(view, render) {
  const userId = currentUser().id;
  const list = loadRes().filter(r => r.userId === userId).sort(newestReservations);
  const card = r => {
    const [label, cls] = resStatus(r);
    const index = list.indexOf(r);
    return `<article class="card"><h3>${formatDate(r.date)} <span class="pill ${cls}">${label}</span></h3>
      <p class="sub">${escapedText(reservationSlot(r))} · ${DELIVERY[r.type]?.label || "Belirtilmedi"}</p>
      <p class="sub reservation-code">Rezervasyon no ${escapedText(r.id)}</p>
      <ul class="plain">${r.items.map(item => `<li>${escapedText(item.name)}</li>`).join("")}</ul>
      ${canEditReservation(r, userId) ? `<div class="actions"><button class="btn" data-edit="${index}">Düzenle</button>
        <button class="btn danger" data-cancel="${index}">İptal et</button></div>` : ""}
    </article>`;
  };
  const active = list.filter(r => canEditReservation(r, userId));
  const history = list.filter(r => !active.includes(r));
    view.innerHTML = `${renderWalletSection()}
                      ${renderPasswordResetSection()}
    <div class="datebar"><h2>Rezervasyonlarım</h2></div>
    <p id="profile-status" class="sub" role="status">${profileMessage}</p>
    ${active.length ? `<div class="grid">${active.map(card).join("")}</div>` : '<p class="closed">Aktif rezervasyonun yok.</p>'}
    <div class="datebar"><h2>Geçmiş Siparişlerim</h2></div>
    ${history.length ? `<div class="grid">${history.map(card).join("")}</div>` : '<p class="closed">Geçmiş siparişin yok.</p>'}`;

  bindWalletSection(view);
  bindPasswordResetSection(view);
  view.querySelectorAll("[data-edit]").forEach(button => button.onclick = () => {

    const record = list[button.dataset.edit];
    const error = openReserve(parseKey(record.date), { editing: record, onClose: render });
    if (error) view.querySelector("#profile-status").textContent = error;
  });
  view.querySelectorAll("[data-cancel]").forEach(button => button.onclick = async () => {
    if (!confirm("Rezervasyonu iptal etmek istediğine emin misin?")) return;
    button.disabled = true;
    try {
      profileMessage = await updateRecords(records => {
        const record = records.find(r => r.id === list[button.dataset.cancel].id);
        if (!hasRole("student") || currentUser().id !== userId || !record || !canEditReservation(record, userId)) {
          return "Bu rezervasyon artık iptal edilemiyor.";
        }
        record.status = "cancelled";
        record.cancelledAt = Date.now();
        saveRes(records);
        return "Rezervasyon iptal edildi.";
      });
    } catch {
      profileMessage = "Rezervasyon iptal edilemedi. Tekrar dene.";
    }
    render();
  });
}

export { DATE_NOTICE, DELIVERY, DUPLICATE_NOTICE, RES_KEY, SERVICE_SLOTS, bookingDateAllowed, clearProfileMessage, configuredSlots, dailyRemaining, dateKey, dlg, escapedText, formatDate, getPortions, istanbulClock, loadRes, newestReservations, openReserve, parseKey, pickupEnded, renderProfile, resStatus, reservationSlot, saveRes, slotEnded, slotLabel, slotRemaining, studentLimitReached, updateRecords };
