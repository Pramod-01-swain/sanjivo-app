<div align="center">
  <img src="assets/sanjivo-logo.jpg" alt="Sanjivo Logo" width="140" />
  <h1>Sanjivo — Family Health, Multi-Rx &amp; Pet Care</h1>
  <p>Calm, trustworthy, ₹0/month family health web app built for Indian families, BP/diabetes patients, elderly parents &amp; pet caretakers.</p>
</div>

## 3 Cleanly Separated Modules (+ Shared Family Hub)
1. **💚 Personal Health Manager** *(zero Pet clutter)* — Daily Check-In (editable goals + Watch CSV Import + Manual fallback), BP & Sugar (Snap Device Screen OCR draft → Check & Confirm + Manual + custom limits + 7/30/90d charts), Home Vitals (SpO₂, Pulse, Temp, Weight + auto-BMI), Lab Reports & Screenings (Eye/ECG/Dental/Foot), and **1-click Doctor Visit PDF**.
2. **💊 Multi-Rx Medicine Reminder** *(zero Pet clutter)* — Morning/Afternoon/Night pillbox, Multiple doctor prescriptions (BP/Sugar, Skin/Derm, Eye/ENT, Dental), Rx OCR draft → Check & Confirm, Form types (Tablet/Cream/Drops/Syrup/Inhaler), Manual Add, Camera photo upload, Low-stock warning (`≤ 5`), and Caregiver alerts.
3. **🐾 Real-Life Family Pet Care Tracker** *(zero virtual pet / zero XP / zero games)* — Multi-pet switcher (Dog/Cat/Bird/Rabbit/Other), `"Done by WHO • WHEN"` stamps to prevent double-feeding, Vet & Vaccine cards + `tel:` Call Vet, Supplies stock + `wa.me` refill list, Grooming & Weight trend chart.
4. **👨‍👩‍👧 Family Hub** — Member switcher, per-member privacy toggles (`share_vitals`, `hide_mood_notes`), JSON/CSV Backup Export & Restore, recent Telegram alert log.

## Shared Accessibility & ₹0 Safety Features
- **5 Languages:** English, हिन्दी, मराठी, தமிழ், বাংলা (`js/i18n.js`).
- **Senior Mode:** Larger text & chunky touch targets.
- **Voice Readout:** Free Browser Speech API (`window.speechSynthesis`).
- **Alerts (₹0 Combo):** Automatic **Telegram Bot** (`@BotFather`) + 1-tap **WhatsApp (`wa.me`)** & **Call / `108` (`tel:`)**.
- **Safety First:** Medical/vet disclaimer banner, mandatory human **Check & Confirm** before saving any OCR/CSV draft, and **Manual Entry fallback** on every screen.
- **Free PWA:** Install straight onto Android / iPhone Home Screen (`manifest.webmanifest`).

## Free Setup (GitHub → Supabase → Netlify)
1. **GitHub:** Connect `Pramod-01-swain/sanjivo-app` to Netlify.
2. **Supabase Free (Mumbai `ap-south-1`):**
   - Open **SQL Editor → New Query** → paste `supabase/schema.sql` → click **Run** (creates all 12 tables).
   - Open **Storage** → create a private bucket named **`sanjivo-docs`**.
   - Open **Authentication → URL Configuration**:
     - Set **Site URL** to your Netlify site URL (e.g. `https://<your-site>.netlify.app`).
     - Add `https://<your-site>.netlify.app/**` to **Redirect URLs** (required for Google login & Email Magic Link callbacks).
   - Open **Authentication → Providers**:
     - Enable **Email** (for Magic Link sign-in).
     - Optional: enable **Google** with your OAuth Client ID & Secret from Google Cloud Console.
3. **Netlify Free:**
   - **Add new site → Import an existing project → GitHub → `sanjivo-app`**.
   - Add variables from `.env.example` inside **Site configuration → Environment variables**:
     - `SUPABASE_URL`, `SUPABASE_ANON_KEY` (public values)
     - `GEMINI_API_KEY`, optional `GEMINI_MODEL` (`gemini-3.5-flash-lite` default), `TELEGRAM_BOT_TOKEN`, optional `TELEGRAM_DEFAULT_CHAT_ID` (server secrets only!)
   - Trigger a **redeploy** after changing env vars (Netlify Functions pick up new env vars on deploy).
4. **Verify Inside the App (Family tab):**
   - Click **Check Supabase** to confirm `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `family_members` table are live.
   - Open your Telegram bot, tap **Start**, send `Hi`, then click **Test Telegram** (auto-detects Chat ID if `TELEGRAM_DEFAULT_CHAT_ID` is blank).

*Note: Even before env vars are added, Sanjivo runs smoothly in **Local Mode** (`localStorage`) with free in-browser OCR/PDF/DOCX/TXT reading and Export/Import JSON backup.*

## What We Deliberately Skipped (Dec 2026)
- **WhatsApp Business Cloud API & Twilio** (paid per alert / KYC).
- **Google Fit REST API & legacy Fitbit Web API** (deprecated/shut down in 2026).
- **RxImage & Google Custom Search JSON API** (retired / closing Jan 2027).

## V2 Future Roadmap
- Full Supabase Auth login + strict `family_id`-scoped RLS policies.
- Optional Serper.dev medicine strip suggestions behind a Netlify Function.
- Optional Google Health API v4 (post-review) & weekly email digests via Brevo/Resend Free.
