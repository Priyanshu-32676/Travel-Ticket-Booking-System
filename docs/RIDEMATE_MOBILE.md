# RideMate on a phone

One website, two forms: below 640 px the phone form (`useMedia(PHONE)`), from 640 px the wide form. The five tabs at the bottom are shown below 768 px.

| Part | File |
|---|---|
| Header, five tabs, menu, sharing bar | `components/ridemate/RideMateLayout.jsx` |
| Top of the home page | `components/ridemate/RideHomeTop.jsx` |
| Choosing a place (whole screen) | `components/ridemate/RidePlaceSheet.jsx`, opened by `RideLocationSelector.jsx` |
| Search form | `components/ridemate/RideSearchForm.jsx` |
| Profile rows and folds | `components/ridemate/Group.jsx` |
| Buttons, cards, sheets, tabs, `Segments`, `PlacePair`, `Steps`, notices | `components/ridemate/ui.jsx`, classes `rm-*` in `src/index.css` |
| Live trip | `components/ridemate/live/*`, see `RIDEMATE_MAPS.md` |

Rules
- Everything that can be touched is at least 44 px high (`e2e/ridemate-access.spec.js`).
- No page is wider than the screen at 320, 360, 375, 390, 414, 430, 768, 844 × 390 (phone on its side), 1024 and 1440 px (`e2e/ridemate-screens.spec.js`).
- Movement uses `transform` and `opacity` with the times `--quick` and `--calm`. With "reduce motion" switched on nothing moves and the phone does not vibrate (`utils/haptics.js`).
- The tick after a payment appears only when the server has confirmed the payment.
- The current location is read without asking only when the person has allowed it before. Otherwise they tap "Use current location".
