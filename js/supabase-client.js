window.SanjivoStore = (function () {
  const STORAGE_KEY = "sanjivo_app_state_v1";
  const AUTH_KEY = "sanjivo_auth_user_v1";
  let config = {
    supabaseUrl: "",
    supabaseAnonKey: "",
    mode: "local",
    functionsAvailable: false,
    hasGemini: false,
    hasTelegram: false,
    hasTelegramChatId: false,
    geminiModel: "gemini-3.5-flash-lite",
    syncState: "local",   // local | connected | synced | error
    lastSyncError: ""
  };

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
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  function getSavedUser() {
    try {
      const raw = localStorage.getItem(AUTH_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function setSavedUser(user) {
    try {
      if (user) localStorage.setItem(AUTH_KEY, JSON.stringify(user));
      else localStorage.removeItem(AUTH_KEY);
    } catch (e) {}
  }

  function formatDisplayName(meta, email) {
    const raw = (meta && (meta.full_name || meta.name)) || (email ? email.split("@")[0].replace(/[._-]/g, " ") : "Family");
    const clean = String(raw).trim();
    return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : "Family";
  }

  function cleanAuthUrl() {
    try {
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, "", window.location.pathname);
      }
    } catch (e) {}
  }

  async function initCloudConfig() {
    try {
      const proto = (window.location && window.location.protocol) || "";
      if (proto === "file:") {
        config.mode = "local";
        config.functionsAvailable = false;
        config.syncState = "local";
        return config;
      }

      const res = await fetch("/.netlify/functions/config", { headers: { Accept: "application/json" } });
      if (!res.ok) {
        config.mode = "local";
        config.functionsAvailable = false;
        config.syncState = "local";
        return config;
      }

      const ctype = res.headers.get("content-type") || "";
      if (!ctype.includes("application/json")) {
        config.mode = "local";
        config.functionsAvailable = false;
        config.syncState = "local";
        return config;
      }

      const data = await res.json();
      config.functionsAvailable = true;
      config.hasGemini = Boolean(data && data.hasGemini);
      config.hasTelegram = Boolean(data && data.hasTelegram);
      config.hasTelegramChatId = Boolean(data && data.hasTelegramChatId);
      config.geminiModel = (data && data.geminiModel) || config.geminiModel;

      if (data && data.supabaseUrl && data.supabaseAnonKey) {
        config.supabaseUrl = String(data.supabaseUrl).trim().replace(/\/+$/, "");
        config.supabaseAnonKey = String(data.supabaseAnonKey).trim();
        config.mode = "supabase";
        config.syncState = "connected";
        config.lastSyncError = "";
      } else {
        config.mode = "local";
        config.syncState = "local";
      }
    } catch (e) {
      config.mode = "local";
      config.functionsAvailable = false;
      config.syncState = "local";
    }
    return config;
  }

  async function fetchSupabaseUser(accessToken) {
    const res = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: config.supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`
      }
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      throw new Error((err && (err.msg || err.error_description || err.message)) || `HTTP ${res.status}`);
    }
    return res.json();
  }

  async function refreshSessionIfNeeded() {
    const user = getSavedUser();
    if (!user || !user.refreshToken || config.mode !== "supabase") return user;
    if (user.expiresAt && Date.now() < user.expiresAt - 60000) return user;
    try {
      const res = await fetch(`${config.supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: config.supabaseAnonKey
        },
        body: JSON.stringify({ refresh_token: user.refreshToken })
      });
      if (!res.ok) return user;
      const data = await res.json();
      if (data && data.access_token) {
        const updated = {
          ...user,
          accessToken: data.access_token,
          refreshToken: data.refresh_token || user.refreshToken,
          expiresAt: Date.now() + ((Number(data.expires_in) || 3600) * 1000)
        };
        setSavedUser(updated);
        return updated;
      }
    } catch (e) {}
    return user;
  }

  async function getAuthBearer() {
    const user = await refreshSessionIfNeeded();
    return (user && user.accessToken) ? user.accessToken : config.supabaseAnonKey;
  }

  async function handleAuthCallback() {
    const hashRaw = (window.location.hash || "").replace(/^#/, "");
    const searchRaw = (window.location.search || "").replace(/^\?/, "");
    const hash = new URLSearchParams(hashRaw);
    const query = new URLSearchParams(searchRaw);

    const errMsg = hash.get("error_description") || query.get("error_description") || hash.get("error") || query.get("error");
    if (errMsg) {
      cleanAuthUrl();
      return { handled: true, error: errMsg.replace(/\+/g, " ") };
    }

    const accessToken = hash.get("access_token");
    if (accessToken) {
      const refreshToken = hash.get("refresh_token") || "";
      const expiresIn = Number(hash.get("expires_in")) || 3600;
      const tokenType = hash.get("type") || "oauth";
      cleanAuthUrl();

      if (config.mode !== "supabase") {
        return { handled: true, error: "Supabase env vars are missing in Netlify, so sign-in could not be completed." };
      }

      try {
        const supaUser = await fetchSupabaseUser(accessToken);
        const providerRaw = supaUser?.app_metadata?.provider || (tokenType === "magiclink" ? "Email Link" : "Supabase");
        const provider = providerRaw === "google" ? "Google (Supabase)" : providerRaw === "email" ? "Email Link (Supabase)" : providerRaw;
        const user = {
          id: supaUser.id || "",
          email: supaUser.email || "",
          name: formatDisplayName(supaUser.user_metadata, supaUser.email),
          provider,
          accessToken,
          refreshToken,
          expiresAt: Date.now() + expiresIn * 1000
        };
        setSavedUser(user);
        return { handled: true, user };
      } catch (e) {
        return { handled: true, error: "Could not verify sign-in session: " + e.message };
      }
    }

    if (query.get("code")) {
      cleanAuthUrl();
      return {
        handled: true,
        error: "Supabase returned a PKCE code, which needs implicit flow for static sites. In Supabase Auth settings or email link, sign in with Google or try Email Link again."
      };
    }

    return { handled: false };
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
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        return {
          sent: false,
          localDemo: false,
          error: (err && (err.msg || err.error_description || err.message)) || `Supabase Auth returned HTTP ${res.status}`
        };
      }
      return { sent: true, localDemo: false };
    } catch (e) {
      return { sent: false, localDemo: false, error: "Could not reach Supabase Auth endpoint." };
    }
  }

  async function signOut() {
    const user = getSavedUser();
    if (config.mode === "supabase" && user && user.accessToken) {
      try {
        await fetch(`${config.supabaseUrl}/auth/v1/logout`, {
          method: "POST",
          headers: {
            apikey: config.supabaseAnonKey,
            Authorization: `Bearer ${user.accessToken}`
          }
        });
      } catch (e) {}
    }
    setSavedUser(null);
  }

  async function testSupabaseConnection() {
    if (config.mode !== "supabase") {
      config.syncState = "local";
      config.lastSyncError = "SUPABASE_URL or SUPABASE_ANON_KEY is not set in Netlify.";
      return { ok: false, reason: config.lastSyncError };
    }
    try {
      const bearer = await getAuthBearer();
      const res = await fetch(`${config.supabaseUrl}/rest/v1/family_members?select=member_id&limit=1`, {
        headers: {
          apikey: config.supabaseAnonKey,
          Authorization: `Bearer ${bearer}`
        }
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        const msg = (err && (err.message || err.hint || err.details)) || `HTTP ${res.status}`;
        const hint = res.status === 404
          ? " — Run supabase/schema.sql inside Supabase SQL Editor first."
          : res.status === 401 || res.status === 403
            ? " — Check SUPABASE_ANON_KEY and RLS policies."
            : "";
        config.syncState = "error";
        config.lastSyncError = msg + hint;
        return { ok: false, reason: config.lastSyncError };
      }
      const rows = await res.json().catch(() => []);
      config.syncState = "synced";
      config.lastSyncError = "";
      return { ok: true, rowCount: Array.isArray(rows) ? rows.length : 0 };
    } catch (e) {
      config.syncState = "error";
      config.lastSyncError = "Could not reach Supabase REST API. Check SUPABASE_URL.";
      return { ok: false, reason: config.lastSyncError };
    }
  }

  async function pushMemberSnapshot(member, familyId) {
    if (config.mode !== "supabase") return { synced: false };
    try {
      const bearer = await getAuthBearer();
      const res = await fetch(`${config.supabaseUrl}/rest/v1/family_members?on_conflict=member_id`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: config.supabaseAnonKey,
          Authorization: `Bearer ${bearer}`,
          Prefer: "resolution=merge-duplicates"
        },
        body: JSON.stringify({
          member_id: member.id,
          family_id: familyId || "fam_01",
          name: member.name,
          role: member.role || "Wellness",
          phone: member.phone || "",
          height_cm: member.heightCm || null,
          water_goal: member.goals.water,
          steps_goal: member.goals.steps,
          bp_high_sys: member.goals.bpSys,
          bp_high_dia: member.goals.bpDia,
          fasting_sugar_high: member.goals.fastingSugar,
          post_meal_sugar_high: member.goals.postMealSugar,
          share_vitals: Boolean(member.shareVitals),
          hide_mood_notes: Boolean(member.hideMoodNotes),
          updated_at: new Date().toISOString()
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        config.syncState = "error";
        config.lastSyncError = (err && (err.message || err.hint)) || `Supabase HTTP ${res.status}`;
        return { synced: false, error: config.lastSyncError };
      }
      config.syncState = "synced";
      config.lastSyncError = "";
      return { synced: true };
    } catch (e) {
      config.syncState = "error";
      config.lastSyncError = "Supabase network sync failed.";
      return { synced: false, error: config.lastSyncError };
    }
  }

  function normalizeSource(src) {
    if (src === "csv") return "csv_import";
    if (src === "device_ocr") return "device_ocr";
    return "manual";
  }

  async function triggerOcr(mode, imageBase64, mimeType, textContent) {
    try {
      if (!config.functionsAvailable) {
        return { fallback: true, reason: "Local preview mode — using free browser reader." };
      }
      if (imageBase64 && String(imageBase64).length > 5200000) {
        return { fallback: true, reason: "Image is large (>3.8 MB) — using free browser reader." };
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
      if (!config.functionsAvailable) {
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
    getConfig: () => ({ ...config }),
    normalizeSource,
    loadLocal,
    saveLocal,
    getSavedUser,
    setSavedUser,
    initCloudConfig,
    handleAuthCallback,
    getGoogleOAuthUrl,
    sendMagicLink,
    signOut,
    testSupabaseConnection,
    pushMemberSnapshot,
    triggerOcr,
    triggerTelegramAlert,
    downloadFile,
    exportJson,
    exportVitalsCsv
  };
})();
