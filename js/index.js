const nav = document.querySelector('.nav-links');
const register = document.querySelector('.linregister');
const login = document.querySelector('.linlogin');

const CURRENT_USER_URL = 'http://127.0.0.1:8000/users/me';

async function current_user() {
    const token = localStorage.getItem('token');

    const response = await fetch(CURRENT_USER_URL, {
        method: 'GET',
        headers: {
            'Authorization': `Bearer ${token}`
        }
    });

    if (!response.ok) {
        // Token inválido, vencido o falso: se descarta
        localStorage.removeItem('token');
        return null;
    }

    return await response.json();
}

function isAdmin(rol) {
    return rol === 'admin';
}

function showGuestLinks() {
    register.style.display = 'inline';
    login.style.display = 'inline';
}

function addLogoutLink() {
    const logoutLink = document.createElement('a');
    logoutLink.textContent = 'Cerrar Sesion';
    logoutLink.style.cursor = 'pointer';
    nav.appendChild(logoutLink);

    logoutLink.addEventListener('click', (e) => {
        e.preventDefault();
        const confirmLogout = confirm('¿Estás seguro de que deseas cerrar tu sesión?');
        if (confirmLogout) {
            localStorage.removeItem('token');
            window.location.href = 'index.html';
        }
    });
}

async function LoadPage() {
    const token = localStorage.getItem('token');

    if (!token || token === 'undefined') {
        localStorage.removeItem('token');
        showGuestLinks();
        return;
    }

    const userData = await current_user();

    if (!userData) {
        showGuestLinks();
        return;
    }

    if (isAdmin(userData.rol)) {
        window.location.href = '/pages/admin/adminindex.html';
        return;
    }

    register.style.display = 'none';
    login.style.display = 'none';
    addLogoutLink();
}

LoadPage();

document.addEventListener('DOMContentLoaded', () => {
    const token = localStorage.getItem('token');
    const linkMisCitas = document.getElementById('nav-mis-citas');
    const linkLogin = document.querySelector('.linlogin');
    const linkRegister = document.querySelector('.linregister');

    if (token && linkMisCitas) {
        linkMisCitas.hidden = false;
        // Opcional: ocultar "Registrarse" y cambiar "Iniciar sesión" si ya entró
        if (linkRegister) linkRegister.hidden = true;
        if (linkLogin) {
            linkLogin.textContent = 'Cerrar sesión';
            linkLogin.href = '#';
            linkLogin.addEventListener('click', (e) => {
                e.preventDefault();
                localStorage.removeItem('token');
                window.location.reload();
            });
        }
    }
});