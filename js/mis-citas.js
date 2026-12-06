// js/mis-citas.js — Citas del cliente autenticado
import { apiFetch, requireAuth, showAlert, hideAlert } from './api.js';

const alertBox = document.getElementById('alert-box');
const appointmentsList = document.getElementById('appointments-list');
const btnLogout = document.getElementById('btn-logout');
const saludo = document.getElementById('saludo');
const summary = document.getElementById('summary');

const modal = document.getElementById('modal-cancelar');
const cancelDetail = document.getElementById('cancel-detail');
const btnCancelOk = document.getElementById('btn-cancel-ok');
const btnCancelBack = document.getElementById('btn-cancel-back');

const fmtDiaSemana = new Intl.DateTimeFormat('es-MX', { weekday: 'short' });
const fmtMes = new Intl.DateTimeFormat('es-MX', { month: 'short' });
const fmtLarga = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 });

const ESTADOS_ACTIVOS = ['pendiente', 'confirmada'];

document.addEventListener('DOMContentLoaded', async () => {
    // 1. Si no hay token, redirige de inmediato a /login.html
    if (!requireAuth()) return;

    btnLogout.addEventListener('click', (e) => {
        e.preventDefault();
        localStorage.removeItem('token');
        window.location.href = '/login.html';
    });
    btnCancelBack.addEventListener('click', () => modal.close());

    // Si llega una notificación (p. ej. el admin confirmó una cita), refrescamos la lista
    document.addEventListener('grove:notificaciones', () => cargarDatosYRenderizar({ silencioso: true }));

    await Promise.all([cargarSaludo(), cargarDatosYRenderizar()]);
});

/**
 * Saludo con el nombre real del usuario autenticado (GET /users/me).
 */
async function cargarSaludo() {
    try {
        const usuario = await apiFetch('/users/me', {}, true);
        const nombre = (usuario.nombre || '').trim().split(/\s+/)[0];
        if (nombre) saludo.textContent = `¡Hola, ${nombre}!`;
    } catch {
        // El saludo genérico se queda; los errores de sesión los maneja apiFetch
    }
}

/**
 * Descarga en paralelo las citas del cliente, todos los servicios y todos los barberos
 * (sin filtrar por activo=true, por si una cita pasada fue con un barbero ya inactivo).
 */
async function cargarDatosYRenderizar({ silencioso = false } = {}) {
    try {
        const [citas, servicios, barberos] = await Promise.all([
            apiFetch('/appointments/me', {}, true),
            apiFetch('/services/'),
            apiFetch('/barbers/')
        ]);

        // Creamos mapas (diccionarios) por ID para cruzar nombres en O(1)
        const mapaServicios = new Map(servicios.map(s => [s.id, s]));
        const mapaBarberos = new Map(barberos.map(b => [b.id, b]));

        renderCitas(citas, mapaServicios, mapaBarberos);
    } catch (error) {
        if (silencioso) return;
        appointmentsList.innerHTML = '';
        showAlert(alertBox, error.message);
    }
}

function esProxima(cita) {
    return ESTADOS_ACTIVOS.includes(cita.estado.toLowerCase()) && parseFecha(cita.inicio) >= new Date();
}

function renderCitas(citas, mapaServicios, mapaBarberos) {
    if (citas.length === 0) {
        summary.hidden = true;
        appointmentsList.innerHTML = `
            <div class="empty-state">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>
                <h3>Aún no tienes citas registradas</h3>
                <p>Reserva tu primer corte en Grove en menos de un minuto.</p>
                <a href="agendar.html" class="btn-new-booking">Agendar mi primera cita</a>
            </div>`;
        return;
    }

    // Próximas: la más cercana primero. Historial: la más reciente primero.
    const proximas = citas.filter(esProxima).sort((a, b) => a.inicio.localeCompare(b.inicio));
    const historial = citas.filter(c => !esProxima(c)).sort((a, b) => b.inicio.localeCompare(a.inicio));

    document.getElementById('sum-proximas').textContent = proximas.length;
    document.getElementById('sum-pendientes').textContent = citas.filter(c => c.estado.toLowerCase() === 'pendiente').length;
    document.getElementById('sum-completadas').textContent = citas.filter(c => c.estado.toLowerCase() === 'completada').length;
    summary.hidden = false;

    appointmentsList.innerHTML = '';
    appointmentsList.appendChild(crearSeccion('Próximas citas', proximas, mapaServicios, mapaBarberos,
        'No tienes citas próximas. ¿Agendamos la siguiente?'));
    if (historial.length) {
        appointmentsList.appendChild(crearSeccion('Historial', historial, mapaServicios, mapaBarberos));
    }
}

function crearSeccion(titulo, citas, mapaServicios, mapaBarberos, textoVacio = '') {
    const section = document.createElement('section');
    section.className = 'appointments-section';
    section.innerHTML = `
        <header class="section-title">
            <h3>${titulo}</h3>
            <span class="section-count">${citas.length}</span>
        </header>`;

    if (citas.length === 0) {
        const p = document.createElement('p');
        p.className = 'section-empty';
        p.innerHTML = `${escaparHTML(textoVacio)} <a href="agendar.html">Agendar cita</a>`;
        section.appendChild(p);
        return section;
    }

    const grid = document.createElement('div');
    grid.className = 'appointments-grid';
    citas.forEach((cita, i) => grid.appendChild(crearTarjeta(cita, i, mapaServicios, mapaBarberos)));
    section.appendChild(grid);
    return section;
}

