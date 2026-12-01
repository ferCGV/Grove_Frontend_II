const API_BASE_URL = 'http://127.0.0.1:8000';
const LOGIN_URL = `${API_BASE_URL}/auth/token`;

const form = document.querySelector('.login-form');

export default async function LoginUser(email, password, loginUrl) {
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
    return true;
}

async function ConfirmLogin(e) {
    e.preventDefault();

    const email = document.querySelector('.email').value.trim();
    const password = document.querySelector('.password').value;

    const loggedIn = await LoginUser(email, password, LOGIN_URL);

    if (loggedIn) {
        window.location.href = 'index.html';
    } else {
        alert('Correo o contraseña incorrectos');
    }
}

form.addEventListener('submit', ConfirmLogin);