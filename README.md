# Recomiendo 🎬📺🎭

App para armar tu lista de **películas, series y eventos/obras**, con toda su info,
y compartirla con otras personas de 3 formas: **link único**, **entre amigos** o
**perfil público**. Incluye búsqueda en TMDB (pelis/series) y Ticketmaster (eventos)
para completar los datos automáticamente.

## Stack

| Capa | Tecnología |
|---|---|
| Backend API | Python + Flask |
| Base de datos | Firebase Firestore (vía `firebase-admin`) |
| Autenticación | Firebase Auth (email + contraseña) |
| Frontend | HTML + CSS + JavaScript vanilla (SPA con hash routing) |
| APIs externas | TMDB (películas/series) · Ticketmaster Discovery (eventos) · Cinemeta/TVMaze/Google Books (sin key) |

## Estructura

```
recomiendo/
├── backend/
│   ├── app.py                  # App Flask + registro de blueprints
│   ├── config.py               # Config desde .env
│   ├── fb.py                   # Inicialización de Firestore Admin
│   ├── auth_middleware.py      # Verificación de tokens Firebase + helpers
│   ├── routes/
│   │   ├── users.py            # Perfil (/users/me)
│   │   ├── items.py            # CRUD items + estados + share link/envío
│   │   ├── social.py           # Amigos, solicitudes e inbox
│   │   ├── public.py           # Link compartido + perfil público
│   │   └── external.py         # Proxy búsqueda TMDB / Ticketmaster
│   └── services/external_apis.py
├── frontend/
│   ├── index.html
│   ├── css/style.css
│   └── js/
│       ├── main.js             # Router + navbar + estado global
│       ├── auth.js             # SDK Firebase Auth (+ TU config acá)
│       ├── api.js              # Cliente HTTP con token Bearer
│       ├── ui.js               # Toasts, modales, helpers
│       └── views/              # login, items, explore, social, shared
├── firebase.json               # Hosting del frontend
├── firestore.rules             # Reglas (todo pasa por el backend)
├── start_dev.ps1               # Levanta backend + frontend en Windows
└── .env.example
```

## Puesta en marcha (local)

### 1. Proyecto Firebase (una sola vez)

