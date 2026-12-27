import { initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as fbSignOut,
  onAuthStateChanged
} from "firebase/auth";
import {
  getFirestore,
  collection,
  doc,
  query,
  where,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch
} from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

const OperationType = {
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write"
};

function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid || null,
      email: u?.email || null,
      emailVerified: u?.emailVerified || false,
      isAnonymous: u?.isAnonymous || false,
      tenantId: u?.tenantId || null,
      providerInfo: u?.providerData?.map(p => ({ providerId: p.providerId, email: p.email })) || []
    }
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function getStandaloneUrl() {
  const u = new URL(window.location.href);
  if (u.hostname === "127.0.0.1") {
    u.hostname = "localhost";
  }
  return u.toString();
}

// Guard 127.0.0.1 -> localhost so Firebase Auth popup domains match
if (typeof window !== "undefined" && window.location && window.location.hostname === "127.0.0.1") {
  window.location.replace(getStandaloneUrl());
}

function isEmbeddedIframe() {
  try {
    return window.self !== window.top;
  } catch (e) {
    return true;
  }
}

let serverFeatures = { hasGemini: false, hasTelegram: false, geminiModel: "gemini-3.5-flash-lite" };

async function loadServerFeatures() {
  try {
    const res = await fetch("/api/config", { headers: { Accept: "application/json" } });
    if (res.ok) {
      serverFeatures = await res.json();
    }
  } catch (e) {}
  return serverFeatures;
}

async function signInWithGoogle() {
  if (isEmbeddedIframe()) {
    return { ok: false, needsExternalBrowser: true, standaloneUrl: getStandaloneUrl(), code: "embedded-iframe" };
  }
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const cred = await signInWithPopup(auth, provider);
    return { ok: true, user: cred.user };
  } catch (err) {
    const code = err?.code || "";
    if (
      code === "auth/popup-blocked" ||
      code === "auth/popup-closed-by-user" ||
      code === "auth/cancelled-popup-request" ||
      code === "auth/unauthorized-domain"
    ) {
      return {
        ok: false,
        needsExternalBrowser: true,
        standaloneUrl: getStandaloneUrl(),
        code,
        message: err?.message || "Please open Sanjivo in a full browser tab to sign in with Google."
      };
    }
    return {
      ok: false,
      needsExternalBrowser: false,
      code,
      message: err?.message || "Google sign-in failed. Please try again."
    };
  }
}

async function signOut() {
  await fbSignOut(auth);
}

function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

async function getIdToken() {
  if (!auth.currentUser) return null;
  return auth.currentUser.getIdToken();
}

function subscribeAll(uid, handlers, onError) {
  const unsubs = [];

  unsubs.push(
    onSnapshot(
      doc(db, "familySettings", uid),
      snap => handlers.onSettings(snap.exists() ? snap.data() : null),
      err => {
        try { handleFirestoreError(err, OperationType.GET, `familySettings/${uid}`); }
        catch (e) { if (onError) onError(e); }
      }
    )
  );

  const watchCol = (colName, handler) => {
    const q = query(collection(db, colName), where("ownerId", "==", uid));
    unsubs.push(
      onSnapshot(
        q,
        snap => {
          const rows = [];
          snap.forEach(d => rows.push({ ...d.data(), id: d.id }));
          handler(rows);
        },
        err => {
          try { handleFirestoreError(err, OperationType.LIST, colName); }
          catch (e) { if (onError) onError(e); }
        }
      )
    );
  };

  watchCol("members", handlers.onMembers);
  watchCol("prescriptions", handlers.onPrescriptions);
  watchCol("medicines", handlers.onMedicines);
  watchCol("pets", handlers.onPets);
  watchCol("alerts", handlers.onAlerts);

  return () => {
    unsubs.forEach(fn => {
      try { fn(); } catch (e) {}
    });
  };
}

function stripUndefined(obj) {
  if (Array.isArray(obj)) return obj.map(stripUndefined);
  if (obj && typeof obj === "object") {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) out[k] = stripUndefined(v);
    }
    return out;
  }
  return obj;
}

function randomId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  }
  return Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
}

function docIdForUser(uid) {
  return `${uid}_${randomId()}`;
}

