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

The other pages still use the earlier layer and follow once the three screens are approved.
