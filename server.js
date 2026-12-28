const express = require("express");
const path = require("path");
const fs = require("fs");
const admin = require("firebase-admin");

const app = express();
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? "0.0.0.0" : "127.0.0.1";

const configPath = path.join(__dirname, "firebase-applet-config.json");
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, "utf8"));

if (!admin.apps.length) {
  admin.initializeApp({
    projectId: firebaseConfig.projectId
  });
}

const { getFirestore } = require("firebase-admin/firestore");
const adminDb = getFirestore(admin.app(), firebaseConfig.firestoreDatabaseId);

app.use(express.json({ limit: "6mb" }));

// Security headers
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

// Verify Firebase ID token for protected backend routes
async function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ error: "Missing Authorization Bearer token." });
  }
  try {
    const decoded = await admin.auth().verifyIdToken(match[1]);
    req.user = decoded;
    return next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired sign-in token." });
  }
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});

app.get("/api/config", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({
    hasGemini: Boolean((process.env.GEMINI_API_KEY || "").trim()),
    hasTelegram: Boolean((process.env.TELEGRAM_BOT_TOKEN || "").trim()),
    geminiModel: (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim()
  });
});

const OCR_PROMPTS = {
  bp: 'Extract blood pressure readings from this monitor screen or document as JSON only: {"sys": number, "dia": number, "pulse": number, "ctx": "Morning"|"Evening"}.',
  sugar: 'Extract blood glucose reading in mg/dL from this glucometer screen or document as JSON only: {"val": number, "ctx": "Fasting"|"After Meal"}.',
  oximeter: 'Extract SpO2 percent and pulse bpm from this oximeter screen or document as JSON only: {"spo2": number, "pulse": number}.',
  lab: 'Extract the main lab test result from this report (image/PDF/text) as JSON only: {"test": string, "value": string, "unit": string, "date": "YYYY-MM-DD"}.',
  rx: 'Extract doctor, specialty, first visible medicine, form and duration from this prescription (image/PDF/text) as JSON only: {"doctor": string, "specialty": string, "medName": string, "form": "Tablet"|"Cream"|"Drops"|"Syrup"|"Inhaler", "freq": string}.'
};

app.post("/api/ocr", requireAuth, async (req, res) => {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return res.json({
      fallback: true,
      reason: "Cloud AI OCR key not configured — using built-in browser reader."
    });
  }

  const model = (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();
  const { mode, imageBase64, mimeType, textContent } = req.body || {};
  if ((!imageBase64 && !textContent) || !OCR_PROMPTS[mode]) {
    return res.status(400).json({ fallback: true, reason: "Missing file/text or invalid mode." });
  }

  if (imageBase64 && String(imageBase64).length > 5200000) {
    return res.json({ fallback: true, reason: "Image is too large — using built-in browser reader." });
  }

  try {
    const parts = [{ text: OCR_PROMPTS[mode] + " Return raw JSON only with no markdown fences." }];
    if (imageBase64) {
      parts.push({ inline_data: { mime_type: mimeType || "image/jpeg", data: imageBase64 } });
    }
    if (textContent) {
      parts.push({ text: "Document text:\n" + String(textContent).slice(0, 12000) });
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const apiRes = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: { responseMimeType: "application/json" }
      })
    });

    if (!apiRes.ok) {
      const errBody = await apiRes.json().catch(() => null);
      const apiMsg = errBody?.error?.message ? `: ${errBody.error.message}` : "";
      return res.json({
        fallback: true,
        reason: `OCR API returned HTTP ${apiRes.status}${apiMsg}`
      });
    }

    const data = await apiRes.json();
    const resParts = data?.candidates?.[0]?.content?.parts || [];
    const raw = resParts
      .filter(p => p && typeof p.text === "string" && !p.thought)
      .map(p => p.text)
      .join("\n")
      .trim();

    if (!raw) {
      return res.json({ fallback: true, reason: "Empty OCR response — using built-in browser reader." });
    }
    const cleaned = raw.replace(/^```json\s*|^```\s*|```$/g, "").trim();
    const draft = JSON.parse(cleaned);
    if (!draft || typeof draft !== "object" || Array.isArray(draft)) {
      return res.json({ fallback: true, reason: "Unexpected OCR response format." });
    }
    return res.json({ fallback: false, draft, engine: "Smart OCR" });
  } catch (err) {
    return res.json({ fallback: true, reason: "Unable to parse OCR draft — using built-in browser reader." });
  }
});

app.post("/api/alert", requireAuth, async (req, res) => {
  const { memberName, text, shareVitals, action } = req.body || {};
  if (action !== "test" && !shareVitals) {
    return res.json({ sent: false, reason: "Sharing is turned off by this member's privacy setting." });
  }

  const safeText = String(text || (action === "test" ? "Test family alert checked." : "Please check in.")).slice(0, 450);

  // Persist alert event server-side using verified UID (never trust client ownerId)
  try {
    await adminDb.collection("alerts").add({
      ownerId: req.user.uid,
      text: action === "test" ? "Alert channel checked successfully." : safeText,
      ts: Date.now()
    });
  } catch (err) {
    console.error("Failed to log alert:", err.message);
  }

  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  let chatId = (process.env.TELEGRAM_DEFAULT_CHAT_ID || "").trim();
  if (!token) {
    return res.json({
      sent: false,
      preview: true,
      reason: "Alert saved to your family log. Use WhatsApp or Call for instant sharing."
    });
  }

  try {
    if (!chatId) {
      const updRes = await fetch(`https://api.telegram.org/bot${token}/getUpdates`);
      const updData = await updRes.json().catch(() => null);
      if (!updRes.ok || !updData || !updData.ok) {
        return res.json({ sent: false, reason: (updData && updData.description) || `Telegram error HTTP ${updRes.status}` });
      }
      const results = Array.isArray(updData.result) ? updData.result : [];
      const latest = results.slice().reverse().find(u => u?.message?.chat?.id || u?.my_chat_member?.chat?.id);
      const foundId = latest?.message?.chat?.id || latest?.my_chat_member?.chat?.id;
      if (!foundId) {
        return res.json({ sent: false, reason: "Open your bot in Telegram, tap Start, send 'Hi', then retry." });
      }
      chatId = String(foundId);
    }

    const message = action === "test"
      ? "Sanjivo Test Alert\nYour Telegram bot is connected and working!"
      : `Sanjivo Alert\nMember: ${String(memberName || "Family").slice(0, 100)}\n${safeText}`;

    const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: message })
    });
    const tgData = await tgRes.json().catch(() => null);
    if (!tgRes.ok || !tgData || !tgData.ok) {
      return res.json({ sent: false, reason: (tgData && tgData.description) || `Telegram HTTP ${tgRes.status}` });
    }
    return res.json({ sent: true, chatId });
  } catch (err) {
    return res.json({ sent: false, reason: "Alert dispatch failed." });
  }
});

// Serve ONLY public frontend files (never expose server.js, package.json, rules, or dotfiles)
app.use("/assets", express.static(path.join(__dirname, "assets")));
app.use("/js", express.static(path.join(__dirname, "js")));
app.get("/styles.css", (req, res) => res.sendFile(path.join(__dirname, "styles.css")));
app.get("/manifest.webmanifest", (req, res) => {
  res.setHeader("Content-Type", "application/manifest+json");
  res.sendFile(path.join(__dirname, "manifest.webmanifest"));
});
app.get("/", (req, res) => res.sendFile(path.join(__dirname, "index.html")));
app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({ error: "API route not found." });
  }
  return res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, HOST, () => {
  console.log(`Sanjivo server running at http://localhost:${PORT}`);
});
