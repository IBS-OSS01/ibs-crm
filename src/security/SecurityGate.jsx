// Wraps the signed-in app: asks for the two-step code (HR staff who are enrolled, or everyone in that group once an admin switches
// enforcement on) and signs the person out after a period of inactivity. Contractors from other organisations are outside HR
// compliance, so the Worker never asks them for a code.
import React, { useEffect, useRef, useState, useCallback } from 'react'
import { callWorker } from '../lib/cachedFirestore'
import { setPass, clearPass } from '../lib/mfaPass'
import { useAuth } from '../context/AuthContext.jsx'

const HR_STAFF = ['admin', 'hr_manager', 'general_manager']
const SEEN = 'ibs_last_active'
const shell = 'min-h-screen flex items-center justify-center bg-slate-50 p-4'
const box = 'w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4'
const inp = 'w-full px-3 py-2 border border-slate-300 rounded-xl text-center tracking-widest text-lg focus:outline-none focus:ring-2 focus:ring-blue-400'

function MfaScreen({ st, onDone, onLogout }) {
  const [enroll, setEnroll] = useState(null)
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [backup, setBackup] = useState(null)
  const [pass, setPassState] = useState('')
  useEffect(() => {
    if (!st.enrolled) callWorker('/v1/mfa/enroll', {}).then(setEnroll).catch(e => setErr(e.message))
  }, [st.enrolled])
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      const r = await callWorker('/v1/mfa/verify', { code: code.trim() })
      if (r.backup) { setPassState(r.pass); setBackup(r.backup) } else { setPass(r.pass); onDone() }
    } catch (ex) { setErr(ex.message || 'Could not check the code'); setCode('') } finally { setBusy(false) }
  }
  if (backup) return (
    <div className={shell}><div className={box}>
      <h2 className="text-lg font-bold text-slate-900">Save your backup codes</h2>
      <p className="text-sm text-slate-600">Each code works once if you lose your phone. Keep them somewhere safe: they are shown only now.</p>
      <div className="grid grid-cols-2 gap-2 font-mono text-sm bg-slate-50 rounded-xl p-3">{backup.map(c => <span key={c}>{c}</span>)}</div>
      <button onClick={() => { setPass(pass); onDone() }} className="w-full py-2 rounded-xl bg-blue-600 text-white text-sm font-medium">I have saved them, continue</button>
    </div></div>)
  return (
    <div className={shell}><form onSubmit={submit} className={box}>
      <h2 className="text-lg font-bold text-slate-900">🔐 Two-step sign-in</h2>
      {!st.enrolled ? (
        <div className="space-y-2 text-sm text-slate-600">
          <p>HR data needs a second step. In an authenticator app (Google Authenticator, Microsoft Authenticator, Authy), add an account by entering this key, then type the 6-digit code it shows.</p>
          {enroll ? <p className="font-mono text-base tracking-wider break-all bg-slate-50 rounded-xl p-3 select-all">{enroll.secret.match(/.{1,4}/g).join(' ')}</p> : !err && <p>Preparing…</p>}
        </div>
      ) : <p className="text-sm text-slate-600">Enter the 6-digit code from your authenticator app, or one of your backup codes.</p>}
      <input autoFocus inputMode="numeric" autoComplete="one-time-code" className={inp} value={code} onChange={e => setCode(e.target.value)} placeholder="123456" />
      {err && <p className="text-sm text-red-600">{err}</p>}
      <button disabled={busy || !code.trim() || (!st.enrolled && !enroll)} className="w-full py-2 rounded-xl bg-blue-600 text-white text-sm font-medium disabled:opacity-50">{busy ? 'Checking…' : st.enrolled ? 'Continue' : 'Turn on and continue'}</button>
      <button type="button" onClick={onLogout} className="w-full text-xs text-slate-500">Sign out</button>
      {st.enrolled && <p className="text-xs text-slate-400">Lost your phone? An admin can reset your two-step sign-in.</p>}
    </form></div>)
}

export default function SecurityGate({ children }) {
  const { userProfile, logout } = useAuth()
  const [st, setSt] = useState(null)
  const [pending, setPending] = useState(false)
  const [warn, setWarn] = useState(false)
  const [gen, setGen] = useState(0)
  const last = useRef(Date.now())

  const load = useCallback(() => callWorker('/v1/mfa/status', {}).then(s => { setSt(s); setPending(!!s.pending) }).catch(() => setSt(x => x || { applies: false })), [])
  useEffect(() => { load() }, [load])
  useEffect(() => { const h = () => setPending(true); window.addEventListener('ibs-mfa-required', h); return () => window.removeEventListener('ibs-mfa-required', h) }, [])

  const isHr = HR_STAFF.includes(userProfile?.role)
  const limitMin = st ? (isHr ? st.idleMinutesHr : st.idleMinutesOther) : 0
  const signOut = useCallback(async () => { clearPass(); await logout() }, [logout])

  useEffect(() => {
    if (!limitMin) return
    const touch = () => { last.current = Date.now(); try { localStorage.setItem(SEEN, String(last.current)) } catch { /* ignore */ } }
    let t = 0
    const onAct = () => { const n = Date.now(); if (n - t > 5000) { t = n; touch() } }
    const evs = ['mousemove', 'keydown', 'click', 'touchstart', 'scroll']
    evs.forEach(e => window.addEventListener(e, onAct, { passive: true }))
    const check = () => {
      let seen = last.current
      try { seen = Math.max(seen, Number(localStorage.getItem(SEEN)) || 0) } catch { /* ignore */ }
      const idle = Date.now() - seen
      if (idle >= limitMin * 60000) signOut()
      else setWarn(limitMin > 2 && idle >= (limitMin - 1) * 60000)
    }
    const iv = setInterval(check, 15000)
    document.addEventListener('visibilitychange', check)
    touch()
    return () => { evs.forEach(e => window.removeEventListener(e, onAct)); clearInterval(iv); document.removeEventListener('visibilitychange', check) }
  }, [limitMin, signOut])

  if (!st) return null
  if (pending && st.applies) return <MfaScreen st={st} onDone={() => { setPending(false); load(); setGen(g => g + 1) }} onLogout={signOut} />
  return (
    <>
      {warn && (
        <div className="fixed top-0 inset-x-0 z-[100] bg-amber-500 text-white text-sm text-center py-2">
          You will be signed out in about a minute because the page has been idle.
          <button onClick={() => { last.current = Date.now(); try { localStorage.setItem(SEEN, String(last.current)) } catch { /* ignore */ } setWarn(false) }} className="ml-3 underline font-semibold">Stay signed in</button>
        </div>)}
      <React.Fragment key={gen}>{children}</React.Fragment>
    </>
  )
}
