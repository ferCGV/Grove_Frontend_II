const API_BASE_URL = 'http://127.0.0.1:8000';
const CLIENTES_URL = `${API_BASE_URL}/users`;
const LOGIN_URL = `${API_BASE_URL}/auth/token`;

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

    const data = await response.json();

    if (!response.ok) {
        console.log('Error en el login:', data);
        return false;
    }

    localStorage.setItem('token', data.access_token);
    console.log('Login exitoso');
    return true;
}

async function CreateClient(e) {
    e.preventDefault();

    const nombre = document.querySelector('#nombre').value.trim();
    const email = document.querySelector('#email').value.trim();
    const telefono = document.querySelector('#telefono').value.trim();
    const password = document.querySelector('#contraseña').value;

    const client = {
        nombre: nombre,
        telefono: telefono,
        password: password,
        email: email,
    };

    const response = await fetch(CLIENTES_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(client)
    });

    const data = await response.json();

    if (!response.ok) {
        console.log('Error en el registro:', data);
        return;
    }

    console.log('Registro exitoso:', data);

    const loggedIn = await LoginUser(email, password, LOGIN_URL);
    if (loggedIn) {
        window.location.href = 'index.html';
    }
}

const form = document.querySelector('#form');
form.addEventListener('submit', CreateClient);