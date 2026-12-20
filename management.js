import { USERS_KEY, SETTINGS_KEY, ROLES, writeLocal, loadUsers, settings, hasRole, withLock, STATUSES } from "./store.js";
import { dateKey, parseKey, RES_KEY, SERVICE_SLOTS, DELIVERY, configuredSlots, slotLabel, istanbulClock, formatDate, loadRes, escapedText, saveRes, updateRecords, resStatus, reservationSlot, pickupEnded, newestReservations } from "./features.js";
import { $, view, DAYS } from "./src/ui.js";
import { renderAdminAnnouncementsSection, bindAdminAnnouncements } from "./announcements.js";

const staffFilters = { date: "", slot: "", status: "", search: "" };
let staffMessage = "";
const clearStaffMessage = () => { staffMessage = ""; };
let reportWeek;

function options(entries, selected) {
  return entries.map(([id, label]) =>
    `<option value="${escapedText(id).replaceAll('"', "&quot;")}" ${id === selected ? "selected" : ""}>${escapedText(label)}</option>`).join("");
}

function statusBadge(record) {
  const [label, cls] = resStatus(record);
  return `<span class="pill ${cls}">${label}</span>`;
}

function reservationTable(records, users, cancellations = false) {
  if (!records.length) return '<p class="closed">Rezervasyon bulunamadı.</p>';
  const headings = ["Rezervasyon no", "Öğrenci", "Tarih", "Yemekler", "Teslim saati",
    ...(cancellations ? ["İptal tarihi ve saati"] : ["Teslim yöntemi", "Durum", "İşlemler"])];
  return `<div class="table-scroll" tabindex="0" role="region" aria-label="${cancellations ? "İptal edilen rezervasyonlar" : "Rezervasyonlar"}">
    <table><thead><tr>${headings.map(label => `<th scope="col">${label}</th>`).join("")}</tr></thead>
    <tbody>${records.map((record, index) => {
      const name = users.get(record.userId) || record.userId || "Bilinmiyor";
      const cells = [escapedText(record.id), escapedText(name), formatDate(record.date),
        record.items.map(item => escapedText(item.name)).join(", "), escapedText(reservationSlot(record))];
      if (cancellations) {
        cells.push(record.cancelledAt ? new Date(record.cancelledAt).toLocaleString("tr-TR", {
          timeZone: "Europe/Istanbul", dateStyle: "short", timeStyle: "short"
        }) : "Kayıt yok");
      } else {
        const actions = record.status === "active" ? `
          <button class="btn" data-record="${index}" data-status="delivered">Teslim Edildi</button>
          ${pickupEnded(record) ? `<button class="btn" data-record="${index}" data-status="noShow">Teslim Alınmadı</button>` : ""}` : "—";
        cells.push(DELIVERY[record.type]?.label || "Belirtilmedi", statusBadge(record), actions);
      }
      return `<tr>${cells.map(value => `<td>${value}</td>`).join("")}</tr>`;
    }).join("")}</tbody></table></div>`;
}

async function staffTransition(id, status) {
  return updateRecords(records => {
    const record = records.find(entry => entry.id === id);
    if (!hasRole("staff") || record?.status !== "active" || !["delivered", "noShow"].includes(status)) {
      return "Bu rezervasyonun durumu artık değiştirilemiyor.";
    }
    if (status === "noShow" && !pickupEnded(record)) return "Teslim alma süresi henüz sona ermedi.";
    record.status = status;
    record[status === "delivered" ? "deliveredAt" : "noShowAt"] = Date.now();
    saveRes(records);
    return `Rezervasyon güncellendi. ${STATUSES[status][0]}.`;
  });
}

