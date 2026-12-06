// js/admin/citas.js
// Importamos el cliente HTTP compartido (dos niveles arriba: ../../js/api.js)
import { apiFetch, requireAuth, showAlert, hideAlert } from '../api.js';
import { escaparHTML, confirmarAccion } from './admin-common.js';

// Iconos SVG en línea (trazo heredado de currentColor)
const ICONS = {
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    done: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    note: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
    cancel: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>'
};
const icono = (nombre) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[nombre]}</svg>`;
const fmtDia = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

// Estado global de la pantalla
const state = {
    rawAppointments: [],     // Lista cruda traída de GET /appointments (filtrada en API por fecha/barbero)
    usersMap: new Map(),     // Diccionario id -> { nombre, telefono, ... }
    barbersMap: new Map(),   // Diccionario id -> { name, activo, ... }
    servicesMap: new Map(),  // Diccionario id -> { name, price, ... }
    activeCitaModal: null,   // Cita actualmente abierta en el modal de reprogramar o notas
    selectedNewSlotISO: ''   // Horario ISO sin zona horaria elegido al reprogramar
};

// Referencias al DOM principal
const alertBox = document.getElementById('alert-box');
const loadingIndicator = document.getElementById('loading-indicator');
const emptyState = document.getElementById('empty-state');
const tableWrapper = document.getElementById('table-wrapper');
const tbody = document.getElementById('appointments-tbody');

// Contadores de resumen
const statTotal = document.getElementById('stat-total');
const statPendiente = document.getElementById('stat-pendiente');
const statConfirmada = document.getElementById('stat-confirmada');
const statCompletada = document.getElementById('stat-completada');
const statCancelada = document.getElementById('stat-cancelada');

// Controles de filtro
const filtroFecha = document.getElementById('filtro-fecha');
const loadMoreBox = document.getElementById('load-more');
const loadMoreInfo = document.getElementById('load-more-info');
const btnLoadMore = document.getElementById('btn-load-more');
btnLoadMore.addEventListener('click', () => mostrarMasCitas());
const filtroBarbero = document.getElementById('filtro-barbero');
const filtroEstado = document.getElementById('filtro-estado');
const filtroCliente = document.getElementById('filtro-cliente');
const btnLimpiarFiltros = document.getElementById('btn-limpiar-filtros');
const statusTabs = document.querySelectorAll('#status-tabs .status-tab');

// Referencias Modal Reprogramar
const modalReprogramar = document.getElementById('modal-reprogramar');
const formReprogramar = document.getElementById('form-reprogramar');
const reprogCitaId = document.getElementById('reprog-cita-id');
const reprogInfo = document.getElementById('reprog-info');
const reprogAlert = document.getElementById('reprog-alert');
const reprogFecha = document.getElementById('reprog-fecha');
const reprogSundayWarn = document.getElementById('reprog-sunday-warn');
const reprogSlots = document.getElementById('reprog-slots');
const btnGuardarReprog = document.getElementById('btn-guardar-reprog');

// Referencias Modal Notas
const modalNotas = document.getElementById('modal-notas');
const formNotas = document.getElementById('form-notas');
const notasCitaId = document.getElementById('notas-cita-id');
const notasTextarea = document.getElementById('notas-textarea');
const btnGuardarNotas = document.getElementById('btn-guardar-notas');

document.addEventListener('DOMContentLoaded', async () => {
    // 1. Si no existe token en localStorage, redirige de inmediato a /login.html
    if (!requireAuth()) return;

    configurarEventosGlobales();

    try {
        // 2. Verificamos rol 'admin' antes de cargar información sensible
        const usuarioActual = await apiFetch('/users/me', {}, true);
        if (usuarioActual.rol !== 'admin') {
            window.location.href = '/index.html';
            return;
        }

        // 3. Cargamos en paralelo los catálogos para cruzar IDs (clientes, barberos y servicios)
        await cargarCatalogos();

        // 4. Cargamos las citas iniciales (sin filtros de API aún)
        await cargarCitasDesdeAPI();
    } catch (error) {
        loadingIndicator.hidden = true;
        showAlert(alertBox, error.message);
    }
});

/**
 * Descarga usuarios, todos los barberos y todos los servicios en paralelo,
 * y los guarda en estructuras Map() para cruzar nombres al instante.
 */
async function cargarCatalogos() {
    const [usuarios, barberos, servicios] = await Promise.all([
        apiFetch('/users', {}, true),
        apiFetch('/barbers/'),
        apiFetch('/services/')
    ]);

    state.usersMap = new Map(usuarios.map(u => [u.id, u]));
    state.barbersMap = new Map(barberos.map(b => [b.id, b]));
    state.servicesMap = new Map(servicios.map(s => [s.id, s]));

    // Llenamos el <select> del filtro de barberos
    barberos.forEach(barbero => {
        const option = document.createElement('option');
        option.value = barbero.id;
        option.textContent = barbero.activo ? barbero.name : `${barbero.name} (Inactivo)`;
        filtroBarbero.appendChild(option);
    });
}

/**
 * Consulta GET /appointments aplicando los filtros soportados por el backend (fecha y barbero_id).
 */
async function cargarCitasDesdeAPI() {
    loadingIndicator.hidden = false;
    tableWrapper.hidden = true;
    emptyState.hidden = true;

    try {
        const params = new URLSearchParams();
        if (filtroFecha.value) params.append('fecha', filtroFecha.value);
        if (filtroBarbero.value) params.append('barbero_id', filtroBarbero.value);

        const queryString = params.toString() ? `?${params.toString()}` : '';
        const citas = await apiFetch(`/appointments${queryString}`, {}, true);

        // Ordenamos cronológicamente por fecha/hora de inicio (más próximas o recientes arriba)
        citas.sort((a, b) => b.inicio.localeCompare(a.inicio));
        state.rawAppointments = citas;

        aplicarFiltrosLocalesYRenderizar();
    } catch (error) {
        loadingIndicator.hidden = true;
        showAlert(alertBox, error.message);
    }
}

/**
 * Filtra en el navegador por estado y por nombre de cliente sobre las citas ya descargadas,
 * actualiza las tarjetas de resumen y dibuja la tabla.
 */
function aplicarFiltrosLocalesYRenderizar() {
    loadingIndicator.hidden = true;

    const estadoBuscado = filtroEstado.value.toLowerCase();
    const textoCliente = filtroCliente.value.trim().toLowerCase();

    // 1. Filtro por cliente (afecta conteos y lista)
    const citasPorCliente = state.rawAppointments.filter(cita => {
        // Filtro por nombre de cliente (cruzando cliente_id con usersMap)
        if (textoCliente) {
            const cliente = state.usersMap.get(cita.cliente_id);
            const nombreCliente = (cliente?.nombre || '').toLowerCase();
            if (!nombreCliente.includes(textoCliente)) {
                return false;
            }
        }

        return true;
    });

    // 2. Filtro por estado (solo afecta la lista; las pestañas muestran el conteo de cada estado)
    const citasFiltradas = estadoBuscado
        ? citasPorCliente.filter(cita => cita.estado.toLowerCase() === estadoBuscado)
        : citasPorCliente;

    sincronizarPestanas();
    actualizarResumen(citasPorCliente);
    renderizarTabla(citasFiltradas);
}

/**
 * Marca como activa la pestaña de estado que coincide con el filtro actual.
 */
function sincronizarPestanas() {
    statusTabs.forEach(tab => {
        const activa = tab.dataset.estado === filtroEstado.value;
        tab.classList.toggle('active', activa);
        tab.setAttribute('aria-pressed', activa);
    });
}

/**
 * Actualiza los contadores de las pestañas (con el filtro de cliente aplicado).
 */
function actualizarResumen(citas) {
    let pendientes = 0;
    let confirmadas = 0;
    let completadas = 0;
    let canceladas = 0;

    citas.forEach(c => {
        const est = c.estado.toLowerCase();
        if (est === 'pendiente') pendientes++;
        else if (est === 'confirmada') confirmadas++;
        else if (est === 'completada') completadas++;
        else if (est === 'cancelada') canceladas++;
    });

    statTotal.textContent = citas.length;
    statPendiente.textContent = pendientes;
    statConfirmada.textContent = confirmadas;
    statCompletada.textContent = completadas;
    statCancelada.textContent = canceladas;
}

/**
 * Construye las filas de la tabla. Cada <td> lleva data-label para verse como tarjeta en móvil.
 */
// La tabla se dibuja por bloques: con un año de historial pintar miles de filas a la vez
// deja la página pesada. Conteos, búsqueda y filtros siguen usando la lista completa.
const FILAS_POR_BLOQUE = 100;
const tabla = { citas: [], mostradas: 0, ultimoDia: '', citasPorDia: new Map() };

function renderizarTabla(citas) {
    tbody.innerHTML = '';
    tabla.citas = citas;
    tabla.mostradas = 0;
    tabla.ultimoDia = '';

    if (citas.length === 0) {
        tableWrapper.hidden = true;
        emptyState.hidden = false;
        loadMoreBox.hidden = true;
        return;
    }

    emptyState.hidden = true;
    tableWrapper.hidden = false;

    tabla.citasPorDia = new Map();
    citas.forEach(c => {
        const d = c.inicio.split('T')[0];
        tabla.citasPorDia.set(d, (tabla.citasPorDia.get(d) || 0) + 1);
    });

    mostrarMasCitas();
}

function mostrarMasCitas() {
    const hasta = Math.min(tabla.mostradas + FILAS_POR_BLOQUE, tabla.citas.length);
    const fragmento = document.createDocumentFragment();
    for (let i = tabla.mostradas; i < hasta; i++) {
        agregarFilaCita(tabla.citas[i], fragmento);
    }
    tbody.appendChild(fragmento);
    tabla.mostradas = hasta;

    const restantes = tabla.citas.length - hasta;
    loadMoreBox.hidden = restantes === 0;
    loadMoreInfo.textContent = `Mostrando ${hasta.toLocaleString('es-MX')} de ${tabla.citas.length.toLocaleString('es-MX')} citas`;
    btnLoadMore.textContent = `Mostrar ${Math.min(FILAS_POR_BLOQUE, restantes)} más`;
}

function agregarFilaCita(cita, destino) {
    const cliente = state.usersMap.get(cita.cliente_id);
    const barbero = state.barbersMap.get(cita.barbero_id);
    const servicio = state.servicesMap.get(cita.servicio_id);

    const nombreCliente = cliente ? cliente.nombre : `Cliente #${cita.cliente_id}`;
    const telCliente = cliente?.telefono ? cliente.telefono : 'Sin teléfono';
    const nombreBarbero = barbero ? barbero.name : `Barbero #${cita.barbero_id}`;
    const nombreServicio = servicio ? servicio.name : `Servicio #${cita.servicio_id}`;
    const precio = cita.precio ?? servicio?.price;

    const estadoNorm = cita.estado.toLowerCase();
    // Regla de negocio: citas canceladas o completadas no se pueden modificar
    const esModificable = estadoNorm !== 'cancelada' && estadoNorm !== 'completada';

    // Separador por día (la lista ya viene ordenada por fecha)
    const dia = cita.inicio.split('T')[0];
    if (dia !== tabla.ultimoDia) {
        tabla.ultimoDia = dia;
        const total = tabla.citasPorDia.get(dia);
        const [y, m, d] = dia.split('-').map(Number);
        const trDia = document.createElement('tr');
        trDia.className = 'day-row';
        trDia.innerHTML = `
            <td colspan="7">
                <span class="day-title">${escaparHTML(fmtDia.format(new Date(y, m - 1, d)))}</span>
                <span class="day-count">${total} cita${total === 1 ? '' : 's'}</span>
            </td>`;
        destino.appendChild(trDia);
    }

    // Acción principal según el estado; el resto como botones de icono
    let accionPrincipal = '';
    if (estadoNorm === 'pendiente') {
        accionPrincipal = `<button type="button" class="btn-act btn-confirm" data-action="confirmar">${icono('check')}<span>Confirmar</span></button>`;
    } else if (estadoNorm === 'confirmada') {
        accionPrincipal = `<button type="button" class="btn-act btn-complete" data-action="completar">${icono('done')}<span>Completar</span></button>`;
    }

    const tr = document.createElement('tr');
    tr.className = `appt-row row-${estadoNorm}`;
    tr.innerHTML = `
        <td data-label="Horario" class="cell-time">
            <div>
                <span class="time-start">${formatearHora(cita.inicio)}</span>
                <span class="time-range">hasta ${formatearHora(cita.fin)} · ${formatearFechaCorta(cita.inicio)}</span>
            </div>
        </td>
        <td data-label="Cliente">
            <div class="cell-client">
                <span class="avatar" aria-hidden="true">${escaparHTML(iniciales(nombreCliente))}</span>
                <span class="client-info">
                    <strong>${escaparHTML(nombreCliente)}</strong>
                    <span class="client-phone">#${cita.id} · ${escaparHTML(telCliente)}</span>
                </span>
            </div>
        </td>
        <td data-label="Servicio">
            <div>
                <span class="service-name">${escaparHTML(nombreServicio)}</span>
                ${precio != null ? `<span class="service-price">$${Number(precio).toLocaleString('es-MX')}</span>` : ''}
            </div>
        </td>
        <td data-label="Barbero">${escaparHTML(nombreBarbero)}</td>
        <td data-label="Estado">
            <span class="status-badge status-${estadoNorm}">${escaparHTML(cita.estado)}</span>
        </td>
        <td data-label="Notas" class="notes-cell" ${cita.notas ? `title="${escaparHTML(cita.notas)}"` : ''}>${cita.notas ? escaparHTML(cita.notas) : '<span class="muted">—</span>'}</td>
        <td data-label="Acciones" class="cell-actions">
            <div class="actions-group">
                ${accionPrincipal}
                ${esModificable && estadoNorm === 'pendiente' ? `<button type="button" class="btn-act btn-icon" data-action="completar" title="Marcar como completada" aria-label="Completar">${icono('done')}</button>` : ''}
                ${esModificable ? `<button type="button" class="btn-act btn-icon" data-action="reprogramar" title="Reprogramar" aria-label="Reprogramar">${icono('calendar')}</button>` : ''}
                ${esModificable ? `<button type="button" class="btn-act btn-icon" data-action="notas" title="Editar notas" aria-label="Editar notas">${icono('note')}</button>` : ''}
                ${esModificable ? `<button type="button" class="btn-act btn-icon btn-cancel" data-action="cancelar" title="Cancelar cita" aria-label="Cancelar cita">${icono('cancel')}</button>` : ''}
                <button type="button" class="btn-act btn-icon btn-delete" data-action="eliminar" title="Eliminar definitivamente" aria-label="Eliminar">${icono('trash')}</button>
            </div>
        </td>
    `;

    // Asignamos eventos a los botones generados en esta fila
    const botones = tr.querySelectorAll('button[data-action]');
    botones.forEach(btn => {
        btn.addEventListener('click', () => manejarAccionFila(btn.dataset.action, cita, btn));
    });

    destino.appendChild(tr);
}

