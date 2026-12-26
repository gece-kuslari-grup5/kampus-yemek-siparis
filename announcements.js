import { hasRole, withLock, writeLocal } from "./store.js";

const ANN_KEY = "kys_announcements";
const MAX_TITLE = 120;
const MAX_BODY = 500;

let editingId = null;
let adminMessage = "";
let adminError = false;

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

function loadAnnouncements() {
  let raw;
  try { raw = JSON.parse(localStorage.getItem(ANN_KEY)); }
  catch { return []; }
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(item => item && typeof item.id === "string" && typeof item.title === "string" && typeof item.body === "string")
    .map(item => ({
      id: item.id,
      title: item.title.trim(),
      body: item.body.trim(),
      active: Boolean(item.active),
      createdAt: Number(item.createdAt) || 0,
      updatedAt: Number(item.updatedAt) || Number(item.createdAt) || 0
    }))
    .filter(item => item.title && item.body)
    .sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt);
}

const getActiveAnnouncements = () => loadAnnouncements().filter(item => item.active);

function validateFields(title, body) {
  const cleanTitle = String(title ?? "").trim();
  const cleanBody = String(body ?? "").trim();
  if (!cleanTitle && !cleanBody) return { error: "Duyuru başlığı ve metni boş bırakılamaz." };
  if (!cleanTitle) return { error: "Duyuru başlığı boş bırakılamaz." };
  if (!cleanBody) return { error: "Duyuru metni boş bırakılamaz." };
  if (cleanTitle.length > MAX_TITLE) return { error: `Duyuru başlığı en fazla ${MAX_TITLE} karakter olabilir.` };
  if (cleanBody.length > MAX_BODY) return { error: `Duyuru metni en fazla ${MAX_BODY} karakter olabilir.` };
  return { cleanTitle, cleanBody };
}

function addAnnouncement({ title, body, active = true }) {
  return withLock(ANN_KEY, () => {
    if (!hasRole("admin")) return { ok: false, error: "Duyuru eklemek için sistem yöneticisi olmalısın." };
    const validated = validateFields(title, body);
    if (validated.error) return { ok: false, error: validated.error };
    const now = Date.now();
    const record = {
      id: crypto.randomUUID(),
      title: validated.cleanTitle,
      body: validated.cleanBody,
      active: Boolean(active),
      createdAt: now,
      updatedAt: now
    };
    writeLocal(ANN_KEY, [record, ...loadAnnouncements()]);
    return { ok: true, announcement: record };
  });
}

function updateAnnouncement(id, { title, body, active }) {
  return withLock(ANN_KEY, () => {
    if (!hasRole("admin")) return { ok: false, error: "Duyuru düzenlemek için sistem yöneticisi olmalısın." };
    const validated = validateFields(title, body);
    if (validated.error) return { ok: false, error: validated.error };
    const list = loadAnnouncements();
    const index = list.findIndex(item => item.id === id);
    if (index < 0) return { ok: false, error: "Duyuru bulunamadı." };
    const updated = {
      ...list[index],
      title: validated.cleanTitle,
      body: validated.cleanBody,
      active: Boolean(active),
      updatedAt: Date.now()
    };
    list[index] = updated;
    writeLocal(ANN_KEY, list);
    return { ok: true, announcement: updated };
  });
}

function toggleAnnouncement(id) {
  return withLock(ANN_KEY, () => {
    if (!hasRole("admin")) return { ok: false, error: "Duyuru durumunu değiştirmek için sistem yöneticisi olmalısın." };
    const list = loadAnnouncements();
    const index = list.findIndex(item => item.id === id);
    if (index < 0) return { ok: false, error: "Duyuru bulunamadı." };
    const updated = { ...list[index], active: !list[index].active, updatedAt: Date.now() };
    list[index] = updated;
    writeLocal(ANN_KEY, list);
    return { ok: true, announcement: updated };
  });
}

function deleteAnnouncement(id) {
  return withLock(ANN_KEY, () => {
    if (!hasRole("admin")) return { ok: false, error: "Duyuru kaldırmak için sistem yöneticisi olmalısın." };
    const list = loadAnnouncements();
    const next = list.filter(item => item.id !== id);
    if (next.length === list.length) return { ok: false, error: "Duyuru bulunamadı." };
    writeLocal(ANN_KEY, next);
    return { ok: true };
  });
}

function renderActiveAnnouncementsBanner() {
  const list = getActiveAnnouncements();
  if (!list.length) return "";
  return `<section class="announcement-stack" aria-label="Sistem duyuruları">
    ${list.map(item => `<article class="announcement-banner" role="status">
      <div class="announcement-banner-head">
        <span class="pill low">Duyuru</span>
        <strong>${escapeHtml(item.title)}</strong>
      </div>
      <p class="announcement-body">${escapeHtml(item.body)}</p>
    </article>`).join("")}
  </section>`;
}

