// Checks for the shared-logo helpers (src/lib/brandLogoCore.js) and that the logo file really is the one every output uses.
import { readFileSync, existsSync } from 'node:fs'
import { svgToDataUri, pickLogoSrc, logoImgHtml, svgAspect } from '../src/lib/brandLogoCore.js'

let pass = 0, fail = 0
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('FAIL:', m) } }

const FILE = 'src/assets/brand/logo.svg'
ok(existsSync(FILE), 'logo file exists')
const svg = readFileSync(FILE, 'utf8')
ok(/<svg[^>]+viewBox="0 0 \d+ \d+"/.test(svg), 'logo has a viewBox')
ok(!/<text/i.test(svg), 'logo has no live <text> (prints the same everywhere)')
ok(svgAspect(svg) > 0.5 && svgAspect(svg) < 2, 'aspect from viewBox')
ok(svgAspect('<svg/>') === 1, 'aspect fallback')

const uri = svgToDataUri(svg)
ok(uri.startsWith('data:image/svg+xml;charset=utf-8,%3Csvg'), 'data URI shape')
ok(decodeURIComponent(uri.split(',')[1]).includes('Udishtha Innovations'), 'data URI round-trips')
ok(!/[\s"<>]/.test(uri), 'data URI is safe inside an attribute')

ok(pickLogoSrc('data:image/png;base64,AAAA', 'F') === 'data:image/png;base64,AAAA', 'uploaded png wins')
ok(pickLogoSrc('data:image/svg+xml;utf8,<svg/>', 'F').startsWith('data:image/svg'), 'uploaded svg wins')
ok(pickLogoSrc('', 'F') === 'F', 'empty -> file')
ok(pickLogoSrc(undefined, 'F') === 'F', 'undefined -> file')
ok(pickLogoSrc('javascript:alert(1)', 'F') === 'F', 'non-image string ignored')
ok(pickLogoSrc('data:text/html;base64,AAAA', 'F') === 'F', 'non-image data ignored')

const html = logoImgHtml('data:image/png;base64,AA"><script>', { height: 60, alt: 'A "B" <C>' })
ok(!html.includes('<script>') && html.includes('&quot;') && html.includes('height:60px'), 'img markup is escaped')
ok(logoImgHtml('') === '', 'no src -> nothing')

// every output goes through brandLogo.js (so replacing the one file changes them all)
const users = {
  'src/components/common/IBSLogo.jsx': 'LOGO_URL',
  'src/components/layout/Layout.jsx': 'logoSrc',
  'src/apps/finance/pages/Invoices.jsx': 'printLogoHtml',
  'src/apps/finance/components/VoucherDetail.jsx': 'printLogoHtml',
  'src/apps/finance/utils/exportUtils.js': 'printLogoHtml',
}
for (const [f, sym] of Object.entries(users)) {
  const t = readFileSync(f, 'utf8')
  ok(t.includes('brandLogo.js') && t.includes(sym), `${f} uses the shared logo`)
}
ok(readFileSync('src/apps/finance/pages/Invoices.jsx', 'utf8').includes('logoPng'), 'PDF path rasterises the shared logo')
ok(readFileSync('index.html', 'utf8').includes('src/assets/brand/logo.svg'), 'browser-tab icon uses the shared logo')

console.log(`brand logo: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
