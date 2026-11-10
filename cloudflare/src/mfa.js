// Two-step sign-in (TOTP, RFC 6238) for HR staff, kept entirely on the server.
//   mfa_secret/<uid>      { secret, enabled, enrolledAt, lastStep, fails, lockUntil, backup: [sha256 of unused codes] }
//   mfa_pass/<sha256(p)>  { uid, exp }       p is a random pass the browser keeps and sends as X-MFA; valid 12 hours
// Neither collection is in rules.js, so the browser can never read or write them through /v1/list|get|commit.
// Only people whose employer is UIPL are subject to it: contractors from other organisations are outside HR compliance.
import { HR_STAFF, logAudit } from './hrprivacy.js'

const PASS_TTL = 12 * 3600 * 1000
const MAX_FAILS = 5, LOCK_MS = 15 * 60 * 1000
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

const b32enc = (bytes) => { let bits = '', out = ''; for (const b of bytes) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return out }
const b32dec = (s) => { let bits = ''; for (const c of s.replace(/=+$/, '').toUpperCase()) bits += B32.indexOf(c).toString(2).padStart(5, '0'); const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return new Uint8Array(out) }
const hex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
export const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
const randHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)))

async function hotp(secretBytes, counter) {
  const key = await crypto.subtle.importKey('raw', secretBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
  const msg = new ArrayBuffer(8); new DataView(msg).setUint32(4, counter >>> 0); new DataView(msg).setUint32(0, Math.floor(counter / 4294967296))
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg))
  const o = h[19] & 15
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]
  return String(n % 1000000).padStart(6, '0')
}
// returns the matching time step (within ±1 of now) or null
export async function totpStep(secret, code, now = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null
  const bytes = b32dec(secret), step = Math.floor(now / 30000)
  for (const s of [step, step - 1, step + 1]) if (await hotp(bytes, s) === code) return s
  return null
}

const getDoc = async (env, col, id) => { const r = await env.DB.prepare('SELECT data FROM docs WHERE col = ? AND id = ?').bind(col, id).first(); try { return r ? JSON.parse(r.data) : null } catch { return null } }
const putDoc = (env, col, id, data) => env.DB.prepare('INSERT INTO docs (col, id, data, v, u) VALUES (?, ?, ?, 1, ?) ON CONFLICT(col, id) DO UPDATE SET data = excluded.data, v = docs.v + 1, u = excluded.u').bind(col, id, JSON.stringify(data), Date.now()).run()
const delDoc = (env, col, id) => env.DB.prepare('DELETE FROM docs WHERE col = ? AND id = ?').bind(col, id).run()

export const isExternal = (ctx) => !!ctx.org && ctx.org !== 'UIPL'
const subject = (ctx) => !!ctx.provisioned && HR_STAFF.includes(ctx.role) && !isExternal(ctx)

async function settings(env) { return (await getDoc(env, 'company_settings', 'security')) || {} }

// Called for every request: marks the caller as needing the second step (ctx.mfaPending) when it applies and no valid pass came with it.
export async function applyMfa(req, env, ctx) {
  if (!subject(ctx)) return
  const [sec, st] = await Promise.all([getDoc(env, 'mfa_secret', ctx.uid), settings(env)])
  ctx.mfaEnrolled = !!sec?.enabled; ctx.mfaEnforce = !!st.mfaEnforce
  if (!ctx.mfaEnrolled && !ctx.mfaEnforce) return
  const pass = req.headers.get('X-MFA') || ''
  if (/^[0-9a-f]{64}$/.test(pass)) {
    const row = await getDoc(env, 'mfa_pass', await sha256(pass))
    if (row && row.uid === ctx.uid && row.exp > Date.now()) return
  }
  ctx.mfaPending = true
}

async function issuePass(env, uid) {
  const pass = randHex(32)
  await putDoc(env, 'mfa_pass', await sha256(pass), { uid, exp: Date.now() + PASS_TTL })
  // tidy: forget expired passes
  await env.DB.prepare("DELETE FROM docs WHERE col = 'mfa_pass' AND json_extract(data, '$.exp') < ?").bind(Date.now()).run().catch(() => {})
  return pass
}

