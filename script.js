import { USERS_KEY, SETTINGS_KEY, SESSION_KEY, ROLES, loadUsers, currentUser, hasRole } from "./store.js";
import { dateKey, parseKey, RES_KEY, configuredSlots, istanbulClock, bookingDateAllowed, DATE_NOTICE, DUPLICATE_NOTICE, slotEnded, formatDate, studentLimitReached, dailyRemaining, slotRemaining, getPortions, loadRes, escapedText, dlg, openReserve, clearProfileMessage, renderProfile } from "./features.js";
import { CATEGORIES, MAX_PORTIONS, ALLERGENS, getMenu } from "./src/menu-data.js";
import { $, view, DAYS } from "./src/ui.js";
import { clearStaffMessage, renderStaff, renderAdmin, renderReports } from "./management.js";
import { ANN_KEY, refreshAdminAnnouncements, renderActiveAnnouncementsBanner } from "./announcements.js";
import { FAV_KEY, NOTIF_KEY, closeNotificationsDialog, getFavorites, getUnreadCount, isFavorite, openNotificationsDialog, refreshNotificationsDialogIfOpen, syncFavoriteNotifications, toggleFavorite } from "./notifications.js";
import { WALLET_KEY, clearWalletMessage, formatCurrency, getBalance } from "./wallet.js";

function updateNotifBadge(user = currentUser()) {
  const button = $("#tabNotifications");
  const badge = $("#notifBadge");
  if (!button || !badge) return;
  const isStudent = user.role === "student";
  button.hidden = !isStudent;
  if (!isStudent) { badge.hidden = true; badge.textContent = "0"; return; }
  const count = getUnreadCount(user.id);
  badge.hidden = count === 0;
  badge.textContent = count > 99 ? "99+" : String(count);
  const label = count ? `Favori bildirimleri (${count} okunmamış)` : "Favori bildirimleri";
  button.setAttribute("aria-label", label);
  button.setAttribute("title", label);
}

function updateWalletBadge(user = currentUser()) {
  const button = $("#tabWallet");
  if (!button) return;
  const isStudent = user.role === "student";
  button.hidden = !isStudent;
  if (!isStudent) return;
  const amount = formatCurrency(getBalance(user.id));
  button.textContent = amount;
  const label = `Kampüs kart bakiyesi: ${amount}`;
  button.setAttribute("aria-label", label);
  button.setAttribute("title", label);
}


let notifSyncQueued = false;
function scheduleNotifSync() {
  if (!hasRole("student") || notifSyncQueued) return;
  notifSyncQueued = true;
  queueMicrotask(async () => {
    notifSyncQueued = false;
    if (!hasRole("student")) return;
    try { await syncFavoriteNotifications(); }
    finally {
      updateNotifBadge();
      refreshNotificationsDialogIfOpen();
    }
  });
}

function syncFavoriteButtons() {
  const favs = new Set(hasRole("student") ? getFavorites(currentUser().id) : []);
  view.querySelectorAll(".fav-btn").forEach(button => {
    const active = favs.has(button.dataset.fav);
    button.classList.toggle("is-fav", active);
    button.setAttribute("aria-pressed", String(active));
    button.textContent = active ? "★" : "☆";
    const action = active ? "favorilerden çıkar" : "favorilere ekle";
    button.setAttribute("aria-label", `${button.dataset.fav} ${action}`);
    button.setAttribute("title", active ? "Favorilerden çıkar" : "Favorilere ekle");
  });
}

function bindFavoriteButtons() {
  view.querySelectorAll(".fav-btn").forEach(button => {
    button.onclick = async event => {
      event.preventDefault();
      event.stopPropagation();
      const target = event.currentTarget;
      const dishId = target.dataset.fav;
      const favDate = target.dataset.favDate || dateKey(cur);
      target.disabled = true;
      try {
        await toggleFavorite(dishId, favDate);
      } finally {
        syncFavoriteButtons();
        updateNotifBadge();
        refreshNotificationsDialogIfOpen();
        const refreshed = [...view.querySelectorAll(".fav-btn")]
          .find(el => el.dataset.fav === dishId && el.dataset.favDate === favDate)
          || [...view.querySelectorAll(".fav-btn")].find(el => el.dataset.fav === dishId);
        if (refreshed) {
          refreshed.disabled = false;
          refreshed.focus({ preventScroll: true });
        }
      }
    };
  });
}

