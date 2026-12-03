# Theme pack template

A theme pack = one folder in `app/themes/<id>/` holding a `theme.json` and its image files. **No code changes** are needed to add a partner.

## Add a partner in 4 steps
1. `cp -r app/themes/_template app/themes/<id>` (folders starting with `_` are ignored by the builder, so this one never ships).
2. Edit `app/themes/<id>/theme.json` (every key is listed below) and replace `mark.svg` / `logo-stacked.svg`.
3. `bash tools/ship.sh build` (generates `theme.css`, `icon.svg`, `app/themes/themes.js`; fails with a clear message if a required key is missing or a map token is malformed).
4. Preview it: `?theme=<id>` (whole app) or `?partner=<id>` (hybrid: Turf Signal shell, partner name + logo inside the org). `?theme=default` and `?partner=none` go back.

Selector order: `?theme=` (preview) > the saved choice on the phone (preview) > the org setting (`DF.brandKit.fromOrg({ theme, partner_theme })`, or `THEME` / `PARTNER_THEME` in `config.public.js`) > `default` in `app/themes/index.json` (Turf Signal).

## Files in a pack
| File | What |
|---|---|
| `theme.json` | everything below |
| `mark.svg` | square logo mark (top bar, sign-in) |
| `logo-stacked.svg` | stacked logo for the splash + sign-in (`logoFull`) |
| `icon.svg` (generated, or hand-made when `custom: true`) | home-screen icon; `iconMark` = `door` / `house` / `pin` picks the generated glyph |
| `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` | only for `custom: true` packs (hand-made PNG icons) |
| `font/*.woff2` | optional self-hosted fonts, listed in `font.faces` |

## Text, identity and splash (swappable)
`appName`, `shortName`, `productName` (optional display name), `company`, `initials`, `logoMark`, `logoFull`, `iconMark`, `tagline` (splash; empty = no splash), `kicker`, `connecting`, `connectingSub`, `hud` (true = Today HUD pill), `manifestName`, `manifestShort`, `login.title`, `login.subtitle`, `login.footer`, `font.family`, `font.heading`, `font.faces[]`, `custom`, `hideFromSwitcher`.

## Colour tokens (`colors.*`, current template values)
Required: `primary` (brand orange in Turf Signal), `primaryInk` (text on primary), `ink`, `muted`, `line`, `bg`, `soft`, `theme` (browser bar). Optional ones fall back to the base light theme in `styles.css`.

| Token | Default in this template |
|---|---|
| `colors.primary` | #22c55e |
| `colors.primaryInk` | #052e16 |
| `colors.ink` | #f1f5f9 |
| `colors.muted` | #94a3b8 |
| `colors.line` | rgba(148, 163, 184, 0.18) |
| `colors.bg` | #0b1220 |
| `colors.soft` | #16213a |
| `colors.theme` | #0b1220 |
| `colors.surface` | #101a2e |
| `colors.glass` | rgba(16, 26, 46, .94) |
| `colors.fill` | #16213a |
| `colors.tintRed` | rgba(239, 68, 68, .16) |
| `colors.tintWarn` | rgba(245, 158, 11, .16) |
| `colors.tintInfo` | rgba(56, 189, 248, .16) |
| `colors.tintOk` | rgba(34, 197, 94, .16) |
| `colors.onWarn` | #fbbf24 |
| `colors.onInfo` | #7dd3fc |
| `colors.onOk` | #86efac |
| `colors.onBad` | #fca5a5 |
| `colors.toastBg` | #1e293b |
| `colors.accent2` | #38bdf8 |
| `colors.accent2Bright` | #7dd3fc |
| `colors.accent2Deep` | #0284c7 |
| `colors.accentDeep` | #16a34a |
| `colors.amber` | #f59e0b |
| `colors.field` | #070d18 |
| `colors.danger` | #ef4444 |
| `colors.scheme` | dark |
| `colors.ok` | #22c55e |
| `colors.info` | #38bdf8 |
| `colors.info2` | #38bdf8 |
| `colors.warn` | #f59e0b |
| `colors.draw` | #0284c7 |
| `colors.hot` | #22c55e |
| `colors.idle` | #64748b |
| `colors.toastAction` | #86efac |
| `colors.dangerLine` | rgba(239, 68, 68, .45) |
| `colors.mapBg` | #070d18 |
| `colors.mapPack` | #38bdf8 |
| `colors.mapComp` | #22c55e |
| `colors.topo` | rgba(148, 163, 184, .035) |

Optional power-user keys: `tokens` (raw CSS variables such as `--ts-*`), `alias` (point a colour at one of your own tokens), `vars` (extra CSS variables).

## Map tokens (`map.*`): cluster bubble + pin status colours
| Token | Default |
|---|---|
| `map.cluster` | `@primary` (the pack's primary colour; or a `#hex`) |
| `map.lasso` | `@primary` (the pack's primary / brand colour; or a `#hex`) |
| `map.pin.NEW` | #58C322 |
| `map.pin.NH1` | #7cc4f5 |
| `map.pin.NH2` | #3a8fe0 |
| `map.pin.NH3` | #1c4f9c |
| `map.pin.GB` | #ff5fa2 |
| `map.pin.P_GB` | #f2b705 |
| `map.pin.SOLD` | #1e8e3e |
| `map.pin.NI` | #e53935 |
| `map.pin.CELL` | #ab47bc |
| `map.pin.APPT` | #00a3a3 |
| `map.pin.APPT_MISS` | #b45309 |
| `map.pin.NQ` | #6b7280 |
| `map.pin.CST` | #2350d8 |
| `map.pin.NREL` | #26a69a |
| `map.pin.CCI` | #2d9cdb |
| `map.pin.PVL` | #a68a64 |
| `map.pin.EREL` | #78909c |
| `map.pin.WRL` | #8b0000 |
| `map.pin.WRM` | #5ec8f2 |
| `map.pin.CDSL` | #ff3b30 |
| `map.pin.WCUST` | #ff9a9a |

- `map.cluster`: colour of the cluster bubbles (shape, size, behaviour are fixed).
- `map.lasso`: colour of the area-select lasso fill and outline (defaults to the brand / cluster colour).
- `map.pin.<CODE>`: colour of that status pin on the map, in lists and in chips. Leave a code out to keep the built-in colour. The values above are the approved Turf Signal (KIM-34) colours; a test fails if the Turf Signal pack drifts from them.
- An org's own Pin Studio choices (Settings > Pins) still win over the pack, so a company can fine-tune after a partner theme is applied.
- Lasso colours and the colours of reps' rings are data, not theme.

## Rules
- Colours live in the pack only. The QA gate (`tests/scan_app.js`) fails on any hard-coded colour in app CSS/JS outside the theme files and the documented data palettes.
- Keep a muted danger red (`colors.danger`) for delete/error. Do not use red/pink for primary actions.
- Brand text lives in `theme.json` only; app code never contains a company name.
