const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = __dirname;
const DB_FILE = path.join(ROOT, "database", "db.json");
const VERSION = "1.2.0";
const PACKAGES = {
  mini: { id: "mini", name: "Mini", ram: 1024, cpu: 100, disk: 3072, monthly: 2500, hourly: 10 },
  nano: { id: "nano", name: "Nano", ram: 2048, cpu: 150, disk: 5120, monthly: 4500, hourly: 15 },
  basic: { id: "basic", name: "Basic", ram: 3072, cpu: 200, disk: 8192, monthly: 6500, hourly: 20 },
  standard: { id: "standard", name: "Standard", ram: 4096, cpu: 250, disk: 10240, monthly: 8500, hourly: 25 },
  pro: { id: "pro", name: "Pro", ram: 5120, cpu: 300, disk: 12288, monthly: 11500, hourly: 35 },
  ultra: { id: "ultra", name: "Ultra", ram: 6144, cpu: 350, disk: 15360, monthly: 14500, hourly: 45 }
};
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
let appConfig = {};
try { appConfig = require(path.join(ROOT, "config.js")); } catch { try { appConfig = require(path.join(ROOT, "..", "config.js")); } catch {} }
const HOST = String(process.env.HOST || appConfig.host || "0.0.0.0");
const PORT = Number(process.env.PORT || process.env.SERVER_PORT || appConfig.port || 3000);
const BASEURL = String(process.env.BASEURL || appConfig.baseurl || "cloud.reycode.loc.cc");

