// The app's own sign-in (no Firebase, no third party): people sign in with a USERNAME and a password. Passwords live in the D1
// `accounts` table as salted PBKDF2 hashes, and a successful sign-in returns a signed session token (HS256 JWT) the app sends with every call.
//
//   POST /v1/auth/login           { username, password }         → { token, uid, username, exp }
//   POST /v1/auth/refresh         (Bearer)                       → a fresh token (also how the app learns an account was disabled / removed)
//   POST /v1/auth/setup           { token, password }            → sets the password from a one-time link, signs in      (first password AND password reset)
//   POST /v1/auth/change          { old, password } (Bearer)     → changes the signed-in person's own password
//   POST /v1/auth/admin/invite    { username, uid?, password? }  → admin: creates a login, or makes a reset link for an existing one; returns { uid, setupToken } (or sets the password)
//   POST /v1/auth/admin/rename    { uid, username }              → admin: changes someone's username
//   POST /v1/auth/admin/remove    { uid }                        → admin: deletes someone's login
// Setup/reset tokens are random, stored only as a hash, valid 7 days and single use. Five wrong passwords in a row lock the account for 10 minutes.
const MAX_ITER = 100000                             // PBKDF2 rounds (the most Workers allows); lower it with the PBKDF2_ITER variable if the free plan's CPU limit complains
const TOKEN_DAYS = 7
const SETUP_DAYS = 7
const MAX_FAILS = 5, LOCK_MS = 10 * 60e3

const enc = new TextEncoder()
const toHex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
const fromHex = (h) => Uint8Array.from(h.match(/../g) || [], x => parseInt(x, 16))
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64u = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)) }
const randHex = (n) => toHex(crypto.getRandomValues(new Uint8Array(n)))
const sha256Hex = async (s) => toHex(await crypto.subtle.digest('SHA-256', enc.encode(s)))
const iterations = (env) => { const n = parseInt(env.PBKDF2_ITER, 10); return Number.isFinite(n) ? Math.min(MAX_ITER, Math.max(10000, n)) : MAX_ITER }

async function pbkdf2(password, saltHex, iter) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
  return toHex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations: iter }, key, 256))
}
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0 }

// ── session tokens ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const hmacKey = (secret) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])

export async function signToken(secret, uid, username) {
  const now = Math.floor(Date.now() / 1000)
  const head = b64u(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })))
  const body = b64u(enc.encode(JSON.stringify({ sub: uid, usr: username, iat: now, exp: now + TOKEN_DAYS * 86400 })))
  const sig = b64u(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(`${head}.${body}`)))
  return { token: `${head}.${body}.${sig}`, exp: now + TOKEN_DAYS * 86400 }
}

// → { uid, username } for a valid, unexpired token, or null
export async function verifyToken(token, secret) {
  try {
    if (!secret) return null
    const [h, p, s] = String(token || '').split('.')
    if (!h || !p || !s) return null
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), unb64u(s), enc.encode(`${h}.${p}`))
    if (!ok) return null
    const claims = JSON.parse(new TextDecoder().decode(unb64u(p)))
    if (!claims.sub || claims.exp <= Math.floor(Date.now() / 1000)) return null
    return { uid: claims.sub, username: claims.usr || '' }
  } catch { return null }
}

// ── accounts ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export class AuthError extends Error { constructor(status, code, message) { super(message || code); this.status = status; this.code = code } }
const fail = (status, code, msg) => { throw new AuthError(status, code, msg) }
const cleanName = (u) => String(u || '').trim().toLowerCase()
const checkName = (u) => { if (!/^[a-z0-9][a-z0-9._@-]{2,63}$/.test(u)) fail(400, 'invalid-argument', 'A username is 3-64 letters, digits or . _ - @ (no spaces).') }
const checkPassword = (p) => {
  if (typeof p !== 'string' || p.length < 8) fail(400, 'weak-password', 'Use at least 8 characters for the password.')
  if (p.length > 200) fail(400, 'invalid-argument', 'Password is too long.')
}

async function isActive(env, uid) {                  // an admin can switch a person off in Users → they can no longer sign in or refresh
  const row = await env.DB.prepare("SELECT data FROM docs WHERE col = 'users' AND id = ?").bind(uid).first()
  if (!row) return false
  try { return JSON.parse(row.data).active !== false } catch { return true }
}

async function startSession(env, acct) {
  const t = await signToken(env.SESSION_SECRET, acct.uid, acct.username)
  return { token: t.token, exp: t.exp, uid: acct.uid, username: acct.username }
}

async function setPassword(env, username, password) {
  checkPassword(password)
  const iter = iterations(env)
  const salt = randHex(16)
  const hash = await pbkdf2(password, salt, iter)
  await env.DB.prepare('UPDATE accounts SET salt = ?, hash = ?, iter = ?, setup_hash = NULL, setup_exp = 0, fails = 0, locked_until = 0 WHERE username = ?').bind(salt, hash, iter, username).run()
}

