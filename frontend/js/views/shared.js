import { api } from "../api.js";
import { esc, posterHtml, badges } from "../ui.js";

function openItemPreview(item) {
  import("../ui.js").then(({ openModal }) => {
    const modal = openModal(`
      <div class="detail-hero">
        <div>${posterHtml(item, "detail-poster")}</div>
        <div class="detail-info">
          <h2>${esc(item.title)}</h2>
          <div class="meta-row">${badges(item)}</div>
          ${item.description ? `<p style="color:var(--muted);font-size:.93rem;line-height:1.5">${esc(item.description)}</p>` : ""}
          <div style="margin-top:.8rem">${kvRowsShared(item)}</div>
          <div class="modal-footer" style="padding-left:0">
            <button class="btn" data-close>Cerrar</button>
          </div>
        </div>
      </div>`);
    modal.querySelector("[data-close]").addEventListener("click", () => modal.closest(".modal-overlay").remove());
  });
}

function kvRowsShared(item) {
  let html = "";
  for (const [key, label] of [
    ["genre", "Género"], ["year", "Año"], ["director", "Director"], ["cast", "Reparto"],
    ["seasons", "Temporadas"], ["episodes", "Episodios"], ["duration_min", "Duración"],
    ["where_to_watch", "Dónde verlo"], ["event_date", "Fecha"],
    ["venue", "Lugar"], ["city", "Ciudad"], ["author", "Autor"], ["pages", "Páginas"],
  ]) {
    if (item[key]) html += `<div class="kv"><b>${label}:</b>${esc(item[key])}</div>`;
  }
  if (item.ticket_url)
    html += `<div class="kv"><b>Entradas:</b><a href="${esc(item.ticket_url)}" target="_blank" rel="noopener">Comprar ↗</a></div>`;
  return html;
}

export async function renderPublicProfile(_m, app, username) {
  app.innerHTML = `<div class="container">${spinnerHtml()}</div>`;
  try {
    const { profile, items } = await api.get(`/u/${encodeURIComponent(username)}`);
    app.innerHTML = `
      <div class="container">
        <div class="page-head">
          <div style="display:flex;align-items:center;gap:1rem">
            <div class="avatar" style="width:56px;height:56px;font-size:1.4rem">${esc((profile.username || "?")[0].toUpperCase())}</div>
            <div>
              <h1>@${esc(profile.username)}</h1>
              <p class="subtitle">${esc(profile.bio || "")}</p>
              ${!profile.is_public ? `<p class="subtitle" style="color:var(--yellow)">Este perfil es privado: solo se ven items marcados como públicos.</p>` : ""}
            </div>
          </div>
        </div>
        ${
          items.length
            ? `<div class="grid">
                 ${items
                   .map(
                     (it) => `
                   <div class="card" data-id="${it.id}">
                     ${posterHtml(it)}
                     <div class="card-body">
                       <div class="card-title">${esc(it.title)}</div>
                       ${badges(it)}
                     </div>
                   </div>`
                   )
                   .join("")}
               </div>`
            : `<div class="empty">@${esc(profile.username)} todavía no tiene items públicos.</div>`
        }
      </div>`;
    app.querySelectorAll("[data-id]").forEach((el) =>
      el.addEventListener("click", () => {
        const item = items.find((i) => i.id === el.dataset.id);
        openItemPreview(item);
      })
    );
  } catch (e) {
    app.innerHTML = `<div class="container"><div class="empty">${esc(e.message)}</div></div>`;
  }
}

export async function renderSharedLink(_m, app, token) {
  app.innerHTML = `<div class="container">${spinnerHtml()}</div>`;
  try {
    const { item, shared_by } = await api.get(`/s/${token}`);
    app.innerHTML = `
      <div class="container" style="max-width:760px">
        <p class="subtitle" style="margin-bottom:.9rem">
          📨 <a href="#/u/${encodeURIComponent(shared_by)}"><b>@${esc(shared_by)}</b></a> te recomienda:
        </p>
        <div class="card" style="cursor:default;padding:1.25rem;display:flex;gap:1.25rem;flex-wrap:wrap">
          <div>${posterHtml(item, "detail-poster")}</div>
          <div class="detail-info">
            <h2>${esc(item.title)}</h2>
            <div class="meta-row">${badges(item)}</div>
            ${item.description ? `<p style="color:var(--muted);font-size:.93rem;line-height:1.5">${esc(item.description)}</p>` : ""}
            <div style="margin-top:.8rem">${kvRowsShared(item)}</div>
          </div>
        </div>
        <p class="subtitle" style="margin-top:1.1rem">¿Querés guardar tus propias recomendaciones?
          <a href="#/dashboard"><b>Creá tu lista en Recomiendo</b></a></p>
      </div>`;
  } catch (e) {
    app.innerHTML = `<div class="container"><div class="empty">${esc(e.message)}</div></div>`;
  }
}

function spinnerHtml() {
  return `<div class="spinner"></div>`;
}
