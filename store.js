const USERS_KEY = "kys_users";
const SETTINGS_KEY = "kys_settings";
const SESSION_KEY = "kys_account";
const ROLES = { student: "Öğrenci", staff: "Yemekhane Personeli", admin: "Sistem Yöneticisi" };
const DEMO_USERS = [
  { id: "local-student", name: "Ece Akın", role: "student" },
  { id: "demo-student", name: "Deniz Yılmaz", role: "student" },
  { id: "demo-staff", name: "Mert Kaya", role: "staff" },
  { id: "demo-admin", name: "Selin Demir", role: "admin" }
];
const DEFAULT_SETTINGS = {
  studentLimit: 1, dailyCapacity: 500, days: [1, 2, 3, 4, 5],
  firstDay: 0, lastDay: 1,
  slots: { "11:00": 150, "12:00": 250, "13:00": 150, "14:00": 150, "15:00": 150, "16:00": 150 }
};

function readLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

function writeLocal(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
  window.dispatchEvent(new CustomEvent("kys-change", { detail: key }));
}

for (const [key, initial] of [[USERS_KEY, DEMO_USERS], [SETTINGS_KEY, DEFAULT_SETTINGS]]) {
  if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(initial));
}

const loadUsers = () => readLocal(USERS_KEY, DEMO_USERS);
const settings = () => {
  const saved = readLocal(SETTINGS_KEY, DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...saved, slots: { ...DEFAULT_SETTINGS.slots, ...saved.slots } };
};
const currentUser = () => {
  const users = loadUsers();
  return users.find(user => user.id === sessionStorage.getItem(SESSION_KEY)) || users[0];
};
const hasRole = role => currentUser().role === role;
const withLock = (key, task) => navigator.locks ? navigator.locks.request(key, task) : Promise.resolve().then(task);

const STATUSES = {
  active: ["Onaylandı", "act"],
  delivered: ["Teslim Edildi", "ok"],
  cancelled: ["İptal Edildi", "out"],
  noShow: ["Teslim Alınmadı (No-Show)", "low"],
  legacy: ["Eski kayıt", ""]
};

export { DEFAULT_SETTINGS, DEMO_USERS, ROLES, SESSION_KEY, SETTINGS_KEY, STATUSES, USERS_KEY, currentUser, hasRole, loadUsers, settings, withLock, writeLocal };