/**
 * Enruta cada botón de acción de la tabla hacia su petición HTTP correspondiente.
 */
async function manejarAccionFila(accion, cita, boton) {
    hideAlert(alertBox);

    if (accion === 'reprogramar') {
        abrirModalReprogramar(cita);
        return;
    }

    if (accion === 'notas') {
        abrirModalNotas(cita);
        return;
    }

    if (accion === 'cancelar') {
        const ok = await confirmarAccion({
            titulo: `Cancelar cita #${cita.id}`,
            mensaje: '¿Seguro que deseas cancelar esta cita? El horario quedará libre para otros clientes.',
            textoConfirmar: 'Cancelar cita'
        });
        if (!ok) return;
        await ejecutarPeticionFila(
            boton,
            () => apiFetch(`/appointments/${cita.id}/cancel`, { method: 'PATCH' }, true),
            `Cita #${cita.id} cancelada correctamente.`
        );
        return;
    }

    if (accion === 'eliminar') {
        const ok = await confirmarAccion({
            titulo: `Eliminar cita #${cita.id}`,
            mensaje: '¿Eliminar definitivamente esta cita?',
            aviso: 'Esta acción no se puede deshacer.',
            textoConfirmar: 'Eliminar definitivamente'
        });
        if (!ok) return;
        await ejecutarPeticionFila(
            boton,
            () => apiFetch(`/appointments/${cita.id}`, { method: 'DELETE' }, true),
            `Cita #${cita.id} eliminada definitivamente.`
        );
        return;
    }

    if (accion === 'confirmar') {
        await ejecutarPeticionFila(
            boton,
            () => apiFetch(`/appointments/${cita.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ estado: 'confirmada' })
            }, true),
            `Cita #${cita.id} confirmada.`
        );
        return;
    }

    if (accion === 'completar') {
        await ejecutarPeticionFila(
            boton,
            () => apiFetch(`/appointments/${cita.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ estado: 'completada' })
            }, true),
            `Cita #${cita.id} marcada como completada.`
        );
    }
}

/**
 * Ejecuta una petición de fila deshabilitando el botón para evitar doble clic
 * y maneja el caso 404 (si otro admin ya eliminó la cita).
 */
async function ejecutarPeticionFila(boton, promesaApi, mensajeExito) {
    boton.disabled = true;
    try {
        await promesaApi();
        showAlert(alertBox, mensajeExito, 'success');
        await cargarCitasDesdeAPI();
    } catch (error) {
        if (error.status === 404) {
            showAlert(alertBox, 'Esta cita ya no existe (posiblemente fue eliminada). Actualizando lista...', 'error');
            await cargarCitasDesdeAPI();
        } else {
            showAlert(alertBox, error.message, 'error');
            boton.disabled = false;
        }
    }
}

/* ==========================================================================
   LÓGICA DEL MODAL: REPROGRAMAR CITA
   ========================================================================== */

function abrirModalReprogramar(cita) {
    state.activeCitaModal = cita;
    state.selectedNewSlotISO = '';

    const cliente = state.usersMap.get(cita.cliente_id);
    const barbero = state.barbersMap.get(cita.barbero_id);
    const servicio = state.servicesMap.get(cita.servicio_id);

    reprogCitaId.textContent = `#${cita.id}`;
    reprogInfo.textContent = `Cliente: ${cliente?.nombre || cita.cliente_id} | Barbero: ${barbero?.name || cita.barbero_id} | Servicio: ${servicio?.name || cita.servicio_id}`;
    
    hideAlert(reprogAlert);
    reprogSundayWarn.hidden = true;
    btnGuardarReprog.disabled = true;
    reprogSlots.innerHTML = '<p class="helper-text">Selecciona una fecha válida para ver horarios libres.</p>';

    // Configuramos mínimo de fecha usando la fecha LOCAL del navegador (sin toISOString)
    reprogFecha.min = obtenerFechaLocalHoy();
    reprogFecha.value = '';

    modalReprogramar.showModal();
}

reprogFecha.addEventListener('change', async () => {
    hideAlert(reprogAlert);
    state.selectedNewSlotISO = '';
    btnGuardarReprog.disabled = true;

    const valorFecha = reprogFecha.value;
    if (!valorFecha) return;

    // Validación de domingo en hora local
    const [y, m, d] = valorFecha.split('-').map(Number);
    const fechaLocal = new Date(y, m - 1, d);
    if (fechaLocal.getDay() === 0) {
        reprogSundayWarn.hidden = false;
        reprogFecha.value = '';
        reprogSlots.innerHTML = '';
        return;
    }

    reprogSundayWarn.hidden = true;
    await cargarHorariosModal(valorFecha);
});

async function cargarHorariosModal(fechaStr) {
    const cita = state.activeCitaModal;
    if (!cita) return;

    reprogSlots.innerHTML = '<p class="helper-text">Consultando disponibilidad...</p>';

    try {
        const params = new URLSearchParams({
            barbero_id: cita.barbero_id,
            servicio_id: cita.servicio_id,
            fecha: fechaStr
        });

        const data = await apiFetch(`/appointments/availability?${params.toString()}`);
        const horarios = data.horarios_disponibles || [];

        reprogSlots.innerHTML = '';
        if (horarios.length === 0) {
            reprogSlots.innerHTML = '<p class="warning-inline">No hay horarios libres para ese día.</p>';
            return;
        }

        horarios.forEach(isoSinZona => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'slot-btn';
            btn.textContent = formatearHora(isoSinZona);

            btn.addEventListener('click', () => {
                reprogSlots.querySelectorAll('.slot-btn').forEach(b => b.classList.remove('selected'));
                btn.classList.add('selected');
                state.selectedNewSlotISO = isoSinZona; // Se guarda exacto sin 'Z'
                btnGuardarReprog.disabled = false;
            });

            reprogSlots.appendChild(btn);
        });
    } catch (error) {
        reprogSlots.innerHTML = '';
        showAlert(reprogAlert, error.message);
    }
}

formReprogramar.addEventListener('submit', async (e) => {
    e.preventDefault(); // Evita que <form method="dialog"> cierre el modal antes de esperar la API
    if (!state.activeCitaModal || !state.selectedNewSlotISO) return;

    hideAlert(reprogAlert);
    btnGuardarReprog.disabled = true;
    const textoOriginal = btnGuardarReprog.textContent;
    btnGuardarReprog.textContent = 'Guardando...';

    try {
        await apiFetch(`/appointments/${state.activeCitaModal.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ inicio: state.selectedNewSlotISO })
        }, true);

        modalReprogramar.close();
        showAlert(alertBox, `Cita #${state.activeCitaModal.id} reprogramada con éxito.`, 'success');
        await cargarCitasDesdeAPI();
    } catch (error) {
        if (error.status === 409) {
            // Alguien ocupó ese horario justo antes -> avisamos y recargamos horarios libres
            showAlert(reprogAlert, error.message);
            state.selectedNewSlotISO = '';
            await cargarHorariosModal(reprogFecha.value);
        } else if (error.status === 404) {
            modalReprogramar.close();
            showAlert(alertBox, 'La cita ya no existe. Actualizando lista...');
            await cargarCitasDesdeAPI();
        } else {
            showAlert(reprogAlert, error.message);
        }
    } finally {
        btnGuardarReprog.textContent = textoOriginal;
        btnGuardarReprog.disabled = !state.selectedNewSlotISO;
    }
});

/* ==========================================================================
   LÓGICA DEL MODAL: EDITAR NOTAS
   ========================================================================== */

function abrirModalNotas(cita) {
    state.activeCitaModal = cita;
    notasCitaId.textContent = `#${cita.id}`;
    notasTextarea.value = cita.notas || '';
    btnGuardarNotas.disabled = false;
    modalNotas.showModal();
}

formNotas.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.activeCitaModal) return;

    btnGuardarNotas.disabled = true;
    const textoOriginal = btnGuardarNotas.textContent;
    btnGuardarNotas.textContent = 'Guardando...';

    const textoLimpio = notasTextarea.value.trim();

    try {
        await apiFetch(`/appointments/${state.activeCitaModal.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ notas: textoLimpio.length > 0 ? textoLimpio : null })
        }, true);

        modalNotas.close();
        showAlert(alertBox, `Notas de la cita #${state.activeCitaModal.id} actualizadas.`, 'success');
        await cargarCitasDesdeAPI();
    } catch (error) {
        modalNotas.close();
        if (error.status === 404) {
            showAlert(alertBox, 'La cita ya no existe. Actualizando lista...');
            await cargarCitasDesdeAPI();
        } else {
            showAlert(alertBox, error.message);
        }
    } finally {
        btnGuardarNotas.textContent = textoOriginal;
        btnGuardarNotas.disabled = false;
    }
});

