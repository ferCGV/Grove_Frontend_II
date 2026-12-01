// js/admin/barberos.js
import { apiFetch, showAlert, hideAlert } from '../api.js';
import {
    verificarAccesoAdmin,
    configurarUIAdmin,
    escaparHTML,
    confirmarAccion
} from './admin-common.js';

const state = {
    barberos: [],          // Lista traída desde GET /barbers/ (según filtro de estado)
    barberoEditando: null  // Objeto original en modo edición (null en creación)
};

// Referencias al DOM
const alertBox = document.getElementById('alert-box');
const loadingIndicator = document.getElementById('loading-indicator');
const emptyState = document.getElementById('empty-state');
const tableWrapper = document.getElementById('table-wrapper');
const tbody = document.getElementById('barberos-tbody');
const filtroEstado = document.getElementById('filtro-estado');
const filtroNombre = document.getElementById('filtro-nombre');

// Referencias al Modal de Barbero
const modalBarbero = document.getElementById('modal-barbero');
const modalTitulo = document.getElementById('modal-barbero-titulo');
const modalAlert = document.getElementById('modal-barbero-alert');
const formBarbero = document.getElementById('form-barbero');
const inputNombre = document.getElementById('barbero-nombre');
const inputEspecialidad = document.getElementById('barbero-especialidad');
const inputActivo = document.getElementById('barbero-activo');
const btnGuardar = document.getElementById('btn-guardar-barbero');

document.addEventListener('DOMContentLoaded', async () => {
    configurarUIAdmin();
    configurarEventos();

    try {
        // 1. Verificar sesión y rol admin
        const admin = await verificarAccesoAdmin();
        if (!admin) return;

        // 2. Cargar barberos iniciales
        await cargarBarberos();
    } catch (error) {
        loadingIndicator.hidden = true;
        showAlert(alertBox, error.message);
    }
});

function configurarEventos() {
    document.getElementById('btn-nuevo-barbero').addEventListener('click', abrirModalCrear);
    // El filtro por estado consulta directamente a la API (?activo=true|false)
    filtroEstado.addEventListener('change', cargarBarberos);
    // La búsqueda por nombre filtra localmente en el navegador
    filtroNombre.addEventListener('input', filtrarLocalYRenderizar);
    formBarbero.addEventListener('submit', manejarGuardarBarbero);
}

/**
 * Consulta GET /barbers/ aplicando el parámetro opcional ?activo=true o ?activo=false.
 */
async function cargarBarberos() {
    loadingIndicator.hidden = false;
    tableWrapper.hidden = true;
    emptyState.hidden = true;

    try {
        const estadoVal = filtroEstado.value;
        const endpoint = estadoVal !== ''
            ? `/barbers/?activo=${encodeURIComponent(estadoVal)}`
            : '/barbers/';

        const lista = await apiFetch(endpoint);
        state.barberos = Array.isArray(lista) ? lista : [];
        filtrarLocalYRenderizar();
    } catch (error) {
        loadingIndicator.hidden = true;
        showAlert(alertBox, error.message);
    }
}

/**
 * Filtra por nombre sobre la lista ya descargada y dibuja la tabla/tarjetas.
 */