const MENU_FILTERS = [
  { id: "", label: "Tümü" }, ...CATEGORIES, { id: "vegan", label: "Vegan" }, { id: "drink", label: "İçecek" }
];
let menuCategory = "";
const excludedAllergens = new Set();
const EMPTY_FILTER = '<p class="closed">Filtrelere uygun yemek bulunamadı.</p>';

function filterMenu(menu) {
  return menu.map(category => ({
    ...category,
    dishes: category.dishes.filter(dish => {
      const matchesCategory = !menuCategory || menuCategory === dish.category
        || (menuCategory === "vegan" && dish.vegan) || (menuCategory === "drink" && dish.drink);
      return matchesCategory && (!excludedAllergens.size ||
        (dish.allergens && !dish.allergens.some(id => excludedAllergens.has(id))));
    })
  })).filter(category => category.dishes.length);
}

function allergenTags(dish) {
  const labels = dish.allergens ? dish.allergens.map(id => ALLERGENS[id]) : ["Alerjen bilgisi yok"];
  return labels.map(label => `<span class="pill allergen">${label}</span>`).join("");
}

function menuFilters() {
  return `<section class="card filters" aria-label="Menü filtreleri">
    <label>Kategori <select id="menu-category">${MENU_FILTERS.map(({ id, label }) =>
      `<option value="${id}" ${menuCategory === id ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    <fieldset class="checks"><legend>Menüde görmek istemediğin alerjenler</legend>
      ${ALLERGENS.map((label, id) => `<label><input type="checkbox" data-allergen="${id}"
        ${excludedAllergens.has(id) ? "checked" : ""}> ${label}</label>`).join("")}</fieldset>
    <button class="btn" id="clear-menu-filters">Filtreleri Temizle</button>
    <p class="sub">Alerjen bilgileri prototip için örnektir. Gerçek ürün içeriklerini temsil etmez.</p>
  </section>`;
}

function bindMenuFilters() {
  function change(event, update) {
    const target = event.currentTarget;
    const selector = target.id ? "#" + target.id : `[data-allergen="${target.dataset.allergen}"]`;
    update(target);
    render();
    $(selector)?.focus({ preventScroll: true });
  }
  $("#menu-category").onchange = event => change(event, target => { menuCategory = target.value; });
  view.querySelectorAll("[data-allergen]").forEach(input => input.onchange = event => change(event, target => {
    const id = Number(target.dataset.allergen);
    if (target.checked) excludedAllergens.add(id);
    else excludedAllergens.delete(id);
  }));
  $("#clear-menu-filters").onclick = event => change(event, () => {
    menuCategory = "";
    excludedAllergens.clear();
  });
}

function portionStatus(left) {
  return left <= 0 ? { cls: "out", label: "Tükendi" }
    : left < MAX_PORTIONS * .3 ? { cls: "low", label: "Azalıyor" }
    : { cls: "ok", label: "Yeterli" };
}

// ===== ARAYÜZ =====
const MONTHS = ["Ocak","Şubat","Mart","Nisan","Mayıs","Haziran","Temmuz","Ağustos","Eylül","Ekim","Kasım","Aralık"];
let mode = "daily";
const pageHistory = [];
let today = parseKey(istanbulClock().date);
let cur = new Date(today);
let weekRef;
let monthRef = new Date(cur.getFullYear(), cur.getMonth(), 1);

const same = (a, b) => a.toDateString() === b.toDateString();

const CALENDAR_ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/></svg>';
const DESCRIPTIONS = {
  "Yayla çorbası": "Yoğurt, pirinç ve nane ile hazırlanan hafif çorba.",
  "Tavuk sote": "Taze sebzelerle sotelenmiş, baharatlı tavuk.",
  "Pirinç pilavı": "Tereyağlı, tane tane geleneksel pirinç pilavı.",
  "Ayran": "Soğuk, taze ve ferahlatıcı klasik ayran."
};

function mealCard(menu, records) {
  return `<section class="meal">
    <div class="meal-heading"><div><h3>Günün Menüsü</h3><p class="sub">11:00 – 17:00</p></div></div>
    ${menu.map(category => `<section class="menu-category">
      <h4>${category.label}</h4>
      <div class="dish-grid">${category.dishes.map(dish => {
        const left = getPortions(cur, dish.id, records);
        const status = portionStatus(left);
        const dishAttr = escapedText(dish.id).replaceAll('"', "&quot;");
        const fav = isFavorite(dish.id);
        return `<article class="dish ${status.cls}">
          <div class="dish-art art-${category.position}" aria-hidden="true">
            ${left ? "" : '<span class="sold-out">Tükendi</span>'}<span>${dish.icon}</span>
          </div>
          <div class="dish-content">
            <div class="dish-meta">
              <div class="eyebrow">${category.label}</div>
              <button type="button" class="fav-btn${fav ? " is-fav" : ""}" data-fav="${dishAttr}" data-fav-date="${dateKey(cur)}" aria-pressed="${fav}" aria-label="${dishAttr} ${fav ? "favorilerden çıkar" : "favorilere ekle"}" title="${fav ? "Favorilerden çıkar" : "Favorilere ekle"}">${fav ? "★" : "☆"}</button>
            </div>
            <h5>${dish.name}</h5>
            ${allergenTags(dish)}
            ${DESCRIPTIONS[dish.name] ? `<p class="sub">${DESCRIPTIONS[dish.name]}</p>` : ""}
            <span class="availability"><span class="dot ${status.cls}"></span>${left ? `${left} porsiyon kaldı` : "Tükendi"}</span>
          </div>
        </article>`;
      }).join("")}</div>
    </section>`).join("")}
  </section>`;
}

function relativeDay(date) {
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  return same(date, today) ? "Bugün" : same(date, tomorrow) ? "Yarın" : DAYS[date.getDay()];
}

function renderDaily() {
  const m = getMenu(cur);
  const records = loadRes();
  const limitReached = studentLimitReached(dateKey(cur), records);
  const dateAllowed = bookingDateAllowed(dateKey(cur));
  const remaining = dailyRemaining(dateKey(cur), records);
  const hasSlot = configuredSlots().some(slot => !slotEnded(dateKey(cur), slot.id)
    && slotRemaining(dateKey(cur), slot, records) > 0);
  const canReserve = m && dateAllowed && !limitReached && remaining && hasSlot
    && m.some(group => group.dishes.some(dish => getPortions(cur, dish.id, records)));
  const filtered = m ? filterMenu(m) : [];
  const dateText = `${cur.getDate()} ${MONTHS[cur.getMonth()]} ${cur.getFullYear()} ${DAYS[cur.getDay()]}`;
  if (!weekRef) {
    const end = new Date(today);
    end.setDate(today.getDate() + 6);
    weekRef = new Date(cur >= today && cur <= end ? today : cur);
  }
  const first = weekRef;
  const dates = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(first);
    date.setDate(first.getDate() + index);
    return `<button class="day-tab" data-date="${dateKey(date)}" aria-pressed="${same(date, cur)}">
      ${CALENDAR_ICON}<span><strong>${relativeDay(date)}</strong><small>${date.getDate()} ${MONTHS[date.getMonth()]}</small></span>
    </button>`;
  }).join("");

  view.innerHTML = `
    <div class="intro">
      <p class="eyebrow">${dateText}</p>
      <h2>${same(cur, today) ? "Bugünün Menüsü" : relativeDay(cur) + " Menüsü"}</h2>
      <p class="sub">Yemeğini seç, saatini ayır ve sıra beklemeden teslim al.</p>
    </div>
    <div class="booking-toolbar"><div class="date-strip">
      <button class="btn week-arrow" id="prev" aria-label="Önceki hafta">‹</button>
      <div class="date-tabs" aria-label="Menü tarihleri">${dates}</div>
      <button class="btn week-arrow" id="next" aria-label="Sonraki hafta">›</button>
    </div>
    <div class="booking-control"><button class="btn primary" id="reserve" aria-describedby="booking-notice" ${canReserve ? "" : "disabled"}>Rezervasyon Yap</button>
      <div id="booking-notice" class="sub booking-note" role="status">
        ${!dateAllowed ? `<p>${DATE_NOTICE}</p>` : ""}
        ${limitReached ? `<p>${DUPLICATE_NOTICE}</p>` : ""}
        ${dateAllowed && !remaining ? "<p>Günlük porsiyon kapasitesi doldu.</p>" : ""}
        ${dateAllowed && !hasSlot ? "<p>Uygun teslim alma saati kalmadı.</p>" : ""}
      </div>
    </div></div>
    ${menuFilters()}
    ${m ? (filtered.length ? mealCard(filtered, records) : EMPTY_FILTER) : '<div class="closed">Bugün yemekhane kapalı.</div>'}`;

  bindMenuFilters();
  bindFavoriteButtons();
  for (const [id, offset] of [["prev", -7], ["next", 7]]) {
    $("#" + id).onclick = () => {
      cur = new Date(first);
      cur.setDate(first.getDate() + offset);
      weekRef = new Date(cur);
      render();
      $("#" + id).focus();
    };
  }
  view.querySelectorAll("[data-date]").forEach(button => button.onclick = () => {
    cur = parseKey(button.dataset.date);
    render();
    const active = view.querySelector('[aria-pressed="true"].day-tab');
    active.focus({ preventScroll: true });
    active.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
  $("#reserve").onclick = () => {
    const error = openReserve(cur, { onClose: render });
    if (error) {
      $("#reserve").disabled = true;
      $("#booking-notice").textContent = error;
    }
  };
}

function renderMonthly() {
  const y = monthRef.getFullYear(), mo = monthRef.getMonth();
  const count = new Date(y, mo + 1, 0).getDate();
  const days = Array.from({ length: count }, (_, index) => new Date(y, mo, index + 1)).flatMap(date => {
    const fullMenu = getMenu(date);
    if (!fullMenu) return [];
    const menu = filterMenu(fullMenu);
    if (!menu.length) return [];
    const current = same(date, today);
    return `<article class="card month-day${current ? " is-today" : ""}">
      <h3>${formatDate(dateKey(date))}${current ? ' <span class="today-label">Bugün</span>' : ""}</h3>
      ${menu.map(category => `<section class="month-category category-${category.id}">
        <h4>${category.label}</h4>
        <ul class="month-dishes">${category.dishes.map(dish => {
          const dishAttr = escapedText(dish.id).replaceAll('"', "&quot;");
          const fav = isFavorite(dish.id);
          return `<li class="month-dish-item"><span><span aria-hidden="true">${dish.icon}</span> ${dish.name} ${allergenTags(dish)}</span><button type="button" class="fav-btn fav-btn-inline${fav ? " is-fav" : ""}" data-fav="${dishAttr}" data-fav-date="${dateKey(date)}" aria-pressed="${fav}" aria-label="${dishAttr} ${fav ? "favorilerden çıkar" : "favorilere ekle"}" title="${fav ? "Favorilerden çıkar" : "Favorilere ekle"}">${fav ? "★" : "☆"}</button></li>`;
        }).join("")}</ul>
      </section>`).join("")}
      <button class="btn month-details" data-day="${date.getDate()}">Günlük Menüyü Aç</button>
    </article>`;
  });
  view.innerHTML = `
    <div class="datebar">
      <button class="btn" id="pm" aria-label="Önceki ay">‹</button>
      <h2>${MONTHS[mo]} ${y}</h2>
      <button class="btn" id="nm" aria-label="Sonraki ay">›</button>
    </div>
    ${menuFilters()}
    ${days.length ? `<div class="grid month-grid">${days.join("")}</div>` : EMPTY_FILTER}`;
  bindMenuFilters();
  bindFavoriteButtons();
  for (const [id, offset] of [["pm", -1], ["nm", 1]]) {
    $("#" + id).onclick = () => {
      monthRef = new Date(y, mo + offset, 1);
      render();
      $("#" + id).focus();
    };
  }
  view.querySelectorAll("[data-day]").forEach(button => button.onclick = () => {
    cur = new Date(y, mo, Number(button.dataset.day));
    weekRef = null;
    navigate("daily");
  });
}

function navigate(next, back = false) {
  if (mode !== next && !back) pageHistory.push(mode);
  mode = next;
  render();
  window.scrollTo(0, 0);
}

function syncToday() {
  const date = parseKey(istanbulClock().date);
  if (same(date, today)) return false;
  if (same(cur, today)) {
    if (same(monthRef, new Date(today.getFullYear(), today.getMonth(), 1))) {
      monthRef = new Date(date.getFullYear(), date.getMonth(), 1);
    }
    cur = new Date(date);
    weekRef = null;
  }
  today = date;
  return true;
}

function render() {
  syncToday();
  const user = currentUser();
  const pages = rolePages[user.role];
  if (!pages.includes(mode)) mode = pages[0];
  $("#appBack").hidden = !pageHistory.some(page => pages.includes(page));
  $("#tabProfile span").textContent = user.name.split(" ").map(part => part[0]).join("");
  $("#account").innerHTML = loadUsers().map((account, index) =>
    `<option value="${index}" ${account.id === user.id ? "selected" : ""}>${escapedText(account.name)} · ${ROLES[account.role]}</option>`).join("");
  for (const [page, tab] of Object.entries(pageTabs)) {
    const button = $(tab);
    button.hidden = !pages.includes(page);
    button.classList.toggle("active", mode === page);
  }
  document.querySelectorAll("nav .tab").forEach(tab => {
    if (tab.classList.contains("active")) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  });
  pageRenderers[mode]();
  const annHost = $("#system-announcements");
  if (annHost) annHost.innerHTML = mode === "daily" ? renderActiveAnnouncementsBanner() : "";
  updateNotifBadge(user);
   updateWalletBadge(user);
  if (user.role === "student") scheduleNotifSync();
  else closeNotificationsDialog();
}

const pageTabs = { daily: "#tabDaily", monthly: "#tabMonthly", profile: "#tabProfile",
  staff: "#tabStaff", admin: "#tabAdmin", reports: "#tabReports" };
const rolePages = { student: ["daily", "monthly", "profile"], staff: ["staff"], admin: ["admin", "reports"] };
const pageRenderers = { daily: renderDaily, monthly: renderMonthly, profile: () => renderProfile(view, render),
  staff: () => renderStaff(render), admin: renderAdmin, reports: renderReports };

$("#tabDaily").onclick = () => navigate("daily");
$("#tabMonthly").onclick = () => {
  if (mode !== "monthly") monthRef = new Date(cur.getFullYear(), cur.getMonth(), 1);
  navigate("monthly");
};
$("#tabProfile").onclick = () => navigate("profile");
$("#tabStaff").onclick = () => navigate("staff");
$("#tabAdmin").onclick = () => navigate("admin");
$("#tabReports").onclick = () => navigate("reports");
$("#tabNotifications").onclick = () => openNotificationsDialog({
  onChange: () => {
    syncFavoriteButtons();
    updateNotifBadge();
    refreshNotificationsDialogIfOpen();
  }
});
$("#tabWallet").onclick = () => {
  navigate("profile");
  requestAnimationFrame(() => {
    const input = $("#wallet-amount");
    if (input) {
      input.scrollIntoView({ block: "center", behavior: "smooth" });
      input.focus({ preventScroll: true });
    }
  });
};
$("#account").onchange = event => {
  sessionStorage.setItem(SESSION_KEY, loadUsers()[Number(event.currentTarget.value)].id);
  $("#app-status").textContent = "";
  clearProfileMessage();
  clearWalletMessage();
  clearStaffMessage();
  pageHistory.length = 0;
  navigate(rolePages[currentUser().role][0], true);
};
$(".brand-link").onclick = event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(rolePages[currentUser().role][0]);
};
$("#appBack").onclick = () => {
  const pages = rolePages[currentUser().role];
  while (pageHistory.length) {
    const previous = pageHistory.pop();
    if (pages.includes(previous)) { navigate(previous, true); return; }
  }
  navigate(pages[0], true);
};
function refreshData(key) {
  if (key === NOTIF_KEY) {
    updateNotifBadge();
    refreshNotificationsDialogIfOpen();
    return;
  }
  if (key === FAV_KEY) {
    syncFavoriteButtons();
    updateNotifBadge();
    refreshNotificationsDialogIfOpen();
    return;
  }
   if (key === WALLET_KEY) {
    updateWalletBadge();
    if (mode === "profile") render();
    return;
  }

  if (key === ANN_KEY) {
    if (mode === "admin") {
      refreshAdminAnnouncements();
      return;
    }
    const annHost = $("#system-announcements");
    if (annHost) annHost.innerHTML = mode === "daily" ? renderActiveAnnouncementsBanner() : "";
    return;
  }
  if (key !== null && ![RES_KEY, SETTINGS_KEY, USERS_KEY].includes(key)) return;
  if (mode === "admin" && key === RES_KEY) return;
  if (key === USERS_KEY && !hasRole("student")) {
    if (dlg.open) dlg.close();
    closeNotificationsDialog();
  }
  render();
}
window.addEventListener("kys-change", event => refreshData(event.detail));
window.addEventListener("storage", event => refreshData(event.key));
let lastMinute = istanbulClock().time;
const refreshDate = () => {
  const time = istanbulClock().time;
  const changed = time !== lastMinute;
  lastMinute = time;
  if (syncToday() || (changed && time.endsWith(":00") && ["staff", "profile", "daily"].includes(mode))) render();
};
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshDate(); });
setInterval(refreshDate, 1000);
render();
