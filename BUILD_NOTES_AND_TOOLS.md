# Sanjivo — Complete Build Steps & Tools List

> Stored alongside all project modules so you can explain every decision, tool, and step anytime someone asks.

**Project Name:** Sanjivo *(formerly drafted as CareBloom)*  
**Brand Assets:** Option #1 Primary Wordmark Logo (`sanjivo-logo.jpg`) + Option #3 Deep-Teal Squircle App Icon (`sanjivo-icon.jpg`)  
**Brand Palette:** Ocean Teal (`#0F4C5C`) • Emerald-Sage (`#169873`) • Warm Coral-Amber (`#F27D42`)  
**Monthly Tool Cost:** **₹0 / month**  
**App Source Folder:** `/home/antigravity/sanjivo-app/`  
**Publish Status:** Built & verified locally — **paused before publishing to Netlify** until you approve!

---

## 1. Complete Tools, APIs & Connectors Used (Dec 2026 Verified)

| Category | Tool / Technology Used | Cost | Purpose in Sanjivo |
|---|---|---|---|
| **Code Repository** | **GitHub** (`sanjivo-app`) | ₹0 | Stores source code, SQL schema, docs & triggers auto-deploy to Netlify |
| **Hosting & HTTPS** | **Netlify Free** (`netlify.toml`) | ₹0 | Static hosting + HTTPS link + serverless Functions (*awaiting your permission to publish*) |
| **Serverless Backend** | **Netlify Functions** (`ocr.js`, `alert.js`, `config.js`) | ₹0 | Keeps secret keys (`GEMINI_API_KEY`, `TELEGRAM_BOT_TOKEN`) safely off the browser |
| **Cloud Database & Storage** | **Supabase Free** (Mumbai `ap-south-1`, `supabase/schema.sql`) | ₹0 | 12 PostgreSQL tables + private bucket `sanjivo-docs` for Rx/lab/vet/pet photos |
| **Offline / Instant Persistence** | **Browser `localStorage` + JSON/CSV Export** | ₹0 | Dual-mode fallback so the app runs instantly with zero crashes before cloud keys are added |
| **AI OCR Drafting** | **Google Gemini API Free Tier** (`gemini-2.5-flash`) | ₹0 | Drafts BP/Sugar/Oximeter screens, Lab Reports & Prescriptions (**always Check & Confirm!**) |
| **Smartwatch / Device Tracking** | **Snap Device Screen + Browser Watch CSV Parser** | ₹0 | Works across Omron, Accu-Chek, Noise, boAt, Fire-Boltt + **Manual Entry fallback** |
| **Automatic Alerts** | **Telegram Bot API (`@BotFather`)** | ₹0 | Unlimited automated alerts for High BP, low SpO₂, missed meds, low stock & overdue vaccines |
| **1-Tap Share & Emergency** | **`wa.me` click-to-chat + `tel:` / `108` / Call Vet** | ₹0 | Pre-filled WhatsApp share (tap Send) & instant phone dialer (tap Call) |
| **Multi-Language UI** | **JSON Translation Map** (`js/i18n.js`) | ₹0 | English, हिन्दी, मराठी, தமிழ், বাংলা (+ optional Bhashini later) |
| **Voice Readout** | **Browser Speech API** (`window.speechSynthesis`) | ₹0 | Spoken health & medicine status for elderly parents |
| **Printable Doctor PDF** | **Browser `window.print()` + `@media print`** | ₹0 | Clean human-only Doctor Visit Summary PDF (no pet info!) |
| **Phone App Feel (PWA)** | **`manifest.webmanifest` + Sanjivo Icon** | ₹0 | Free "Add to Home Screen" installation on Android & iPhone (no Play Store fee) |
| **Logo Design** | **AI Image Generation** (Option #1 + Option #3) | ₹0 | Calm, trustworthy emblem evolved from your original sketch (soft teal plus instead of red cross) |
| **Presentation & Docs** | **HTML Deck (`sanjivo_presentation_deck.html`) + Google Slides** | ₹0 | Ready to present right now + ready to push to Google Slides once plugin is connected |

### Paid or Shut-Down Traps We Intentionally Skipped
- **WhatsApp Business Cloud API** — stopped free utility alert templates on Oct 1, 2026 (~₹0.115 + GST/msg in India + card & verification).
- **Automated Voice Calls (Twilio / Exotel)** — paid per minute + business KYC.
- **Google Fit REST API** — shutting down end of 2026.
- **Legacy Fitbit Web API** — turned off Nov 2, 2026 (HTTP 410).
- **RxImage API** — discontinued Dec 31, 2021.
- **Google Custom Search JSON API** — closed to new customers Jan 2026; shuts down Jan 1, 2027.

---

## 2. Step-by-Step Record of Everything Built

1. **Product Planning & Non-Coder Workflow** — Defined target users (health-conscious users, BP/diabetes patients, elderly parents & caregivers) and mapped the ₹0 AI Orchestrator workflow (`health_wellbeing_app_blueprint.md`, `ai_orchestrator_visual_guide.html`).
2. **Module Separation & Iteration** — Removed Pet content completely from Modules 1 & 2 to keep medical records clean.
3. **Module 2 (Multi-Rx Medicine Reminder)** — Built Pillbox slots, Multi-doctor Rx support (BP, Skin, Eye, Dental), form types, 3-part image recognition & caregiver alerts (`module2_medicine_reminder_guide.html`, `module2_medicine_reminder_preview.html`).
4. **Module 3 (Real-Life Family Pet Care Tracker)** — Re-scoped via `/grill-me` from virtual pet/XP into a pure multi-pet real-life family care tracker with `"Done by WHO & WHEN"` stamps, vet cards, supplies & weight chart (`module3_pet_companion_guide.html`, `module3_pet_companion_preview.html`).
5. **Module 1 (Personal Health Manager)** — Re-scoped via `/grill-me` with Solo/Family privacy toggles, custom doctor limits, Home Vitals/BMI, Lab OCR + screenings, 5 languages, Voice Readout, Doctor PDF, and **Snap Device Screen + Watch CSV Import side by side with Manual Entry fallback** (`module1_health_manager_guide.html`, `module1_health_manager_demo.html`).
6. **Alert Clarification & ₹0 Lock-In** — Verified automatic Telegram vs. 1-tap `wa.me` / `tel:` differences and locked the ₹0 alert combo.
7. **24-Hour Roadmap (GitHub + Supabase + Netlify)** — Tailored the full sprint roadmap, Hour-9 deploy checkpoint, and 6 sprint prompts (`carebloom_master_roadmap.html`).
8. **Brand Identity for "Sanjivo"** — Elevated your reference sketch into **Option #1 (`sanjivo-logo.jpg`)** and matching **Option #3 (`sanjivo-icon.jpg`)** replacing the harsh bright red cross with a calm rounded teal/white plus.
9. **Full Unified App Build (`/home/antigravity/sanjivo-app/`)** — Assembled:
   - `index.html`, `styles.css`, `manifest.webmanifest`, `assets/sanjivo-logo.jpg`, `assets/sanjivo-icon.jpg`
   - `js/i18n.js` (5 languages), `js/data.js` (Indian family seed + SVG samples), `js/supabase-client.js` (dual-mode storage + Netlify Fn client), `js/app.js` (all 3 modules + Family + Doctor PDF)
   - `supabase/schema.sql` (12 linked tables + starter seed + RLS policies)
   - `netlify.toml`, `netlify/functions/{config,ocr,alert}.js`, `.env.example`, `.gitignore`, `README.md`
10. **Documentation & Presentation** — Created `sanjivo_user_manual.html` (printable user guide), `sanjivo_presentation_deck.html` (10-slide deck ready for presenting / Google Slides import), and this note (`sanjivo_build_notes_and_tools.md`).
11. **Next Pending Actions (Waiting on You):**
    - Approve when you're ready to **publish to Netlify**.
    - Connect **Google Slides** plugin (if you want me to create the live editable Google Slides file in your Drive).
    - Connect **GitHub** plugin (if you want me to create `sanjivo-app` and push directly).

---

## 3. Files Inside This Project Modules Folder
- `sanjivo_user_manual.html` — Printable User Manual Guide
- `sanjivo_presentation_deck.html` — 10-Slide Presentation Deck (with speaker notes)
- `sanjivo_build_notes_and_tools.md` — This complete steps & tools record
- `carebloom_master_roadmap.html` — 24-Hour GitHub + Supabase + Netlify Sprint Roadmap
- `module1_health_manager_guide.html` & `module1_health_manager_demo.html`
- `module2_medicine_reminder_guide.html` & `module2_medicine_reminder_preview.html`
- `module3_pet_companion_guide.html` & `module3_pet_companion_preview.html`
- `health_wellbeing_app_blueprint.md` & `ai_orchestrator_visual_guide.html`
