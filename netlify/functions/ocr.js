// Netlify Function: POST /.netlify/functions/ocr
// Uses Google Gemini API Free Tier to extract DRAFT values from Images, PDFs, or Docs.
// Client MUST show Check & Confirm UI before saving any value!
// Default model uses gemini-3.5-flash-lite (current free-tier multimodal model for text/image/PDF).
// Override anytime via GEMINI_MODEL in Netlify Environment Variables.

const PROMPTS = {
  bp: 'Extract blood pressure readings from this monitor screen or document as JSON only: {"sys": number, "dia": number, "pulse": number, "ctx": "Morning"|"Evening"}.',
  sugar: 'Extract blood glucose reading in mg/dL from this glucometer screen or document as JSON only: {"val": number, "ctx": "Fasting"|"After Meal"}.',
  oximeter: 'Extract SpO2 percent and pulse bpm from this oximeter screen or document as JSON only: {"spo2": number, "pulse": number}.',
  lab: 'Extract the main lab test result from this report (image/PDF/text) as JSON only: {"test": string, "value": string, "unit": string, "date": "YYYY-MM-DD"}.',
  rx: 'Extract doctor, specialty, first visible medicine, form and duration from this prescription (image/PDF/text) as JSON only: {"doctor": string, "specialty": string, "medName": string, "form": "Tablet"|"Cream"|"Drops"|"Syrup"|"Inhaler", "freq": string}.'
};

function json(obj, code = 200) {
  return {
    statusCode: code,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    body: JSON.stringify(obj)
  };
}

function parseBody(event) {
  const raw = event.body || "{}";
  const decoded = event.isBase64Encoded ? Buffer.from(raw, "base64").toString("utf8") : raw;
  return JSON.parse(decoded);
}

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return json({ fallback: true, reason: "Method not allowed" }, 405);
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return json({
      fallback: true,
      reason: "GEMINI_API_KEY is not set in Netlify Environment Variables yet."
    });
  }

  const model = (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();

  try {
    const { mode, imageBase64, mimeType, textContent } = parseBody(event);
    if ((!imageBase64 && !textContent) || !PROMPTS[mode]) {
      return json({ fallback: true, reason: "Missing file/text or invalid mode." }, 400);
    }

    if (imageBase64 && String(imageBase64).length > 5200000) {
      return json({
        fallback: true,
        reason: "File is too large for serverless Gemini OCR (keep under ~3.8 MB) — using free browser reader."
      });
    }

    const parts = [{ text: PROMPTS[mode] + " Return raw JSON only with no markdown fences." }];
    if (imageBase64) {
      parts.push({ inline_data: { mime_type: mimeType || "image/jpeg", data: imageBase64 } });
    }
    if (textContent) {
      parts.push({ text: "Document text:\n" + String(textContent).slice(0, 12000) });
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(endpoint, {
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

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      const apiMsg = errBody?.error?.message ? `: ${errBody.error.message}` : "";
      const hint = res.status === 401
        ? " (new AI Studio auth keys can take ~1 minute to activate)"
        : res.status === 404
          ? ` (check GEMINI_MODEL=${model})`
          : "";
      return json({
        fallback: true,
        reason: `Gemini API returned HTTP ${res.status}${apiMsg}${hint}`
      });
    }

    const data = await res.json();
    const resParts = data?.candidates?.[0]?.content?.parts || [];
    const raw = resParts
      .filter(p => p && typeof p.text === "string" && !p.thought)
      .map(p => p.text)
      .join("\n")
      .trim();

    if (!raw) {
      return json({ fallback: true, reason: "Gemini returned an empty response — using free browser reader." });
    }

    const cleaned = raw.replace(/^```json\s*|^```\s*|```$/g, "").trim();
    const draft = JSON.parse(cleaned);
    if (!draft || typeof draft !== "object" || Array.isArray(draft)) {
      return json({ fallback: true, reason: "Gemini returned unexpected JSON shape." });
    }

    return json({ fallback: false, draft, engine: `Gemini (${model})` });
  } catch (e) {
    return json({
      fallback: true,
      reason: "Unable to parse Gemini OCR draft — using free browser reader."
    });
  }
};
