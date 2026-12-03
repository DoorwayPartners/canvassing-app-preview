// Canvassing App — ONE brand config for every tenant (customer company). Change a brand here, then run `bash tools/ship.sh preview`:
// tools/brand.js turns each tenant into brand/<id>/theme.css + icon.svg + logo.svg and writes manifest.webmanifest + the page title for the active one.
// productName = the real app / store name, still to be chosen (blank = use appName). No code changes are needed to rebrand.
window.CA_BRANDS = {
  active: 'turfsignal',
  tenants: {
    turfsignal: {                                             // Turf Signal — dark navy + orange→blue (colours sampled from brand-src/turfsignal/brand-board-reference.jpg)
      appName: 'Turf Signal', shortName: 'Turf Signal', productName: '', company: 'Turf Signal',
      initials: 'TS', logoMark: 'brand/turfsignal/mark.svg', logoFull: 'brand/turfsignal/logo-stacked.svg', custom: true,   // custom: hand-made icon/logo files in brand/turfsignal/ (tools/make_turfsignal_assets.py) — brand.js does not overwrite them
      tagline: 'THE FIELD SALES OPERATING SYSTEM',
      login: { title: 'Welcome back', subtitle: 'Sign in to see your turf', footer: 'Turf Signal · The field sales operating system' },
      colors: { primary: '#ff7a0e', primaryInk: '#0b0e14', ink: '#f4f6fa', muted: '#a3afbf', line: '#2a3647', bg: '#0b0e14', soft: '#1f2a3c', theme: '#0b0e14',
        surface: '#151b27', glass: 'rgba(21, 27, 39, .94)', fill: '#1f2a3c', tintRed: '#3a1f22', tintWarn: '#3a2c14', tintInfo: '#142c44', tintOk: '#12301f',
        onWarn: '#ffb35c', onInfo: '#7cc4f0', onOk: '#5ed48a', onBad: '#ff8a80', toastBg: '#2a3647', accent2: '#38a1db', accent2Bright: '#34bbea', accent2Deep: '#1e70b9', accentDeep: '#ff5e18', amber: '#ff8a0c',
        grad: 'linear-gradient(135deg, #ff8a0c 0%, #ff6a12 100%)', field: '#0f141d', danger: '#ef4444', scheme: 'dark' },
      font: { family: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif', heading: '"Montserrat", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
        face: { family: 'Montserrat', file: 'font/Montserrat-ExtraBold.woff2', weight: 800 } }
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
