import { api } from "../api.js";
import {
  TYPE_LABELS,
  STATUS_LABELS,
  TYPE_ICONS,
  esc,
  toast,
  openModal,
  closeModal,
  confirmModal,
  spinner,
  renderFriendTypeahead,
} from "../ui.js";
import { state, updateInboxCount } from "../main.js";

export function renderFriends(_m, app) {
  app.innerHTML = `
    <div class="container">
      <div class="page-head">
        <div>
          <h1>Amigos</h1>
          <p class="subtitle">Agregá gente y recomendales pelis, series y eventos</p>
        </div>
      </div>
      <div class="section-title" style="margin-top:0">Agregar por username</div>
      <div class="add-friend-row">
        <input id="fr-username" placeholder="username de tu amigo…"/>
        <button class="btn primary" id="fr-send">Enviar solicitud</button>
      </div>
      <div id="fr-requests"></div>
      <div class="section-title">Mis amigos</div>
      <div id="fr-list">${spinner()}</div>
    </div>`;

  app.querySelector("#fr-send").addEventListener("click", async () => {
    const input = app.querySelector("#fr-username");
    try {
      await api.post("/friends/request", { username: input.value });
      toast("Solicitud enviada ✅", "success");
      input.value = "";
      loadRequests(app);
      loadFriends(app);
    } catch (e) {
      toast(e.message, "error");
    }
  });

  loadRequests(app);
  loadFriends(app);
}

