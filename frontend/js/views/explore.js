import { api } from "../api.js";
import { esc, toast, posterHtml, spinner, TYPE_LABELS } from "../ui.js";
import { formModal } from "./items.js";

let filters = { q: "", tab: "all" };

export function renderExplore(_m, app) {
  app.innerHTML = `
    <div class="container">
      <div class="page-head">
        <div>
          <h1>Explorar</h1>
          <p class="subtitle">Buscá películas, series, libros y eventos y agregalos a tu lista con toda su info</p>
        </div>
      </div>
      <div class="tabs" id="tabs"></div>
      <div class="toolbar">
        <input type="search" id="x-q" placeholder="Ej: Interestellar, Breaking Bad, Hamlet…" value="${esc(filters.q)}"/>
        <button class="btn primary" id="x-search">Buscar</button>
      </div>
      <div id="x-results">${exploreEmpty()}</div>
    </div>`;
  drawTabs();
  app.querySelector("#x-search").addEventListener("click", doSearch);
  app.querySelector("#x-q").addEventListener("keydown", (e) => {
    if (e.key === "Enter") doSearch();
  });
}

function exploreEmpty() {
  return `<div class="empty">Escribí el nombre de una peli, serie, libro o evento y presioná <b>Buscar</b>.<br/><br/>
    Pelis (Cinemeta), series (TVMaze) y libros (Google Books) se completan solos,
    sin configurar nada. Eventos necesitan API key de Ticketmaster.</div>`;
}

function drawTabs() {
  const tabs = [
    ["all", "Todo"],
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
      if (filters.q) doSearch();
    })
  );
}

async function doSearch() {
  filters.q = document.getElementById("x-q").value.trim();
  const wrap = document.getElementById("x-results");
  if (filters.q.length < 2) {
    toast("Escribí al menos 2 caracteres", "error");
    return;
  }
  wrap.innerHTML = spinner();
  try {
    const { results, configured } = await api.get(
      `/external/search?q=${encodeURIComponent(filters.q)}&type=${filters.tab}`
    );
    let list = results;
    if (filters.tab !== "all") list = list.filter((r) => r.type === filters.tab);
    if (!configured.tmdb && !configured.ticketmaster && !configured.free_sources) {
      wrap.innerHTML = `<div class="config-banner">El backend no tiene configuradas las API keys externas.
        Configurá <code>TMDB_API_KEY</code> y/o <code>TICKETMASTER_API_KEY</code> en tu <code>.env</code>.
        Mientras tanto podés agregar items manualmente desde <a href="#/dashboard">Mi lista</a>.</div>`;
      return;
    }
    wrap.innerHTML = list.length
      ? `<div class="grid">${list.map((r, idx) => resultCard(r, idx)).join("")}</div>`
      : `<div class="empty">Sin resultados para "${esc(filters.q)}".</div>`;
    wrap.querySelectorAll("[data-idx]").forEach((el) =>
      el.addEventListener("click", () => {
        const r = list[Number(el.dataset.idx)];
        formModal(null, prefillFrom(r), () => {});
      })
    );
  } catch (e) {
    wrap.innerHTML = `<div class="empty">Error: ${esc(e.message)}</div>`;
  }
}

function resultCard(r, idx) {
  return `
    <div class="card" data-idx="${idx}" title="Agregar a mi lista">
      ${posterHtml({ ...r, favorite: false })}
      <div class="card-body">
        <div class="card-title">${esc(r.title)}</div>
        <div class="card-meta">
          <span class="badge type-${r.type}">${TYPE_LABELS[r.type] || r.type}</span>
          ${r.year ? `<span style="color:var(--muted);font-size:.78rem">${esc(r.year)}</span>` : ""}
          ${r.rating ? `<span class="rating-chip">★ ${esc(r.rating)}</span>` : ""}
        </div>
        ${r.where_to_watch ? `<div style="color:var(--muted);font-size:.75rem;margin-top:.35rem">📺 ${esc(r.where_to_watch)}</div>` : ""}
        <button class="btn small primary" style="margin-top:.6rem;width:100%;justify-content:center">+ Agregar</button>
      </div>
    </div>`;
}

function prefillFrom(r) {
  return {
    type: r.type,
    title: r.title || "",
    description: r.description || "",
    year: r.year ?? "",
    rating: r.type === "event" ? "" : String(r.rating ?? ""),
    poster_url: r.poster_url || "",
    seasons: r.seasons ?? "",
    episodes: r.episodes ?? "",
    duration_min: r.duration_min ?? "",
    where_to_watch: r.where_to_watch || "",
    event_date: r.event_date || "",
    venue: r.venue || "",
    ticket_url: r.ticket_url || "",
    author: r.author || "",
    pages: r.pages ?? "",
    status: "pending",
  };
}
