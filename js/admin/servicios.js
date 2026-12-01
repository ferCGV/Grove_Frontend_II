// js/admin/servicios.js
import { apiFetch, showAlert, hideAlert } from '../api.js';
import {
    verificarAccesoAdmin,
    configurarUIAdmin,
    escaparHTML,
    confirmarAccion
} from './admin-common.js';

const state = {
    servicios: [],          // Lista completa descargada de GET /services/
    servicioEditando: null  // Objeto original cuando se edita (null si se está creando)
};

// Referencias al DOM
const alertBox = document.getElementById('alert-box');
const loadingIndicator = document.getElementById('loading-indicator');
const emptyState = document.getElementById('empty-state');
const tableWrapper = document.getElementById('table-wrapper');
const tbody = document.getElementById('servicios-tbody');
const filtroNombre = document.getElementById('filtro-nombre');

// Referencias al Modal de Servicio
const modalServicio = document.getElementById('modal-servicio');
const modalTitulo = document.getElementById('modal-servicio-titulo');
const modalAlert = document.getElementById('modal-servicio-alert');
const formServicio = document.getElementById('form-servicio');
const inputNombre = document.getElementById('servicio-nombre');
const inputDescripcion = document.getElementById('servicio-descripcion');
const inputPrecio = document.getElementById('servicio-precio');
const inputDuracion = document.getElementById('servicio-duracion');
const duracionSugerencia = document.getElementById('duracion-sugerencia');
const btnGuardar = document.getElementById('btn-guardar-servicio');

document.addEventListener('DOMContentLoaded', async () => {
    configurarUIAdmin();
    configurarEventos();

    try {
        // 1. Validar sesión y rol admin
        const admin = await verificarAccesoAdmin();
        if (!admin) return;

        // 2. Cargar catálogo de servicios
        await cargarServicios();
    } catch (error) {
        loadingIndicator.hidden = true;
        showAlert(alertBox, error.message);
    }
});

function configurarEventos() {
    document.getElementById('btn-nuevo-servicio').addEventListener('click', abrirModalCrear);
    filtroNombre.addEventListener('input', filtrarYRenderizar);
    formServicio.addEventListener('submit', manejarGuardarServicio);

    // Aviso informativo en tiempo real si la duración no es múltiplo de 30 (sin bloquear)
    inputDuracion.addEventListener('input', actualizarAvisoMultiplo30);
}

/**
 * Descarga todos los servicios desde GET /services/ (ruta pública con barra final).
 */
async function cargarServicios() {
    loadingIndicator.hidden = false;
    tableWrapper.hidden = true;
    emptyState.hidden = true;

    try {
        const lista = await apiFetch('/services/');
        state.servicios = Array.isArray(lista) ? lista : [];
        filtrarYRenderizar();
    } catch (error) {
        loadingIndicator.hidden = true;
        showAlert(alertBox, error.message);
    }
}

/**
 * Filtra en el navegador por el texto escrito en el buscador y dibuja la tabla/tarjetas.
 */
