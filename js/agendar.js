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
    construirAtajosFecha();
    actualizarResumenReserva();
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
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'option-card service-option';
        card.setAttribute('aria-pressed', 'false');
        card.innerHTML = `
            <span class="option-check" aria-hidden="true">${ICONO_CHECK}</span>
            <span class="option-body">
                <span class="option-title">${escaparHTML(servicio.name)}</span>
                <span class="option-desc">${escaparHTML(servicio.description || 'Servicio profesional de barbería.')}</span>
            </span>
            <span class="option-meta">
                <span class="option-price">${money.format(servicio.price)}</span>
                <span class="option-duration">${ICONO_RELOJ}${servicio.duracion_minutos} min</span>
            </span>
        `;

        card.addEventListener('click', () => {
            document.querySelectorAll('#services-grid .option-card').forEach(c => {
                c.classList.remove('selected');
                c.setAttribute('aria-pressed', 'false');
            });
            card.classList.add('selected');
            card.setAttribute('aria-pressed', 'true');
            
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
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'option-card barber-option';
        card.setAttribute('aria-pressed', 'false');
        const iniciales = barbero.name.split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
        card.innerHTML = `
            <span class="barber-avatar" aria-hidden="true">${escaparHTML(iniciales)}</span>
            <span class="option-body">
                <span class="option-title">${escaparHTML(barbero.name)}</span>
                <span class="option-desc">${escaparHTML(barbero.especialidad || 'Barbero profesional')}</span>
            </span>
            <span class="option-check" aria-hidden="true">${ICONO_CHECK}</span>
        `;

        card.addEventListener('click', () => {
            document.querySelectorAll('#barbers-grid .option-card').forEach(c => {
                c.classList.remove('selected');
                c.setAttribute('aria-pressed', 'false');
            });
            card.classList.add('selected');
            card.setAttribute('aria-pressed', 'true');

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
        slotsContainer.innerHTML = '<p class="info-inline">No hay horarios libres para esta fecha con este barbero. Prueba otro día u otro barbero.</p>';
        return;
    }

    // Agrupados en mañana y tarde para leerlos más fácil
    const grupos = [
        { titulo: 'Mañana', horas: horariosISO.filter(h => Number(h.split('T')[1].slice(0, 2)) < 12) },
        { titulo: 'Tarde', horas: horariosISO.filter(h => Number(h.split('T')[1].slice(0, 2)) >= 12) }
    ].filter(g => g.horas.length);
    const contenedores = new Map();
    grupos.forEach(g => {
        const bloque = document.createElement('div');
        bloque.className = 'slot-group';
        bloque.innerHTML = `<span class="slot-group-title">${g.titulo} <span>${g.horas.length}</span></span><div class="slots-grid"></div>`;
        g.horas.forEach(h => contenedores.set(h, bloque.querySelector('.slots-grid')));
        slotsContainer.appendChild(bloque);
    });

    horariosISO.forEach(isoString => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'slot-btn';
        btn.setAttribute('aria-pressed', 'false');
        // Mostramos formato amigable (ej. 9:30 AM) pero guardamos el ISO exacto
        btn.textContent = formatearHoraAmigable(isoString);

        btn.addEventListener('click', () => {
            document.querySelectorAll('.slot-btn').forEach(b => {
                b.classList.remove('selected');
                b.setAttribute('aria-pressed', 'false');
            });
            btn.classList.add('selected');
            btn.setAttribute('aria-pressed', 'true');
            state.selectedSlotISO = isoString; // Valor exacto sin Z para el POST
            actualizarBotonConfirmar();
        });

        contenedores.get(isoString).appendChild(btn);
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
    actualizarResumenReserva();
}

// ---------- Presentación: resumen lateral, pasos completados y atajos de fecha ----------

const ICONO_CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const ICONO_RELOJ = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
const fmtFechaResumen = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtChipDia = new Intl.DateTimeFormat('es-MX', { weekday: 'short' });
const fmtChipMes = new Intl.DateTimeFormat('es-MX', { month: 'short' });

function fijarResumen(id, valor) {
    const dd = document.getElementById(id);
    dd.textContent = valor || 'Sin elegir';
    dd.classList.toggle('is-empty', !valor);
    document.querySelector(`.step-card[data-step="${dd.parentElement.dataset.sum}"]`)?.classList.toggle('is-done', Boolean(valor));
}

function actualizarResumenReserva() {
    const s = state.selectedService;
    fijarResumen('sum-servicio', s ? `${s.name} · ${s.duracion_minutos} min` : '');
    fijarResumen('sum-barbero', state.selectedBarber?.name || '');
    let fecha = '';
    if (state.selectedDate) {
        const texto = fmtFechaResumen.format(parseFechaLocal(state.selectedDate));
        fecha = texto.charAt(0).toUpperCase() + texto.slice(1);
    }
    fijarResumen('sum-fecha', fecha);
    fijarResumen('sum-hora', state.selectedSlotISO ? formatearHoraAmigable(state.selectedSlotISO) : '');
    document.getElementById('sum-total').textContent = s ? money.format(s.price) : '—';

    const faltan = [
        !state.selectedService && 'servicio',
        !state.selectedBarber && 'barbero',
        !state.selectedDate && 'fecha',
        !state.selectedSlotISO && 'horario'
    ].filter(Boolean);
    const hint = document.getElementById('confirm-hint');
    if (faltan.length) {
        hint.textContent = `Falta elegir: ${faltan.join(', ')}.`;
    } else if (!getToken()) {
        hint.textContent = 'Te pediremos iniciar sesión para confirmar.';
    } else {
        hint.textContent = 'Recibirás una notificación cuando la barbería la confirme.';
    }
}

/**
 * Atajos para los próximos días hábiles. Solo rellenan el input de fecha y disparan su
 * evento "change", así que la validación y la carga de horarios son las de siempre.
 */
function construirAtajosFecha() {
    const contenedor = document.getElementById('date-chips');
    const dia = new Date();
    dia.setHours(0, 0, 0, 0);
    const chips = [];
    while (chips.length < 8) {
        if (dia.getDay() !== 0) {
            const iso = `${dia.getFullYear()}-${String(dia.getMonth() + 1).padStart(2, '0')}-${String(dia.getDate()).padStart(2, '0')}`;
            const esHoy = chips.length === 0 && dia.toDateString() === new Date().toDateString();
            chips.push(`
                <button type="button" class="date-chip" data-fecha="${iso}" aria-pressed="false"
                        aria-label="${escaparHTML(fmtFechaLarga.format(dia))}">
                    <span class="chip-weekday">${esHoy ? 'Hoy' : fmtChipDia.format(dia).replace('.', '')}</span>
                    <span class="chip-day">${dia.getDate()}</span>
                    <span class="chip-month">${fmtChipMes.format(dia).replace('.', '')}</span>
                </button>`);
        }
        dia.setDate(dia.getDate() + 1);
    }
    contenedor.innerHTML = chips.join('');

    contenedor.addEventListener('click', (e) => {
        const chip = e.target.closest('.date-chip');
        if (!chip) return;
        fechaInput.value = chip.dataset.fecha;
        fechaInput.dispatchEvent(new Event('change'));
    });

    // Refleja en los atajos la fecha elegida (desde un atajo o desde el calendario)
    fechaInput.addEventListener('change', () => {
        contenedor.querySelectorAll('.date-chip').forEach(c => {
            const activo = c.dataset.fecha === fechaInput.value;
            c.classList.toggle('selected', activo);
            c.setAttribute('aria-pressed', String(activo));
        });
        actualizarResumenReserva();
    });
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

const bookingHeader = document.querySelector('.booking-header');
const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 });
const fmtFechaLarga = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtMesCorto = new Intl.DateTimeFormat('es-MX', { month: 'short' });

function escaparHTML(valor) {
    return String(valor ?? '')
        .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

/** "2026-11-20T14:30:00" -> Date local (sin conversión UTC) */
function parseFechaLocal(isoSinZona) {
    const [fechaParte, horaParte = '00:00'] = isoSinZona.split('T');
    const [y, m, d] = fechaParte.split('-').map(Number);
    const [h, min] = horaParte.split(':').map(Number);
    return new Date(y, m - 1, d, h, min);
}

function mostrarResumenExito(cita) {
    bookingFlow.hidden = true;
    bookingHeader.hidden = true;
    bookingSuccess.hidden = false;

    const inicio = parseFechaLocal(cita.inicio);
    const minutos = Math.round((parseFechaLocal(cita.fin) - inicio) / 60000);
    const fechaTexto = fmtFechaLarga.format(inicio);
    const precio = cita.precio ?? state.selectedService.price;
    const estado = (cita.estado || 'pendiente').toLowerCase();
    const estadoTexto = estado === 'pendiente' ? 'Pendiente de confirmación' : estado.charAt(0).toUpperCase() + estado.slice(1);

    citaResumen.innerHTML = `
        <header class="ticket-head">
            <div>
                <span class="ticket-label">Servicio</span>
                <h4>${escaparHTML(state.selectedService.name)}</h4>
            </div>
            <span class="ticket-price">${money.format(precio)}</span>
        </header>

        <div class="ticket-when">
            <div class="when-badge" aria-hidden="true">
                <span class="when-day">${inicio.getDate()}</span>
                <span class="when-month">${fmtMesCorto.format(inicio).replace('.', '')}</span>
            </div>
            <div>
                <p class="when-date">${fechaTexto.charAt(0).toUpperCase() + fechaTexto.slice(1)}</p>
                <p class="when-time">${formatearHoraAmigable(cita.inicio)} – ${formatearHoraAmigable(cita.fin)}</p>
            </div>
        </div>

        <div class="ticket-divider" aria-hidden="true"></div>

        <dl class="ticket-details">
            <div>
                <dt>Barbero</dt>
                <dd>${escaparHTML(state.selectedBarber.name)}</dd>
            </div>
            <div>
                <dt>Duración</dt>
                <dd>${minutos} min</dd>
            </div>
            <div>
                <dt>Folio</dt>
                <dd>#${cita.id}</dd>
            </div>
            <div>
                <dt>Estado</dt>
                <dd><span class="status-pill status-${escaparHTML(estado)}">${escaparHTML(estadoTexto)}</span></dd>
            </div>
        </dl>

        ${cita.notas ? `
        <div class="ticket-notes">
            <span class="ticket-label">Notas</span>
            <p>${escaparHTML(cita.notas)}</p>
        </div>` : ''}
    `;

    window.scrollTo({ top: 0 });
    bookingSuccess.focus({ preventScroll: true });
}

btnNuevaCita.addEventListener('click', () => {
    state.selectedSlotISO = '';
    notasInput.value = '';
    bookingSuccess.hidden = true;
    bookingHeader.hidden = false;
    bookingFlow.hidden = false;
    actualizarBotonConfirmar(); // sin horario elegido, el botón vuelve a deshabilitarse
    intentarCargarHorarios();
});