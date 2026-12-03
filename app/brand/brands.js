// Canvassing App — ONE brand config for every tenant (customer company). Change a brand here, then run `bash tools/ship.sh preview`:
// tools/brand.js turns each tenant into brand/<id>/theme.css + icon.svg + logo.svg and writes manifest.webmanifest + the page title for the active one.
// productName = the real app / store name, still to be chosen (blank = use appName). No code changes are needed to rebrand.
window.CA_BRANDS = {
  active: 'turfsignal',
  tenants: {
    turfsignal: {                                             // Turf Signal — "TurfSignal Brand & UI Implementation Spec" (owner): --ts-* tokens below ARE the source of truth; the app's own variables alias them
      appName: 'Turf Signal', shortName: 'Turf Signal', productName: '', company: 'Turf Signal',
      initials: 'TS', logoMark: 'brand/turfsignal/mark.svg', logoFull: 'brand/turfsignal/logo-stacked.svg', custom: true,   // custom: hand-made icon/logo files in brand/turfsignal/ (tools/make_turfsignal_assets.py) — brand.js does not overwrite them
      tagline: 'THE FIELD SALES OPERATING SYSTEM', kicker: 'TERRITORY INTELLIGENCE', connecting: 'Establishing Signal...', connectingSub: 'Syncing Territory...', hud: true, manifestName: 'TurfSignal — Field Sales OS', manifestShort: 'TurfSignal',   // manifest name / short_name exactly as in the spec (section 5)
      login: { title: 'Welcome back', subtitle: 'Sign in to see your turf', footer: 'Turf Signal · The field sales operating system' },
      tokens: {                                               // spec section 1, verbatim
        '--ts-bg-void': '#060911', '--ts-bg-navy': '#090D16', '--ts-bg-card': '#111827', '--ts-bg-elevated': '#182235', '--ts-border-subtle': 'rgba(148, 163, 184, 0.14)', '--ts-border-glow': 'rgba(255, 107, 26, 0.45)',
        '--ts-orange': '#FF6B1A', '--ts-orange-bright': '#FF8533', '--ts-orange-glow': 'rgba(255, 107, 26, 0.35)', '--ts-blue': '#0EA5E9', '--ts-blue-deep': '#2563EB', '--ts-blue-glow': 'rgba(14, 165, 233, 0.35)',
        '--ts-text-primary': '#F8FAFC', '--ts-text-secondary': '#94A3B8', '--ts-text-muted': '#64748B', '--ts-status-active': '#10B981', '--ts-status-warning': '#F59E0B', '--ts-status-burned': '#EF4444',
        '--ts-font-display': "'Space Grotesk', 'Inter', system-ui, -apple-system, sans-serif", '--ts-font-body': "'Inter', system-ui, -apple-system, sans-serif", '--ts-radius-card': '16px', '--ts-radius-pill': '9999px' },
      colors: { primary: '#ff6b1a', primaryInk: '#090d16', ink: '#f8fafc', muted: '#94a3b8', line: 'rgba(148, 163, 184, 0.14)', bg: '#090d16', soft: '#182235', theme: '#090d16',   // literals = manifest / meta theme-color; the CSS uses the aliases below
        surface: '#111827', glass: 'rgba(17, 24, 39, .94)', fill: '#182235', tintRed: 'rgba(239, 68, 68, .16)', tintWarn: 'rgba(245, 158, 11, .16)', tintInfo: 'rgba(14, 165, 233, .16)', tintOk: 'rgba(16, 185, 129, .16)',
        onWarn: '#fbbf24', onInfo: '#7dd3fc', onOk: '#34d399', onBad: '#fca5a5', toastBg: '#1e293b', accent2: '#0ea5e9', accent2Bright: '#38bdf8', accent2Deep: '#2563eb', accentDeep: '#ff5500', amber: '#f59e0b',
        grad: 'linear-gradient(135deg, #ff8533 0%, #ff6b1a 100%)', field: '#060911', danger: '#ef4444', scheme: 'dark' },
      alias: { primary: '--ts-orange', primaryInk: '--ts-bg-navy', ink: '--ts-text-primary', muted: '--ts-text-secondary', line: '--ts-border-subtle', bg: '--ts-bg-navy', soft: '--ts-bg-elevated', surface: '--ts-bg-card', fill: '--ts-bg-elevated',
        accent2: '--ts-blue', accent2Deep: '--ts-blue-deep', accentDeep: '--ts-orange', amber: '--ts-status-warning', danger: '--ts-status-burned', field: '--ts-bg-void', grad: '' },
      vars: { '--radius': 'var(--ts-radius-card)' },
      font: { family: 'var(--ts-font-body)', heading: 'var(--ts-font-display)',
        faces: [{ family: 'Space Grotesk', file: 'font/SpaceGrotesk-Bold.woff2', weight: 700 }, { family: 'Inter', file: 'font/Inter-Regular.woff2', weight: 400 }, { family: 'Inter', file: 'font/Inter-SemiBold.woff2', weight: 600 }] }
    },
    doorway: {
      appName: 'Canvassing App by Doorway Partners', shortName: 'Canvassing', productName: '', company: 'Doorway Partners',
      initials: 'DP', logoMark: 'door',                       // logoMark: door | pin | house (built-in SVG marks) or a file path, e.g. brand/doorway/custom-logo.svg
      login: { title: "Who's knocking?", subtitle: 'Sign in to start your doors', footer: 'Canvassing App by Doorway Partners' },
      colors: { primary: '#e31b23', primaryInk: '#ffffff', ink: '#1d1d1f', muted: '#6e6e73', line: '#e5e5ea', bg: '#ffffff', soft: '#f5f5f7', theme: '#e31b23' },
      font: { family: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif', heading: 'inherit' }
    },
    summit: {                                                 // sample alternate theme 1 (proves the swap): navy + gold, serif headings
      appName: 'Summit Door Sales', shortName: 'Summit', productName: '', company: 'Summit Solar Co.',
      initials: 'SS', logoMark: 'house',
      login: { title: 'Welcome back', subtitle: 'Pick your name and enter your PIN', footer: 'Summit Door Sales' },
      colors: { primary: '#1f3a68', primaryInk: '#ffffff', ink: '#14213d', muted: '#5c6784', line: '#dde2ec', bg: '#ffffff', soft: '#f2f4f9', theme: '#1f3a68' },
      font: { family: '"Avenir Next", "Segoe UI", Roboto, Helvetica, Arial, sans-serif', heading: 'Georgia, "Times New Roman", serif' }
    },
    greenline: {                                              // sample alternate theme 2: green, rounded system font
      appName: 'Greenline Field', shortName: 'Greenline', productName: '', company: 'Greenline Pest Pros',
      initials: 'GL', logoMark: 'pin',
      login: { title: 'Ready to knock?', subtitle: 'Sign in with your 6-digit PIN', footer: 'Greenline Field' },
      colors: { primary: '#0f8a5f', primaryInk: '#ffffff', ink: '#10231b', muted: '#5f7168', line: '#dbe7e1', bg: '#ffffff', soft: '#f0f6f3', theme: '#0f8a5f' },
      font: { family: 'ui-rounded, "SF Pro Rounded", "Nunito", "Segoe UI", Roboto, Arial, sans-serif', heading: 'inherit' }
    }
  }
};
