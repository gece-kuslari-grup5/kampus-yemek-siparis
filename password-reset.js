import { currentUser, hasRole, withLock, writeLocal } from "./store.js";

const PASSWORDS_KEY = "kys_passwords";
const RESETS_KEY = "kys_password_resets";
const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_ATTEMPTS = 5;

const DEFAULT_EMAILS = {
  "local-student": "ece.akin@kampus.edu.tr",
  "demo-student": "deniz.yilmaz@kampus.edu.tr"
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const uiStateByUser = new Map();
let activeTimer = null;

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function slugify(value) {
  return String(value ?? "")
    .toLocaleLowerCase("tr-TR")
    .replaceAll("ğ", "g")
    .replaceAll("ü", "u")
    .replaceAll("ş", "s")
    .replaceAll("ı", "i")
    .replaceAll("ö", "o")
    .replaceAll("ç", "c")
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");
}

function getUserEmail(user = currentUser()) {
  if (!user) return "";
  if (typeof user.email === "string" && user.email.trim()) {
    return user.email.trim().toLocaleLowerCase("tr-TR");
  }
  if (DEFAULT_EMAILS[user.id]) return DEFAULT_EMAILS[user.id];
  const slug = slugify(user.name || user.id);
  return slug ? `${slug}@kampus.edu.tr` : "";
}

function formatTimestamp(ts) {
  if (!ts) return "Henüz özel şifre belirlenmedi";
  return new Date(ts).toLocaleString("tr-TR", {
    timeZone: "Europe/Istanbul",
    dateStyle: "short",
    timeStyle: "short"
  });
}

function readObject(key) {
  let raw;
  try { raw = JSON.parse(localStorage.getItem(key)); }
  catch { return {}; }
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

function randomSalt() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map(b => b.toString(16).padStart(2, "0")).join("");
}

function generateCode() {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return String(values[0] % 1000000).padStart(6, "0");
}

async function sha256Hex(text) {
  if (!globalThis.crypto?.subtle) {
    throw new Error("NO_SUBTLE_CRYPTO");
  }
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

function getUiState(userId) {
  if (!uiStateByUser.has(userId)) {
    uiStateByUser.set(userId, { step: "idle", notice: null, draftEmail: "", draftCode: "" });
  }
  return uiStateByUser.get(userId);
}

function getActiveReset(userId) {
  const record = readObject(RESETS_KEY)[userId];
  if (!record || typeof record !== "object" || record.used) return null;
  if (Date.now() > Number(record.expiresAt)) return null;
  return record;
}

function getPasswordMeta(userId) {
  const entry = readObject(PASSWORDS_KEY)[userId];
  return entry && typeof entry === "object" && typeof entry.hash === "string" ? entry : null;
}

function resolveStep(userId) {
  const ui = getUiState(userId);
  const reset = getActiveReset(userId);
  if (reset) {
    ui.step = reset.verified ? "password" : "verify";
  } else if (ui.step === "verify" || ui.step === "password") {
    ui.step = "email";
  }
  return { ui, reset };
}

function resendWaitSeconds(reset) {
  if (!reset || reset.attempts >= MAX_ATTEMPTS || Date.now() > reset.expiresAt) return 0;
  return Math.max(0, Math.ceil((reset.sentAt + RESEND_COOLDOWN_MS - Date.now()) / 1000));
}

function expiryMinutesLeft(reset) {
  if (!reset) return 0;
  return Math.max(0, Math.ceil((reset.expiresAt - Date.now()) / 60000));
}

function validatePasswordRules(password, confirm) {
  if (!password) return "Lütfen yeni şifrenizi girin.";
  if (password.length < 8) return "Yeni şifre en az 8 karakter olmalıdır.";
  if (!/[A-ZÇĞİÖŞÜ]/.test(password)) return "Yeni şifre en az 1 büyük harf içermelidir.";
  if (!/[a-zçğıöşü]/.test(password)) return "Yeni şifre en az 1 küçük harf içermelidir.";
  if (!/\d/.test(password)) return "Yeni şifre en az 1 rakam içermelidir.";
  if (password !== confirm) return "Şifre ve şifre tekrarı birbiriyle eşleşmiyor.";
  return "";
}

function clearTimers() {
  if (activeTimer) {
    clearInterval(activeTimer);
    activeTimer = null;
  }
}

function handleCryptoError(err) {
  if (err?.message === "NO_SUBTLE_CRYPTO") {
    return "Tarayıcı bu adreste güvenli özetleme özelliğini desteklemiyor. Sayfayı localhost veya 127.0.0.1 üzerinden açın.";
  }
  return "İşlem kaydedilemedi. Tarayıcı depolama alanını kontrol edip tekrar deneyin.";
}

function sendResetCode(rawEmail, isResend = false) {
  const user = currentUser();
  if (!user || user.role !== "student") {
    return Promise.resolve({ ok: false, error: "Şifre sıfırlama yalnızca öğrenci hesaplarında kullanılabilir." });
  }
  const userId = user.id;
  const expectedEmail = getUserEmail(user);
  const email = isResend ? expectedEmail : String(rawEmail ?? "").trim().toLocaleLowerCase("tr-TR");

  if (!email) {
    return Promise.resolve({ ok: false, error: "Lütfen kayıtlı öğrenci e-posta adresinizi girin." });
  }
  if (!EMAIL_RE.test(email)) {
    return Promise.resolve({ ok: false, error: "Lütfen geçerli bir e-posta adresi girin (ör. ad.soyad@kampus.edu.tr)." });
  }
  if (!expectedEmail || email !== expectedEmail) {
    return Promise.resolve({ ok: false, error: "Bu e-posta adresi aktif öğrenci hesabınızla eşleşmiyor." });
  }

  return withLock(`kys_reset_${userId}`, async () => {
    if (!hasRole("student") || currentUser().id !== userId) {
      return { ok: false, error: "Öğrenci hesabı değişti." };
    }
    const all = readObject(RESETS_KEY);
    const prev = all[userId];
    if (isResend && prev && !prev.used) {
      const wait = resendWaitSeconds(prev);
      if (wait > 0) {
        return { ok: false, error: `Yeni kod istemeden önce ${wait} saniye bekleyin.` };
      }
    }

    try {
      const code = generateCode();
      const codeSalt = randomSalt();
      const codeHash = await sha256Hex(`${codeSalt}:${code}`);
      const now = Date.now();
      all[userId] = {
        email,
        codeHash,
        codeSalt,
        previewCode: code,
        sentAt: now,
        expiresAt: now + CODE_TTL_MS,
        attempts: 0,
        verified: false,
        used: false
      };
      writeLocal(RESETS_KEY, all);

      const ui = getUiState(userId);
      ui.step = "verify";
      ui.draftEmail = email;
      ui.draftCode = "";
      ui.notice = {
        type: "ok",
        text: `${email} adresine 6 haneli doğrulama kodu gönderildi (simülasyon).`
      };
      return { ok: true };
    } catch (err) {
      return { ok: false, error: handleCryptoError(err) };
    }
  });
}

function verifyResetCode(rawCode) {
  const user = currentUser();
  if (!user || user.role !== "student") {
    return Promise.resolve({ ok: false, error: "Şifre sıfırlama yalnızca öğrenci hesaplarında kullanılabilir." });
  }
  const userId = user.id;
  const code = String(rawCode ?? "").trim().replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code)) {
    return Promise.resolve({ ok: false, error: "Lütfen e-postadaki 6 haneli doğrulama kodunu eksiksiz girin." });
  }

  return withLock(`kys_reset_${userId}`, async () => {
    if (!hasRole("student") || currentUser().id !== userId) {
      return { ok: false, error: "Öğrenci hesabı değişti." };
    }
    const all = readObject(RESETS_KEY);
    const record = all[userId];
    if (!record || record.used) {
      return { ok: false, error: "Aktif bir doğrulama kodu bulunamadı. Lütfen yeni kod isteyin." };
    }
    if (Date.now() > Number(record.expiresAt)) {
      return { ok: false, error: "Doğrulama kodunun süresi doldu. Lütfen yeni kod gönderin." };
    }
    if (Number(record.attempts) >= MAX_ATTEMPTS) {
      return { ok: false, error: "Çok fazla hatalı deneme yapıldı. Lütfen yeni doğrulama kodu isteyin." };
    }

    try {
      const candidateHash = await sha256Hex(`${record.codeSalt}:${code}`);
      if (candidateHash !== record.codeHash) {
        record.attempts = Number(record.attempts || 0) + 1;
        all[userId] = record;
        writeLocal(RESETS_KEY, all);
        const remaining = Math.max(0, MAX_ATTEMPTS - record.attempts);
        return {
          ok: false,
          error: remaining > 0
            ? `Doğrulama kodu hatalı. Kalan deneme hakkı: ${remaining}.`
            : "5 hatalı deneme hakkı doldu. Lütfen yeni doğrulama kodu gönderin."
        };
      }

      record.verified = true;
      record.verifiedAt = Date.now();
      delete record.previewCode;
      all[userId] = record;
      writeLocal(RESETS_KEY, all);

      const ui = getUiState(userId);
      ui.step = "password";
      ui.draftCode = "";
      ui.notice = {
        type: "ok",
        text: "E-posta doğrulaması tamamlandı. Şimdi yeni şifrenizi belirleyin."
      };
      return { ok: true };
    } catch (err) {
      return { ok: false, error: handleCryptoError(err) };
    }
  });
}

