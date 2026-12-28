window.app = (function () {
  const cloud = window.SanjivoCloud;

  let state = window.createSeedState(); // In-memory preview before Google Sign-In (never persisted to localStorage)
  let currentUser = null;
  let unsubCloud = null;
  let mainTab = "health";      // health | meds | pets | family
  let healthTab = "daily";     // daily | bp | vitals | labs
  let petTab = "daily";        // daily | vet | supplies | weight
  let bpRangeDays = 30;
  let rxFilter = "all";
  let quoteOffset = 0;
  let draftOcr = null;         // { kind, fields, photo, note }
  let draftCsv = null;         // { rows }
  let toastTimer = null;
  let authBooted = false;
  let authResolved = false;
  let cloudReady = false;
  let serverFeatures = { hasGemini: false, hasTelegram: false };

  function t(key) {
    const dict = window.SANJIVO_I18N[state.lang] || window.SANJIVO_I18N.en;
    return dict[key] || window.SANJIVO_I18N.en[key] || key;
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function localDateStr(dateObj) {
    const d = dateObj || new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function toast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 3600);
  }

  function showSignInFallback(standaloneUrl) {
    const url = standaloneUrl || cloud.getStandaloneUrl();
    const bar = document.getElementById("signin-fallback-bar");
    const link = document.getElementById("standalone-signin-link");
    if (link) link.href = url;
    if (bar) bar.classList.remove("hidden");

    const loginBar = document.getElementById("login-fallback-bar");
    const loginLink = document.getElementById("standalone-signin-link-login");
    if (loginLink) loginLink.href = url;
    if (loginBar) loginBar.classList.remove("hidden");
  }

  function hideSignInFallback() {
    const bar = document.getElementById("signin-fallback-bar");
    if (bar) bar.classList.add("hidden");
    const loginBar = document.getElementById("login-fallback-bar");
    if (loginBar) loginBar.classList.add("hidden");
  }

  function showLoginError(msg) {
    const el = document.getElementById("login-error");
    if (!el) return;
    if (!msg) {
      el.textContent = "";
      el.classList.add("hidden");
    } else {
      el.textContent = msg;
      el.classList.remove("hidden");
    }
  }

  async function requireSignIn() {
    if (currentUser) return currentUser;
    showLoginError("");
    const res = await cloud.signInWithGoogle();
    if (res.ok && res.user) {
      hideSignInFallback();
      showLoginError("");
      currentUser = res.user;
      toast(`Welcome, ${res.user.displayName || res.user.email || "Family"}!`);
      return res.user;
    }
    if (res.needsExternalBrowser) {
      showSignInFallback(res.standaloneUrl);
      const msg = "Tap 'Open in Browser' below if the Google sign-in popup was blocked.";
      showLoginError(msg);
      toast(msg);
    } else {
      const msg = res.message || "Sign-in cancelled. Tap Continue with Google to try again.";
      showLoginError(msg);
      toast(msg);
    }
    return null;
  }

  function activeMember() {
    return state.members.find(m => m.id === state.activeMemberId) || state.members[0];
  }

  function activePet() {
    return state.pets.find(p => p.id === state.activePetId) || state.pets[0];
  }

  function fmtDate(ts) { return new Date(ts).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }); }
  function fmtTimeNow() { return new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }); }
  function initials(name) {
    return String(name || "?").trim().split(/\s+/).slice(0, 1).map(w => w[0] ? w[0].toUpperCase() : "?").join("");
  }

  function greetingText() {
    const h = new Date().getHours();
    if (h < 12) return "Good Morning";
    if (h < 17) return "Good Afternoon";
    return "Good Evening";
  }

  function srcBadge(src) {
    if (src === "device_ocr") return `<span class="badge badge-primary">📷 ${esc(t("deviceSnap"))}</span>`;
    if (src === "csv" || src === "csv_import") return `<span class="badge badge-accent">⌚ ${esc(t("csvImport"))}</span>`;
    return `<span class="badge">✏️ ${esc(t("manual"))}</span>`;
  }

  function bpZone(sys, dia, goals) {
    if (sys >= goals.bpSys || dia >= goals.bpDia) return { key: "high", label: t("high"), cls: "badge-bad" };
    if (sys < 90 || dia < 60) return { key: "low", label: t("low"), cls: "badge-warn" };
    if (sys >= goals.bpSys - 10 || dia >= goals.bpDia - 5) return { key: "watch", label: t("watch"), cls: "badge-warn" };
    return { key: "normal", label: t("normal"), cls: "badge-ok" };
  }

  function sugarZone(val, ctx, goals) {
    const highLim = ctx === "Fasting" ? goals.fastingSugar : goals.postMealSugar;
    if (val < 70) return { key: "low", label: t("low"), cls: "badge-bad" };
    if (val >= highLim) return { key: "high", label: t("high"), cls: "badge-bad" };
    if (val >= highLim - 15) return { key: "watch", label: t("watch"), cls: "badge-warn" };
    return { key: "normal", label: t("normal"), cls: "badge-ok" };
  }

  function calcBmi(weight, heightCm) {
    if (!weight || !heightCm) return "—";
    const h = heightCm / 100;
    return (weight / (h * h)).toFixed(1);
  }

  function bmiLabel(bmi) {
    const v = parseFloat(bmi);
    if (isNaN(v)) return "";
    if (v < 18.5) return "Underweight";
    if (v < 25) return "Healthy";
    if (v < 30) return "Overweight";
    return "Obese";
  }

  function ringSvg(pct, color) {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    const r = 22;
    const c = 2 * Math.PI * r;
    const off = c - (clamped / 100) * c;
    return `
      <svg width="56" height="56" viewBox="0 0 56 56" style="flex-shrink:0" aria-label="${clamped}% goal">
        <circle cx="28" cy="28" r="${r}" fill="none" stroke="rgba(15,92,110,0.12)" stroke-width="6"></circle>
        <circle cx="28" cy="28" r="${r}" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round"
          stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 28 28)"></circle>
        <text x="28" y="33" text-anchor="middle" font-size="12" font-weight="800" fill="var(--fg)">${clamped}%</text>
      </svg>`;
  }

  async function queueAlert(member, message) {
    if (!currentUser) return;
    if (!member || !member.shareVitals) return;
    try {
      await cloud.triggerAlert({ memberName: member.name, text: message, shareVitals: true });
    } catch (e) {}
  }

  function fileToDataUrl(file, cb) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => cb(reader.result, file.type || "image/jpeg");
    reader.readAsDataURL(file);
  }

  function compressImageDataUrl(dataUrl, maxDim, quality) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h || (w <= maxDim && h <= maxDim && dataUrl.length < 180000)) {
          return resolve(dataUrl);
        }
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        try {
          resolve(canvas.toDataURL("image/jpeg", quality || 0.72));
        } catch (e) {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  function parseCsvLine(line) {
    const out = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  async function saveMemberSafe(m) {
    if (!currentUser || !m) return;
    try {
      await cloud.saveMember(currentUser.uid, m);
    } catch (e) {
      toast("Could not save change — please try again.");
    }
  }

  async function savePetSafe(p) {
    if (!currentUser || !p) return;
    try {
      await cloud.savePet(currentUser.uid, p);
    } catch (e) {
      toast("Could not save pet change — please try again.");
    }
  }

  async function saveSettingsSafe() {
    if (!currentUser) return;
    try {
      await cloud.saveSettings(currentUser.uid, state);
    } catch (e) {}
  }

  function attachCloudListeners(uid) {
    if (unsubCloud) {
      unsubCloud();
      unsubCloud = null;
    }
    unsubCloud = cloud.subscribeAll(
      uid,
      {
        onSettings: data => {
          if (!data) return;
          state.familyId = data.familyId || "fam_01";
          state.lang = data.lang || state.lang;
          state.seniorMode = Boolean(data.seniorMode);
          state.theme = data.theme || "auto";
          state.activeMemberId = data.activeMemberId || "";
          state.actingAs = data.actingAs || "";
          state.activePetId = data.activePetId || "";
          render();
        },
        onMembers: rows => {
          state.members = rows.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
          if (state.members.length === 0) {
            state.activeMemberId = "";
          } else if (!state.members.some(m => m.id === state.activeMemberId)) {
            state.activeMemberId = state.members[0].id;
          }
          cloudReady = true;
          render();
        },
        onPrescriptions: rows => {
          state.prescriptions = rows;
          render();
        },
        onMedicines: rows => {
          state.medicines = rows;
          render();
        },
        onPets: rows => {
          state.pets = rows.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
          if (state.pets.length === 0) {
            state.activePetId = "";
          } else if (!state.pets.some(p => p.id === state.activePetId)) {
            state.activePetId = state.pets[0].id;
          }
          render();
        },
        onAlerts: rows => {
          state.alertLog = rows.sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 12);
          render();
        }
      },
      err => {
        console.error("Sync listener error:", err);
        toast("Sync error — check your connection and sign in again if needed.");
      }
    );
  }

  function applyThemeAndMode() {
    document.body.classList.toggle("senior-mode", !!state.seniorMode);
    if (state.theme === "light" || state.theme === "dark") {
      document.documentElement.setAttribute("data-theme", state.theme);
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    const authScreen = document.getElementById("auth-screen");
    const appShell = document.getElementById("app-shell");
    if (authScreen && appShell) {
      if (currentUser) {
        authScreen.classList.add("hidden");
        appShell.classList.remove("hidden");
      } else {
        authScreen.classList.remove("hidden");
        appShell.classList.add("hidden");
      }
    }
    const loadingEl = document.getElementById("login-loading");
    if (loadingEl) {
      loadingEl.classList.toggle("hidden", authResolved);
    }
    const loginLang = document.getElementById("login-lang-select");
    if (loginLang) loginLang.value = state.lang;
    const loginTagline = document.getElementById("login-tagline");
    if (loginTagline) loginTagline.textContent = t("tagline");
    const loginQuote = document.getElementById("login-quote-text");
    if (loginQuote && typeof window.getDailyQuote === "function") {
      const q = window.getDailyQuote(quoteOffset);
      loginQuote.textContent = `“${q.text}” — ${q.author}`;
    }

    const sel = document.getElementById("lang-select");
    if (sel) sel.value = state.lang;
    const sb = document.getElementById("senior-btn");
    if (sb) sb.classList.toggle("btn-primary", !!state.seniorMode);
    const sync = document.getElementById("sync-badge");
    if (sync) {
      if (currentUser && cloudReady) {
        sync.textContent = "☁️ Synced";
        sync.className = "badge badge-ok";
      } else if (currentUser) {
        sync.textContent = "☁️ Syncing...";
        sync.className = "badge badge-primary";
      } else {
        sync.textContent = "Sign in to save";
        sync.className = "badge badge-primary";
      }
    }
    const authBtn = document.getElementById("auth-btn");
    if (authBtn) {
      authBtn.textContent = currentUser ? `🚪 ${t("signOut")}` : "Sign in with Google";
    }
    document.getElementById("brand-tagline").textContent = t("tagline");
    document.getElementById("lbl-senior").textContent = t("seniorMode");
    document.getElementById("lbl-speak").textContent = t("speakStatus");
    document.getElementById("lbl-pdf").textContent = t("printPdf");
    document.getElementById("lbl-disclaimer").textContent = t("disclaimer");
  }

  function renderNav() {
    const items = [
      { id: "health", icon: "💚", label: t("navHealth"), sub: t("navHealthSub") },
      { id: "meds", icon: "💊", label: t("navMeds"), sub: t("navMedsSub") },
      { id: "pets", icon: "🐾", label: t("navPets"), sub: t("navPetsSub") },
      { id: "family", icon: "👨‍👩‍👧", label: t("navFamily"), sub: t("navFamilySub") }
    ];
    document.getElementById("main-nav").innerHTML = items.map(it => `
      <button class="nav-btn ${mainTab === it.id ? "active" : ""}" onclick="app.setMainTab('${it.id}')">
        <span>${it.icon} ${esc(it.label)}</span>
        <small>${esc(it.sub)}</small>
      </button>
    `).join("");
  }

  function renderHeroStrip() {
    const q = window.getDailyQuote(quoteOffset);
    const m = activeMember();
    const myMeds = m ? state.medicines.filter(x => x.memberId === m.id) : [];
    const takenCnt = myMeds.filter(x => x.status === "taken").length;
    const displayUser = currentUser
      ? (currentUser.displayName || (currentUser.email || "Family").split("@")[0])
      : "Welcome";

    const sectionPill = mainTab === "pets"
      ? `🐾 ${state.pets.length} pet${state.pets.length === 1 ? "" : "s"} tracked`
      : m
        ? `💊 ${takenCnt}/${myMeds.length} meds taken for ${esc(m.name.split(" ")[0])}`
        : `🌱 Fresh start — add your first member`;

    const subText = currentUser
      ? (state.members.length
        ? "Your family data is safely synced across all your devices."
        : "Your account is clean and ready. Add your first family member to begin!")
      : "Sign in with Google to add your family members and save everything safely.";

    document.getElementById("hero-strip").innerHTML = `
      <div class="hero-banner">
        <div>
          <h2 class="hero-greeting">${greetingText()}, ${esc(displayUser)}!</h2>
          <p class="hero-sub">${subText}</p>
        </div>
        <div class="hero-pill-row">
          <span class="hero-pill">${sectionPill}</span>
          <span class="hero-pill">👨‍👩‍👧 ${state.members.length} family member${state.members.length === 1 ? "" : "s"}</span>
          <span class="hero-pill">📅 ${new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</span>
        </div>
      </div>

      <div class="quote-card">
        <div class="quote-top">
          <span class="quote-tag">✨ ${esc(t("dailyQuote"))} #${q.index}</span>
          <button class="btn btn-sm" onclick="app.nextQuote()">↻ ${esc(t("newQuote"))}</button>
        </div>
        <p class="quote-text">“${esc(q.text)}”</p>
        <div class="quote-author">— ${esc(q.author)}</div>
      </div>
    `;
  }

  function renderMemberSwitcher() {
    return `
      <div class="switcher-bar no-print">
        <div class="chip-row">
          <span class="muted" style="font-weight:700">${esc(t("activeMember"))}</span>
          ${state.members.map(m => `
            <button class="chip ${m.id === state.activeMemberId ? "active" : ""}" onclick="app.setMember('${esc(m.id)}')">
              <span class="avatar-dot">${esc(initials(m.name))}</span>
              ${esc(m.name)}
            </button>
          `).join("")}
        </div>
        <button class="btn btn-sm" onclick="app.setMainTab('family')">+ Family / Privacy</button>
      </div>
    `;
  }

  function buildLineBarSvg(items, valueKey, color, unit, maxHint) {
    if (!items.length) return `<p class="muted">No readings in this window yet.</p>`;
    const w = Math.max(360, items.length * 76 + 40);
    const maxVal = Math.max(maxHint || 100, ...items.map(i => Number(i[valueKey]) || 0)) * 1.15;
    const bars = items.map((it, idx) => {
      const val = Number(it[valueKey]) || 0;
      const bh = Math.max(10, (val / maxVal) * 96);
      const x = 28 + idx * 76;
      const y = 128 - bh;
      const label = it.label || fmtDate(it.ts);
      return `
        <rect x="${x}" y="${y}" width="36" height="${bh}" rx="8" fill="${color}" opacity="0.9"></rect>
        <text x="${x + 18}" y="${y - 6}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--fg)">${val}</text>
        <text x="${x + 18}" y="148" text-anchor="middle" font-size="12" fill="var(--muted)">${esc(label)}</text>
      `;
    }).join("");
    return `
      <svg viewBox="0 0 ${w} 162" style="width:100%;min-width:${Math.min(w, 340)}px;height:auto;display:block" role="img" aria-label="${esc(unit)} trend chart">
        <line x1="16" y1="128" x2="${w - 16}" y2="128" stroke="var(--border)" stroke-width="1.5"/>
        ${bars}
      </svg>
    `;
  }

  function renderDraftOcrBox(allowedKinds) {
    if (!draftOcr || !allowedKinds.includes(draftOcr.kind)) return "";
    const d = draftOcr;
    let fieldsHtml = "";
    if (d.kind === "bp") {
      fieldsHtml = `
        <div class="form-grid-4">
          <div><label class="field-label">Systolic</label><input id="dr-sys" type="number" value="${esc(d.fields.sys)}"/></div>
          <div><label class="field-label">Diastolic</label><input id="dr-dia" type="number" value="${esc(d.fields.dia)}"/></div>
          <div><label class="field-label">Pulse</label><input id="dr-pulse" type="number" value="${esc(d.fields.pulse)}"/></div>
          <div><label class="field-label">Context</label><select id="dr-ctx"><option ${d.fields.ctx==='Morning'?'selected':''}>Morning</option><option ${d.fields.ctx==='Evening'?'selected':''}>Evening</option></select></div>
        </div>`;
    } else if (d.kind === "sugar") {
      fieldsHtml = `
        <div class="form-grid-2">
          <div><label class="field-label">Sugar (mg/dL)</label><input id="dr-val" type="number" value="${esc(d.fields.val)}"/></div>
          <div><label class="field-label">Context</label><select id="dr-ctx"><option ${d.fields.ctx==='Fasting'?'selected':''}>Fasting</option><option ${d.fields.ctx==='After Meal'?'selected':''}>After Meal</option></select></div>
        </div>`;
    } else if (d.kind === "oximeter") {
      fieldsHtml = `
        <div class="form-grid-2">
          <div><label class="field-label">SpO₂ (%)</label><input id="dr-spo2" type="number" value="${esc(d.fields.spo2)}"/></div>
          <div><label class="field-label">Pulse (bpm)</label><input id="dr-pulse" type="number" value="${esc(d.fields.pulse)}"/></div>
        </div>`;
    } else if (d.kind === "lab") {
      fieldsHtml = `
        <div class="form-grid-4">
          <div><label class="field-label">Test Name</label><input id="dr-test" type="text" value="${esc(d.fields.test)}"/></div>
          <div><label class="field-label">Value</label><input id="dr-val" type="text" value="${esc(d.fields.value)}"/></div>
          <div><label class="field-label">Unit</label><input id="dr-unit" type="text" value="${esc(d.fields.unit)}"/></div>
          <div><label class="field-label">Date</label><input id="dr-date" type="date" value="${esc(d.fields.date)}"/></div>
        </div>`;
    } else if (d.kind === "rx") {
      fieldsHtml = `
        <div class="form-grid-3">
          <div><label class="field-label">Doctor</label><input id="dr-doc" type="text" value="${esc(d.fields.doctor)}"/></div>
          <div><label class="field-label">Specialty</label><input id="dr-spec" type="text" value="${esc(d.fields.specialty)}"/></div>
          <div><label class="field-label">Medicine Name</label><input id="dr-med" type="text" value="${esc(d.fields.medName)}"/></div>
        </div>
        <div class="form-grid-3" style="margin-top:8px">
          <div><label class="field-label">Form</label><select id="dr-form">${["Tablet","Drops","Cream","Syrup","Inhaler"].map(f => `<option ${d.fields.form===f?"selected":""}>${f}</option>`).join("")}</select></div>
          <div><label class="field-label">Slot</label><select id="dr-slot"><option>Morning</option><option>Afternoon</option><option>Night</option></select></div>
          <div><label class="field-label">Duration / Freq</label><input id="dr-freq" type="text" value="${esc(d.fields.freq)}"/></div>
        </div>`;
    }
    return `
      <div class="panel tint-warning stack-sm" style="margin-top:10px;margin-bottom:0">
        <div class="row-between">
          <div class="row">
            <strong>🔎 Draft Detected — Check &amp; Confirm Before Saving</strong>
            <span class="badge badge-warn">Human review required</span>
            ${d.engine ? `<span class="badge badge-primary">${esc(d.engine)}</span>` : ""}
          </div>
          ${d.photo ? `<button class="btn btn-sm" onclick="app.openImageModal(app.getDraftPhoto(), 'OCR Draft Preview')">🔍 Zoom Preview</button>` : ""}
        </div>
        <div class="muted">${esc(d.note || "Verify every number/spelling against the real screen or document before tapping Confirm.")}</div>
        ${fieldsHtml}
        ${d.rawText ? `<details style="font-size:12px;background:var(--card-solid);border:1px solid var(--border);border-radius:10px;padding:8px 10px"><summary style="cursor:pointer;font-weight:700;color:var(--primary)">View extracted text from file</summary><pre style="white-space:pre-wrap;margin:6px 0 0;font-family:monospace;max-height:140px;overflow:auto">${esc(d.rawText.slice(0, 1800))}</pre></details>` : ""}
        <div class="row">
          <button class="btn btn-success" onclick="app.confirmDraftOcr()">✓ ${esc(t("confirmSave"))}</button>
          <button class="btn" onclick="app.clearDraftOcr()">✕ ${esc(t("discard"))}</button>
        </div>
      </div>
    `;
  }

  function renderDraftCsvBox() {
    if (!draftCsv) return "";
    return `
      <div class="panel tint-accent stack-sm" style="margin-top:10px;margin-bottom:0">
        <div class="row-between">
          <strong>⌚ Watch CSV Preview (${draftCsv.rows.length} row${draftCsv.rows.length === 1 ? "" : "s"}) — Check &amp; Confirm</strong>
          <span class="badge badge-accent">Review before save</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Steps</th><th>Sleep (hrs)</th><th>Pulse</th><th>SpO₂</th><th>Weight</th></tr></thead>
            <tbody>
              ${draftCsv.rows.slice(0, 5).map(r => `<tr><td>${esc(r.date || "Today")}</td><td>${esc(r.steps || "—")}</td><td>${esc(r.sleep || "—")}</td><td>${esc(r.pulse || "—")}</td><td>${esc(r.spo2 || "—")}</td><td>${esc(r.weight || "—")}</td></tr>`).join("")}
            </tbody>
          </table>
        </div>
        <div class="row">
          <button class="btn btn-success" onclick="app.confirmDraftCsv()">✓ ${esc(t("confirmSave"))}</button>
          <button class="btn" onclick="app.clearDraftCsv()">✕ ${esc(t("discard"))}</button>
        </div>
      </div>
    `;
  }

  /* ================= MODULE 1: HEALTH MANAGER (NO PETS) ================= */
  function renderHealthModule() {
    const m = activeMember();
    if (!m) {
      return `
        <div class="panel stack-sm" style="margin-top:12px">
          <div class="row-between">
            <div>
              <h3 class="section-title">🌱 Welcome to Sanjivo — Let's add your first family member</h3>
              <p class="muted" style="margin:4px 0 0">${currentUser ? "Your account starts completely fresh with zero sample data. Add yourself or a family member to track BP, blood sugar, daily wellness, and medicines." : "Sign in with Google and add your first family member to start saving health readings across your devices."}</p>
            </div>
            ${!currentUser ? `<button class="btn btn-primary btn-sm" onclick="app.handleAuthButton()">Sign in with Google</button>` : ""}
          </div>
          <div class="form-grid-4" style="padding-top:6px">
            <div><label class="field-label">Full Name *</label><input id="wf-name" type="text" maxlength="120" placeholder="e.g. Rohan (Self)"/></div>
            <div><label class="field-label">Role / Focus</label><input id="wf-role" type="text" maxlength="120" placeholder="e.g. Parent • BP & Sugar"/></div>
            <div><label class="field-label">Phone (optional)</label><input id="wf-phone" type="tel" maxlength="32" placeholder="e.g. 98XXXXXXXX"/></div>
            <div><label class="field-label">Height (cm)</label><input id="wf-height" type="number" min="30" max="260" step="0.5" value="165"/></div>
          </div>
          <div class="row">
            <button class="btn btn-primary" onclick="app.addMemberFromWelcome()">+ Add First Family Member</button>
            <button class="btn" onclick="app.setMainTab('pets')">🐾 Skip to Pet Care</button>
          </div>
        </div>
      `;
    }
    const lbp = (m.bpLogs || []).slice().sort((a, b) => b.ts - a.ts)[0];
    const lsg = (m.sugarLogs || []).slice().sort((a, b) => b.ts - a.ts)[0];
    const bz = lbp ? bpZone(lbp.sys, lbp.dia, m.goals) : null;
    const sz = lsg ? sugarZone(lsg.val, lsg.ctx, m.goals) : null;
    const bmi = calcBmi(m.vitals.weight, m.heightCm);
    const stepPct = m.goals.steps ? (m.daily.steps / m.goals.steps) * 100 : 0;

    const issues = [];
    if (bz && bz.key === "high") issues.push(`BP ${lbp.sys}/${lbp.dia} (${bz.label})`);
    if (sz && (sz.key === "high" || sz.key === "low")) issues.push(`Sugar ${lsg.val} mg/dL (${sz.label})`);
    if (m.vitals.spo2 < 95) issues.push(`SpO₂ ${m.vitals.spo2}% (${t("low")})`);
    if (m.vitals.temp >= 99.5) issues.push(`Temp ${m.vitals.temp}°F (${t("high")})`);

    const waAlert = encodeURIComponent(`Sanjivo Health Alert for ${m.name}: ${issues.join(", ")}. Please check in.`);
    const alertBanner = issues.length ? `
      <div class="alert-banner no-print stack-sm">
        <div class="row-between">
          <strong style="color:var(--danger)">⚠ Attention for ${esc(m.name)}: ${esc(issues.join(" • "))}</strong>
          <span class="badge badge-primary">Family Alerts Ready</span>
        </div>
        <div class="muted">Rest calmly for 5 minutes and re-check if unsure. Follow your doctor's emergency advice.</div>
        <div class="row">
          <button class="btn btn-sm btn-primary" data-alert="${esc(issues.join(", "))}" onclick="app.sendAlertNow(this.dataset.alert)">🔔 Log &amp; Alert Family</button>
          <a class="btn btn-sm btn-wa" href="https://wa.me/?text=${waAlert}" target="_blank" rel="noopener noreferrer">💬 Share WhatsApp</a>
          <a class="btn btn-sm btn-call" href="tel:${esc(m.phone)}">📞 Call ${esc(m.name.split(" ")[0])}</a>
        </div>
      </div>` : "";

    let body = "";
    if (healthTab === "daily") {
      body = `
        <div class="panel tint-primary stack-sm">
          <div class="row-between">
            <div>
              <h3 class="sub-title">⌚ Import Watch / Health CSV (Noise, boAt, Fire-Boltt &amp; More)</h3>
              <div class="muted">Upload an exported CSV file or try the sample — Manual Entry always stays available right below.</div>
            </div>
            <div class="row">
              <label class="btn btn-primary btn-sm">📂 Upload CSV <input type="file" accept=".csv,text/csv" class="hidden" onchange="app.uploadWatchCsv(event)"/></label>
              <button class="btn btn-sm" onclick="app.loadSampleCsv()">✨ Sample Watch CSV</button>
              <button class="btn btn-sm" onclick="app.downloadCsvTemplate()">⬇ Template</button>
            </div>
          </div>
          ${renderDraftCsvBox()}
        </div>

        <div class="panel stack">
          <div class="row-between">
            <h3 class="section-title">✏️ Manual Daily Check-In (Always Available)</h3>
            ${srcBadge(m.daily.src)}
          </div>
          <div class="grid-2">
            <div class="list-item" style="background:var(--tile-mint)">
              <div>
                <strong>💧 Water Intake</strong>
                <div class="muted">${m.daily.water} / ${m.goals.water} glasses</div>
              </div>
              <div class="row">
                <button class="btn btn-sm" onclick="app.adjWater(-1)">−</button>
                <strong>${m.daily.water}</strong>
                <button class="btn btn-sm btn-primary" onclick="app.adjWater(1)">+ Glass</button>
              </div>
            </div>
            <div class="form-grid-2">
              <div><label class="field-label">Daily Water Goal</label><input id="hd-wgoal" type="number" value="${m.goals.water}"/></div>
              <div><label class="field-label">Daily Steps Goal</label><input id="hd-sgoal" type="number" value="${m.goals.steps}"/></div>
            </div>
          </div>
          <div class="form-grid-3">
            <div><label class="field-label">Steps Walked</label><input id="hd-steps" type="number" value="${m.daily.steps}"/></div>
            <div><label class="field-label">Sleep (hours)</label><input id="hd-sleep" type="number" step="0.1" value="${m.daily.sleepHrs}"/></div>
            <div><label class="field-label">Mood</label><select id="hd-mood">${["Happy","Calm","Tired","Stressed"].map(x => `<option ${m.daily.mood===x?"selected":""}>${x}</option>`).join("")}</select></div>
          </div>
          <div>
            <label class="field-label">Meal / Nutrition Notes (respects privacy toggle)</label>
            <textarea id="hd-meal" rows="2">${esc(m.daily.mealNote)}</textarea>
          </div>
          <div class="row"><button class="btn btn-primary" onclick="app.saveDaily()">✓ ${esc(t("save"))}</button></div>
        </div>
      `;
    } else if (healthTab === "bp") {
      const cutoff = Date.now() - bpRangeDays * 86400000;
      const bps = (m.bpLogs || []).filter(x => x.ts >= cutoff).sort((a, b) => a.ts - b.ts);
      const sgs = (m.sugarLogs || []).filter(x => x.ts >= cutoff).sort((a, b) => a.ts - b.ts);
      const hist = [
        ...bps.map(x => ({ kind: "BP", ts: x.ts, title: `BP ${x.sys}/${x.dia} mmHg (Pulse ${x.pulse})`, sub: `${x.ctx} • ${x.note || "—"}`, z: bpZone(x.sys, x.dia, m.goals), src: x.src })),
        ...sgs.map(x => ({ kind: "Sugar", ts: x.ts, title: `Sugar ${x.val} mg/dL`, sub: `${x.ctx} • ${x.note || "—"}`, z: sugarZone(x.val, x.ctx, m.goals), src: x.src }))
      ].sort((a, b) => b.ts - a.ts);

      body = `
        <div class="panel tint-primary stack-sm">
          <div class="row-between">
            <div>
              <h3 class="sub-title">📷 Read Device Screen / PDF / Doc</h3>
              <div class="muted">Snap a photo, check the numbers &amp; confirm — or use Manual Entry right below anytime.</div>
            </div>
            <div class="row">
              <label class="btn btn-primary btn-sm">📷 Upload Image / PDF / Doc <input type="file" accept="image/*,application/pdf,.pdf,.docx,.txt,.csv" class="hidden" onchange="app.snapDevice('bp', event)"/></label>
              <button class="btn btn-sm" onclick="app.loadSampleOcr('bp')">✨ Sample BP Photo</button>
              <button class="btn btn-sm" onclick="app.loadSampleOcr('sugar')">✨ Sample Sugar Photo</button>
            </div>
          </div>
          ${renderDraftOcrBox(["bp", "sugar"])}
        </div>

        <div class="grid-2">
          <div class="panel stack-sm">
            <h3 class="sub-title">✏️ Manual Blood Pressure Entry</h3>
            <div class="form-grid-4">
              <div><label class="field-label">Sys</label><input id="bp-sys" type="number" placeholder="126"/></div>
              <div><label class="field-label">Dia</label><input id="bp-dia" type="number" placeholder="82"/></div>
              <div><label class="field-label">Pulse</label><input id="bp-pulse" type="number" placeholder="72"/></div>
              <div><label class="field-label">Time</label><select id="bp-ctx"><option>Morning</option><option>Evening</option></select></div>
            </div>
            <div class="row">
              <input id="bp-note" type="text" placeholder="Optional note (e.g. after 5m rest)" style="flex:1"/>
              <button class="btn btn-primary" onclick="app.addBp()">${esc(t("save"))}</button>
            </div>
          </div>

          <div class="panel stack-sm">
            <h3 class="sub-title">🩸 Manual Blood Sugar Entry</h3>
            <div class="form-grid-2">
              <div><label class="field-label">Value (mg/dL)</label><input id="sg-val" type="number" placeholder="115"/></div>
              <div><label class="field-label">Context</label><select id="sg-ctx"><option>Fasting</option><option>Before Meal</option><option>After Meal</option></select></div>
            </div>
            <div class="row">
              <input id="sg-note" type="text" placeholder="Meal note" style="flex:1"/>
              <button class="btn btn-success" onclick="app.addSugar()">${esc(t("save"))}</button>
            </div>
          </div>
        </div>

        <div class="panel stack-sm">
          <div class="row-between">
            <h3 class="sub-title">📈 Trends &amp; Custom Doctor Alert Limits</h3>
            <div class="row">
              ${[7, 30, 90].map(d => `<button class="chip ${bpRangeDays===d?'active':''}" onclick="app.setBpRange(${d})">${d}d</button>`).join("")}
            </div>
          </div>
          <div class="grid-2">
            <div class="chart-box">
              <div class="muted" style="font-weight:700;margin-bottom:4px">Systolic BP Trend (mmHg)</div>
              ${buildLineBarSvg(bps, "sys", "var(--primary)", "Systolic BP", m.goals.bpSys)}
            </div>
            <div class="chart-box">
              <div class="muted" style="font-weight:700;margin-bottom:4px">Blood Sugar Trend (mg/dL)</div>
              ${buildLineBarSvg(sgs, "val", "var(--success)", "Blood Sugar", m.goals.postMealSugar)}
            </div>
          </div>
          <div class="form-grid-4" style="padding-top:6px">
            <div><label class="field-label">BP High Sys</label><input id="lim-sys" type="number" value="${m.goals.bpSys}"/></div>
            <div><label class="field-label">BP High Dia</label><input id="lim-dia" type="number" value="${m.goals.bpDia}"/></div>
            <div><label class="field-label">Fasting High</label><input id="lim-fs" type="number" value="${m.goals.fastingSugar}"/></div>
            <div><label class="field-label">Post-Meal High</label><input id="lim-pm" type="number" value="${m.goals.postMealSugar}"/></div>
          </div>
          <div><button class="btn btn-sm" onclick="app.saveLimits()">Update Doctor Limits</button></div>
        </div>

        <div class="panel stack-sm">
          <h3 class="sub-title">Recent History (${hist.length})</h3>
          ${hist.map(h => `
            <div class="list-item">
              <div>
                <strong>${esc(h.title)}</strong>
                <div class="muted">${fmtDate(h.ts)} • ${esc(h.sub)}</div>
              </div>
              <div class="row">
                ${srcBadge(h.src)}
                <span class="badge ${h.z.cls}">${esc(h.z.label)}</span>
              </div>
            </div>
          `).join("")}
        </div>
      `;
    } else if (healthTab === "vitals") {
      body = `
        <div class="panel tint-primary stack-sm">
          <div class="row-between">
            <div>
              <h3 class="sub-title">📷 Snap Oximeter / Scale Screen or Import Watch CSV</h3>
              <div class="muted">Works with any screen — Manual Home Vitals always stay open below.</div>
            </div>
            <div class="row">
              <label class="btn btn-primary btn-sm">📷 Upload Image / PDF / Doc <input type="file" accept="image/*,application/pdf,.pdf,.docx,.txt,.csv" class="hidden" onchange="app.snapDevice('oximeter', event)"/></label>
              <button class="btn btn-sm" onclick="app.loadSampleOcr('oximeter')">✨ Sample Oximeter</button>
              <button class="btn btn-sm" onclick="app.loadSampleCsv()">⌚ Sample CSV</button>
            </div>
          </div>
          ${renderDraftOcrBox(["oximeter"])}
          ${renderDraftCsvBox()}
        </div>

        <div class="panel stack-sm">
          <div class="row-between">
            <h3 class="section-title">✏️ Manual Home Vitals &amp; Auto-BMI</h3>
            ${srcBadge(m.vitals.src)}
          </div>
          <div class="form-grid-4">
            <div><label class="field-label">SpO₂ (%)</label><input id="vt-spo2" type="number" value="${m.vitals.spo2}"/></div>
            <div><label class="field-label">Pulse (bpm)</label><input id="vt-pulse" type="number" value="${m.vitals.pulse}"/></div>
            <div><label class="field-label">Temp (°F)</label><input id="vt-temp" type="number" step="0.1" value="${m.vitals.temp}"/></div>
            <div><label class="field-label">Weight (kg)</label><input id="vt-weight" type="number" step="0.1" value="${m.vitals.weight}"/></div>
          </div>
          <div class="row-between">
            <span class="muted">Height: ${m.heightCm} cm → BMI: <strong>${bmi}</strong> (${bmiLabel(bmi)})</span>
            <button class="btn btn-primary" onclick="app.saveVitals()">✓ ${esc(t("save"))}</button>
          </div>
        </div>

        <div class="panel stack-sm">
          <h3 class="sub-title">⚖️ Weight Trend (kg)</h3>
          <div class="chart-box">
            ${buildLineBarSvg((m.weightHistory || []).map(w => ({ label: w.date, val: w.val })), "val", "var(--accent)", "Weight kg", 85)}
          </div>
        </div>
      `;
    } else {
      body = `
        <div class="panel tint-primary stack-sm">
          <div class="row-between">
            <div>
              <h3 class="sub-title">🧪 Lab Reports Reader (HbA1c, Lipid, KFT, TSH, CBC, Vit D/B12)</h3>
              <div class="muted">Reads Images, PDFs, DOCX &amp; TXT — Check &amp; Confirm before saving.</div>
            </div>
            <div class="row">
              <label class="btn btn-primary btn-sm">📄 Upload Lab (Image / PDF / DOCX) <input type="file" accept="image/*,application/pdf,.pdf,.docx,.txt,.csv" class="hidden" onchange="app.snapDevice('lab', event)"/></label>
              <button class="btn btn-sm" onclick="app.loadSampleOcr('lab')">✨ Try Sample Lab</button>
            </div>
          </div>
          ${renderDraftOcrBox(["lab"])}
        </div>

        <div class="grid-2">
          <div class="panel stack-sm">
            <h3 class="sub-title">Saved Lab Results</h3>
            ${(m.labs || []).map(lb => `
              <div class="list-item">
                <div class="row">
                  ${lb.photo ? `<img src="${esc(lb.photo)}" class="photo-thumb" alt="${esc(lb.test)}" onclick="app.openImageModal(this.src,this.alt)" style="cursor:pointer"/>` : ""}
                  <div>
                    <strong>${esc(lb.test)}: ${esc(lb.value)} ${esc(lb.unit)}</strong>
                    <div class="muted">${esc(lb.date)}</div>
                  </div>
                </div>
                <span class="badge badge-ok">✓ Verified</span>
              </div>
            `).join("")}
          </div>

          <div class="panel stack-sm">
            <h3 class="sub-title">Eye / ECG / Dental / Foot Screenings</h3>
            ${(m.screenings || []).map(sc => {
              const cls = sc.status === "overdue" ? "badge-bad" : sc.status === "due_soon" ? "badge-warn" : "badge-ok";
              return `
                <div class="list-item">
                  <div>
                    <strong>${esc(sc.name)}</strong>
                    <div class="muted">Last: ${esc(sc.last)} • Next due: ${esc(sc.due)}</div>
                  </div>
                  <div class="row">
                    <button class="btn btn-sm" onclick="app.markScreeningDone('${esc(sc.id)}')">Mark Done</button>
                    <span class="badge ${cls}">${sc.status.replace("_", " ")}</span>
                  </div>
                </div>`;
            }).join("")}
          </div>
        </div>
      `;
    }

    return `
      ${renderMemberSwitcher()}
      ${alertBanner}
      <div class="kpi-grid" style="margin-top:12px">
        <div class="kpi kpi-mint">
          <div class="kpi-row-ring">
            <div>
              <div class="kpi-label">Daily Steps</div>
              <div class="kpi-value">${(m.daily.steps || 0).toLocaleString()}</div>
              <div class="kpi-sub">💧 ${m.daily.water}/${m.goals.water} water</div>
            </div>
            ${ringSvg(stepPct, "var(--success)")}
          </div>
        </div>
        <div class="kpi kpi-sky">
          <div class="kpi-head"><span class="kpi-label">Latest BP</span><span class="kpi-icon">❤️</span></div>
          <div class="kpi-value">${lbp ? lbp.sys + "/" + lbp.dia : "—"}</div>
          <div class="kpi-sub">${bz ? `<span class="badge ${bz.cls}">${esc(bz.label)}</span>` : "Log reading"}</div>
        </div>
        <div class="kpi kpi-peach">
          <div class="kpi-head"><span class="kpi-label">Blood Sugar</span><span class="kpi-icon">🩸</span></div>
          <div class="kpi-value">${lsg ? lsg.val : "—"}</div>
          <div class="kpi-sub">${sz ? `${esc(lsg.ctx)} • ${esc(sz.label)}` : "mg/dL"}</div>
        </div>
        <div class="kpi kpi-lavender">
          <div class="kpi-head"><span class="kpi-label">SpO₂ &amp; BMI</span><span class="kpi-icon">🫁</span></div>
          <div class="kpi-value">${m.vitals.spo2}%</div>
          <div class="kpi-sub">BMI ${bmi} (${bmiLabel(bmi)})</div>
        </div>
      </div>
      <div class="subtabs no-print">
        ${[
          { id: "daily", l: "💧 " + t("hDaily") },
          { id: "bp", l: "❤️ " + t("hBpSugar") },
          { id: "vitals", l: "🫁 " + t("hVitals") },
          { id: "labs", l: "🧪 " + t("hLabs") }
        ].map(tb => `<button class="chip ${healthTab===tb.id?'active':''}" onclick="app.setHealthTab('${tb.id}')">${esc(tb.l)}</button>`).join("")}
      </div>
      ${body}
    `;
  }

  /* ================= MODULE 2: MULTI-RX MEDICINE REMINDER (NO PETS) ================= */
  function renderMedsModule() {
    const m = activeMember();
    if (!m) {
      return `
        <div class="panel stack-sm" style="margin-top:12px">
          <h3 class="section-title">💊 Medicine reminders need a family member first</h3>
          <p class="muted" style="margin:0">Add yourself or a family member to upload prescriptions, track Morning / Afternoon / Night pills, and monitor low stock.</p>
          <div class="row">
            <button class="btn btn-primary" onclick="app.setMainTab('family')">+ Add Family Member</button>
          </div>
        </div>
      `;
    }
    const myRxs = state.prescriptions.filter(r => r.memberId === m.id);
    const myMeds = state.medicines.filter(x => x.memberId === m.id);
    const filteredMeds = rxFilter === "all" ? myMeds : rxFilter === "manual" ? myMeds.filter(x => !x.rxId) : myMeds.filter(x => x.rxId === rxFilter);
    const takenCnt = myMeds.filter(x => x.status === "taken").length;
    const missedCnt = myMeds.filter(x => x.status === "missed").length;
    const lowStockCnt = myMeds.filter(x => x.stock <= 5).length;
    const slots = ["Morning", "Afternoon", "Night"];
    const pct = myMeds.length ? (takenCnt / myMeds.length) * 100 : 0;

    const caregiverMsg = encodeURIComponent(`Sanjivo Meds Update for ${m.name}: ${takenCnt}/${myMeds.length} taken, ${missedCnt} missed, ${lowStockCnt} low stock.`);

    return `
      ${renderMemberSwitcher()}
      <div class="kpi-grid">
        <div class="kpi kpi-mint">
          <div class="kpi-row-ring">
            <div><div class="kpi-label">Today's Progress</div><div class="kpi-value">${takenCnt}/${myMeds.length}</div><div class="kpi-sub">Doses taken</div></div>
            ${ringSvg(pct, "var(--success)")}
          </div>
        </div>
        <div class="kpi kpi-peach"><div class="kpi-head"><span class="kpi-label">Missed Doses</span><span class="kpi-icon">⏰</span></div><div class="kpi-value" style="color:${missedCnt?'var(--danger)':'var(--success)'}">${missedCnt}</div><div class="kpi-sub">${missedCnt ? "Tap Caregiver alert" : "All on track"}</div></div>
        <div class="kpi kpi-lavender"><div class="kpi-head"><span class="kpi-label">Low Stock (≤ 5)</span><span class="kpi-icon">📦</span></div><div class="kpi-value" style="color:${lowStockCnt?'var(--warning)':'var(--success)'}">${lowStockCnt}</div><div class="kpi-sub">Refill reminder</div></div>
        <div class="kpi kpi-sky"><div class="kpi-head"><span class="kpi-label">Active Rx Doctors</span><span class="kpi-icon">📄</span></div><div class="kpi-value">${myRxs.length}</div><div class="kpi-sub">Multi-specialty</div></div>
      </div>

      <div class="panel tint-primary stack-sm">
        <div class="row-between">
          <div>
            <h3 class="sub-title">📄 Multi-Doctor Prescriptions (BP, Sugar, Skin, Eye, Dental &amp; More)</h3>
            <div class="muted">Upload any Rx photo (draft → Check &amp; Confirm) or filter pillbox by doctor below.</div>
          </div>
          <div class="row">
            <label class="btn btn-primary btn-sm">📄 Upload Rx (Image / PDF / DOCX) <input type="file" accept="image/*,application/pdf,.pdf,.docx,.txt,.csv" class="hidden" onchange="app.snapDevice('rx', event)"/></label>
            <button class="btn btn-sm" onclick="app.loadSampleOcr('rx')">✨ Sample Eye Rx</button>
          </div>
        </div>
        ${renderDraftOcrBox(["rx"])}
        <div class="chip-row" style="padding-top:4px">
          <button class="chip ${rxFilter==='all'?'active':''}" onclick="app.setRxFilter('all')">All Meds (${myMeds.length})</button>
          ${myRxs.map(r => `<button class="chip ${rxFilter===r.id?'active':''}" onclick="app.setRxFilter('${esc(r.id)}')">${esc(r.doctor)} • ${esc(r.specialty)}</button>`).join("")}
          <button class="chip ${rxFilter==='manual'?'active':''}" onclick="app.setRxFilter('manual')">Added Manually</button>
        </div>
      </div>

      <div class="grid-3">
        ${slots.map(slot => {
          const items = filteredMeds.filter(x => x.slot === slot);
          const icon = slot === "Morning" ? "🌅" : slot === "Afternoon" ? "☀️" : "🌙";
          const hasPending = items.some(x => x.status === "pending" || x.status === "missed");
          return `
            <div class="panel stack-sm">
              <div class="row-between">
                <h3 class="sub-title row">${icon} ${slot} ${hasPending ? `<span class="coral-dot" title="Pending reminder"></span>` : ""}</h3>
                <span class="badge">${items.length}</span>
              </div>
              ${items.length ? items.map(md => {
                const rx = state.prescriptions.find(r => r.id === md.rxId);
                const stCls = md.status === "taken" ? "badge-ok" : md.status === "missed" ? "badge-bad" : md.status === "snoozed" ? "badge-warn" : "badge-primary";
                return `
                  <div class="list-item" style="flex-direction:column;align-items:stretch">
                    <div class="row" style="align-items:flex-start">
                      ${md.photo ? `<img src="${esc(md.photo)}" class="photo-thumb" alt="${esc(md.name)}" style="cursor:pointer" onclick="app.openImageModal(this.src,this.alt)"/>` : `<div class="photo-thumb" style="display:flex;align-items:center;justify-content:center;font-size:22px">💊</div>`}
                      <div style="flex:1;min-width:120px">
                        <strong>${esc(md.name)}</strong>
                        <div class="muted">${esc(md.form)} • ${esc(md.time)} • ${esc(md.freq)}</div>
                        <div class="row" style="margin-top:4px;gap:4px">
                          <span class="badge ${md.rxId ? 'badge-primary' : 'badge-accent'}">${rx ? esc(rx.specialty) : esc(t("manual"))}</span>
                          <span class="badge ${md.stock <= 5 ? 'badge-warn' : ''}">Stock: ${md.stock}</span>
                          <span class="badge ${stCls}">${esc(md.status)}</span>
                        </div>
                      </div>
                    </div>
                    <div class="row" style="margin-top:6px">
                      <button class="btn btn-sm btn-success" onclick="app.markMed('${esc(md.id)}','taken')">✓ ${esc(t("taken"))}</button>
                      <button class="btn btn-sm" onclick="app.markMed('${esc(md.id)}','snoozed')">⏰ ${esc(t("snooze"))}</button>
                      <button class="btn btn-sm btn-danger" onclick="app.markMed('${esc(md.id)}','missed')">! ${esc(t("missed"))}</button>
                      <label class="btn btn-sm">📷 Photo <input type="file" accept="image/*" class="hidden" onchange="app.uploadMedPhoto('${esc(md.id)}', event)"/></label>
                    </div>
                  </div>`;
              }).join("") : `<div class="muted">No medicines in ${slot} slot.</div>`}
            </div>`;
        }).join("")}
      </div>

      <div class="panel stack-sm">
        <h3 class="sub-title">➕ Add Medicine Manually / OTC (Any Specialty)</h3>
        <div class="form-grid-4">
          <div><label class="field-label">Medicine Name</label><input id="nm-name" type="text" placeholder="e.g. Cetirizine 10mg"/></div>
          <div><label class="field-label">Form</label><select id="nm-form"><option>Tablet</option><option>Cream</option><option>Drops</option><option>Syrup</option><option>Inhaler</option></select></div>
          <div><label class="field-label">Slot</label><select id="nm-slot"><option>Morning</option><option>Afternoon</option><option>Night</option></select></div>
          <div><label class="field-label">Time</label><input id="nm-time" type="text" value="8:00 AM"/></div>
        </div>
        <div class="form-grid-3">
          <div><label class="field-label">Duration / Frequency</label><input id="nm-freq" type="text" value="Daily • Ongoing"/></div>
          <div><label class="field-label">Stock Quantity</label><input id="nm-stock" type="number" value="15"/></div>
          <div style="display:flex;align-items:flex-end"><button class="btn btn-primary" style="width:100%" onclick="app.addManualMed()">+ Add Medicine</button></div>
        </div>
      </div>

      <div class="panel tint-accent row-between">
        <div>
          <h3 class="sub-title">👨‍👩‍👧 Caregiver Alerts</h3>
          <div class="muted">Log missed dose/low stock alerts + 1-tap WhatsApp &amp; Call.</div>
        </div>
        <div class="row">
          <button class="btn btn-sm btn-primary" data-alert="Meds check for ${esc(m.name)}: ${takenCnt}/${myMeds.length} taken, ${missedCnt} missed, ${lowStockCnt} low stock" onclick="app.sendAlertNow(this.dataset.alert)">🔔 Alert Caregiver</button>
          <a class="btn btn-sm btn-wa" href="https://wa.me/?text=${caregiverMsg}" target="_blank" rel="noopener noreferrer">💬 Share WhatsApp</a>
          <a class="btn btn-sm btn-call" href="tel:${esc(m.phone)}">📞 Call</a>
        </div>
      </div>
    `;
  }

  /* ================= MODULE 3: REAL-LIFE PET CARE TRACKER (NO GAMES/XP) ================= */
  function renderPetsModule() {
    const p = activePet();
    if (!p) {
      return `
        <div class="panel stack-sm" style="margin-top:12px">
          <h3 class="section-title">🐾 No pets added yet</h3>
          <p class="muted" style="margin:0">Track daily meals (prevent double-feeding!), walks, vet vaccinations, supplies, and weight for your dog, cat, bird, or rabbit.</p>
          <div class="row">
            <button class="btn btn-primary" onclick="app.openAddPetModal()">+ Add Your First Pet</button>
          </div>
        </div>
      `;
    }
    const doneCnt = (p.tasks || []).filter(x => x.done).length;
    const dueVac = (p.vaccines || []).filter(v => v.status !== "ok").length;
    const lowSup = (p.supplies || []).filter(s => s.qty <= s.low);
    const pct = (p.tasks || []).length ? (doneCnt / p.tasks.length) * 100 : 0;
    const waRefill = encodeURIComponent(`Sanjivo Pet Refill List for ${p.name}: ${lowSup.map(s => s.item + " (" + s.qty + " " + s.unit + " left)").join(", ") || "All stocked!"}`);

    let body = "";
    if (petTab === "daily") {
      body = `
        <div class="panel stack-sm">
          <div class="row-between">
            <h3 class="section-title">Daily Care — Prevent Double-Feeding</h3>
            <span class="badge badge-ok">${doneCnt} / ${(p.tasks || []).length} Done</span>
          </div>
          ${(p.tasks || []).map(tk => `
            <div class="list-item ${tk.done ? 'tint-success' : ''}">
              <div>
                <strong>${esc(tk.category)} • ${esc(tk.title)}</strong>
                <div class="muted">Scheduled: ${esc(tk.time)} ${tk.done ? `• <strong style="color:var(--success)">Done by ${esc(tk.doneBy)} at ${esc(tk.doneAt)}</strong>` : ""}</div>
              </div>
              <button class="btn btn-sm ${tk.done ? '' : 'btn-success'}" onclick="app.togglePetTask('${esc(tk.id)}')">${tk.done ? "↺ Undo" : "✓ " + esc(t("markDone"))}</button>
            </div>
          `).join("")}
          <div class="form-grid-3" style="padding-top:6px">
            <input id="pt-cat" type="text" placeholder="Category (Feeding/Walk/Med)" value="Feeding"/>
            <input id="pt-title" type="text" placeholder="Task title (e.g. Evening Meal)"/>
            <button class="btn btn-primary" onclick="app.addPetTask()">+ Add Task</button>
          </div>
        </div>
      `;
    } else if (petTab === "vet") {
      body = `
        <div class="panel stack-sm">
          <div class="row-between">
            <div>
              <h3 class="section-title">Vet &amp; Vaccines — ${esc(p.vetName)}</h3>
              <div class="muted">Keep rabies, boosters &amp; deworming cards ready for clinic visits.</div>
            </div>
            <a class="btn btn-call btn-sm" href="tel:${esc(p.vetPhone)}">📞 Call Vet (${esc(p.vetPhone)})</a>
          </div>
          ${(p.vaccines || []).map(v => {
            const cls = v.status === "overdue" ? "badge-bad" : v.status === "due_soon" ? "badge-warn" : "badge-ok";
            return `
              <div class="list-item">
                <div class="row">
                  ${v.photo ? `<img src="${esc(v.photo)}" class="photo-thumb" alt="${esc(v.title)}" style="cursor:pointer" onclick="app.openImageModal(this.src,this.alt)"/>` : ""}
                  <div><strong>${esc(v.title)}</strong><div class="muted">Due: ${esc(v.due)}</div></div>
                </div>
                <div class="row">
                  <span class="badge ${cls}">${v.status.replace("_", " ")}</span>
                  <label class="btn btn-sm">📷 Card <input type="file" accept="image/*" class="hidden" onchange="app.uploadVacPhoto('${esc(v.id)}', event)"/></label>
                  <button class="btn btn-sm" onclick="app.markVacDone('${esc(v.id)}')">Mark Done</button>
                </div>
              </div>`;
          }).join("")}
        </div>
      `;
    } else if (petTab === "supplies") {
      body = `
        <div class="panel stack-sm">
          <div class="row-between">
            <h3 class="section-title">Supplies &amp; Stock</h3>
            <a class="btn btn-wa btn-sm" href="https://wa.me/?text=${waRefill}" target="_blank" rel="noopener noreferrer">💬 Send Refill List (WhatsApp)</a>
          </div>
          ${(p.supplies || []).map(s => `
            <div class="list-item ${s.qty <= s.low ? 'tint-warning' : ''}">
              <div><strong>${esc(s.item)}</strong><div class="muted">Alert at ≤ ${s.low} ${esc(s.unit)}</div></div>
              <div class="row">
                ${s.qty <= s.low ? `<span class="badge badge-warn">${esc(t("lowStock"))}</span>` : `<span class="badge badge-ok">OK</span>`}
                <button class="btn btn-sm" onclick="app.adjSupply('${esc(s.id)}', -1)">−</button>
                <strong>${s.qty} ${esc(s.unit)}</strong>
                <button class="btn btn-sm btn-primary" onclick="app.adjSupply('${esc(s.id)}', 1)">+</button>
              </div>
            </div>
          `).join("")}
        </div>
      `;
    } else {
      body = `
        <div class="grid-2">
          <div class="panel stack-sm">
            <h3 class="sub-title">✂️ Grooming Logs</h3>
            ${(p.grooming || []).map(g => `
              <div class="list-item">
                <div><strong>${esc(g.title)}</strong><div class="muted">Last done: ${esc(g.last)}</div></div>
                <button class="btn btn-sm" onclick="app.markGroomToday('${esc(g.id)}')">Done Today</button>
              </div>
            `).join("")}
          </div>
          <div class="panel stack-sm">
            <h3 class="sub-title">⚖️ Weight Trend (kg)</h3>
            <div class="chart-box">
              ${buildLineBarSvg((p.weights || []).map(w => ({ label: w.date, val: w.val })), "val", "var(--success)", "Pet Weight", Math.max(5, ...(p.weights || []).map(x => x.val)))}
            </div>
            <div class="row">
              <input id="pw-val" type="number" step="0.1" placeholder="New weight (kg)" style="flex:1"/>
              <button class="btn btn-primary" onclick="app.addPetWeight()">+ Log</button>
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="switcher-bar">
        <div class="chip-row">
          ${state.pets.map(pt => `
            <button class="chip ${pt.id===p.id?'active':''}" onclick="app.setPet('${esc(pt.id)}')">
              <img src="${esc(pt.photo)}" class="pet-avatar" style="width:22px;height:22px" alt="${esc(pt.name)}"/>
              ${esc(pt.name)} (${esc(pt.type)})
            </button>
          `).join("")}
          <button class="btn btn-sm" onclick="app.openAddPetModal()">+ Add Pet</button>
        </div>
        <div class="row">
          <span class="muted" style="font-weight:700">${esc(t("actingAs"))}</span>
          <select class="compact-select" onchange="app.setActingAs(this.value)">
            ${state.members.length
              ? state.members.map(m => `<option value="${esc(m.name)}" ${state.actingAs===m.name?'selected':''}>${esc(m.name)}</option>`).join("")
              : `<option value="">${esc(currentUser?.displayName || "Family")}</option>`}
          </select>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi kpi-mint">
          <div class="kpi-row-ring">
            <div><div class="kpi-label">Daily Care</div><div class="kpi-value">${doneCnt}/${(p.tasks || []).length}</div><div class="kpi-sub">Shared tasks</div></div>
            ${ringSvg(pct, "var(--success)")}
          </div>
        </div>
        <div class="kpi kpi-peach"><div class="kpi-head"><span class="kpi-label">Vaccines Due</span><span class="kpi-icon">🩺</span></div><div class="kpi-value" style="color:${dueVac?'var(--warning)':'var(--success)'}">${dueVac}</div><div class="kpi-sub">${esc(p.vetName)}</div></div>
        <div class="kpi kpi-lavender"><div class="kpi-head"><span class="kpi-label">Low Supplies</span><span class="kpi-icon">📦</span></div><div class="kpi-value" style="color:${lowSup.length?'var(--warning)':'var(--success)'}">${lowSup.length}</div><div class="kpi-sub">Ready for wa.me</div></div>
        <div class="kpi kpi-sky"><div class="kpi-head"><span class="kpi-label">Latest Weight</span><span class="kpi-icon">⚖️</span></div><div class="kpi-value">${(p.weights || []).slice(-1)[0]?.val || "—"} kg</div><div class="kpi-sub">${esc(p.age)}</div></div>
      </div>

      <div class="subtabs">
        ${[
          { id: "daily", l: "🥣 " + t("pDaily") },
          { id: "vet", l: "🩺 " + t("pVet") },
          { id: "supplies", l: "📦 " + t("pSupplies") },
          { id: "weight", l: "⚖️ " + t("pWeight") }
        ].map(tb => `<button class="chip ${petTab===tb.id?'active':''}" onclick="app.setPetTab('${tb.id}')">${esc(tb.l)}</button>`).join("")}
      </div>
      ${body}
    `;
  }

  /* ================= SHARED FAMILY, PRIVACY & BACKUP ================= */
  function renderFamilyModule() {
    return `
      <div class="panel stack-sm" style="margin-top:12px">
        <div class="row-between">
          <div>
            <h3 class="section-title">👨‍👩‍👧 Family Members &amp; Privacy Controls</h3>
            <div class="muted">Everyone sees status ONLY when sharing is ON. Private mood/meal notes stay hidden when toggled.</div>
          </div>
          <span class="badge badge-primary">${currentUser ? esc(currentUser.email || "Signed In") : "Not Signed In"}</span>
        </div>
        ${state.members.length === 0
          ? `<div class="muted" style="padding:10px 12px;border-radius:12px;border:1px dashed var(--border);background:var(--tile-sky)">🌱 No family members added yet. Add your first member right below to start fresh!</div>`
          : `<div class="grid-3">
          ${state.members.map(mem => {
            const lbp = (mem.bpLogs || []).slice().sort((a, b) => b.ts - a.ts)[0];
            const lsg = (mem.sugarLogs || []).slice().sort((a, b) => b.ts - a.ts)[0];
            const canSee = mem.shareVitals || mem.id === state.activeMemberId;
            const wa = encodeURIComponent(`Sanjivo Status (${mem.name}): BP ${lbp ? lbp.sys+"/"+lbp.dia : "—"}, Sugar ${lsg ? lsg.val : "—"}, SpO₂ ${mem.vitals.spo2}%.`);
            return `
              <div class="panel stack-sm" style="background:var(--tile-sky);margin-bottom:0;display:flex;flex-direction:column;justify-content:space-between">
                <div class="stack-sm">
                  <div class="row-between">
                    <div class="row"><span class="avatar-dot">${esc(initials(mem.name))}</span><strong>${esc(mem.name)}</strong></div>
                    <span class="badge badge-primary">${esc((mem.role || "Wellness").split("•")[0].trim())}</span>
                  </div>
                  ${canSee ? `
                    <div class="muted">BP: <strong>${lbp ? lbp.sys+"/"+lbp.dia : "—"}</strong> • Sugar: <strong>${lsg ? lsg.val : "—"}</strong> • SpO₂: <strong>${mem.vitals.spo2}%</strong></div>
                    <div class="muted" style="min-height:36px">Mood/Notes: ${mem.hideMoodNotes && mem.id !== state.activeMemberId ? "<em>🔒 Private</em>" : esc((mem.daily.mood || "") + " — " + (mem.daily.mealNote || ""))}</div>
                  ` : `<div class="muted" style="min-height:54px"><em>🔒 Vitals hidden by member privacy setting.</em></div>`}
                  <label class="row" style="font-size:12.5px;cursor:pointer">
                    <input type="checkbox" ${mem.shareVitals ? "checked" : ""} onchange="app.togglePrivacy('${esc(mem.id)}','shareVitals',this.checked)"/> Share vitals &amp; alerts
                  </label>
                  <label class="row" style="font-size:12.5px;cursor:pointer">
                    <input type="checkbox" ${mem.hideMoodNotes ? "checked" : ""} onchange="app.togglePrivacy('${esc(mem.id)}','hideMoodNotes',this.checked)"/> Keep mood &amp; notes private
                  </label>
                </div>
                <div class="stack-sm">
                  <div class="row">
                    <a class="btn btn-sm btn-wa" style="flex:1" href="https://wa.me/?text=${wa}" target="_blank" rel="noopener noreferrer">💬 WhatsApp</a>
                    <a class="btn btn-sm btn-call" style="flex:1" href="tel:${esc(mem.phone)}">📞 Call</a>
                  </div>
                  <div class="row">
                    <button class="btn btn-sm" style="flex:1" onclick="app.openEditMemberModal('${esc(mem.id)}')">✏️ Edit</button>
                    <button class="btn btn-sm btn-danger" style="flex:1" onclick="app.openDeleteMemberModal('${esc(mem.id)}')">🗑️ Delete</button>
                  </div>
                </div>
              </div>`;
          }).join("")}
        </div>`}
        <div class="form-grid-4" style="padding-top:8px">
          <input id="fm-name" type="text" maxlength="120" placeholder="Member name (e.g. Rohan)"/>
          <input id="fm-role" type="text" maxlength="120" placeholder="Role (e.g. Son / Wellness)"/>
          <input id="fm-phone" type="tel" maxlength="32" placeholder="Phone number (optional)"/>
          <button class="btn btn-primary" onclick="app.addMember()">+ Add Member</button>
        </div>
      </div>

      <div class="grid-2">
        <div class="panel stack-sm">
          <h3 class="sub-title">💾 Backup &amp; Export</h3>
          <div class="muted">${currentUser ? `Signed in as <strong>${esc(currentUser.email || currentUser.displayName)}</strong>. Changes sync automatically.` : `Sign in with Google to save your family's records privately online.`}</div>
          <div class="row">
            ${!currentUser ? `<button class="btn btn-primary btn-sm" onclick="app.handleAuthButton()">Sign in with Google</button>` : ""}
            <button class="btn btn-sm" onclick="app.exportJson()">⬇ Export Backup (JSON)</button>
            <button class="btn btn-sm" onclick="app.exportCsv()">⬇ Export Vitals (CSV)</button>
            <label class="btn btn-sm">⬆ Import JSON <input type="file" accept=".json,application/json" class="hidden" onchange="app.importJson(event)"/></label>
            <button class="btn btn-danger btn-sm" onclick="app.openClearAllModal()">🗑️ Clear All Data</button>
          </div>
        </div>

        <div class="panel stack-sm">
          <div class="row-between">
            <h3 class="sub-title">🔔 Recent Alert Activity</h3>
            <button class="btn btn-sm btn-primary" onclick="app.testAlert()">Test Alert</button>
          </div>
          <div class="muted">${serverFeatures.hasTelegram ? "Instant family alert messaging is active." : "Alerts are saved to your family log. Pair with 1-tap WhatsApp & Call."}</div>
          ${(state.alertLog || []).length
            ? (state.alertLog || []).slice(0, 4).map(a => `<div class="list-item"><span style="font-size:12.5px">${esc(a.text)}</span><span class="muted">${fmtDate(a.ts)}</span></div>`).join("")
            : `<div class="muted" style="font-size:12.5px">No alerts logged yet.</div>`}
        </div>
      </div>
    `;
  }

  /* ================= PRINT-ONLY DOCTOR SUMMARY (NO PET INFO) ================= */
  function renderPrintSummary() {
    const m = activeMember();
    if (!m) {
      document.getElementById("print-summary").innerHTML = `
        <div style="border-bottom:2px solid #0f5c6e;padding-bottom:10px;margin-bottom:12px">
          <h1 style="margin:0;color:#0f5c6e;font-size:20px">Sanjivo — Doctor Visit Summary</h1>
          <div style="font-size:12px;color:#555">Generated: ${new Date().toLocaleDateString("en-IN")}</div>
        </div>
        <p style="font-size:13px;color:#555">No family member added yet. Add a member and log readings to print a doctor summary.</p>
      `;
      return;
    }
    const myMeds = state.medicines.filter(x => x.memberId === m.id);
    const lbp = (m.bpLogs || []).slice().sort((a, b) => b.ts - a.ts).slice(0, 5);
    const lsg = (m.sugarLogs || []).slice().sort((a, b) => b.ts - a.ts).slice(0, 5);
    document.getElementById("print-summary").innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #0f5c6e;padding-bottom:10px;margin-bottom:12px">
        <div style="display:flex;align-items:center;gap:12px">
          <img src="assets/sanjivo-logo.jpg" alt="Sanjivo" style="height:56px;width:56px;object-fit:contain"/>
          <div>
            <h1 style="margin:0;color:#0f5c6e;font-size:20px">Sanjivo — Doctor Visit Summary</h1>
            <div style="font-size:12px;color:#555">Generated: ${new Date().toLocaleDateString("en-IN")} • Patient: <strong>${esc(m.name)}</strong> (${esc(m.role)})</div>
          </div>
        </div>
      </div>
      <p style="font-size:12px;color:#555;margin-top:0"><em>Disclaimer: Personal tracking summary only — verify readings clinically.</em></p>
      <div class="panel"><strong>Snapshot:</strong> SpO₂ ${m.vitals.spo2}% • Pulse ${m.vitals.pulse} bpm • Temp ${m.vitals.temp}°F • Weight ${m.vitals.weight} kg • BMI ${calcBmi(m.vitals.weight, m.heightCm)}</div>
      <div class="panel">
        <h3 style="margin:0 0 6px">Recent Blood Pressure</h3>
        <table><thead><tr><th>Date</th><th>BP</th><th>Pulse</th><th>Context</th><th>Source</th></tr></thead>
        <tbody>${lbp.map(b => `<tr><td>${fmtDate(b.ts)}</td><td>${b.sys}/${b.dia}</td><td>${b.pulse}</td><td>${esc(b.ctx)}</td><td>${esc(b.src || "manual")}</td></tr>`).join("")}</tbody></table>
      </div>
      <div class="panel">
        <h3 style="margin:0 0 6px">Recent Blood Sugar</h3>
        <table><thead><tr><th>Date</th><th>mg/dL</th><th>Context</th><th>Source</th></tr></thead>
        <tbody>${lsg.map(s => `<tr><td>${fmtDate(s.ts)}</td><td>${s.val}</td><td>${esc(s.ctx)}</td><td>${esc(s.src || "manual")}</td></tr>`).join("")}</tbody></table>
      </div>
      <div class="panel">
        <h3 style="margin:0 0 6px">Active Medicines (${myMeds.length})</h3>
        <table><thead><tr><th>Medicine</th><th>Form</th><th>Slot / Time</th><th>Frequency</th><th>Stock</th></tr></thead>
        <tbody>${myMeds.map(md => `<tr><td>${esc(md.name)}</td><td>${esc(md.form)}</td><td>${esc(md.slot)} • ${esc(md.time)}</td><td>${esc(md.freq)}</td><td>${md.stock}</td></tr>`).join("")}</tbody></table>
      </div>
      <div class="panel">
        <h3 style="margin:0 0 6px">Lab Reports</h3>
        <table><thead><tr><th>Test</th><th>Result</th><th>Date</th></tr></thead>
        <tbody>${(m.labs || []).map(l => `<tr><td>${esc(l.test)}</td><td>${esc(l.value)} ${esc(l.unit)}</td><td>${esc(l.date)}</td></tr>`).join("")}</tbody></table>
      </div>
    `;
  }

  function render() {
    applyThemeAndMode();
    renderNav();
    renderHeroStrip();
    const main = document.getElementById("app-main");
    if (mainTab === "health") main.innerHTML = renderHealthModule();
    else if (mainTab === "meds") main.innerHTML = renderMedsModule();
    else if (mainTab === "pets") main.innerHTML = renderPetsModule();
    else main.innerHTML = renderFamilyModule();
    renderPrintSummary();
  }

  return {
    init: async function () {
      if (cloud.isEmbeddedIframe()) {
        showSignInFallback(cloud.getStandaloneUrl());
      }
      render();
      serverFeatures = await cloud.loadServerFeatures();
      if (!authBooted) {
        authBooted = true;
        cloud.onAuthChange(async user => {
          authResolved = true;
          currentUser = user;
          showLoginError("");
          if (!user) {
            if (unsubCloud) { unsubCloud(); unsubCloud = null; }
            cloudReady = false;
            state = window.createSeedState();
            render();
            return;
          }
          hideSignInFallback();
          try {
            await cloud.seedAccountIfEmpty(user.uid, window.createSeedState());
          } catch (e) {
            toast("Setting up your account hit an issue — please refresh.");
          }
          attachCloudListeners(user.uid);
          render();
        });
      }
    },
    handleAuthButton: async () => {
      if (currentUser) {
        await cloud.signOut();
        showLoginError("");
        toast("Signed out safely.");
      } else {
        await requireSignIn();
      }
    },
    nextQuote: () => { quoteOffset += 1; render(); },
    setMainTab: tab => { mainTab = tab; render(); },
    setHealthTab: tab => { healthTab = tab; render(); },
    setPetTab: tab => { petTab = tab; render(); },
    setMember: id => { state.activeMemberId = id; rxFilter = "all"; saveSettingsSafe(); render(); },
    setPet: id => { state.activePetId = id; saveSettingsSafe(); render(); },
    setActingAs: name => { state.actingAs = name; saveSettingsSafe(); },
    setRxFilter: f => { rxFilter = f; render(); },
    setBpRange: d => { bpRangeDays = d; render(); },
    setLang: lang => { state.lang = lang; saveSettingsSafe(); render(); },
    toggleSenior: () => { state.seniorMode = !state.seniorMode; saveSettingsSafe(); render(); toast(state.seniorMode ? "Senior Mode ON" : "Senior Mode OFF"); },
    toggleTheme: () => { state.theme = state.theme === "dark" ? "light" : "dark"; saveSettingsSafe(); render(); },
    printDoctorPdf: () => { renderPrintSummary(); window.print(); },
    speakStatus: () => {
      if (!("speechSynthesis" in window)) return toast("Voice readout not supported on this browser.");
      const m = activeMember();
      if (!m) return toast("Add a family member first.");
      const lbp = (m.bpLogs || []).slice().sort((a, b) => b.ts - a.ts)[0];
      const myMeds = state.medicines.filter(x => x.memberId === m.id);
      const taken = myMeds.filter(x => x.status === "taken").length;
      const text = `${t("voicePrefix")} ${m.name}. Water ${m.daily.water} of ${m.goals.water} glasses. Latest BP ${lbp ? lbp.sys + " over " + lbp.dia : "not logged"}. Medicines ${taken} of ${myMeds.length} taken.`;
      const ut = new SpeechSynthesisUtterance(text);
      const langMap = { en: "en-IN", hi: "hi-IN", mr: "mr-IN", ta: "ta-IN", bn: "bn-IN" };
      ut.lang = langMap[state.lang] || "en-IN";
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(ut);
      toast("🔊 Speaking status...");
    },
    adjWater: async delta => {
      if (!(await requireSignIn())) return;
      const m = activeMember();
      m.daily.water = Math.max(0, (m.daily.water || 0) + delta);
      m.daily.src = "manual";
      await saveMemberSafe(m);
      render();
    },
    saveDaily: async () => {
      if (!(await requireSignIn())) return;
      const m = activeMember();
      m.goals.water = Math.max(1, parseInt(document.getElementById("hd-wgoal").value, 10) || m.goals.water);
      m.goals.steps = Math.max(500, parseInt(document.getElementById("hd-sgoal").value, 10) || m.goals.steps);
      m.daily.steps = Math.max(0, parseInt(document.getElementById("hd-steps").value, 10) || 0);
      m.daily.sleepHrs = Math.max(0, parseFloat(document.getElementById("hd-sleep").value) || 0);
      m.daily.mood = document.getElementById("hd-mood").value;
      m.daily.mealNote = document.getElementById("hd-meal").value.trim();
      m.daily.src = "manual";
      await saveMemberSafe(m);
      render();
      toast("Daily check-in saved!");
    },
    addBp: async () => {
      const sys = parseInt(document.getElementById("bp-sys").value, 10);
      const dia = parseInt(document.getElementById("bp-dia").value, 10);
      const pulse = parseInt(document.getElementById("bp-pulse").value, 10) || 72;
      if (!sys || !dia) return toast("Enter both Systolic & Diastolic BP.");
      if (!(await requireSignIn())) return;
      const m = activeMember();
      const ctx = document.getElementById("bp-ctx").value;
      const note = document.getElementById("bp-note").value.trim();
      m.bpLogs = m.bpLogs || [];
      m.bpLogs.push({ id: "bp_" + Date.now(), ts: Date.now(), sys, dia, pulse, ctx, note, src: "manual" });
      await saveMemberSafe(m);
      if (sys >= m.goals.bpSys || dia >= m.goals.bpDia) queueAlert(m, `High BP ${sys}/${dia} logged for ${m.name}.`);
      render();
      toast("BP reading saved!");
    },
    addSugar: async () => {
      const val = parseInt(document.getElementById("sg-val").value, 10);
      if (!val) return toast("Enter Blood Sugar in mg/dL.");
      if (!(await requireSignIn())) return;
      const m = activeMember();
      const ctx = document.getElementById("sg-ctx").value;
      const note = document.getElementById("sg-note").value.trim();
      m.sugarLogs = m.sugarLogs || [];
      m.sugarLogs.push({ id: "sg_" + Date.now(), ts: Date.now(), val, ctx, note, src: "manual" });
      await saveMemberSafe(m);
      const lim = ctx === "Fasting" ? m.goals.fastingSugar : m.goals.postMealSugar;
      if (val >= lim || val < 70) queueAlert(m, `Sugar alert ${val} mg/dL (${ctx}) for ${m.name}.`);
      render();
      toast("Blood Sugar saved!");
    },
    saveLimits: async () => {
      if (!(await requireSignIn())) return;
      const m = activeMember();
      m.goals.bpSys = parseInt(document.getElementById("lim-sys").value, 10) || 140;
      m.goals.bpDia = parseInt(document.getElementById("lim-dia").value, 10) || 90;
      m.goals.fastingSugar = parseInt(document.getElementById("lim-fs").value, 10) || 126;
      m.goals.postMealSugar = parseInt(document.getElementById("lim-pm").value, 10) || 180;
      await saveMemberSafe(m);
      render();
      toast("Doctor limits updated!");
    },
    saveVitals: async () => {
      if (!(await requireSignIn())) return;
      const m = activeMember();
      m.vitals.spo2 = parseInt(document.getElementById("vt-spo2").value, 10) || m.vitals.spo2;
      m.vitals.pulse = parseInt(document.getElementById("vt-pulse").value, 10) || m.vitals.pulse;
      m.vitals.temp = parseFloat(document.getElementById("vt-temp").value) || m.vitals.temp;
      const w = parseFloat(document.getElementById("vt-weight").value) || m.vitals.weight;
      m.vitals.weight = w; m.vitals.src = "manual";
      m.weightHistory = m.weightHistory || [];
      m.weightHistory.push({ date: "Today", val: w });
      if (m.weightHistory.length > 7) m.weightHistory.shift();
      await saveMemberSafe(m);
      if (m.vitals.spo2 < 95 || m.vitals.temp >= 99.5) queueAlert(m, `Vitals alert for ${m.name}: SpO₂ ${m.vitals.spo2}%, Temp ${m.vitals.temp}°F.`);
      render();
      toast("Home Vitals saved!");
    },
    markScreeningDone: async id => {
      if (!(await requireSignIn())) return;
      const m = activeMember();
      const sc = (m.screenings || []).find(x => x.id === id);
      if (!sc) return;
      const nowD = new Date();
      sc.last = localDateStr(nowD);
      const next = new Date(nowD);
      next.setMonth(next.getMonth() + (/dental|foot/i.test(sc.name) ? 6 : 12));
      sc.due = localDateStr(next);
      sc.status = "ok";
      await saveMemberSafe(m);
      render();
      toast(`${sc.name} marked done! Next due ${sc.due}`);
    },
    loadSampleOcr: kind => {
      if (kind === "bp") draftOcr = { kind: "bp", photo: window.SANJIVO_SAMPLES.bpPhoto, fields: { sys: 128, dia: 82, pulse: 72, ctx: "Morning" }, note: "Sample Omron BP reading ready — check numbers before saving." };
      else if (kind === "sugar") draftOcr = { kind: "sugar", photo: window.SANJIVO_SAMPLES.sugarPhoto, fields: { val: 114, ctx: "Fasting" }, note: "Sample Accu-Chek reading ready — check numbers before saving." };
      else if (kind === "oximeter") draftOcr = { kind: "oximeter", photo: window.SANJIVO_SAMPLES.oximeterPhoto, fields: { spo2: 98, pulse: 74 }, note: "Sample oximeter screen ready." };
      else if (kind === "lab") draftOcr = { kind: "lab", photo: window.SANJIVO_SAMPLES.labPhoto, fields: { test: "HbA1c", value: "6.7", unit: "%", date: "2026-12-26" }, note: "Sample lab OCR draft — verify exact value on report!" };
      else if (kind === "rx") draftOcr = { kind: "rx", photo: window.SANJIVO_SAMPLES.rxPhoto, fields: { doctor: "Dr. Rao (Eye)", specialty: "Eye / ENT", medName: "Moxifloxacin Drops", form: "Drops", freq: "2x daily • 7 days" }, note: "Sample Rx draft — never auto-scheduled until you confirm!" };
      render();
    },
    snapDevice: async (kind, event) => {
      const inputEl = event.target;
      const file = inputEl.files && inputEl.files[0];
      if (!file) return;
      inputEl.value = "";
      const mime = (file.type || "").toLowerCase();
      const name = (file.name || "").toLowerCase();
      const isImage = mime.startsWith("image/") || /\.(jpg|jpeg|png|webp|bmp|gif)$/i.test(name);
      const isPdf = mime === "application/pdf" || name.endsWith(".pdf");
      const isImgOrPdf = isImage || isPdf;
      let dataUrl = isImgOrPdf ? await new Promise(resolve => fileToDataUrl(file, d => resolve(d))) : "";
      if (isImage && dataUrl) {
        dataUrl = await compressImageDataUrl(dataUrl, 720, 0.72);
      }

      toast("Reading " + file.name + "...");

      if (isImgOrPdf && dataUrl && currentUser && serverFeatures.hasGemini) {
        const b64 = String(dataUrl).split(",")[1] || "";
        const sendMime = isPdf ? "application/pdf" : (dataUrl.match(/^data:([^;]+);/)?.[1] || mime || "image/jpeg");
        const aiRes = await cloud.triggerOcr(kind, b64, sendMime);
        if (aiRes && !aiRes.fallback && aiRes.draft) {
          draftOcr = {
            kind,
            photo: isImage ? dataUrl : "",
            fields: aiRes.draft,
            engine: aiRes.engine || "Smart OCR",
            rawText: "",
            note: "Draft extracted — please verify every value before saving."
          };
          render();
          toast("Draft ready! Please check & confirm.");
          return;
        }
      }

      if (window.SanjivoReader && window.SanjivoReader.extractFromFile) {
        try {
          const out = await window.SanjivoReader.extractFromFile(file, kind, dataUrl, msg => toast(msg));
          const preview = out.previewDataUrl ? await compressImageDataUrl(out.previewDataUrl, 720, 0.7) : (isImage ? dataUrl : "");
          draftOcr = {
            kind,
            photo: preview,
            fields: out.fields || {},
            engine: out.engine || "Browser Reader",
            rawText: out.text || "",
            note: out.text
              ? "Extracted privately in your browser. Please verify & edit before saving."
              : "No readable text found in this file — zoom the preview and fill manually."
          };
          render();
          toast("Extracted! Please check & confirm.");
          return;
        } catch (err) {}
      }

      const defaults = {
        bp: { sys: "", dia: "", pulse: "", ctx: "Morning" },
        sugar: { val: "", ctx: "Fasting" },
        oximeter: { spo2: "", pulse: "" },
        lab: { test: "", value: "", unit: "", date: localDateStr() },
        rx: { doctor: "", specialty: "General", medName: "", form: "Tablet", freq: "Daily • 7 days" }
      };
      draftOcr = {
        kind,
        photo: isImage ? dataUrl : "",
        fields: defaults[kind],
        engine: "Manual Fallback",
        rawText: "",
        note: "Type values below or use Manual Entry."
      };
      render();
    },
    getDraftPhoto: () => draftOcr ? draftOcr.photo : "",
    clearDraftOcr: () => { draftOcr = null; render(); },
    confirmDraftOcr: async () => {
      if (!draftOcr) return;
      if (!(await requireSignIn())) return;
      const m = activeMember();
      if (draftOcr.kind === "bp") {
        const sys = parseInt(document.getElementById("dr-sys").value, 10);
        const dia = parseInt(document.getElementById("dr-dia").value, 10);
        const pulse = parseInt(document.getElementById("dr-pulse").value, 10) || 72;
        const ctx = document.getElementById("dr-ctx").value;
        if (!sys || !dia) return toast("Please enter Sys & Dia first.");
        m.bpLogs = m.bpLogs || [];
        m.bpLogs.push({ id: "bp_" + Date.now(), ts: Date.now(), sys, dia, pulse, ctx, note: "Device Snap confirmed", src: "device_ocr" });
        await saveMemberSafe(m);
        if (sys >= m.goals.bpSys || dia >= m.goals.bpDia) queueAlert(m, `High BP ${sys}/${dia} logged for ${m.name}.`);
      } else if (draftOcr.kind === "sugar") {
        const val = parseInt(document.getElementById("dr-val").value, 10);
        const ctx = document.getElementById("dr-ctx").value;
        if (!val) return toast("Please enter Sugar value.");
        m.sugarLogs = m.sugarLogs || [];
        m.sugarLogs.push({ id: "sg_" + Date.now(), ts: Date.now(), val, ctx, note: "Device Snap confirmed", src: "device_ocr" });
        await saveMemberSafe(m);
        const lim = ctx === "Fasting" ? m.goals.fastingSugar : m.goals.postMealSugar;
        if (val >= lim || val < 70) queueAlert(m, `Sugar alert ${val} mg/dL (${ctx}) for ${m.name}.`);
      } else if (draftOcr.kind === "oximeter") {
        const spo2 = parseInt(document.getElementById("dr-spo2").value, 10);
        const pulse = parseInt(document.getElementById("dr-pulse").value, 10);
        if (!spo2) return toast("Enter SpO₂ value.");
        m.vitals.spo2 = spo2; m.vitals.pulse = pulse || m.vitals.pulse; m.vitals.src = "device_ocr";
        await saveMemberSafe(m);
        if (spo2 < 95) queueAlert(m, `Low SpO₂ ${spo2}% logged for ${m.name}.`);
      } else if (draftOcr.kind === "lab") {
        const test = document.getElementById("dr-test").value.trim();
        const value = document.getElementById("dr-val").value.trim();
        const unit = document.getElementById("dr-unit").value.trim();
        const date = document.getElementById("dr-date").value;
        if (!test || !value) return toast("Enter test name and value.");
        m.labs = m.labs || [];
        m.labs.unshift({ id: "lb_" + Date.now(), test, value, unit, date, verified: true, photo: draftOcr.photo || "" });
        await saveMemberSafe(m);
      } else if (draftOcr.kind === "rx") {
        const doctor = document.getElementById("dr-doc").value.trim() || "Doctor Rx";
        const specialty = document.getElementById("dr-spec").value.trim() || "General";
        const name = document.getElementById("dr-med").value.trim();
        if (!name) return toast("Enter medicine name.");
        const rx = {
          id: cloud.docIdForUser(currentUser.uid, "rx_" + Date.now()),
          memberId: m.id,
          doctor,
          specialty,
          date: localDateStr(),
          status: "confirmed",
          photo: draftOcr.photo || ""
        };
        const md = {
          id: cloud.docIdForUser(currentUser.uid, "med_" + Date.now()),
          memberId: m.id,
          rxId: rx.id,
          name,
          form: document.getElementById("dr-form").value || "Tablet",
          slot: document.getElementById("dr-slot").value,
          time: "8:00 AM",
          freq: document.getElementById("dr-freq").value || "Daily",
          note: "From confirmed Rx",
          stock: 10,
          status: "pending",
          photo: draftOcr.photo || "",
          photoVerified: true
        };
        await cloud.savePrescription(currentUser.uid, rx);
        await cloud.saveMedicine(currentUser.uid, md);
      }
      draftOcr = null;
      render();
      toast("Confirmed & saved!");
    },
    loadSampleCsv: () => { draftCsv = { rows: [{ date: "2026-12-26", steps: 6180, sleep: 7.4, pulse: 71, spo2: 98, weight: 71.2 }] }; render(); },
    uploadWatchCsv: event => {
      const inputEl = event.target;
      const file = inputEl.files && inputEl.files[0];
      if (!file) return;
      inputEl.value = "";
      const reader = new FileReader();
      reader.onload = () => {
        const lines = String(reader.result || "").replace(/^\uFEFF/, "").trim().split(/\r?\n/).filter(Boolean);
        if (lines.length < 2) return toast("CSV needs a header row + data row.");
        const rawHeaders = parseCsvLine(lines[0]).map(h => h.toLowerCase().trim());
        const mapHeader = h => {
          if (/date|day/.test(h)) return "date";
          if (/step/.test(h)) return "steps";
          if (/sleep/.test(h)) return "sleep";
          if (/pulse|heart|hr\b|bpm/.test(h)) return "pulse";
          if (/spo2|oxygen|o2/.test(h)) return "spo2";
          if (/weight/.test(h)) return "weight";
          return h;
        };
        const headers = rawHeaders.map(mapHeader);
        draftCsv = {
          rows: lines.slice(1).map(ln => {
            const vals = parseCsvLine(ln);
            const o = {};
            headers.forEach((h, i) => {
              const rawVal = vals[i] || "";
              o[h] = (h === "steps" || h === "pulse" || h === "spo2" || h === "sleep" || h === "weight")
                ? rawVal.replace(/,/g, "")
                : rawVal;
            });
            return o;
          })
        };
        render();
      };
      reader.readAsText(file);
    },
    downloadCsvTemplate: () => cloud.downloadFile("sanjivo-watch-template.csv", "date,steps,sleep,pulse,spo2,weight\n2026-12-26,6120,7.2,72,98,71.4\n", "text/csv"),
    clearDraftCsv: () => { draftCsv = null; render(); },
    confirmDraftCsv: async () => {
      if (!draftCsv || !draftCsv.rows.length) return;
      if (!(await requireSignIn())) return;
      const r = draftCsv.rows[draftCsv.rows.length - 1];
      const m = activeMember();
      if (r.steps) { m.daily.steps = parseInt(String(r.steps).replace(/,/g, ""), 10) || m.daily.steps; m.daily.src = "csv_import"; }
      if (r.sleep) { m.daily.sleepHrs = parseFloat(r.sleep) || m.daily.sleepHrs; m.daily.src = "csv_import"; }
      if (r.pulse) { m.vitals.pulse = parseInt(r.pulse, 10) || m.vitals.pulse; m.vitals.src = "csv_import"; }
      if (r.spo2) { m.vitals.spo2 = parseInt(r.spo2, 10) || m.vitals.spo2; m.vitals.src = "csv_import"; }
      if (r.weight) {
        const w = parseFloat(r.weight);
        if (w) {
          m.vitals.weight = w;
          m.weightHistory = m.weightHistory || [];
          m.weightHistory.push({ date: "CSV", val: w });
        }
      }
      draftCsv = null;
      await saveMemberSafe(m);
      render();
      toast("Watch CSV imported & saved!");
    },
    markMed: async (id, status) => {
      if (!(await requireSignIn())) return;
      const md = state.medicines.find(x => x.id === id);
      if (!md) return;
      const wasTaken = md.status === "taken";
      md.status = status;
      if (status === "taken" && !wasTaken && md.stock > 0) md.stock -= 1;
      await cloud.saveMedicine(currentUser.uid, md);
      if (status === "missed") queueAlert(activeMember(), `Missed dose: ${md.name} for ${activeMember().name}.`);
      render();
      toast(`${md.name} marked ${status}`);
    },
    uploadMedPhoto: (id, event) => {
      const inputEl = event.target;
      const file = inputEl.files && inputEl.files[0];
      if (!file) return;
      inputEl.value = "";
      fileToDataUrl(file, async dataUrl => {
        if (!(await requireSignIn())) return;
        const md = state.medicines.find(x => x.id === id);
        if (!md) return;
        md.photo = await compressImageDataUrl(dataUrl, 720, 0.72);
        md.photoVerified = true;
        await cloud.saveMedicine(currentUser.uid, md);
        render();
        toast("Medicine photo attached!");
      });
    },
    addManualMed: async () => {
      const m = activeMember();
      if (!m) return toast("Add a family member first.");
      const name = document.getElementById("nm-name").value.trim();
      if (!name) return toast("Enter medicine name.");
      if (!(await requireSignIn())) return;
      const md = {
        id: cloud.docIdForUser(currentUser.uid, "med_" + Date.now()),
        memberId: m.id,
        rxId: null,
        name,
        form: document.getElementById("nm-form").value,
        slot: document.getElementById("nm-slot").value,
        time: document.getElementById("nm-time").value || "8:00 AM",
        freq: document.getElementById("nm-freq").value || "Daily",
        note: "Added manually",
        stock: Math.max(0, parseInt(document.getElementById("nm-stock").value, 10) || 10),
        status: "pending",
        photo: "",
        photoVerified: false
      };
      await cloud.saveMedicine(currentUser.uid, md);
      render();
      toast("Medicine added!");
    },
    togglePetTask: async id => {
      if (!(await requireSignIn())) return;
      const p = activePet();
      if (!p) return;
      const tk = (p.tasks || []).find(x => x.id === id);
      if (!tk) return;
      tk.done = !tk.done;
      tk.doneBy = tk.done ? (state.actingAs || currentUser?.displayName || "Family") : "";
      tk.doneAt = tk.done ? fmtTimeNow() : "";
      await savePetSafe(p);
      render();
    },
    addPetTask: async () => {
      const title = document.getElementById("pt-title").value.trim();
      if (!title) return toast("Enter task title.");
      if (!(await requireSignIn())) return;
      const p = activePet();
      p.tasks = p.tasks || [];
      p.tasks.push({ id: "ptk_" + Date.now(), category: document.getElementById("pt-cat").value || "Care", title, time: "Anytime", done: false, doneBy: "", doneAt: "" });
      await savePetSafe(p);
      render();
      toast("Pet task added!");
    },
    uploadVacPhoto: (id, event) => {
      const inputEl = event.target;
      const file = inputEl.files && inputEl.files[0];
      if (!file) return;
      inputEl.value = "";
      fileToDataUrl(file, async dataUrl => {
        if (!(await requireSignIn())) return;
        const p = activePet();
        const v = (p.vaccines || []).find(x => x.id === id);
        if (!v) return;
        v.photo = await compressImageDataUrl(dataUrl, 720, 0.72);
        await savePetSafe(p);
        render();
        toast("Vaccine card photo saved!");
      });
    },
    markVacDone: async id => {
      if (!(await requireSignIn())) return;
      const p = activePet();
      const v = (p.vaccines || []).find(x => x.id === id);
      if (!v) return;
      v.status = "ok";
      await savePetSafe(p);
      render();
      toast("Vaccine marked done!");
    },
    adjSupply: async (id, delta) => {
      if (!(await requireSignIn())) return;
      const p = activePet();
      const s = (p.supplies || []).find(x => x.id === id);
      if (!s) return;
      s.qty = Math.max(0, s.qty + delta);
      await savePetSafe(p);
      render();
    },
    markGroomToday: async id => {
      if (!(await requireSignIn())) return;
      const p = activePet();
      const g = (p.grooming || []).find(x => x.id === id);
      if (!g) return;
      g.last = localDateStr();
      await savePetSafe(p);
      render();
      toast("Grooming updated!");
    },
    addPetWeight: async () => {
      const v = parseFloat(document.getElementById("pw-val").value);
      if (!v) return toast("Enter weight in kg.");
      if (!(await requireSignIn())) return;
      const p = activePet();
      p.weights = p.weights || [];
      p.weights.push({ date: "Today", val: v });
      await savePetSafe(p);
      render();
      toast("Pet weight logged!");
    },
    openAddPetModal: () => {
      document.getElementById("modal-card").innerHTML = `
        <div class="stack-sm">
          <div class="row-between"><h3 class="section-title">Add Real Family Pet</h3><button class="btn btn-sm" onclick="app.closeModal()">Close</button></div>
          <div class="form-grid-2">
            <div><label class="field-label">Pet Name</label><input id="np-name" type="text" placeholder="e.g. Bruno"/></div>
            <div><label class="field-label">Type</label><select id="np-type"><option>Dog</option><option>Cat</option><option>Bird</option><option>Rabbit</option><option>Other</option></select></div>
          </div>
          <div class="form-grid-2">
            <div><label class="field-label">Breed / Note</label><input id="np-breed" type="text" placeholder="e.g. Beagle"/></div>
            <div><label class="field-label">Age</label><input id="np-age" type="text" placeholder="e.g. 3 yrs"/></div>
          </div>
          <div class="form-grid-2">
            <div><label class="field-label">Vet Name</label><input id="np-vet" type="text" placeholder="e.g. City Pet Clinic"/></div>
            <div><label class="field-label">Vet Phone (optional)</label><input id="np-phone" type="tel" placeholder="e.g. 98XXXXXXXX"/></div>
          </div>
          <button class="btn btn-primary" onclick="app.saveNewPet()">+ Save Pet</button>
        </div>`;
      document.getElementById("modal-root").classList.remove("hidden");
    },
    saveNewPet: async () => {
      const name = document.getElementById("np-name").value.trim();
      if (!name) return toast("Enter pet name.");
      if (!(await requireSignIn())) return;
      const type = document.getElementById("np-type").value;
      const emoji = type === "Cat" ? "🐱" : type === "Bird" ? "🦜" : type === "Rabbit" ? "🐰" : type === "Dog" ? "🐶" : "🐾";
      const avatar = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="48" fill="#eef5f5"/><text x="48" y="61" text-anchor="middle" font-size="44">${emoji}</text></svg>`);
      const id = cloud.docIdForUser(currentUser.uid, "pt_" + Date.now());
      const pet = {
        id,
        name,
        type,
        breed: document.getElementById("np-breed").value.trim() || type,
        age: document.getElementById("np-age").value.trim() || "1 yr",
        vetName: document.getElementById("np-vet").value.trim() || "Family Vet",
        vetPhone: document.getElementById("np-phone").value.trim() || "",
        photo: avatar,
        tasks: [{ id: "tk_" + Date.now(), category: "Feeding", title: "Daily Meal", time: "8:00 AM", done: false, doneBy: "", doneAt: "" }],
        vaccines: [],
        supplies: [],
        grooming: [],
        weights: [{ date: "Today", val: 5.0 }]
      };
      await savePetSafe(pet);
      state.activePetId = id;
      await saveSettingsSafe();
      app.closeModal();
      render();
      toast(`${name} added!`);
    },
    togglePrivacy: async (id, key, val) => {
      if (!(await requireSignIn())) return;
      const mem = state.members.find(x => x.id === id);
      if (!mem) return;
      mem[key] = !!val;
      await saveMemberSafe(mem);
      render();
    },
    openEditMemberModal: id => {
      const mem = state.members.find(x => x.id === id);
      if (!mem) return;
      document.getElementById("modal-card").innerHTML = `
        <div class="stack-sm">
          <div class="row-between"><h3 class="section-title">Edit Family Member</h3><button class="btn btn-sm" onclick="app.closeModal()">Close</button></div>
          <div class="form-grid-2">
            <div><label class="field-label">Full Name</label><input id="em-name" type="text" maxlength="120" value="${esc(mem.name)}" placeholder="e.g. Rohan (Self)"/></div>
            <div><label class="field-label">Role / Condition</label><input id="em-role" type="text" maxlength="120" value="${esc(mem.role || "")}" placeholder="e.g. Parent • BP & Sugar"/></div>
          </div>
          <div class="form-grid-2">
            <div><label class="field-label">Phone Number</label><input id="em-phone" type="tel" maxlength="32" value="${esc(mem.phone || "")}" placeholder="e.g. 98XXXXXXXX"/></div>
            <div><label class="field-label">Height (cm)</label><input id="em-height" type="number" min="30" max="260" step="0.5" value="${esc(mem.heightCm || 165)}"/></div>
          </div>
          <div class="row">
            <button class="btn btn-primary" style="flex:1" onclick="app.saveEditedMember('${esc(mem.id)}')">✓ Save Changes</button>
            <button class="btn" onclick="app.closeModal()">Cancel</button>
          </div>
        </div>`;
      document.getElementById("modal-root").classList.remove("hidden");
    },
    saveEditedMember: async id => {
      const name = document.getElementById("em-name").value.trim().slice(0, 120);
      if (!name) return toast("Enter family member name.");
      const rawHeight = parseFloat(document.getElementById("em-height").value);
      const mem = state.members.find(x => x.id === id);
      if (!mem) return;
      if (!(await requireSignIn())) return;
      const oldName = mem.name;
      mem.name = name;
      mem.role = document.getElementById("em-role").value.trim().slice(0, 120) || "Family • Wellness";
      mem.phone = document.getElementById("em-phone").value.trim().slice(0, 32) || "";
      if (!isNaN(rawHeight) && rawHeight >= 1 && rawHeight <= 300) {
        mem.heightCm = rawHeight;
      }
      await saveMemberSafe(mem);
      if (state.actingAs === oldName) {
        state.actingAs = name;
        await saveSettingsSafe();
      }
      app.closeModal();
      render();
      toast(`${name} updated!`);
    },
    openDeleteMemberModal: id => {
      const mem = state.members.find(x => x.id === id);
      if (!mem) return;
      const rxCnt = state.prescriptions.filter(r => r.memberId === id).length;
      const medCnt = state.medicines.filter(m => m.memberId === id).length;
      const extra = (rxCnt || medCnt)
        ? `This will also remove <strong>${rxCnt}</strong> prescription${rxCnt === 1 ? "" : "s"} and <strong>${medCnt}</strong> medicine${medCnt === 1 ? "" : "s"} linked to them.`
        : "No prescriptions or medicines are linked to this member.";
      document.getElementById("modal-card").innerHTML = `
        <div class="stack-sm">
          <div class="row-between"><h3 class="section-title">Delete ${esc(mem.name)}?</h3><button class="btn btn-sm" onclick="app.closeModal()">Close</button></div>
          <p class="muted" style="margin:0">${extra}</p>
          <p class="muted" style="margin:0;color:var(--danger)"><strong>This cannot be undone.</strong></p>
          <div class="row" style="padding-top:4px">
            <button class="btn btn-danger" style="flex:1" onclick="app.confirmDeleteMember('${esc(mem.id)}')">🗑️ Yes, Delete Member</button>
            <button class="btn" onclick="app.closeModal()">Cancel</button>
          </div>
        </div>`;
      document.getElementById("modal-root").classList.remove("hidden");
    },
    confirmDeleteMember: async id => {
      const mem = state.members.find(x => x.id === id);
      if (!mem) return;
      if (!(await requireSignIn())) return;
      const rxIds = state.prescriptions.filter(r => r.memberId === id).map(r => r.id);
      const medIds = state.medicines.filter(m => m.memberId === id).map(m => m.id);
      try {
        await cloud.deleteMemberWithRecords(currentUser.uid, id, rxIds, medIds);
      } catch (e) {
        return toast("Could not delete member — please try again.");
      }
      state.members = state.members.filter(x => x.id !== id);
      state.prescriptions = state.prescriptions.filter(r => r.memberId !== id);
      state.medicines = state.medicines.filter(m => m.memberId !== id);
      let settingsChanged = false;
      if (state.activeMemberId === id) {
        state.activeMemberId = state.members[0] ? state.members[0].id : "";
        rxFilter = "all";
        settingsChanged = true;
      }
      if (state.actingAs === mem.name) {
        state.actingAs = state.members[0] ? state.members[0].name : "";
        settingsChanged = true;
      }
      if (settingsChanged) await saveSettingsSafe();
      app.closeModal();
      render();
      toast(`${mem.name} removed.`);
    },
    createMemberRecord: async (name, role, phone, rawHeight) => {
      const cleanName = String(name || "").trim().slice(0, 120);
      if (!cleanName) return toast("Enter family member name.");
      if (!(await requireSignIn())) return;
      const hNum = parseFloat(rawHeight);
      const heightCm = (!isNaN(hNum) && hNum >= 1 && hNum <= 300) ? hNum : 165;
      const mem = {
        id: cloud.docIdForUser(currentUser.uid, "m_" + Date.now()),
        name: cleanName,
        role: String(role || "").trim().slice(0, 120) || "Family • Wellness",
        phone: String(phone || "").trim().slice(0, 32) || "",
        heightCm,
        shareVitals: true,
        hideMoodNotes: true,
        goals: { water: 8, steps: 6000, bpSys: 140, bpDia: 90, fastingSugar: 126, postMealSugar: 180 },
        daily: { water: 0, steps: 0, sleepHrs: 0, mood: "Calm", mealNote: "", src: "manual" },
        vitals: { spo2: 98, pulse: 72, temp: 98.4, weight: 0, src: "manual" },
        weightHistory: [],
        bpLogs: [],
        sugarLogs: [],
        labs: [],
        screenings: []
      };
      await saveMemberSafe(mem);
      state.activeMemberId = mem.id;
      if (!state.actingAs) state.actingAs = mem.name;
      await saveSettingsSafe();
      render();
      toast(`${cleanName} added!`);
    },
    addMemberFromWelcome: async () => {
      await app.createMemberRecord(
        document.getElementById("wf-name")?.value,
        document.getElementById("wf-role")?.value,
        document.getElementById("wf-phone")?.value,
        document.getElementById("wf-height")?.value
      );
    },
    addMember: async () => {
      await app.createMemberRecord(
        document.getElementById("fm-name")?.value,
        document.getElementById("fm-role")?.value,
        document.getElementById("fm-phone")?.value,
        165
      );
    },
    sendAlertNow: async msg => {
      if (!(await requireSignIn())) return;
      const m = activeMember();
      if (!m) return toast("Add a family member first.");
      if (!m.shareVitals) {
        return toast("Sharing is turned off for " + m.name + ".");
      }
      const res = await cloud.triggerAlert({ memberName: m.name, text: msg, shareVitals: true });
      if (res && res.sent) toast("✅ Alert sent!");
      else toast((res && res.reason) || "Alert saved to your family log.");
    },
    testAlert: async () => {
      if (!(await requireSignIn())) return;
      toast("Checking alert channel...");
      const res = await cloud.triggerAlert({ action: "test", memberName: activeMember()?.name || "Family", shareVitals: true });
      if (res && res.sent) toast("✅ Test alert sent!");
      else toast((res && res.reason) || "Alert logged cleanly.");
    },
    exportJson: () => { cloud.exportJson(state); toast("JSON backup downloaded!"); },
    exportCsv: () => { cloud.exportVitalsCsv(state); toast("Vitals CSV downloaded!"); },
    importJson: event => {
      const inputEl = event.target;
      const file = inputEl.files && inputEl.files[0];
      if (!file) return;
      inputEl.value = "";
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (!Array.isArray(parsed.members) || !Array.isArray(parsed.pets)) throw new Error("Invalid");
          if (!(await requireSignIn())) return;
          toast("Restoring backup to your account...");
          await cloud.replaceAccountData(currentUser.uid, parsed);
          toast("Backup restored!");
        } catch (e) {
          toast("Invalid backup JSON file.");
        }
      };
      reader.readAsText(file);
    },
    openClearAllModal: () => {
      document.getElementById("modal-card").innerHTML = `
        <div class="stack-sm">
          <div class="row-between"><h3 class="section-title">Clear All Data?</h3><button class="btn btn-sm" onclick="app.closeModal()">Close</button></div>
          <p class="muted" style="margin:0">This permanently removes all family members, blood pressure/sugar logs, lab reports, prescriptions, medicines, pets, and alerts so Sanjivo starts completely fresh.</p>
          <p class="muted" style="margin:0"><strong>Tip:</strong> Download a JSON backup first if you want to keep a copy.</p>
          <p class="muted" style="margin:0;color:var(--danger)"><strong>This cannot be undone.</strong></p>
          <div class="row" style="padding-top:4px">
            <button class="btn btn-danger" style="flex:1" onclick="app.confirmClearAllData()">🗑️ Yes, Clear Everything</button>
            <button class="btn" onclick="app.closeModal()">Cancel</button>
          </div>
        </div>`;
      document.getElementById("modal-root").classList.remove("hidden");
    },
    confirmClearAllData: async () => {
      draftOcr = null;
      draftCsv = null;
      rxFilter = "all";
      if (!currentUser) {
        state = window.createSeedState();
        app.closeModal();
        render();
        return toast("All local data cleared!");
      }
      try {
        toast("Clearing all data in your account...");
        await cloud.clearAccountData(currentUser.uid);
        state = window.createSeedState();
        app.closeModal();
        render();
        toast("Sanjivo is now fresh and ready!");
      } catch (e) {
        toast("Could not clear all data — please try again.");
      }
    },
    openImageModal: (src, title) => {
      document.getElementById("modal-card").innerHTML = `<div class="stack-sm"><div class="row-between"><strong>${esc(title || "Preview")}</strong><button class="btn btn-sm" onclick="app.closeModal()">Close</button></div><img src="${esc(src)}" alt="${esc(title)}" style="width:100%;height:auto;border-radius:14px;border:1px solid var(--border)"/></div>`;
      document.getElementById("modal-root").classList.remove("hidden");
    },
    closeModal: () => document.getElementById("modal-root").classList.add("hidden")
  };
})();

window.addEventListener("DOMContentLoaded", () => window.app.init());
