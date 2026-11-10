// The second-step "pass" the Worker gave this browser after a correct code (valid 12 h). Sent as X-MFA on every request.
const K = 'ibs_mfa'
export const getPass = () => { try { return localStorage.getItem(K) || '' } catch { return '' } }
export const setPass = (p) => { try { localStorage.setItem(K, p) } catch { /* private window */ } }
export const clearPass = () => { try { localStorage.removeItem(K) } catch { /* ignore */ } }
