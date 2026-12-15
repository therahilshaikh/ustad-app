# Ustad design contract

Ustad books bakery shifts: an owner needs a baker at a specific address for a specific shift; a worker
needs to know where, when, how far and what it pays. It is a shift board, not a taxi dispatcher, so the
map is a tool for choosing or checking a place, never a permanent background.

## Tokens (`src/theme.ts`)

| Token | Value | Use |
| --- | --- | --- |
| `colors.background` | #FFFFFF | Page |
| `colors.text` / `primary` | #000000 | Ink, primary buttons, selection |
| `colors.muted` | #545454 | Secondary text, icons |
| `colors.card` | #F3F3F3 | Grouped rows (`Panel`), unselected choices |
| `colors.accent` | #C45100 | Oven orange. Only the one time-critical fact (shift start, live state) |
| `colors.error` | #B3261E | Errors, destructive actions |

Type: Noto Sans 400/500/700 (`@expo-google-fonts/noto-sans`), embedded at build time by the
`expo-font` config plugin in `app.config.ts` (Android family `NotoSans`, iOS `Noto Sans`); `theme.fontFamily`
feeds Paper variants and `type` tokens. No runtime loading, so there is no blank-text state. Hindi glyphs fall
back to the system Noto Sans Devanagari. Expo Go and web lack the embedded files and use the system sans; a
dev build is needed to see Noto. Scale: title 28,
section 20, body 16, label 14. Weights 400/500/700 only. Never set fixed heights on text containers;
use `minHeight` so system font scaling works.

Spacing: 8dp grid (`space`), 20dp page margins (`space.screen`). Touch targets at least 48dp
(`touch.min`); primary buttons 56dp (`touch.primary`). Radius 12 for buttons/groups, 20 for sheets.

## Principles

- Left aligned. One primary action per screen, pinned in `BottomBar` when the screen scrolls.
- Lists, not card grids: one fact per `ListRow`; group related rows in one `Panel` with `RowDivider`.
- The accent appears once per screen at most, through `KeyFact`.
- No emoji, no all-caps labels, no decorative eyebrows, no large illustrations (`Empty` uses 64dp).
- Max three bottom tabs per workspace. Secondary admin sections go behind a menu, not segmented strips.
- Copy: plain verbs, sentence case, same action name through a flow. Errors say what happened and what to do.

## Wireframes

```
Customer home              Booking review             Worker home
+----------------------+   +----------------------+   +----------------------+
| Kharadi bakery     > |   | Review booking       |   | Available      [on] |
| Who do you need?     |   | Address        Kharadi|  | Next shift           |
| [Baker] [Packer] ... |   | Shift    Today 6:00 AM|  | 6:00 AM  (accent)    |
| Shift                |   | Radius          5 km  |  | Kharadi bakery 3.2km |
| (Now) (Later)        |   | Estimate      Rs 900  |  | Rs 900               |
|----------------------|   |----------------------|   |----------------------|
| [ Find a baker  56dp]|   | [ Book shift    56dp]|   | [ Accept shift 56dp] |
+----------------------+   +----------------------+   +----------------------+
 Home  Bookings  Account                               Jobs  Account
```

## Navigation contract

- Each workspace layout is `WorkspaceGate` wrapping Expo Router `Tabs` (no other navigation library); styling in `theme.tabBar`.
- Customer `/user`: Home (`index`), Bookings (`bookings`), Account (`account`). `address` is a hidden route (`href: null`, no tab bar).
- Worker `/labour`: Jobs (`index`), Account (`account`). `slots` (opened from Jobs) and `register` are hidden routes.
- Account tabs render the root `settings` screen with `embedded` (no back arrow, top inset only); `/settings` stays for header and admin use.
- Admin `/admin` keeps its single Stack; there is no public admin entry. Push taps still go through `canOpenNow` and the gates.
- Tab labels are always visible (sentence case, 14sp) with icons; the bar hides while the keyboard is open.

## Component contracts (`src/components`)

All existing exports are preserved (`BigButton`, `IconCard`, `IconLine`, `Illustration`, `Empty`,
`StatusChip`, `SkillPicker`, `Stars`, `StarInput`, `RadiusPicker`, `nextRadius`, sheets, `SupportLinks`).

- `Screen({ title?, subtitle?, children, footer?, scroll=true, edges=['top'], style? })` — safe-area page
  with 20dp margins and 16dp gaps; `footer` renders inside `BottomBar`. Use `edges={['top']}` under tabs.
- `BottomBar({ children })` — sticky action area respecting the bottom inset.
- `Section({ title?, action?, children })` — header row (48dp min) with optional trailing action.
- `ListRow({ icon?, title, detail?, value?, onPress?, chevron?, danger?, accessibilityLabel? })` — 56dp min row.
- `Panel({ children, style? })` — grey grouped surface; `RowDivider()` separates rows.
- `Notice({ tone: info|warning|error|success, icon?, text, action? })` — inline status, errors announce as alerts.
- `KeyFact({ label, value, icon? })` — the single accent-coloured fact.
- `BigButton` — now 56dp min height, 16sp bold label; `mode` and props unchanged.
- `Empty({ illustration?, text, action? })` — `action` is new and optional.
- `IconCard` — flat grey, 2dp black border when selected; props unchanged.
- `Header.headerRight()` — unchanged (language, settings, logout).
- Paper variants map to the scale: `headlineMedium` title 28, `titleLarge` section 20,
  `bodyLarge`/`bodyMedium` body 16, `bodySmall`/`label*` 14.

## Validation gaps

- `npx expo config --type prebuild` resolves the font plugin; `npx expo-doctor` passes 20/20.
- `npx tsc --noEmit` shows no errors in theme/config. The errors that remain are in workspace/onboarding files other steps are editing.
- Lint is blocked. `npx expo lint` cannot install `eslint`/`eslint-config-expo` because of a peer conflict that was already in the lockfile:
  `react@19.3.0` vs `react-dom@19.3.1` (via expo-router's radix deps). This is not a TLS problem. To fix it, align react with
  `npx expo install --fix` (or pin react-dom) and then rerun `npx expo lint`. `--legacy-peer-deps` was not used.
- Bottom tabs: `npx tsc --noEmit` passes and `npx expo export --platform android` bundles. Web export fails because `react-native-web` is not installed (existing). Tabs were not rendered on a device, so inset, TalkBack labels and keyboard hiding are unverified.
- No dev build, emulator or device run was done, so Noto rendering, compact screens, large fonts and Hindi wrapping are unverified.