async function loadRequests(app) {
  const wrap = app.querySelector("#fr-requests");
  try {
    const { incoming, outgoing } = await api.get("/friends/requests");
    let html = "";
    if (incoming.length) {
      html += `<div class="section-title">Solicitudes recibidas (${incoming.length})</div>`;
      html += incoming
        .map(
          (r) => `
          <div class="list-row">
            <div class="avatar">${esc((r.from_username || "?")[0].toUpperCase())}</div>
            <div class="row-main"><b>${esc(r.from_username)}</b><small>Quiere ser tu amigo</small></div>
            <div class="row-actions">
              <button class="btn small primary" data-acc="${r.id}">Aceptar</button>
              <button class="btn small" data-rej="${r.id}">Rechazar</button>
            </div>
          </div>`
        )
        .join("");
    }
    if (outgoing.length) {
      html += `<div class="section-title">Solicitudes enviadas (${outgoing.length})</div>`;
      html += outgoing
        .map(
          (r) => `
          <div class="list-row">
            <div class="avatar">${esc((r.to_username || "?")[0].toUpperCase())}</div>
            <div class="row-main"><b>${esc(r.to_username)}</b><small>Pendiente de responder…</small></div>
          </div>`
        )
        .join("");
    }
    wrap.innerHTML = html;
    wrap.querySelectorAll("[data-acc]").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          await api.post("/friends/accept", { request_id: b.dataset.acc });
          toast("¡Son amigos! 🎉", "success");
          renderFriends(null, document.getElementById("app"));
        } catch (e) {
          toast(e.message, "error");
        }
      })
    );
    wrap.querySelectorAll("[data-rej]").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          await api.post("/friends/reject", { request_id: b.dataset.rej });
          renderFriends(null, document.getElementById("app"));
        } catch (e) {
          toast(e.message, "error");
        }
      })
    );
  } catch (e) {
    wrap.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

async function loadFriends(app) {
  const wrap = app.querySelector("#fr-list");
  try {
    const { friends } = await api.get("/friends");
    if (!friends.length) {
      wrap.innerHTML = `<div class="empty">Todavía no tenés amigos agregados.<br/>Enviá una solicitud con su username arriba ⬆️</div>`;
      return;
    }
    wrap.innerHTML = friends
      .map(
        (f) => `
        <div class="list-row">
          <div class="avatar">${esc((f.username || "?")[0].toUpperCase())}</div>
          <div class="row-main"><b>${esc(f.username)}</b></div>
          <div class="row-actions">
            <a class="btn small" href="#/u/${encodeURIComponent(f.username)}">Ver perfil</a>
            <button class="btn small primary" data-recommend="${f.uid}" data-name="${esc(f.username)}">Recomendar algo</button>
            <button class="btn small danger" data-remove="${f.uid}" data-name="${esc(f.username)}">✕</button>
          </div>
        </div>`
      )
      .join("");

    wrap.querySelectorAll("[data-recommend]").forEach((b) =>
      b.addEventListener("click", () =>
        openRecommendFlow({ preselectFriendUid: b.dataset.recommend })
      )
    );
    wrap.querySelectorAll("[data-remove]").forEach((b) =>
      b.addEventListener("click", async () => {
        const ok = await confirmModal(`Se eliminará a ${b.dataset.name} de tus amigos.`);
        if (!ok) return;
        await api.del(`/friends/${b.dataset.remove}`);
        renderFriends(null, document.getElementById("app"));
      })
    );
  } catch (e) {
    wrap.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

export async function openRecommendFlow({ preselectFriendUid = null } = {}) {
  try {
    if (!state.profile) {
      toast("Primero configurá tu perfil (botón Perfil)", "error");
      return;
    }
    const [{ friends }, { items }] = await Promise.all([
      api.get("/friends"),
      api.get("/items"),
    ]);

    if (!friends.length) {
      toast("Primero agregá un amigo para poder recomendarle cosas", "error");
      return;
    }
    if (!items.length) {
      toast("Tu lista está vacía: agregá algo primero", "error");
      return;
    }

    const modal = openModal(`
      <h2>Recomendar algo</h2>

      <label>¿Para quién?</label>
      <div id="rf-friends"></div>

      <label style="margin-top:1.1rem">¿Qué querés recomendar?</label>
      <div class="pick-toolbar">
        <input id="rf-q" type="search" placeholder="Filtrar por título…"/>
        <span class="muted-hint" id="rf-count"></span>
      </div>
      <div class="pick-scroll" id="rf-items"></div>

      <label>Mensaje (opcional)</label>
      <input id="rf-note" maxlength="200" placeholder="¡Tenés que ver esto!"/>

      <div class="form-error" id="rf-error"></div>
      <div class="modal-footer">
        <button class="btn" id="rf-cancel">Cancelar</button>
        <button class="btn primary" id="rf-send">Enviar</button>
      </div>`);

    const ta = renderFriendTypeahead({
      container: modal.querySelector("#rf-friends"),
      friends,
      preselected: friends.filter((f) => f.uid === preselectFriendUid),
    });

    let selectedItemId = null;
    const itemsWrap = modal.querySelector("#rf-items");
    const countEl = modal.querySelector("#rf-count");

    function drawItems() {
      const q = modal.querySelector("#rf-q").value.trim().toLowerCase();
      const filtered = q
        ? items.filter((i) => (i.title || "").toLowerCase().includes(q))
        : items;
      countEl.textContent = `${filtered.length} de ${items.length}`;
      itemsWrap.innerHTML = filtered.length
        ? filtered
            .map(
              (i) => `
            <button type="button" class="pick-card ${i.id === selectedItemId ? "selected" : ""}" data-id="${i.id}">
              ${posterThumb(i)}
              <div class="pick-title">${esc(i.title)}</div>
              <div class="pick-meta">
                <span class="badge type-${i.type}">${TYPE_LABELS[i.type] || i.type}</span>
                ${i.status ? `<span class="badge status-${i.status}">${STATUS_LABELS[i.status]}</span>` : ""}
              </div>
            </button>`
            )
            .join("")
        : `<p class="muted-hint">Nada coincide con esa búsqueda.</p>`;
      itemsWrap.querySelectorAll(".pick-card").forEach((card) =>
        card.addEventListener("click", () => {
          selectedItemId = card.dataset.id;
          itemsWrap.querySelectorAll(".pick-card").forEach((c) =>
            c.classList.toggle("selected", c.dataset.id === selectedItemId)
          );
        })
      );
    }

    drawItems();
    modal.querySelector("#rf-q").addEventListener("input", drawItems);
    modal.querySelector("#rf-cancel").addEventListener("click", closeModal);

    modal.querySelector("#rf-send").addEventListener("click", async () => {
      const errEl = modal.querySelector("#rf-error");
      errEl.textContent = "";
      const targets = ta.getSelected();
      if (!targets.length) {
        errEl.textContent = "Buscá y seleccioná al menos un amigo.";
        return;
      }
      if (!selectedItemId) {
        errEl.textContent = "Elegí un item para recomendar.";
        return;
      }
      const note = modal.querySelector("#rf-note").value.trim();
      const btn = modal.querySelector("#rf-send");
      btn.disabled = true;
      btn.textContent = "Enviando…";
      let ok = 0;
      const fails = [];
      for (const t of targets) {
        try {
          await api.post(`/items/${selectedItemId}/send`, { username: t.username, note });
          ok++;
        } catch (e) {
          fails.push(`${t.username}: ${e.message}`);
        }
      }
      if (ok) toast(`Recomendación enviada a ${ok} amigo${ok > 1 ? "s" : ""} 📨`, "success");
      if (fails.length) {
        errEl.textContent = fails.join(" · ");
        btn.disabled = false;
        btn.textContent = "Enviar";
      } else {
        closeModal();
      }
    });
  } catch (e) {
    toast(e.message, "error");
  }
}

function posterThumb(item) {
  if (item.poster_url) {
    return `<img class="pick-thumb" src="${esc(item.poster_url)}" alt="" loading="lazy"
      onerror="this.style.visibility='hidden'">`;
  }
  return `<div class="pick-thumb" style="display:flex;align-items:center;justify-content:center;font-size:1.6rem">${TYPE_ICONS[item.type] || "📌"}</div>`;
}

export function renderInbox(_m, app) {
  app.innerHTML = `
    <div class="container">
      <div class="page-head">
        <div>
          <h1>Recibidos</h1>
          <p class="subtitle">Recomendaciones que te mandaron tus amigos</p>
        </div>
      </div>
      <div id="ib-list">${spinner()}</div>
    </div>`;
  loadInbox(app);
}

async function loadInbox(app) {
  const wrap = document.getElementById("ib-list");
  try {
    const { items } = await api.get("/inbox");
    updateInboxCount();
    if (!items.length) {
      wrap.innerHTML = `<div class="empty">Nada por acá todavía. Cuando un amigo te comparta algo, va a aparecer acá.</div>`;
      return;
    }
    wrap.innerHTML = items
      .map((entry) => {
        const it = entry.item || {};
        return `
        <div class="list-row">
          <div class="avatar">${esc((entry.from_username || "?")[0].toUpperCase())}</div>
          <div class="row-main">
            <b>${esc(it.title || "(sin título)")}</b>
            <small>de <b>@${esc(entry.from_username)}</b> · ${TYPE_LABELS[it.type] || ""}
              ${it.status ? ` · ${STATUS_LABELS[it.status] || ""}` : ""}
              ${entry.note ? ` — “${esc(entry.note)}”` : ""}</small>
          </div>
          <div class="row-actions">
            <button class="btn small primary" data-save="${entry.id}">Guardar en mi lista</button>
            <button class="btn small danger" data-discard="${entry.id}">✕</button>
          </div>
        </div>`;
      })
      .join("");

    wrap.querySelectorAll("[data-save]").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          const entry = items.find((x) => x.id === b.dataset.save);
          const it = { ...(entry.item || {}) };
          delete it.id;
          delete it.share_token;
          delete it.created_at;
          delete it.updated_at;
          delete it.visibility;
          it.favorite = false;
          await api.post("/items", it);
          await api.del(`/inbox/${entry.id}`);
          toast(`"${it.title}" guardado en tu lista`, "success");
          renderInbox(null, document.getElementById("app"));
        } catch (e) {
          toast(e.message, "error");
        }
      })
    );
    wrap.querySelectorAll("[data-discard]").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          await api.del(`/inbox/${b.dataset.discard}`);
          renderInbox(null, document.getElementById("app"));
        } catch (e) {
          toast(e.message, "error");
        }
      })
    );
  } catch (e) {
    wrap.innerHTML = `<div class="empty">Error: ${esc(e.message)}</div>`;
  }
}
