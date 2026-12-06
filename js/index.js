// js/index.js — Página pública: catálogo de servicios dinámico
// Los servicios vienen de GET /services/, el mismo endpoint que usa el panel de administración,
// así que cualquier alta, edición o baja del admin se refleja aquí al cargar la página.
// (La sesión y el menú del navbar los gestiona js/client-nav.js.)
import { apiFetch } from './api.js';

const grid = document.getElementById('services-grid');
const emptyState = document.getElementById('services-empty');
const errorState = document.getElementById('services-error');
const errorMsg = document.getElementById('services-error-msg');

const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 });

function escaparHTML(valor) {
    return String(valor ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

function formatearDuracion(minutos) {
    if (!minutos) return '';
    const h = Math.floor(minutos / 60);
    const m = minutos % 60;
    if (!h) return `${m} min`;
    return m ? `${h} h ${m} min` : `${h} h`;
}

async function cargarServicios() {
    grid.setAttribute('aria-busy', 'true');
    try {
        const servicios = await apiFetch('/services/');
        errorState.hidden = true;
        renderServicios(Array.isArray(servicios) ? servicios : []);
    } catch (error) {
        // Si ya había tarjetas (recarga en segundo plano) las dejamos; si no, mostramos el error
        if (!grid.querySelector('.service-card:not(.is-skeleton)')) {
            grid.hidden = true;
            emptyState.hidden = true;
            errorMsg.textContent = error.message;
            errorState.hidden = false;
        }
    } finally {
        grid.setAttribute('aria-busy', 'false');
    }
}

function renderServicios(servicios) {
    if (servicios.length === 0) {
        grid.innerHTML = '';
        grid.hidden = true;
        emptyState.hidden = false;
        return;
    }

    emptyState.hidden = true;
    grid.hidden = false;
    grid.innerHTML = servicios.map((s, i) => `
        <article class="service-card" style="--i:${i}">
            <div class="service-body">
                <h3>${escaparHTML(s.name)}</h3>
                ${s.description ? `<p>${escaparHTML(s.description)}</p>` : ''}
            </div>
            <div class="service-foot">
                <div class="service-meta">
                    <span class="service-price">${money.format(s.price)}</span>
                    ${s.duracion_minutos ? `
                    <span class="service-duration">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
                        ${formatearDuracion(s.duracion_minutos)}
                    </span>` : ''}
                </div>
                <a class="btn btn-primary btn-sm" href="pages/agendar.html?servicio=${encodeURIComponent(s.id)}"
                   aria-label="Agendar ${escaparHTML(s.name)}">Agendar</a>
            </div>
        </article>
    `).join('');
}

document.getElementById('services-retry').addEventListener('click', () => {
    errorState.hidden = true;
    grid.hidden = false;
    cargarServicios();
});

// Al volver a la pestaña (p. ej. tras editar servicios en el panel) se refresca el catálogo
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') cargarServicios();
});

cargarServicios();

// ---------- Galería "Nuestro trabajo": carga diferida ----------
// Las imágenes no tienen src en el HTML: se asigna cuando la galería está a ~300 px de
// entrar en pantalla. (El loading="lazy" nativo no basta aquí: Chrome precarga hasta
// ~1250–2500 px antes del viewport, y la galería queda dentro de ese margen.)
function cargarImagen(img) {
    img.addEventListener('load', () => img.classList.add('is-loaded'), { once: true });
    img.addEventListener('error', () => img.classList.add('is-loaded'), { once: true });
    img.srcset = img.dataset.srcset;
    img.src = img.dataset.src;
}

function iniciarGaleria() {
    const imgs = [...document.querySelectorAll('#gallery img[data-src]')];
    if (!('IntersectionObserver' in window)) {
        imgs.forEach(cargarImagen);
        return;
    }
    const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            cargarImagen(entry.target);
            observer.unobserve(entry.target);
        });
    }, { rootMargin: '300px 0px' });
    imgs.forEach((img) => observer.observe(img));
}

iniciarGaleria();
