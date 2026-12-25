const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const dns = require("dns").promises;
const net = require("net");
const { Readable } = require("stream");

const ROOT = __dirname;
const DB_FILE = path.join(ROOT, "database", "db.json");
const VERSION = "1.10.1";
const NOKOS_MARKUP = 1000;
const PACKAGES = {
  mini: { id: "mini", name: "Mini", ram: 4096, cpu: 200, disk: 10240, monthly: 5000, hourly: 25 },
  nano: { id: "nano", name: "Nano", ram: 5120, cpu: 250, disk: 12288, monthly: 6000, hourly: 30 },
  basic: { id: "basic", name: "Basic", ram: 6144, cpu: 300, disk: 15360, monthly: 7000, hourly: 35 },
  standard: { id: "standard", name: "Standard", ram: 7168, cpu: 350, disk: 18432, monthly: 8000, hourly: 40 },
  pro: { id: "pro", name: "Pro", ram: 8192, cpu: 400, disk: 20480, monthly: 9000, hourly: 45 },
  ultra: { id: "ultra", name: "Ultra", ram: 10240, cpu: 500, disk: 25600, monthly: 11000, hourly: 55 }
};
const LEGACY_PACKAGES = {
  mini: { id: "mini", name: "Mini", ram: 1024, cpu: 100, disk: 3072, monthly: 2500, hourly: 10 },
  nano: { id: "nano", name: "Nano", ram: 2048, cpu: 150, disk: 5120, monthly: 4500, hourly: 15 },
  basic: { id: "basic", name: "Basic", ram: 3072, cpu: 200, disk: 8192, monthly: 6500, hourly: 20 },
  standard: { id: "standard", name: "Standard", ram: 4096, cpu: 250, disk: 10240, monthly: 8500, hourly: 25 },
  pro: { id: "pro", name: "Pro", ram: 5120, cpu: 300, disk: 12288, monthly: 11500, hourly: 35 },
  ultra: { id: "ultra", name: "Ultra", ram: 6144, cpu: 350, disk: 15360, monthly: 14500, hourly: 45 }
};
function serverPackage(server) {
  return server?.packageSnapshot || LEGACY_PACKAGES[server?.packageId] || PACKAGES[server?.packageId] || {};
}
const RUNTIMES = {
  node: { id: "node", name: "Node.js", egg: () => Number(process.env.EGG_NODE || 16) },
  python: { id: "python", name: "Python", egg: () => Number(process.env.EGG_PYTHON || 17) },
  golang: { id: "golang", name: "Golang", egg: () => Number(process.env.EGG_GOLANG || 15) }
};

function loadEnv() {
  const file = path.join(ROOT, ".env");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    let value = match[2].trim();
    if (!/^["']/.test(value)) value = value.replace(/\s+#.*$/, "").trim();
    process.env[match[1]] = value.replace(/^["']|["']$/g, "");
  }
}
loadEnv();
if (!String(process.env.CLOUD_SECRET || "").trim()) {
  process.env.CLOUD_SECRET = crypto.randomBytes(32).toString("hex");
  try { fs.appendFileSync(path.join(ROOT, ".env"), "\nCLOUD_SECRET=" + process.env.CLOUD_SECRET + "\n", { mode: 0o600 }); } catch {}
}
let appConfig = {};
try { appConfig = require(path.join(ROOT, "config.js")); } catch { try { appConfig = require(path.join(ROOT, "..", "config.js")); } catch {} }
const HOST = String(process.env.HOST || appConfig.host || "0.0.0.0");
const PORT = Number(process.env.PORT || process.env.SERVER_PORT || appConfig.port || 3000);
const BASEURL = String(process.env.BASEURL || appConfig.baseurl || "cloud.reycode.loc.cc");

function emptyDb() {
  return { users: [], sessions: [], orders: [], servers: [], transactions: [], oauthStates: [], notifications: [], downloads: [], nokosOrders: [], adminPanel: null };
}
function loadDb() {
  let sawFile = false;
  for (const file of [DB_FILE, DB_FILE + ".bak"]) {
    if (!fs.existsSync(file)) continue;
    sawFile = true;
    try {
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      const result = { ...emptyDb(), ...data };
      for (const key of Object.keys(emptyDb())) if (!Array.isArray(result[key])) result[key] = [];
      for (const user of result.users) {
        if (!Number.isFinite(user.balance)) user.balance = 0;
        if (user.googleSub || user.role === "creator") user.emailVerified = true;
      }
      return result;
    } catch (error) {
      console.error("[DB] Gagal membaca " + path.basename(file) + ": " + error.message);
    }
  }
  if (sawFile) throw new Error("Database ReyCode Cloud rusak, periksa database/db.json dan .bak.");
  return emptyDb();
}
let db = loadDb();
let saveQueue = Promise.resolve();
function saveDb() {
  const snapshot = JSON.stringify(db, null, 2);
  const task = saveQueue.then(async () => {
    await fs.promises.mkdir(path.dirname(DB_FILE), { recursive: true });
    const tmp = DB_FILE + "." + process.pid + ".tmp";
    const handle = await fs.promises.open(tmp, "w", 0o600);
    try { await handle.writeFile(snapshot); await handle.sync(); } finally { await handle.close(); }
    if (fs.existsSync(DB_FILE)) await fs.promises.copyFile(DB_FILE, DB_FILE + ".bak").catch(() => {});
    await fs.promises.rename(tmp, DB_FILE);
    await fs.promises.chmod(DB_FILE, 0o600).catch(() => {});
  });
  saveQueue = task.catch((error) => console.error("[DB]", error.message));
  return task;
}
function id(prefix) {
  return prefix + Date.now().toString(36) + crypto.randomBytes(5).toString("hex");
}
function nowIso() {
  return new Date().toISOString();
}
function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return salt + ":" + hash;
}
function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || "").split(":");
  if (!salt || !hash) return false;
  const actual = Buffer.from(crypto.scryptSync(String(password), salt, 64).toString("hex"));
  const expected = Buffer.from(hash);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}
