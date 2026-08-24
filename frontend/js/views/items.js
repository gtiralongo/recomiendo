import { api } from "../api.js";
import {
  TYPE_LABELS,
  STATUS_LABELS,
  esc,
  toast,
  openModal,
  closeModal,
  confirmModal,
  posterHtml,
  badges,
  spinner,
  renderFriendTypeahead,
} from "../ui.js";
import { state } from "../main.js";

let filters = { q: "", status: "", favorite: false, tab: "all" };

export function renderDashboard(_m, app) {
  app.innerHTML = `
    <div class="container">
      <div class="page-head">
        <div>
          <h1>Mi lista</h1>
          <p class="subtitle">Hola ${esc(state.profile?.username || "")}, estas son tus recomendaciones</p>
        </div>
        <button class="btn primary" id="btn-add">+ Agregar</button>
      </div>
      <div class="tabs" id="tabs"></div>
      <div class="toolbar">
        <input type="search" id="f-q" placeholder="Buscar por título…" value="${esc(filters.q)}" />
        <select id="f-status">
          <option value="">Todos los estados</option>
          <option value="pending">Por ver</option>
          <option value="watching">Viendo</option>
          <option value="done">Visto</option>
        </select>
        <label class="checkbox-row" style="margin:0"><input type="checkbox" id="f-fav" ${filters.favorite ? "checked" : ""}/> ⭐ Favoritos</label>
      </div>
      <div id="grid-wrap">${spinner()}</div>
    </div>`;

  drawTabs();
  const sel = app.querySelector("#f-status");
  sel.value = filters.status;
  sel.addEventListener("change", () => {
    filters.status = sel.value;
    loadGrid();
  });
  app.querySelector("#f-fav").addEventListener("change", (e) => {
    filters.favorite = e.target.checked;
    loadGrid();
  });
  app.querySelector("#f-q").addEventListener("input", (e) => {
    filters.q = e.target.value;
    loadGrid();
  });
  app.querySelector("#btn-add").addEventListener("click", () => formModal());
  loadGrid();
}

function drawTabs() {
  const tabs = [
    ["all", "Todos"],
    ["movie", "🎬 Películas"],
    ["series", "📺 Series"],
    ["book", "📚 Libros"],
    ["event", "🎭 Eventos"],
  ];
  const wrap = document.getElementById("tabs");
  wrap.innerHTML = tabs
    .map(
      ([id, label]) =>
        `<button class="tab ${filters.tab === id ? "active" : ""}" data-tab="${id}">${label}</button>`
    )
    .join("");
  wrap.querySelectorAll(".tab").forEach((b) =>
    b.addEventListener("click", () => {
      filters.tab = b.dataset.tab;
      drawTabs();
      loadGrid();
    })
  );
}

async function loadGrid() {
  const wrap = document.getElementById("grid-wrap");
  if (!wrap) return;
  try {
    const { items } = await api.get("/items");
    let list = items;
    if (filters.tab !== "all") list = list.filter((i) => i.type === filters.tab);
    if (filters.status) list = list.filter((i) => i.status === filters.status);
    if (filters.favorite) list = list.filter((i) => i.favorite);
    const q = filters.q.trim().toLowerCase();
    if (q) list = list.filter((i) => (i.title || "").toLowerCase().includes(q));

    wrap.innerHTML = list.length
      ? `<div class="grid">${list.map(cardHtml).join("")}</div>`
      : `<div class="empty">Todavía no hay nada acá.<br/><br/>
         Usá <b>+ Agregar</b> para cargar manualmente o la pestaña
         <a href="#/explore"><b>Explorar</b></a> para buscar en TMDB y Ticketmaster.</div>`;
    wrap.querySelectorAll("[data-id]").forEach((el) =>
      el.addEventListener("click", async () => {
        const { item } = await api.get(`/items/${el.dataset.id}`);
        detailModal(item);
      })
    );
  } catch (e) {
    wrap.innerHTML = `<div class="empty">Error cargando: ${esc(e.message)}</div>`;
  }
}

function cardHtml(item) {
  return `
    <div class="card" data-id="${item.id}">
      ${posterHtml(item)}
      <div class="card-body">
        <div class="card-title">${esc(item.title)}</div>
        ${badges(item)}
      </div>
    </div>`;
}

