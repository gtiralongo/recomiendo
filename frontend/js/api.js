import { getAuthInstance } from "./auth.js";

const BASE_KEY = "recomiendo_api_base";

export function apiBase() {
  return localStorage.getItem(BASE_KEY) || "http://localhost:5000/api";
}

export function setApiBase(url) {
  localStorage.setItem(BASE_KEY, url.replace(/\/+$/, ""));
}

function clearLocalSession() {
  localStorage.removeItem("recomiendo_token");
  localStorage.removeItem("recomiendo_user");
}

async function request(path, { method = "GET", body, auth = true } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (auth) {
    const token = await getAuthInstance()?.currentUser?.getIdToken();
    if (!token) throw new Error("No hay sesión activa");
    headers.Authorization = `Bearer ${token}`;
  }
  const resp = await fetch(`${apiBase()}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (resp.status === 401) {
    clearLocalSession();
    if (!path.startsWith("/auth/")) {
      alert("Tu sesión expiró. Iniciá sesión de nuevo.");
      location.reload();
      throw new Error("Sesión expirada");
    }
  }
  let data = {};
  try {
    data = await resp.json();
  } catch {}
  if (!resp.ok) throw new Error(data.error || `Error ${resp.status}`);
  return data;
}

export const api = {
  get: (p) => request(p),
  post: (p, body) => request(p, { method: "POST", body }),
  patch: (p, body) => request(p, { method: "PATCH", body }),
  del: (p) => request(p, { method: "DELETE" }),
};