function tokenHash(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function avatarFormat(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpeg";
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return "png";
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString() === "RIFF" && buffer.subarray(8, 12).toString() === "WEBP") return "webp";
  if (buffer.length >= 6 && ["GIF87a", "GIF89a"].includes(buffer.subarray(0, 6).toString())) return "gif";
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString() === "ftyp") {
    const brand = buffer.subarray(8, 12).toString();
    if (["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "mif2", "msf1"].includes(brand)) return "heic";
    if (["avif", "avis"].includes(brand)) return "avif";
  }
  return "";
}
async function normalizeAvatar(buffer, format) {
  const sharp = require("sharp");
  const resize = (input) => sharp(input, { failOn: "none", limitInputPixels: 60000000, animated: false }).rotate().resize(512, 512, { fit: "cover", position: "centre" }).jpeg({ quality: 85, mozjpeg: true }).toBuffer();
  try { return await resize(buffer); } catch (error) {
    if (format !== "heic") throw error;
    const convert = require("heic-convert");
    const jpeg = await convert({ buffer, format: "JPEG", quality: 0.92 });
    return resize(Buffer.from(jpeg));
  }
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, avatar: user.avatar || "", googleLinked: Boolean(user.googleSub), role: user.role, balance: user.balance, trialUsed: Boolean(user.trialUsed), emailVerified: Boolean(user.emailVerified || user.googleSub || user.role === "creator"), createdAt: user.createdAt };
}
function ensureCreatorRole(user) {
  if (user && creatorEmail() && String(user.email || "").toLowerCase() === creatorEmail() && user.role !== "creator") { user.role = "creator"; user.emailVerified = true; return true; }
  return false;
}
function addTransaction(user, amount, type, note, ref = "") {
  const item = { id: id("trx_"), userId: user.id, amount, type, note, ref, balanceAfter: user.balance, createdAt: nowIso() };
  db.transactions.push(item);
  if (db.transactions.length > 20000) db.transactions = db.transactions.slice(-20000);
  return item;
}
function publicNotification(item) {
  return { id: item.id, announcementId: item.announcementId, title: item.title, body: item.body, target: item.target, read: Boolean(item.readAt), readAt: item.readAt || null, createdAt: item.createdAt };
}
function userNotifications(user) {
  return (db.notifications || []).filter((item) => item.userId === user.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
function ownerNotifications() {
  const groups = new Map();
  for (const item of db.notifications || []) {
    const key = item.announcementId || item.id;
    if (!groups.has(key)) groups.set(key, { id: key, announcementId: key, title: item.title, body: item.body, target: item.target, targetLabel: item.targetLabel || "", createdAt: item.createdAt, recipients: 0, readCount: 0 });
    const group = groups.get(key);
    group.recipients++;
    if (item.readAt) group.readCount++;
    if (String(item.createdAt) > String(group.createdAt)) group.createdAt = item.createdAt;
  }
  return [...groups.values()].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 100);
}
function creatorEmail() {
  return String(process.env.CREATOR_EMAIL || process.env.Email_Creator || "").trim().toLowerCase();
}
function ensureCreator() {
  const email = creatorEmail();
  const password = String(process.env.CREATOR_PASSWORD || process.env.Password_Creator || "");
  if (!email) return;
  for (const other of db.users) if (other.email !== email && other.role === "creator") { other.role = "member"; saveDb(); }
  let user = db.users.find((item) => item.email === email);
  if (!user) {
    user = { id: id("usr_"), name: "ReyCode", email, passwordHash: password ? hashPassword(password) : "", role: "creator", balance: 0, trialUsed: true, createdAt: nowIso() };
    db.users.push(user);
    saveDb();
    return;
  }
  const changed = user.role !== "creator" || !user.emailVerified || (!user.passwordHash && password);
  user.role = "creator";
  user.emailVerified = true;
  if (!user.passwordHash && password) user.passwordHash = hashPassword(password);
  if (changed) saveDb();
}
ensureCreator();
function migrateBroadcastNotifications() {
  if (!db.meta || Array.isArray(db.meta) || typeof db.meta !== "object") db.meta = {};
  if (db.meta.broadcastAllUsersV178) return;
  const groups = new Map();
  for (const item of db.notifications || []) {
    if (item.target !== "all" || !item.announcementId) continue;
    if (!groups.has(item.announcementId)) groups.set(item.announcementId, { template: item, userIds: new Set() });
    groups.get(item.announcementId).userIds.add(item.userId);
  }
  let added = 0;
  for (const group of groups.values()) {
    for (const recipient of db.users) {
      if (group.userIds.has(recipient.id)) continue;
      const item = group.template;
      db.notifications.push({ id: id("ntf_"), announcementId: item.announcementId, userId: recipient.id, title: item.title, body: item.body, target: "all", targetLabel: item.targetLabel || "Semua user", createdBy: item.createdBy, readAt: null, createdAt: item.createdAt });
      added++;
    }
  }
  if (db.notifications.length > 20000) db.notifications = db.notifications.slice(-20000);
  db.meta.broadcastAllUsersV178 = true;
  saveDb();
  if (added) console.log("[Notifications] Migrasi broadcast semua user: " + added + " penerima ditambahkan.");
}
migrateBroadcastNotifications();

const panelKeyMigration = { state: "pending", ready: 0, failed: 0, total: 0, finishedAt: null };
function configured() {
  return {
    pteroUrl: Boolean(String(process.env.PTERO_URL || "").trim()),
    pteroApiKey: Boolean(String(process.env.PTERO_API_KEY || "").trim()),
    pteroClientKey: Boolean(String(process.env.PTERO_CLIENT_KEY || "").trim()),
    meldapay: Boolean(String(process.env.MELDAPAY_APIKEY || "").trim()),
    nokos: Boolean(String(process.env.NOKOS_APIKEY || process.env.MELDAPAY_APIKEY || "").trim()),
    creator: Boolean(creatorEmail() && String(process.env.CREATOR_PASSWORD || process.env.Password_Creator || "")),
    google: Boolean(String(process.env.GOOGLE_CLIENT_ID || "").trim() && String(process.env.GOOGLE_CLIENT_SECRET || "").trim()),
    downloader: Boolean(String(process.env.REYCODE_API_KEY || "").trim()),
    adminPanel: Boolean(db.adminPanel?.passwordEnc)
  };
}
function pteroBase() {
  return String(process.env.PTERO_URL || "").trim().replace(/\/$/, "");
}
async function pteroRequest(kind, pathname, options = {}) {
  const base = pteroBase();
  const key = options.key || (kind === "client" ? process.env.PTERO_CLIENT_KEY : process.env.PTERO_API_KEY);
  if (!base || !key) throw new Error(kind === "client" ? "PTERO_CLIENT_KEY belum diisi di .env server ReyCode Cloud." : "PTERO_API_KEY belum diisi di .env server ReyCode Cloud.");
  let response;
  try {
    response = await fetch(base + pathname, {
      method: options.method || "GET",
      headers: { Authorization: "Bearer " + key, Accept: "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(options.timeout || 30000)
    });
  } catch (error) {
    throw new Error("Pterodactyl tidak merespons, coba lagi yaa.");
  }
  const text = await response.text();
  if (text.length > 5242880) throw new Error("Respons Pterodactyl terlalu besar.");
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch {}
  if (!response.ok) {
    const detail = json.errors?.[0]?.detail || json.errors?.[0]?.code || json.message || ("HTTP " + response.status);
    const error = new Error("Pterodactyl: " + detail);
    error.status = response.status;
    throw error;
  }
  return json;
}

function secretKeys() {
  const values = [process.env.CLOUD_SECRET, process.env.PTERO_API_KEY, process.env.CREATOR_PASSWORD, "reycode-cloud"].map((v) => String(v || "").trim()).filter(Boolean);
  return [...new Set(values)].map((value) => crypto.createHash("sha256").update(value).digest());
}
function encryptSecret(value, aad = "") {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", secretKeys()[0], iv);
  if (aad) cipher.setAAD(Buffer.from(String(aad)));
  const body = Buffer.concat([cipher.update(String(value), "utf8"), cipher.final()]);
  return "v2." + [iv.toString("base64"), cipher.getAuthTag().toString("base64"), body.toString("base64")].join(".");
}
function decryptSecret(value, aad = "") {
  const raw = String(value || "");
  const parts = raw.startsWith("v2.") ? raw.slice(3).split(".") : raw.split(".");
  if (parts.length !== 3) return "";
  for (const key of secretKeys()) {
    for (const useAad of aad ? [true, false] : [false]) {
      try {
        const [iv, tag, body] = parts.map((part) => Buffer.from(part, "base64"));
        const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
        if (useAad) decipher.setAAD(Buffer.from(String(aad)));
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
      } catch {}
    }
  }
  return "";
}
function panelUsername(user) {
  const base = String(user.email || "user").split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20) || "user";
  return base + "_" + crypto.createHash("sha256").update(user.id).digest("hex").slice(0, 6);
}
function panelPassword() {
  return crypto.randomBytes(12).toString("base64url") + "Aa1!";
}
function adminPanelPassword() {
  return crypto.randomBytes(24).toString("base64url") + "Aa1!";
}
function adminPanelEmail() {
  const email = creatorEmail();
  const parts = email.split("@");
  if (parts.length === 2 && parts[0] && parts[1]) return parts[0].replace(/\+.*$/, "") + "+admin@" + parts[1];
  return "reycodeadmin@reycode.web.id";
}
async function findAdminPanelUser() {
  const email = adminPanelEmail();
  let byEmail = null;
  for (let page = 1; page <= 20; page++) {
    const result = await pteroRequest("application", "/api/application/users?per_page=100&page=" + page);
    const users = (result.data || []).map((item) => item.attributes || {});
    const byUsername = users.find((item) => String(item.username || "").toLowerCase() === "reycodeadmin");
    if (byUsername) return byUsername;
    if (!byEmail) byEmail = users.find((item) => String(item.email || "").toLowerCase() === email) || null;
    const totalPages = Number(result.meta?.pagination?.total_pages || 1);
    if (page >= totalPages || !users.length) break;
  }
  return byEmail;
}
function adminPanelPublic(attr) {
  const saved = db.adminPanel && String(db.adminPanel.username || "").toLowerCase() === "reycodeadmin" ? db.adminPanel : null;
  const password = saved ? decryptSecret(saved.passwordEnc, "admin-panel-reycodeadmin") : "";
  return { id: Number(attr?.id || saved?.userId || 0) || null, username: attr?.username || saved?.username || "reycodeadmin", email: attr?.email || saved?.email || adminPanelEmail(), password, ready: Boolean(password), updatedAt: saved?.updatedAt || null };
}
async function verifyPanelLogin(username, password) {
  const base = pteroBase();
  const jar = new Map();
  const storeCookies = (response) => { for (const line of response.headers.getSetCookie ? response.headers.getSetCookie() : []) { const pair = line.split(";")[0]; const index = pair.indexOf("="); if (index > 0) jar.set(pair.slice(0, index), pair.slice(index + 1)); } };
  const cookieHeader = () => [...jar.entries()].map(([k, v]) => k + "=" + v).join("; ");
  const xsrf = () => { try { return decodeURIComponent(jar.get("XSRF-TOKEN") || ""); } catch { return jar.get("XSRF-TOKEN") || ""; } };
  const panelFetch = async (pathname, options = {}) => { const response = await fetch(base + pathname, { ...options, redirect: "manual", headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest", Origin: base, Referer: base + "/auth/login", "User-Agent": "ReyCode-Cloud/" + VERSION, ...(jar.size ? { Cookie: cookieHeader() } : {}), ...(xsrf() ? { "X-XSRF-TOKEN": xsrf() } : {}), ...(options.headers || {}) }, signal: AbortSignal.timeout(20000) }); storeCookies(response); return response; };
  let response = await panelFetch("/auth/login", { headers: { Accept: "text/html" } });
  const html = await response.text().catch(() => "");
  if (/"recaptcha"\s*:\s*\{[^}]*"enabled"\s*:\s*true/.test(html)) return { verified: false, reason: "recaptcha" };
  if (!jar.has("XSRF-TOKEN")) return { verified: false, reason: "csrf" };
  response = await panelFetch("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user: username, password }) });
  const text = await response.text().catch(() => "");
  let json = {}; try { json = text ? JSON.parse(text) : {}; } catch {}
  if (!response.ok) return { verified: false, reason: /captcha/i.test(JSON.stringify(json)) ? "recaptcha" : "login-http-" + response.status };
  if (json.data?.complete === false || json.data?.confirmation_token) return { verified: false, reason: "two-factor" };
  response = await panelFetch("/api/client/account");
  const accountText = await response.text().catch(() => "");
  let account = {}; try { account = accountText ? JSON.parse(accountText) : {}; } catch {}
  const attr = account.attributes || {};
  return { verified: response.ok && String(attr.username || "").toLowerCase() === String(username).toLowerCase() && Boolean(attr.admin), reason: response.ok ? "" : "account-http-" + response.status };
}
let adminPanelLock = null;
async function resetAdminPanelPassword(creator) {
  if (adminPanelLock) return adminPanelLock;
  adminPanelLock = (async () => {
    const existing = await findAdminPanelUser();
    const password = adminPanelPassword();
    const email = existing?.email || adminPanelEmail();
    const payload = { email, username: "reycodeadmin", first_name: existing?.first_name || "ReyCode", last_name: existing?.last_name || "Admin", password, root_admin: true, language: existing?.language || "en" };
    let attr;
    if (existing) {
      const result = await pteroRequest("application", "/api/application/users/" + existing.id, { method: "PATCH", body: payload });
      attr = result.attributes || { ...existing, ...payload };
    } else {
      const result = await pteroRequest("application", "/api/application/users", { method: "POST", body: payload });
      attr = result.attributes || {};
    }
    if (!attr.id || String(attr.username || "").toLowerCase() !== "reycodeadmin" || !attr.root_admin) throw new Error("Akun admin reycodeadmin gagal dibuat.");
    db.adminPanel = { userId: Number(attr.id), username: attr.username, email: attr.email || email, passwordEnc: encryptSecret(password, "admin-panel-reycodeadmin"), updatedAt: nowIso(), updatedBy: creator?.id || "startup" };
    await saveDb();
    let verification = { verified: false, reason: "not-run" };
    try { verification = await verifyPanelLogin(attr.username, password); } catch { verification = { verified: false, reason: "network" }; }
    console.log("[PANEL] Akun admin reycodeadmin " + (existing ? "direset" : "dibuat") + ", verifikasi login " + (verification.verified ? "berhasil" : "belum terverifikasi (" + verification.reason + ")") + ".");
    return { admin: adminPanelPublic(attr), verification, created: !existing };
  })().finally(() => { adminPanelLock = null; });
  return adminPanelLock;
}
async function ensureAdminPanelAccount() {
  if (adminPanelPublic(null).ready) return;
  const creator = db.users.find((user) => user.role === "creator") || null;
  await resetAdminPanelPassword(creator);
}
async function createPanelClientKey(username, password) {
  const base = pteroBase();
  if (!base || !username || !password) throw new Error("Kredensial panel user belum lengkap.");
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const jar = new Map();
      const storeCookies = (response) => {
        for (const line of response.headers.getSetCookie ? response.headers.getSetCookie() : []) {
          const pair = line.split(";")[0];
          const index = pair.indexOf("=");
          if (index > 0) jar.set(pair.slice(0, index), pair.slice(index + 1));
        }
      };
      const cookieHeader = () => [...jar.entries()].map(([k, v]) => k + "=" + v).join("; ");
      const xsrf = () => {
        try { return decodeURIComponent(jar.get("XSRF-TOKEN") || ""); } catch { return jar.get("XSRF-TOKEN") || ""; }
      };
      const panelFetch = async (pathname, options = {}) => {
        const response = await fetch(base + pathname, {
          ...options,
          redirect: "manual",
          headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest", Origin: base, Referer: base + "/auth/login", "User-Agent": "ReyCode-Cloud/1.6.3", ...(jar.size ? { Cookie: cookieHeader() } : {}), ...(xsrf() ? { "X-XSRF-TOKEN": xsrf() } : {}), ...(options.headers || {}) },
          signal: AbortSignal.timeout(20000)
        });
        storeCookies(response);
        return response;
      };
      const readJson = async (response) => {
        const text = await response.text();
        try { return text ? JSON.parse(text) : {}; } catch { return {}; }
      };
      const detailOf = (json, response) => json.errors?.[0]?.detail || json.errors?.[0]?.code || json.message || ("HTTP " + response.status);
      let response = await panelFetch("/auth/login", { headers: { Accept: "text/html" } });
      const loginHtml = await response.text().catch(() => "");
      if (/"recaptcha"\s*:\s*\{[^}]*"enabled"\s*:\s*true/.test(loginHtml)) {
        const error = new Error("Login panel user diblokir reCAPTCHA panel.");
        error.code = "PANEL_RECAPTCHA";
        throw error;
      }
      if (!jar.has("XSRF-TOKEN")) throw new Error("Panel tidak memberi token CSRF login.");
      response = await panelFetch("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user: username, password })
      });
      let json = await readJson(response);
      if (!response.ok) {
        const detail = detailOf(json, response);
        const error = new Error(/captcha/i.test(detail) ? "Login panel user diblokir reCAPTCHA panel." : "Login panel user gagal: " + detail);
        error.status = response.status;
        error.code = /captcha/i.test(detail) ? "PANEL_RECAPTCHA" : "PANEL_LOGIN_FAILED";
        throw error;
      }
      if (json.data?.complete === false || json.data?.confirmation_token) throw new Error("Login panel user butuh verifikasi dua langkah.");
      response = await panelFetch("/api/client/account");
      json = await readJson(response);
      if (!response.ok) throw new Error("Sesi panel user tidak valid: " + detailOf(json, response));
      response = await panelFetch("/api/client/account/api-keys");
      json = await readJson(response);
      if (response.ok) {
        for (const item of json.data || []) {
          const attr = item.attributes || {};
          if (attr.description === "ReyCode Cloud" && attr.identifier) {
            const removed = await panelFetch("/api/client/account/api-keys/" + encodeURIComponent(attr.identifier), { method: "DELETE" });
            await removed.text().catch(() => "");
          }
        }
      }
      response = await panelFetch("/api/client/account/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: "ReyCode Cloud", allowed_ips: [] })
      });
      json = await readJson(response);
      const attr = json.attributes || {};
      const rawSecret = String(json.meta?.secret_token || attr.secret_token || "");
      if (!response.ok || !rawSecret) throw new Error("Buat client key panel gagal: " + detailOf(json, response));
      const identifier = String(attr.identifier || "");
      const secret = rawSecret.startsWith("ptlc_") || !identifier || rawSecret.startsWith(identifier) ? rawSecret : identifier + rawSecret;
      const check = await fetch(base + "/api/client/account", { headers: { Authorization: "Bearer " + secret, Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
      await check.text().catch(() => "");
      if (!check.ok) throw new Error("Client key panel baru ditolak panel HTTP " + check.status + ".");
      console.log("[PANEL] Client key user " + username + " berhasil dibuat.");
      return { identifier, secret };
    } catch (error) {
      lastError = error;
      console.error("[PANEL] Buat client key " + username + " percobaan " + attempt + " gagal: " + error.message);
      if (error.status === 401 || error.status === 403 || error.code === "PANEL_RECAPTCHA" || /dua langkah|CSRF/.test(error.message)) break;
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 750));
    }
  }
  throw lastError || new Error("Buat client key panel gagal.");
}
const ensureLocks = new Map();
async function migrateServers(user) {
  if (!user.pteroUserId || user.role === "creator") return;
  let changed = false;
  for (const record of db.servers.filter((item) => item.userId === user.id && item.pteroId && !item.pteroOwnerMigrated)) {
    try {
      await pteroRequest("application", "/api/application/servers/" + record.pteroId + "/details", { method: "PATCH", body: { name: record.name, user: user.pteroUserId, description: "ReyCode Cloud - " + user.email } });
      record.pteroOwnerMigrated = true;
      changed = true;
    } catch (error) { console.error("[PANEL] Migrasi owner " + record.identifier + " gagal: " + error.message); }
  }
  if (changed) await saveDb();
}

function setClientKeyState(user, state, source = "", message = "") {
  user.pteroClientKeyState = state;
  user.pteroClientKeySource = source;
  user.pteroClientKeyMessage = String(message || "").slice(0, 300);
  user.pteroClientKeyUpdatedAt = nowIso();
}
function clientKeyStatus(user) {
  if (!user) return { ready: false, state: "missing", source: "", message: "User tidak ditemukan." };
  if (user.role === "creator") return { ready: Boolean(process.env.PTERO_CLIENT_KEY), state: "ready", source: "creator", message: "Owner memakai satu client key utama untuk akun owner." };
  const ready = Boolean(clientKeyFor(user));
  return {
    ready,
    state: ready ? "ready" : (user.pteroClientKeyState || "missing"),
    source: ready ? (user.pteroClientKeySource || "auto") : "",
    message: ready ? "Satu client key pribadi khusus akun panel ini, dipakai konsisten untuk semua server kamu." : (user.pteroClientKeyMessage || "Client key pribadi belum siap."),
    keyHint: ready && user.pteroClientKeyId ? "••••" + String(user.pteroClientKeyId).slice(-4) : "",
    updatedAt: user.pteroClientKeyUpdatedAt || null
  };
}
async function validateClientKey(user, key) {
  if (!key) return false;
  try {
    const account = await pteroRequest("client", "/api/client/account", { key, timeout: 15000 });
    const attr = account.attributes || {};
    return Number(attr.id) === Number(user.pteroUserId) || String(attr.username || "") === String(user.pteroUsername || "") || String(attr.email || "").toLowerCase() === user.email;
  } catch { return false; }
}
async function refreshClientKey(user, password) {
  const existing = clientKeyFor(user);
  if (existing && await validateClientKey(user, existing)) {
    setClientKeyState(user, "ready", user.pteroClientKeySource || "auto", "");
    return true;
  }
  try {
    const made = await createPanelClientKey(user.pteroUsername, password);
    user.pteroClientKeyEnc = encryptSecret(made.secret, user.id);
    user.pteroClientKeyId = made.identifier;
    setClientKeyState(user, "ready", "auto", "");
    return true;
  } catch (error) {
    if (!existing) {
      user.pteroClientKeyEnc = "";
      user.pteroClientKeyId = "";
    }
    setClientKeyState(user, error.code === "PANEL_RECAPTCHA" ? "blocked-recaptcha" : "failed", existing ? (user.pteroClientKeySource || "auto") : "", error.code === "PANEL_RECAPTCHA" ? "reCAPTCHA panel memblokir login otomatis, jadi key pribadi belum bisa diambil. Sementara Cloud memakai satu key owner yang sama untuk semua aksi, bukan key berbeda per server." : error.message);
    console.error("[PANEL] Client key " + user.pteroUsername + " belum bisa dibuat otomatis: " + error.message);
    return Boolean(existing);
  }
}
async function ensurePteroUser(user) {
  if (ensureLocks.has(user.id)) return ensureLocks.get(user.id);
  const task = ensurePteroUserOnce(user).finally(() => ensureLocks.delete(user.id));
  ensureLocks.set(user.id, task);
  return task;
}
async function ensurePteroUserOnce(user) {
  if (user.role === "creator") {
    user.pteroUserId = Number(process.env.PTERO_USER_ID || 1);
    return user.pteroUserId;
  }
  if (user.pteroUserId && user.pteroUsername && user.pteroPasswordEnc) {
    {
      let password = decryptSecret(user.pteroPasswordEnc, user.id);
      if (!password) {
        password = panelPassword();
        const names = String(user.name || user.pteroUsername).trim().split(/\s+/);
        await pteroRequest("application", "/api/application/users/" + user.pteroUserId, { method: "PATCH", body: { email: user.email, username: user.pteroUsername, first_name: names[0] || user.pteroUsername, last_name: names.slice(1).join(" ") || "ReyCode", password, root_admin: false, language: "en" } });
        user.pteroPasswordEnc = encryptSecret(password, user.id);
        await saveDb();
      }
      await refreshClientKey(user, password);
      await saveDb();
    }
    await migrateServers(user);
    return user.pteroUserId;
  }
  if (!user.emailVerified && !user.googleSub) throw new Error("Email belum terverifikasi. Hubungkan Google dengan email yang sama dulu yaa.");
  const username = user.pteroUsername || panelUsername(user);
  const password = panelPassword();
  const names = String(user.name || username).trim().split(/\s+/);
  const payload = { email: user.email, username, first_name: names[0] || username, last_name: names.slice(1).join(" ") || "ReyCode", password, root_admin: false, language: "en" };
  let created = null;
  try {
    const found = await pteroRequest("application", "/api/application/users?filter[email]=" + encodeURIComponent(user.email));
    created = (found.data || []).map((item) => item.attributes).find((item) => String(item.email).toLowerCase() === user.email) || null;
  } catch {}
  if (created) {
    if (created.root_admin) throw new Error("Email ini terhubung ke admin panel, hubungi owner yaa.");
    await pteroRequest("application", "/api/application/users/" + created.id, { method: "PATCH", body: { email: user.email, username: created.username, first_name: payload.first_name, last_name: payload.last_name, password, root_admin: false, language: "en" } });
    user.pteroUsername = created.username;
  } else {
    const result = await pteroRequest("application", "/api/application/users", { method: "POST", body: payload });
    created = result.attributes || {};
    user.pteroUsername = created.username || username;
  }
  user.pteroUserId = created.id;
  user.pteroPasswordEnc = encryptSecret(password, user.id);
  user.pteroClientKeyEnc = "";
  user.pteroClientKeyId = "";
  setClientKeyState(user, "creating", "", "Sedang membuat client key pribadi otomatis.");
  await saveDb();
  await refreshClientKey(user, password);
  await saveDb();
  await migrateServers(user);
  return user.pteroUserId;
}
function clientKeyFor(owner) {
  if (owner && owner.role === "creator") return process.env.PTERO_CLIENT_KEY;
  if (owner && owner.pteroClientKeyEnc) return decryptSecret(owner.pteroClientKeyEnc, owner.id);
  return "";
}
function serverOwner(record) {
  return db.users.find((item) => item.id === record.userId) || null;
}
function isPanelAuthError(error) {
  return error && (error.status === 401 || error.status === 403 || /unauthenticated|unauthorized|forbidden/i.test(error.message || ""));
}
async function forceRegenerateClientKey(owner) {
  if (!owner || owner.role === "creator") return "";
  const password = decryptSecret(owner.pteroPasswordEnc, owner.id);
  if (!password) return "";
  const oldEnc = owner.pteroClientKeyEnc;
  const oldId = owner.pteroClientKeyId;
  owner.pteroClientKeyEnc = "";
  owner.pteroClientKeyId = "";
  const made = await refreshClientKey(owner, password);
  if (!made && oldEnc) {
    owner.pteroClientKeyEnc = oldEnc;
    owner.pteroClientKeyId = oldId;
  }
  await saveDb();
  return clientKeyFor(owner);
}
async function clientRequest(record, pathname, options = {}) {
  const owner = serverOwner(record);
  if (options.key) return pteroRequest("client", pathname, options);
  if (owner && owner.role !== "creator" && !clientKeyFor(owner)) {
    try { await ensurePteroUser(owner); } catch (error) { console.error("[PANEL] Client key owner " + record.identifier + " belum siap: " + error.message); }
  } else if (owner) await migrateServers(owner);
  const attempts = [];
  const memberKey = clientKeyFor(owner);
  if (memberKey) attempts.push({ source: owner.role === "creator" ? "creator" : "user", key: memberKey });
  const adminKey = String(process.env.PTERO_CLIENT_KEY || "");
  if (adminKey && adminKey !== memberKey) attempts.push({ source: "fallback-owner", key: adminKey });
  if (!attempts.length) throw new Error("Client key panel belum tersedia.");
  let lastError = null;
  for (let index = 0; index < attempts.length; index++) {
    try {
      return await pteroRequest("client", pathname, { ...options, key: attempts[index].key });
    } catch (error) {
      lastError = error;
      if (attempts[index].source === "user" && isPanelAuthError(error)) {
        try {
          const fresh = await forceRegenerateClientKey(owner);
          if (fresh) return await pteroRequest("client", pathname, { ...options, key: fresh });
        } catch (regenError) {
          console.error("[PANEL] Regenerasi client key owner " + record.identifier + " gagal: " + regenError.message);
          lastError = regenError;
        }
      }
      if (index + 1 < attempts.length) console.error("[PANEL] Client request " + record.identifier + " key " + attempts[index].source + " gagal, pakai fallback: " + error.message);
    }
  }
  throw lastError || new Error("Client key panel belum tersedia.");
}
async function clientFetch(record, pathname, options = {}) {
  const owner = serverOwner(record);
  if (owner && owner.role !== "creator" && !clientKeyFor(owner)) {
    try { await ensurePteroUser(owner); } catch (error) { console.error("[PANEL] Client key owner " + record.identifier + " belum siap: " + error.message); }
  }
  const attempts = [];
  const memberKey = clientKeyFor(owner);
  if (memberKey) attempts.push(memberKey);
  const adminKey = String(process.env.PTERO_CLIENT_KEY || "");
  if (adminKey && adminKey !== memberKey) attempts.push(adminKey);
  if (!attempts.length) throw new Error("Client key panel belum tersedia.");
  let response = null;
  for (let index = 0; index < attempts.length; index++) {
    response = await fetch(pteroBase() + pathname, { ...options, headers: { ...(options.headers || {}), Authorization: "Bearer " + attempts[index] }, signal: AbortSignal.timeout(30000) }).catch(() => { throw new Error("Pterodactyl tidak merespons, coba lagi yaa."); });
    if (response.ok || index + 1 >= attempts.length) return response;
    if (response.status !== 401 && response.status !== 403) return response;
    await response.text().catch(() => "");
  }
  return response;
}
async function eggDockerImages(server) {
  const runtime = RUNTIMES[server.runtime] || RUNTIMES.node;
  const nestId = Number(process.env.PTERO_NEST_ID || 5);
  let images = [];
  try {
    const egg = await pteroRequest("application", `/api/application/nests/${nestId}/eggs/${runtime.egg()}`);
    const raw = egg.attributes?.docker_images || {};
    if (Array.isArray(raw)) images = raw.map((image) => ({ label: String(image), image: String(image) }));
    else images = Object.entries(raw).map(([label, image]) => ({ label: String(label), image: String(image) }));
    if (!images.length && egg.attributes?.docker_image) images = [{ label: egg.attributes.docker_image, image: egg.attributes.docker_image }];
  } catch (error) {
    console.error("[STARTUP] Egg docker images gagal: " + error.message);
  }
  if (!images.length) {
    const fallback = {
      node: [14, 16, 18, 20, 21, 22, 24].map((v) => "ghcr.io/parkervcp/yolks:nodejs_" + v),
      python: ["3.8", "3.9", "3.10", "3.11", "3.12"].map((v) => "ghcr.io/parkervcp/yolks:python_" + v),
      golang: ["1.19", "1.20", "1.21", "1.22"].map((v) => "ghcr.io/parkervcp/yolks:golang_" + v)
    };
    images = (fallback[runtime.id] || fallback.node).map((image) => ({ label: image, image }));
  }
  return images.filter((item, index, list) => item.image && list.findIndex((x) => x.image === item.image) === index).slice(0, 30);
}
function allocationHost(value) {
  const host = String(value || "").trim();
  if (!host || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":")) return "ReyCodeDGTL";
  return host;
}
function allocationAddress(attr) {
  const port = attr?.port || attr?.allocationPort || null;
  return port ? allocationHost(attr?.ip_alias || attr?.alias || attr?.host) + ":" + port : null;
}
function publicAllocation(attr) {
  return { id: attr?.id, address: allocationAddress(attr), port: attr?.port || null, is_default: Boolean(attr?.is_default), notes: attr?.notes || "" };
}
async function createPteroServer(user, pack, runtime, serverName) {
  const eggId = runtime.egg();
  const nestId = Number(process.env.PTERO_NEST_ID || 5);
  const egg = await pteroRequest("application", `/api/application/nests/${nestId}/eggs/${eggId}?include=variables`);
  const attr = egg.attributes || {};
  const environment = {};
  for (const item of attr.relationships?.variables?.data || []) {
    environment[item.attributes.env_variable] = item.attributes.default_value ?? "";
  }
  if ("CMD_RUN" in environment) environment.CMD_RUN = environment.CMD_RUN || (runtime.id === "python" ? "python main.py" : runtime.id === "golang" ? "./main" : "npm start");
  if ("AUTO_UPDATE" in environment) environment.AUTO_UPDATE = "0";
  if ("USER_UPLOAD" in environment) environment.USER_UPLOAD = "1";
  const result = await pteroRequest("application", "/api/application/servers", {
    method: "POST",
    body: {
      name: serverName,
      description: "ReyCode Cloud - " + user.email,
      user: await ensurePteroUser(user),
      egg: eggId,
      docker_image: attr.docker_image,
      startup: attr.startup,
      environment,
      limits: { memory: pack.ram, swap: 0, disk: pack.disk, io: 500, cpu: pack.cpu },
      feature_limits: { databases: 1, allocations: 1, backups: 1 },
      deploy: { locations: [Number(process.env.PTERO_LOCATION_ID || 1)], dedicated_ip: false, port_range: [] }
    }
  });
  const created = result.attributes || {};
  try {
    const detail = await pteroRequest("application", `/api/application/servers/${created.id}?include=allocations`);
    const allocations = detail.attributes?.relationships?.allocations?.data || [];
    const primary = allocations.find((item) => item.attributes?.is_default)?.attributes || allocations[0]?.attributes || null;
    created.allocationPort = primary?.port || null;
    created.allocationAddress = allocationAddress(primary);
  } catch {
    created.allocationPort = null;
    created.allocationAddress = null;
  }
  return created;
}
async function deletePteroServer(server) {
  if (!server.pteroId) return;
  try { await pteroRequest("application", `/api/application/servers/${server.pteroId}`, { method: "DELETE" }); }
  catch (error) { if (!/404|not found/i.test(error.message)) throw error; }
}
async function pteroPower(identifier, signal, pteroId) {
  if (signal === "stop" && pteroId) {
    await pteroRequest("application", "/api/application/servers/" + pteroId + "/suspend", { method: "POST" });
    return;
  }
  if (!identifier) return;
  await pteroRequest("client", `/api/client/servers/${identifier}/power`, { method: "POST", body: { signal } });
}
async function meldapayRequest(endpoint, params) {
  const apikey = String(process.env.MELDAPAY_APIKEY || "").trim();
  if (!apikey) throw new Error("MELDAPAY_APIKEY belum diisi di .env server ReyCode Cloud.");
  const query = new URLSearchParams({ apikey, ...params });
  const response = await fetch("https://meldapay.com/api" + endpoint + "?" + query.toString(), { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30000) }).catch(() => { throw new Error("MeldaPay tidak merespons, coba lagi yaa."); });
  const text = await response.text();
  if (text.length > 5242880) throw new Error("Respons Pterodactyl terlalu besar.");
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch { throw new Error("Respons MeldaPay tidak valid."); }
  if (!response.ok || json.error) throw new Error(json.error || json.message || ("MeldaPay HTTP " + response.status));
  return json.data && typeof json.data === "object" ? { ...json, ...json.data } : json;
}