function typeFields(item = {}) {
  const t = item.type;
  if (t === "movie")
    return `
      <div class="field-grid">
        <div><label>Director</label><input id="i-director" value="${esc(item.director || "")}"/></div>
        <div><label>Reparto (separado por comas)</label><input id="i-cast" value="${esc(item.cast || "")}"/></div>
        <div><label>Duración (minutos)</label><input id="i-duration_min" type="number" min="0" value="${esc(item.duration_min ?? "")}"/></div>
        <div><label>Dónde se puede ver</label><input id="i-where_to_watch" value="${esc(item.where_to_watch || "")}" placeholder="Netflix, Disney+…"/></div>
      </div>`;
  if (t === "series")
    return `
      <div class="field-grid">
        <div><label>Temporadas</label><input id="i-seasons" type="number" min="0" value="${esc(item.seasons ?? "")}"/></div>
        <div><label>Episodios</label><input id="i-episodes" type="number" min="0" value="${esc(item.episodes ?? "")}"/></div>
        <div><label>Duración por episodio (min)</label><input id="i-duration_min" type="number" min="0" value="${esc(item.duration_min ?? "")}"/></div>
        <div><label>Dónde se puede ver</label><input id="i-where_to_watch" value="${esc(item.where_to_watch || "")}" placeholder="Netflix, HBO Max…"/></div>
      </div>`;
  if (t === "event")
    return `
      <div class="field-grid">
        <div><label>Fecha del evento</label><input id="i-event_date" type="date" value="${esc(item.event_date || "")}"/></div>
        <div><label>Ciudad</label><input id="i-city" value="${esc(item.city || "")}"/></div>
        <div><label>Lugar / Teatro</label><input id="i-venue" value="${esc(item.venue || "")}"/></div>
        <div><label>URL de entradas</label><input id="i-ticket_url" value="${esc(item.ticket_url || "")}" placeholder="https://…"/></div>
      </div>`;
  if (t === "book")
    return `
      <div class="field-grid">
        <div><label>Autor</label><input id="i-author" value="${esc(item.author || "")}"/></div>
        <div><label>Cantidad de páginas</label><input id="i-pages" type="number" min="0" value="${esc(item.pages ?? "")}"/></div>
      </div>`;
  return "";
}

export function formModal(existing = null, prefill = null, onSaved = null) {
  const item = existing || prefill || {};
  const isNew = !existing;
  const typeLocked = !isNew;
  const modal = openModal(`
    <h2>${isNew ? "Agregar a mi lista" : `Editar: ${esc(item.title)}`}</h2>
    ${
      isNew
        ? `<label>Tipo</label>
           <select id="i-type">
             <option value="movie">🎬 Película</option>
             <option value="series">📺 Serie</option>
             <option value="book">📚 Libro</option>
             <option value="event">🎭 Evento / Obra</option>
           </select>`
        : ""
    }
    <label>Título *</label>
    <input id="i-title" required maxlength="200" value="${esc(item.title || "")}"/>
    <label>Descripción</label>
    <textarea id="i-description" maxlength="1000" placeholder="Sinopsis, por qué lo recomendás…">${esc(item.description || "")}</textarea>
    <div class="field-grid">
      <div><label>Género</label><input id="i-genre" value="${esc(item.genre || "")}"/></div>
      <div><label>Año</label><input id="i-year" type="number" min="1800" max="2100" value="${esc(item.year ?? "")}"/></div>
      <div><label>Estado</label>
        <select id="i-status">
          <option value="pending">Por ver</option>
          <option value="watching">Viendo</option>
          <option value="done">Visto</option>
        </select></div>
      <div><label>Puntuación (0–10)</label><input id="i-rating" type="number" min="0" max="10" step="0.1" value="${esc(item.rating ?? "")}"/></div>
    </div>
    <label>URL del póster</label>
    <input id="i-poster_url" value="${esc(item.poster_url || "")}" placeholder="https://…"/>
    <div id="i-type-fields">${typeFields({ ...item, type: item.type || "movie" })}</div>
    <div class="checkbox-row">
      <input type="checkbox" id="i-favorite" ${item.favorite ? "checked" : ""}/>
      <label for="i-favorite">⭐ Marcar como favorito</label>
    </div>
    <div class="form-error" id="i-error"></div>
    <div class="modal-footer">
      <button class="btn" id="i-cancel">Cancelar</button>
      <button class="btn primary" id="i-save">${isNew ? "Agregar" : "Guardar cambios"}</button>
    </div>`);

  const typeSelect = modal.querySelector("#i-type");
  if (typeSelect) typeSelect.value = item.type || "movie";
  if (typeSelect)
    typeSelect.addEventListener("change", () => {
      modal.querySelector("#i-type-fields").innerHTML = typeFields({ type: typeSelect.value });
    });
  const statusSelect = modal.querySelector("#i-status");
  statusSelect.value = item.status || "pending";

  const closeBtns = () => {
    closeModal();
  };
  modal.querySelector("#i-cancel").addEventListener("click", closeBtns);

  modal.querySelector("#i-save").addEventListener("click", async () => {
    const type = typeSelect ? typeSelect.value : item.type;
    const val = (id) => modal.querySelector(id)?.value?.trim() ?? null;
    const payload = {
      type,
      title: val("#i-title"),
      description: val("#i-description"),
      genre: val("#i-genre"),
      year: val("#i-year") || null,
      rating: val("#i-rating") || null,
      poster_url: val("#i-poster_url"),
      status: statusSelect.value,
      favorite: modal.querySelector("#i-favorite").checked,
    };
    for (const f of ["director", "cast", "seasons", "episodes", "event_date", "venue", "city", "ticket_url", "duration_min", "where_to_watch", "author", "pages"]) {
      const el = modal.querySelector(`#i-${f}`);
      if (el) payload[f] = el.value.trim();
    }
    try {
      if (isNew) await api.post("/items", payload);
      else await api.patch(`/items/${item.id}`, payload);
      toast(isNew ? "Agregado a tu lista" : "Cambios guardados", "success");
      closeModal();
      if (onSaved) onSaved();
      else if (location.hash.startsWith("#/dashboard")) renderDashboard(null, document.getElementById("app"));
    } catch (e) {
      modal.querySelector("#i-error").textContent = e.message;
    }
  });
}

