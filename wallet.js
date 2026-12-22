import { currentUser, hasRole, withLock, writeLocal } from "./store.js";

const WALLET_KEY = "kys_wallets";
const QUICK_AMOUNTS = [50, 100, 200, 500];
const MAX_TOPUP = 1000000;
const MAX_TRANSACTIONS = 100;

const CURRENCY = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "TRY",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const TX_META = {
  topup: ["Yükleme", "ok", "+"],
  spend: ["Harcama", "out", "−"]
};

let walletNotice = null; // { type: "ok" | "error", text: string } | null
let draftAmount = "";

const formatCurrency = value => CURRENCY.format(Number(value) || 0);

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

function readWallets() {
  let raw;
  try { raw = JSON.parse(localStorage.getItem(WALLET_KEY)); }
  catch { return {}; }
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

function normalizeWallet(entry) {
  if (!entry || typeof entry !== "object") return { balance: 0, transactions: [] };
  const rawBalance = Number(entry.balance);
  const balance = Number.isFinite(rawBalance) && rawBalance >= 0
    ? Math.round(rawBalance * 100) / 100
    : 0;
  const transactions = Array.isArray(entry.transactions)
    ? entry.transactions.filter(tx => tx && typeof tx.id === "string" && Number.isFinite(Number(tx.amount)))
    : [];
  return { balance, transactions };
}

function getWallet(userId = currentUser().id) {
  return normalizeWallet(readWallets()[userId]);
}

const getBalance = (userId = currentUser().id) => getWallet(userId).balance;
const getTransactions = (userId = currentUser().id) => getWallet(userId).transactions;

function clearWalletMessage() {
  walletNotice = null;
  draftAmount = "";
}

function validateTopUpAmount(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) {
    return { valid: false, error: "Lütfen yüklemek istediğiniz tutarı girin." };
  }
  const normalized = trimmed.replaceAll(",", ".");
  if (!/^[+-]?\d+(\.\d+)?$/.test(normalized)) {
    return { valid: false, error: "Lütfen geçerli bir sayısal tutar girin (ör. 100 veya 125,50)." };
  }
  const amount = Number(normalized);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { valid: false, error: "0 veya negatif tutar yüklenemez. Lütfen pozitif bir tutar girin." };
  }
  if (!/^\+?\d+(\.\d{1,2})?$/.test(normalized)) {
    return { valid: false, error: "En fazla 2 kuruş basamağı girebilirsiniz (ör. 125,50)." };
  }
  if (amount > MAX_TOPUP) {
    return { valid: false, error: `Tek seferde en fazla ${formatCurrency(MAX_TOPUP)} yükleyebilirsiniz.` };
  }
  return { valid: true, amount: Math.round(amount * 100) / 100 };
}

function topUpBalance(rawAmount) {
  const user = currentUser();
  if (!user || user.role !== "student") {
    return Promise.resolve({ ok: false, error: "Bakiye yükleme yalnızca öğrenci hesaplarında kullanılabilir." });
  }
  const userId = user.id;
  const check = validateTopUpAmount(rawAmount);
  if (!check.valid) {
    return Promise.resolve({ ok: false, error: check.error });
  }

  return withLock(`kys_wallet_${userId}`, () => {
    if (!hasRole("student") || currentUser().id !== userId) {
      return { ok: false, error: "Öğrenci hesabı değişti." };
    }
    const all = readWallets();
    const wallet = normalizeWallet(all[userId]);
    const nextBalance = (Math.round(wallet.balance * 100) + Math.round(check.amount * 100)) / 100;
    const tx = {
      id: crypto.randomUUID(),
      type: "topup",
      description: "Bakiye Yükleme (Simülasyon)",
      amount: check.amount,
      balanceAfter: nextBalance,
      createdAt: Date.now()
    };

    all[userId] = {
      balance: nextBalance,
      transactions: [tx, ...wallet.transactions].slice(0, MAX_TRANSACTIONS)
    };

    const ref = tx.id.slice(0, 8).toUpperCase();
    const prevDraft = draftAmount;
    walletNotice = {
      type: "ok",
      text: `${formatCurrency(check.amount)} tutarında bakiye yüklendi. Güncel bakiye: ${formatCurrency(nextBalance)} · İşlem no: ${ref}`
    };
    draftAmount = "";

    try {
      writeLocal(WALLET_KEY, all);
    } catch {
      walletNotice = {
        type: "error",
        text: "Bakiye kaydedilemedi. Tarayıcı depolama alanını kontrol edip tekrar deneyin."
      };
      draftAmount = prevDraft;
      return { ok: false, error: walletNotice.text };
    }

    return { ok: true, amount: check.amount, balance: nextBalance, transaction: tx };
  });
}

function renderFeedback() {
  if (!walletNotice) return "";
  const isError = walletNotice.type === "error";
  return `<p class="wallet-feedback ${isError ? "is-error" : "is-ok"}" role="${isError ? "alert" : "status"}">${escapeHtml(walletNotice.text)}</p>`;
}

