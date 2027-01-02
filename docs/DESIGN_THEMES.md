# Light and dark theme

- **Where the colours stand:** `design/tones.js`, each as a pair `[light, dark]`, in four kinds: text, surface, line and special. Tailwind and `src/index.css` take them from there as variables, so a page writes `text-ink` or `bg-white` and is right in both themes. Do not write a hex colour into a page.
- **Which theme:** the one of the device until the visitor chooses Light, Dark or Auto in the account, in the menu or in the admin sidebar. The choice is kept in this browser only (`yaarido_theme`).
- **No flash:** `public/theme.js` runs before the page is drawn. It is a file of its own because the security policy allows no script inside a page.
- **Navy and orange areas** look the same in both themes (`KEEPS` in `design/tones.js`); a card or a field on them turns dark again (`TURNS`). Use `bg-hero` for a large navy area, `bg-ink` for a button or a chosen chip, `bg-snow` for white in both themes.
- **Raised parts** (chosen segment, swap button, controls on the map) use `--x-raise`, grooves `--x-track`.
- **Maps:** the live trip has its own night colours (`night()` in `mapStyle.js`); the simple map is turned with a filter.
- **Print** is always light.
- **Checked by:** `src/test/theme.test.jsx` (contrast 4.5 : 1 of the text colours in both themes, switch, start file) and `e2e/theme.spec.js`.

## The new look (visual round 2)

`src/look.css` holds the second layer of the design. Every class begins with `v-`, every colour is a `--v-*` variable with its own value per theme (not an inversion): a morning in the light theme, a night with lit lamps in the dark one.

- **Type**: headings, times and prices use Yaarido Sans, a subset of Mona Sans (SIL Open Font License, `src/assets/fonts/OFL.txt`). The ₹ sign is a second small file.
- **Scene** (`components/look/Scene.jsx`): the top of a main page. The stylesheet names the pictures of both themes, so the browser fetches only the one that is seen.
- **Photo** (`components/look/Photo.jsx`): the cut-out car, bike, train, plane and bus.
- **Panel, console, pass, ride card, dock**: the surfaces of the three first screens (RideMate home, Find a ride, customer home).
- Paper stays white: the dark values apply to `@media screen` only.

## All other pages

`src/look-pages.css` brings the same look to every other page. It loads after `index.css`.

- **The three approved pages are the reference and stay as they are.** They carry the class `v-master` (`master` on `Scene`). The shared rules stand inside `:where(body:not(:has(.v-master)))`, so they never reach them. A part that is used on both kinds of page (`ui.jsx`, `RideCard`, `RidePass`, `RoleSwitch`) keeps its markup and its look there.
- **Names:** `v-` for the website and the traveller's pages, `a-` for the administration. Before using a new `v-` name, look whether `look.css` already has it.
- **Parts:** `Backdrop` (low sky behind the title), `Landscape` (small picture for an empty or finished state), `PageTop` (title, text and picture of a page), `Done` (what was finished), `common/EmptyState`, `common/Questions`.
- **Administration:** `.a-side` and `.a-link` (side menu of both halves), `.a-dos` (what waits), `.a-sum` (the night panel with the numbers of a period), `.a-ways` (bars that show where the money goes, as a part of what customers paid), `.a-stat` and `.a-n` (one number), `.a-filter` (filters, two columns on a phone).

## The public website: home page, header, footer, login

`src/look-home.css` holds what only the public website uses. Classes start with `hm-`.

| Part | File |
| --- | --- |
| Opening scene and headline | `components/home/HomeHero.jsx` |
| Booking panel (rides, train, flight, bus) | `GoSearch.jsx`, `HomeRidePanel.jsx`, `TicketPanel.jsx` |
| The five services | `components/home/ServiceTiles.jsx` |
| How it works, with the example phone | `components/home/HowItWorks.jsx` |
| Shared rides band | `components/home/JourneyShow.jsx` |
| Reasons, safety, extras, last call | `WhyUs.jsx`, `SafeRides.jsx`, `AlongTheWay.jsx`, `JoinBand.jsx` |

Rules:

- No numbers, ratings or quotes of customers that do not exist. The phone and the cards carry sample values and say so.
- What is switched off in the administration does not appear as available: buses say "Coming soon", and without RideMate the page speaks about tickets only.
- Safety texts say what is checked and that a check does not remove the risk.
- Each picture has a small version for phones. Night pictures load only in the dark theme.
- Motion stops with "reduce motion".

Logging out on a page of the account leads to the home page. A link to a page of the account without a login still leads to the login and then back to that page (`ProtectedRoute.jsx`, tested in `e2e/entry.spec.js`).