const nokosCache = new Map();
const nokosLocks = new Map();
function nokosApiKey() {
  return String(process.env.NOKOS_APIKEY || process.env.MELDAPAY_APIKEY || "").trim();
}
async function nokosRequest(endpoint, params = {}) {
  const apikey = nokosApiKey();
  if (!apikey) throw httpError(503, "Nokos belum aktif, apikey MeldaPay belum diisi di .env server ReyCode Cloud.");
  const query = new URLSearchParams({ apikey, ...params });
  const response = await fetch("https://nokos.meldapay.com/api/v1" + endpoint + "?" + query.toString(), { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(25000) }).catch(() => { throw httpError(502, "Provider Nokos tidak merespons, coba lagi yaa."); });
  const text = await response.text();
  if (text.length > 5242880) throw httpError(502, "Respons provider Nokos terlalu besar.");
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch { throw httpError(502, "Respons provider Nokos tidak valid."); }
  if (!response.ok || json.success === false) throw httpError(502, String(json.error || json.message || ("Provider Nokos HTTP " + response.status)).slice(0, 300));
  return json;
}
async function nokosCatalog(kind) {
  const cached = nokosCache.get(kind);
  if (cached && Date.now() - cached.at < 600000) return cached.data;
  const result = await nokosRequest("/" + kind);
  const data = Array.isArray(result.data) ? result.data : [];
  nokosCache.set(kind, { at: Date.now(), data });
  return data;
}
function nokosClean(value) {
  const clean = String(value || "").trim();
  return /^[A-Za-z0-9_:-]{1,40}$/.test(clean) ? clean : "";
}
async function nokosPrices(service, country) {
  const result = await nokosRequest("/prices", { service, country });
  const seen = new Set();
  const rows = [];
  for (const item of Array.isArray(result.data) ? result.data : []) {
    const provider = String(item.provider ?? "");
    if (!provider || seen.has(provider)) continue;
    seen.add(provider);
    const cost = Math.round(Number(item.price));
    if (!Number.isFinite(cost) || cost <= 0) continue;
    const rate = Number(item.success_rate);
    if (!Number.isFinite(rate) || rate < 10 || rate > 25) continue;
    const rawName = String(item.name || item.provider_name || item.providerName || item.label || item.server_name || "").trim().slice(0, 60);
    const parts = provider.split(":");
    const name = rawName || (parts.length === 2 ? "Provider " + parts[1] + " (Server " + parts[0] + ")" : "Provider " + provider);
    rows.push({ provider, name, server: item.server || "", cost, price: cost + NOKOS_MARKUP, stock: Number(item.stock) || 0, successRate: rate, needsOperator: Boolean(item.needs_operator) });
  }
  rows.sort((a, b) => a.price - b.price);
  return rows;
}
function publicNokosOrder(order) {
  return { id: order.id, service: order.service, serviceName: order.serviceName || order.service, country: order.country, countryName: order.countryName || order.country, provider: order.provider, providerName: order.providerName || "", price: order.price, phone: order.phone || "", status: order.status, otp: order.otp || "", refunded: Boolean(order.refunded), createdAt: order.createdAt, updatedAt: order.updatedAt || order.createdAt };
}
function ownNokosOrders(user) {
  if (!Array.isArray(db.nokosOrders)) db.nokosOrders = [];
  return db.nokosOrders.filter((item) => item.userId === user.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
function withNokosLock(key, fn) {
  const prev = nokosLocks.get(key) || Promise.resolve();
  const run = prev.catch(() => {}).then(fn);
  const tail = run.catch(() => {});
  nokosLocks.set(key, tail);
  tail.finally(() => { if (nokosLocks.get(key) === tail) nokosLocks.delete(key); });
  return run;
}
function refundNokosOrder(order, reason) {
  if (!order || order.refunded || !(Number(order.price) > 0)) return 0;
  const owner = db.users.find((item) => item.id === order.userId);
  if (!owner) return 0;
  order.refunded = true;
  owner.balance += Number(order.price);
  addTransaction(owner, Number(order.price), "nokos-refund", reason, order.id);
  return Number(order.price);
}
const NOKOS_DEAD = ["refunded", "expired", "cancelled", "canceled", "failed"];
async function refreshNokosOrder(order) {
  const status = String(order.status || "").toLowerCase();
  if (order.otp || status === "completed" || status === "success" || (NOKOS_DEAD.includes(status) && order.refunded)) return 0;
  const result = await nokosRequest("/order/status", { id: order.id });
  const data = result.data && typeof result.data === "object" ? result.data : {};
  if (data.status) order.status = String(data.status);
  if (data.phone) order.phone = String(data.phone);
  if (data.otp) order.otp = String(data.otp);
  order.updatedAt = nowIso();
  let refunded = 0;
  if (NOKOS_DEAD.includes(String(order.status).toLowerCase()) && !order.otp) refunded = refundNokosOrder(order, "Refund Nokos " + (order.serviceName || order.service) + " (" + order.status + ")");
  await saveDb();
  return refunded;
}

async function stopServerRecord(server, status) {
  server.status = status;
  server.updatedAt = nowIso();
  if (!server.identifier) return;
  try {
    await pteroPower(server.identifier, "stop", server.pteroId); server.suspended = true;
    server.stopPending = false;
  } catch {
    server.stopPending = true;
  }
}
let billingRunning = false;
async function runBilling() {
  if (billingRunning) return;
  billingRunning = true;
  try { return await runBillingOnce(); } finally { billingRunning = false; }
}
async function runBillingOnce() {
  const now = Date.now();
  let changed = false;
  for (const server of [...db.servers]) {
    if (server.status === "expired" && (server.stopPending || !server.suspended)) {
      await stopServerRecord(server, "expired");
      changed = true;
    }
    if (server.status === "expired" && server.graceUntil && Date.parse(server.graceUntil) <= now) {
      try {
        await deletePteroServer(server);
        db.servers = db.servers.filter((item) => item.id !== server.id);
      } catch (error) {
        if (/404|not found/i.test(error.message)) db.servers = db.servers.filter((item) => item.id !== server.id);
      }
      changed = true;
      continue;
    }
    if (server.status !== "active") continue;
    const user = db.users.find((item) => item.id === server.userId);
    if (!user) continue;
    if (server.billing === "hourly") {
      while (server.nextChargeAt && Date.parse(server.nextChargeAt) <= now && server.status === "active") {
        if (server.autoCharge === false) {
          server.expiresAt = server.nextChargeAt;
          server.graceUntil = new Date(Date.parse(server.nextChargeAt) + 86400000).toISOString();
          await stopServerRecord(server, "expired");
          changed = true;
          break;
        }
        const price = serverPackage(server).hourly || 0;
        if (user.balance < price) {
          server.expiresAt = nowIso();
          server.graceUntil = new Date(now + 86400000).toISOString();
          await stopServerRecord(server, "expired");
          changed = true;
          break;
        }
        user.balance -= price;
        addTransaction(user, -price, "hourly", "Per jam " + server.name, server.id);
        server.nextChargeAt = new Date(Date.parse(server.nextChargeAt) + 3600000).toISOString();
        server.expiresAt = server.nextChargeAt;
        changed = true;
      }
    } else if (server.expiresAt && Date.parse(server.expiresAt) <= now) {
      server.graceUntil = new Date(Date.parse(server.expiresAt) + 3 * 86400000).toISOString();
      await stopServerRecord(server, "expired");
      changed = true;
    }
  }
  if (changed) await saveDb();
}
setInterval(() => runBilling().catch((error) => console.error("[BILLING]", error.message)), 60000);
setInterval(async () => {
  for (const order of db.orders.filter((item) => item.status === "pending" && Date.now() - Date.parse(item.createdAt) < 86400000).slice(0, 20)) {
    await refreshOrder(order).catch(() => {});
  }
}, 60000);

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "X-Frame-Options": "DENY", "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'" });
  res.end(body);
}
function ok(res, data = {}) {
  sendJson(res, 200, { status: true, creator: "ReyCode", result: data });
}
function fail(res, status, message) {
  sendJson(res, status, { status: false, creator: "ReyCode", message });
}
function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}
const rateBuckets = new Map();
function rateLimit(req, key, limit, windowMs) {
  const remote = String(req.socket.remoteAddress || "");
  const trustedProxy = /^(127\.|::1|::ffff:127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(remote);
  const ip = trustedProxy ? String(req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"] || remote || "unknown").split(",")[0].trim() : (remote || "unknown");
  const bucketKey = key + ":" + ip;
  const now = Date.now();
  const bucket = (rateBuckets.get(bucketKey) || []).filter((time) => now - time < windowMs);
  if (bucket.length >= limit) throw httpError(429, "Terlalu banyak percobaan, tunggu sebentar yaa.");
  bucket.push(now);
  rateBuckets.set(bucketKey, bucket);
  if (rateBuckets.size > 5000) for (const [k, v] of rateBuckets) if (!v.length || now - v[v.length - 1] > 3600000) rateBuckets.delete(k);
}
function readBody(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    req.on("data", (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > limit) {
        done = true;
        reject(httpError(413, "Data terlalu besar."));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on("end", () => {
      if (done) return;
      const text = Buffer.concat(chunks).toString("utf8");
      if (!text) return resolve({});
      try { const parsed = JSON.parse(text); resolve(parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {}); } catch { reject(httpError(400, "JSON tidak valid.")); }
    });
    req.on("error", (error) => { if (!done) reject(error); });
  });
}
function readRaw(req, limit = 26 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    req.on("data", (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > limit) {
        done = true;
        reject(httpError(413, "File maksimal 25MB."));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on("end", () => { if (!done) resolve(Buffer.concat(chunks)); });
    req.on("error", (error) => { if (!done) reject(error); });
  });
}
function cookies(req) {
  const result = {};
  for (const part of String(req.headers.cookie || "").split(";")) {
    const index = part.indexOf("=");
    if (index > 0) { try { result[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim()); } catch {} }
  }
  return result;
}
function sessionUser(req) {
  const token = cookies(req).rc_session || String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const session = db.sessions.find((item) => item.tokenHash === tokenHash(token) && Date.parse(item.expiresAt) > Date.now());
  if (!session) return null;
  return db.users.find((item) => item.id === session.userId) || null;
}
function isSecureRequest(req) {
  return String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https" || String(req.headers.host || "").split(":")[0] === BASEURL;
}
function cookieFlags(req, maxAge) {
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isSecureRequest(req) ? "; Secure" : ""}`;
}
function createSession(req, res, user) {
  const token = crypto.randomBytes(32).toString("hex");
  db.sessions = db.sessions.filter((item) => Date.parse(item.expiresAt) > Date.now());
  db.sessions.push({ id: id("ses_"), userId: user.id, tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(), createdAt: nowIso() });
  res.setHeader("Set-Cookie", `rc_session=${token}; ${cookieFlags(req, 30 * 86400)}`);
  return token;
}
function requireUser(req, res) {
  const user = sessionUser(req);
  if (user && ensureCreatorRole(user)) saveDb().catch(() => {});
  if (!user) fail(res, 401, "Login dulu yaa.");
  return user;
}
function publicServer(server) {
  const pack = serverPackage(server);
  return { id: server.id, userId: server.userId, name: server.name, packageId: server.packageId, packageName: pack.name || server.packageId, runtime: server.runtime, billing: server.billing, identifier: server.identifier, allocationPort: server.allocationPort || null, allocationAddress: server.allocationAddress || allocationAddress({ port: server.allocationPort }), status: server.status, createdAt: server.createdAt, expiresAt: server.expiresAt, nextChargeAt: server.nextChargeAt, graceUntil: server.graceUntil, ram: pack.ram, cpu: pack.cpu, disk: pack.disk, monthly: pack.monthly, hourly: pack.hourly, daily: (pack.hourly || 0) * 24, autoCharge: server.autoCharge !== false };
}
function ownServer(user, serverId) {
  return db.servers.find((item) => item.id === serverId && (item.userId === user.id || user.role === "creator"));
}
const orderRefreshes = new Map();
async function refreshOrder(order) {
  if (!order || order.appliedAt) return order;
  if (orderRefreshes.has(order.id)) return orderRefreshes.get(order.id);
  const task = refreshOrderOnce(order).finally(() => orderRefreshes.delete(order.id));
  orderRefreshes.set(order.id, task);
  return task;
}
const orderCache = new Map();
async function refreshOrderOnce(order) {
  const cached = orderCache.get(order.id);
  if (cached && Date.now() - cached < 3000 && !order.appliedAt) return order;
  orderCache.set(order.id, Date.now());
  const before = JSON.stringify([order.status, order.total, order.fee, order.expiredAt, order.appliedAt]);
  const data = await meldapayRequest("/invoice/status", { invoice_id: order.invoiceId });
  if (data.invoice_id && String(data.invoice_id) !== String(order.invoiceId)) throw new Error("Invoice pembayaran tidak cocok.");
  const rawStatus = String(data.status || data.payment_status || order.status || "pending").toLowerCase();
  order.status = ["paid", "success", "settlement", "completed"].includes(rawStatus) ? "paid" : rawStatus;
  if (data.total) order.total = Number(data.total);
  if (data.fee !== undefined) order.fee = Number(data.fee || 0);
  if (data.expired_at) order.expiredAt = data.expired_at;
  const paidAmount = Number(data.paid_amount || data.amount_paid || data.total_paid || 0);
  if (order.status === "paid" && paidAmount && paidAmount < order.amount) order.status = "pending";
  if (order.status === "paid" && !order.appliedAt) {
    const user = db.users.find((item) => item.id === order.userId);
    if (!user) throw new Error("User order tidak ditemukan.");
    user.balance += order.amount;
    addTransaction(user, order.amount, "topup", "Topup saldo QRIS", order.id);
    order.appliedAt = nowIso();
    order.paidAt = order.paidAt || nowIso();
  }
  if (JSON.stringify([order.status, order.total, order.fee, order.expiredAt, order.appliedAt]) !== before) await saveDb();
  return order;
}
function parseMultipart(buffer, contentType) {
  const boundary = String(contentType || "").match(/boundary="?([^";]+)"?/)?.[1];
  if (!boundary) throw new Error("Upload tidak valid.");
  const marker = Buffer.from("--" + boundary);
  const parts = [];
  let start = buffer.indexOf(marker);
  while (start >= 0) {
    const headerStart = start + marker.length + 2;
    const headerEnd = buffer.indexOf("\r\n\r\n", headerStart);
    if (headerEnd < 0) break;
    const header = buffer.subarray(headerStart, headerEnd).toString("utf8");
    const next = buffer.indexOf(marker, headerEnd + 4);
    if (next < 0) break;
    const body = buffer.subarray(headerEnd + 4, next - 2);
    const name = header.match(/name="([^"]+)"/)?.[1] || "";
    const filename = header.match(/filename="([^"]*)"/)?.[1] || "";
    parts.push({ name, filename, body });
    start = next;
    if (buffer.subarray(start + marker.length, start + marker.length + 2).toString() === "--") break;
  }
  return parts;
}


function googleRedirectUri() {
  return String(process.env.GOOGLE_REDIRECT_URI || `https://${BASEURL}/auth/google/callback`).trim();
}
function safeNextPath(value) {
  const next = String(value || "");
  return /^\/(dashboard|beli|topup|panelserver(?:\/[A-Za-z0-9_-]+)?|saldo|profile|downloader)$/.test(next) ? next : "/dashboard";
}
function redirectHome(res, query, next = "/dashboard") {
  res.writeHead(302, { Location: safeNextPath(next) + "?" + query, "Cache-Control": "no-store" });
  res.end();
}
const oauthStateMemory = new Map();
async function handleGoogleAuth(req, res, url) {
  rateLimit(req, "google", 30, 900000);
  const clientId = String(process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = String(process.env.GOOGLE_CLIENT_SECRET || "").trim();
  if (url.pathname === "/auth/google" && req.method === "GET") {
    if (!clientId || !clientSecret) return redirectHome(res, "authError=" + encodeURIComponent("Login Google belum dikonfigurasi owner."), safeNextPath(url.searchParams.get("next")));
    const state = crypto.randomBytes(32).toString("hex");
    for (const [k, v] of oauthStateMemory) if ((v?.expiresAt || v) <= Date.now()) oauthStateMemory.delete(k);
    oauthStateMemory.set(tokenHash(state), { expiresAt: Date.now() + 10 * 60000, next: safeNextPath(url.searchParams.get("next")) });
    res.setHeader("Set-Cookie", `rc_oauth_state=${state}; ${cookieFlags(req, 600)}`);
    const params = new URLSearchParams({ client_id: clientId, redirect_uri: googleRedirectUri(), response_type: "code", scope: "openid email profile", state, prompt: "select_account" });
    res.writeHead(302, { Location: "https://accounts.google.com/o/oauth2/v2/auth?" + params.toString(), "Cache-Control": "no-store" });
    return res.end();
  }
  if (url.pathname === "/auth/google/callback" && req.method === "GET") {
    const clearState = `rc_oauth_state=; ${cookieFlags(req, 0)}`;
    try {
      if (!clientId || !clientSecret) throw new Error("Login Google belum dikonfigurasi owner.");
      if (url.searchParams.get("error")) throw new Error("Login Google dibatalkan.");
      const code = String(url.searchParams.get("code") || "");
      const state = String(url.searchParams.get("state") || "");
      const cookieState = String(cookies(req).rc_oauth_state || "");
      const stateData = oauthStateMemory.get(tokenHash(state));
      const stateRecord = (stateData?.expiresAt || stateData) > Date.now();
      const nextPath = safeNextPath(stateData?.next);
      oauthStateMemory.delete(tokenHash(state));
      if (!code || !state || state !== cookieState || !stateRecord) throw new Error("Sesi login Google tidak valid, coba lagi yaa.");
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: googleRedirectUri(), grant_type: "authorization_code" }), signal: AbortSignal.timeout(20000)
      });
      const tokenJson = await tokenResponse.json().catch(() => ({}));
      if (!tokenResponse.ok || !tokenJson.access_token) throw new Error("Google menolak kode login, coba lagi yaa.");
      const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: "Bearer " + tokenJson.access_token, Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
      const profile = await profileResponse.json().catch(() => ({}));
      const email = String(profile.email || "").trim().toLowerCase();
      const googleSub = String(profile.sub || "");
      if (!profileResponse.ok || !googleSub || !email || !(profile.email_verified === true || profile.email_verified === "true")) throw new Error("Email Google belum terverifikasi.");
      let user = db.users.find((item) => item.googleSub === googleSub);
      const emailUser = db.users.find((item) => item.email === email);
      if (!user && emailUser && emailUser.passwordHash && email !== creatorEmail()) {
        const current = sessionUser(req);
        if (!current || current.id !== emailUser.id) throw new Error("Email ini sudah terdaftar pakai password. Login email dulu, lalu hubungkan Google dari sesi yang sama yaa.");
        user = emailUser;
      } else if (!user) user = emailUser;
      if (!user) {
        user = { id: id("usr_"), name: String(profile.name || email.split("@")[0]).slice(0, 60), email, passwordHash: "", googleSub, emailVerified: true, avatar: /^https:\/\//.test(String(profile.picture || "")) ? String(profile.picture) : "", role: email === creatorEmail() ? "creator" : "member", balance: 0, trialUsed: email === creatorEmail(), createdAt: nowIso() };
        db.users.push(user);
      } else {
        if (user.googleSub && user.googleSub !== googleSub) throw new Error("Akun ini sudah terhubung ke Google lain.");
        user.googleSub = googleSub;
        user.emailVerified = true;
        user.googleAvatar = /^https:\/\//.test(String(profile.picture || "")) ? String(profile.picture) : (user.googleAvatar || ""); if (!String(user.avatar || "").startsWith("data:image/")) user.avatar = user.googleAvatar || user.avatar || "";
        const currentSession = sessionUser(req);
        if (currentSession && currentSession.id === user.id) {
          const keep = cookies(req).rc_session;
          db.sessions = db.sessions.filter((item) => item.userId !== user.id || item.tokenHash === tokenHash(keep || ""));
        }
        if (!user.name) user.name = String(profile.name || email.split("@")[0]).slice(0, 60);
        if (email === creatorEmail()) user.role = "creator";
      }
      createSession(req, res, user);
      const sessionCookie = res.getHeader("Set-Cookie");
      res.setHeader("Set-Cookie", [sessionCookie, clearState]);
      await saveDb();
      if (user.role !== "creator") setTimeout(() => ensurePteroUser(user).catch((error) => console.error("[PANEL] Auto client key setelah Google gagal: " + error.message)), 250);
      return redirectHome(res, "login=google", nextPath);
    } catch (error) {
      await saveDb().catch(() => {});
      res.setHeader("Set-Cookie", clearState);
      return redirectHome(res, "authError=" + encodeURIComponent(error.message || "Login Google gagal."));
    }
  }
  return fail(res, 404, "Endpoint tidak ditemukan.");
}

