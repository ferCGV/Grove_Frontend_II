// js/client-nav.js — Navbar del sitio del cliente
// 1. Menú hamburguesa accesible (todas las páginas que tengan .site-nav).
// 2. Estado de sesión (solo si la nav tiene data-session="auto"):
//      [data-guest] visible para visitantes · [data-auth] visible con sesión · [data-logout] cierra sesión.
//    Con data-admin-redirect, un administrador se manda a su panel (comportamiento previo de index).
import { API_BASE_URL, getToken } from './api.js';
import './notifications.js'; // campana de notificaciones (se monta sola si hay sesión)

const nav = document.querySelector('.site-nav');

if (nav) {
    initMenu(nav);
    initScrollState(nav);
    if (nav.dataset.session === 'auto') initSession(nav);
}

// ---------- Menú hamburguesa ----------

function initMenu(nav) {
    const toggle = nav.querySelector('.nav-toggle');
    const menu = nav.querySelector('.nav-links');
    if (!toggle || !menu) return;

    const mobile = window.matchMedia('(max-width: 860px)');
    const backdrop = document.createElement('div');
    backdrop.className = 'nav-backdrop';
    backdrop.hidden = true;
    nav.after(backdrop);

    // En móvil, los enlaces del panel cerrado no deben recibir foco con Tab
    const syncInert = () => {
        menu.toggleAttribute('inert', mobile.matches && !nav.classList.contains('is-open'));
    };

    const setOpen = (open, { focusToggle = false } = {}) => {
        nav.classList.toggle('is-open', open);
        syncInert();
        document.body.classList.toggle('nav-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');

        if (open) {
            backdrop.hidden = false;
            requestAnimationFrame(() => backdrop.classList.add('is-visible'));
            const first = menu.querySelector('a:not([hidden])');
            if (first) first.focus({ preventScroll: true });
        } else {
            backdrop.classList.remove('is-visible');
            setTimeout(() => { if (!nav.classList.contains('is-open')) backdrop.hidden = true; }, 300);
            if (focusToggle) toggle.focus();
        }
    };

    toggle.addEventListener('click', () => setOpen(!nav.classList.contains('is-open')));
    backdrop.addEventListener('click', () => setOpen(false));

    // Al elegir una opción el menú se cierra
    menu.addEventListener('click', (e) => {
        if (e.target.closest('a')) setOpen(false);
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && nav.classList.contains('is-open')) setOpen(false, { focusToggle: true });
    });

    // Si se pasa a escritorio con el menú abierto, se cierra
    mobile.addEventListener('change', (e) => {
        if (!e.matches && nav.classList.contains('is-open')) setOpen(false);
        syncInert();
    });
    syncInert();
}

// ---------- Barra transparente sobre la portada ----------

function initScrollState(nav) {
    if (!nav.classList.contains('is-transparent')) return;
    const update = () => nav.classList.toggle('is-scrolled', window.scrollY > 40);
    window.addEventListener('scroll', update, { passive: true });
    update();
}

// ---------- Sesión ----------

function mostrarEstado(nav, autenticado) {
    nav.querySelectorAll('[data-guest]').forEach((el) => { el.hidden = autenticado; });
    nav.querySelectorAll('[data-auth]').forEach((el) => { el.hidden = !autenticado; });
}

async function initSession(nav) {
    nav.querySelectorAll('[data-logout]').forEach((link) => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            if (!window.confirm('¿Estás seguro de que deseas cerrar tu sesión?')) return;
            localStorage.removeItem('token');
            window.location.href = nav.dataset.home || 'index.html';
        });
    });

    const token = getToken();
    if (!token || token === 'undefined') {
        localStorage.removeItem('token');
        mostrarEstado(nav, false);
        return;
    }

    // Mostramos el estado optimista y luego validamos el token contra el backend
    mostrarEstado(nav, true);
    try {
        const response = await fetch(`${API_BASE_URL}/users/me`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        if (!response.ok) {
            // Token inválido o vencido: se descarta
            localStorage.removeItem('token');
            mostrarEstado(nav, false);
            return;
        }
        const usuario = await response.json();
        if (usuario.rol === 'admin' && nav.dataset.adminRedirect !== undefined) {
            window.location.href = nav.dataset.adminRedirect;
        }
    } catch {
        // Backend apagado: dejamos el estado optimista; las páginas protegidas validan de nuevo
    }
}
