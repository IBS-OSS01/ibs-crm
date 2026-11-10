// Public page (no sign-in) showing the employee privacy notice, linked from the sign-in screen.
import React, { useEffect, useState } from 'react'
import { DEFAULT_NOTICE, loadNotice } from '../apps/hr/privacy/notice.js'
import { NoticeBody } from '../apps/hr/privacy/MyPrivacy.jsx'

export default function PrivacyNoticePage() {
  const [notice, setNotice] = useState(DEFAULT_NOTICE)
  useEffect(() => { loadNotice().then(setNotice).catch(() => {}) }, [])
  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-8">
      <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
        <h1 className="text-lg font-bold text-slate-900 mb-1">How we use your personal data</h1>
        <p className="text-xs text-slate-500 mb-4">Employee privacy notice, version {notice.version}</p>
        <NoticeBody notice={notice} />
        <a href="/login" className="inline-block mt-5 text-sm text-blue-600">← Back to sign in</a>
      </div>
    </div>
  )
}
