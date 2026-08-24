import { firebaseConfigured, signIn, signUp } from "../auth.js";
import { esc } from "../ui.js";

export function renderLogin(_m, app) {
  const ui = {
    signin: {
      submit: "Iniciar sesión",
      switchText: "¿No tenés cuenta?",
      switchLink: "Crear una",
    },
    signup: {
      submit: "Crear cuenta",
      switchText: "¿Ya tenés cuenta?",
      switchLink: "Iniciar sesión",
    },
  };

  function draw(mode) {
    const localNotice = !firebaseConfigured()
      ? `<div class="config-banner" style="margin-bottom:1rem">🧪 <b>Modo local</b> (sin Firebase):
         las cuentas y datos se guardan en SQLite en tu máquina.
         Configurá <code>frontend/js/auth.js</code> para usar Firebase más tarde.</div>`
      : "";
    app.innerHTML = `
      <div class="auth-wrap">
        <div class="auth-card">
          <span class="brand">Re<span>comiendo</span></span>
          <p class="auth-sub">Guardá y compartí películas, series, libros y eventos</p>
          ${localNotice}
          <form id="auth-form">
            <label>Email</label>
            <input type="email" id="a-email" required autocomplete="email" placeholder="tu@email.com" />
            <label>Contraseña</label>
            <input type="password" id="a-pass" required minlength="6" autocomplete="current-password" placeholder="Mínimo 6 caracteres" />
            <div class="form-error" id="a-error"></div>
            <button class="btn primary" style="width:100%;justify-content:center;margin-top:.5rem" type="submit">
              ${ui[mode].submit}
            </button>
          </form>
          <p class="auth-switch">${ui[mode].switchText}
            <a href="#" id="a-mode">${ui[mode].switchLink}</a></p>
        </div>
      </div>`;

    app.querySelector("#a-mode").addEventListener("click", (e) => {
      e.preventDefault();
      draw(mode === "signin" ? "signup" : "signin");
    });

    app.querySelector("#auth-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errorEl = app.querySelector("#a-error");
      errorEl.textContent = "";
      const email = app.querySelector("#a-email").value.trim();
      const pass = app.querySelector("#a-pass").value;
      try {
        if (mode === "signup") await signUp(email, pass);
        else await signIn(email, pass);
      } catch (err) {
        errorEl.textContent = friendlyAuthError(err);
      }
    });
  }

  draw("signin");
}

function friendlyAuthError(err) {
  const code = err?.code || "";
  if (code.includes("email-already-in-use")) return "Ese email ya está registrado.";
  if (code.includes("invalid-email")) return "El email no es válido.";
  if (code.includes("weak-password")) return "La contraseña es demasiado corta.";
  if (code.includes("invalid-credential") || code.includes("wrong-password"))
    return "Email o contraseña incorrectos.";
  if (code.includes("too-many-requests")) return "Demasiados intentos. Probá más tarde.";
  if (code.includes("network")) return "Error de red. ¿Está corriendo el backend?";
  return esc(err.message || "Error desconocido");
}
