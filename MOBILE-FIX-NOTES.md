# Mobile layout fix notes

## Findings

- The document already includes the responsive viewport setting; Next.js emits `width=device-width, initial-scale=1`.
- The home hero forced three purchase links into one horizontal row, while its large mobile spacing and minimum-height image pushed the model too far below the fold.
- The mobile drawer needed reliable scroll locking, Escape/backdrop closing, focus trapping/restoration, and route-aware closing. Its entrance animation also means it should be checked after the 220ms animation completes.
- The `/scrubs` route used a second navigation treatment instead of the shared site header. The announcement ticker and other horizontal content needed to remain clipped or scrollable within their own containers.

## Changes

- Added global box sizing, clipped document overflow, responsive media sizing, minimum-width protections for flex/grid children, shared page gutters, reduced-motion handling, and safe-area spacing for the fixed mobile purchase bar.
- Made the home hero CTAs stack on narrower phones and use two columns only when they fit; reduced mobile vertical spacing and used `object-fit: contain` so the model appears sooner without awkward cropping. Preserved the desktop two-column hero.
- Unified `/scrubs` with the shared header and announcement bar.
- Improved the mobile drawer’s accessibility and behavior, retained existing navigation destinations, and set primary drawer links to 18px.
- Kept the announcement bar’s height reserved and its marquee clipped to the viewport.
- Increased footer and wishlist tap targets.

## Files changed

- `MOBILE-FIX-NOTES.md`
- `app/coming-soon/page.tsx`
- `app/globals.css`
- `app/layout.tsx`
- `components/home/HomePageClient.tsx`
- `components/layout/AnnouncementBar.tsx`
- `components/layout/Footer.tsx`
- `components/layout/Header.tsx`
- `components/product/ProductCard.tsx`
- `components/scrubs-landing/ScrubsHero.tsx`
- `components/scrubs-landing/ScrubsLandingPage.module.css`
- `components/scrubs-landing/ScrubsLandingPage.tsx`

## Local checks

Run these from `E:\krinay-scrubs\frontend`:

```powershell
npx tsc --noEmit
npx eslint app/layout.tsx app/coming-soon/page.tsx components/home/HomePageClient.tsx components/layout/AnnouncementBar.tsx components/layout/Footer.tsx components/layout/Header.tsx components/product/ProductCard.tsx components/scrubs-landing/ScrubsHero.tsx components/scrubs-landing/ScrubsLandingPage.tsx
npm run build
npm run dev -- --hostname 0.0.0.0
```

In Chrome DevTools, use the device toolbar at 320, 360, 390, 412, 430, 768, 1024, and 1440px. At each size, run:

```js
({
  viewport: window.innerWidth,
  document: document.documentElement.clientWidth,
  scroll: document.documentElement.scrollWidth,
  noHorizontalOverflow:
    document.documentElement.scrollWidth <= document.documentElement.clientWidth
})
```

On browsers with overlay scrollbars, `document.documentElement.scrollWidth === window.innerWidth` should also be true. The desktop Chromium verification environment reserves 15px for its vertical scrollbar, so compare against `document.documentElement.clientWidth` there.

## Test on an Android phone

1. Connect the phone and development computer to the same Wi-Fi network.
2. Find the computer’s Wi-Fi IPv4 address with `ipconfig`.
3. Start the dev server with `npm run dev -- --hostname 0.0.0.0`, then open `http://<computer-ipv4>:3000` in Android Chrome. Allow Node.js through Windows Firewall on the private network if prompted.
4. On the phone, enable Developer options and USB debugging, connect it to the computer by USB, and accept the debugging prompt.
5. On desktop Chrome, open `chrome://inspect/#devices`, enable device discovery, and choose **Inspect** for the phone’s Krinay tab.
6. Check the home page and `/scrubs` at 360px and 412px widths, open and close the drawer using its close button, backdrop, and Escape key, and scroll through the product grids, forms, and footer.

## Verification results

- TypeScript passed.
- ESLint passed for the changed TypeScript files with two existing warnings (`<img>` in `app/layout.tsx`; unused helper in `components/product/ProductCard.tsx`).
- The production build passed. It reports an existing duplicate Mongoose index warning.
- Repository-wide ESLint still reports 34 errors and 25 warnings in unrelated files.
- The home page and `/scrubs` were checked at 320, 360, 375, 390, 412, 430, 768, 1024, and 1440px. `scrollWidth <= clientWidth` held at each size; the viewport meta tag and single H1 were present. In the production build, `/`, `/scrubs`, and `/cart` returned HTTP 200.
- The mobile drawer was visually checked after its entrance animation and verified for scroll locking, Escape/backdrop closing, and route-change closing. Desktop `/scrubs`, 360px `/scrubs`, and mobile home/menu/scrolled states were visually checked in Chromium.
- Physical Android hardware was not available in this environment; use the steps above for the real-phone check.
