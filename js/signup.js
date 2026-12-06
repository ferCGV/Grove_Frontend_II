// js/signup.js — Registro de clientes
// Flujo: POST /users -> login automático (POST /auth/token) -> index.html
import { API_BASE_URL } from './api.js';

const CLIENTES_URL = `${API_BASE_URL}/users`;
const LOGIN_URL = `${API_BASE_URL}/auth/token`;

const form = document.querySelector('#form');
const alertBox = document.querySelector('#form-alert');
const btnConfirm = document.querySelector('#confirm');
const inputs = {
    nombre: document.querySelector('#nombre'),
    email: document.querySelector('#email'),
    telefono: document.querySelector('#telefono'),
    password: document.querySelector('#contraseña')
};

async function LoginUser(email, password, loginUrl) {
    const response = await fetch(loginUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({
            username: email,
            password: password
        })
    });

    const data = await leerJSON(response);

    if (!response.ok) {
        console.log('Error en el login:', data);
        return false;
    }

    localStorage.setItem('token', data.access_token);
    return true;
}

async function leerJSON(response) {
    try {
        return await response.json();
    } catch {
        return null;
    }
}

function mostrarError(mensaje) {
    alertBox.textContent = mensaje;
    alertBox.hidden = false;
}

function ocultarError() {
    alertBox.hidden = true;
    alertBox.textContent = '';
}

function mensajeDeError(status, data) {
    if (Array.isArray(data?.detail)) {
        return `Revisa los datos: ${data.detail.map((d) => d.msg).join(', ')}`;
    }
    if (typeof data?.detail === 'string') return data.detail;
    if (status >= 500) return 'No se pudo crear la cuenta. Es posible que ese correo ya esté registrado.';
    return 'No se pudo crear la cuenta. Inténtalo de nuevo.';
}

/**
 * Valida en el navegador antes de llamar al backend y marca los campos inválidos.
 */
function validar() {
    const errores = [];
    Object.values(inputs).forEach((input) => input.removeAttribute('aria-invalid'));

    const marcar = (input, mensaje) => {
        input.setAttribute('aria-invalid', 'true');
        errores.push({ input, mensaje });
    };

    if (!inputs.nombre.value.trim()) marcar(inputs.nombre, 'Escribe tu nombre.');
    if (!inputs.email.validity.valid) marcar(inputs.email, 'Escribe un correo electrónico válido.');
    if (!/^\d{10}$/.test(inputs.telefono.value.trim())) marcar(inputs.telefono, 'El teléfono debe tener 10 dígitos.');
    if (!inputs.password.value) marcar(inputs.password, 'Escribe una contraseña.');

    if (errores.length) {
        mostrarError(errores.map((e) => e.mensaje).join(' '));
        errores[0].input.focus();
        return false;
    }
    return true;
}

async function CreateClient(e) {
    e.preventDefault();
    ocultarError();
    if (!validar()) return;

    const nombre = inputs.nombre.value.trim();
    const email = inputs.email.value.trim();
    const telefono = inputs.telefono.value.trim();
    const password = inputs.password.value;

    const client = {
        nombre: nombre,
        telefono: telefono,
        password: password,
        email: email,
    };

    const textoOriginal = btnConfirm.textContent;
    btnConfirm.disabled = true;
    btnConfirm.textContent = 'Creando cuenta...';

    try {
        const response = await fetch(CLIENTES_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(client)
        });

        const data = await leerJSON(response);

        if (!response.ok) {
            console.log('Error en el registro:', data);
            mostrarError(mensajeDeError(response.status, data));
            return;
        }

        const loggedIn = await LoginUser(email, password, LOGIN_URL);
        if (loggedIn) {
            window.location.href = 'index.html';
        } else {
            // La cuenta se creó pero el login automático falló: lo mandamos a iniciar sesión
            window.location.href = 'login.html';
        }
    } catch {
        mostrarError('No se pudo conectar con el servidor. Verifica que el backend esté encendido.');
    } finally {
        btnConfirm.disabled = false;
        btnConfirm.textContent = textoOriginal;
    }
}

// Mostrar / ocultar contraseña
const togglePass = document.querySelector('#toggle-pass');
togglePass.addEventListener('click', () => {
    const visible = inputs.password.type === 'text';
    inputs.password.type = visible ? 'password' : 'text';
    togglePass.textContent = visible ? 'Mostrar' : 'Ocultar';
    togglePass.setAttribute('aria-pressed', String(!visible));
    togglePass.setAttribute('aria-label', visible ? 'Mostrar contraseña' : 'Ocultar contraseña');
});

// Solo dígitos en el teléfono
inputs.telefono.addEventListener('input', () => {
    inputs.telefono.value = inputs.telefono.value.replace(/\D/g, '').slice(0, 10);
});

form.addEventListener('submit', CreateClient);
