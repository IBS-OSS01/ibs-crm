import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'

// Sign-in project. Set the VITE_FIREBASE_* values in .env.production for another company; the values after || are this
// installation's own project and are blanked out of the customer package by scripts/make-customer-package.mjs.
const env = (import.meta.env) || {}
const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || "AIzaSyAIuHxHqKVbmBBUlaNk-MBrrv-A9StwsGk",
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || "uipl-erp.firebaseapp.com",
  projectId: env.VITE_FIREBASE_PROJECT_ID || "uipl-erp",
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || "uipl-erp.firebasestorage.app",
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || "740948541037",
  appId: env.VITE_FIREBASE_APP_ID || "1:740948541037:web:5e6db70b7b825ef918c964",
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || "G-F4WM8MLZW2"
}

const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const db = { type: 'db' }              // placeholder: the data layer (lib/cfBackend.js) ignores it; data lives in Cloudflare D1
export { firebaseConfig }
export default app
