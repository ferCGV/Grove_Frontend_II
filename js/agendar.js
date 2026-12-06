// js/agendar.js
import { apiFetch, getToken, showAlert, hideAlert } from './api.js';

// Estado en memoria de lo que el usuario va eligiendo
const state = {
    services: [],
    barbers: [],
    selectedService: null,
    selectedBarber: null,
    selectedDate: '',     // Formato AAAA-MM-DD local
    selectedSlotISO: ''   // Ej. "2026-11-20T10:00:00" sin zona horaria
};

// Referencias al DOM
const alertBox = document.getElementById('alert-box');
const servicesGrid = document.getElementById('services-grid');
const barbersGrid = document.getElementById('barbers-grid');
const fechaInput = document.getElementById('fecha-input');
const sundayWarning = document.getElementById('sunday-warning');
const slotsContainer = document.getElementById('slots-container');
const notasInput = document.getElementById('notas-input');
const btnConfirmar = document.getElementById('btn-confirmar');

const bookingFlow = document.getElementById('booking-flow');
const bookingSuccess = document.getElementById('booking-success');
const citaResumen = document.getElementById('cita-resumen');
const btnNuevaCita = document.getElementById('btn-nueva-cita');

document.addEventListener('DOMContentLoaded', async () => {
    actualizarNavbarSesion();
    configurarSelectorFecha();
    await Promise.all([cargarServicios(), cargarBarberos()]);
});

/**
 * Muestra "Mis citas" en el navbar si existe un token guardado.
 */
function actualizarNavbarSesion() {
    const token = getToken();
    const linkMisCitas = document.getElementById('nav-mis-citas');
    const linkLogin = document.getElementById('nav-login');

    if (token) {
        linkMisCitas.hidden = false;
        linkLogin.textContent = 'Cerrar sesión';
        linkLogin.href = '#';
        linkLogin.addEventListener('click', (e) => {
            e.preventDefault();
            localStorage.removeItem('token');
            window.location.reload();
        });
    }
}

/**
 * Configura el input date usando estrictamente la fecha LOCAL del navegador
 * (evita el desfase de zona horaria de toISOString()).
 */
function configurarSelectorFecha() {
    const hoy = new Date();
    const yyyy = hoy.getFullYear();
    const mm = String(hoy.getMonth() + 1).padStart(2, '0');
    const dd = String(hoy.getDate()).padStart(2, '0');
    
    // Bloquea fechas anteriores a hoy en el calendario nativo
    fechaInput.min = `${yyyy}-${mm}-${dd}`;

    fechaInput.addEventListener('change', () => {
        hideAlert(alertBox);
        state.selectedSlotISO = ''; // Al cambiar fecha, invalidamos la hora previa
        actualizarBotonConfirmar();

        const valor = fechaInput.value; // "AAAA-MM-DD"
        if (!valor) {
            state.selectedDate = '';
            return;
        }

        // Parseamos manualmente para evitar que new Date("AAAA-MM-DD") lo interprete como UTC
        const [year, month, day] = valor.split('-').map(Number);
        const fechaLocal = new Date(year, month - 1, day);

        // getDay() devuelve 0 para Domingo
        if (fechaLocal.getDay() === 0) {
            sundayWarning.hidden = false;
            fechaInput.value = '';
            state.selectedDate = '';
            slotsContainer.innerHTML = '<p class="placeholder-text">Elige un día de lunes a sábado.</p>';
            return;
        }

        sundayWarning.hidden = true;
        state.selectedDate = valor;
        intentarCargarHorarios();
    });
}

async function cargarServicios() {
    try {
        state.services = await apiFetch('/services/');
        renderServicios();
        preseleccionarServicioDesdeURL();
    } catch (error) {
        servicesGrid.innerHTML = '';
        showAlert(alertBox, error.message);
    }
}

/**
 * Si se llega desde una tarjeta del inicio (agendar.html?servicio=ID), deja ese servicio elegido.
 */
function preseleccionarServicioDesdeURL() {
    const id = Number(new URLSearchParams(window.location.search).get('servicio'));
    if (!id) return;
    const index = state.services.findIndex(s => s.id === id);
    if (index === -1) return; // El servicio ya no existe: el usuario elige normalmente
    const card = servicesGrid.querySelectorAll('.option-card')[index];
    if (card) card.click();
}

function renderServicios() {
    if (state.services.length === 0) {
        servicesGrid.innerHTML = '<p class="placeholder-text">No hay servicios registrados.</p>';
        return;
    }

    servicesGrid.innerHTML = '';
    state.services.forEach(servicio => {
        const card = document.createElement('div');
        card.className = 'option-card';
        card.innerHTML = `
            <div>
                <h4>${servicio.name}</h4>
                <p>${servicio.description || 'Servicio profesional de barbería.'}</p>
            </div>
            <div class="option-meta">
                <span>$${servicio.price}</span>
                <span>${servicio.duracion_minutos} min</span>
            </div>
        `;

        card.addEventListener('click', () => {
            document.querySelectorAll('#services-grid .option-card').forEach(c => c.classList.remove('selected'));
            card.classList.add('selected');
            
            state.selectedService = servicio;
            state.selectedSlotISO = ''; // Reiniciar hora porque la duración puede cambiar
            actualizarBotonConfirmar();
            intentarCargarHorarios();
        });

        servicesGrid.appendChild(card);
    });
}

async function cargarBarberos() {
    try {
        state.barbers = await apiFetch('/barbers/?activo=true');
        renderBarberos();
    } catch (error) {
        barbersGrid.innerHTML = '';
        showAlert(alertBox, error.message);
    }
}

