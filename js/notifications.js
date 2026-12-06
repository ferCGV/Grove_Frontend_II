// js/notifications.js — Campana de notificaciones internas (cliente y administración)
// Se monta sola en el navbar (#navbar) cuando hay una sesión válida.
// Datos: /notifications/* del backend (persistentes en la base de datos).
// Actualización: polling ligero del contador cada 30 s y al volver a la pestaña.
import { API_BASE_URL, getToken } from './api.js';

const POLL_MS = 30000;
const PAGE = 10;

// Estilos del componente (relativos a este archivo, sirve desde cualquier carpeta)
const cssHref = new URL('../css/notifications.css', import.meta.url).href;
if (!document.querySelector(`link[href="${cssHref}"]`)) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = cssHref;
    document.head.appendChild(link);
}

const ICONS = {
    bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    nueva: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4M12 13v4M10 15h4"/>',
    confirmada: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    completada: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
    cancelada: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
    eliminada: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
    reprogramada: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>'
};
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.info}</svg>`;

const state = {
    role: null,
    unread: 0,
    items: [],
    hasMore: false,
    open: false,
    timer: null
};

// ---------- API (fetch propio: un 401 aquí no debe expulsar al usuario de páginas públicas) ----------

async function api(path, options = {}) {
    const token = getToken();
    if (!token) throw Object.assign(new Error('Sin sesión'), { status: 401 });
    const res = await fetch(`${API_BASE_URL}${path}`, {
        ...options,
        headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) }
    });
    if (!res.ok) throw Object.assign(new Error(`Error ${res.status}`), { status: res.status });
    return res.json();
}

// ---------- Utilidades ----------

function escaparHTML(valor) {
    return String(valor ?? '')
        .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

// "2026-12-06T18:30:05.123" (hora local del servidor, sin zona) -> Date local
function parseFecha(iso) {
    const [d, t = '00:00:00'] = iso.split('T');
    const [y, m, day] = d.split('-').map(Number);
    const [h, min, s] = t.split(':').map((v) => parseInt(v, 10));
    return new Date(y, m - 1, day, h, min, s || 0);
}

const fmtCompleta = new Intl.DateTimeFormat('es-MX', { dateStyle: 'full', timeStyle: 'short' });
const fmtCorta = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' });
const fmtHora = new Intl.DateTimeFormat('es-MX', { hour: 'numeric', minute: '2-digit' });

function tiempoRelativo(fecha) {
    const seg = Math.round((Date.now() - fecha.getTime()) / 1000);
    if (seg < 60) return 'Hace un momento';
    const min = Math.round(seg / 60);
    if (min < 60) return `Hace ${min} min`;
    const horas = Math.round(min / 60);
    if (horas < 24) return `Hace ${horas} h`;
    const ayer = new Date(); ayer.setDate(ayer.getDate() - 1);
    if (fecha.toDateString() === ayer.toDateString()) return `Ayer, ${fmtHora.format(fecha)}`;
    return `${fmtCorta.format(fecha)}, ${fmtHora.format(fecha)}`;
}

function destino() {
    // Página donde se gestiona la cita según el rol
    const rel = state.role === 'admin' ? '../pages/admin/citas.html' : '../pages/mis-citas.html';
    return new URL(rel, import.meta.url);
}

// ---------- DOM ----------

let root, bell, badge, panel, list, btnReadAll, foot, btnMore;

function montar(nav) {
    root = document.createElement('div');
    root.className = 'notif-root';
    root.innerHTML = `
        <button type="button" class="notif-bell" aria-haspopup="dialog" aria-expanded="false" aria-controls="notif-panel" aria-label="Notificaciones">
            ${svg('bell')}
            <span class="notif-badge" hidden>0</span>
        </button>`;
    bell = root.querySelector('.notif-bell');
    badge = root.querySelector('.notif-badge');

    panel = document.createElement('section');
    panel.className = 'notif-panel';
    panel.id = 'notif-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Notificaciones');
    panel.innerHTML = `
        <header class="notif-head">
            <h2>Notificaciones</h2>
            <button type="button" class="notif-link-btn" data-act="read-all" disabled>Marcar todas como leídas</button>
        </header>
        <ul class="notif-list" aria-live="polite"></ul>
        <div class="notif-foot" hidden>
            <button type="button" class="notif-link-btn" data-act="more">Ver notificaciones anteriores</button>
        </div>`;
    list = panel.querySelector('.notif-list');
    btnReadAll = panel.querySelector('[data-act="read-all"]');
    foot = panel.querySelector('.notif-foot');
    btnMore = panel.querySelector('[data-act="more"]');

    // Cliente: después de los enlaces (el CSS la coloca antes de la hamburguesa en móvil). Admin: al final.
    nav.appendChild(root);
    document.body.appendChild(panel);

    bell.addEventListener('click', (e) => { e.stopPropagation(); togglePanel(); });
    btnReadAll.addEventListener('click', marcarTodas);
    btnMore.addEventListener('click', () => cargarLista({ append: true }));
    list.addEventListener('click', onListClick);
    list.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('notif-item')) {
            e.preventDefault();
            abrirNotificacion(Number(e.target.dataset.id));
        }
    });

    document.addEventListener('click', (e) => {
        if (state.open && !panel.contains(e.target) && !root.contains(e.target)) cerrarPanel();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && state.open) { cerrarPanel(); bell.focus(); }
    });
    window.addEventListener('resize', posicionar);
    window.addEventListener('scroll', () => { if (state.open) posicionar(); }, { passive: true });
}

function posicionar() {
    const r = bell.getBoundingClientRect();
    const navBottom = document.getElementById('navbar')?.getBoundingClientRect().bottom ?? r.bottom;
    panel.style.top = `${Math.max(r.bottom, navBottom) + 8}px`;
    const ancho = panel.offsetWidth;
    const derecha = Math.min(window.innerWidth - 8, r.right + 6);
    panel.style.left = `${Math.max(8, derecha - ancho)}px`;
}

function pintarBadge(nuevo) {
    const subio = nuevo > state.unread;
    state.unread = nuevo;
    badge.hidden = nuevo === 0;
    badge.textContent = nuevo > 99 ? '99+' : String(nuevo);
    bell.setAttribute('aria-label', nuevo ? `Notificaciones, ${nuevo} sin leer` : 'Notificaciones, ninguna sin leer');
    btnReadAll.disabled = nuevo === 0;
    if (subio) {
        badge.classList.remove('pop'); void badge.offsetWidth; badge.classList.add('pop');
        bell.classList.remove('has-unread'); void bell.offsetWidth; bell.classList.add('has-unread');
    }
}

function itemHTML(n) {
    const fecha = parseFecha(n.fecha_creacion);
    return `
        <li class="notif-item${n.leida ? '' : ' is-unread'}" data-id="${n.id}" tabindex="0">
            <span class="notif-icon t-${escaparHTML(n.tipo)}">${svg(n.tipo)}</span>
            <span class="notif-body">
                <span class="notif-title">${escaparHTML(n.titulo)}</span>
                <span class="notif-msg">${escaparHTML(n.mensaje)}</span>
                <time class="notif-time" datetime="${escaparHTML(n.fecha_creacion)}" title="${escaparHTML(fmtCompleta.format(fecha))}">${tiempoRelativo(fecha)}</time>
            </span>
            ${n.leida ? '<span></span>' : `<button type="button" class="notif-read-btn" data-act="read" title="Marcar como leída" aria-label="Marcar como leída">${svg('check')}</button>`}
        </li>`;
}

function pintarLista() {
    if (state.items.length === 0) {
        list.innerHTML = `
            <li class="notif-empty">
                ${svg('bell')}
                <strong>No tienes notificaciones</strong>
                Te avisaremos aquí cuando haya cambios en ${state.role === 'admin' ? 'las citas' : 'tus citas'}.
            </li>`;
    } else {
        list.innerHTML = state.items.map(itemHTML).join('');
    }
    foot.hidden = !state.hasMore;
}

// ---------- Acciones ----------

async function actualizarContador() {
    try {
        const { no_leidas: n } = await api('/notifications/me/unread-count');
        const subio = n > state.unread;
        pintarBadge(n);
        // Si llegó algo nuevo con el panel abierto, refrescamos la lista
        if (subio && state.open) cargarLista();
        if (subio) document.dispatchEvent(new CustomEvent('grove:notificaciones', { detail: { no_leidas: n } }));
    } catch (error) {
        if (error.status === 401) detener();
    }
}

async function cargarLista({ append = false } = {}) {
    if (!append) list.innerHTML = '<li class="notif-loading">Cargando…</li>';
    try {
        const offset = append ? state.items.length : 0;
        const nuevas = await api(`/notifications/me?limit=${PAGE}&offset=${offset}`);
        state.items = append ? state.items.concat(nuevas) : nuevas;
        state.hasMore = nuevas.length === PAGE;
        pintarLista();
    } catch {
        list.innerHTML = '<li class="notif-error">No se pudieron cargar las notificaciones.</li>';
    }
}

async function marcarLeida(id) {
    const item = state.items.find((n) => n.id === id);
    if (!item || item.leida) return;
    await api(`/notifications/${id}/read`, { method: 'PATCH' });
    item.leida = true;
    pintarLista();
    pintarBadge(Math.max(0, state.unread - 1));
}

async function marcarTodas() {
    btnReadAll.disabled = true;
    try {
        await api('/notifications/read-all', { method: 'PATCH' });
        state.items.forEach((n) => { n.leida = true; });
        pintarLista();
        pintarBadge(0);
    } catch {
        btnReadAll.disabled = false;
    }
}

async function abrirNotificacion(id) {
    try { await marcarLeida(id); } catch { /* si falla, igual navegamos */ }
    const url = destino();
    if (url.pathname !== window.location.pathname) window.location.href = url.href;
    else cerrarPanel();
}

function onListClick(e) {
    const item = e.target.closest('.notif-item');
    if (!item) return;
    const id = Number(item.dataset.id);
    if (e.target.closest('[data-act="read"]')) {
        e.stopPropagation();
        marcarLeida(id).catch(() => {});
        return;
    }
    abrirNotificacion(id);
}

function togglePanel() {
    if (state.open) cerrarPanel();
    else abrirPanel();
}

function abrirPanel() {
    state.open = true;
    bell.setAttribute('aria-expanded', 'true');
    posicionar();
    panel.classList.add('is-open');
    cargarLista();
}

function cerrarPanel() {
    state.open = false;
    bell.setAttribute('aria-expanded', 'false');
    panel.classList.remove('is-open');
}

function iniciarPolling() {
    detener();
    state.timer = setInterval(() => {
        if (document.visibilityState === 'visible') actualizarContador();
    }, POLL_MS);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') actualizarContador();
    });
}

function detener() {
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
}

// ---------- Arranque ----------

async function init() {
    const nav = document.getElementById('navbar');
    const token = getToken();
    if (!nav || !token || token === 'undefined') return;

    try {
        const usuario = await api('/users/me');
        state.role = usuario.rol;
    } catch {
        return; // token inválido o backend apagado: sin campana
    }

    montar(nav);
    await actualizarContador();
    iniciarPolling();
}

init();
