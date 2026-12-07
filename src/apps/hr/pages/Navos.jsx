// NAVOS — "Natural-language Assistant for Very Obvious Stuff" (our take on the greytHR assistant idea).
// A keyword-matched Q&A chat panel over data already in the app; see utils/navos.js for why it's not an LLM.
import React, { useState, useEffect, useRef } from 'react'
import { collection, getDocs } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { isUipl } from '../utils/org.js'
import { answerQuery, SUGGESTIONS } from '../utils/navos.js'

export default function Navos() {
  const [data, setData] = useState({ employees: [], leaves: [], advances: [] })
  const [loading, setLoading] = useState(true)
  const [input, setInput] = useState('')
  const [history, setHistory] = useState([{ a: "Hi, I'm NAVOS 👋 Ask me about leave, birthdays, probation or headcount — or tap a suggestion below." }])
  const bottomRef = useRef(null)

  useEffect(() => {
    Promise.all([
      getDocs(collection(db, 'hr_employees')),
      getDocs(collection(db, 'hr_leaves')),
      getDocs(collection(db, 'hr_advances')),
    ]).then(([empSnap, leaveSnap, advSnap]) => {
      const toArr = snap => { const a = []; snap.forEach(d => a.push({ id: d.id, ...d.data() })); return a }
      const employees = toArr(empSnap).filter(isUipl)
      setData({ employees, leaves: toArr(leaveSnap), advances: toArr(advSnap) })
    }).finally(() => setLoading(false))
  }, [])

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [history])

  const ask = (text) => {
    if (!text.trim() || loading) return
    const a = answerQuery(text, data)
    setHistory(h => [...h, { q: text, a }])
    setInput('')
  }

  return (
    <div className="p-4 max-w-2xl mx-auto flex flex-col h-[calc(100vh-180px)]">
      <div>
        <h2 className="text-lg font-bold text-slate-800">🤖 NAVOS</h2>
        <p className="text-xs text-slate-500">{loading ? 'Loading HR data…' : 'Ask a quick question about leave, birthdays, probation or headcount'}</p>
      </div>

      <div className="flex-1 overflow-y-auto space-y-3 py-3">
        {history.map((h, i) => (
          <div key={i} className="space-y-1">
            {h.q && (
              <div className="flex justify-end">
                <div className="bg-blue-600 text-white rounded-2xl rounded-br-sm px-3 py-2 text-sm max-w-[80%]">{h.q}</div>
              </div>
            )}
            <div className="flex justify-start">
              <div className="bg-slate-100 text-slate-800 rounded-2xl rounded-bl-sm px-3 py-2 text-sm max-w-[80%] whitespace-pre-wrap">{h.a}</div>
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <div className="flex gap-2 flex-wrap pb-2">
        {SUGGESTIONS.map(s => (
          <button key={s} onClick={() => ask(s)} disabled={loading}
            className="text-xs px-2.5 py-1 bg-white border border-slate-200 rounded-full text-slate-600 hover:bg-slate-50 transition disabled:opacity-50">
            {s}
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <input value={input} onChange={e => setInput(e.target.value)} disabled={loading}
          onKeyDown={e => e.key === 'Enter' && ask(input)}
          placeholder="Ask NAVOS…"
          className="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:opacity-50" />
        <button onClick={() => ask(input)} disabled={loading}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition">
          Ask
        </button>
      </div>
    </div>
  )
}