function renderAdminAnnouncementsSection() {
  const list = loadAnnouncements();
  const activeCount = list.filter(item => item.active).length;
  return `<section id="announcements-admin" class="card management-form">
    <h3>Sistem Duyuruları</h3>
    <p class="sub">Aktif duyurular öğrenci ana sayfasında görüntülenir. Şu an yayında: <strong>${activeCount}</strong></p>
    <form id="announcement-form" class="announcement-form" novalidate>
      <label class="field-block">Duyuru başlığı
        <input type="text" name="title" maxlength="${MAX_TITLE}" placeholder="Örn: Tatil Nedeniyle Yemekhane Kapalıdır">
      </label>
      <label class="field-block">Duyuru metni
        <textarea name="body" rows="3" maxlength="${MAX_BODY}" placeholder="Ana sayfada görünecek açıklama metnini yazın..."></textarea>
      </label>
      <label class="check-inline"><input type="checkbox" name="active" checked> Ana sayfada aktif olarak yayınla</label>
      <button class="btn primary" type="submit">Duyuru Ekle</button>
    </form>
    <p id="announcement-status" class="sub${adminError ? " form-error" : ""}" role="status">${escapeHtml(adminMessage)}</p>
    ${list.length ? `<div class="announcement-list">
      ${list.map(item => {
        const idAttr = escapeHtml(item.id);
        if (editingId === item.id) {
          return `<form class="announcement-item" data-ann-edit-form="${idAttr}" novalidate>
            <label class="field-block">Başlık
              <input type="text" name="title" maxlength="${MAX_TITLE}" value="${escapeHtml(item.title)}">
            </label>
            <label class="field-block">Metin
              <textarea name="body" rows="3" maxlength="${MAX_BODY}">${escapeHtml(item.body)}</textarea>
            </label>
            <label class="check-inline"><input type="checkbox" name="active" ${item.active ? "checked" : ""}> Aktif olarak yayınla</label>
            <div class="actions">
              <button type="button" class="btn" data-ann-cancel-edit>Vazgeç</button>
              <button type="submit" class="btn primary">Kaydet</button>
            </div>
          </form>`;
        }
        return `<article class="announcement-item">
          <div class="announcement-item-head">
            <strong>${escapeHtml(item.title)}</strong>
            <span class="pill ${item.active ? "ok" : "out"}">${item.active ? "Aktif" : "Pasif"}</span>
          </div>
          <p class="announcement-body">${escapeHtml(item.body)}</p>
          <p class="sub">Son güncelleme: ${formatTimestamp(item.updatedAt)}</p>
          <div class="actions">
            <button type="button" class="btn sm" data-ann-toggle="${idAttr}">${item.active ? "Pasifleştir" : "Aktifleştir"}</button>
            <button type="button" class="btn sm" data-ann-edit="${idAttr}">Düzenle</button>
            <button type="button" class="btn sm danger" data-ann-delete="${idAttr}">Kaldır</button>
          </div>
        </article>`;
      }).join("")}
    </div>` : '<p class="sub">Henüz eklenmiş sistem duyurusu yok.</p>'}
  </section>`;
}

function setStatus(message, isError = false) {
  adminMessage = message;
  adminError = isError;
}

function refreshAdminAnnouncements() {
  const host = document.querySelector("#announcements-admin");
  if (!host) return;
  const wrapper = document.createElement("div");
  wrapper.innerHTML = renderAdminAnnouncementsSection();
  const next = wrapper.firstElementChild;
  host.replaceWith(next);
  bindAdminAnnouncements();
}

function bindAdminAnnouncements() {
  const root = document.querySelector("#announcements-admin");
  if (!root) return;

  const createForm = root.querySelector("#announcement-form");
  if (createForm) {
    createForm.onsubmit = async event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const result = await addAnnouncement({
        title: form.get("title"),
        body: form.get("body"),
        active: form.get("active") === "on"
      });
      if (!result.ok) setStatus(result.error, true);
      else setStatus(result.announcement.active ? "Duyuru eklendi ve ana sayfada yayınlandı." : "Duyuru pasif olarak kaydedildi.");
      refreshAdminAnnouncements();
    };
  }

  root.querySelectorAll("[data-ann-toggle]").forEach(button => {
    button.onclick = async () => {
      button.disabled = true;
      const result = await toggleAnnouncement(button.dataset.annToggle);
      if (!result.ok) setStatus(result.error, true);
      else setStatus(result.announcement.active ? "Duyuru aktifleştirildi." : "Duyuru pasifleştirildi ve ana sayfadan kaldırıldı.");
      refreshAdminAnnouncements();
    };
  });

  root.querySelectorAll("[data-ann-edit]").forEach(button => {
    button.onclick = () => {
      editingId = button.dataset.annEdit;
      setStatus("");
      refreshAdminAnnouncements();
    };
  });

  root.querySelectorAll("[data-ann-cancel-edit]").forEach(button => {
    button.onclick = () => {
      editingId = null;
      setStatus("");
      refreshAdminAnnouncements();
    };
  });

  root.querySelectorAll("[data-ann-edit-form]").forEach(formEl => {
    formEl.onsubmit = async event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const result = await updateAnnouncement(formEl.dataset.annEditForm, {
        title: form.get("title"),
        body: form.get("body"),
        active: form.get("active") === "on"
      });
      if (!result.ok) {
        setStatus(result.error, true);
      } else {
        editingId = null;
        setStatus("Duyuru güncellendi.");
      }
      refreshAdminAnnouncements();
    };
  });

  root.querySelectorAll("[data-ann-delete]").forEach(button => {
    button.onclick = async () => {
      if (!confirm("Bu duyuruyu kaldırmak istediğine emin misin?")) return;
      button.disabled = true;
      const result = await deleteAnnouncement(button.dataset.annDelete);
      if (!result.ok) setStatus(result.error, true);
      else {
        if (editingId === button.dataset.annDelete) editingId = null;
        setStatus("Duyuru kaldırıldı.");
      }
      refreshAdminAnnouncements();
    };
  });
}

export {
  ANN_KEY,
  addAnnouncement,
  bindAdminAnnouncements,
  deleteAnnouncement,
  getActiveAnnouncements,
  loadAnnouncements,
  refreshAdminAnnouncements,
  renderActiveAnnouncementsBanner,
  renderAdminAnnouncementsSection,
  toggleAnnouncement,
  updateAnnouncement
};