function saveNewPassword(password, confirm) {
  const user = currentUser();
  if (!user || user.role !== "student") {
    return Promise.resolve({ ok: false, error: "Şifre sıfırlama yalnızca öğrenci hesaplarında kullanılabilir." });
  }
  const userId = user.id;
  const ruleError = validatePasswordRules(password, confirm);
  if (ruleError) {
    return Promise.resolve({ ok: false, error: ruleError });
  }

  return withLock(`kys_reset_${userId}`, async () => {
    if (!hasRole("student") || currentUser().id !== userId) {
      return { ok: false, error: "Öğrenci hesabı değişti." };
    }
    const resets = readObject(RESETS_KEY);
    const record = resets[userId];
    if (!record || record.used || !record.verified || Date.now() > Number(record.expiresAt)) {
      return { ok: false, error: "Doğrulama oturumu sona erdi. Lütfen sıfırlama işlemini yeniden başlatın." };
    }

    try {
      const passwords = readObject(PASSWORDS_KEY);
      const currentMeta = passwords[userId];
      if (currentMeta?.salt && currentMeta?.hash) {
        const sameHash = await sha256Hex(`${currentMeta.salt}:${password}`);
        if (sameHash === currentMeta.hash) {
          return { ok: false, error: "Yeni şifre önceki şifrenizle aynı olamaz." };
        }
      }

      const salt = randomSalt();
      const hash = await sha256Hex(`${salt}:${password}`);
      passwords[userId] = {
        hash,
        salt,
        algo: "SHA-256",
        updatedAt: Date.now()
      };
      writeLocal(PASSWORDS_KEY, passwords);

      record.used = true;
      record.usedAt = Date.now();
      delete record.previewCode;
      resets[userId] = record;
      writeLocal(RESETS_KEY, resets);

      const ui = getUiState(userId);
      ui.step = "idle";
      ui.draftEmail = "";
      ui.draftCode = "";
      ui.notice = {
        type: "ok",
        text: "Şifreniz başarıyla sıfırlandı. Doğrulama kodu tek kullanımlık olarak kapatıldı."
      };
      return { ok: true };
    } catch (err) {
      return { ok: false, error: handleCryptoError(err) };
    }
  });
}

