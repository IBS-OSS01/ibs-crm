// Resolve a shortened Google Maps share link (maps.app.goo.gl / goo.gl/maps) to its final URL, so the browser can pull the
// coordinates out of it. Only Google's own domains are allowed through — this exists purely to follow one redirect.
//
//   POST /v1/resolve-maps-link { url }   →  { finalUrl }

const ALLOWED_HOSTS = ['maps.app.goo.gl', 'goo.gl', 'www.google.com', 'google.com', 'maps.google.com']

export async function resolveMapsLink(body, ctx, env, HttpError) {
  if (!ctx.uid || !ctx.provisioned) throw new HttpError(403, 'permission-denied', 'Sign in first')
  const raw = String(body.url || '').trim()
  let u
  try { u = new URL(raw) } catch { throw new HttpError(400, 'invalid-argument', 'That does not look like a link.') }
  if (u.protocol !== 'https:' || !ALLOWED_HOSTS.includes(u.hostname)) throw new HttpError(400, 'invalid-argument', 'Only a Google Maps link can be resolved here.')
  let resp
  try { resp = await fetch(u.toString(), { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0' } }) }
  catch { throw new HttpError(502, 'unreachable', 'Could not reach Google Maps — paste the full map link or the coordinates instead.') }
  return { finalUrl: resp.url || raw }
}

// Turn a lat/lng (e.g. an unrestricted punch's recorded position) into a readable place name, for HR to read
// instead of raw coordinates. Uses OpenStreetMap's free Nominatim reverse-geocoder — no API key needed, and
// Cloudflare's own cache keeps repeat lookups of the same point (rounded to ~10m) from re-hitting it.
//   POST /v1/reverse-geocode { lat, lng }   →  { label }
export async function reverseGeocode(body, ctx, env, HttpError) {
  if (!ctx.uid || !ctx.provisioned) throw new HttpError(403, 'permission-denied', 'Sign in first')
  const lat = Number(body.lat), lng = Number(body.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new HttpError(400, 'invalid-argument', 'Not a valid latitude/longitude.')
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`
  const cacheUrl = `https://geocode.cache.internal/${key}`
  const cache = caches.default
  const cached = await cache.match(cacheUrl)
  if (cached) return { label: await cached.text() }
  let label = `${lat.toFixed(6)}, ${lng.toFixed(6)}`
  try {
    const resp = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=0`, {
      headers: { 'User-Agent': 'ibs-crm-attendance/1.0 (internal HR tool)' },
    })
    if (resp.ok) {
      const j = await resp.json()
      if (j && j.display_name) label = String(j.display_name).split(',').slice(0, 3).join(',').trim()
    }
  } catch { /* geocoding is a nice-to-have — fall back to raw coordinates */ }
  await cache.put(cacheUrl, new Response(label, { headers: { 'Cache-Control': 'public, max-age=2592000' } }))
  return { label }
}
