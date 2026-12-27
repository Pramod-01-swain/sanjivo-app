window.SanjivoStore = (function () {
  const STORAGE_KEY = "sanjivo_app_state_v1";
  const AUTH_KEY = "sanjivo_auth_user_v1";
  let config = { supabaseUrl: "", supabaseAnonKey: "", mode: "local" };

  function loadLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.members) && Array.isArray(parsed.pets)) {
          return parsed;
        }
      }
    } catch (e) {}
    const seed = window.createSeedState();
    saveLocal(seed);
    return seed;
  }

  function saveLocal(state) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function getSavedUser() {
    try {
      const raw = localStorage.getItem(AUTH_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function setSavedUser(user) {
    try {
      if (user) localStorage.setItem(AUTH_KEY, JSON.stringify(user));
      else localStorage.removeItem(AUTH_KEY);
    } catch (e) {}
  }

  async function initCloudConfig() {
    try {
      const host = (window.location && window.location.hostname) || "";
      const proto = (window.location && window.location.protocol) || "";
      if (proto === "file:" || host === "localhost" || host === "127.0.0.1") {
        config.mode = "local";
        return config;
      }
      const res = await fetch("/.netlify/functions/config", { headers: { Accept: "application/json" } });
      if (!res.ok) return config;
      const data = await res.json();
      if (data && data.supabaseUrl && data.supabaseAnonKey) {
        config = { supabaseUrl: data.supabaseUrl.replace(/\/$/, ""), supabaseAnonKey: data.supabaseAnonKey, mode: "supabase" };
      }
    } catch (e) {
      config.mode = "local";
    }
    return config;
  }

  function getGoogleOAuthUrl() {
    if (config.mode !== "supabase") return null;
    const redirectTo = encodeURIComponent(window.location.origin + "/");
    return `${config.supabaseUrl}/auth/v1/authorize?provider=google&redirect_to=${redirectTo}`;
  }

  async function sendMagicLink(email) {
    if (config.mode !== "supabase") {
      return { sent: false, localDemo: true };
    }
    try {
      const res = await fetch(`${config.supabaseUrl}/auth/v1/otp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: config.supabaseAnonKey
        },
        body: JSON.stringify({
          email,
          create_user: true,
          options: { emailRedirectTo: window.location.origin + "/" }
        })
      });
      return { sent: res.ok, localDemo: false };
    } catch (e) {
      return { sent: false, localDemo: false };
    }
  }

  async function pushMemberSnapshot(member) {
    if (config.mode !== "supabase") return { synced: false };
    try {
      const res = await fetch(`${config.supabaseUrl}/rest/v1/family_members`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: config.supabaseAnonKey,
          Authorization: `Bearer ${config.supabaseAnonKey}`,
          Prefer: "resolution=merge-duplicates"
        },
        body: JSON.stringify({
          member_id: member.id,
          family_id: "fam_01",
          name: member.name,
          water_goal: member.goals.water,
          bp_high_sys: member.goals.bpSys,
          share_vitals: member.shareVitals,
          hide_mood_notes: member.hideMoodNotes
        })
      });
      return { synced: res.ok };
    } catch (e) {
      return { synced: false };
    }
  }

  async function triggerOcr(mode, imageBase64, mimeType, textContent) {
    try {
      const host = (window.location && window.location.hostname) || "";
      const proto = (window.location && window.location.protocol) || "";
      if (proto === "file:" || host === "localhost" || host === "127.0.0.1") {
        return { fallback: true, reason: "Local preview mode — using free browser reader." };
      }
      const res = await fetch("/.netlify/functions/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, imageBase64, mimeType, textContent })
      });
      if (!res.ok) return { fallback: true, reason: `OCR endpoint returned HTTP ${res.status}` };
      return await res.json();
    } catch (e) {
      return { fallback: true, reason: "OCR endpoint unreachable — using free browser reader." };
    }
  }

  async function triggerTelegramAlert(payload) {
    try {
      const host = (window.location && window.location.hostname) || "";
      const proto = (window.location && window.location.protocol) || "";
      if (proto === "file:" || host === "localhost" || host === "127.0.0.1") {
        return { sent: false, preview: true, reason: "Local preview mode — live Telegram runs on Netlify." };
      }
      const res = await fetch("/.netlify/functions/alert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) return { sent: false, preview: true, reason: `Alert endpoint returned HTTP ${res.status}` };
      return await res.json();
    } catch (e) {
      return { sent: false, preview: true, reason: "Alert endpoint unreachable." };
    }
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportJson(state) {
    downloadFile("sanjivo-family-backup.json", JSON.stringify(state, null, 2), "application/json");
  }

  function exportVitalsCsv(state) {
    const rows = [["member", "type", "val_1", "val_2", "context", "note", "source", "timestamp"]];
    state.members.forEach(m => {
      m.bpLogs.forEach(b => rows.push([m.name, "bp", b.sys, b.dia, b.ctx, b.note || "", b.src || "manual", new Date(b.ts).toISOString()]));
      m.sugarLogs.forEach(s => rows.push([m.name, "sugar", s.val, "", s.ctx, s.note || "", s.src || "manual", new Date(s.ts).toISOString()]));
    });
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    downloadFile("sanjivo-vitals-export.csv", csv, "text/csv");
  }

  return {
    getMode: () => config.mode,
    loadLocal,
    saveLocal,
    getSavedUser,
    setSavedUser,
    initCloudConfig,
    getGoogleOAuthUrl,
    sendMagicLink,
    pushMemberSnapshot,
    triggerOcr,
    triggerTelegramAlert,
    downloadFile,
    exportJson,
    exportVitalsCsv
  };
})();
