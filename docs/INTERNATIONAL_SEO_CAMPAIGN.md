# HyperMockup — International & Domestic SEO + Global Launch Playbook

## 1. Programmatic SEO Landing Pages Implemented (`https://hypermockup.com/mockups`)

Every landing page is mobile-first server-rendered (SSR), bilingual (`?lang=en` + `?lang=vi` with `hreflang` + `x-default`), included in `/sitemap.xml`, allowed in `/robots.txt` & Edge Bot Shield (including Googlebot, Bingbot, Pinterestbot, Redditbot, Twitterbot, LinkedInBot, Facebook, WhatsApp), and emits `SoftwareApplication` / `CollectionPage` + `BreadcrumbList` + `FAQPage` JSON-LD.

| Landing Page URL | Primary International Keywords (EN) | Primary Domestic Keywords (VI) | Studio Deep Link |
|---|---|---|---|
| `/mockups` | 3D packaging mockup library, online 3D mockup generator | thư viện mockup bao bì 3D, kho mockup 3D online | `/studio#workspace` |
| `/mockups/330ml-can-mockup` | 330 ml can mockup, 330ml aluminum can mockup, 12 oz soda/beer can | mockup lon 330ml, mockup lon bia 330ml | `/studio?model=can-mango#workspace` |
| `/mockups/330ml-sleek-can-mockup` | 330 ml sleek can mockup, 320 ml can mockup, 12 oz sleek can | mockup lon cao 330ml sleek, mockup lon 320ml | `/studio?model=can-320#workspace` |
| `/mockups/250ml-slim-can-mockup` | 250 ml slim can mockup, 8.4 oz energy drink can mockup | mockup lon 250ml slim, mockup lon nước tăng lực | `/studio?model=can-250-slim#workspace` |
| `/mockups/250ml-short-can-mockup` | 250 ml short can mockup, stubby aluminum can mockup | mockup lon lùn 250ml, mockup lon nước yến | `/studio?model=can-250-short#workspace` |
| `/mockups/500ml-can-mockup` | 500 ml can mockup, 16 oz tallboy beer can mockup | mockup lon 500ml, mockup lon bia 500ml | `/studio?model=can-500#workspace` |
| `/mockups/180ml-mini-can-mockup` | 180 ml mini can mockup, 6 oz coffee can mockup | mockup lon mini 180ml, mockup lon cà phê | `/studio?model=can-180#workspace` |
| `/mockups/tray-mockup` | tray mockup, display tray mockup, beverage tray mockup, FEFCO 0421 dieline | mockup khay trưng bày, mockup khay 24 lon, khuôn bế FEFCO 0421 | `/studio?domain=packaging&template=fefco-0421-tray#workspace` |
| `/mockups/carton-mockup` | carton mockup, shipping carton mockup, FEFCO 0201 RSC dieline | mockup thùng carton 3D, thùng carton A1, FEFCO 0201 | `/studio?domain=packaging&template=fefco-0201-rsc#workspace` |
| `/mockups/beer-case-carton-mockup` | beer case mockup, 24 can carton mockup, FEFCO 0201E end-load | mockup thùng bia 24 lon, thùng carton mở ngang | `/studio?domain=packaging&template=fefco-0201e-beer-case#workspace` |
| `/mockups/mailer-box-mockup` | mailer box mockup, FEFCO 0427 mailer dieline, e-commerce box 3D | mockup hộp ship COD, mockup hộp mailer FEFCO 0427 | `/studio?domain=packaging&template=fefco-0427-mailer#workspace` |
| `/mockups/folding-box-mockup` | folding box mockup, tuck top box mockup, ECMA A21 dieline | mockup hộp giấy 3D, mockup hộp nắp gài đáy khóa | `/studio?domain=packaging&template=ecma-a21-snap-lock#workspace` |
| `/mockups/seal-end-carton-mockup` | seal end carton mockup, 4 pack can carton, ECMA A10 dieline | mockup hộp lốc 4 lon, hộp dán đáy ECMA A10 | `/studio?domain=packaging&template=ecma-a10-seal-end#workspace` |
| `/mockups/rigid-gift-box-mockup` | rigid box mockup, lid and base luxury gift box 3D | mockup hộp cứng âm dương, hộp quà nắp rời | `/studio?domain=packaging&template=rigid-lid-base#workspace` |
| `/mockups/tetra-prisma-carton-mockup` | tetra prisma mockup, aseptic juice/milk carton 330ml 500ml 1L | mockup hộp sữa giấy, mockup hộp Tetra Prisma | `/studio?model=tetra-prisma-1000ml#workspace` |
| `/mockups/glass-bottle-mockup` | glass bottle mockup 3D, 280ml coffee / 290ml juice bottle | mockup chai thủy tinh 3D, chai thủy tinh 290ml | `/studio?model=basil-strawberry#workspace` |
| `/mockups/pet-bottle-mockup` | PET bottle mockup 3D, 330ml / 500ml / 1L / 1.5L plastic bottle | mockup chai nhựa PET 3D, chai 500ml / 1.5 lít | `/studio?model=pet-aloe#workspace` |
| `/mockups/pp-bottle-mockup` | PP bottle mockup 3D, 1L / 2L opaque milk bottle | mockup chai nhựa PP đục 3D, chai 1 lít / 2 lít | `/studio?model=pp-500#workspace` |
| `/mockups/paper-coffee-cup-mockup` | paper coffee cup mockup 3D, 12oz / 16oz cup with sleeve | mockup ly giấy cà phê 3D, mockup quai giấy | `/studio?model=cup-paper-2-12oz#workspace` |
| `/mockups/coffee-stick-pack-mockup` | coffee stick pack mockup 3D, 18g sachet pouch dieline | mockup gói cà phê stick 18g, mockup túi sachet | `/studio?model=pouch-stick-18g#workspace` |