async function writeAccountState(uid, stateData) {
  const batch = writeBatch(db);
  const now = Date.now();
  const memberIdMap = {};
  const rxIdMap = {};
  const petIdMap = {};

  (stateData.members || []).forEach(m => {
    const newId = docIdForUser(uid);
    memberIdMap[m.id] = newId;
    const { id: _old, ...rest } = m;
    batch.set(doc(db, "members", newId), stripUndefined({ ...rest, ownerId: uid, updatedAt: now }));
  });

  (stateData.prescriptions || []).forEach(rx => {
    const newId = docIdForUser(uid);
    rxIdMap[rx.id] = newId;
    const { id: _old, ...rest } = rx;
    batch.set(doc(db, "prescriptions", newId), stripUndefined({
      ...rest,
      memberId: memberIdMap[rx.memberId] || rx.memberId,
      ownerId: uid,
      updatedAt: now
    }));
  });

  (stateData.medicines || []).forEach(md => {
    const newId = docIdForUser(uid);
    const { id: _old, ...rest } = md;
    batch.set(doc(db, "medicines", newId), stripUndefined({
      ...rest,
      memberId: memberIdMap[md.memberId] || md.memberId,
      rxId: md.rxId ? (rxIdMap[md.rxId] || null) : null,
      ownerId: uid,
      updatedAt: now
    }));
  });

  (stateData.pets || []).forEach(pt => {
    const newId = docIdForUser(uid);
    petIdMap[pt.id] = newId;
    const { id: _old, ...rest } = pt;
    batch.set(doc(db, "pets", newId), stripUndefined({ ...rest, ownerId: uid, updatedAt: now }));
  });

  batch.set(doc(db, "familySettings", uid), stripUndefined({
    ownerId: uid,
    familyId: stateData.familyId || "fam_01",
    lang: stateData.lang || "en",
    seniorMode: Boolean(stateData.seniorMode),
    theme: stateData.theme || "auto",
    activeMemberId: memberIdMap[stateData.activeMemberId] || Object.values(memberIdMap)[0] || "",
    actingAs: stateData.actingAs || "",
    activePetId: petIdMap[stateData.activePetId] || Object.values(petIdMap)[0] || "",
    updatedAt: now
  }));

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, "writeAccountState");
  }
  return true;
}