function filtrarYRenderizar() {
    loadingIndicator.hidden = true;
    const termino = filtroNombre.value.trim().toLowerCase();

    const filtrados = state.servicios.filter((s) =>
        s.name.toLowerCase().includes(termino)
    );

    tbody.innerHTML = '';

    if (filtrados.length === 0) {
        tableWrapper.hidden = true;
        emptyState.textContent = termino
            ? `No hay servicios que coincidan con "${filtroNombre.value.trim()}".`
            : 'No hay servicios registrados todavía. Crea el primero con "+ Nuevo servicio".';
        emptyState.hidden = false;
        return;
    }

    emptyState.hidden = true;
    tableWrapper.hidden = false;

    filtrados.forEach((servicio) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td data-label="ID">#${servicio.id}</td>
            <td data-label="Nombre"><strong>${escaparHTML(servicio.name)}</strong></td>
            <td data-label="Descripción" class="desc-cell">${escaparHTML(servicio.description)}</td>
            <td data-label="Precio"><span class="price-badge">$${Number(servicio.price).toFixed(2)}</span></td>
            <td data-label="Duración"><span class="duration-badge">${servicio.duracion_minutos} min</span></td>
            <td data-label="Acciones">
                <div class="actions-group">
                    <button type="button" class="btn-act btn-edit" data-action="editar">Editar</button>
                    <button type="button" class="btn-act btn-delete" data-action="eliminar">Eliminar</button>
                </div>
            </td>
        `;

        tr.querySelector('[data-action="editar"]').addEventListener('click', () => {
            abrirModalEditar(servicio);
        });

        tr.querySelector('[data-action="eliminar"]').addEventListener('click', (e) => {
            eliminarServicio(servicio, e.currentTarget);
        });

        tbody.appendChild(tr);
    });
}

function abrirModalCrear() {
    state.servicioEditando = null;
    modalTitulo.textContent = 'Nuevo servicio';
    btnGuardar.textContent = 'Crear servicio';
    formServicio.reset();
    hideAlert(modalAlert);
    actualizarAvisoMultiplo30();
    modalServicio.showModal();
}

function abrirModalEditar(servicio) {
    state.servicioEditando = servicio;
    modalTitulo.textContent = `Editar servicio #${servicio.id}`;
    btnGuardar.textContent = 'Guardar cambios';

    inputNombre.value = servicio.name;
    inputDescripcion.value = servicio.description;
    inputPrecio.value = servicio.price;
    inputDuracion.value = servicio.duracion_minutos;

    hideAlert(modalAlert);
    actualizarAvisoMultiplo30();
    modalServicio.showModal();
}

function actualizarAvisoMultiplo30() {
    const valor = Number(inputDuracion.value);
    if (valor > 0 && Number.isInteger(valor) && valor % 30 !== 0) {
        duracionSugerencia.classList.add('is-non-multiple');
        duracionSugerencia.textContent = `Sugerencia: ${valor} min no es múltiplo de 30 (los turnos inician cada 30 min). Puedes guardarlo así si lo necesitas.`;
    } else {
        duracionSugerencia.classList.remove('is-non-multiple');
        duracionSugerencia.textContent = 'Sugerencia: los horarios se generan cada 30 minutos (ej. 30, 60, 90), aunque puedes guardar cualquier duración entera mayor a 0.';
    }
}

/**
 * Valida los campos en el navegador antes de llamar a la API.
 */
function validarFormularioServicio() {
    const name = inputNombre.value.trim();
    const description = inputDescripcion.value.trim();
    const price = Number(inputPrecio.value);
    const duracion = Number(inputDuracion.value);

    if (!name) return { error: 'El nombre del servicio es obligatorio.' };
    if (!description) return { error: 'La descripción del servicio es obligatoria.' };
    if (inputPrecio.value.trim() === '' || Number.isNaN(price) || price < 0) {
        return { error: 'El precio debe ser un número mayor o igual a 0.' };
    }
    if (inputDuracion.value.trim() === '' || !Number.isInteger(duracion) || duracion <= 0) {
        return { error: 'La duración debe ser un número entero mayor que 0.' };
    }

    return {
        datos: {
            name,
            description,
            price,
            duracion_minutos: duracion
        }
    };
}

/**
 * Envía POST /services/ al crear, o PATCH /services/{id} enviando SOLO los campos modificados.
 */
async function manejarGuardarServicio(e) {
    e.preventDefault();
    hideAlert(modalAlert);

    const { error, datos } = validarFormularioServicio();
    if (error) {
        showAlert(modalAlert, error, 'error');
        return;
    }

    btnGuardar.disabled = true;
    const textoOriginal = btnGuardar.textContent;
    btnGuardar.textContent = 'Guardando...';

    try {
        if (!state.servicioEditando) {
            // MODO CREAR: POST /services/
            await apiFetch('/services/', {
                method: 'POST',
                body: JSON.stringify(datos)
            }, true);

            modalServicio.close();
            showAlert(alertBox, `Servicio "${datos.name}" creado correctamente.`, 'success');
            await cargarServicios();
        } else {
            // MODO EDITAR: detectamos únicamente los campos que cambiaron
            const original = state.servicioEditando;
            const cambios = {};

            if (datos.name !== original.name) cambios.name = datos.name;
            if (datos.description !== original.description) cambios.description = datos.description;
            if (datos.price !== Number(original.price)) cambios.price = datos.price;
            if (datos.duracion_minutos !== Number(original.duracion_minutos)) {
                cambios.duracion_minutos = datos.duracion_minutos;
            }

            if (Object.keys(cambios).length === 0) {
                modalServicio.close();
                showAlert(alertBox, 'No se realizaron cambios en el servicio.', 'success');
                return;
            }

            await apiFetch(`/services/${original.id}`, {
                method: 'PATCH',
                body: JSON.stringify(cambios)
            }, true);

            modalServicio.close();
            showAlert(alertBox, `Servicio "${datos.name}" actualizado correctamente.`, 'success');
            await cargarServicios();
        }
    } catch (err) {
        if (err.status === 404) {
            modalServicio.close();
            showAlert(alertBox, 'El servicio ya no existe (posiblemente otro administrador lo eliminó). Actualizando lista...', 'error');
            await cargarServicios();
        } else {
            showAlert(modalAlert, err.message, 'error');
        }
    } finally {
        btnGuardar.disabled = false;
        btnGuardar.textContent = textoOriginal;
    }
}

/**
 * Elimina un servicio con confirmación y maneja el error 409 si ya tiene citas asociadas.
 */
async function eliminarServicio(servicio, boton) {
    hideAlert(alertBox);

    const confirmado = await confirmarAccion({
        titulo: `Eliminar servicio "${servicio.name}"`,
        mensaje: `¿Seguro que deseas eliminar definitivamente el servicio "${servicio.name}"? Esta acción no se puede deshacer.`,
        textoConfirmar: 'Sí, eliminar'
    });

    if (!confirmado) return;

    boton.disabled = true;
    try {
        await apiFetch(`/services/${servicio.id}`, { method: 'DELETE' }, true);
        showAlert(alertBox, `Servicio "${servicio.name}" eliminado correctamente.`, 'success');
        await cargarServicios();
    } catch (err) {
        if (err.status === 409) {
            showAlert(
                alertBox,
                `${err.message} No se puede borrar un servicio que ya fue utilizado en citas registradas.`,
                'error'
            );
            boton.disabled = false;
        } else if (err.status === 404) {
            showAlert(alertBox, 'El servicio ya no existe. Actualizando lista...', 'error');
            await cargarServicios();
        } else {
            showAlert(alertBox, err.message, 'error');
            boton.disabled = false;
        }
    }
}