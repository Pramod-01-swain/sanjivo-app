// Netlify Function: POST /.netlify/functions/ocr
// Uses Google Gemini API Free Tier to extract DRAFT values only.
// Client MUST show Check & Confirm UI before saving any value!

const PROMPTS = {
  bp: 'Extract blood pressure readings from this monitor screen as JSON only: {"sys": number, "dia": number, "pulse": number, "ctx": "Morning"}.',
  sugar: 'Extract blood glucose reading in mg/dL from this glucometer screen as JSON only: {"val": number, "ctx": "Fasting"}.',
  oximeter: 'Extract SpO2 percent and pulse bpm from this oximeter screen as JSON only: {"spo2": number, "pulse": number}.',
  lab: 'Extract the main lab test result from this report photo as JSON only: {"test": string, "value": string, "unit": string, "date": "YYYY-MM-DD"}.',
  rx: 'Extract doctor, specialty and first visible medicine from this prescription as JSON only: {"doctor": string, "specialty": string, "medName": string, "freq": string}.'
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
      body: JSON.stringify({ fallback: true, reason: "GEMINI_API_KEY not configured yet." })
    };
  }

  try {
    const { mode, imageBase64, mimeType } = JSON.parse(event.body || "{}");
    if (!imageBase64 || !PROMPTS[mode]) {
      return { statusCode: 400, body: JSON.stringify({ fallback: true, reason: "Missing image or mode." }) };
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: PROMPTS[mode] + " Return raw JSON only with no markdown fences." },
            { inline_data: { mime_type: mimeType || "image/jpeg", data: imageBase64 } }
          ]
        }]
      })
    });

    if (!res.ok) {
      return { statusCode: 200, body: JSON.stringify({ fallback: true, reason: "Gemini API error" }) };
    }

    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const cleaned = raw.replace(/```json|```/g, "").trim();
    const draft = JSON.parse(cleaned);
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fallback: false, draft })
    };
  } catch (e) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fallback: true, reason: "Unable to parse OCR draft." })
    };
  }
};
