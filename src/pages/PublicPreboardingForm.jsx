/**
 * PublicPreboardingForm — no Firebase Auth required.
 * Accessed via /preboard/:token (link shared by HR before the candidate's first day).
 * This page never reads hr_preboarding (candidate display details travel in the URL query string,
 * chosen by HR when the link is created) — it only submits an update, which the Worker restricts to
 * PREBOARD_LINK_KEYS (see cloudflare/src/rules.js). HR reviews the submission signed in as usual.
 */
import React, { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { doc, updateDoc } from '../lib/cachedFirestore'
import { db } from '../lib/firebase-config'
import { PREBOARD_FIELDS } from '../apps/hr/utils/preboarding.js'
import IBSLogo from '../components/common/IBSLogo'

export default function PublicPreboardingForm() {
  const { token } = useParams()
  const [params] = useSearchParams()
  const name = params.get('name') || 'there'
  const designation = params.get('designation') || ''
  const joinDate = params.get('joinDate') || ''

  const [form, setForm] = useState(Object.fromEntries(PREBOARD_FIELDS.map(f => [f.key, ''])))
  const [ack, setAck] = useState(false)
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const [err, setErr] = useState('')

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const submit = async () => {
    setErr('')
    if (!ack) return setErr('Please acknowledge the declaration before submitting.')
    const missing = PREBOARD_FIELDS.filter(f => !form[f.key]?.trim())
    if (missing.length) return setErr(`Please fill in: ${missing.map(f => f.label).join(', ')}`)
    setSaving(true)
    try {
      await updateDoc(doc(db, 'hr_preboarding', token), {
        ...form,
        status: 'submitted',
        submittedAt: new Date().toISOString(),
      })
      setDone(true)
    } catch (e) {
      setErr(e.message || 'Could not submit — the link may have expired. Contact HR.')
    } finally {
      setSaving(false)
    }
  }

  const wrap = { minHeight: '100vh', background: 'linear-gradient(160deg,#0a0f1e 0%,#0f172a 50%,#0d1a3a 100%)', padding: '32px 16px', fontFamily: 'system-ui,sans-serif' }
  const card = { maxWidth: '560px', margin: '0 auto' }
  const panel = { background: 'rgba(30,41,59,0.9)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '20px', padding: '28px', boxShadow: '0 25px 60px rgba(0,0,0,0.4)' }
  const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: '10px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#f1f5f9', fontSize: '13px', outline: 'none' }
  const label = { color: '#94a3b8', fontSize: '12px', fontWeight: 600, margin: '0 0 6px', display: 'block' }

  if (done) return (
    <div style={wrap}><div style={card}>
      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '32px' }}><IBSLogo size={56} showText={true} light={true} /></div>
      <div style={{ ...panel, textAlign: 'center' }}>
        <p style={{ fontSize: '48px', marginBottom: '16px' }}>✅</p>
        <h1 style={{ color: '#f1f5f9', fontSize: '20px', fontWeight: 700, margin: '0 0 8px' }}>Thank you, {name}!</h1>
        <p style={{ color: '#94a3b8', fontSize: '13px' }}>Your details have been submitted. HR will be in touch before your joining date{joinDate ? ` (${joinDate})` : ''}.</p>
      </div>
    </div></div>
  )

  return (
    <div style={wrap}><div style={card}>
      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '32px' }}><IBSLogo size={56} showText={true} light={true} /></div>
      <div style={panel}>
        <p style={{ color: '#60a5fa', fontSize: '12px', fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase', margin: '0 0 6px' }}>Pre-joining form</p>
        <h1 style={{ color: '#f1f5f9', fontSize: '20px', fontWeight: 700, margin: '0 0 4px' }}>Welcome, {name}!</h1>
        <p style={{ color: '#94a3b8', fontSize: '13px', margin: '0 0 20px' }}>
          {designation && <>You're joining as <b style={{ color: '#f1f5f9' }}>{designation}</b>{joinDate ? ` on ${joinDate}` : ''}. </>}
          Please fill in a few details before your first day.
        </p>

        {err && <div style={{ background: 'rgba(248,113,113,0.12)', border: '1px solid rgba(248,113,113,0.3)', color: '#fca5a5', borderRadius: '10px', padding: '10px 12px', fontSize: '13px', marginBottom: '16px' }}>{err}</div>}

        <div style={{ display: 'grid', gap: '14px', marginBottom: '20px' }}>
          {PREBOARD_FIELDS.map(f => (
            <div key={f.key}>
              <label style={label}>{f.label}</label>
              {f.key === 'address' ? (
                <textarea rows={2} value={form[f.key]} onChange={e => set(f.key, e.target.value)} style={{ ...inputStyle, resize: 'vertical' }} />
              ) : (
                <input value={form[f.key]} onChange={e => set(f.key, e.target.value)} style={inputStyle} />
              )}
            </div>
          ))}
        </div>

        <label style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', color: '#cbd5e1', fontSize: '12px', marginBottom: '18px', cursor: 'pointer' }}>
          <input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} style={{ marginTop: '2px' }} />
          I confirm the above details are accurate and acknowledge I will receive the company's policies for review on joining.
        </label>

        <button onClick={submit} disabled={saving} style={{
          width: '100%', padding: '13px', background: 'linear-gradient(135deg,#1D4ED8,#4F46E5)', color: '#fff',
          fontWeight: 700, fontSize: '15px', border: 'none', borderRadius: '12px', cursor: saving ? 'not-allowed' : 'pointer',
          boxShadow: '0 4px 16px rgba(29,78,216,0.4)',
        }}>
          {saving ? 'Submitting…' : 'Submit details'}
        </button>
      </div>
      <p style={{ color: '#334155', fontSize: '11px', textAlign: 'center', marginTop: '20px' }}>India Business Suite · IBS CRM</p>
    </div></div>
  )
}