function renderStaff(render) {
  const users = new Map(loadUsers().map(user => [user.id, user.name]));
  const records = loadRes();
  const cancelled = records.filter(record => record.status === "cancelled").sort((a, b) =>
    (b.cancelledAt || 0) - (a.cancelledAt || 0) || newestReservations(a, b));
  const slotChoices = new Map(SERVICE_SLOTS.map(slot => [slot.id, slotLabel(slot.id)]));
  for (const record of records) {
    if (record.slot && !slotChoices.has(record.slot)) slotChoices.set(record.slot, record.slot);
  }
  view.innerHTML = `<h2>Rezervasyon Yönetimi</h2>
    <div class="card filters">
      <label>Rezervasyon no veya öğrenci adı <input type="search" data-staff-filter="search"></label>
      <label>Tarih <input type="date" data-staff-filter="date"></label>
      <label>Saat aralığı <select data-staff-filter="slot">${options([["", "Tümü"], ...slotChoices], staffFilters.slot)}</select></label>
      <label>Durum <select data-staff-filter="status">${options([["", "Tümü"],
        ...Object.entries(STATUSES).map(([id, [label]]) => [id, label])], staffFilters.status)}</select></label>
    </div>
    <p class="sub" role="status">${staffMessage}</p>
    <div id="staff-results"></div>
    <h2>İptal Edilen Rezervasyonlar (${cancelled.length})</h2>
    ${reservationTable(cancelled, users, true)}`;

  function showResults() {
    const { date, slot, status, search } = staffFilters;
    const query = search.trim().toLocaleLowerCase("tr");
    const rows = records.filter(record => (!date || record.date === date) && (!slot || record.slot === slot)
      && (!status || record.status === status) && [record.id, users.get(record.userId) || record.userId || ""]
        .some(value => value.toLocaleLowerCase("tr").includes(query))).sort(newestReservations);
    $("#staff-results").innerHTML = reservationTable(rows, users);
    view.querySelectorAll("[data-record]").forEach(button => button.onclick = async () => {
      const { record, status: next } = button.dataset;
      if (!confirm(`Rezervasyonu “${STATUSES[next][0]}” olarak işaretlemek istiyor musun?`)) return;
      button.disabled = true;
      try { staffMessage = await staffTransition(rows[record].id, next); }
      catch { staffMessage = "Durum kaydedilemedi. Tekrar dene."; }
      render();
    });
  }

  view.querySelectorAll("[data-staff-filter]").forEach(input => {
    const key = input.dataset.staffFilter;
    input.value = staffFilters[key];
    input.oninput = () => { staffFilters[key] = input.value; showResults(); };
  });
  showResults();
}

function numberField(label, name, value, min = 0) {
  return `<label>${label} <input type="number" name="${name}" min="${min}" step="1" max="999999" required value="${value}"></label>`;
}

function renderAdmin() {
  const config = settings();
  const users = loadUsers();
  view.innerHTML = `<h2>Sistem Yönetimi</h2>
    <form id="roles-form" class="card management-form">
      <h3>Kullanıcı rolleri</h3>
      ${users.map((user, index) => `<label>${escapedText(user.name)}
        <select name="role-${index}">${options(Object.entries(ROLES), user.role)}</select></label>`).join("")}
      <button class="btn primary">Rolleri Kaydet</button>
    </form>
    <form id="settings-form" class="card management-form">
      <h3>Sistem parametreleri</h3>
      ${numberField("Öğrenci başına günlük maksimum rezervasyon", "studentLimit", config.studentLimit, 1)}
      ${numberField("Günlük toplam porsiyon kapasitesi", "dailyCapacity", config.dailyCapacity)}
      <fieldset class="checks"><legend>Rezervasyon yapılabilecek günler</legend>
        ${[1, 2, 3, 4, 5, 6, 0].map(day => `<label><input type="checkbox" name="days" value="${day}"
          ${config.days.includes(day) ? "checked" : ""}> ${DAYS[day]}</label>`).join("")}</fieldset>
      <fieldset><legend>Rezervasyon yapılabilecek tarih aralığı</legend>
        <p class="sub">Bugün için 0, yarın için 1 yaz. Aralığın iki ucu dahildir.</p>
        ${numberField("İlk gün (bugünden itibaren)", "firstDay", config.firstDay)}
        ${numberField("Son gün (bugünden itibaren)", "lastDay", config.lastDay)}</fieldset>
      <fieldset><legend>Saat aralığı kapasiteleri</legend>
        ${configuredSlots().map(slot => numberField(slotLabel(slot.id), slot.id, slot.capacity)).join("")}</fieldset>
      <button class="btn primary">Parametreleri Kaydet</button>
    </form>
    ${renderAdminAnnouncementsSection()}`;

  $("#roles-form").onsubmit = event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const changes = new Map(users.flatMap((user, index) => {
      const role = form.get(`role-${index}`);
      return Object.hasOwn(ROLES, role) && role !== user.role ? [[user.id, role]] : [];
    }));
    saveAdmin(USERS_KEY, () => {
      const updated = loadUsers().map(user => ({ ...user, role: changes.get(user.id) || user.role }));
      if (!updated.some(user => user.role === "admin")) return "En az bir sistem yöneticisi kalmalıdır.";
      writeLocal(USERS_KEY, updated);
      return "Kullanıcı rolleri kaydedildi.";
    });
  };
  $("#settings-form").onsubmit = event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = Object.fromEntries(["studentLimit", "dailyCapacity", "firstDay", "lastDay"]
      .map(name => [name, Number(form.get(name))]));
    next.days = form.getAll("days").map(Number);
    next.slots = Object.fromEntries(SERVICE_SLOTS.map(slot => [slot.id, Number(form.get(slot.id))]));
    saveAdmin(SETTINGS_KEY, () => {
      if (next.firstDay > next.lastDay) return "Son gün ilk günden önce olamaz.";
      writeLocal(SETTINGS_KEY, next);
      return "Sistem parametreleri kaydedildi.";
    });
  };
  bindAdminAnnouncements();
}