/* ==========================================================================
   EVENTOS DE FILTROS, CIERRE DE MODALES Y UTILIDADES DE FECHA
   ========================================================================== */

function configurarEventosGlobales() {
    // Cerrar sesión
    document.getElementById('btn-logout').addEventListener('click', (e) => {
        e.preventDefault();
        localStorage.removeItem('token');
        window.location.href = '/login.html';
    });

    // Filtros que consultan directamente a FastAPI
    filtroFecha.addEventListener('change', cargarCitasDesdeAPI);
    filtroBarbero.addEventListener('change', cargarCitasDesdeAPI);

    // Filtros instantáneos en el navegador
    filtroEstado.addEventListener('change', aplicarFiltrosLocalesYRenderizar);
    filtroCliente.addEventListener('input', aplicarFiltrosLocalesYRenderizar);

    // Pestañas de estado: escriben en el select y reutilizan su mismo flujo
    statusTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            filtroEstado.value = tab.dataset.estado;
            aplicarFiltrosLocalesYRenderizar();
        });
    });

    // Botón limpiar filtros
    btnLimpiarFiltros.addEventListener('click', () => {
        filtroFecha.value = '';
        filtroBarbero.value = '';
        filtroEstado.value = '';
        filtroCliente.value = '';
        cargarCitasDesdeAPI();
    });

    // Botones de cerrar modales (<button data-close="id-modal">)
    document.querySelectorAll('[data-close]').forEach(btn => {
        btn.addEventListener('click', () => {
            const dialog = document.getElementById(btn.dataset.close);
            if (dialog) dialog.close();
        });
    });
}