function fmtDuration(min) {
  const m = Number(min);
  if (!Number.isFinite(m) || m <= 0) return "";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h} h ${rem} min` : `${h} h`;
}

const KV_FIELDS = [
  ["genre", "Género"], ["year", "Año"], ["director", "Director"], ["cast", "Reparto"],
  ["seasons", "Temporadas"], ["episodes", "Episodios"], ["duration_min", "Duración"],
  ["where_to_watch", "Dónde verlo"], ["event_date", "Fecha"],
  ["venue", "Lugar"], ["city", "Ciudad"], ["author", "Autor"], ["pages", "Páginas"],
];

function kvRows(item) {
  let html = "";
  for (const [key, label] of KV_FIELDS) {
    const v = item[key];
    if (v !== undefined && v !== null && v !== "") {
      const shown = key === "duration_min" ? fmtDuration(v) : esc(v);
      html += `<div class="kv"><b>${label}:</b>${shown}</div>`;
    }
  }
  if (item.ticket_url)
    html += `<div class="kv"><b>Entradas:</b><a href="${esc(item.ticket_url)}" target="_blank" rel="noopener">Comprar entradas ↗</a></div>`;
  return html;
}

export function detailModal(item, { readOnly = false } = {}) {
  const modal = openModal(`
    <div class="detail-hero">
      <div>${posterHtml(item, "detail-poster")}</div>
      <div class="detail-info">
        <h2>${esc(item.title)}</h2>
        <div class="meta-row">
          <span class="badge type-${item.type}">${TYPE_LABELS[item.type] || item.type}</span>
          ${item.status ? `<span class="badge status-${item.status}">${STATUS_LABELS[item.status]}</span>` : ""}
          ${item.favorite ? '<span style="color:var(--yellow)">⭐ Favorito</span>' : ""}
          ${item.rating ? `<span class="rating-chip">★ ${esc(item.rating)}/10</span>` : ""}
        </div>
        ${item.description ? `<p style="color:var(--muted);font-size:.93rem;line-height:1.5">${esc(item.description)}</p>` : ""}
        <div style="margin-top:.8rem">${kvRows(item)}</div>
        ${
          readOnly
            ? ""
            : `<div class="detail-actions">
                 <button class="btn small" data-a="edit">✏️ Editar</button>
                 <button class="btn small" data-a="fav">${item.favorite ? "☆ Quitar favorito" : "⭐ Favorito"}</button>
                 <button class="btn small" data-a="share">🔗 Compartir</button>
                 <button class="btn small danger" data-a="del">🗑 Eliminar</button>
               </div>`
        }
      </div>
    </div>`);

  if (readOnly) return;

  const act = async (name) => {
    if (name === "edit") {
      formModal(item);
    } else if (name === "fav") {
      const { item: updated } = await api.patch(`/items/${item.id}`, { favorite: !item.favorite });
      closeModal();
      detailModal(updated);
      refreshIfDashboard();
    } else if (name === "share") {
      shareModal(item);
    } else if (name === "del") {
      closeModal();
      const ok = await confirmModal(`Se eliminará "${item.title}" de tu lista.`);
      if (!ok) return;
      await api.del(`/items/${item.id}`);
      toast("Item eliminado", "success");
      refreshIfDashboard();
    }
  };
  modal.querySelectorAll("[data-a]").forEach((b) =>
    b.addEventListener("click", async () => {
      try {
        await act(b.dataset.a);
      } catch (e) {
        toast(e.message, "error");
      }
    })
  );
}

function refreshIfDashboard() {
  if (location.hash.startsWith("#/dashboard"))
    renderDashboard(null, document.getElementById("app"));
}

export async function shareModal(item) {
  const modal = openModal(`
    <h2>Compartir: ${esc(item.title)}</h2>

    <p class="subtitle" style="margin-bottom:.4rem">Generar un link único</p>
    <p style="color:var(--muted);font-size:.85rem">Cualquiera con el link podrá ver este item.</p>
    <div style="display:flex;gap:.5rem;margin-top:.6rem">
      <button class="btn" id="sh-link">🔗 Generar link</button>
    </div>
    <div class="share-url hidden" id="sh-url-wrap">
      <input readonly id="sh-url"/>
      <button class="btn small" id="sh-copy">Copiar</button>
    </div>

    <hr style="border-color:var(--border);margin:1.25rem 0"/>

    <p class="subtitle" style="margin-bottom:.5rem">Enviar a tus amigos</p>
    <div id="sh-friends"></div>
    <label>Mensaje (opcional)</label>
    <input id="sh-note" maxlength="200" placeholder="¡Tenés que ver esta!"/>
    <div class="form-error" id="sh-error"></div>
    <div style="margin-top:.75rem;display:flex;gap:.5rem">
      <button class="btn primary" id="sh-send">📨 Enviar</button>
      <button class="btn" id="sh-public">${item.visibility === "public" ? "🔒 Volver a privado" : "🌐 Hacer público"}</button>
    </div>
    <div class="modal-footer">
      <button class="btn" id="sh-close">Cerrar</button>
    </div>`);

  modal.querySelector("#sh-close").addEventListener("click", closeModal);

  let friends = [];
  try {
    friends = (await api.get("/friends")).friends;
  } catch {}
  const ta = renderFriendTypeahead({ container: modal.querySelector("#sh-friends"), friends });

  modal.querySelector("#sh-link").addEventListener("click", async () => {
    try {
      const { token } = await api.post(`/items/${item.id}/link`);
      const url = `${location.origin}${location.pathname}#/s/${token}`;
      const wrap = modal.querySelector("#sh-url-wrap");
      wrap.classList.remove("hidden");
      modal.querySelector("#sh-url").value = url;
      toast("Link generado", "success");
    } catch (e) {
      toast(e.message, "error");
    }
  });

  modal.querySelector("#sh-copy").addEventListener("click", () => {
    navigator.clipboard.writeText(modal.querySelector("#sh-url").value);
    toast("Link copiado al portapapeles", "success");
  });

  modal.querySelector("#sh-send").addEventListener("click", async () => {
    const errEl = modal.querySelector("#sh-error");
    errEl.textContent = "";
    const targets = ta.getSelected();
    if (!targets.length) {
      errEl.textContent = "Buscá y seleccioná al menos un amigo.";
      return;
    }
    const note = modal.querySelector("#sh-note").value.trim();
    const btn = modal.querySelector("#sh-send");
    btn.disabled = true;
    btn.textContent = "Enviando…";
    let ok = 0;
    const fails = [];
    for (const t of targets) {
      try {
        await api.post(`/items/${item.id}/send`, { username: t.username, note });
        ok++;
      } catch (e) {
        fails.push(`${t.username}: ${e.message}`);
      }
    }
    if (ok) toast(`Enviado a ${ok} amigo${ok > 1 ? "s" : ""} 📨`, "success");
    if (fails.length) {
      errEl.textContent = fails.join(" · ");
      btn.disabled = false;
      btn.textContent = "📨 Enviar";
    } else {
      closeModal();
    }
  });

  modal.querySelector("#sh-public").addEventListener("click", async () => {
    try {
      const vis = item.visibility === "public" ? "private" : "public";
      await api.patch(`/items/${item.id}`, { visibility: vis });
      toast(vis === "public" ? "Item público en tu perfil" : "Item vuelto a privado", "success");
      closeModal();
    } catch (e) {
      toast(e.message, "error");
    }
  });
}