export async function handleMfa(path, body, ctx, env, req, HttpError) {
  const need = (c, status, code, msg) => { if (!c) throw new HttpError(status, code, msg) }
  need(ctx.provisioned, 403, 'forbidden', 'Not provisioned')
  const st = await settings(env)
  const sec = await getDoc(env, 'mfa_secret', ctx.uid)
  const applies = subject(ctx)

  if (path === 'status') {
    return { applies, enrolled: !!sec?.enabled, enforce: !!st.mfaEnforce, pending: !!ctx.mfaPending,
      idleMinutesHr: Number(st.idleMinutesHr) || 30, idleMinutesOther: Number(st.idleMinutesOther) || 120 }
  }
  if (path === 'enroll') {
    need(applies, 403, 'forbidden', 'Two-step sign-in does not apply to this account')
    need(!sec?.enabled, 409, 'already-enrolled', 'Already set up. Ask an admin to reset it if you lost your device.')
    const secret = b32enc(crypto.getRandomValues(new Uint8Array(20)))
    await putDoc(env, 'mfa_secret', ctx.uid, { secret, enabled: false, createdAt: Date.now(), fails: 0 })
    const label = encodeURIComponent(ctx.email || ctx.uid)
    return { secret, uri: `otpauth://totp/IBS%20ERP:${label}?secret=${secret}&issuer=IBS%20ERP&digits=6&period=30` }
  }
  if (path === 'verify') {
    need(applies && sec, 403, 'forbidden', 'Set up two-step sign-in first')
    need(!(sec.lockUntil > Date.now()), 429, 'locked', 'Too many wrong codes. Try again in 15 minutes.')
    const code = String(body.code || '').replace(/\s+/g, '')
    let ok = false, used = null
    let step = await totpStep(sec.secret, code)
    if (step !== null && step > (sec.lastStep || 0)) { ok = true; sec.lastStep = step }      // a code can be used once
    else if (sec.enabled && /^[0-9a-f]{10}$/i.test(code)) {
      const h = await sha256(code.toLowerCase())
      if ((sec.backup || []).includes(h)) { ok = true; used = h; sec.backup = sec.backup.filter(x => x !== h) }
    }
    if (!ok) {
      sec.fails = (sec.fails || 0) + 1
      if (sec.fails >= MAX_FAILS) { sec.lockUntil = Date.now() + LOCK_MS; sec.fails = 0; await logAudit(env, ctx, [{ action: 'mfa-locked', col: 'users', id: ctx.uid, rowId: ctx.uid }]) }
      await putDoc(env, 'mfa_secret', ctx.uid, sec)
      throw new HttpError(403, 'bad-code', 'That code is not right')
    }
    sec.fails = 0; sec.lockUntil = 0
    let backup = null
    if (!sec.enabled) {
      sec.enabled = true; sec.enrolledAt = Date.now()
      const codes = Array.from({ length: 8 }, () => randHex(5))
      sec.backup = await Promise.all(codes.map(sha256)); backup = codes
      await logAudit(env, ctx, [{ action: 'mfa-enrolled', col: 'users', id: ctx.uid, rowId: ctx.uid }])
    }
    await putDoc(env, 'mfa_secret', ctx.uid, sec)
    return { ok: true, pass: await issuePass(env, ctx.uid), backup, backupLeft: sec.backup.length, usedBackup: !!used }
  }
  if (path === 'end') {      // sign-out / idle timeout: the pass stops working at once
    const pass = req.headers.get('X-MFA') || ''
    if (/^[0-9a-f]{64}$/.test(pass)) await delDoc(env, 'mfa_pass', await sha256(pass))
    return { ok: true }
  }
  if (path === 'admin-list') {
    need(ctx.role === 'admin' && !ctx.mfaPending, 403, 'forbidden', 'Admin only')
    const r = await env.DB.prepare("SELECT id, json_extract(data, '$.enabled') AS enabled, json_extract(data, '$.enrolledAt') AS at, json_extract(data, '$.lockUntil') AS lockUntil FROM docs WHERE col = 'mfa_secret'").all()
    return { users: (r.results || []).map(x => ({ uid: x.id, enabled: !!x.enabled, enrolledAt: x.at || null, locked: (x.lockUntil || 0) > Date.now() })) }
  }
  if (path === 'admin-reset') {
    need(ctx.role === 'admin' && !ctx.mfaPending, 403, 'forbidden', 'Admin only')
    const uid = String(body.uid || ''); need(uid && uid !== ctx.uid, 400, 'bad-request', 'Choose another person (you cannot reset your own)')
    await delDoc(env, 'mfa_secret', uid)
    await env.DB.prepare("DELETE FROM docs WHERE col = 'mfa_pass' AND json_extract(data, '$.uid') = ?").bind(uid).run()
    await logAudit(env, ctx, [{ action: 'mfa-reset', col: 'users', id: uid, rowId: uid }])
    return { ok: true }
  }
  throw new HttpError(404, 'not-found', 'Unknown endpoint')
}