/**
 * "Ana María López" -> "AM"
 */
function iniciales(nombre) {
    return nombre.trim().split(/\s+/).slice(0, 2).map(p => p[0] || '').join('').toUpperCase();
}

/**
 * Devuelve la fecha local actual en formato AAAA-MM-DD sin conversión a UTC.
 */
function obtenerFechaLocalHoy() {
    const hoy = new Date();
    const yyyy = hoy.getFullYear();
    const mm = String(hoy.getMonth() + 1).padStart(2, '0');
    const dd = String(hoy.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

/**
 * "2026-11-20T10:30:00" -> "20/11/2026"
 */
function formatearFechaCorta(isoSinZona) {
    const [fechaParte] = isoSinZona.split('T');
    const [yyyy, mm, dd] = fechaParte.split('-');
    return `${dd}/${mm}/${yyyy}`;
}

/**
 * "2026-11-20T14:30:00" -> "2:30 PM"
 */
function formatearHora(isoSinZona) {
    const [, horaParte] = isoSinZona.split('T');
    const [horasStr, minutosStr] = horaParte.split(':');
    let horas = parseInt(horasStr, 10);
    const sufijo = horas >= 12 ? 'PM' : 'AM';

    if (horas === 0) horas = 12;
    else if (horas > 12) horas -= 12;

    return `${horas}:${minutosStr} ${sufijo}`;
}