---

## 2. Day-1 Launch Checklist (Execute Right After Deploy)

1. **Deploy to Cloudflare (`npm run cf:deploy`)** and verify `https://hypermockup.com/sitemap.xml` returns all 28 URLs (`/` + `/studio` + `/mockups` + 19 `/mockups/*` + `/about` + `/contact` + 4 `/legal/*`).
2. **Google Search Console (`search.google.com/search-console`)**:
   - Re-submit `https://hypermockup.com/sitemap.xml`.
   - Use **URL Inspection → Request Indexing** on the highest-priority international money pages first:
     - `https://hypermockup.com/mockups`
     - `https://hypermockup.com/mockups/330ml-can-mockup`
     - `https://hypermockup.com/mockups/330ml-sleek-can-mockup`
     - `https://hypermockup.com/mockups/tray-mockup`
     - `https://hypermockup.com/mockups/carton-mockup`
     - `https://hypermockup.com/mockups/mailer-box-mockup`
     - `https://hypermockup.com/mockups/folding-box-mockup`
     - `https://hypermockup.com/mockups/paper-coffee-cup-mockup`
     - `https://hypermockup.com/mockups/tetra-prisma-carton-mockup`
3. **Bing Webmaster Tools (`bing.com/webmasters`)**:
   - Import directly from Google Search Console (takes 30 seconds) and submit `https://hypermockup.com/sitemap.xml` — Bing powers Bing, DuckDuckGo, Yahoo, and Copilot Search internationally.

---

## 3. International Promotion Campaign Channels & Ready-to-Use Copy

### A. Pinterest (Highest-ROI Free Organic Traffic for Packaging Mockups!)
Designers globally search Pinterest for `"330ml sleek can mockup"`, `"display tray dieline"`, `"coffee cup mockup"`, `"mailer box mockup"`.
- Create 1 board: **Free Online 3D Packaging Mockups & 1:1 mm Dielines**
- Publish **19 vertical pins (1000 × 1500 px)** — one per `/mockups/[slug]` page — showing an 8K HyperMockup render + the 1:1 mm dieline overlay, linking directly to `https://hypermockup.com/mockups/[slug]?lang=en`.

### B. Reddit (Targeted Designer & Packaging Communities)
Post a genuine, value-first showcase (no spammy hard-sell — include a short 15s GIF/video of wrapping a label onto a 330 mL sleek can + packing 24 cans into an FEFCO 0421 display tray in WebGL!):
- `r/packagingdesign`
- `r/graphic_design`
- `r/Design`
- `r/WebGL` / `r/threejs` (tech showcase of parametric millimeter FEFCO CAD + refractive WebGL glass!)
- `r/SideProject`

**Sample English Post (r/packagingdesign / r/SideProject):**
> **Title:** I built a browser-based 3D packaging mockup studio & 1:1 mm CAD dieline generator (330 mL sleek/standard cans, FEFCO trays & cartons, bottles — no Photoshop/Blender needed)
>
> **Body:** Hey everyone! I got tired of hunting for mismatched PSDs and fighting Blender UVs just to preview a 330 mL sleek can or build a custom FEFCO 0421 beverage tray.
> So I built **HyperMockup** (`https://hypermockup.com/mockups?lang=en`):
> - Real-time WebGL2 PBR mockups for 330 mL standard & 330 mL sleek (320 mL) cans, 250 mL slim / 500 mL cans, glass/PET/PP bottles, Tetra Prisma cartons, paper coffee cups (4–22 oz with sleeve), and 18g stick packs
> - Parametric millimeter CAD boxes & trays (`FEFCO 0421`, `FEFCO 0201`, `FEFCO 0201E`, `FEFCO 0427`, `ECMA A10`, `ECMA A21`, 2-piece Rigid Boxes) with live 3D folding and 1:1 mm PDF/SVG/DXF export
> - You can even pack your custom branded cans/bottles straight into a 12-pack or 24-pack tray/carton in one click
> - Free welcome + daily check-in coins, pay-as-you-go with no forced subscription.
>
> Would love brutal feedback from packaging designers on what container or FEFCO/ECMA structure I should add next!

### C. Product Hunt / X (Twitter) / LinkedIn / Behance
- **Tagline (60 chars):** `3D packaging mockups & 1:1 mm CAD dielines in your browser`
- **Behance / Dribbble Case Study:** Publish 3 mini projects ("330 mL Sleek Can Concept", "24-Can FEFCO 0421 Beverage Tray", "12 oz Specialty Coffee Cup + Stick Pack") linking back to `/mockups/330ml-sleek-can-mockup`, `/mockups/tray-mockup`, and `/mockups/paper-coffee-cup-mockup` for high-authority dofollow/referral backlinks.
- **Directory Backlinks (International SaaS & Design Lists):** Submit to AlternativeTo (listed as alternative to Pacdora, Yellow Images, Placeit, Dimension), SaaSHub, Toolify, and Product Hunt.