function crearTarjeta(cita, indice, mapaServicios, mapaBarberos) {
    const servicio = mapaServicios.get(cita.servicio_id);
    const barbero = mapaBarberos.get(cita.barbero_id);

    const nombreServicio = servicio ? servicio.name : `Servicio #${cita.servicio_id}`;
    const precio = cita.precio ?? servicio?.price;
    const nombreBarbero = barbero ? barbero.name : `Barbero #${cita.barbero_id}`;

    const estadoNormalizado = cita.estado.toLowerCase();
    const esCancelable = ESTADOS_ACTIVOS.includes(estadoNormalizado);
    const inicio = parseFecha(cita.inicio);

    const card = document.createElement('article');
    card.className = `appointment-card estado-${estadoNormalizado}`;
    card.style.setProperty('--i', indice);
    card.innerHTML = `
        <div class="date-block" aria-hidden="true">
            <span class="date-weekday">${fmtDiaSemana.format(inicio).replace('.', '')}</span>
            <span class="date-day">${inicio.getDate()}</span>
            <span class="date-month">${fmtMes.format(inicio).replace('.', '')}</span>
        </div>

        <div class="appointment-info">
            <div class="appointment-top">
                <h4>${escaparHTML(nombreServicio)}</h4>
                <span class="status-badge status-${estadoNormalizado}">${escaparHTML(cita.estado)}</span>
            </div>
            <ul class="appointment-details">
                <li>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
                    <span><span class="sr-only">Fecha y hora: </span>${formatearFechaHora(cita.inicio)} – ${formatearHora(cita.fin)}</span>
                </li>
                <li>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
                    <span><span class="sr-only">Barbero: </span>${escaparHTML(nombreBarbero)}</span>
                </li>
                ${precio != null ? `
                <li>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.6 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3"/></svg>
                    <span><span class="sr-only">Precio: </span>${money.format(precio)}</span>
                </li>` : ''}
            </ul>
            ${cita.notas ? `<p class="appointment-notes">“${escaparHTML(cita.notas)}”</p>` : ''}
        </div>

        ${esCancelable ? `
        <div class="appointment-actions">
            <button type="button" class="btn-cancel" data-id="${cita.id}">Cancelar cita</button>
        </div>` : ''}
    `;

    if (esCancelable) {
        const btnCancel = card.querySelector('.btn-cancel');
        btnCancel.addEventListener('click', () =>
            manejarCancelacion(cita.id, btnCancel, `${nombreServicio} con ${nombreBarbero}, ${fmtLarga.format(inicio)} a las ${formatearHora(cita.inicio)}.`));
    }
    return card;
}

/**
 * Abre el diálogo de confirmación y resuelve true/false según la elección del usuario.
 */
function confirmarCancelacion(detalle) {
    cancelDetail.textContent = detalle;
    return new Promise((resolve) => {
        const onOk = () => { cerrar(); resolve(true); };
        const onClose = () => { cerrar(); resolve(false); };
        const cerrar = () => {
            btnCancelOk.removeEventListener('click', onOk);
            modal.removeEventListener('close', onClose);
            if (modal.open) modal.close();
        };
        btnCancelOk.addEventListener('click', onOk);
        modal.addEventListener('close', onClose); // Volver, Esc o cualquier cierre = no cancelar
        modal.showModal();
    });
}

async function manejarCancelacion(citaId, boton, detalle) {
    const confirmado = await confirmarCancelacion(detalle);
    if (!confirmado) return;

    hideAlert(alertBox);
    boton.disabled = true;
    boton.textContent = 'Cancelando...';

    try {
        await apiFetch(`/appointments/${citaId}/cancel`, {
            method: 'PATCH'
        }, true);

        showAlert(alertBox, 'La cita ha sido cancelada correctamente.', 'success');
        // Recargamos la lista para reflejar el nuevo estado desde el backend
        await cargarDatosYRenderizar();
    } catch (error) {
        // Si faltan menos de 2 horas, el backend responde 400 con el mensaje exacto y aquí se muestra
        showAlert(alertBox, error.message, 'error');
        boton.disabled = false;
        boton.textContent = 'Cancelar cita';
    }
}

// ---------- Utilidades ----------

function escaparHTML(valor) {
    return String(valor ?? '')
        .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

/** "2026-11-20T14:30:00" -> Date local (sin conversión UTC) */
function parseFecha(isoSinZona) {
    const [fechaParte, horaParte = '00:00'] = isoSinZona.split('T');
    const [y, m, d] = fechaParte.split('-').map(Number);
    const [h, min] = horaParte.split(':').map(Number);
    return new Date(y, m - 1, d, h, min);
}

/** "2026-11-20T14:30:00" -> "2:30 PM" */
function formatearHora(isoSinZona) {
    const [, horaParte] = isoSinZona.split('T');
    const [horasStr, minutosStr] = horaParte.split(':');
    let horas = parseInt(horasStr, 10);
    const sufijo = horas >= 12 ? 'PM' : 'AM';
    if (horas === 0) horas = 12;
    else if (horas > 12) horas -= 12;
    return `${horas}:${minutosStr} ${sufijo}`;
}

/** "2026-11-20T14:30:00" -> "20/11/2026 a las 2:30 PM" */
function formatearFechaHora(isoSinZona) {
    const [fechaParte] = isoSinZona.split('T');
    const [yyyy, mm, dd] = fechaParte.split('-');
    return `${dd}/${mm}/${yyyy} a las ${formatearHora(isoSinZona)}`;
}