1. Creá un proyecto en [console.firebase.google.com](https://console.firebase.google.com).
2. **Authentication → Sign-in method → habilitá "Email/Password".**
3. **Authentication → Settings → Dominios autorizados → agregá `localhost`**.
4. **Firestore Database → Crear base de datos** (modo producción).
5. **Configuración del proyecto → Tus apps → Web (`</>`)** → copiá el objeto
   `firebaseConfig` y pegalo en `frontend/js/auth.js` (reemplazando los `TU_...`).
6. **Cuenta de servicio**: Configuración del proyecto → Cuentas de servicio →
   *Generar nueva clave privada* → guardala como `backend/serviceAccountKey.json`.

### 2. Variables de entorno

```bash
copy .env.example .env
```

Completá `.env`:

- `GOOGLE_APPLICATION_CREDENTIALS=./backend/serviceAccountKey.json`
- `TMDB_API_KEY` — gratis en [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api) *(opcional)*
- `TICKETMASTER_API_KEY` — gratis en [developer.ticketmaster.com](https://developer.ticketmaster.com/products-and-docs/apis/get-started/) *(opcional)*

Sin las keys externas la app funciona igual: las películas se buscan en **Cinemeta**,
las series en **TVMaze** y los libros en **Google Books** (catálogos públicos, no
requieren key ni configuración; la info viene en inglés salvo los libros). Con
`TMDB_API_KEY` la búsqueda de pelis/series usa TMDB automáticamente (mejores datos
y en español). Los eventos necesitan `TICKETMASTER_API_KEY`.

### 3. Correr

```powershell
.\start_dev.ps1
```

O manual:

```powershell
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python backend\app.py        # terminal 1 → API :5000
python -m http.server 8080 --directory frontend   # terminal 2 → web :8080
```

Abrí **http://localhost:8080** y creá tu cuenta.

> Si el frontend corre en otro puerto/host, cambiá la URL de la API con el botón
> **API** del navbar (se guarda en localStorage), o seteá `ALLOWED_ORIGINS` en `.env`.

## Funcionalidades

### Items (películas / series / libros / eventos)
- Alta manual con campos específicos por tipo: director+reparto, temporadas+episodios,
  autor+páginas, fecha+lugar+ciudad+link de entradas.
- **Estados tipo Trakt:** `Por ver`, `Viendo`, `Visto` + ⭐ favorito + puntuación 0–10.
- Filtros por tipo/estado/favoritos y búsqueda por título.
- Búsqueda automática desde la pestaña **Explorar**: pelis en Cinemeta, series en
  TVMaze y libros en Google Books (sin key), o TMDB si hay API key; eventos en
  Ticketmaster. Un clic en "+ Agregar" abre el formulario con todo precargado.

### Compartir (3 modos)
1. **Link único** — `Compartir → Generar link` crea una URL `#/s/<token>` que muestra
   el item sin necesidad de cuenta.
2. **Amigos** — solicitudes por username; aceptadas las amistades permiten enviar
   recomendaciones que llegan a la bandeja **Recibidos** del otro usuario, con mensaje.
3. **Perfil público** — activá *perfil público* y marcá items como *públicos*: se ven
   en `#/u/<username>`.

### Deploy a Firebase Hosting (frontend)

```bash
npm i -g firebase-tools
firebase login
firebase deploy --only hosting,firestore:rules
```

El frontend queda servido por Firebase; apuntalo a tu backend desplegado (Render,
Railway, Fly.io…) con el botón **API** o seteando el valor por defecto en
`frontend/js/api.js`. Para el backend en producción usá
`GOOGLE_APPLICATION_CREDENTIALS` con la clave de servicio o credenciales por defecto
del proveedor.

## Modelo de datos (Firestore)

```
users/{uid}                          username, username_lower, bio, is_public, email
users/{uid}/items/{itemId}           type, title, description, genre, year, poster_url,
                                      rating, status, favorite, visibility(private|link|public),
                                      where_to_watch, duration_min,
                                      director|cast | seasons|episodes | event_date|venue|city|ticket_url,
                                      author|pages, share_token, created_at, updated_at
users/{uid}/inbox/{entryId}          item(snapshot), from_uid, from_username, note, created_at
friend_requests/{id}                 from_uid, from_username, to_uid, to_username, status
friendships/{uidA__uidB}             users[], created_at
shared_links/{token}                 owner_uid, item_id, created_at
```

## API (resumen)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/health` | Estado del servidor |
| GET/POST | `/api/users/me` | Ver / crear-actualizar mi perfil |
| GET/POST | `/api/items` | Listar (filtros) / crear item |
| GET/PATCH/DELETE | `/api/items/<id>` | Detalle / editar / eliminar |
| POST | `/api/items/<id>/link` | Generar token de link compartido |
| POST | `/api/items/<id>/send` | Enviar a amigo por username |
| POST | `/api/friends/request` | Solicitud de amistad |
| POST | `/api/friends/accept` \| `reject` | Responder solicitud |
| GET | `/api/friends` \| `/api/friends/requests` | Amigos / solicitudes |
| DELETE | `/api/friends/<uid>` | Quitar amigo |
| GET/DELETE | `/api/inbox` | Recibidos / descartar entrada |
| GET | `/api/s/<token>` | Item vía link público |
| GET | `/api/u/<username>` | Perfil público + items públicos |
| GET | `/api/external/search?q=&type=` | Búsqueda TMDB + Ticketmaster |

Todas las rutas salvo `health`, `s/<token>`, `u/<username>` y `external/search`
requieren header `Authorization: Bearer <id-token-de-firebase>`.