function cancelResetFlow() {
  const user = currentUser();
  if (!user || user.role !== "student") return Promise.resolve();
  const userId = user.id;
  return withLock(`kys_reset_${userId}`, () => {
    const resets = readObject(RESETS_KEY);
    if (resets[userId]) {
      delete resets[userId];
      try { writeLocal(RESETS_KEY, resets); } catch { /* noop */ }
    }
    const ui = getUiState(userId);
    ui.step = "idle";
    ui.notice = null;
    ui.draftEmail = "";
    ui.draftCode = "";
  });
}

function renderFeedback(notice) {
  if (!notice) return "";
  const isError = notice.type === "error";
  return `<p class="reset-feedback ${isError ? "is-error" : "is-ok"}" role="${isError ? "alert" : "status"}">${escapeHtml(notice.text)}</p>`;
}

function renderStepper(step) {
  const items = [
    ["email", "1. E-posta"],
    ["verify", "2. Doğrulama"],
    ["password", "3. Yeni Şifre"]
  ];
  const activeIdx = items.findIndex(([id]) => id === step);
  return `<ol class="reset-steps" aria-label="Şifre sıfırlama adımları">
    ${items.map(([id, label], idx) => {
      const cls = idx === activeIdx ? " is-active" : idx < activeIdx ? " is-done" : "";
      const aria = idx === activeIdx ? ' aria-current="step"' : "";
      return `<li class="reset-step${cls}"${aria}>${label}</li>`;
    }).join("")}
  </ol>`;
}