function filtrarLocalYRenderizar() {
    loadingIndicator.hidden = true;
    const termino = filtroNombre.value.trim().toLowerCase();

    const filtrados = state.barberos.filter((b) =>
        b.name.toLowerCase().includes(termino)
    );

    tbody.innerHTML = '';

    if (filtrados.length === 0) {
        tableWrapper.hidden = true;
        emptyState.textContent = termino
            ? `No hay barberos que coincidan con "${filtroNombre.value.trim()}".`
            : 'No se encontraron barberos con el filtro seleccionado.';
        emptyState.hidden = false;
        return;
    }

    emptyState.hidden = true;
    tableWrapper.hidden = false;

    filtrados.forEach((barbero) => {
        const especialidadHTML = barbero.especialidad
            ? escaparHTML(barbero.especialidad)
            : '<span class="specialty-empty">Sin especialidad</span>';

        const estadoBadgeHTML = barbero.activo
            ? '<span class="status-badge status-activo">Activo</span>'
            : '<span class="status-badge status-inactivo">Inactivo</span>';

        const textoToggle = barbero.activo ? 'Desactivar' : 'Activar';
        const claseToggle = barbero.activo ? 'btn-deactivate' : 'btn-activate';

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td data-label="ID">#${barbero.id}</td>
            <td data-label="Nombre"><strong>${escaparHTML(barbero.name)}</strong></td>
            <td data-label="Especialidad">${especialidadHTML}</td>
            <td data-label="Estado">${estadoBadgeHTML}</td>
            <td data-label="Acciones">
                <div class="actions-group">
                    <button type="button" class="btn-act btn-edit" data-action="editar">Editar</button>
                    <button type="button" class="btn-act ${claseToggle}" data-action="toggle">${textoToggle}</button>
                    <button type="button" class="btn-act btn-delete" data-action="eliminar">Eliminar</button>
                </div>
            </td>
        `;

        tr.querySelector('[data-action="editar"]').addEventListener('click', () => {
            abrirModalEditar(barbero);
        });

        tr.querySelector('[data-action="toggle"]').addEventListener('click', (e) => {
            alternarEstadoBarbero(barbero, e.currentTarget);
        });

        tr.querySelector('[data-action="eliminar"]').addEventListener('click', (e) => {
            eliminarBarbero(barbero, e.currentTarget);
        });

        tbody.appendChild(tr);
    });
}

function abrirModalCrear() {
    state.barberoEditando = null;
    modalTitulo.textContent = 'Nuevo barbero';
    btnGuardar.textContent = 'Crear barbero';
    formBarbero.reset();
    inputActivo.checked = true; // Por defecto activo = true
    hideAlert(modalAlert);
    modalBarbero.showModal();
}

function abrirModalEditar(barbero) {
    state.barberoEditando = barbero;
    modalTitulo.textContent = `Editar barbero #${barbero.id}`;
    btnGuardar.textContent = 'Guardar cambios';

    inputNombre.value = barbero.name;
    inputEspecialidad.value = barbero.especialidad || '';
    inputActivo.checked = Boolean(barbero.activo);

    hideAlert(modalAlert);
    modalBarbero.showModal();
}

/**
 * Envía POST /barbers/ al crear, o PATCH /barbers/{id} enviando SOLO los campos que cambiaron.
 */
async function manejarGuardarBarbero(e) {
    e.preventDefault();
    hideAlert(modalAlert);

    const name = inputNombre.value.trim();
    const espRaw = inputEspecialidad.value.trim();
    const especialidad = espRaw.length > 0 ? espRaw : null;
    const activo = inputActivo.checked;

    if (!name) {
        showAlert(modalAlert, 'El nombre del barbero es obligatorio.', 'error');
        return;
    }

    btnGuardar.disabled = true;
    const textoOriginal = btnGuardar.textContent;
    btnGuardar.textContent = 'Guardando...';

    try {
        if (!state.barberoEditando) {
            // MODO CREAR: POST /barbers/
            await apiFetch('/barbers/', {
                method: 'POST',
                body: JSON.stringify({ name, especialidad, activo })
            }, true);

            modalBarbero.close();
            showAlert(alertBox, `Barbero "${name}" registrado correctamente.`, 'success');
            await cargarBarberos();
        } else {
            // MODO EDITAR: comparamos contra el original para enviar solo lo modificado
            const original = state.barberoEditando;
            const especialidadOriginal = original.especialidad || null;
            const cambios = {};

            if (name !== original.name) cambios.name = name;
            if (especialidad !== especialidadOriginal) cambios.especialidad = especialidad;
            if (activo !== Boolean(original.activo)) cambios.activo = activo;

            if (Object.keys(cambios).length === 0) {
                modalBarbero.close();
                showAlert(alertBox, 'No se realizaron cambios en el barbero.', 'success');
                return;
            }

            await apiFetch(`/barbers/${original.id}`, {
                method: 'PATCH',
                body: JSON.stringify(cambios)
            }, true);

            modalBarbero.close();
            showAlert(alertBox, `Barbero "${name}" actualizado correctamente.`, 'success');
            await cargarBarberos();
        }
    } catch (err) {
        if (err.status === 404) {
            modalBarbero.close();
            showAlert(alertBox, 'El barbero ya no existe. Actualizando lista...', 'error');
            await cargarBarberos();
        } else {
            showAlert(modalAlert, err.message, 'error');
        }
    } finally {
        btnGuardar.disabled = false;
        btnGuardar.textContent = textoOriginal;
    }
}

/**
 * Botón rápido para activar o desactivar un barbero sin abrir el modal de edición.
 */
async function alternarEstadoBarbero(barbero, boton) {
    hideAlert(alertBox);
    const nuevoEstado = !barbero.activo;
    boton.disabled = true;

    try {
        await apiFetch(`/barbers/${barbero.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ activo: nuevoEstado })
        }, true);

        const accionTexto = nuevoEstado ? 'activado' : 'desactivado';
        showAlert(alertBox, `Barbero "${barbero.name}" ${accionTexto} correctamente.`, 'success');
        await cargarBarberos();
    } catch (err) {
        if (err.status === 404) {
            showAlert(alertBox, 'El barbero ya no existe. Actualizando lista...', 'error');
            await cargarBarberos();
        } else {
            showAlert(alertBox, err.message, 'error');
            boton.disabled = false;
        }
    }
}

/**
 * Elimina definitivamente al barbero advirtiendo antes que lo normal es desactivarlo.
 * Si responde 409 (tiene citas), sugiere desactivarlo.
 */
async function eliminarBarbero(barbero, boton) {
    hideAlert(alertBox);

    const confirmado = await confirmarAccion({
        titulo: `Eliminar definitivamente a "${barbero.name}"`,
        mensaje: `¿Seguro que deseas borrar de forma permanente a "${barbero.name}"?`,
        aviso: 'Recomendación: lo normal es desactivar al barbero para que deje de aparecer a los clientes sin perder el historial de sus citas.',
        textoConfirmar: 'Sí, eliminar definitivamente'
    });

    if (!confirmado) return;

    boton.disabled = true;
    try {
        await apiFetch(`/barbers/${barbero.id}`, { method: 'DELETE' }, true);
        showAlert(alertBox, `Barbero "${barbero.name}" eliminado definitivamente.`, 'success');
        await cargarBarberos();
    } catch (err) {
        if (err.status === 409) {
            showAlert(
                alertBox,
                `${err.message} Como tiene citas registradas, te sugerimos usar el botón "Desactivar" para conservar su historial.`,
                'error'
            );
            boton.disabled = false;
        } else if (err.status === 404) {
            showAlert(alertBox, 'El barbero ya no existe. Actualizando lista...', 'error');
            await cargarBarberos();
        } else {
            showAlert(alertBox, err.message, 'error');
            boton.disabled = false;
        }
    }
}