async function saveAdmin(key, task) {
  try {
    $("#app-status").textContent = await withLock(RES_KEY, () => hasRole("admin")
      ? task() : "Bu ayarları değiştirmek için sistem yöneticisi olmalısın.");
  } catch {
    $("#app-status").textContent = key === USERS_KEY ? "Roller kaydedilemedi." : "Parametreler kaydedilemedi.";
  }
}

function weekStart(date) {
  const monday = parseKey(date);
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  return dateKey(monday);
}

function weeklyReport(monday, records) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = parseKey(monday);
    day.setDate(day.getDate() + index);
    return dateKey(day);
  });
  const weekly = records.filter(record => days.includes(record.date));
  const counts = Object.fromEntries(Object.keys(STATUSES).map(status =>
    [status, weekly.filter(record => record.status === status).length]));
  const byDay = days.map(date => [date, weekly.filter(record => record.date === date).length]);
  const bySlot = new Map(SERVICE_SLOTS.map(slot => [slotLabel(slot.id), 0]));
  for (const record of weekly) {
    const slot = reservationSlot(record) || "Belirtilmedi";
    bySlot.set(slot, (bySlot.get(slot) || 0) + 1);
  }
  const max = Math.max(...bySlot.values());
  const busiest = max ? [...bySlot].filter(([, count]) => count === max).map(([slot]) => slot) : [];
  const resolved = counts.delivered + counts.noShow;
  return { total: weekly.length, counts, byDay, bySlot, busiest, noShowRate: resolved ? counts.noShow / resolved * 100 : 0 };
}

function reportTable(title, heading, entries) {
  return `<section class="card"><h3>${title}</h3><table>
    <thead><tr><th scope="col">${heading}</th><th scope="col">Rezervasyon</th></tr></thead>
    <tbody>${[...entries].map(([label, count]) =>
      `<tr><th scope="row">${escapedText(label)}</th><td>${count}</td></tr>`).join("")}</tbody></table></section>`;
}

function renderReports() {
  reportWeek ||= weekStart(istanbulClock().date);
  const { total, counts, byDay, bySlot, busiest, noShowRate } = weeklyReport(reportWeek, loadRes());
  const rate = noShowRate.toLocaleString("tr-TR", { maximumFractionDigits: 2, style: "decimal" });
  view.innerHTML = `<h2>Raporlar</h2><div class="card filters">
    <label>Hafta seçmek için bir tarih gir <input type="date" id="report-week" value="${reportWeek}" required></label>
    <p>${formatDate(byDay[0][0])} – ${formatDate(byDay[6][0])}</p></div>
    <div class="grid report-grid">
      <section class="card"><h3>Haftalık özet</h3><dl>
        <dt>Toplam rezervasyon</dt><dd>${total}</dd>
        ${Object.entries(counts).filter(([status, count]) => status !== "legacy" || count)
          .map(([status, count]) => `<dt>${STATUSES[status][0]}</dt><dd>${count}</dd>`).join("")}
        <dt>No-Show oranı</dt><dd>%${rate}</dd>
        <dt>En yoğun teslim alma saat aralığı</dt><dd>${busiest.map(escapedText).join(", ") || "Veri yok"}</dd>
      </dl></section>
      ${reportTable("Günlere göre talep", "Gün", byDay.map(([date, count]) => [formatDate(date), count]))}
      ${reportTable("Saat aralıklarına göre talep", "Saat aralığı", bySlot)}
      ${reportTable("Sonuçlanan rezervasyonlar", "Durum",
        ["delivered", "cancelled", "noShow"].map(status => [STATUSES[status][0], counts[status]]))}
    </div>`;
  $("#report-week").onchange = event => {
    if (!event.target.value || !event.target.validity.valid) return;
    reportWeek = weekStart(event.target.value);
    renderReports();
    $("#report-week").focus();
  };
}

export { clearStaffMessage, renderAdmin, renderReports, renderStaff };
