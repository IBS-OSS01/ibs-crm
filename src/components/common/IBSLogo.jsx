import React from 'react'

import { LOGO_URL } from '../../lib/brandLogo.js'
import { BRAND } from '../../lib/brandConfig.js'

/**
 * Product logo. The picture is the shared logo file (src/assets/brand/logo.svg) - replace that file and this changes
 * everywhere along with the documents. Name comes from the build-time brand.
 * Props:
 *   size     - logo height in px (default 72)
 *   showText - show the product name below the logo (default true)
 *   light    - use light text (default true, for dark backgrounds)
 */
export default function IBSLogo({ size = 72, showText = true, light = true }) {
  const textColor = light ? '#FFFFFF' : '#1e293b'
  const subtitleColor = light ? '#94a3b8' : '#64748b'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px' }}>
      {/* ── Logo ── */}
      <img
        src={LOGO_URL}
        alt={BRAND.productName}
        style={{ height: size, width: 'auto', maxWidth: size * 2, objectFit: 'contain', filter: 'drop-shadow(0 8px 24px rgba(0,0,0,0.35))' }}
      />

      {/* ── Wordmark ── */}
      {showText && (
        <div style={{ textAlign: 'center', lineHeight: '1.2' }}>
          <p style={{
            margin: 0,
            fontSize: '22px',
            fontWeight: 700,
            color: textColor,
            fontFamily: "'Segoe UI', Arial, sans-serif",
            letterSpacing: '0.5px',
          }}>
            {BRAND.productName}
          </p>
          <p style={{
            margin: '4px 0 0',
            fontSize: '13px',
            color: subtitleColor,
            fontFamily: "'Segoe UI', Arial, sans-serif",
            letterSpacing: '0.3px',
          }}>
            Enterprise Management Platform
          </p>
        </div>
      )}
    </div>
  )
}