async function login(body, env) {
  const username = cleanName(body.username), password = String(body.password || '')
  const acct = await env.DB.prepare('SELECT * FROM accounts WHERE username = ?').bind(username).first()
  const bad = () => fail(401, 'wrong-credentials', 'Invalid username or password.')
  if (!acct || !acct.hash) { await pbkdf2(password, '00'.repeat(16), iterations(env)); bad() }      // same effort for unknown names, so timing does not reveal who has an account
  if (acct.locked_until > Date.now()) fail(429, 'too-many-attempts', 'Too many wrong passwords — try again in a few minutes.')
  const ok = same(await pbkdf2(password, acct.salt, acct.iter), acct.hash)
  if (!ok) {
    const fails = (acct.fails || 0) + 1
    await env.DB.prepare('UPDATE accounts SET fails = ?, locked_until = ? WHERE username = ?').bind(fails >= MAX_FAILS ? 0 : fails, fails >= MAX_FAILS ? Date.now() + LOCK_MS : 0, username).run()
    bad()
  }
  if (acct.fails) await env.DB.prepare('UPDATE accounts SET fails = 0, locked_until = 0 WHERE username = ?').bind(username).run()
  if (!(await isActive(env, acct.uid))) fail(403, 'account-disabled', 'Your account has been disabled. Contact your administrator.')
  return startSession(env, acct)
}

async function refresh(session, env) {
  if (!session) fail(401, 'unauthenticated', 'Sign in again.')
  const acct = await env.DB.prepare('SELECT uid, username FROM accounts WHERE uid = ?').bind(session.uid).first()
  if (!acct) fail(401, 'unauthenticated', 'This login no longer exists.')
  if (!(await isActive(env, acct.uid))) fail(403, 'account-disabled', 'Your account has been disabled. Contact your administrator.')
  return startSession(env, acct)
}

async function setup(body, env) {
  const tokenHash = await sha256Hex(String(body.token || ''))
  const acct = await env.DB.prepare('SELECT * FROM accounts WHERE setup_hash = ? AND setup_exp > ?').bind(tokenHash, Date.now()).first()
  if (!acct) fail(400, 'invalid-link', 'This link has expired or was already used. Ask your administrator for a new one.')
  await setPassword(env, acct.username, body.password)
  if (!(await isActive(env, acct.uid))) fail(403, 'account-disabled', 'Your account has been disabled. Contact your administrator.')
  return startSession(env, acct)
}

async function change(body, session, env) {
  if (!session) fail(401, 'unauthenticated', 'Sign in again.')
  const acct = await env.DB.prepare('SELECT * FROM accounts WHERE uid = ?').bind(session.uid).first()
  if (!acct || !acct.hash || !same(await pbkdf2(String(body.old || ''), acct.salt, acct.iter), acct.hash)) fail(400, 'wrong-credentials', 'The current password is not right.')
  await setPassword(env, acct.username, body.password)
  return { ok: true }
}

// admin: make a login, or (for an existing one) a fresh one-time link. With a password the login works at once; without, a link token is returned.
async function invite(body, env) {
  const username = cleanName(body.username)
  checkName(username)
  let acct = await env.DB.prepare('SELECT * FROM accounts WHERE username = ?').bind(username).first()
  if (!acct) {
    const uid = body.uid || randHex(14)
    const taken = await env.DB.prepare('SELECT username FROM accounts WHERE uid = ?').bind(uid).first()
    if (taken) fail(409, 'username-already-in-use', 'That person already has a login under another username.')
    await env.DB.prepare('INSERT INTO accounts (username, uid, created) VALUES (?, ?, ?)').bind(username, uid, Date.now()).run()
    acct = { username, uid }
  } else if (!body.uid || body.uid !== acct.uid) fail(409, 'username-already-in-use', 'That username is already taken.')      // an existing login is only touched when its own uid is given (reset), never by creating a "new" person with the same name
  if (body.password) { await setPassword(env, username, body.password); return { uid: acct.uid, username } }
  const raw = randHex(24)
  await env.DB.prepare('UPDATE accounts SET setup_hash = ?, setup_exp = ?, fails = 0, locked_until = 0 WHERE username = ?').bind(await sha256Hex(raw), Date.now() + SETUP_DAYS * 86400e3, username).run()
  return { uid: acct.uid, username, setupToken: raw }
}

async function rename(body, env) {
  const username = cleanName(body.username)
  checkName(username)
  if (await env.DB.prepare('SELECT 1 AS x FROM accounts WHERE username = ? AND uid <> ?').bind(username, String(body.uid)).first()) fail(409, 'username-already-in-use', 'That username is already taken.')
  await env.DB.prepare('UPDATE accounts SET username = ? WHERE uid = ?').bind(username, String(body.uid)).run()
  return { ok: true, username }
}

async function remove(body, env) {
  await env.DB.prepare('DELETE FROM accounts WHERE uid = ?').bind(String(body.uid || '')).run()
  return { ok: true }
}

// → a result object for /v1/auth/* (the router in index.js turns thrown AuthErrors into replies);
//   `session` = the verified token ({ uid, username }) or null, `ctx.role` = the caller's role from the users collection
export async function handleAuth(path, body, session, ctx, env) {
  if (!env.SESSION_SECRET) fail(500, 'not-configured', 'The server has no session secret yet.')
  switch (path) {
    case '/v1/auth/login': return login(body, env)
    case '/v1/auth/refresh': return refresh(session, env)
    case '/v1/auth/setup': return setup(body, env)
    case '/v1/auth/change': return change(body, session, env)
    case '/v1/auth/admin/invite': case '/v1/auth/admin/rename': case '/v1/auth/admin/remove':
      if (!(ctx.uid && ctx.role === 'admin')) fail(403, 'permission-denied', 'Only an administrator can do that.')
      return path.endsWith('invite') ? invite(body, env) : path.endsWith('rename') ? rename(body, env) : remove(body, env)
    default: fail(404, 'not-found', 'Unknown endpoint')
  }
}
