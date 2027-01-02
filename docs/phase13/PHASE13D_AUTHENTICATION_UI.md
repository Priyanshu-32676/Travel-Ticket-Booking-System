# Phase 13D — Authentication UI/UX Redesign

- **Shared Layout**: `src/components/auth/AuthLayout.jsx` (centreed split-screen card `max-w-[1160px]`, Midnight Navy `#0B1739` left panel with `auth-hero.webp`, white right form panel, compact mobile-first form priority).
- **Pages Redesigned**: `LoginPage.jsx`, `RegisterPage.jsx`, `ForgotPasswordPage.jsx`, `ResetPasswordPage.jsx`, and `VerifyEmailPage.jsx`.
- **Booking Continuity**: `LoginPage.jsx` preserves `location.state?.from?.state` across authentication redirects and validates internal redirect paths.
- **Asset Optimization**: `src/assets/auth-hero.png` (2,386,555 bytes) -> `src/assets/auth-hero.webp` (176,456 bytes, ~172 KB) with transparency preserved.
