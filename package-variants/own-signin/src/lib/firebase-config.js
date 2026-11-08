// This installation has no Firebase: sign-in is the app's own (lib/session.js, served by the Worker) and the data layer
// (lib/cfBackend.js) lives in Cloudflare D1. The file keeps its name so every page's existing import keeps working.
export { auth } from './session.js'
export const db = { type: 'db' }              // placeholder: the data layer ignores it
export const firebaseConfig = {}
export default null