function renderWalletSection() {
  if (!hasRole("student")) return "";
  const { balance, transactions } = getWallet();
  const isError = walletNotice?.type === "error";
  const normalizedDraft = draftAmount.trim().replaceAll(",", ".");

  return `<section class="wallet-section" id="wallet-section" aria-labelledby="wallet-title">
    <div class="datebar"><h2 id="wallet-title">Kampüs Kart</h2></div>
    <div class="wallet-grid">
      <div class="card wallet-card">
        <div class="wallet-balance-box">
          <p class="eyebrow">Güncel Bakiye</p>
          <p class="wallet-balance-value" data-wallet-balance>${formatCurrency(balance)}</p>
          <p class="sub wallet-sim-note">Simülasyon modu: Gerçek banka veya POS çekimi yapılmaz.</p>
        </div>

        <form class="wallet-form" id="wallet-form" novalidate>
          <div class="wallet-quick-grid" role="group" aria-label="Hızlı tutar seçimi">
            ${QUICK_AMOUNTS.map(amount => {
              const selected = normalizedDraft === String(amount);
              return `<button type="button" class="btn wallet-quick${selected ? " is-selected" : ""}" data-wallet-quick="${amount}" aria-pressed="${selected}">+${amount} ₺</button>`;
            }).join("")}
          </div>

          <label class="field-block" for="wallet-amount">
            Yüklenecek tutar (₺)
            <input id="wallet-amount" class="wallet-input${isError ? " is-invalid" : ""}" type="text" inputmode="decimal" autocomplete="off"
              value="${escapeHtml(draftAmount)}" placeholder="Örn. 150 veya 125,50"
              aria-invalid="${isError ? "true" : "false"}" aria-describedby="wallet-feedback">
          </label>

          <div id="wallet-feedback" aria-live="polite">${renderFeedback()}</div>

          <button type="submit" class="btn primary" id="wallet-submit">Bakiye Yükle</button>
        </form>
      </div>

      <div class="card wallet-history">
        <h3>İşlem Geçmişi</h3>
        ${transactions.length ? `<ul class="wallet-tx-list">
          ${transactions.map(tx => {
            const [label, cls, sign] = TX_META[tx.type] || ["İşlem", "act", ""];
            const ref = escapeHtml(tx.id.slice(0, 8).toUpperCase());
            return `<li class="wallet-tx-item">
              <div class="wallet-tx-main">
                <div class="notif-item-head">
                  <span class="pill ${cls}">${label}</span>
                  <small class="sub">${formatTimestamp(tx.createdAt)}</small>
                </div>
                <strong>${escapeHtml(tx.description || "Bakiye İşlemi")}</strong>
                <p class="sub wallet-tx-meta">İşlem no: ${ref} · Kalan: ${formatCurrency(tx.balanceAfter)}</p>
              </div>
              <span class="wallet-tx-amount ${tx.type === "spend" ? "is-spend" : "is-topup"}">${sign}${formatCurrency(tx.amount)}</span>
            </li>`;
          }).join("")}
        </ul>` : '<p class="closed">Henüz bakiye hareketin yok.</p>'}
      </div>
    </div>
  </section>`;
}

function bindWalletSection(root) {
  const form = root.querySelector("#wallet-form");
  if (!form) return;
  const input = root.querySelector("#wallet-amount");
  const feedback = root.querySelector("#wallet-feedback");
  const submitBtn = root.querySelector("#wallet-submit");
  const quickBtns = [...root.querySelectorAll("[data-wallet-quick]")];
  let busy = false;

  const syncQuickState = value => {
    const normalized = String(value ?? "").trim().replaceAll(",", ".");
    quickBtns.forEach(btn => {
      const selected = normalized === btn.dataset.walletQuick;
      btn.classList.toggle("is-selected", selected);
      btn.setAttribute("aria-pressed", String(selected));
    });
  };

  const showError = text => {
    walletNotice = { type: "error", text };
    feedback.innerHTML = renderFeedback();
    input.classList.add("is-invalid");
    input.setAttribute("aria-invalid", "true");
  };

  const clearFeedback = () => {
    walletNotice = null;
    feedback.innerHTML = "";
    input.classList.remove("is-invalid");
    input.setAttribute("aria-invalid", "false");
  };

  input.oninput = () => {
    draftAmount = input.value;
    syncQuickState(input.value);
    if (walletNotice?.type === "error") clearFeedback();
  };

  quickBtns.forEach(btn => {
    btn.onclick = () => {
      draftAmount = btn.dataset.walletQuick;
      input.value = draftAmount;
      syncQuickState(draftAmount);
      clearFeedback();
      input.focus({ preventScroll: true });
    };
  });

  form.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    submitBtn.disabled = true;
    const raw = input.value;
    draftAmount = raw;

    const result = await topUpBalance(raw);
    busy = false;

    if (!result.ok) {
      submitBtn.disabled = false;
      showError(result.error);
      input.focus({ preventScroll: true });
      return;
    }

    document.getElementById("wallet-amount")?.focus({ preventScroll: true });
  };
}

export {
  WALLET_KEY,
  bindWalletSection,
  clearWalletMessage,
  formatCurrency,
  getBalance,
  getTransactions,
  getWallet,
  renderWalletSection,
  topUpBalance
};
