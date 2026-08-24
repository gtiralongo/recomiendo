import { apiBase } from "./api.js";

export const firebaseConfig = {
  apiKey: "TU_API_KEY",
  authDomain: "TU_PROYECTO.firebaseapp.com",
  projectId: "TU_PROYECTO",
  storageBucket: "TU_PROYECTO.appspot.com",
  messagingSenderId: "123456789",
  appId: "TU_APP_ID",
};

const TOKEN_KEY = "recomiendo_token";
const USER_KEY = "recomiendo_user";

let fbApp = null;
let fbAuth = null;
let fbModule = null;

export function firebaseConfigured() {
  return !Object.values(firebaseConfig).some((v) => v.includes("TU_"));
}

export async function initAuth() {
  if (!firebaseConfigured()) return;
  const [appMod, authMod] = await Promise.all([
    import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js"),
    import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js"),
  ]);
  fbApp = appMod.initializeApp(firebaseConfig);
  fbModule = authMod;
  fbAuth = authMod.getAuth(fbApp);
}

function localUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || "null");
  } catch {
    return null;
  }
}

let listeners = [];

function notify(user) {
  listeners.forEach((cb) => {
    try {
      cb(user);
    } catch (e) {
      console.error("onAuthStateChanged listener falló:", e);
    }
  });
}

async function localAuthRequest(path, body) {
  const resp = await fetch(`${apiBase()}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = new Error(data.error || "Error de autenticación");
    err.code = data.code || "";
    throw err;
  }
  localStorage.setItem(TOKEN_KEY, data.token);
  localStorage.setItem(USER_KEY, JSON.stringify({ uid: data.uid, email: data.email }));
  const user = localUser();
  notify(user);
  return user;
}

export function authMode() {
  return fbAuth ? "firebase" : "local";
}

export const signUp = (email, pass) =>
  fbAuth
    ? fbModule.createUserWithEmailAndPassword(fbAuth, email, pass)
    : localAuthRequest("/auth/register", { email, password: pass });

export const signIn = (email, pass) =>
  fbAuth
    ? fbModule.signInWithEmailAndPassword(fbAuth, email, pass)
    : localAuthRequest("/auth/login", { email, password: pass });

export function signOut() {
  if (fbAuth) return fbModule.signOut(fbAuth);
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  notify(null);
}

export function getAuthInstance() {
  if (fbAuth) return fbAuth;
  const user = localUser();
  if (!user) return {};
  return {
    currentUser: {
      uid: user.uid,
      email: user.email,
      getIdToken: async () => localStorage.getItem(TOKEN_KEY),
    },
  };
}

export function onAuthStateChanged(_instance, cb) {
  if (fbAuth) return fbModule.onAuthStateChanged(fbAuth, cb);
  listeners.push(cb);
  setTimeout(() => cb(localUser()), 0);
}
