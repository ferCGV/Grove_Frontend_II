// js/api.js

// URL del backend en FastAPI.
// En la computadora (localhost, 127.0.0.1 o abriendo el archivo directamente) se usa el backend local;
// publicada en internet, la página usa el backend desplegado en Render.
const BACKEND_LOCAL = 'http://127.0.0.1:8000';
const BACKEND_PRODUCCION = 'https://grove-api-mcot.onrender.com';
const ES_LOCAL = ['localhost', '127.0.0.1', ''].includes(window.location.hostname);
export const API_BASE_URL = ES_LOCAL ? BACKEND_LOCAL : BACKEND_PRODUCCION;
const LOGIN_PAGE_URL = '/login.html';

/**
 * Obtiene el token JWT guardado en localStorage.
 */
export function getToken() {
    return localStorage.getItem('token');
}

/**
 * Verifica si hay sesión activa. Si no hay token, redirige al login.
 * Útil al cargar páginas protegidas como "Mis citas".
 */
export function requireAuth() {
    const token = getToken();
    if (!token) {
        window.location.href = LOGIN_PAGE_URL;
        return false;
    }
    return true;
}

/**
 * Cierra sesión local limpiando el token y mandando al login.
 */
export function handleUnauthorized() {
    localStorage.removeItem('token');
    window.location.href = LOGIN_PAGE_URL;
}

/**
 * Wrapper alrededor de fetch() para unificar headers, JWT y manejo de errores HTTP.
 * @param {string} endpoint - Ruta relativa (ej. '/services/')
 * @param {object} options - Configuración fetch (method, body, etc.)
 * @param {boolean} authRequired - Indica si la ruta exige Authorization: Bearer
 */
export async function apiFetch(endpoint, options = {}, authRequired = false) {
    const headers = {
        'Content-Type': 'application/json',
        ...(options.headers || {})
    };

    if (authRequired) {
        const token = getToken();
        if (!token) {
            handleUnauthorized();
            throw new Error('No hay sesión iniciada.');
        }
        headers['Authorization'] = `Bearer ${token}`;
    }

    let response;
    try {
        response = await fetch(`${API_BASE_URL}${endpoint}`, {
            ...options,
            headers
        });
    } catch (networkError) {
        // Ocurre cuando el servidor FastAPI está apagado o no hay internet
        throw new Error('No se pudo conectar con el servidor. Verifica que el backend esté encendido.');
    }

    // Si el token expiró o es inválido (401), limpiamos y redirigimos
    if (response.status === 401) {
        handleUnauthorized();
        throw new Error('Tu sesión ha expirado. Redirigiendo al login...');
    }

    // Si tiene sesión válida pero no es admin (403), lo regresamos al inicio público
    if (response.status === 403) {
        window.location.href = '/index.html';
        throw new Error('No tienes permisos de administrador.');
    }

    // Intentamos leer el JSON de respuesta (incluso si hubo error 400, 404, 409, 422)
    let data = null;
    try {
        data = await response.json();
    } catch {
        data = null;
    }

    // Si response.ok es false (status fuera del rango 200-299), construimos un error legible
    if (!response.ok) {
        const error = new Error(parseApiError(response.status, data));
        error.status = response.status; // Guardamos el código HTTP (ej. 409) para reacciones específicas
        throw error;
    }

    return data;
}

/**
 * Traduce los formatos de error de FastAPI a texto claro para el usuario.
 */
function parseApiError(status, data) {
    if (status === 422 && Array.isArray(data?.detail)) {
        // En 422, FastAPI devuelve una lista de errores de validación Pydantic
        const campos = data.detail.map(err => err.msg).join(', ');
        return `Datos inválidos: ${campos}`;
    }

    if (typeof data?.detail === 'string') {
        return data.detail;
    }

    if (status === 404) return 'El recurso solicitado (servicio o barbero) no existe.';
    return `Error inesperado del servidor (Código ${status}).`;
}

/**
 * Muestra un mensaje de alerta dentro del contenedor HTML indicado (sin usar alert()).
 */
export function showAlert(containerElement, message, type = 'error') {
    if (!containerElement) return;
    containerElement.textContent = message;
    containerElement.className = `alert-box alert-${type}`;
    containerElement.hidden = false;
    containerElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

export function hideAlert(containerElement) {
    if (!containerElement) return;
    containerElement.hidden = true;
    containerElement.textContent = '';
}