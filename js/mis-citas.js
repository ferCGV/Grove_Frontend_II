// js/mis-citas.js
import { apiFetch, requireAuth, showAlert, hideAlert } from './api.js';

const alertBox = document.getElementById('alert-box');
const appointmentsList = document.getElementById('appointments-list');
const btnLogout = document.getElementById('btn-logout');

document.addEventListener('DOMContentLoaded', async () => {
    // 1. Si no hay token, redirige de inmediato a /login.html
    if (!requireAuth()) return;

    btnLogout.addEventListener('click', (e) => {
        e.preventDefault();
        localStorage.removeItem('token');
        window.location.href = '/login.html';
    });

    await cargarDatosYRenderizar();
});

/**
 * Descarga en paralelo las citas del cliente, todos los servicios y todos los barberos
 * (sin filtrar por activo=true, por si una cita pasada fue con un barbero ya inactivo).
 */
async function cargarDatosYRenderizar() {
    try {
        const [citas, servicios, barberos] = await Promise.all([
            apiFetch('/appointments/me', {}, true),
            apiFetch('/services/'),
            apiFetch('/barbers/')
        ]);

        // Creamos mapas (diccionarios) por ID para cruzar nombres en O(1)
        const mapaServicios = new Map(servicios.map(s => [s.id, s]));
        const mapaBarberos = new Map(barberos.map(b => [b.id, b]));

        // Ordenamos las citas por fecha/hora de inicio (más recientes o próximas primero)
        citas.sort((a, b) => b.inicio.localeCompare(a.inicio));

        renderCitas(citas, mapaServicios, mapaBarberos);
    } catch (error) {
        appointmentsList.innerHTML = '';
        showAlert(alertBox, error.message);
    }
}

function renderCitas(citas, mapaServicios, mapaBarberos) {
    if (citas.length === 0) {
        appointmentsList.innerHTML = `
            <div class="empty-state">
                <h3>Aún no tienes citas registradas</h3>
                <p style="margin-top: 8px;">Haz clic en "+ Nueva cita" para reservar tu primer corte en Grove.</p>
            </div>
        `;
        return;
    }

    appointmentsList.innerHTML = '';

    citas.forEach(cita => {
        const servicio = mapaServicios.get(cita.servicio_id);
        const barbero = mapaBarberos.get(cita.barbero_id);

        const nombreServicio = servicio ? servicio.name : `Servicio #${cita.servicio_id}`;
        const precioServicio = servicio ? `($${servicio.price})` : '';
        const nombreBarbero = barbero ? barbero.name : `Barbero #${cita.barbero_id}`;

        const estadoNormalizado = cita.estado.toLowerCase();
        const esCancelable = estadoNormalizado === 'pendiente' || estadoNormalizado === 'confirmada';

        const card = document.createElement('article');
        card.className = 'appointment-card';
        card.innerHTML = `
            <div class="appointment-info">
                <h3>${nombreServicio} ${precioServicio}</h3>
                <div class="appointment-details">
                    <p><strong>Barbero:</strong> ${nombreBarbero}</p>
                    <p><strong>Fecha y hora:</strong> ${formatearFechaHora(cita.inicio)}</p>
                </div>
                ${cita.notas ? `<p class="appointment-notes">Notas: "${cita.notas}"</p>` : ''}
            </div>

            <div class="appointment-actions">
                <span class="status-badge status-${estadoNormalizado}">${cita.estado}</span>
                ${esCancelable ? `<button type="button" class="btn-cancel" data-id="${cita.id}">Cancelar cita</button>` : ''}
            </div>
        `;

        if (esCancelable) {
            const btnCancel = card.querySelector('.btn-cancel');
            btnCancel.addEventListener('click', () => manejarCancelacion(cita.id, btnCancel));
        }

        appointmentsList.appendChild(card);
    });
}

async function manejarCancelacion(citaId, boton) {
    const confirmado = window.confirm('¿Estás seguro de que deseas cancelar esta cita? Recuerda que debe ser con al menos 2 horas de anticipación.');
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

/**
 * Formatea "2026-11-20T14:30:00" -> "20/11/2026 a las 2:30 PM" sin usar Date UTC.
 */
function formatearFechaHora(isoSinZona) {
    const [fechaParte, horaParte] = isoSinZona.split('T');
    const [yyyy, mm, dd] = fechaParte.split('-');
    const [horasStr, minutosStr] = horaParte.split(':');

    let horas = parseInt(horasStr, 10);
    const sufijo = horas >= 12 ? 'PM' : 'AM';
    if (horas === 0) horas = 12;
    else if (horas > 12) horas -= 12;

    return `${dd}/${mm}/${yyyy} a las ${horas}:${minutosStr} ${sufijo}`;
}