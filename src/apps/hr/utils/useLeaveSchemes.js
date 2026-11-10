import { useEffect, useState } from 'react'
import { getDoc, doc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'

// Loads the leave schemes once; an empty object means everyone gets the default allocation.
export function useLeaveSchemes() {
  const [schemes, setSchemes] = useState({})
  useEffect(() => { getDoc(doc(db, 'company_settings', 'leave_schemes')).then(d => { if (d.exists()) setSchemes(d.data().schemes || {}) }).catch(() => {}) }, [])
  return schemes
}