function renderPasswordResetSection() {
  if (!hasRole("student")) return "";
  const user = currentUser();
  const email = getUserEmail(user);
  const { ui, reset } = resolveStep(user.id);
  const meta = getPasswordMeta(user.id);
  const isError = ui.notice?.type === "error";

  let body = "";
  if (ui.step === "idle") {
    body = `<div class="reset-idle-row">
        <div>
          <p class="eyebrow">Hesap Güvenliği</p>
          <p class="sub reset-meta"><strong>Kayıtlı e-posta:</strong> ${escapeHtml(email)}</p>
          <p class="sub reset-meta"><strong>Son şifre güncelleme:</strong> ${escapeHtml(formatTimestamp(meta?.updatedAt))}</p>
        </div>
        <button type="button" class="btn" id="reset-start">Şifremi Unuttum</button>
      </div>
      <div id="reset-feedback" aria-live="polite">${renderFeedback(ui.notice)}</div>`;
  } else if (ui.step === "email") {
    body = `${renderStepper("email")}
      <form class="reset-form" id="reset-email-form" novalidate>
        <p class="sub">Doğrulama kodunu almak için öğrenci e-posta adresinizi girin. <small>(Demo e-posta: <strong>${escapeHtml(email)}</strong>)</small></p>
        <label class="field-block" for="reset-email">
          Öğrenci e-posta adresi
          <input id="reset-email" class="reset-input${isError ? " is-invalid" : ""}" type="email" autocomplete="email"
            value="${escapeHtml(ui.draftEmail)}" placeholder="${escapeHtml(email)}"
            aria-invalid="${isError ? "true" : "false"}" aria-describedby="reset-feedback">
        </label>
        <div id="reset-feedback" aria-live="polite">${renderFeedback(ui.notice)}</div>
        <div class="actions">
          <button type="button" class="btn" id="reset-cancel">Vazgeç</button>
          <button type="submit" class="btn primary" id="reset-send-btn">Doğrulama Kodu Gönder</button>
        </div>
      </form>`;
  } else if (ui.step === "verify") {
    const wait = resendWaitSeconds(reset);
    const leftMin = expiryMinutesLeft(reset);
    const locked = Number(reset?.attempts || 0) >= MAX_ATTEMPTS;
    body = `${renderStepper("verify")}
      ${reset?.previewCode ? `<div class="reset-mail-preview" role="region" aria-label="Simülasyon e-posta kutusu">
        <div class="reset-mail-head">
          <span class="pill act">Simülasyon E-postası</span>
          <small class="sub">Kalan süre: ~${leftMin} dk</small>
        </div>
        <p class="sub"><strong>Alıcı:</strong> ${escapeHtml(reset.email)} · <strong>Konu:</strong> Şifre Sıfırlama Doğrulama Kodu</p>
        <div class="reset-code-row">
          <strong class="reset-code-display" id="reset-preview-code">${escapeHtml(reset.previewCode)}</strong>
          <button type="button" class="btn sm" id="reset-fill-code"${locked ? " disabled" : ""}>Kodu doldur</button>
        </div>
      </div>` : ""}
      <form class="reset-form" id="reset-verify-form" novalidate>
        <label class="field-block" for="reset-code">
          6 haneli doğrulama kodu
          <input id="reset-code" class="reset-input reset-code-input${isError ? " is-invalid" : ""}" type="text" inputmode="numeric"
            maxlength="6" autocomplete="one-time-code" placeholder="000000" value="${escapeHtml(ui.draftCode)}"
            aria-invalid="${isError ? "true" : "false"}" aria-describedby="reset-feedback"${locked ? " disabled" : ""}>
        </label>
        <div id="reset-feedback" aria-live="polite">${renderFeedback(ui.notice)}</div>
        <div class="actions">
          <button type="button" class="btn" id="reset-cancel">Vazgeç</button>
          <button type="button" class="btn" id="reset-resend"${wait > 0 ? " disabled" : ""}>${wait > 0 ? `Yeniden Gönder (${wait} sn)` : "Yeniden Gönder"}</button>
          <button type="submit" class="btn primary" id="reset-verify-btn"${locked ? " disabled" : ""}>Kodu Doğrula</button>
        </div>
      </form>`;
  } else if (ui.step === "password") {
    body = `${renderStepper("password")}
      <form class="reset-form" id="reset-password-form" novalidate>
        <ul class="reset-rules sub">
          <li>En az 8 karakter</li>
          <li>En az 1 büyük ve 1 küçük harf</li>
          <li>En az 1 rakam</li>
        </ul>
        <label class="field-block" for="reset-new-password">
          Yeni şifre
          <input id="reset-new-password" class="reset-input${isError ? " is-invalid" : ""}" type="password"
            autocomplete="new-password" aria-invalid="${isError ? "true" : "false"}" aria-describedby="reset-feedback">
        </label>
        <label class="field-block" for="reset-confirm-password">
          Yeni şifre (tekrar)
          <input id="reset-confirm-password" class="reset-input${isError ? " is-invalid" : ""}" type="password"
            autocomplete="new-password" aria-invalid="${isError ? "true" : "false"}" aria-describedby="reset-feedback">
        </label>
        <label class="check-inline">
          <input type="checkbox" id="reset-show-passwords"> Şifreleri göster
        </label>
        <div id="reset-feedback" aria-live="polite">${renderFeedback(ui.notice)}</div>
        <div class="actions">
          <button type="button" class="btn" id="reset-cancel">Vazgeç</button>
          <button type="submit" class="btn primary" id="reset-save-btn">Şifreyi Güncelle</button>
        </div>
      </form>`;
  }

  return `<section class="reset-section" id="password-reset-section" aria-labelledby="password-reset-title">
    <div class="datebar"><h2 id="password-reset-title">Şifre Sıfırlama</h2></div>
    <div class="card reset-card">${body}</div>
  </section>`;
}

