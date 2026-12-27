// Sanjivo Local Document & Image Reader (₹0, NO API key needed!)
// Reads Images (Tesseract.js), PDFs (PDF.js + OCR fallback for scans),
// Word Docs (.docx via Mammoth.js), and Plain Text (.txt/.csv) right in the browser.
// Health data stays private on the user's device when running in Local Reader mode.

window.SanjivoReader = (function () {
  const CDN = {
    tesseract: "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js",
    pdfjs: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
    pdfWorker: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
    mammoth: "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js"
  };

  const loaded = {};
  function loadScript(key, src) {
    if (loaded[key]) return loaded[key];
    loaded[key] = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        delete loaded[key];
        reject(new Error("Could not load " + key));
      };
      document.head.appendChild(s);
    });
    return loaded[key];
  }

  async function ocrImageSource(source, onProgress) {
    await loadScript("tesseract", CDN.tesseract);
    if (!window.Tesseract || !window.Tesseract.createWorker) {
      throw new Error("Tesseract OCR unavailable");
    }
    if (onProgress) onProgress("Starting free browser OCR...");
    const worker = await window.Tesseract.createWorker("eng", 1, {
      logger: m => {
        if (onProgress && m.status === "recognizing text" && typeof m.progress === "number") {
          onProgress(`Reading image... ${Math.round(m.progress * 100)}%`);
        }
      }
    });
    try {
      const res = await worker.recognize(source);
      return (res && res.data && res.data.text) ? res.data.text.trim() : "";
    } finally {
      await worker.terminate();
    }
  }

  async function readPdf(file, onProgress) {
    await loadScript("pdfjs", CDN.pdfjs);
    const pdfjsLib = window.pdfjsLib;
    if (!pdfjsLib) throw new Error("PDF.js unavailable");
    pdfjsLib.GlobalWorkerOptions.workerSrc = CDN.pdfWorker;

    if (onProgress) onProgress("Reading PDF pages...");
    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    const pages = Math.min(pdf.numPages, 3);
    let text = "";
    let previewDataUrl = "";

    for (let i = 1; i <= pages; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      text += tc.items.map(it => it.str).join(" ") + "\n";

      if (i === 1) {
        const viewport = page.getViewport({ scale: 1.5 });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext("2d");
        await page.render({ canvasContext: ctx, viewport }).promise;
        previewDataUrl = canvas.toDataURL("image/png");
      }
    }

    text = text.trim();
    // If PDF was a scanned photo with almost no embedded text, OCR page 1!
    if (text.length < 15 && previewDataUrl) {
      if (onProgress) onProgress("Scanned PDF detected — running OCR on page 1...");
      text = await ocrImageSource(previewDataUrl, onProgress);
    }

    return { text, previewDataUrl };
  }

  async function readDocx(file, onProgress) {
    await loadScript("mammoth", CDN.mammoth);
    if (!window.mammoth) throw new Error("Mammoth.js unavailable");
    if (onProgress) onProgress("Reading Word document...");
    const buf = await file.arrayBuffer();
    const result = await window.mammoth.extractRawText({ arrayBuffer: buf });
    return { text: (result && result.value) ? result.value.trim() : "", previewDataUrl: "" };
  }

  function readPlainText(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve({ text: String(r.result || "").trim(), previewDataUrl: "" });
      r.onerror = () => reject(new Error("Could not read text file"));
      r.readAsText(file);
    });
  }

  function localDateToday() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function extractDate(text) {
    const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (iso) return iso[1];
    const dmy = text.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2})\b/);
    if (dmy) {
      const ddNum = Number(dmy[1]);
      const mmNum = Number(dmy[2]);
      if (ddNum >= 1 && ddNum <= 31 && mmNum >= 1 && mmNum <= 12) {
        const dd = String(ddNum).padStart(2, "0");
        const mm = String(mmNum).padStart(2, "0");
        return `${dmy[3]}-${mm}-${dd}`;
      }
    }
    return localDateToday();
  }

  function parseHealthText(mode, raw) {
    const rawStr = String(raw || "");
    const text = rawStr.replace(/\s+/g, " ").trim();
    const lower = text.toLowerCase();

    if (mode === "bp") {
      // Skip date strings like 26/12/2026 so they are never mistaken for blood pressure readings
      const textNoDates = text
        .replace(/\b20\d{2}[\/\-]\d{1,2}[\/\-]\d{1,2}\b/g, " ")
        .replace(/\b\d{1,2}[\/\-]\d{1,2}[\/\-]20\d{2}\b/g, " ");
      let sys = "";
      let dia = "";
      const bpRe = /(?:bp|blood pressure|sys|mmhg)?\D{0,10}(\d{2,3})\s*[\/\\]\s*(\d{2,3})(?!\s*[\/\-]\s*\d{2,4})/gi;
      let bm;
      while ((bm = bpRe.exec(textNoDates)) !== null) {
        const s = Number(bm[1]);
        const d = Number(bm[2]);
        if (s >= 60 && s <= 260 && d >= 30 && d <= 160 && s > d) {
          sys = s;
          dia = d;
          break;
        }
      }
      const pulseMatch = textNoDates.match(/(?:pulse|hr|bpm|pr)\D{0,8}(\d{2,3})/i);
      const pulseVal = pulseMatch ? Number(pulseMatch[1]) : 72;
      const ctx = /\b(evening|night|pm)\b/i.test(text) ? "Evening" : "Morning";
      return {
        sys,
        dia,
        pulse: (pulseVal >= 30 && pulseVal <= 220) ? pulseVal : 72,
        ctx
      };
    }

    if (mode === "sugar") {
      const mgMatch = text.match(/(\d{2,3})\s*(?:mg\/?dl|mg\s*dl)/i) || text.match(/(?:sugar|glucose|rbs|fbs|ppbs|bg)\D{0,10}(\d{2,3})/i);
      const rawVal = mgMatch ? Number(mgMatch[1]) : NaN;
      const ctx = /\b(after|post|pp|meal|ppbs)\b/i.test(text) ? "After Meal" : "Fasting";
      return {
        val: (rawVal >= 20 && rawVal <= 700) ? rawVal : "",
        ctx
      };
    }

    if (mode === "oximeter") {
      const spo2Match = text.match(/(?:spo2|o2|oxygen)\D{0,8}(\d{2,3})/i) || text.match(/\b(9\d|100)\s*%/);
      const pulseMatch = text.match(/(?:pulse|pr|bpm|hr)\D{0,8}(\d{2,3})/i);
      const spo2Val = spo2Match ? Number(spo2Match[1]) : NaN;
      const pulseVal = pulseMatch ? Number(pulseMatch[1]) : NaN;
      return {
        spo2: (spo2Val >= 50 && spo2Val <= 100) ? spo2Val : "",
        pulse: (pulseVal >= 30 && pulseVal <= 220) ? pulseVal : ""
      };
    }

    if (mode === "lab") {
      const patterns = [
        { test: "HbA1c", re: /hba1c\D{0,14}(\d+(?:\.\d+)?)\s*(%)?/i, unit: "%" },
        { test: "LDL Cholesterol", re: /ldl(?:\s*cholesterol)?\D{0,14}(\d+(?:\.\d+)?)\s*(mg\/?dL)?/i, unit: "mg/dL" },
        { test: "HDL Cholesterol", re: /hdl(?:\s*cholesterol)?\D{0,14}(\d+(?:\.\d+)?)\s*(mg\/?dL)?/i, unit: "mg/dL" },
        { test: "TSH (Thyroid)", re: /\btsh\b\D{0,14}(\d+(?:\.\d+)?)\s*(mIU\/L|uIU\/mL)?/i, unit: "mIU/L" },
        { test: "Serum Creatinine", re: /creatinine\D{0,14}(\d+(?:\.\d+)?)\s*(mg\/?dL)?/i, unit: "mg/dL" },
        { test: "Hemoglobin (CBC)", re: /(?:h(?:a?e)?moglobin|\bhb\b)\D{0,14}(\d+(?:\.\d+)?)\s*(g\/?dL)?/i, unit: "g/dL" },
        { test: "Vitamin D", re: /vit(?:amin)?\s*d\D{0,14}(\d+(?:\.\d+)?)\s*(ng\/?mL)?/i, unit: "ng/mL" },
        { test: "Vitamin B12", re: /vit(?:amin)?\s*b12\D{0,14}(\d+(?:\.\d+)?)\s*(pg\/?mL)?/i, unit: "pg/mL" },
        { test: "Fasting Glucose", re: /(?:glucose|fbs|sugar)\D{0,14}(\d+(?:\.\d+)?)\s*(mg\/?dL)?/i, unit: "mg/dL" }
      ];
      for (const p of patterns) {
        const m = text.match(p.re);
        if (m && m[1]) {
          return { test: p.test, value: m[1], unit: m[2] || p.unit, date: extractDate(text) };
        }
      }
      return { test: "", value: "", unit: "", date: extractDate(text) };
    }

    if (mode === "rx") {
      const docMatch = rawStr.match(/\b(Dr\.?\s+[A-Z][a-z]+(?:\s+(?!Eye|Skin|Dental|Clinic|Hospital|Care|Heart|Centre|Center)[A-Z][a-z]+)?)/);
      const spec = /derm|skin|ointment|cream/i.test(lower) ? "Skin / Derm"
        : /eye|ophth|drops/i.test(lower) ? "Eye / ENT"
        : /dent|tooth/i.test(lower) ? "Dental"
        : /bp|cardio|telmisartan|amlodipine|sugar|metformin|diabet/i.test(lower) ? "BP & Sugar"
        : "General";
      const medMatch = text.match(/\b([A-Za-z][A-Za-z0-9\-]{2,22}\s+\d+(?:\.\d+)?\s*(?:mg|mcg|ml|g|%)(?:\s+(?:Tablet|Tab|Cap|Cream|Ointment|Drops|Syrup|Inhaler))?)\b/i)
        || rawStr.match(/(?:tab\.?|rx:?|cap\.?)[ \t]*([A-Za-z][A-Za-z0-9\- \t]{2,24})/i);
      const form = /cream|ointment/i.test(lower) ? "Cream"
        : /drop/i.test(lower) ? "Drops"
        : /syrup/i.test(lower) ? "Syrup"
        : /inhal/i.test(lower) ? "Inhaler"
        : "Tablet";
      const durMatch = text.match(/\b(\d{1,3}\s*(?:days?|weeks?|months?))\b/i);
      return {
        doctor: docMatch ? docMatch[1].trim() : "",
        specialty: spec,
        medName: medMatch ? medMatch[1].trim() : "",
        form,
        freq: durMatch ? `Daily • ${durMatch[1]}` : "Daily • Ongoing"
      };
    }

    return {};
  }

  async function extractFromFile(file, mode, dataUrl, onProgress) {
    const name = (file.name || "").toLowerCase();
    const mime = (file.type || "").toLowerCase();

    if (mime === "text/plain" || name.endsWith(".txt") || name.endsWith(".csv") || name.endsWith(".md")) {
      const { text } = await readPlainText(file);
      return { text, previewDataUrl: "", fields: parseHealthText(mode, text), engine: "Local Text Reader (₹0)" };
    }

    if (mime === "application/pdf" || name.endsWith(".pdf")) {
      const { text, previewDataUrl } = await readPdf(file, onProgress);
      return { text, previewDataUrl, fields: parseHealthText(mode, text), engine: "Local PDF Reader + OCR (₹0)" };
    }

    if (name.endsWith(".docx") || mime.includes("wordprocessingml")) {
      const { text } = await readDocx(file, onProgress);
      return { text, previewDataUrl: "", fields: parseHealthText(mode, text), engine: "Local DOCX Reader (₹0)" };
    }

    if (mime.startsWith("image/") || /\.(jpg|jpeg|png|webp|bmp|gif)$/i.test(name)) {
      const text = await ocrImageSource(dataUrl || file, onProgress);
      return { text, previewDataUrl: dataUrl || "", fields: parseHealthText(mode, text), engine: "Local Browser OCR (Tesseract.js, ₹0)" };
    }

    throw new Error("Unsupported file format. Please use Image, PDF, DOCX, or TXT.");
  }

  return { extractFromFile, parseHealthText };
})();
