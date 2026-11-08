import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { signIn } from '../../lib/session'
import { useAuth } from '../../context/AuthContext'
import { APP_VERSION_LABEL } from '../../version'
import IBSLogo from '../common/IBSLogo'

const inp = `
  w-full px-4 py-3 rounded-xl text-white placeholder-slate-500
  bg-slate-800 border border-slate-700
  focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
  transition text-sm
`
const label = { display: 'block', fontSize: '12px', fontWeight: 600, color: '#94a3b8', marginBottom: '6px', letterSpacing: '0.5px', textTransform: 'uppercase' }
const font = "'Inter', 'Segoe UI', sans-serif"

// Sign-in with a username and password (the app's own sign-in — see lib/session.js). There is no e-mail step: a forgotten password
// is reset by an administrator, who sends a one-time link (Admin → Users → Password link).
export default function Login() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError]       = useState('')
  const [loading, setLoading]   = useState(false)
  const [forgot, setForgot]     = useState(false)
  const navigate = useNavigate()
  const { user, disabledMessage, clearDisabledMessage } = useAuth()

  // Go in as soon as the app has the signed-in user and their profile.
  useEffect(() => { if (user) navigate('/', { replace: true }) }, [user, navigate])

  const handleLogin = async (e) => {
    e.preventDefault()
    setError('')
    clearDisabledMessage()
    setLoading(true)
    try {
      await signIn(username.trim(), password)
      // the effect above navigates once the user + profile are loaded
    } catch (err) {
      setError(['too-many-attempts', 'account-disabled', 'unavailable'].includes(err.code) ? err.message : 'Invalid username or password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(160deg, #0a0f1e 0%, #0f172a 50%, #0d1a3a 100%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px 16px', position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', top: '-80px', left: '50%', transform: 'translateX(-50%)', width: '480px', height: '480px', background: 'radial-gradient(circle, rgba(29,78,216,0.18) 0%, transparent 70%)', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', bottom: '-60px', right: '-60px', width: '320px', height: '320px', background: 'radial-gradient(circle, rgba(79,70,229,0.12) 0%, transparent 70%)', pointerEvents: 'none' }} />

      <div style={{ marginBottom: '36px' }}><IBSLogo size={80} showText={true} light={true} /></div>

      <div style={{ width: '100%', maxWidth: '400px', background: 'rgba(30,41,59,0.85)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '20px', padding: '32px 28px', boxShadow: '0 25px 60px rgba(0,0,0,0.4)' }}>
        {(error || disabledMessage) && !forgot && (
          <div style={{ marginBottom: '16px', padding: '12px 14px', background: 'rgba(185,28,28,0.2)', border: '1px solid rgba(185,28,28,0.5)', borderRadius: '10px', color: '#fca5a5', fontSize: '13px', lineHeight: '1.5' }}>
            {error || disabledMessage}
          </div>
        )}

        {!forgot ? (
          <>
            <h2 style={{ margin: '0 0 20px', fontSize: '18px', fontWeight: 700, color: '#f1f5f9', fontFamily: font, textAlign: 'center' }}>Sign In</h2>

            <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }} autoComplete="on">
              <div>
                <label style={label}>Username</label>
                <input type="text" value={username} onChange={e => setUsername(e.target.value)} placeholder="your username" autoComplete="username" autoCapitalize="none" spellCheck={false} className={inp} disabled={loading} required />
              </div>
              <div>
                <label style={label}>Password</label>
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" className={inp} disabled={loading} required />
              </div>
              <button type="submit" disabled={loading}
                style={{ marginTop: '4px', padding: '13px', background: loading ? '#1e3a8a' : 'linear-gradient(135deg, #4F46E5, #7C3AED)', color: '#fff', fontWeight: 700, fontSize: '15px', border: 'none', borderRadius: '12px', cursor: loading ? 'not-allowed' : 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 16px rgba(29,78,216,0.4)', fontFamily: font }}>
                {loading ? 'Signing in…' : 'Sign In →'}
              </button>
            </form>

            <button type="button" onClick={() => { setForgot(true); setError(''); clearDisabledMessage() }}
              style={{ display: 'block', width: '100%', marginTop: '16px', padding: '8px', background: 'none', border: 'none', color: '#a5b4fc', fontSize: '13px', cursor: 'pointer', fontFamily: font }}>
              Forgot password?
            </button>
          </>
        ) : (
          <>
            <h2 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 700, color: '#f1f5f9', fontFamily: font, textAlign: 'center' }}>Reset your password</h2>
            <p style={{ color: '#94a3b8', fontSize: '13px', textAlign: 'center', marginBottom: '16px', lineHeight: 1.6 }}>
              Ask your administrator for a password link: <b style={{ color: '#cbd5e1' }}>Admin → Users → 🔑 Password link</b>.
              They send you a one-time link; open it and choose a new password.
            </p>
            <p style={{ color: '#64748b', fontSize: '12px', textAlign: 'center', marginBottom: '20px', lineHeight: 1.6 }}>
              If you still know your password and only want to change it, sign in and use the 🔑 button at the top.
            </p>
            <button type="button" onClick={() => setForgot(false)}
              style={{ width: '100%', padding: '12px', background: 'rgba(255,255,255,0.05)', color: '#cbd5e1', fontWeight: 600, fontSize: '14px', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', cursor: 'pointer', fontFamily: font }}>
              ← Back to Sign In
            </button>
          </>
        )}
      </div>

      <p style={{ marginTop: '24px', color: '#334155', fontSize: '11px', fontFamily: font }}>{APP_VERSION_LABEL}</p>
    </div>
  )
}
