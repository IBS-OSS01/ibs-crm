import { useEffect, useState } from 'react'
import { doc, getDoc, setDoc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { resolveMode, normalizeMode } from '../utils/pipelineConfig.js'

// Which pipeline this installation runs: 'standard' (Lead → Pre-bid → Bid → Closing → Hold → Closed) or
// 'tender' (Lead → Bid → Closing → Won/Lost with L1–L4 bid prices). An admin picks it on the Pipeline page
// (saved in company_settings/crm_pipeline); VITE_CRM_PIPELINE_MODE sets the default for a fresh installation.
const BUILD_DEFAULT = import.meta.env?.VITE_CRM_PIPELINE_MODE || ''
const REF = ['company_settings', 'crm_pipeline']

let cachedMode = null
let inflight = null
const listeners = new Set()

const publish = m => { cachedMode = m; listeners.forEach(fn => fn(m)) }

function load() {
  if (cachedMode) return Promise.resolve(cachedMode)
  if (!inflight) {
    inflight = getDoc(doc(db, ...REF))
      .then(snap => resolveMode(snap.exists() ? snap.data().mode : '', BUILD_DEFAULT))
      .catch(() => resolveMode('', BUILD_DEFAULT))
      .then(m => { publish(m); return m })
      .finally(() => { inflight = null })
  }
  return inflight
}

export async function savePipelineMode(mode) {
  const m = normalizeMode(mode)
  await setDoc(doc(db, ...REF), { mode: m, updatedAt: new Date().toISOString() })
  publish(m)
  return m
}

// → { mode, isTender, ready }. Until the setting has loaded the build default is used, so there is no flash of the wrong board
// on a tender installation and the original board on UIPL.
export function usePipelineMode() {
  const [mode, setMode] = useState(cachedMode || resolveMode('', BUILD_DEFAULT))
  const [ready, setReady] = useState(!!cachedMode)
  useEffect(() => {
    let live = true
    const fn = m => { if (live) setMode(m) }
    listeners.add(fn)
    load().then(m => { if (live) { setMode(m); setReady(true) } })
    return () => { live = false; listeners.delete(fn) }
  }, [])
  return { mode, isTender: mode === 'tender', ready }
}