async function seedAccountIfEmpty(uid, defaults) {
  const settingsRef = doc(db, "familySettings", uid);
  const snap = await getDoc(settingsRef).catch(err =>
    handleFirestoreError(err, OperationType.GET, `familySettings/${uid}`)
  );
  if (snap.exists()) return false;

  const base = defaults || {};
  try {
    await setDoc(settingsRef, stripUndefined({
      ownerId: uid,
      familyId: base.familyId || "fam_01",
      lang: base.lang || "en",
      seniorMode: Boolean(base.seniorMode),
      theme: base.theme || "auto",
      activeMemberId: "",
      actingAs: "",
      activePetId: "",
      updatedAt: Date.now()
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `familySettings/${uid}`);
  }
  return true;
}

async function saveSettings(uid, state) {
  const path = `familySettings/${uid}`;
  try {
    await setDoc(doc(db, "familySettings", uid), stripUndefined({
      ownerId: uid,
      familyId: state.familyId || "fam_01",
      lang: state.lang || "en",
      seniorMode: Boolean(state.seniorMode),
      theme: state.theme || "auto",
      activeMemberId: state.activeMemberId || "",
      actingAs: state.actingAs || "",
      activePetId: state.activePetId || "",
      updatedAt: Date.now()
    }), { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

async function saveMember(uid, member) {
  const docId = member.id || docIdForUser(uid, "m_" + Date.now());
  const path = `members/${docId}`;
  const { id: _id, ...rest } = member;
  try {
    await setDoc(doc(db, "members", docId), stripUndefined({ ...rest, ownerId: uid, updatedAt: Date.now() }));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return docId;
}

async function savePrescription(uid, rx) {
  const docId = rx.id || docIdForUser(uid, "rx_" + Date.now());
  const path = `prescriptions/${docId}`;
  const { id: _id, ...rest } = rx;
  try {
    await setDoc(doc(db, "prescriptions", docId), stripUndefined({ ...rest, ownerId: uid, updatedAt: Date.now() }));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return docId;
}

async function saveMedicine(uid, med) {
  const docId = med.id || docIdForUser(uid, "med_" + Date.now());
  const path = `medicines/${docId}`;
  const { id: _id, ...rest } = med;
  try {
    await setDoc(doc(db, "medicines", docId), stripUndefined({ ...rest, ownerId: uid, updatedAt: Date.now() }));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return docId;
}

async function savePet(uid, pet) {
  const docId = pet.id || docIdForUser(uid, "pt_" + Date.now());
  const path = `pets/${docId}`;
  const { id: _id, ...rest } = pet;
  try {
    await setDoc(doc(db, "pets", docId), stripUndefined({ ...rest, ownerId: uid, updatedAt: Date.now() }));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return docId;
}

async function deleteAllUserDocs(uid, colNames) {
  const refs = [];
  for (const colName of colNames) {
    const snap = await getDocs(query(collection(db, colName), where("ownerId", "==", uid))).catch(err =>
      handleFirestoreError(err, OperationType.LIST, colName)
    );
    snap.forEach(d => refs.push(d.ref));
  }
  for (let i = 0; i < refs.length; i += 450) {
    const batch = writeBatch(db);
    refs.slice(i, i + 450).forEach(ref => batch.delete(ref));
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, "deleteAllUserDocs");
    }
  }
}

async function replaceAccountData(uid, nextState) {
  await deleteAllUserDocs(uid, ["members", "prescriptions", "medicines", "pets"]);
  await writeAccountState(uid, nextState);
}

async function clearAccountData(uid) {
  await deleteAllUserDocs(uid, ["members", "prescriptions", "medicines", "pets", "alerts"]);
  try {
    await setDoc(doc(db, "familySettings", uid), stripUndefined({
      ownerId: uid,
      familyId: "fam_01",
      lang: "en",
      seniorMode: false,
      theme: "auto",
      activeMemberId: "",
      actingAs: "",
      activePetId: "",
      updatedAt: Date.now()
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `familySettings/${uid}`);
  }
}

async function triggerOcr(mode, imageBase64, mimeType, textContent) {
  try {
    if (!auth.currentUser) {
      return { fallback: true, reason: "Sign in to use smart cloud OCR — using built-in browser reader." };
    }
    const token = await auth.currentUser.getIdToken();
    const res = await fetch("/api/ocr", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ mode, imageBase64, mimeType, textContent })
    });
    if (!res.ok) return { fallback: true, reason: `OCR endpoint returned HTTP ${res.status}` };
    return await res.json();
  } catch (e) {
    return { fallback: true, reason: "Using built-in browser reader." };
  }
}

async function triggerAlert(payload) {
  try {
    if (!auth.currentUser) {
      return { sent: false, preview: true, reason: "Sign in to save & dispatch family alerts." };
    }
    const token = await auth.currentUser.getIdToken();
    const res = await fetch("/api/alert", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    });
    if (!res.ok) return { sent: false, preview: true, reason: `Alert endpoint returned HTTP ${res.status}` };
    return await res.json();
  } catch (e) {
    return { sent: false, preview: true, reason: "Alert service unreachable." };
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
  (state.members || []).forEach(m => {
    (m.bpLogs || []).forEach(b => rows.push([m.name, "bp", b.sys, b.dia, b.ctx, b.note || "", b.src || "manual", new Date(b.ts).toISOString()]));
    (m.sugarLogs || []).forEach(s => rows.push([m.name, "sugar", s.val, "", s.ctx, s.note || "", s.src || "manual", new Date(s.ts).toISOString()]));
  });
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  downloadFile("sanjivo-vitals-export.csv", csv, "text/csv");
}

async function deleteMemberWithRecords(uid, memberId, rxIds, medIds) {
  const ops = [];
  (rxIds || []).forEach(id => ops.push(doc(db, "prescriptions", id)));
  (medIds || []).forEach(id => ops.push(doc(db, "medicines", id)));
  ops.push(doc(db, "members", memberId));
  for (let i = 0; i < ops.length; i += 450) {
    const batch = writeBatch(db);
    ops.slice(i, i + 450).forEach(ref => batch.delete(ref));
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `members/${memberId}`);
    }
  }
}

window.SanjivoCloud = {
  getCurrentUser: () => auth.currentUser,
  getServerFeatures: () => ({ ...serverFeatures }),
  getStandaloneUrl,
  isEmbeddedIframe,
  loadServerFeatures,
  signInWithGoogle,
  signOut,
  onAuthChange,
  getIdToken,
  subscribeAll,
  seedAccountIfEmpty,
  saveSettings,
  saveMember,
  savePrescription,
  saveMedicine,
  savePet,
  deleteMemberWithRecords,
  replaceAccountData,
  clearAccountData,
  docIdForUser,
  triggerOcr,
  triggerAlert,
  downloadFile,
  exportJson,
  exportVitalsCsv,
  deleteDocById: async (colName, id) => {
    try {
      await deleteDoc(doc(db, colName, id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${colName}/${id}`);
    }
  }
};