function emptyDb() {
  return { users: [], sessions: [], orders: [], servers: [], transactions: [], oauthStates: [] };
}
function loadDb() {
  for (const file of [DB_FILE, DB_FILE + ".bak"]) {
    try {
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      const result = { ...emptyDb(), ...data };
      for (const key of Object.keys(emptyDb())) if (!Array.isArray(result[key])) result[key] = [];
      return result;
    } catch {}
  }
  return emptyDb();
}
let db = loadDb();
let saveQueue = Promise.resolve();
function saveDb() {
  const snapshot = JSON.stringify(db, null, 2);
  const task = saveQueue.then(async () => {
    await fs.promises.mkdir(path.dirname(DB_FILE), { recursive: true });
    const tmp = DB_FILE + "." + process.pid + ".tmp";
    await fs.promises.writeFile(tmp, snapshot);
    if (fs.existsSync(DB_FILE)) await fs.promises.copyFile(DB_FILE, DB_FILE + ".bak").catch(() => {});
    await fs.promises.rename(tmp, DB_FILE);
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
function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, avatar: user.avatar || "", googleLinked: Boolean(user.googleSub), role: user.role, balance: user.balance, trialUsed: Boolean(user.trialUsed), createdAt: user.createdAt };
}
function addTransaction(user, amount, type, note, ref = "") {
  const item = { id: id("trx_"), userId: user.id, amount, type, note, ref, balanceAfter: user.balance, createdAt: nowIso() };
  db.transactions.push(item);
  if (db.transactions.length > 5000) db.transactions = db.transactions.slice(-5000);
  return item;
}
function creatorEmail() {
  return String(process.env.CREATOR_EMAIL || process.env.Email_Creator || "").trim().toLowerCase();
}
function ensureCreator() {
  const email = creatorEmail();
  const password = String(process.env.CREATOR_PASSWORD || process.env.Password_Creator || "");
  if (!email) return;
  let user = db.users.find((item) => item.email === email);
  if (!user) {
    user = { id: id("usr_"), name: "ReyCode", email, passwordHash: password ? hashPassword(password) : "", role: "creator", balance: 0, trialUsed: true, createdAt: nowIso() };
    db.users.push(user);
    saveDb();
    return;
  }
  const changed = user.role !== "creator";
  user.role = "creator";
  if (password && !verifyPassword(password, user.passwordHash)) {
    user.passwordHash = hashPassword(password);
    db.sessions = db.sessions.filter((item) => item.userId !== user.id);
    saveDb();
  } else if (changed) {
    saveDb();
  }
}
ensureCreator();

function configured() {
  return {
    pteroUrl: Boolean(String(process.env.PTERO_URL || "").trim()),
    pteroApiKey: Boolean(String(process.env.PTERO_API_KEY || "").trim()),
    pteroClientKey: Boolean(String(process.env.PTERO_CLIENT_KEY || "").trim()),
    meldapay: Boolean(String(process.env.MELDAPAY_APIKEY || "").trim()),
    creator: Boolean(creatorEmail() && String(process.env.CREATOR_PASSWORD || process.env.Password_Creator || "")),
    google: Boolean(String(process.env.GOOGLE_CLIENT_ID || "").trim() && String(process.env.GOOGLE_CLIENT_SECRET || "").trim())
  };
}
function pteroBase() {
  return String(process.env.PTERO_URL || "").trim().replace(/\/$/, "");
}
async function pteroRequest(kind, pathname, options = {}) {
  const base = pteroBase();
  const key = kind === "client" ? process.env.PTERO_CLIENT_KEY : process.env.PTERO_API_KEY;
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
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch {}
  if (!response.ok) {
    const detail = json.errors?.[0]?.detail || json.errors?.[0]?.code || json.message || ("HTTP " + response.status);
    throw new Error("Pterodactyl: " + detail);
  }
  return json;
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
      user: Number(process.env.PTERO_USER_ID || 1),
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
    created.allocationPort = allocations.find((item) => item.attributes?.is_default)?.attributes?.port || allocations[0]?.attributes?.port || null;
  } catch {
    created.allocationPort = null;
  }
  return created;
}
async function deletePteroServer(server) {
  if (!server.pteroId) return;
  await pteroRequest("application", `/api/application/servers/${server.pteroId}`, { method: "DELETE" });
}
async function pteroPower(identifier, signal) {
  if (!identifier) return;
  await pteroRequest("client", `/api/client/servers/${identifier}/power`, { method: "POST", body: { signal } });
}
async function meldapayRequest(endpoint, params) {
  const apikey = String(process.env.MELDAPAY_APIKEY || "").trim();
  if (!apikey) throw new Error("MELDAPAY_APIKEY belum diisi di .env server ReyCode Cloud.");
  const query = new URLSearchParams({ apikey, ...params });
  const response = await fetch("https://meldapay.com/api" + endpoint + "?" + query.toString(), { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30000) }).catch(() => { throw new Error("MeldaPay tidak merespons, coba lagi yaa."); });
  const text = await response.text();
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch { throw new Error("Respons MeldaPay tidak valid."); }
  if (!response.ok || json.error) throw new Error(json.error || json.message || ("MeldaPay HTTP " + response.status));
  return json.data && typeof json.data === "object" ? { ...json, ...json.data } : json;
}