function safePanelPath(value, fallback = "/") {
  const raw = String(value || fallback).slice(0, 500);
  if (raw.split("/").includes("..") || raw.includes("\0")) throw httpError(400, "Path file tidak valid.");
  return raw.startsWith("/") ? raw : "/" + raw;
}

function userDownloads(user) {
  return (db.downloads || []).filter((item) => item.userId === user.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
function publicDownload(item) {
  const { userId, ...rest } = item;
  return rest;
}
function cleanText(value, max = 300) {
  return String(value || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
function cleanUrl(value) {
  try {
    const parsed = new URL(String(value || ""));
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.toString() : "";
  } catch { return ""; }
}
function durationText(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  if (!total) return "";
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), sec = total % 60;
  return h ? h + ":" + String(m).padStart(2, "0") + ":" + String(sec).padStart(2, "0") : m + ":" + String(sec).padStart(2, "0");
}
async function reycodeApi(pathname, params = {}, timeout = 60000) {
  const key = String(process.env.REYCODE_API_KEY || "").trim();
  if (!key) throw httpError(503, "Downloader belum aktif. Owner isi REYCODE_API_KEY di panel .env ReyCode Cloud lalu restart yaa.");
  const configuredBase = String(process.env.REYCODE_API_URL || "").trim().replace(/\/$/, "");
  const bases = [...new Set([configuredBase, "http://127.0.0.1:2006", "https://restapi.reycode.loc.cc"].filter(Boolean))];
  const query = new URLSearchParams(params).toString();
  let lastError = null;
  for (const base of bases) {
    let response;
    try {
      response = await fetch(base + pathname + (query ? "?" + query : ""), { headers: { "x-api-key": key, Accept: "application/json", "User-Agent": "ReyCodeCloud/1.8" }, signal: AbortSignal.timeout(timeout) });
    } catch (error) {
      lastError = error;
      continue;
    }
    const text = await response.text().catch(() => "");
    let json = null;
    try { json = JSON.parse(text); } catch {}
    if (!response.ok || !json || json.status === false) {
      const message = cleanText(json?.message || json?.error || "", 300);
      if (response.status === 401 || response.status === 403) throw httpError(503, "API key Downloader belum valid. Owner cek REYCODE_API_KEY di panel .env yaa.");
      if (response.status === 429) throw httpError(429, message || "Kuota REST API lagi habis, coba lagi nanti yaa.");
      throw httpError(response.status >= 400 && response.status < 500 ? response.status : 502, message || "REST API ReyCode lagi tidak bisa dihubungi, coba lagi sebentar lagi.");
    }
    return json.result ?? json.data ?? json;
  }
  console.error("[DOWNLOADER] REST API gagal dihubungi: " + (lastError?.message || "network"));
  throw httpError(502, "REST API ReyCode lagi tidak bisa dihubungi, coba lagi sebentar lagi.");
}
function validateDownloadInput(platform, input) {
  const value = cleanText(input, 1000);
  if (!value) throw httpError(400, "Tempel link dulu yaa.");
  if (platform === "spotify" && !/^https?:\/\//i.test(value)) return value;
  let parsed;
  try { parsed = new URL(value); } catch { throw httpError(400, "Link-nya tidak valid yaa."); }
  if (!["http:", "https:"].includes(parsed.protocol)) throw httpError(400, "Link harus http atau https yaa.");
  const host = parsed.hostname.toLowerCase();
  const rules = {
    tiktok: host === "tiktok.com" || host.endsWith(".tiktok.com"),
    instagram: host === "instagram.com" || host.endsWith(".instagram.com") || host === "instagr.am",
    youtube: host === "youtu.be" || host === "youtube.com" || host.endsWith(".youtube.com"),
    spotify: host === "open.spotify.com"
  };
  if (!rules[platform]) throw httpError(400, "Link ini bukan link " + platform + " yaa.");
  return parsed.toString();
}
async function downloadMedia(platform, input, format) {
  const sourceUrl = validateDownloadInput(platform, input);
  let result = { platform, title: "", author: "", username: "", avatar: "", thumbnail: "", duration: 0, durationText: "", stats: {}, videoUrl: "", audioUrl: "", imageUrls: [], sourceUrl, note: "" };
  if (platform === "tiktok") {
    const data = await reycodeApi("/download/tiktok", { url: sourceUrl }, 60000);
    result = { ...result, title: cleanText(data.title || data.music?.title || "Video TikTok"), author: cleanText(data.author || data.username), username: cleanText(data.username, 80), avatar: cleanUrl(data.avatar), thumbnail: cleanUrl(data.cover), duration: Number(data.duration) || 0, stats: data.stats || {}, videoUrl: cleanUrl(data.video?.fhd || data.video?.hd || data.video?.sd), audioUrl: cleanUrl(data.audio), imageUrls: (data.images || []).map(cleanUrl).filter(Boolean).slice(0, 20) };
  } else if (platform === "instagram") {
    const data = await reycodeApi("/download/instagram", { url: sourceUrl }, 60000);
    const media = Array.isArray(data.media) ? data.media : [];
    result = { ...result, title: cleanText(data.caption || "Media Instagram"), author: cleanText(data.author || data.username), username: cleanText(data.username, 80), avatar: cleanUrl(data.avatar), thumbnail: cleanUrl(data.thumbnail || media[0]?.thumbnail || data.images?.[0]), duration: Number(data.duration) || 0, stats: data.stats || {}, videoUrl: cleanUrl(data.video || media.find((item) => item.type === "video")?.url), imageUrls: [...(data.images || []), ...media.filter((item) => item.type === "image").map((item) => item.url)].map(cleanUrl).filter(Boolean).slice(0, 20) };
    result.imageUrls = [...new Set(result.imageUrls)];
  } else if (platform === "youtube") {
    const jobs = [];
    if (format !== "audio") jobs.push(["video", reycodeApi("/download/ytdownload", { url: sourceUrl, quality: "720" }, 120000)]);
    if (format !== "video") jobs.push(["audio", reycodeApi("/download/ytmusik", { url: sourceUrl }, 120000)]);
    const settled = await Promise.allSettled(jobs.map((job) => job[1]));
    let firstError = null;
    settled.forEach((item, index) => {
      if (item.status === "rejected") { firstError = firstError || item.reason; return; }
      const data = item.value;
      result.title = result.title || cleanText(data.title || "Video YouTube");
      result.author = result.author || cleanText(data.channel);
      result.thumbnail = result.thumbnail || cleanUrl(data.thumbnail);
      result.duration = result.duration || Number(data.duration) || 0;
      result.durationText = result.durationText || cleanText(data.durationText, 30);
      if (jobs[index][0] === "video") result.videoUrl = cleanUrl(data.video || data.downloadUrl);
      else result.audioUrl = cleanUrl(data.audio || data.downloadUrl);
      result.size = Number(data.size) || result.size || 0;
    });
    if (!result.videoUrl && !result.audioUrl) throw firstError || httpError(502, "Video YouTube tidak bisa diunduh, coba link lain yaa.");
    if (firstError) result.note = "Satu format gagal dibuat, format yang berhasil tetap bisa diunduh.";
  } else if (platform === "spotify") {
    const data = await reycodeApi("/search/spotify", { query: sourceUrl, limit: "1" }, 60000);
    const track = Array.isArray(data.results) ? data.results[0] : data;
    if (!track?.title) throw httpError(404, "Lagu Spotify tidak ditemukan.");
    const artist = cleanText(track.artist || String(track.description || "").split("·")[0].replace(/^Song\s*/i, ""));
    result = { ...result, title: cleanText(track.title), author: artist, thumbnail: cleanUrl(track.thumbnail), audioUrl: cleanUrl(track.previewAudio), sourceUrl: cleanUrl(track.url || track.spotifySearch || sourceUrl) || sourceUrl };
    try {
      const detail = await reycodeApi("/search/auralys", { mode: "detail", query: (artist ? artist + " - " : "") + result.title }, 60000);
      const audio = detail.audio?.url || detail.formats?.find((item) => item.url)?.url;
      if (audio) result.audioUrl = cleanUrl(audio);
      result.duration = Number(detail.durationSeconds) || 0;
      if (!result.thumbnail) result.thumbnail = cleanUrl(detail.thumbnail);
    } catch {}
    if (!result.audioUrl) result.note = "Audio penuh lagi tidak tersedia dari upstream, buka link Spotify-nya yaa.";
    else if (track.previewAudio && result.audioUrl === cleanUrl(track.previewAudio)) result.note = "Yang tersedia preview audio dari Spotify.";
  }
  result.durationText = result.durationText || durationText(result.duration);
  if (!result.videoUrl && !result.audioUrl && !result.imageUrls.length) throw httpError(502, "Media tidak ditemukan atau akun privat, coba link publik lain yaa.");
  return result;
}

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) { const p = ip.split(".").map(Number); return p[0] === 10 || p[0] === 127 || p[0] === 0 || (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127) || p[0] >= 224; }
  const v = String(ip).toLowerCase();
  return v === "::1" || v.startsWith("fe80:") || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("::ffff:127.") || v.startsWith("::ffff:10.") || v.startsWith("::ffff:192.168.");
}
async function assertPublicMediaUrl(value) {
  let parsed;
  try { parsed = new URL(String(value || "")); } catch { throw httpError(404, "Media tidak ditemukan."); }
  if (!["http:", "https:"].includes(parsed.protocol)) throw httpError(404, "Media tidak ditemukan.");
  const host = parsed.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) throw httpError(403, "Media tidak bisa diproxy.");
  if (net.isIP(host)) { if (isPrivateIp(host)) throw httpError(403, "Media tidak bisa diproxy."); return parsed; }
  let records = [];
  try { records = await dns.lookup(host, { all: true }); } catch { throw httpError(502, "Media lagi tidak bisa dihubungi, coba lagi yaa."); }
  if (!records.length || records.some((r) => isPrivateIp(r.address))) throw httpError(403, "Media tidak bisa diproxy.");
  return parsed;
}
async function streamDownloadMedia(req, res, item, kind, index, attachment) {
  const source = kind === "video" ? item.videoUrl : kind === "audio" ? item.audioUrl : kind === "thumb" ? item.thumbnail : kind === "avatar" ? item.avatar : (item.imageUrls || [])[index];
  if (!source) return fail(res, 404, "Media tidak ditemukan.");
  const referers = { tiktok: "https://www.tiktok.com/", instagram: "https://www.instagram.com/", youtube: "https://www.youtube.com/", spotify: "https://open.spotify.com/" };
  let target = source;
  for (let hop = 0; hop <= 5; hop++) {
    const parsed = await assertPublicMediaUrl(target);
    const headers = { "User-Agent": "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36", Accept: kind === "video" ? "video/*,*/*;q=0.8" : kind === "audio" ? "audio/*,*/*;q=0.8" : "image/*,*/*;q=0.8", Referer: referers[item.platform] || "https://cloud.reycode.loc.cc/" };
    if (req.headers.range) headers.Range = req.headers.range;
    let upstream;
    try { upstream = await fetch(parsed, { method: req.method === "HEAD" ? "HEAD" : "GET", headers, redirect: "manual", signal: AbortSignal.timeout(30000) }); }
    catch { return fail(res, 502, "Preview media lagi gagal dimuat, tap tombol Video yaa."); }
    if ([301, 302, 303, 307, 308].includes(upstream.status)) {
      const loc = upstream.headers.get("location");
      try { await upstream.body?.cancel(); } catch {}
      if (!loc || hop === 5) return fail(res, 502, "Preview media lagi gagal dimuat, tap tombol Video yaa.");
      target = new URL(loc, parsed).toString();
      continue;
    }
    if (!upstream.ok && upstream.status !== 206) { try { await upstream.body?.cancel(); } catch {} return fail(res, 502, "Preview media lagi gagal dimuat, tap tombol Video yaa."); }
    const type = upstream.headers.get("content-type") || (kind === "video" ? "video/mp4" : kind === "audio" ? "audio/mpeg" : "image/jpeg");
    const ext = type.includes("webm") ? "webm" : type.includes("mpeg") || type.includes("mp3") ? "mp3" : type.includes("png") ? "png" : type.includes("webp") ? "webp" : kind === "video" ? "mp4" : kind === "audio" ? "mp3" : "jpg";
    const name = ("reycode-" + (item.platform || "media") + "-" + kind + (kind === "image" ? "-" + (index + 1) : "") + "." + ext).replace(/[^A-Za-z0-9._-]/g, "-");
    res.statusCode = upstream.status;
    res.setHeader("Content-Type", type);
    res.setHeader("Accept-Ranges", upstream.headers.get("accept-ranges") || "bytes");
    for (const h of ["content-length", "content-range", "etag", "last-modified"]) { const v = upstream.headers.get(h); if (v) res.setHeader(h, v); }
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("Content-Disposition", (attachment ? "attachment" : "inline") + "; filename=\"" + name + "\"");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method === "HEAD" || !upstream.body) return res.end();
    const stream = Readable.fromWeb(upstream.body);
    req.on("close", () => stream.destroy());
    stream.on("error", () => { if (!res.writableEnded) res.destroy(); });
    return stream.pipe(res);
  }
}