function renderBarberos() {
    if (state.barbers.length === 0) {
        barbersGrid.innerHTML = '<p class="placeholder-text">No hay barberos activos en este momento.</p>';
        return;
    }

    barbersGrid.innerHTML = '';
    state.barbers.forEach(barbero => {
        const card = document.createElement('div');
        card.className = 'option-card';
        card.innerHTML = `
            <div>
                <h4>${barbero.name}</h4>
                <p>${barbero.especialidad ? `Especialidad: ${barbero.especialidad}` : 'Barbero profesional'}</p>
            </div>
            <div class="option-meta">
                <span>Disponible</span>
            </div>
        `;

        card.addEventListener('click', () => {
            document.querySelectorAll('#barbers-grid .option-card').forEach(c => c.classList.remove('selected'));
            card.classList.add('selected');

            state.selectedBarber = barbero;
            state.selectedSlotISO = '';
            actualizarBotonConfirmar();
            intentarCargarHorarios();
        });

        barbersGrid.appendChild(card);
    });
}

/**
 * Consulta la disponibilidad solo cuando los 3 requisitos están completos.
 */
async function intentarCargarHorarios() {
    if (!state.selectedService || !state.selectedBarber || !state.selectedDate) {
        return;
    }

    slotsContainer.innerHTML = '<p class="loading-text">Buscando horarios disponibles...</p>';
    hideAlert(alertBox);

    try {
        const params = new URLSearchParams({
            barbero_id: state.selectedBarber.id,
            servicio_id: state.selectedService.id,
            fecha: state.selectedDate
        });

        const data = await apiFetch(`/appointments/availability?${params.toString()}`);
        renderHorarios(data.horarios_disponibles || []);
    } catch (error) {
        slotsContainer.innerHTML = '';
        showAlert(alertBox, error.message);
    }
}

function renderHorarios(horariosISO) {
    slotsContainer.innerHTML = '';

    if (horariosISO.length === 0) {
        slotsContainer.innerHTML = '<p class="warning-inline">No hay horarios libres para esta fecha con este barbero. Intenta otro día.</p>';
        return;
    }

    horariosISO.forEach(isoString => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'slot-btn';
        // Mostramos formato amigable (ej. 9:30 AM) pero guardamos el ISO exacto
        btn.textContent = formatearHoraAmigable(isoString);

        btn.addEventListener('click', () => {
            document.querySelectorAll('.slot-btn').forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            state.selectedSlotISO = isoString; // Valor exacto sin Z para el POST
            actualizarBotonConfirmar();
        });

        slotsContainer.appendChild(btn);
    });
}

/**
 * Convierte "2026-11-20T14:30:00" -> "2:30 PM" sin alterar zona horaria.
 */
function formatearHoraAmigable(isoSinZona) {
    const [, horaParte] = isoSinZona.split('T');
    const [horasStr, minutosStr] = horaParte.split(':');
    let horas = parseInt(horasStr, 10);
    const sufijo = horas >= 12 ? 'PM' : 'AM';
    
    if (horas === 0) horas = 12;
    else if (horas > 12) horas -= 12;

    return `${horas}:${minutosStr} ${sufijo}`;
}

function actualizarBotonConfirmar() {
    const listo = Boolean(
        state.selectedService &&
        state.selectedBarber &&
        state.selectedDate &&
        state.selectedSlotISO
    );
    btnConfirmar.disabled = !listo;
}

// Envío de la cita al backend
btnConfirmar.addEventListener('click', async () => {
    hideAlert(alertBox);

    // Si el usuario no tiene token, apiFetch redirigirá automáticamente a /login.html
    const notasTexto = notasInput.value.trim();
    const payload = {
        barbero_id: state.selectedBarber.id,
        servicio_id: state.selectedService.id,
        inicio: state.selectedSlotISO,
        notas: notasTexto.length > 0 ? notasTexto : null
    };

    // Deshabilitamos el botón para evitar doble clic / citas duplicadas
    btnConfirmar.disabled = true;
    const textoOriginal = btnConfirmar.textContent;
    btnConfirmar.textContent = 'Agendando...';

    try {
        const citaCreada = await apiFetch('/appointments', {
            method: 'POST',
            body: JSON.stringify(payload)
        }, true); // true = envía Authorization: Bearer <token>

        mostrarResumenExito(citaCreada);
    } catch (error) {
        showAlert(alertBox, error.message);

        // Caso especial 409: alguien ganó ese horario justo antes -> recargamos horarios libres
        if (error.status === 409) {
            state.selectedSlotISO = '';
            await intentarCargarHorarios();
        }
    } finally {
        btnConfirmar.textContent = textoOriginal;
        actualizarBotonConfirmar();
    }
});

function mostrarResumenExito(cita) {
    bookingFlow.hidden = true;
    bookingSuccess.hidden = false;

    citaResumen.innerHTML = `
        <p><strong>Folio:</strong> #${cita.id}</p>
        <p><strong>Servicio:</strong> ${state.selectedService.name} ($${state.selectedService.price})</p>
        <p><strong>Barbero:</strong> ${state.selectedBarber.name}</p>
        <p><strong>Fecha:</strong> ${state.selectedDate}</p>
        <p><strong>Hora:</strong> ${formatearHoraAmigable(cita.inicio)}</p>
        ${cita.notas ? `<p><strong>Notas:</strong> ${cita.notas}</p>` : ''}
    `;
}

btnNuevaCita.addEventListener('click', () => {
    state.selectedSlotISO = '';
    notasInput.value = '';
    bookingSuccess.hidden = true;
    bookingFlow.hidden = false;
    intentarCargarHorarios();
});