export const TYPE_LABELS = { movie: "Película", series: "Serie", event: "Evento", book: "Libro" };
export const STATUS_LABELS = { pending: "Por ver", watching: "Viendo", done: "Visto" };

const ICONS = { movie: "🎬", series: "📺", event: "🎭", book: "📚" };
export const TYPE_ICONS = ICONS;

export function esc(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function toast(msg, type = "") {
  const root = document.getElementById("toast-root");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

export function openModal(html) {
  closeModal();
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `<div class="modal">${html}</div>`;
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) closeModal();
  });
  document.getElementById("modal-root").appendChild(overlay);
  return overlay.querySelector(".modal");
}

export function closeModal() {
  document.getElementById("modal-root").innerHTML = "";
}

export async function confirmModal(message) {
  return new Promise((resolve) => {
    const modal = openModal(`
      <h2>¿Estás seguro?</h2>
      <p style="color:var(--muted);font-size:.92rem">${esc(message)}</p>
      <div class="modal-footer">
        <button class="btn" data-a="no">Cancelar</button>
        <button class="btn danger" data-a="yes">Eliminar</button>
      </div>`);
    modal.querySelectorAll("[data-a]").forEach((b) =>
      b.addEventListener("click", () => {
        closeModal();
        resolve(b.dataset.a === "yes");
      })
    );
  });
}

export function posterHtml(item, cls = "card-poster") {
  if (item.poster_url) {
    return `<img class="${cls}" src="${esc(item.poster_url)}" alt="" loading="lazy"
              onerror="this.outerHTML='<div class=&quot;${cls} fallback&quot;>${ICONS[item.type] || "📌"}</div>'">`;
  }
  return `<div class="${cls} fallback">${ICONS[item.type] || "📌"}</div>`;
}

export function badges(item) {
  const fav = item.favorite ? '<span class="card-fav">⭐</span>' : "";
  const rating =
    item.rating != null && item.rating !== ""
      ? `<span class="rating-chip">★ ${esc(item.rating)}</span>`
      : "";
  return `${fav}
    <div class="card-meta">
      <span class="badge type-${item.type}">${TYPE_LABELS[item.type] || item.type}</span>
      ${item.status ? `<span class="badge status-${item.status}">${STATUS_LABELS[item.status]}</span>` : ""}
      ${rating}
    </div>`;
}

export function spinner() {
  return `<div class="spinner"></div>`;
}

let _globalTaBound = false;

function bindGlobalTaClose() {
  if (_globalTaBound) return;
  _globalTaBound = true;
  document.addEventListener("mousedown", (e) => {
    document.querySelectorAll(".friend-ta").forEach((wrap) => {
      if (!wrap.contains(e.target)) {
        wrap.querySelector(".ta-dropdown")?.classList.add("hidden");
      }
    });
  });
}

export function renderFriendTypeahead({ container, friends, preselected = [] }) {
  container.classList.add("friend-ta");
  bindGlobalTaClose();

  if (!friends.length) {
    container.innerHTML = `<p class="muted-hint">Todavía no tenés amigos.
      <a href="#/friends">Agregá alguno</a> para poder recomendarle cosas.</p>`;
    return { getSelected: () => [] };
  }

  const selected = new Map();
  (preselected || []).forEach((f) => selected.set(f.uid, f));

  container.innerHTML = `
    <div class="chips ta-selected"></div>
    <input type="text" class="ta-input" autocomplete="off" spellcheck="false"
           placeholder="Escribí para buscar entre tus amigos…" />
    <div class="ta-dropdown hidden"></div>`;

  const selWrap = container.querySelector(".ta-selected");
  const input = container.querySelector(".ta-input");
  const drop = container.querySelector(".ta-dropdown");
  let current = [];
  let activeIdx = -1;

  function drawChips() {
    if (!selected.size) {
      selWrap.innerHTML = "";
      return;
    }
    selWrap.innerHTML = [...selected.values()]
      .map(
        (f) => `
        <span class="chip selected">
          <span class="chip-avatar">${esc((f.username || "?")[0].toUpperCase())}</span>${esc(f.username)}
          <span class="ta-remove" data-uid="${esc(f.uid)}" title="Quitar">×</span>
        </span>`
      )
      .join("");
    selWrap.querySelectorAll(".ta-remove").forEach((x) =>
      x.addEventListener("click", () => {
        selected.delete(x.dataset.uid);
        drawChips();
      })
    );
  }

  function closeDrop() {
    drop.classList.add("hidden");
    drop.innerHTML = "";
    current = [];
    activeIdx = -1;
  }

  function markActive() {
    const items = [...drop.querySelectorAll(".ta-item")];
    items.forEach((el, i) => el.classList.toggle("active", i === activeIdx));
    items[activeIdx]?.scrollIntoView({ block: "nearest" });
  }

  function pick(f) {
    if (!f) return;
    selected.set(f.uid, f);
    drawChips();
    input.value = "";
    closeDrop();
    input.focus();
  }

  function drawDrop() {
    const q = input.value.trim();
    const ql = q.toLowerCase();
    current = friends.filter(
      (f) => !selected.has(f.uid) && f.username.toLowerCase().includes(ql)
    );
    activeIdx = -1;

    if (!current.length) {
      drop.innerHTML = `<div class="ta-empty">Sin amigos que coincidan${q ? ` con "${esc(q)}"` : ""}</div>`;
    } else {
      drop.innerHTML = current
        .map((f, i) => {
          const name = f.username || "";
          let label = esc(name);
          if (ql) {
            const idx = name.toLowerCase().indexOf(ql);
            if (idx >= 0) {
              label =
                esc(name.slice(0, idx)) +
                `<b class="ta-mark">` +
                esc(name.slice(idx, idx + q.length)) +
                `</b>` +
                esc(name.slice(idx + q.length));
            }
          }
          return `
            <button type="button" class="ta-item" data-i="${i}">
              <span class="chip-avatar">${esc((name || "?")[0].toUpperCase())}</span>${label}
            </button>`;
        })
        .join("");
      drop.querySelectorAll(".ta-item").forEach((el) =>
        el.addEventListener("click", () => pick(current[Number(el.dataset.i)]))
      );
    }
    drop.classList.remove("hidden");
  }

  input.addEventListener("input", drawDrop);
  input.addEventListener("focus", drawDrop);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" && current.length) {
      e.preventDefault();
      activeIdx = (activeIdx + 1) % current.length;
      markActive();
    } else if (e.key === "ArrowUp" && current.length) {
      e.preventDefault();
      activeIdx = (activeIdx - 1 + current.length) % current.length;
      markActive();
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(current[activeIdx >= 0 ? activeIdx : 0]);
    } else if (e.key === "Escape") {
      closeDrop();
    } else if (e.key === "Backspace" && !input.value && selected.size) {
      const last = [...selected.keys()].pop();
      selected.delete(last);
      drawChips();
    }
  });

  drawChips();
  return { getSelected: () => [...selected.values()] };
}
