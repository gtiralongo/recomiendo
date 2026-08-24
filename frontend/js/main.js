import {
  getAuthInstance,
  initAuth,
  onAuthStateChanged,
  signOut,
} from "./auth.js";
import { api } from "./api.js";
import { esc, toast, closeModal } from "./ui.js";
import { renderLogin } from "./views/login.js";
import { renderDashboard } from "./views/items.js";
import { renderExplore } from "./views/explore.js";
import { renderFriends, renderInbox } from "./views/social.js";
import { renderPublicProfile, renderSharedLink } from "./views/shared.js";

export const state = { user: null, profile: null, email: null };

function showFatal(message) {
  const app = document.getElementById("app");
  if (app) {
    app.innerHTML = `<div class="container"><div class="config-banner">
      Ocurrió un error al iniciar la app: <b>${esc(message)}</b><br/>
      Abrí la consola del navegador (F12) para más detalle.</div></div>`;
  }
}

window.addEventListener("error", (e) => showFatal(e.message));
window.addEventListener("unhandledrejection", (e) =>
  showFatal(e.reason?.message || String(e.reason))
);

export async function loadProfile() {
  const data = await api.get("/users/me");
  state.profile = data.profile;
  state.email = data.email;
  return data;
}

export function navigate(hash) {
  location.hash = hash;
}

function navbar() {
  const nav = document.getElementById("navbar");
  if (!state.user) {
    nav.classList.add("hidden");
    return;
  }
  nav.classList.remove("hidden");
  const current = (location.hash || "#/dashboard").split("?")[0];
  const link = (href, label, badge) =>
    `<a class="nav-link ${current.startsWith(href) ? "active" : ""}" href="${href}">${label}${badge || ""}</a>`;
  nav.innerHTML = `
    <a class="brand" href="#/dashboard">Re<span>comiendo</span></a>
    <nav>
      ${link("#/dashboard", "Mi lista")}
      ${link("#/explore", "Explorar")}
      ${link("#/friends", "Amigos")}
      ${link("#/inbox", "Recibidos", '<span class="nav-badge" id="inbox-count"></span>')}
    </nav>
    <div class="nav-spacer"></div>
    <span class="nav-user">${esc(state.profile?.username || state.email || "")}</span>
    <button class="btn small" id="btn-profile">Perfil</button>
    <button class="btn small" id="btn-api">API</button>
    <button class="btn small" id="btn-logout">Salir</button>`;
  nav.querySelector("#btn-logout").addEventListener("click", () => signOut());
  nav.querySelector("#btn-profile").addEventListener("click", openProfileModal);
  nav.querySelector("#btn-api").addEventListener("click", () => {
    import("./api.js").then(({ apiBase, setApiBase }) => {
      const val = prompt("URL base de la API:", apiBase());
      if (val) {
        setApiBase(val);
        toast("URL de API actualizada", "success");
        route();
      }
    });
  });
  updateInboxCount();
}

export async function updateInboxCount() {
  try {
    const { items } = await api.get("/inbox");
    const el = document.getElementById("inbox-count");
    if (el) el.textContent = items.length > 0 ? items.length : "";
  } catch {}
}

function openProfileModal() {
  const p = state.profile || {};
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal">
      <h2>Mi perfil</h2>
      <label>Username</label>
      <input id="pf-username" maxlength="24" value="${esc(p.username || "")}" placeholder="ej: juan_perez" />
      <label>Bio</label>
      <textarea id="pf-bio" maxlength="200" placeholder="Contá algo sobre vos…">${esc(p.bio || "")}</textarea>
      <div class="checkbox-row">
        <input type="checkbox" id="pf-public" ${p.is_public ? "checked" : ""} />
        <label for="pf-public">Perfil público (otros pueden ver mis items públicos en /u/mi-username)</label>
      </div>
      <div class="form-error" id="pf-error"></div>
      <div class="modal-footer">
        <button class="btn" id="pf-cancel">Cancelar</button>
        <button class="btn primary" id="pf-save">Guardar</button>
      </div>
    </div>`;
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) overlay.remove();
  });
  document.getElementById("modal-root").appendChild(overlay);
  const modal = overlay.querySelector(".modal");
  modal.querySelector("#pf-cancel").addEventListener("click", () => closeModal());
  modal.querySelector("#pf-save").addEventListener("click", async () => {
    try {
      const body = {
        username: modal.querySelector("#pf-username").value,
        bio: modal.querySelector("#pf-bio").value,
        is_public: modal.querySelector("#pf-public").checked,
      };
      const res = await api.post("/users/me", body);
      state.profile = res.profile;
      toast("Perfil guardado", "success");
      closeModal();
      route();
    } catch (e) {
      modal.querySelector("#pf-error").textContent = e.message;
    }
  });
}

const routes = [
  { re: /^#\/login$/, fn: renderLogin, public: true },
  { re: /^#\/dashboard/, fn: renderDashboard },
  { re: /^#\/explore/, fn: renderExplore },
  { re: /^#\/friends$/, fn: renderFriends },
  { re: /^#\/inbox$/, fn: renderInbox },
  { re: /^#\/u\/([^/?]+)/, fn: (m, el, username) => renderPublicProfile(m, el, decodeURIComponent(username)), public: true },
  { re: /^#\/s\/([^/?]+)/, fn: (m, el, token) => renderSharedLink(m, el, token), public: true },
];

async function route() {
  const app = document.getElementById("app");
  const hash = location.hash || "#/dashboard";
  for (const r of routes) {
    const m = hash.match(r.re);
    if (m && r.public && !state.user) {
      document.getElementById("navbar").classList.add("hidden");
      r.fn(m, app);
      return;
    }
  }
  if (!state.user) {
    document.getElementById("navbar").classList.add("hidden");
    renderLogin(null, app);
    return;
  }
  navbar();
  for (const r of routes) {
    const m = hash.match(r.re);
    if (m) {
      r.fn(m, app);
      return;
    }
  }
  navigate("#/dashboard");
}

initAuth()
  .catch((e) => showFatal("No se pudo inicializar la autenticación: " + e.message))
  .then(() => {
    onAuthStateChanged(getAuthInstance(), async (user) => {
      state.user = user;
      if (user) {
        try {
          await loadProfile();
          if (!state.profile && (!location.hash || location.hash.startsWith("#/dashboard"))) {
            navigate("#/dashboard");
            route();
            openProfileModal();
            return;
          }
        } catch (e) {
          toast("No se pudo contactar al backend: " + e.message, "error");
        }
      } else {
        state.profile = null;
      }
      route();
    });
    window.addEventListener("hashchange", route);
    route();
  });
