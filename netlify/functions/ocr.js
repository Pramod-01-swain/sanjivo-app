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

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fallback: true,
        reason: "GEMINI_API_KEY is not set in Netlify Environment Variables yet."
      })
    };
  }

  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

  try {
    const { mode, imageBase64, mimeType, textContent } = JSON.parse(event.body || "{}");
    if ((!imageBase64 && !textContent) || !PROMPTS[mode]) {
      return { statusCode: 400, body: JSON.stringify({ fallback: true, reason: "Missing file/text or invalid mode." }) };
    }

    const parts = [{ text: PROMPTS[mode] + " Return raw JSON only with no markdown fences." }];
    if (imageBase64) {
      parts.push({ inline_data: { mime_type: mimeType || "image/jpeg", data: imageBase64 } });
    }
    if (textContent) {
      parts.push({ text: "Document text:\n" + String(textContent).slice(0, 12000) });
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts }] })
    });

    if (!res.ok) {
      return {
        statusCode: 200,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fallback: true,
          reason: `Gemini API returned HTTP ${res.status} (check GEMINI_API_KEY or GEMINI_MODEL=${model}).`
        })
      };
    }

    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const cleaned = raw.replace(/```json|```/g, "").trim();
    const draft = JSON.parse(cleaned);
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fallback: false, draft, engine: `Gemini (${model})` })
    };
  } catch (e) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fallback: true, reason: "Unable to parse Gemini OCR draft." })
    };
  }
};