async function stopServerRecord(server, status) {
  server.status = status;
  server.updatedAt = nowIso();
  if (!server.identifier) return;
  try {
    await pteroPower(server.identifier, "stop");
    server.stopPending = false;
  } catch {
    server.stopPending = true;
  }
}
async function runBilling() {
  const now = Date.now();
  let changed = false;
  for (const server of [...db.servers]) {
    if (server.status === "expired" && server.stopPending) {
      await stopServerRecord(server, "expired");
      changed = true;
    }
    if (server.status === "expired" && server.graceUntil && Date.parse(server.graceUntil) <= now) {
      try {
        await deletePteroServer(server);
        db.servers = db.servers.filter((item) => item.id !== server.id);
      } catch {}
      changed = true;
      continue;
    }
    if (server.status !== "active") continue;
    const user = db.users.find((item) => item.id === server.userId);
    if (!user) continue;
    if (server.billing === "hourly") {
      while (server.nextChargeAt && Date.parse(server.nextChargeAt) <= now && server.status === "active") {
        const price = PACKAGES[server.packageId]?.hourly || 0;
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

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin" });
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
  const ip = String(req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown").split(",")[0].trim();
  const bucketKey = key + ":" + ip;
  const now = Date.now();
  const bucket = (rateBuckets.get(bucketKey) || []).filter((time) => now - time < windowMs);
  if (bucket.length >= limit) throw httpError(429, "Terlalu banyak percobaan, tunggu sebentar yaa.");
  bucket.push(now);
  rateBuckets.set(bucketKey, bucket);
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
      try { resolve(JSON.parse(text)); } catch { reject(httpError(400, "JSON tidak valid.")); }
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
  if (!user) fail(res, 401, "Login dulu yaa.");
  return user;
}
function publicServer(server) {
  const pack = PACKAGES[server.packageId] || {};
  return { id: server.id, name: server.name, packageId: server.packageId, packageName: pack.name || server.packageId, runtime: server.runtime, billing: server.billing, identifier: server.identifier, allocationPort: server.allocationPort || null, status: server.status, createdAt: server.createdAt, expiresAt: server.expiresAt, nextChargeAt: server.nextChargeAt, graceUntil: server.graceUntil, ram: pack.ram, cpu: pack.cpu, disk: pack.disk };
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
async function refreshOrderOnce(order) {
  const data = await meldapayRequest("/invoice/status", { invoice_id: order.invoiceId });
  const rawStatus = String(data.status || data.payment_status || order.status || "pending").toLowerCase();
  order.status = ["paid", "success", "settlement", "completed"].includes(rawStatus) ? "paid" : rawStatus;
  if (data.total) order.total = Number(data.total);
  if (data.fee !== undefined) order.fee = Number(data.fee || 0);
  if (data.expired_at) order.expiredAt = data.expired_at;
  if (order.status === "paid" && !order.appliedAt) {
    const user = db.users.find((item) => item.id === order.userId);
    if (!user) throw new Error("User order tidak ditemukan.");
    user.balance += order.amount;
    addTransaction(user, order.amount, "topup", "Topup saldo QRIS", order.id);
    order.appliedAt = nowIso();
    order.paidAt = order.paidAt || nowIso();
  }
  await saveDb();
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
function redirectHome(res, query) {
  res.writeHead(302, { Location: "/?" + query, "Cache-Control": "no-store" });
  res.end();
}
async function handleGoogleAuth(req, res, url) {
  const clientId = String(process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = String(process.env.GOOGLE_CLIENT_SECRET || "").trim();
  if (url.pathname === "/auth/google" && req.method === "GET") {
    if (!clientId || !clientSecret) return redirectHome(res, "authError=" + encodeURIComponent("Login Google belum dikonfigurasi owner."));
    const state = crypto.randomBytes(32).toString("hex");
    db.oauthStates = (db.oauthStates || []).filter((item) => Date.parse(item.expiresAt) > Date.now());
    db.oauthStates.push({ stateHash: tokenHash(state), expiresAt: new Date(Date.now() + 10 * 60000).toISOString() });
    await saveDb();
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
      const stateRecord = (db.oauthStates || []).find((item) => item.stateHash === tokenHash(state) && Date.parse(item.expiresAt) > Date.now());
      db.oauthStates = (db.oauthStates || []).filter((item) => item.stateHash !== tokenHash(state));
      if (!code || !state || state !== cookieState || !stateRecord) throw new Error("Sesi login Google tidak valid, coba lagi yaa.");
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: googleRedirectUri(), grant_type: "authorization_code" })
      });
      const tokenJson = await tokenResponse.json().catch(() => ({}));
      if (!tokenResponse.ok || !tokenJson.access_token) throw new Error("Google menolak kode login, coba lagi yaa.");
      const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: "Bearer " + tokenJson.access_token, Accept: "application/json" } });
      const profile = await profileResponse.json().catch(() => ({}));
      const email = String(profile.email || "").trim().toLowerCase();
      const googleSub = String(profile.sub || "");
      if (!profileResponse.ok || !googleSub || !email || !(profile.email_verified === true || profile.email_verified === "true")) throw new Error("Email Google belum terverifikasi.");
      let user = db.users.find((item) => item.googleSub === googleSub) || db.users.find((item) => item.email === email);
      if (!user) {
        user = { id: id("usr_"), name: String(profile.name || email.split("@")[0]).slice(0, 60), email, passwordHash: "", googleSub, avatar: String(profile.picture || ""), role: email === creatorEmail() ? "creator" : "member", balance: 0, trialUsed: email === creatorEmail(), createdAt: nowIso() };
        db.users.push(user);
      } else {
        user.googleSub = googleSub;
        user.avatar = String(profile.picture || user.avatar || "");
        if (!user.name) user.name = String(profile.name || email.split("@")[0]).slice(0, 60);
        if (email === creatorEmail()) user.role = "creator";
      }
      createSession(req, res, user);
      const sessionCookie = res.getHeader("Set-Cookie");
      res.setHeader("Set-Cookie", [sessionCookie, clearState]);
      await saveDb();
      return redirectHome(res, "login=google");
    } catch (error) {
      await saveDb().catch(() => {});
      res.setHeader("Set-Cookie", clearState);
      return redirectHome(res, "authError=" + encodeURIComponent(error.message || "Login Google gagal."));
    }
  }
  return fail(res, 404, "Endpoint tidak ditemukan.");
}