function rerender(root, focusSelector = "") {
  const current = root.querySelector("#password-reset-section");
  if (!current) return;
  const wrapper = document.createElement("div");
  wrapper.innerHTML = renderPasswordResetSection();
  const next = wrapper.firstElementChild;
  if (!next) {
    current.remove();
    clearTimers();
    return;
  }
  current.replaceWith(next);
  bindPasswordResetSection(root);
  if (focusSelector) {
    root.querySelector(focusSelector)?.focus({ preventScroll: true });
  }
}

function bindPasswordResetSection(root) {
  clearTimers();
  const section = root.querySelector("#password-reset-section");
  if (!section || !hasRole("student")) return;

  const userId = currentUser().id;
  const ui = getUiState(userId);
  let busy = false;

  const showError = (text, inputs = []) => {
    ui.notice = { type: "error", text };
    const feedback = section.querySelector("#reset-feedback");
    if (feedback) feedback.innerHTML = renderFeedback(ui.notice);
    inputs.forEach(input => {
      if (!input) return;
      input.classList.add("is-invalid");
      input.setAttribute("aria-invalid", "true");
    });
  };

  const clearError = (inputs = []) => {
    if (ui.notice?.type !== "error") return;
    ui.notice = null;
    const feedback = section.querySelector("#reset-feedback");
    if (feedback) feedback.innerHTML = "";
    inputs.forEach(input => {
      if (!input) return;
      input.classList.remove("is-invalid");
      input.setAttribute("aria-invalid", "false");
    });
  };

  section.querySelector("#reset-start")?.addEventListener("click", () => {
    ui.step = "email";
    ui.notice = null;
    ui.draftEmail = "";
    rerender(root, "#reset-email");
  });

  section.querySelector("#reset-cancel")?.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    await cancelResetFlow();
    busy = false;
    rerender(root, "#reset-start");
  });

  const emailForm = section.querySelector("#reset-email-form");
  if (emailForm) {
    const input = section.querySelector("#reset-email");
    const submitBtn = section.querySelector("#reset-send-btn");
    input.oninput = () => {
      ui.draftEmail = input.value;
      clearError([input]);
    };
    emailForm.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      submitBtn.disabled = true;
      ui.draftEmail = input.value;
      const result = await sendResetCode(input.value, false);
      busy = false;
      if (!result.ok) {
        submitBtn.disabled = false;
        showError(result.error, [input]);
        input.focus({ preventScroll: true });
        return;
      }
      rerender(root, "#reset-code");
    };
  }

  const verifyForm = section.querySelector("#reset-verify-form");
  if (verifyForm) {
    const input = section.querySelector("#reset-code");
    const verifyBtn = section.querySelector("#reset-verify-btn");
    const resendBtn = section.querySelector("#reset-resend");
    const fillBtn = section.querySelector("#reset-fill-code");

    input.oninput = () => {
      input.value = input.value.replace(/\D/g, "").slice(0, 6);
      ui.draftCode = input.value;
      clearError([input]);
    };

    fillBtn?.addEventListener("click", () => {
      const preview = section.querySelector("#reset-preview-code")?.textContent?.trim() || "";
      input.value = preview;
      ui.draftCode = preview;
      clearError([input]);
      input.focus({ preventScroll: true });
    });

    resendBtn?.addEventListener("click", async () => {
      if (busy) return;
      busy = true;
      resendBtn.disabled = true;
      const result = await sendResetCode("", true);
      busy = false;
      if (!result.ok) {
        showError(result.error, []);
        return;
      }
      rerender(root, "#reset-code");
    });

    verifyForm.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      verifyBtn.disabled = true;
      ui.draftCode = input.value;
      const result = await verifyResetCode(input.value);
      busy = false;
      if (!result.ok) {
        ui.notice = { type: "error", text: result.error };
        rerender(root, "#reset-code");
        return;
      }
      rerender(root, "#reset-new-password");
    };

    const tick = () => {
      if (!section.isConnected) {
        clearTimers();
        return;
      }
      const current = getActiveReset(userId);
      const wait = resendWaitSeconds(current);
      if (resendBtn) {
        resendBtn.disabled = wait > 0;
        resendBtn.textContent = wait > 0 ? `Yeniden Gönder (${wait} sn)` : "Yeniden Gönder";
      }
      if (wait === 0) clearTimers();
    };
    if (resendWaitSeconds(getActiveReset(userId)) > 0) {
      activeTimer = setInterval(tick, 1000);
    }
  }

  const passwordForm = section.querySelector("#reset-password-form");
  if (passwordForm) {
    const passInput = section.querySelector("#reset-new-password");
    const confirmInput = section.querySelector("#reset-confirm-password");
    const toggle = section.querySelector("#reset-show-passwords");
    const saveBtn = section.querySelector("#reset-save-btn");

    passInput.oninput = () => clearError([passInput, confirmInput]);
    confirmInput.oninput = () => clearError([passInput, confirmInput]);
    toggle.onchange = () => {
      const type = toggle.checked ? "text" : "password";
      passInput.type = type;
      confirmInput.type = type;
    };

    passwordForm.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      saveBtn.disabled = true;
      const result = await saveNewPassword(passInput.value, confirmInput.value);
      busy = false;
      if (!result.ok) {
        saveBtn.disabled = false;
        showError(result.error, [passInput, confirmInput]);
        passInput.focus({ preventScroll: true });
        return;
      }
      rerender(root, "#reset-start");
    };
  }
}

export {
  PASSWORDS_KEY,
  RESETS_KEY,
  bindPasswordResetSection,
  getUserEmail,
  renderPasswordResetSection
};
