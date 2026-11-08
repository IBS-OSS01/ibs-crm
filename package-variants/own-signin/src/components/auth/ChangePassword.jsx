import React, { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { changePassword } from '../../lib/session'
import { useAuth } from '../../context/AuthContext'

const inp = 'w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'

// A signed-in person changes their own password (they must know the current one; if they have forgotten it, the administrator sends a reset link).
export default function ChangePassword() {
  const { user, loading } = useAuth()
  const [old, setOld] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  if (loading) return null
  if (!user) return <Navigate to="/login" replace />

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    if (pw.length < 8) { setError('Use at least 8 characters for the new password.'); return }
    if (pw !== pw2) { setError('The two new passwords are not the same.'); return }
    if (pw === old) { setError('The new password must be different from the current one.'); return }
    setBusy(true)
    try { await changePassword(old, pw); setDone(true); setOld(''); setPw(''); setPw2('') }
    catch (err) { setError(err.message || 'Could not change the password.') }
    finally { setBusy(false) }
  }

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-card border border-slate-200 p-6">
        <h2 className="text-lg font-bold text-slate-900 mb-1">Change password</h2>
        <p className="text-xs text-slate-500 mb-4">Signed in as <b>{user.username}</b>. Forgotten the current password? Ask your administrator for a reset link (Admin → Users → Password link).</p>
        {done ? (
          <div className="space-y-4">
            <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-800">Your password was changed.</div>
            <Link to="/" className="inline-block px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">Back to the app</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
            <input type="password" value={old} onChange={e => setOld(e.target.value)} placeholder="Current password" autoComplete="current-password" className={inp} disabled={busy} required />
            <input type="password" value={pw} onChange={e => setPw(e.target.value)} placeholder="New password (8+ characters)" autoComplete="new-password" className={inp} disabled={busy} required />
            <input type="password" value={pw2} onChange={e => setPw2(e.target.value)} placeholder="Type the new password again" autoComplete="new-password" className={inp} disabled={busy} required />
            <div className="flex gap-2 pt-1">
              <button type="submit" disabled={busy} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg">{busy ? 'Saving…' : 'Change password'}</button>
              <Link to="/" className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold rounded-lg">Cancel</Link>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