async function handleApi(req, res, url) {
  if (url.pathname === "/status" && req.method === "GET") {
    return ok(res, { name: "ReyCode Cloud", version: VERSION, host: HOST, port: PORT, baseurl: BASEURL, configured: configured(), packages: Object.values(PACKAGES), runtimes: Object.values(RUNTIMES).map(({ id, name }) => ({ id, name })), time: nowIso() });
  }
  if (url.pathname === "/api/auth/register" && req.method === "POST") {
    rateLimit(req, "register", 10, 3600000);
    const body = await readBody(req);
    const name = String(body.name || "").trim().slice(0, 60);
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 6 || password.length > 128) return fail(res, 400, "Nama, email valid, dan password 6-128 karakter wajib diisi.");
    if (email === creatorEmail()) return fail(res, 403, "Email owner khusus, masuk pakai akun owner yaa.");
    if (db.users.some((item) => item.email === email)) return fail(res, 409, "Email sudah terdaftar, login aja yaa.");
    const user = { id: id("usr_"), name, email, passwordHash: hashPassword(password), role: "member", balance: 0, trialUsed: false, createdAt: nowIso() };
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
    if (!user || !verifyPassword(body.password || "", user.passwordHash)) return fail(res, 401, "Email atau password salah.");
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
      orders: db.orders.filter((item) => item.userId === user.id).slice(-20).reverse()
    });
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
    const serverName = String(body.name || (user.name + " Server")).trim().slice(0, 60) || "ReyCode Server";
    if (!pack || !runtime || !["monthly", "hourly", "trial"].includes(billing)) return fail(res, 400, "Paket, runtime, atau masa aktif tidak ditemukan.");
    if (billing === "trial" && (pack.id !== "nano" || user.trialUsed)) return fail(res, 400, "Gratis 3 hari hanya paket Nano dan 1x per akun.");
    const price = billing === "monthly" ? pack.monthly : billing === "hourly" ? pack.hourly : 0;
    if (user.balance < price) return fail(res, 400, "Saldo tidak cukup, topup dulu yaa.");
    user.balance -= price;
    if (billing === "trial") user.trialUsed = true;
    addTransaction(user, -price, billing, (billing === "trial" ? "Gratis 3 hari " : "Beli paket ") + pack.name);
    await saveDb();
    try {
      const created = await createPteroServer(user, pack, runtime, serverName);
      const alloc = { port: created.allocationPort || created.relationships?.allocations?.data?.[0]?.attributes?.port || null };
      const server = {
        id: id("srv_"), userId: user.id, name: serverName, packageId: pack.id, runtime: runtime.id, billing,
        pteroId: created.id, identifier: created.identifier, allocationPort: alloc.port || null,
        status: "active", createdAt: nowIso(), updatedAt: nowIso(),
        expiresAt: billing === "monthly" ? new Date(Date.now() + 30 * 86400000).toISOString() : billing === "trial" ? new Date(Date.now() + 3 * 86400000).toISOString() : new Date(Date.now() + 3600000).toISOString(),
        nextChargeAt: billing === "hourly" ? new Date(Date.now() + 3600000).toISOString() : null,
        graceUntil: null
      };
      db.servers.push(server);
      await saveDb();
      return ok(res, { server: publicServer(server), user: publicUser(user) });
    } catch (error) {
      user.balance += price;
      if (billing === "trial") user.trialUsed = false;
      addTransaction(user, price, "refund", "Refund gagal buat server " + pack.name);
      await saveDb();
      return fail(res, 502, error.message);
    }
  }
  const serverMatch = url.pathname.match(/^\/api\/servers\/([A-Za-z0-9_-]+)(?:\/(power|resources|files|upload|decompress|command|console|startup|renew|download|delete-file))?$/);
  if (serverMatch) {
    const server = ownServer(user, serverMatch[1]);
    if (!server) return fail(res, 404, "Server tidak ditemukan.");
    const action = serverMatch[2] || "";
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
        if (!["monthly", "hourly"].includes(billing)) return fail(res, 400, "Perpanjang hanya bulanan atau per jam.");
        const pack = PACKAGES[server.packageId];
        const price = billing === "monthly" ? pack.monthly : pack.hourly;
        if (user.balance < price) return fail(res, 400, "Saldo tidak cukup, topup dulu yaa.");
        user.balance -= price;
        const base = Math.max(Date.now(), Date.parse(server.expiresAt || "") || 0);
        server.billing = billing;
        server.status = "active";
        server.stopPending = false;
        server.graceUntil = null;
        server.expiresAt = new Date(base + (billing === "monthly" ? 30 * 86400000 : 3600000)).toISOString();
        server.nextChargeAt = billing === "hourly" ? server.expiresAt : null;
        server.updatedAt = nowIso();
        addTransaction(user, -price, "renew", "Perpanjang " + server.name, server.id);
        await saveDb();
        return ok(res, { server: publicServer(server), user: publicUser(user) });
      }
      if (action === "power" && req.method === "POST") {
        const body = await readBody(req);
        if (!["start", "stop", "restart", "kill"].includes(body.signal)) return fail(res, 400, "Aksi power tidak valid.");
        if (server.status !== "active" && body.signal === "start") return fail(res, 400, "Masa aktif habis, perpanjang dulu yaa.");
        await pteroPower(server.identifier, body.signal);
        return ok(res, { signal: body.signal });
      }
      if (action === "resources" && req.method === "GET") {
        try {
          const data = await pteroRequest("client", `/api/client/servers/${server.identifier}/resources`);
          return ok(res, data.attributes || {});
        } catch (error) {
          if (/installation|installing/i.test(error.message)) return ok(res, { current_state: "installing", is_suspended: false, resources: { memory_bytes: 0, cpu_absolute: 0, disk_bytes: 0, network_rx_bytes: 0, network_tx_bytes: 0, uptime: 0 } });
          throw error;
        }
      }
      if (action === "files" && req.method === "GET") {
        const directory = url.searchParams.get("directory") || "/";
        const data = await pteroRequest("client", `/api/client/servers/${server.identifier}/files/list?directory=${encodeURIComponent(directory)}`);
        return ok(res, { directory, files: (data.data || []).map((item) => item.attributes) });
      }
      if (action === "upload" && req.method === "POST") {
        rateLimit(req, "upload:" + user.id, 30, 3600000);
        const raw = await readRaw(req);
        const parts = parseMultipart(raw, req.headers["content-type"]);
        const file = parts.find((item) => item.filename);
        if (!file) return fail(res, 400, "Pilih file dulu yaa.");
        const signed = await pteroRequest("client", `/api/client/servers/${server.identifier}/files/upload`);
        const uploadUrl = signed.attributes?.url;
        if (!uploadUrl) throw new Error("URL upload Pterodactyl tidak tersedia.");
        const directory = String(url.searchParams.get("directory") || "/").slice(0, 300);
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
        await pteroRequest("client", `/api/client/servers/${server.identifier}/files/decompress`, { method: "POST", body: { root: String(body.root || "/").slice(0, 300), file } });
        return ok(res, { extracted: file });
      }
      if (action === "download" && req.method === "GET") {
        const file = String(url.searchParams.get("file") || "");
        if (!file) return fail(res, 400, "File kosong.");
        const data = await pteroRequest("client", `/api/client/servers/${server.identifier}/files/download?file=${encodeURIComponent(file)}`);
        return ok(res, { url: data.attributes?.url || "" });
      }
      if (action === "delete-file" && req.method === "POST") {
        const body = await readBody(req);
        const file = path.basename(String(body.file || ""));
        if (!file) return fail(res, 400, "File kosong.");
        await pteroRequest("client", `/api/client/servers/${server.identifier}/files/delete`, { method: "POST", body: { root: String(body.root || "/").slice(0, 300), files: [file] } });
        return ok(res, { deleted: file });
      }
      if (action === "command" && req.method === "POST") {
        const body = await readBody(req);
        const command = String(body.command || "").trim().slice(0, 500);
        if (!command) return fail(res, 400, "Command kosong.");
        await pteroRequest("client", `/api/client/servers/${server.identifier}/command`, { method: "POST", body: { command } });
        return ok(res, { command });
      }
      if (action === "console" && req.method === "GET") {
        const data = await pteroRequest("client", `/api/client/servers/${server.identifier}/websocket`);
        return ok(res, data.data || {});
      }
      if (action === "startup" && req.method === "GET") {
        const data = await pteroRequest("client", `/api/client/servers/${server.identifier}`);
        const attr = data.attributes || {};
        return ok(res, { invocation: attr.invocation, dockerImage: attr.docker_image, limits: attr.limits, variables: (attr.relationships?.variables?.data || []).map((item) => ({ name: item.attributes.name, env: item.attributes.env_variable, value: /key|token|secret|password|custom_environment/i.test(item.attributes.env_variable) ? "••••••" : item.attributes.server_value })) });
      }
    } catch (error) {
      return fail(res, error.status || 502, error.message);
    }
  }
  if (url.pathname === "/api/owner" || url.pathname.startsWith("/api/owner/")) {
    if (user.role !== "creator") return fail(res, 403, "Khusus owner.");
    if (url.pathname === "/api/owner" && req.method === "GET") {
      return ok(res, { users: db.users.map(publicUser), servers: db.servers.map(publicServer), transactions: db.transactions.slice(-100).reverse(), configured: configured() });
    }
    if (url.pathname === "/api/owner/balance" && req.method === "POST") {
      const body = await readBody(req);
      const target = db.users.find((item) => item.id === body.userId || item.email === String(body.email || "").toLowerCase());
      const amount = Number(body.amount || 0);
      if (!target || !Number.isInteger(amount) || amount === 0) return fail(res, 400, "User atau nominal tidak valid.");
      if (target.balance + amount < 0) return fail(res, 400, "Saldo user tidak cukup untuk dikurangi segitu.");
      target.balance += amount;
      addTransaction(target, amount, "owner", "Saldo manual owner");
      await saveDb();
      return ok(res, { user: publicUser(target) });
    }
  }
  return fail(res, 404, "Endpoint tidak ditemukan.");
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
    const file = pathname === "/" ? path.join(publicRoot, "index.html") : path.resolve(publicRoot, "." + pathname);
    if ((file !== publicRoot && !file.startsWith(publicRoot + path.sep)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      return res.end("Tidak ditemukan");
    }
    const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon" };
    res.writeHead(200, { "Content-Type": types[path.extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin" });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file).pipe(res);
  } catch (error) {
    console.error("[CLOUD]", error);
    if (!res.headersSent) fail(res, error.status || 500, error.message || "Server error.");
  }
});
if (require.main === module) {
  server.listen(PORT, HOST, () => console.log("ReyCode Cloud jalan di " + HOST + ":" + PORT + " " + BASEURL));
}
module.exports = { server, PACKAGES, RUNTIMES, configured, runBilling, getDb: () => db };
