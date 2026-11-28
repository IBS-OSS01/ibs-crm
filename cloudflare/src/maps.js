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
