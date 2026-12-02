// Canvassing App — ONE brand config for every tenant (customer company). Change a brand here, then run `bash tools/ship.sh preview`:
// tools/brand.js turns each tenant into brand/<id>/theme.css + icon.svg + logo.svg and writes manifest.webmanifest + the page title for the active one.
// productName = the real app / store name, still to be chosen (blank = use appName). No code changes are needed to rebrand.
window.CA_BRANDS = {
  active: 'doorway',
  tenants: {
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