async function handleApi(req, res, url) {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && req.headers.origin) {
    try {
      const origin = new URL(req.headers.origin);
      const allowedHosts = new Set([BASEURL, String(req.headers.host || "").split(":")[0]]);
      if (!allowedHosts.has(origin.hostname)) return fail(res, 403, "Origin tidak valid.");
    } catch { return fail(res, 403, "Origin tidak valid."); }
  }
  if (url.pathname === "/status" && req.method === "GET") {
    return ok(res, { name: "ReyCode Cloud", version: VERSION, baseurl: BASEURL, configured: configured(), panelClientKeys: { ...panelKeyMigration }, packages: Object.values(PACKAGES), runtimes: Object.values(RUNTIMES).map(({ id, name }) => ({ id, name })), time: nowIso() });
  }
  if (url.pathname === "/api/auth/register" && req.method === "POST") {
    rateLimit(req, "register", 10, 3600000);
    const body = await readBody(req);
    const name = String(body.name || "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 60);
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10 || password.length > 128) return fail(res, 400, "Nama, email valid, dan password 10-128 karakter wajib diisi.");
    if (email === creatorEmail()) return fail(res, 403, "Email owner khusus, masuk pakai akun owner yaa.");
    if (db.users.some((item) => item.email === email)) return fail(res, 409, "Email sudah terdaftar, login aja yaa.");
    const user = { id: id("usr_"), name, email, passwordHash: hashPassword(password), role: "member", balance: 0, trialUsed: false, emailVerified: false, createdAt: nowIso() };
    db.users.push(user);
    createSession(req, res, user);
    await saveDb();
    return ok(res, { user: publicUser(user) });
  }
  if (url.pathname === "/api/auth/login" && req.method === "POST") {
    rateLimit(req, "login", 30, 900000);
    const body = await readBody(req);
    const email = String(body.email || "").trim().toLowerCase();
    const user = db.users.find((item) => item.email === email);
    const password = String(body.password || "").slice(0, 128);
    const valid = verifyPassword(password, user?.passwordHash || hashPassword("dummy-password-cloud"));
    if (!user || !user.passwordHash || !valid) return fail(res, 401, "Email atau password salah.");
    createSession(req, res, user);
    await saveDb();
    return ok(res, { user: publicUser(user) });
  }
  if (url.pathname === "/api/auth/logout" && req.method === "POST") {
    const token = cookies(req).rc_session;
    if (token) db.sessions = db.sessions.filter((item) => item.tokenHash !== tokenHash(token));
    res.setHeader("Set-Cookie", `rc_session=; ${cookieFlags(req, 0)}`);
    await saveDb();
    return ok(res, { loggedOut: true });
  }
  const user = requireUser(req, res);
  if (!user) return;
  if (url.pathname === "/api/me" && req.method === "GET") {
    return ok(res, {
      user: publicUser(user),
      configured: configured(),
      packages: Object.values(PACKAGES),
      runtimes: Object.values(RUNTIMES).map(({ id, name }) => ({ id, name })),
      servers: db.servers.filter((item) => item.userId === user.id).map(publicServer),
      transactions: db.transactions.filter((item) => item.userId === user.id).slice(-50).reverse(),
      orders: db.orders.filter((item) => item.userId === user.id).slice(-20).reverse(),
      notifications: userNotifications(user).slice(0, 100).map(publicNotification),
      unreadNotifications: userNotifications(user).filter((item) => !item.readAt).length,
      downloads: userDownloads(user).slice(0, 50).map(publicDownload),
      nokosOrders: ownNokosOrders(user).slice(0, 20).map(publicNokosOrder),
      nokosMarkup: NOKOS_MARKUP
    });
  }


  if (url.pathname === "/api/downloader" && req.method === "GET") {
    return ok(res, { configured: Boolean(String(process.env.REYCODE_API_KEY || "").trim()), downloads: userDownloads(user).slice(0, 50).map(publicDownload) });
  }
  if (url.pathname === "/api/downloader" && req.method === "POST") {
    rateLimit(req, "downloader:" + user.id, 20, 3600000);
    const body = await readBody(req, 16384);
    const platform = String(body.platform || "").toLowerCase();
    const format = ["all", "video", "audio"].includes(String(body.format || "all")) ? String(body.format || "all") : "all";
    if (!["tiktok", "instagram", "youtube", "spotify"].includes(platform)) return fail(res, 400, "Pilih platform dulu yaa.");
    const media = await downloadMedia(platform, body.url, format);
    const item = { id: id("dl_"), userId: user.id, ...media, format, createdAt: nowIso() };
    db.downloads = Array.isArray(db.downloads) ? db.downloads : [];
    db.downloads.push(item);
    const mine = userDownloads(user);
    if (mine.length > 100) {
      const keep = new Set(mine.slice(0, 100).map((entry) => entry.id));
      db.downloads = db.downloads.filter((entry) => entry.userId !== user.id || keep.has(entry.id));
    }
    if (db.downloads.length > 5000) db.downloads = db.downloads.slice(-5000);
    await saveDb();
    return ok(res, { download: publicDownload(item), downloads: userDownloads(user).slice(0, 50).map(publicDownload), configured: true });
  }

  const downloadStream = url.pathname.match(/^\/api\/downloader\/([A-Za-z0-9_-]+)\/stream$/);
  if (downloadStream && ["GET", "HEAD"].includes(req.method)) {
    const item = (db.downloads || []).find((entry) => entry.userId === user.id && entry.id === downloadStream[1]);
    if (!item) return fail(res, 404, "Riwayat tidak ditemukan.");
    const kind = ["video", "audio", "thumb", "avatar", "image"].includes(url.searchParams.get("kind")) ? url.searchParams.get("kind") : "video";
    const index = Math.max(0, Math.min(19, Number(url.searchParams.get("i")) || 0));
    return streamDownloadMedia(req, res, item, kind, index, url.searchParams.get("download") === "1");
  }
  const downloadDelete = url.pathname.match(/^\/api\/downloader\/([A-Za-z0-9_-]+)$/);
  if (downloadDelete && req.method === "DELETE") {
    const before = (db.downloads || []).length;
    db.downloads = (db.downloads || []).filter((item) => !(item.userId === user.id && item.id === downloadDelete[1]));
    if (db.downloads.length === before) return fail(res, 404, "Riwayat tidak ditemukan.");
    await saveDb();
    return ok(res, { deleted: true, downloads: userDownloads(user).slice(0, 50).map(publicDownload) });
  }
  if (url.pathname === "/api/nokos/services" && req.method === "GET") {
    rateLimit(req, "nokos-catalog:" + user.id, 60, 60000);
    try {
      const data = await nokosCatalog("services");
      return ok(res, { services: data.map((item) => ({ code: String(item.code || item.id || ""), name: String(item.name || item.code || "") })).filter((item) => item.code), markup: NOKOS_MARKUP, configured: Boolean(nokosApiKey()) });
    } catch (error) { return fail(res, error.status || 502, error.message); }
  }
  if (url.pathname === "/api/nokos/countries" && req.method === "GET") {
    rateLimit(req, "nokos-catalog:" + user.id, 60, 60000);
    try {
      const data = await nokosCatalog("countries");
      return ok(res, { countries: data.map((item) => ({ key: String(item.key || item.code || item.id || ""), name: String(item.name || item.key || ""), flag: String(item.flag || "") })).filter((item) => item.key) });
    } catch (error) { return fail(res, error.status || 502, error.message); }
  }
  if (url.pathname === "/api/nokos/prices" && req.method === "GET") {
    rateLimit(req, "nokos-prices:" + user.id, 60, 60000);
    const service = nokosClean(url.searchParams.get("service"));
    const country = nokosClean(url.searchParams.get("country"));
    if (!service || !country) return fail(res, 400, "Pilih layanan dan negara dulu yaa.");
    try {
      const rows = await nokosPrices(service, country);
      return ok(res, { service, country, markup: NOKOS_MARKUP, providers: rows.map(({ cost, ...row }) => row) });
    } catch (error) { return fail(res, error.status || 502, error.message); }
  }
  if (url.pathname === "/api/nokos/orders" && req.method === "GET") {
    return ok(res, { orders: ownNokosOrders(user).slice(0, 50).map(publicNokosOrder), markup: NOKOS_MARKUP, configured: Boolean(nokosApiKey()), user: publicUser(user) });
  }
  if (url.pathname === "/api/nokos/order" && req.method === "POST") {
    rateLimit(req, "nokos-order:" + user.id, 10, 3600000);
    const body = await readBody(req, 16384);
    const service = nokosClean(body.service);
    const country = nokosClean(body.country);
    const provider = nokosClean(body.provider);
    if (!service || !country || !provider) return fail(res, 400, "Pilih layanan, negara, dan provider dulu yaa.");
    try {
      const result = await withNokosLock("user:" + user.id, async () => {
        const rows = await nokosPrices(service, country);
        const row = rows.find((item) => item.provider === provider);
        if (!row) throw httpError(400, "Provider tidak ditemukan, muat ulang harga yaa.");
        if (row.stock <= 0) throw httpError(400, "Stok provider ini habis, pilih provider lain yaa.");
        if (user.balance < row.price) throw httpError(400, "Saldo tidak cukup, total " + "Rp" + row.price.toLocaleString("id-ID") + ", kurang " + "Rp" + (row.price - user.balance).toLocaleString("id-ID") + ", isi saldo QRIS dulu yaa.");
        user.balance -= row.price;
        const debitTx = addTransaction(user, -row.price, "nokos", "Beli Nokos " + service + " " + country);
        try { await saveDb(); } catch (error) {
          user.balance += row.price;
          db.transactions = db.transactions.filter((item) => item.id !== debitTx.id);
          throw httpError(500, "Gagal menyimpan saldo, coba lagi yaa.");
        }
        let placed;
        try {
          placed = await nokosRequest("/order", { service, country, provider });
        } catch (error) {
          user.balance += row.price;
          addTransaction(user, row.price, "nokos-refund", "Refund Nokos gagal order " + service);
          await saveDb();
          throw error;
        }
        const data = placed.data && typeof placed.data === "object" ? placed.data : {};
        const upstream = (Array.isArray(data.orders) ? data.orders : []).filter((item) => item && item.id);
        if (!upstream.length) {
          user.balance += row.price;
          addTransaction(user, row.price, "nokos-refund", "Refund Nokos gagal order " + service);
          await saveDb();
          throw httpError(502, "Order gagal dari provider, saldo sudah dikembalikan yaa.");
        }
        if (!Array.isArray(db.nokosOrders)) db.nokosOrders = [];
        const created = upstream.map((item, index) => {
          const record = { id: String(item.id), userId: user.id, service, serviceName: String(body.serviceName || service).slice(0, 60), country, countryName: String(body.countryName || country).slice(0, 60), provider, providerName: row.name || "", cost: row.cost, price: index === 0 ? row.price : 0, phone: String(item.phone || ""), status: "waiting", otp: "", refunded: false, createdAt: nowIso(), updatedAt: nowIso() };
          db.nokosOrders.push(record);
          return record;
        });
        debitTx.ref = created[0].id;
        if (db.nokosOrders.length > 5000) db.nokosOrders = db.nokosOrders.slice(-5000);
        await saveDb();
        return { orders: created.map(publicNokosOrder), price: row.price };
      });
      return ok(res, { ...result, user: publicUser(user) });
    } catch (error) { return fail(res, error.status || 502, error.message); }
  }
  const nokosStatusMatch = url.pathname.match(/^\/api\/nokos\/orders\/([A-Za-z0-9_-]+)\/status$/);
  if (nokosStatusMatch && req.method === "GET") {
    rateLimit(req, "nokos-status:" + user.id, 120, 60000);
    const order = (db.nokosOrders || []).find((item) => item.id === nokosStatusMatch[1] && (item.userId === user.id || user.role === "creator"));
    if (!order) return fail(res, 404, "Order Nokos tidak ditemukan.");
    try {
      const refunded = await withNokosLock("order:" + order.id, () => refreshNokosOrder(order));
      return ok(res, { order: publicNokosOrder(order), refunded, user: publicUser(user) });
    } catch (error) { return fail(res, error.status || 502, error.message); }
  }
  const nokosCancelMatch = url.pathname.match(/^\/api\/nokos\/orders\/([A-Za-z0-9_-]+)\/cancel$/);
  if (nokosCancelMatch && req.method === "POST") {
    rateLimit(req, "nokos-cancel:" + user.id, 30, 60000);
    const order = (db.nokosOrders || []).find((item) => item.id === nokosCancelMatch[1] && (item.userId === user.id || user.role === "creator"));
    if (!order) return fail(res, 404, "Order Nokos tidak ditemukan.");
    try {
      const refunded = await withNokosLock("order:" + order.id, async () => {
        if (order.otp || ["completed", "success"].includes(String(order.status).toLowerCase())) throw httpError(409, "Order sudah dapat OTP, tidak bisa dibatalkan yaa.");
        if (order.refunded) throw httpError(409, "Order sudah dibatalkan dan saldo sudah kembali yaa.");
        const result = await nokosRequest("/order/cancel", { id: order.id });
        const data = result.data && typeof result.data === "object" ? result.data : {};
        order.status = String(data.status || "cancelled");
        order.updatedAt = nowIso();
        const amount = refundNokosOrder(order, "Refund Nokos dibatalkan " + (order.serviceName || order.service));
        await saveDb();
        return amount;
      });
      return ok(res, { order: publicNokosOrder(order), refunded, user: publicUser(user) });
    } catch (error) { return fail(res, error.status || 502, error.message); }
  }

  if (url.pathname === "/api/notifications" && req.method === "GET") {
    const list = userNotifications(user);
    return ok(res, { notifications: list.slice(0, 100).map(publicNotification), unread: list.filter((item) => !item.readAt).length });
  }
  if (url.pathname === "/api/notifications/read" && req.method === "POST") {
    rateLimit(req, "notif-read:" + user.id, 120, 3600000);
    const body = await readBody(req);
    const wanted = String(body.id || "");
    let changed = 0;
    for (const item of db.notifications || []) {
      if (item.userId !== user.id || item.readAt) continue;
      if (body.all || item.id === wanted || item.announcementId === wanted) { item.readAt = nowIso(); changed++; }
    }
    if (changed) await saveDb();
    const list = userNotifications(user);
    return ok(res, { changed, notifications: list.slice(0, 100).map(publicNotification), unread: list.filter((item) => !item.readAt).length });
  }
  const notifDelete = url.pathname.match(/^\/api\/notifications\/([A-Za-z0-9_-]+)$/);
  if (notifDelete && req.method === "DELETE") {
    const before = (db.notifications || []).length;
    db.notifications = (db.notifications || []).filter((item) => !(item.userId === user.id && (item.id === notifDelete[1] || item.announcementId === notifDelete[1])));
    if (db.notifications.length === before) return fail(res, 404, "Notifikasi tidak ditemukan.");
    await saveDb();
    const list = userNotifications(user);
    return ok(res, { deleted: true, notifications: list.slice(0, 100).map(publicNotification), unread: list.filter((item) => !item.readAt).length });
  }
  if (url.pathname === "/api/profile" && req.method === "POST") {
    rateLimit(req, "profile:" + user.id, 30, 3600000);
    const body = await readBody(req);
    const name = String(body.name || "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 60) return fail(res, 400, "Nama harus 2-60 karakter yaa.");
    user.name = name;
    ensureCreatorRole(user);
    await saveDb();
    return ok(res, { user: publicUser(user) });
  }
  if (url.pathname === "/api/profile/avatar" && req.method === "POST") {
    rateLimit(req, "avatar:" + user.id, 20, 3600000);
    const body = await readBody(req, 18 * 1024 * 1024);
    const image = String(body.image || "");
    const match = image.match(/^data:(?:image\/(?:jpeg|jpg|png|webp|heic|heif|avif|gif)|application\/octet-stream);base64,([A-Za-z0-9+/=\s]+)$/);
    if (!match) return fail(res, 400, "Foto harus JPG, PNG, WebP, HEIC, atau AVIF yaa.");
    const buffer = Buffer.from(match[1].replace(/\s/g, ""), "base64");
    if (!buffer.length || buffer.length > 12 * 1024 * 1024) return fail(res, 413, "Foto terlalu besar, maksimal 12MB yaa.");
    const format = avatarFormat(buffer);
    if (!format) return fail(res, 400, "Format foto tidak dikenali yaa.");
    let output;
    try { output = await normalizeAvatar(buffer, format); } catch { return fail(res, 400, "Foto tidak bisa diproses, coba foto JPG atau PNG lain yaa."); }
    if (!output.length || output.length > 600 * 1024) return fail(res, 413, "Hasil foto terlalu besar, coba foto lain yaa.");
    if (/^https:\/\//.test(String(user.avatar || "")) && !user.googleAvatar) user.googleAvatar = user.avatar;
    user.avatar = "data:image/jpeg;base64," + output.toString("base64");
    ensureCreatorRole(user);
    await saveDb();
    return ok(res, { user: publicUser(user) });
  }
  if (url.pathname === "/api/profile/avatar" && req.method === "DELETE") {
    user.avatar = user.googleAvatar || "";
    await saveDb();
    return ok(res, { user: publicUser(user) });
  }
  if (url.pathname === "/api/panel-credentials" && req.method === "GET") {
    rateLimit(req, "panel-cred:" + user.id, 20, 3600000);
    try {
      await ensurePteroUser(user);
      let admin = null;
      if (user.role === "creator") { try { admin = adminPanelPublic(await findAdminPanelUser()); } catch { admin = adminPanelPublic(null); } }
      return ok(res, { url: pteroBase(), username: user.role === "creator" ? (admin?.username || "reycodeadmin") : (user.pteroUsername || ""), email: user.role === "creator" ? (admin?.email || user.email) : user.email, password: user.role === "creator" ? "" : decryptSecret(user.pteroPasswordEnc, user.id), creator: user.role === "creator", admin, clientKeyReady: Boolean(clientKeyFor(user)), clientKey: clientKeyStatus(user) });
    } catch (error) { return fail(res, 502, error.message); }
  }
  if (url.pathname === "/api/panel-client-key/auto" && req.method === "POST") {
    rateLimit(req, "panel-key-auto:" + user.id, 10, 3600000);
    if (user.role === "creator") return ok(res, { clientKeyReady: true, clientKey: clientKeyStatus(user) });
    try { await ensurePteroUser(user); return ok(res, { clientKeyReady: Boolean(clientKeyFor(user)), clientKey: clientKeyStatus(user) }); }
    catch (error) { return fail(res, 502, error.message); }
  }
  if (url.pathname === "/api/panel-client-key" && req.method === "POST") {
    rateLimit(req, "panel-key:" + user.id, 10, 3600000);
    if (user.role === "creator") return fail(res, 400, "Owner sudah memakai client key utama.");
    const body = await readBody(req);
    const key = String(body.key || "").trim();
    if (!/^ptlc_[A-Za-z0-9_-]{16,}$/.test(key)) return fail(res, 400, "Client key harus diawali ptlc_ yaa.");
    try {
      await ensurePteroUser(user);
      const account = await pteroRequest("client", "/api/client/account", { key });
      const attr = account.attributes || {};
      if (Number(attr.id) !== Number(user.pteroUserId) && String(attr.username || "") !== String(user.pteroUsername || "") && String(attr.email || "").toLowerCase() !== user.email) return fail(res, 403, "Client key itu bukan milik akun panel kamu.");
      user.pteroClientKeyEnc = encryptSecret(key, user.id);
      user.pteroClientKeyId = key.slice(5, 21);
      setClientKeyState(user, "ready", "manual", "");
      await saveDb();
      return ok(res, { clientKeyReady: true, clientKey: clientKeyStatus(user) });
    } catch (error) { return fail(res, 502, error.message); }
  }
  if (url.pathname === "/api/panel-admin/reset" && req.method === "POST") {
    rateLimit(req, "panel-admin-reset:" + user.id, 5, 3600000);
    if (user.role !== "creator") return fail(res, 403, "Khusus creator.");
    try { const result = await resetAdminPanelPassword(user); return ok(res, { url: pteroBase(), admin: result.admin, verification: result.verification }); }
    catch (error) { return fail(res, 502, error.message); }
  }
  if (url.pathname === "/api/panel-credentials/reset" && req.method === "POST") {
    rateLimit(req, "panel-reset:" + user.id, 5, 3600000);
    if (user.role === "creator") return fail(res, 400, "Password owner reset langsung di panel yaa.");
    try {
      await ensurePteroUser(user);
      const password = panelPassword();
      const names = String(user.name || user.pteroUsername).trim().split(/\s+/);
      await pteroRequest("application", "/api/application/users/" + user.pteroUserId, { method: "PATCH", body: { email: user.email, username: user.pteroUsername, first_name: names[0] || user.pteroUsername, last_name: names.slice(1).join(" ") || "ReyCode", password, root_admin: false, language: "en" } });
      user.pteroPasswordEnc = encryptSecret(password, user.id);
      const oldKeyId = user.pteroClientKeyId;
      const oldEnc = user.pteroClientKeyEnc;
      user.pteroClientKeyEnc = "";
      user.pteroClientKeyId = "";
      const refreshed = await refreshClientKey(user, password);
      if (refreshed && clientKeyFor(user)) {
        if (oldKeyId && oldKeyId !== user.pteroClientKeyId) {
          await pteroRequest("client", "/api/client/account/api-keys/" + encodeURIComponent(oldKeyId), { method: "DELETE", key: clientKeyFor(user) }).catch(() => {});
        }
      } else if (oldEnc) {
        user.pteroClientKeyEnc = oldEnc;
        user.pteroClientKeyId = oldKeyId;
        setClientKeyState(user, "ready", user.pteroClientKeySource || "auto", "");
      }
      await saveDb();
      return ok(res, { url: pteroBase(), username: user.pteroUsername, email: user.email, password, clientKeyReady: Boolean(clientKeyFor(user)), clientKey: clientKeyStatus(user) });
    } catch (error) { return fail(res, 502, error.message); }
  }
  if (url.pathname === "/api/topup" && req.method === "POST") {
    rateLimit(req, "topup:" + user.id, 20, 3600000);
    const body = await readBody(req);
    const amount = Number(body.amount || 0);
    if (!Number.isInteger(amount) || amount < 5000 || amount > 1000000) return fail(res, 400, "Topup minimal Rp5.000, maksimal Rp1.000.000.");
    try {
      const invoice = await meldapayRequest("/invoice", { amount });
      if (!invoice.invoice_id) return fail(res, 502, invoice.message || "MeldaPay gagal membuat invoice.");
      const order = { id: id("ord_"), userId: user.id, amount, fee: Number(invoice.fee || 0), total: Number(invoice.total || amount), invoiceId: invoice.invoice_id, qrisImage: invoice.qris_image || "", qrString: invoice.qr_string || "", paymentLink: invoice.payment_link || "", expiredAt: invoice.expired_at || null, status: "pending", createdAt: nowIso(), paidAt: null, appliedAt: null };
      db.orders.push(order);
      await saveDb();
      return ok(res, { order, user: publicUser(user) });
    } catch (error) {
      return fail(res, configured().meldapay ? 502 : 503, error.message);
    }
  }
  const orderMatch = url.pathname.match(/^\/api\/topup\/([A-Za-z0-9_-]+)$/);
  if (orderMatch && req.method === "GET") {
    rateLimit(req, "order:" + user.id, 60, 60000);
    const order = db.orders.find((item) => item.id === orderMatch[1] && item.userId === user.id);
    if (!order) return fail(res, 404, "Order tidak ditemukan.");
    try { await refreshOrder(order); } catch (error) { if (!order.appliedAt) return fail(res, 502, error.message); }
    return ok(res, { order, user: publicUser(user) });
  }
  if (url.pathname === "/api/servers/buy" && req.method === "POST") {
    rateLimit(req, "buy:" + user.id, 10, 3600000);
    const body = await readBody(req);
    const pack = PACKAGES[String(body.packageId || "").toLowerCase()];
    const runtime = RUNTIMES[String(body.runtime || "node").toLowerCase()];
    const billing = String(body.billing || "monthly");
    const serverName = String(body.name || "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
    if (serverName.length < 3 || serverName.length > 60) return fail(res, 400, "Nama server wajib 3 sampai 60 karakter yaa.");
    if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(serverName)) return fail(res, 400, "Nama server hanya boleh huruf, angka, spasi, titik, strip, dan underscore yaa.");
    if (db.servers.some((item) => item.userId === user.id && item.status === "active" && String(item.name || "").toLowerCase() === serverName.toLowerCase())) return fail(res, 409, "Nama server itu sudah kamu pakai, pilih nama lain yaa.");
    if (!pack || !runtime || !["monthly", "hourly", "daily", "trial"].includes(billing)) return fail(res, 400, "Paket, runtime, atau masa aktif tidak ditemukan.");
    if (billing === "trial" && (pack.id !== "nano" || user.trialUsed)) return fail(res, 400, "Gratis 3 hari hanya paket Nano dan 1x per akun.");
    if (billing === "trial" && !user.emailVerified && !user.googleSub && user.role !== "creator") return fail(res, 403, "Trial gratis khusus email terverifikasi Google yaa.");
    const days = billing === "daily" ? Number(body.days ?? body.duration ?? 1) : 0;
    if (billing === "daily" && (!Number.isInteger(days) || days < 1 || days > 365)) return fail(res, 400, "Durasi per hari wajib 1 sampai 365 hari yaa.");
    const price = billing === "monthly" ? pack.monthly : billing === "hourly" ? pack.hourly : billing === "daily" ? pack.hourly * 24 * days : 0;
    if (user.balance < price) return fail(res, 400, "Saldo tidak cukup, total Rp" + price.toLocaleString("id-ID") + ", kurang Rp" + (price - user.balance).toLocaleString("id-ID") + ", topup dulu yaa.");
    try { await ensurePteroUser(user); } catch (error) { return fail(res, 502, error.message); }
    user.balance -= price;
    if (billing === "trial") user.trialUsed = true;
    const debitTx = addTransaction(user, -price, billing, (billing === "trial" ? "Gratis 3 hari " : "Beli paket ") + pack.name + (billing === "daily" ? " " + days + " hari" : "") + " - " + serverName);
    try { await saveDb(); } catch (error) {
      user.balance += price;
      if (billing === "trial") user.trialUsed = false;
      db.transactions = db.transactions.filter((item) => item.id !== debitTx.id);
      return fail(res, 500, "Gagal menyimpan saldo, coba lagi yaa.");
    }
    try {
      const created = await createPteroServer(user, pack, runtime, serverName);
      if (!created.id || !created.identifier) throw new Error("Pterodactyl tidak mengembalikan server yang valid.");
      const allocAttr = created.relationships?.allocations?.data?.find((item) => item.attributes?.is_default)?.attributes || created.relationships?.allocations?.data?.[0]?.attributes || null;
      const alloc = { port: created.allocationPort || allocAttr?.port || null, address: created.allocationAddress || allocationAddress(allocAttr) };
      const server = {
        id: id("srv_"), userId: user.id, name: serverName, packageId: pack.id, packageSnapshot: { ...pack }, runtime: runtime.id, billing,
        pteroId: created.id, identifier: created.identifier, allocationPort: alloc.port || null, allocationAddress: alloc.address || allocationAddress({ port: alloc.port }),
        status: "active", createdAt: nowIso(), updatedAt: nowIso(),
        expiresAt: billing === "monthly" ? new Date(Date.now() + 30 * 86400000).toISOString() : billing === "trial" ? new Date(Date.now() + 3 * 86400000).toISOString() : billing === "daily" ? new Date(Date.now() + days * 86400000).toISOString() : new Date(Date.now() + 3600000).toISOString(),
        nextChargeAt: billing === "hourly" ? new Date(Date.now() + 3600000).toISOString() : null,
        autoCharge: billing === "hourly",
        graceUntil: null
      };
      db.servers.push(server);
      try { await saveDb(); } catch (saveError) {
        db.servers = db.servers.filter((item) => item.id !== server.id);
        await deletePteroServer(server).catch(() => {});
        throw saveError;
      }
      return ok(res, { server: publicServer(server), user: publicUser(user), clientKey: clientKeyStatus(user), price, days: billing === "daily" ? days : null });
    } catch (error) {
      try {
        const list = await pteroRequest("application", "/api/application/servers?per_page=100&filter[name]=" + encodeURIComponent(serverName));
        const orphan = (list.data || []).map((item) => item.attributes).find((item) => item.name === serverName && item.description === "ReyCode Cloud - " + user.email && !db.servers.some((record) => record.pteroId === item.id));
        if (orphan) await pteroRequest("application", "/api/application/servers/" + orphan.id, { method: "DELETE" });
      } catch {}
      user.balance += price;
      if (billing === "trial") user.trialUsed = false;
      addTransaction(user, price, "refund", "Refund gagal buat server " + pack.name);
      await saveDb();
      return fail(res, 502, error.message);
    }
  }
  const serverMatch = url.pathname.match(/^\/api\/servers\/([A-Za-z0-9_-]+)(?:\/(power|resources|files|upload|decompress|command|console|startup|renew|download|delete-file|archive|rename|file-content|file-write|databases|schedules|users|backups|network|settings)(?:\/([A-Za-z0-9_-]+))?)?$/);
  if (serverMatch) {
    const server = ownServer(user, serverMatch[1]);
    if (!server) return fail(res, 404, "Server tidak ditemukan.");
    const action = serverMatch[2] || "";
    if (!["GET", "HEAD"].includes(req.method)) rateLimit(req, "server-action:" + user.id, 120, 60000);
    try {
      if (!action && req.method === "GET") return ok(res, { server: publicServer(server) });
      if (!action && req.method === "DELETE") {
        await deletePteroServer(server);
        db.servers = db.servers.filter((item) => item.id !== server.id);
        await saveDb();
        return ok(res, { deleted: true });
      }
      if (action === "renew" && req.method === "POST") {
        const body = await readBody(req);
        const billing = String(body.billing || server.billing || "monthly");
        if (!["monthly", "hourly", "daily"].includes(billing)) return fail(res, 400, "Perpanjang hanya bulanan, per hari, atau per jam.");
        const pack = serverPackage(server);
        if (!pack.id) return fail(res, 400, "Paket server tidak dikenal, hubungi owner yaa.");
        const hours = billing === "hourly" ? Number(body.hours ?? body.duration ?? 1) : 0;
        const days = billing === "daily" ? Number(body.days ?? body.duration ?? 1) : 0;
        if (billing === "hourly" && (!Number.isInteger(hours) || hours < 1 || hours > 8760)) return fail(res, 400, "Durasi per jam wajib 1 sampai 8760 jam yaa.");
        if (billing === "daily" && (!Number.isInteger(days) || days < 1 || days > 365)) return fail(res, 400, "Durasi per hari wajib 1 sampai 365 hari yaa.");
        const price = billing === "monthly" ? pack.monthly : billing === "daily" ? pack.hourly * 24 * days : pack.hourly * hours;
        const owner = serverOwner(server) || user;
        if (owner.balance < price) return fail(res, 400, "Saldo tidak cukup, total Rp" + price.toLocaleString("id-ID") + ", kurang Rp" + (price - owner.balance).toLocaleString("id-ID") + ", topup dulu yaa.");
        owner.balance -= price;
        const base = Math.max(Date.now(), Date.parse(server.expiresAt || "") || 0);
        server.billing = billing;
        server.autoCharge = false;
        server.status = "active";
        server.stopPending = false;
        server.graceUntil = null;
        server.expiresAt = new Date(base + (billing === "monthly" ? 30 * 86400000 : billing === "daily" ? days * 86400000 : hours * 3600000)).toISOString();
        server.nextChargeAt = billing === "hourly" ? server.expiresAt : null;
        server.updatedAt = nowIso();
        if (server.suspended && server.pteroId) {
          try { await pteroRequest("application", "/api/application/servers/" + server.pteroId + "/unsuspend", { method: "POST" }); server.suspended = false; } catch {}
        }
        addTransaction(owner, -price, "renew", "Perpanjang " + (billing === "monthly" ? "1 bulan" : billing === "daily" ? days + " hari" : hours + " jam") + " " + server.name, server.id);
        await saveDb();
        return ok(res, { server: publicServer(server), user: publicUser(user), price, hours: billing === "hourly" ? hours : billing === "daily" ? days * 24 : null, days: billing === "daily" ? days : null });
      }
      const mutating = !["GET", "HEAD"].includes(req.method);
      const blockedWhenExpired = ["power", "upload", "decompress", "command", "archive", "rename", "delete-file", "file-write", "databases", "schedules", "users", "backups", "network", "settings", "startup"];
      if (server.status !== "active" && mutating && blockedWhenExpired.includes(action)) {
        const bodyPeek = action === "power" ? await readBody(req) : null;
        if (!(action === "power" && ["stop", "kill"].includes(bodyPeek.signal))) return fail(res, 403, "Masa aktif habis, perpanjang dulu yaa.");
        req._powerBody = bodyPeek;
      }
      if (action === "power" && req.method === "POST") {
        const body = req._powerBody || await readBody(req);
        if (!["start", "stop", "restart", "kill"].includes(body.signal)) return fail(res, 400, "Aksi power tidak valid.");
        if (server.status !== "active" && ["start", "restart"].includes(body.signal)) return fail(res, 400, "Masa aktif habis, perpanjang dulu yaa.");
        await clientRequest(server, `/api/client/servers/${server.identifier}/power`, { method: "POST", body: { signal: body.signal }, key: clientKeyFor(serverOwner(server)) });
        return ok(res, { signal: body.signal });
      }
      if (action === "resources" && req.method === "GET") {
        try {
          const data = await clientRequest(server, `/api/client/servers/${server.identifier}/resources`);
          return ok(res, data.attributes || {});
        } catch (error) {
          if (/installation|installing/i.test(error.message)) return ok(res, { current_state: "installing", is_suspended: false, resources: { memory_bytes: 0, cpu_absolute: 0, disk_bytes: 0, network_rx_bytes: 0, network_tx_bytes: 0, uptime: 0 } });
          throw error;
        }
      }
      if (action === "files" && req.method === "GET") {
        const directory = safePanelPath(url.searchParams.get("directory") || "/");
        const data = await clientRequest(server, `/api/client/servers/${server.identifier}/files/list?directory=${encodeURIComponent(directory)}`);
        return ok(res, { directory, files: (data.data || []).map((item) => item.attributes) });
      }
      if (action === "upload" && req.method === "POST") {
        rateLimit(req, "upload:" + user.id, 30, 3600000);
        const raw = await readRaw(req);
        const parts = parseMultipart(raw, req.headers["content-type"]);
        const file = parts.find((item) => item.filename);
        if (!file) return fail(res, 400, "Pilih file dulu yaa.");
        const signed = await clientRequest(server, `/api/client/servers/${server.identifier}/files/upload`);
        const uploadUrl = signed.attributes?.url;
        if (!uploadUrl) throw new Error("URL upload Pterodactyl tidak tersedia.");
        const directory = safePanelPath(url.searchParams.get("directory") || "/");
        const form = new FormData();
        form.append("files", new Blob([file.body]), path.basename(file.filename));
        const target = new URL(uploadUrl);
        target.searchParams.set("directory", directory);
        const uploaded = await fetch(target, { method: "POST", body: form, signal: AbortSignal.timeout(120000) }).catch(() => { throw new Error("Upload ke Pterodactyl timeout, coba lagi yaa."); });
        if (!uploaded.ok) throw new Error("Upload gagal HTTP " + uploaded.status);
        return ok(res, { uploaded: path.basename(file.filename) });
      }
      if (action === "decompress" && req.method === "POST") {
        const body = await readBody(req);
        const file = path.basename(String(body.file || ""));
        if (!/\.(zip|tar|tar\.gz|tgz)$/i.test(file)) return fail(res, 400, "File harus zip/tar.");
        await clientRequest(server, `/api/client/servers/${server.identifier}/files/decompress`, { method: "POST", body: { root: safePanelPath(body.root || "/"), file } });
        return ok(res, { extracted: file });
      }
      if (action === "download" && req.method === "GET") {
        const file = safePanelPath(url.searchParams.get("file") || "");
        if (!file || file === "/") return fail(res, 400, "File kosong.");
        const data = await clientRequest(server, `/api/client/servers/${server.identifier}/files/download?file=${encodeURIComponent(file)}`);
        return ok(res, { url: data.attributes?.url || "" });
      }
      if (action === "delete-file" && req.method === "POST") {
        const body = await readBody(req);
        const file = path.basename(String(body.file || ""));
        if (!file) return fail(res, 400, "File kosong.");
        await clientRequest(server, `/api/client/servers/${server.identifier}/files/delete`, { method: "POST", body: { root: safePanelPath(body.root || "/"), files: [file] } });
        return ok(res, { deleted: file });
      }
      if (action === "command" && req.method === "POST") {
        const body = await readBody(req);
        const command = String(body.command || "").trim().slice(0, 500);
        if (!command) return fail(res, 400, "Command kosong.");
        await clientRequest(server, `/api/client/servers/${server.identifier}/command`, { method: "POST", body: { command } });
        return ok(res, { command });
      }

      const sub = serverMatch[3] || "";
      const clientBase = `/api/client/servers/${server.identifier}`;
      if (action === "archive" && req.method === "POST") {
        const body = await readBody(req);
        const file = path.basename(String(body.file || ""));
        if (!file) return fail(res, 400, "File kosong.");
        const data = await clientRequest(server, clientBase + "/files/compress", { method: "POST", body: { root: safePanelPath(body.root || "/"), files: [file] } });
        return ok(res, { archive: data.attributes });
      }
      if (action === "rename" && req.method === "POST") {
        const body = await readBody(req);
        const from = path.basename(String(body.from || ""));
        const to = path.basename(String(body.to || "").trim());
        if (!from || !to || /[\\/]/.test(to)) return fail(res, 400, "Nama baru tidak valid.");
        await clientRequest(server, clientBase + "/files/rename", { method: "PUT", body: { root: safePanelPath(body.root || "/"), files: [{ from, to }] } });
        return ok(res, { renamed: to });
      }
      if (action === "file-content" && req.method === "GET") {
        const file = safePanelPath(url.searchParams.get("file") || "");
        if (!file || file === "/") return fail(res, 400, "File kosong.");
        const response = await clientFetch(server, clientBase + "/files/contents?file=" + encodeURIComponent(file), { headers: { Accept: "text/plain" } });
        if (!response.ok) throw new Error("Baca file gagal HTTP " + response.status);
        const reader = response.body.getReader();
        const chunks = [];
        let size = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > 512000) { await reader.cancel(); return fail(res, 413, "File terlalu besar untuk diedit, maksimal 512KB."); }
          chunks.push(value);
        }
        const text = Buffer.concat(chunks).toString("utf8");
        return ok(res, { file, content: text });
      }
      if (action === "file-write" && req.method === "POST") {
        const body = await readBody(req);
        const file = safePanelPath(body.file || "");
        const content = String(body.content ?? "");
        if (!file || file === "/") return fail(res, 400, "File kosong.");
        if (content.length > 512000) return fail(res, 413, "Isi file terlalu besar, maksimal 512KB.");
        const response = await clientFetch(server, clientBase + "/files/write?file=" + encodeURIComponent(file), { method: "POST", headers: { "Content-Type": "text/plain" }, body: content });
        if (!response.ok) throw new Error("Simpan file gagal HTTP " + response.status);
        return ok(res, { saved: file });
      }

      if (action === "databases") {
        if (req.method === "GET") { const data = await clientRequest(server, clientBase + "/databases"); return ok(res, { databases: (data.data || []).map((i) => i.attributes) }); }
        if (req.method === "POST") { const body = await readBody(req); const data = await clientRequest(server, clientBase + "/databases", { method: "POST", body: { database: String(body.database || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 48), remote: String(body.remote || "%").slice(0, 64) } }); return ok(res, { database: data.attributes }); }
        if (req.method === "POST" && sub) { await clientRequest(server, clientBase + "/databases/" + sub + "/rotate-password", { method: "POST" }); return ok(res, { rotated: true }); }
        if (req.method === "DELETE" && sub) { await clientRequest(server, clientBase + "/databases/" + sub, { method: "DELETE" }); return ok(res, { deleted: true }); }
      }
      if (action === "schedules") {
        if (req.method === "GET") { const data = await clientRequest(server, clientBase + "/schedules"); return ok(res, { schedules: (data.data || []).map((i) => ({ ...i.attributes, tasks: (i.attributes.relationships?.tasks?.data || []).map((t) => t.attributes) })) }); }
        if (req.method === "POST" && !sub) { const body = await readBody(req); const data = await clientRequest(server, clientBase + "/schedules", { method: "POST", body: { name: String(body.name || "Schedule").slice(0, 60), minute: String(body.minute || "0"), hour: String(body.hour || "*"), day_of_month: String(body.day_of_month || "*"), month: String(body.month || "*"), day_of_week: String(body.day_of_week || "*"), is_active: body.is_active !== false } });
          const schedule = data.attributes || {};
          const taskAction = ["power", "command", "backup"].includes(body.taskAction) ? body.taskAction : "power";
          const payload = taskAction === "power" ? (["start", "stop", "restart", "kill"].includes(body.payload) ? body.payload : "restart") : String(body.payload || "").slice(0, 500);
          try {
            await clientRequest(server, clientBase + "/schedules/" + schedule.id + "/tasks", { method: "POST", body: { action: taskAction, payload, time_offset: 0, sequence_id: 1, continue_on_failure: false } });
          } catch (error) {
            await clientRequest(server, clientBase + "/schedules/" + schedule.id, { method: "DELETE" }).catch(() => {});
            throw error;
          }
          return ok(res, { schedule }); }
        if (req.method === "POST" && sub) { const body = await readBody(req).catch(() => ({}));
          if (body.toggle) { const list = await clientRequest(server, clientBase + "/schedules"); const found = (list.data || []).map((i) => i.attributes).find((i) => String(i.id) === sub); if (!found) return fail(res, 404, "Schedule tidak ditemukan.");
            await clientRequest(server, clientBase + "/schedules/" + sub, { method: "PUT", body: { name: found.name, minute: found.cron.minute, hour: found.cron.hour, day_of_month: found.cron.day_of_month, month: found.cron.month, day_of_week: found.cron.day_of_week, is_active: !found.is_active } });
            return ok(res, { active: !found.is_active }); }
          await clientRequest(server, clientBase + "/schedules/" + sub + "/execute", { method: "POST" }); return ok(res, { executed: true }); }
        if (req.method === "DELETE" && sub) { await clientRequest(server, clientBase + "/schedules/" + sub, { method: "DELETE" }); return ok(res, { deleted: true }); }
      }
      if (action === "users") {
        if (req.method === "GET") { const data = await clientRequest(server, clientBase + "/users"); return ok(res, { users: (data.data || []).map((i) => i.attributes) }); }
        if (req.method === "POST") { const body = await readBody(req); const allowedPerms = new Set(["control.console", "control.start", "control.stop", "control.restart", "file.read", "file.read-content", "file.create", "file.update", "file.delete", "file.archive", "backup.read", "backup.create", "backup.delete", "backup.download", "schedule.read", "schedule.create", "schedule.update", "schedule.delete", "user.read", "database.read", "allocation.read", "startup.read", "settings.rename"]);
        const email = String(body.email || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, "Email subuser tidak valid.");
        const perms = Array.isArray(body.permissions) && body.permissions.length ? body.permissions.map(String).filter((item) => allowedPerms.has(item)).slice(0, 40) : ["control.console", "control.start", "control.stop", "control.restart", "file.read", "file.read-content", "file.create", "file.update", "file.delete", "file.archive", "backup.read", "backup.create", "backup.delete", "backup.download", "schedule.read", "schedule.create", "schedule.update", "schedule.delete", "user.read", "database.read", "allocation.read", "startup.read", "settings.rename"];
          const data = await clientRequest(server, clientBase + "/users", { method: "POST", body: { email, permissions: perms } }); return ok(res, { user: data.attributes }); }
        if (req.method === "DELETE" && sub) { await clientRequest(server, clientBase + "/users/" + sub, { method: "DELETE" }); return ok(res, { deleted: true }); }
      }
      if (action === "backups") {
        if (req.method === "GET" && !sub) { const data = await clientRequest(server, clientBase + "/backups"); return ok(res, { backups: (data.data || []).map((i) => i.attributes) }); }
        if (req.method === "GET" && sub) { const data = await clientRequest(server, clientBase + "/backups/" + sub + "/download"); return ok(res, { url: data.attributes?.url || "" }); }
        if (req.method === "POST" && sub) { await clientRequest(server, clientBase + "/backups/" + sub + "/restore", { method: "POST", body: { truncate: true } }); return ok(res, { restored: true }); }
        if (req.method === "POST") { const body = await readBody(req); const data = await clientRequest(server, clientBase + "/backups", { method: "POST", body: { name: String(body.name || "").slice(0, 60) || undefined, ignored: String(body.ignored || "") } }); return ok(res, { backup: data.attributes }); }
        if (req.method === "DELETE" && sub) { await clientRequest(server, clientBase + "/backups/" + sub, { method: "DELETE" }); return ok(res, { deleted: true }); }
      }
      if (action === "network") {
        if (req.method === "GET") { const data = await clientRequest(server, clientBase + "/network/allocations"); const allocations = (data.data || []).map((i) => publicAllocation(i.attributes)); const primary = allocations.find((item) => item.is_default) || allocations[0]; if (primary?.port && (server.allocationPort !== primary.port || server.allocationAddress !== primary.address)) { server.allocationPort = primary.port; server.allocationAddress = primary.address; await saveDb().catch(() => {}); } return ok(res, { allocations }); }
        if (req.method === "POST" && !sub) { const data = await clientRequest(server, clientBase + "/network/allocations", { method: "POST" }); return ok(res, { allocation: publicAllocation(data.attributes) }); }
        if (req.method === "POST" && sub) { const body = await readBody(req);
          if (body.primary) await clientRequest(server, clientBase + "/network/allocations/" + sub + "/primary", { method: "POST" });
          else await clientRequest(server, clientBase + "/network/allocations/" + sub, { method: "POST", body: { notes: String(body.notes || "").slice(0, 200) } });
          return ok(res, { updated: true }); }
        if (req.method === "DELETE" && sub) { await clientRequest(server, clientBase + "/network/allocations/" + sub, { method: "DELETE" }); return ok(res, { deleted: true }); }
      }
      if (action === "settings" && req.method === "POST") {
        const body = await readBody(req);
        if (sub === "rename") { const name = String(body.name || "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim(); if (name.length < 3 || name.length > 60 || !/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(name)) return fail(res, 400, "Nama server wajib 3 sampai 60 karakter, hanya huruf, angka, spasi, titik, strip, dan underscore yaa."); if (db.servers.some((item) => item.id !== server.id && item.userId === user.id && item.status === "active" && String(item.name || "").toLowerCase() === name.toLowerCase())) return fail(res, 409, "Nama server itu sudah kamu pakai, pilih nama lain yaa.");
          await clientRequest(server, clientBase + "/settings/rename", { method: "POST", body: { name, description: String(body.description || "").slice(0, 200) } });
          server.name = name; await saveDb(); return ok(res, { server: publicServer(server) }); }
        if (sub === "reinstall") { await clientRequest(server, clientBase + "/settings/reinstall", { method: "POST" }); return ok(res, { reinstall: true }); }
      }
      if (action === "startup" && req.method === "POST") {
        const body = await readBody(req);
        if (body.docker_image) { const image = String(body.docker_image).slice(0, 200); const allowed = await eggDockerImages(server); if (!allowed.some((item) => item.image === image)) return fail(res, 400, "Versi ini tidak tersedia di egg server kamu."); let pteroId = Number(server.pteroId || 0); if (!pteroId) { const list = await pteroRequest("application", "/api/application/servers?per_page=100"); const found = (list.data || []).map((item) => item.attributes).find((item) => item.identifier === server.identifier || item.uuid === server.identifier); pteroId = Number(found?.id || 0); if (pteroId) { server.pteroId = pteroId; await saveDb().catch(() => {}); } } if (!pteroId) return fail(res, 502, "ID server Pterodactyl belum ditemukan, coba lagi yaa."); const detail = await pteroRequest("application", "/api/application/servers/" + pteroId + "?include=egg,variables"); const attr = detail.attributes || {}; const environment = {}; for (const item of attr.relationships?.variables?.data || []) environment[item.attributes.env_variable] = item.attributes.server_value ?? item.attributes.default_value ?? ""; Object.assign(environment, attr.container?.environment || {}); const startup = String(attr.container?.startup_command || attr.startup || ""); const eggId = Number(attr.egg || attr.relationships?.egg?.attributes?.id || (RUNTIMES[server.runtime] || RUNTIMES.node).egg()); if (!startup || !eggId) return fail(res, 502, "Data startup server belum lengkap, coba lagi yaa."); const updated = await pteroRequest("application", "/api/application/servers/" + pteroId + "/startup", { method: "PATCH", body: { startup, environment, egg: eggId, image, skip_scripts: true } }); const dockerImage = updated.attributes?.container?.image || updated.attributes?.docker_image || image; return ok(res, { updated: true, dockerImage }); }
        const data = await clientRequest(server, clientBase + "/startup/variable", { method: "PUT", body: { key: String(body.key || "").slice(0, 80), value: String(body.value ?? "").slice(0, 2000) } });
        return ok(res, { variable: data.attributes });
      }
      if (action === "startup" && req.method === "GET") {
        const data = await clientRequest(server, `/api/client/servers/${server.identifier}`);
        const attr = data.attributes || {};
        const dockerImages = await eggDockerImages(server);
        if (attr.docker_image && !dockerImages.some((item) => item.image === attr.docker_image)) dockerImages.unshift({ label: attr.docker_image, image: attr.docker_image });
        return ok(res, { invocation: attr.invocation, dockerImage: attr.docker_image, dockerImages, runtime: server.runtime, limits: attr.limits, variables: (attr.relationships?.variables?.data || []).map((item) => ({ name: item.attributes.name, env: item.attributes.env_variable, editable: Boolean(item.attributes.is_editable), value: /key|token|secret|password|custom_environment|database_url|auth|jwt|webhook|credential/i.test(item.attributes.env_variable) ? "••••••" : item.attributes.server_value })) });
      }
    } catch (error) {
      return fail(res, error.status || 502, error.message);
    }
  }
  if (url.pathname === "/api/owner" || url.pathname.startsWith("/api/owner/")) {
    if (user.role !== "creator") return fail(res, 403, "Khusus owner.");
    if (url.pathname === "/api/owner" && req.method === "GET") {
      return ok(res, { users: db.users.map(publicUser), servers: db.servers.map(publicServer), transactions: db.transactions.slice(-100).reverse(), orders: db.orders.slice(-50).reverse(), notifications: ownerNotifications(), configured: configured() });
    }
    const ownerUserMatch = url.pathname.match(/^\/api\/owner\/users\/([A-Za-z0-9_-]+)$/);
    if (ownerUserMatch && req.method === "GET") {
      const target = db.users.find((item) => item.id === ownerUserMatch[1]);
      if (!target) return fail(res, 404, "User tidak ditemukan.");
      const transactions = db.transactions.filter((item) => item.userId === target.id).slice().reverse();
      const orders = db.orders.filter((item) => item.userId === target.id).slice().reverse();
      const servers = db.servers.filter((item) => item.userId === target.id);
      const notifications = (db.notifications || []).filter((item) => item.userId === target.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      const saldoMasuk = transactions.filter((item) => Number(item.amount) > 0).reduce((sum, item) => sum + Number(item.amount || 0), 0);
      const saldoKeluar = Math.abs(transactions.filter((item) => Number(item.amount) < 0).reduce((sum, item) => sum + Number(item.amount || 0), 0));
      return ok(res, {
        user: publicUser(target),
        stats: { saldoMasuk, saldoKeluar, transactionCount: transactions.length, orderCount: orders.length, topupPaid: orders.filter((item) => ["paid", "success", "settlement", "completed"].includes(String(item.status || "").toLowerCase())).reduce((sum, item) => sum + Number(item.amount || 0), 0), serverCount: servers.length, activeServers: servers.filter((item) => item.status === "active").length, notificationCount: notifications.length, unreadNotifications: notifications.filter((item) => !item.readAt).length },
        transactions: transactions.slice(0, 100),
        orders: orders.slice(0, 100),
        servers: servers.map(publicServer),
        notifications: notifications.slice(0, 50).map(publicNotification)
      });
    }
    if (ownerUserMatch && req.method === "PATCH") {
      rateLimit(req, "owner-user-edit:" + user.id, 120, 3600000);
      const target = db.users.find((item) => item.id === ownerUserMatch[1]);
      if (!target) return fail(res, 404, "User tidak ditemukan.");
      const body = await readBody(req);
      const name = String(body.name ?? target.name).replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();
      const email = String(body.email ?? target.email).trim().toLowerCase();
      const role = String(body.role ?? target.role).trim().toLowerCase();
      const balance = body.balance === undefined ? target.balance : Number(body.balance);
      if (name.length < 2 || name.length > 60) return fail(res, 400, "Nama user wajib 2-60 karakter yaa.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, "Email user tidak valid yaa.");
      if (!["member", "creator"].includes(role)) return fail(res, 400, "Role hanya member atau creator yaa.");
      if (!Number.isInteger(balance) || balance < 0 || balance > 100000000) return fail(res, 400, "Saldo wajib angka 0 sampai Rp100.000.000 yaa.");
      if (db.users.some((item) => item.id !== target.id && String(item.email || "").toLowerCase() === email)) return fail(res, 409, "Email itu sudah dipakai user lain.");
      if (target.id === user.id && (role !== "creator" || email !== creatorEmail())) return fail(res, 400, "Creator tidak bisa menurunkan role atau mengganti email creator sendiri.");
      if (role === "creator" && email !== creatorEmail()) return fail(res, 400, "Role creator hanya untuk email creator yang terdaftar di env.");
      if (target.role === "creator" && role !== "creator") return fail(res, 400, "Role creator tidak bisa diturunkan dari panel owner.");
      const oldBalance = Number(target.balance || 0);
      target.name = name;
      target.email = email;
      target.role = role;
      target.balance = balance;
      if (balance !== oldBalance) addTransaction(target, balance - oldBalance, "owner-edit", "Saldo diedit owner", "");
      await saveDb();
      return ok(res, { user: publicUser(target) });
    }
    if (ownerUserMatch && req.method === "DELETE") {
      rateLimit(req, "owner-user-delete:" + user.id, 60, 3600000);
      const target = db.users.find((item) => item.id === ownerUserMatch[1]);
      if (!target) return fail(res, 404, "User tidak ditemukan.");
      if (target.id === user.id) return fail(res, 400, "Creator tidak bisa menghapus diri sendiri.");
      if (target.role === "creator") return fail(res, 400, "Akun creator tidak bisa dihapus.");
      const ownedServers = db.servers.filter((item) => item.userId === target.id);
      if (ownedServers.length) return fail(res, 409, "User masih punya " + ownedServers.length + " server. Hapus servernya dulu yaa.");
      db.users = db.users.filter((item) => item.id !== target.id);
      db.sessions = db.sessions.filter((item) => item.userId !== target.id);
      db.notifications = (db.notifications || []).filter((item) => item.userId !== target.id);
      db.downloads = (db.downloads || []).filter((item) => item.userId !== target.id);
      db.transactions = db.transactions.filter((item) => item.userId !== target.id);
      db.orders = db.orders.filter((item) => item.userId !== target.id);
      await saveDb();
      return ok(res, { deleted: true, userId: target.id });
    }
    if (url.pathname === "/api/owner/notifications" && req.method === "POST") {
      rateLimit(req, "owner-notif:" + user.id, 60, 3600000);
      const body = await readBody(req);
      const title = String(body.title || "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();
      const message = String(body.body || body.message || "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/g, "").trim();
      if (title.length < 3 || title.length > 100) return fail(res, 400, "Judul notifikasi wajib 3-100 karakter yaa.");
      if (message.length < 3 || message.length > 1000) return fail(res, 400, "Isi notifikasi wajib 3-1000 karakter yaa.");
      const target = String(body.target || "all").trim();
      let recipients = [];
      let targetLabel = "Semua user";
      if (target === "all") recipients = db.users.slice();
      else {
        const wanted = target.toLowerCase();
        const found = db.users.find((item) => item.id === target || String(item.email || "").toLowerCase() === wanted);
        if (!found) return fail(res, 404, "User tujuan tidak ditemukan.");
        recipients = [found];
        targetLabel = found.name + " • " + found.email;
      }
      if (!recipients.length) return fail(res, 400, "Belum ada user tujuan.");
      const announcementId = id("ann_");
      const createdAt = nowIso();
      for (const recipient of recipients) db.notifications.push({ id: id("ntf_"), announcementId, userId: recipient.id, title, body: message, target: target === "all" ? "all" : "user", targetLabel, createdBy: user.id, readAt: null, createdAt });
      if (db.notifications.length > 20000) db.notifications = db.notifications.slice(-20000);
      await saveDb();
      return ok(res, { notification: ownerNotifications().find((item) => item.announcementId === announcementId), recipients: recipients.length, notifications: ownerNotifications() });
    }
    const ownerNotifDelete = url.pathname.match(/^\/api\/owner\/notifications\/([A-Za-z0-9_-]+)$/);
    if (ownerNotifDelete && req.method === "DELETE") {
      const before = (db.notifications || []).length;
      db.notifications = (db.notifications || []).filter((item) => item.announcementId !== ownerNotifDelete[1] && item.id !== ownerNotifDelete[1]);
      if (db.notifications.length === before) return fail(res, 404, "Notifikasi tidak ditemukan.");
      await saveDb();
      return ok(res, { deleted: true, notifications: ownerNotifications() });
    }
    if (url.pathname === "/api/owner/balance" && req.method === "POST") {
      const body = await readBody(req);
      const target = body.userId ? db.users.find((item) => item.id === body.userId) : db.users.find((item) => item.email === String(body.email || "").toLowerCase());
      const amount = Number(body.amount || 0);
      if (!target || !Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 10000000) return fail(res, 400, "User atau nominal tidak valid, maksimal Rp10.000.000.");
      const idem = String(body.idempotencyKey || "").slice(0, 80);
      if (idem && db.transactions.some((item) => item.ref === "owner:" + idem)) return ok(res, { user: publicUser(target), duplicate: true });
      if (target.balance + amount < 0) return fail(res, 400, "Saldo user tidak cukup untuk dikurangi segitu.");
      target.balance += amount;
      addTransaction(target, amount, "owner", String(body.note || "Saldo manual owner").slice(0, 120), idem ? "owner:" + idem : "");
      await saveDb();
      return ok(res, { user: publicUser(target) });
    }
  }
  return fail(res, 404, "Endpoint tidak ditemukan.");
}


function wsAcceptKey(key) {
  return crypto.createHash("sha1").update(String(key) + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
}
function wsSendFrame(socket, opcode, payload) {
  if (socket.destroyed) return;
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload));
  let header;
  if (data.length < 126) { header = Buffer.alloc(2); header[1] = data.length; }
  else if (data.length < 65536) { header = Buffer.alloc(4); header[1] = 126; header.writeUInt16BE(data.length, 2); }
  else { header = Buffer.alloc(10); header[1] = 127; header.writeBigUInt64BE(BigInt(data.length), 2); }
  header[0] = 0x80 | opcode;
  socket.write(Buffer.concat([header, data]));
}
function wsSendText(socket, text) { wsSendFrame(socket, 1, text); }
function wsClientFrame(opcode, payload) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload));
  const mask = crypto.randomBytes(4);
  let header;
  if (data.length < 126) { header = Buffer.alloc(2); header[1] = 0x80 | data.length; }
  else if (data.length < 65536) { header = Buffer.alloc(4); header[1] = 0x80 | 126; header.writeUInt16BE(data.length, 2); }
  else { header = Buffer.alloc(10); header[1] = 0x80 | 127; header.writeBigUInt64BE(BigInt(data.length), 2); }
  header[0] = 0x80 | opcode;
  const masked = Buffer.from(data.map((byte, i) => byte ^ mask[i % 4]));
  return Buffer.concat([header, mask, masked]);
}
function wingsCandidates(socketUrl) {
  const url = new URL(socketUrl);
  const hosts = [];
  const add = (host) => { const value = String(host || "").trim(); if (value && !hosts.includes(value)) hosts.push(value); };
  add(process.env.WINGS_CONNECT_HOST);
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(url.hostname) && url.hostname !== "localhost") {
    for (const host of String(process.env.WINGS_INTERNAL_HOSTS || "172.18.0.1,172.17.0.1").split(",")) add(host);
  }
  add(url.hostname);
  return hosts;
}
function connectWingsOnce(socketUrl, connectHost) {
  return new Promise((resolve, reject) => {
    const url = new URL(socketUrl);
    const secure = url.protocol === "wss:" || url.protocol === "https:";
    const port = Number(url.port || (secure ? 443 : 80));
    const key = crypto.randomBytes(16).toString("base64");
    const origin = new URL(pteroBase()).origin;
    const headers = {
      Host: url.host,
      Connection: "Upgrade",
      Upgrade: "websocket",
      "Sec-WebSocket-Version": "13",
      "Sec-WebSocket-Key": key,
      Origin: origin
    };
    const options = { hostname: connectHost, port, path: url.pathname + url.search, headers, timeout: 5000 };
    if (secure) options.servername = url.hostname;
    const req = (secure ? https : http).request(options);
    let settled = false;
    const failOnce = (error) => { if (!settled) { settled = true; reject(error); } };
    req.on("upgrade", (res, socket, head) => {
      const expected = wsAcceptKey(key);
      if (res.headers["sec-websocket-accept"] !== expected) {
        socket.destroy();
        return failOnce(new Error("Handshake Wings tidak valid."));
      }
      settled = true;
      socket.setNoDelay(true);
      const client = {
        socket,
        connectHost,
        readyState: 1,
        onmessage: null,
        onerror: null,
        onclose: null,
        send(text) { if (this.readyState === 1 && !socket.destroyed) socket.write(wsClientFrame(1, text)); },
        close() {
          if (this.readyState !== 1) return;
          this.readyState = 3;
          try { socket.write(wsClientFrame(8, Buffer.from([0x03, 0xe8]))); } catch {}
          try { socket.end(); } catch {}
        }
      };
      let buffer = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
      let fragments = [];
      let fragmentOpcode = 1;
      const emitClose = (code, reason) => {
        if (client.readyState === 3 && client.closeEmitted) return;
        client.readyState = 3;
        client.closeEmitted = true;
        if (client.onclose) client.onclose({ code: code || 1006, reason: reason || "" });
      };
      const parse = () => {
        while (buffer.length >= 2) {
          const fin = (buffer[0] & 0x80) !== 0;
          const opcode = buffer[0] & 0x0f;
          const masked = (buffer[1] & 0x80) !== 0;
          let length = buffer[1] & 0x7f;
          let offset = 2;
          if (length === 126) { if (buffer.length < 4) return; length = buffer.readUInt16BE(2); offset = 4; }
          else if (length === 127) { if (buffer.length < 10) return; length = Number(buffer.readBigUInt64BE(2)); offset = 10; }
          if (length > 4194304) { socket.destroy(); emitClose(1009, "message too large"); return; }
          const maskLength = masked ? 4 : 0;
          if (buffer.length < offset + maskLength + length) return;
          let payload = buffer.subarray(offset + maskLength, offset + maskLength + length);
          if (masked) {
            const mask = buffer.subarray(offset, offset + 4);
            payload = Buffer.from(payload.map((byte, i) => byte ^ mask[i % 4]));
          } else payload = Buffer.from(payload);
          buffer = buffer.subarray(offset + maskLength + length);
          if (opcode === 8) {
            const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1005;
            const reason = payload.subarray(2).toString("utf8");
            try { socket.write(wsClientFrame(8, payload)); } catch {}
            socket.end();
            emitClose(code, reason);
            return;
          }
          if (opcode === 9) { try { socket.write(wsClientFrame(10, payload)); } catch {} continue; }
          if (opcode === 10) continue;
          if (opcode !== 0) fragmentOpcode = opcode;
          fragments.push(payload);
          if (!fin) continue;
          const message = Buffer.concat(fragments);
          fragments = [];
          if (client.onmessage) client.onmessage({ data: fragmentOpcode === 1 ? message.toString("utf8") : message });
        }
      };
      socket.on("data", (chunk) => { buffer = Buffer.concat([buffer, chunk]); parse(); });
      socket.on("error", (error) => { if (client.onerror) client.onerror(error); emitClose(1006, error.code || error.message); });
      socket.on("close", () => emitClose(1006, ""));
      if (buffer.length) parse();
      resolve(client);
    });
    req.on("response", (res) => {
      res.resume();
      const error = new Error("Wings menolak console HTTP " + res.statusCode);
      error.status = res.statusCode;
      error.connectHost = connectHost;
      failOnce(error);
    });
    req.on("timeout", () => {
      const error = new Error("Wings timeout");
      error.code = "ETIMEDOUT";
      error.connectHost = connectHost;
      req.destroy(error);
      failOnce(error);
    });
    req.on("error", (error) => { error.connectHost = connectHost; failOnce(error); });
    req.end();
  });
}
async function connectWings(socketUrl) {
  const errors = [];
  for (const host of wingsCandidates(socketUrl)) {
    try {
      const client = await connectWingsOnce(socketUrl, host);
      console.log("[CONSOLE] Wings terhubung via " + host + " ke " + new URL(socketUrl).host);
      return client;
    } catch (error) {
      errors.push(host + ": " + (error.code || error.status || error.message));
      console.error("[CONSOLE] Wings gagal via " + host + ": " + (error.code || error.status || error.message));
    }
  }
  throw new Error("Koneksi console ke Wings bermasalah (" + errors.join("; ") + ").");
}
async function handleConsoleUpgrade(req, socket) {
  const url = new URL(req.url, "http://localhost");
  const match = url.pathname.match(/^\/api\/servers\/([A-Za-z0-9_-]+)\/console\/ws$/);
  const key = req.headers["sec-websocket-key"];
  if (!match || !key) { socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n"); return; }
  const user = sessionUser(req);
  if (!user) { socket.end("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n"); return; }
  const record = ownServer(user, match[1]);
  if (!record) { socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n"); return; }
  if (record.status !== "active") { socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n"); return; }
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + wsAcceptKey(key) + "\r\n\r\n");
  socket.setNoDelay(true);
  let upstream = null;
  let closed = false;
  let refreshing = false;
  const sendBrowser = (obj) => wsSendText(socket, typeof obj === "string" ? obj : JSON.stringify(obj));
  async function fetchWingsToken() {
    const owner = serverOwner(record);
    if (owner && owner.role !== "creator" && owner.pteroUserId && record.pteroId && !record.pteroOwnerMigrated) {
      try {
        await pteroRequest("application", "/api/application/servers/" + record.pteroId + "/details", { method: "PATCH", body: { name: record.name, user: owner.pteroUserId, description: "ReyCode Cloud - " + owner.email } });
        record.pteroOwnerMigrated = true;
        await saveDb();
        console.log("[CONSOLE] Owner server " + record.identifier + " dimigrasi ke user panel sendiri.");
      } catch (error) {
        console.error("[CONSOLE] Migrasi owner " + record.identifier + " gagal: " + error.message);
      }
    }
    if (owner && owner.role !== "creator" && !clientKeyFor(owner)) {
      try { await ensurePteroUser(owner); } catch (error) { console.error("[CONSOLE] Client key owner " + record.identifier + " belum siap: " + error.message); }
    }
    const ownerKey = clientKeyFor(owner);
    const adminKey = String(process.env.PTERO_CLIENT_KEY || "");
    const attempts = [];
    if (ownerKey) attempts.push({ source: owner.role === "creator" ? "creator" : "user", key: ownerKey });
    if (adminKey && adminKey !== ownerKey) attempts.push({ source: "fallback-owner", key: adminKey });
    if (!attempts.length) throw new Error("Client key panel belum tersedia.");
    let lastError = null;
    for (const attempt of attempts) {
      try {
        const data = await pteroRequest("client", `/api/client/servers/${record.identifier}/websocket`, { key: attempt.key });
        const wings = data.data || {};
        if (!wings.socket || !wings.token) throw new Error("Console Wings tidak tersedia.");
        console.log("[CONSOLE] Token " + record.identifier + " dari key " + attempt.source + ", socket " + new URL(wings.socket).host + ".");
        return wings;
      } catch (error) {
        lastError = error;
        console.error("[CONSOLE] Token " + record.identifier + " key " + attempt.source + " gagal: " + error.message);
        if (attempt.source === "user" && isPanelAuthError(error)) {
          try {
            const fresh = await forceRegenerateClientKey(owner);
            if (fresh) {
              const data = await pteroRequest("client", `/api/client/servers/${record.identifier}/websocket`, { key: fresh });
              const wings = data.data || {};
              if (wings.socket && wings.token) return wings;
            }
          } catch (regenError) {
            lastError = regenError;
            console.error("[CONSOLE] Regenerasi client key " + record.identifier + " gagal: " + regenError.message);
          }
        }
      }
    }
    throw lastError || new Error("Console gagal terhubung.");
  }
  async function refreshToken() {
    if (refreshing || closed || !upstream || upstream.readyState !== 1) return;
    refreshing = true;
    try {
      const fresh = await fetchWingsToken();
      if (fresh.token && upstream && upstream.readyState === 1) upstream.send(JSON.stringify({ event: "auth", args: [fresh.token] }));
    } catch {} finally { refreshing = false; }
  }
  const heartbeat = setInterval(() => {
    wsSendFrame(socket, 9, "");
    if (upstream && upstream.readyState === 1) upstream.send(JSON.stringify({ event: "send stats", args: [null] }));
  }, 25000);
  function cleanup() {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    try { upstream && upstream.close(); } catch {}
    try { socket.end(); } catch {}
  }
  socket.on("close", cleanup);
  socket.on("error", cleanup);
  let buffer = Buffer.alloc(0);
  let fragments = [];
  socket.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 2) {
      const fin = (buffer[0] & 0x80) !== 0;
      const opcode = buffer[0] & 0x0f;
      const masked = (buffer[1] & 0x80) !== 0;
      let length = buffer[1] & 0x7f;
      let offset = 2;
      if (length === 126) { if (buffer.length < 4) return; length = buffer.readUInt16BE(2); offset = 4; }
      else if (length === 127) { if (buffer.length < 10) return; length = Number(buffer.readBigUInt64BE(2)); offset = 10; }
      if (length > 1048576) return cleanup();
      const maskLength = masked ? 4 : 0;
      if (buffer.length < offset + maskLength + length) return;
      let payload = buffer.subarray(offset + maskLength, offset + maskLength + length);
      if (masked) {
        const mask = buffer.subarray(offset, offset + 4);
        payload = Buffer.from(payload.map((byte, i) => byte ^ mask[i % 4]));
      }
      buffer = buffer.subarray(offset + maskLength + length);
      if (opcode === 8) return cleanup();
      if (opcode === 9) { wsSendFrame(socket, 10, payload); continue; }
      if (opcode === 10) continue;
      fragments.push(payload);
      if (!fin) continue;
      const message = Buffer.concat(fragments).toString("utf8");
      fragments = [];
      let parsed = null;
      try { parsed = JSON.parse(message); } catch {}
      if (parsed && parsed.event === "auth") continue;
      if (upstream && upstream.readyState === 1) upstream.send(message);
    }
  });
  try {
    const wings = await fetchWingsToken();
    if (closed) return;
    if (!wings.socket || !wings.token) throw new Error("Console Wings tidak tersedia.");
    upstream = await connectWings(wings.socket);
    if (closed) { upstream.close(); return; }
    upstream.send(JSON.stringify({ event: "auth", args: [wings.token] }));
    upstream.onmessage = (event) => {
      const text = typeof event.data === "string" ? event.data : String(event.data);
      let parsed = null;
      try { parsed = JSON.parse(text); } catch {}
      if (parsed && (parsed.event === "token expiring" || parsed.event === "token expired" || parsed.event === "jwt error")) { refreshToken(); if (parsed.event !== "jwt error") return; }
      if (parsed && parsed.event === "auth success") {
        console.log("[CONSOLE] Auth Wings berhasil untuk " + record.identifier + ".");
        sendBrowser(text);
        upstream.send(JSON.stringify({ event: "send logs", args: [null] }));
        upstream.send(JSON.stringify({ event: "send stats", args: [null] }));
        return;
      }
      if (parsed && parsed.event === "status") console.log("[CONSOLE] Status " + record.identifier + ": " + String(parsed.args?.[0] || ""));
      sendBrowser(text);
    };
    upstream.onerror = (error) => { console.error("[CONSOLE] Socket Wings " + record.identifier + " error: " + (error.code || error.message)); };
    upstream.onclose = (event) => {
      console.error("[CONSOLE] Socket Wings " + record.identifier + " tertutup " + event.code + " " + event.reason);
      if (!closed) { wsSendFrame(socket, 8, Buffer.from([0x03, 0xe8])); cleanup(); }
    };
  } catch (error) {
    sendBrowser({ event: "daemon error", args: [error.message || "Console gagal terhubung."] });
    wsSendFrame(socket, 8, Buffer.from([0x03, 0xf3]));
    cleanup();
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/auth/google")) return await handleGoogleAuth(req, res, url);
    if (url.pathname === "/status" || url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
    if (!["GET", "HEAD"].includes(req.method)) return fail(res, 405, "Method tidak didukung.");
    let pathname = "/";
    try { pathname = decodeURIComponent(url.pathname); } catch { return fail(res, 400, "URL tidak valid."); }
    const publicRoot = path.resolve(ROOT, "public");
    const pageRoutes = { "/": "index.html", "/dashboard": "dashboard/index.html", "/beli": "beli/index.html", "/topup": "topup/index.html", "/panelserver": "panelserver/index.html", "/saldo": "saldo/index.html", "/profile": "profile/index.html", "/panelowner": "panelowner/index.html", "/downloader": "downloader/index.html", "/nokos": "nokos/index.html" };
    const pageFile = pageRoutes[pathname] || (/^\/panelserver\/[A-Za-z0-9_-]+$/.test(pathname) ? "panelserver/index.html" : null);
    const file = pageFile ? path.join(publicRoot, pageFile) : path.resolve(publicRoot, "." + pathname);
    if ((file !== publicRoot && !file.startsWith(publicRoot + path.sep)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      return res.end("Tidak ditemukan");
    }
    const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon" };
    res.writeHead(200, { "Content-Type": types[path.extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "X-Frame-Options": "DENY", "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' https: data:; connect-src 'self' wss:; frame-ancestors 'none'; base-uri 'self'" });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file).pipe(res);
  } catch (error) {
    console.error("[CLOUD]", error);
    if (!res.headersSent) fail(res, error.status || 500, error.message || "Server error.");
  }
});
server.on("upgrade", (req, socket) => { handleConsoleUpgrade(req, socket).catch(() => { try { socket.destroy(); } catch {} }); });
async function migratePanelClientKeys() {
  const targets = db.users.filter((user) => user.role !== "creator" && (user.emailVerified || user.googleSub) && (user.pteroUserId || db.servers.some((server) => server.userId === user.id)));
  panelKeyMigration.state = "running";
  panelKeyMigration.total = targets.length;
  panelKeyMigration.ready = 0;
  panelKeyMigration.failed = 0;
  for (const user of targets) {
    try {
      await ensurePteroUser(user);
      if (clientKeyFor(user)) panelKeyMigration.ready++;
      else {
        panelKeyMigration.failed++;
        panelKeyMigration.lastError = user.pteroClientKeyMessage || "Client key pribadi belum bisa dibuat otomatis. Sementara memakai satu key owner yang sama.";
      }
    } catch (error) {
      panelKeyMigration.failed++;
      panelKeyMigration.lastError = String(error.message || "gagal").slice(0, 300);
      console.error("[PANEL] Migrasi client key " + (user.pteroUsername || user.email) + " gagal: " + error.message);
    }
  }
  panelKeyMigration.state = panelKeyMigration.failed ? "partial" : "done";
  panelKeyMigration.finishedAt = nowIso();
  console.log("[PANEL] Migrasi client key selesai: " + panelKeyMigration.ready + "/" + panelKeyMigration.total + " siap, " + panelKeyMigration.failed + " gagal.");
}
if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log("ReyCode Cloud jalan di " + HOST + ":" + PORT + " " + BASEURL);
    setTimeout(() => ensureAdminPanelAccount().catch((error) => console.error("[PANEL] Buat akun admin reycodeadmin gagal: " + error.message)), 1000);
    setTimeout(() => migratePanelClientKeys().catch((error) => { panelKeyMigration.state = "failed"; panelKeyMigration.finishedAt = nowIso(); console.error("[PANEL] Migrasi client key gagal: " + error.message); }), 1500);
  });
}
module.exports = { server, PACKAGES, RUNTIMES, configured, runBilling, getDb: () => db };
