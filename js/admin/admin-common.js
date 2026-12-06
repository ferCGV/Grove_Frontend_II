// js/admin/admin-common.js
import { apiFetch, requireAuth, handleUnauthorized } from '../api.js';
import '../notifications.js'; // campana de notificaciones en todas las páginas admin

/**
 * Verifica que exista sesión activa y que el usuario tenga rol 'admin'.
 * Si no es admin, redirige a /index.html.
 */
export async function verificarAccesoAdmin() {
    if (!requireAuth()) return null;

    const usuario = await apiFetch('/users/me', {}, true);
    if (usuario.rol !== 'admin') {
        window.location.href = '/index.html';
        return null;
    }
    return usuario;
}

/**
 * Configura el botón de cerrar sesión y los botones que cierran modales (<button data-close="id">).
 */
export function configurarUIAdmin() {
    const btnLogout = document.getElementById('btn-logout');
    if (btnLogout) {
        btnLogout.addEventListener('click', (e) => {
            e.preventDefault();
            handleUnauthorized();
        });
    }

    document.querySelectorAll('[data-close]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const modal = document.getElementById(btn.dataset.close);
            if (modal) modal.close();
        });
    });
}

/**
 * Escapa caracteres especiales para evitar inyección HTML (XSS) al pintar datos de la API.
 */
export function escaparHTML(valor) {
    if (valor === null || valor === undefined) return '';
    return String(valor)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

/**
 * Abre el modal de confirmación compartido (<dialog id="modal-confirmar">)
 * y devuelve una Promesa que resuelve a true si el usuario confirma o false si cancela.
 */
export function confirmarAccion({
    titulo = 'Confirmar acción',
    mensaje = '¿Estás seguro?',
    aviso = '',
    textoConfirmar = 'Confirmar'
}) {
    const modal = document.getElementById('modal-confirmar');
    const titleEl = document.getElementById('confirm-title');
    const msgEl = document.getElementById('confirm-message');
    const warnEl = document.getElementById('confirm-warning');
    const btnOk = document.getElementById('btn-confirm-ok');
    const btnCancel = document.getElementById('btn-confirm-cancel');

    titleEl.textContent = titulo;
    msgEl.textContent = mensaje;

    if (aviso) {
        warnEl.textContent = aviso;
        warnEl.hidden = false;
    } else {
        warnEl.textContent = '';
        warnEl.hidden = true;
    }

    btnOk.textContent = textoConfirmar;
    btnOk.disabled = false;

    return new Promise((resolve) => {
        let resuelto = false;
        const limpiarYResolver = (resultado) => {
            if (resuelto) return;
            resuelto = true;
            btnOk.removeEventListener('click', onConfirm);
            btnCancel.removeEventListener('click', onCancel);
            modal.removeEventListener('cancel', onCancel);
            modal.removeEventListener('close', onCancel);
            if (modal.open) modal.close();
            resolve(resultado);
        };

        const onConfirm = () => limpiarYResolver(true);
        const onCancel = () => limpiarYResolver(false);

        btnOk.addEventListener('click', onConfirm);
        btnCancel.addEventListener('click', onCancel);
        modal.addEventListener('cancel', onCancel); // Por si cierra con la tecla ESC
        // Cualquier otro cierre (p. ej. un botón data-close) cuenta como "cancelar";
        // así no quedan listeners colgados que confirmen una acción vieja más tarde.
        modal.addEventListener('close', onCancel);

        modal.showModal();
    });
}