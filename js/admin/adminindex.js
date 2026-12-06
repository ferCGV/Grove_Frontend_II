// js/admin/adminindex.js — Inicio del panel de administración
import { apiFetch, showAlert } from '../api.js';
import { verificarAccesoAdmin, configurarUIAdmin, escaparHTML, confirmarAccion } from './admin-common.js';

const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
const fmtHoy = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtMes = new Intl.DateTimeFormat('es-MX', { month: 'long' });
const $ = (id) => document.getElementById(id);
const alertBox = $('alert-box');

document.addEventListener('DOMContentLoaded', async () => {
    configurarUIAdmin();
    configurarLogout();

    let admin;
    try {
        // Solo administradores: si no lo es, verificarAccesoAdmin redirige
        admin = await verificarAccesoAdmin();
        if (!admin) return;
    } catch (error) {
        document.body.classList.remove('home-locked');
        showAlert(alertBox, error.message);
        return;
    }

    document.body.classList.remove('home-locked');
    pintarBienvenida(admin);
    requestAnimationFrame(() => document.body.classList.add('home-ready'));

    // Cada bloque carga por separado: si uno falla, los demás siguen visibles
    cargarIndicadores();
    cargarAgenda();
});

function configurarLogout() {
    const link = document.querySelector('.LogOut');
    if (!link) return;
    link.addEventListener('click', async (e) => {
        e.preventDefault();
        const ok = await confirmarAccion({
            titulo: 'Cerrar sesión',
            mensaje: '¿Estás seguro de que deseas cerrar tu sesión?',
            textoConfirmar: 'Cerrar sesión'
        });
        if (ok) {
            localStorage.removeItem('token');
            window.location.href = '/index.html';
        }
    });
}

function hoyISO() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function pintarBienvenida(admin) {
    const hora = new Date().getHours();
    const saludo = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';
    const nombre = (admin.nombre || '').trim().split(/\s+/)[0];
    $('saludo').textContent = nombre ? `${saludo}, ${nombre}` : saludo;
    $('hoy-label').textContent = fmtHoy.format(new Date());
}

async function cargarIndicadores() {
    try {
        const [hoy, mes] = await Promise.all([
            apiFetch('/stats/summary?periodo=dia', {}, true),
            apiFetch('/stats/summary?periodo=mes', {}, true)
        ]);
        const activasHoy = hoy.total_citas - hoy.citas_por_estado.cancelada;
        $('kpi-hoy').textContent = activasHoy;
        $('kpi-hoy-sub').textContent = hoy.citas_por_estado.cancelada
            ? `${hoy.citas_por_estado.cancelada} cancelada${hoy.citas_por_estado.cancelada === 1 ? '' : 's'}`
            : 'Sin cancelaciones';
        $('kpi-pendientes').textContent = hoy.citas_por_estado.pendiente;
        $('kpi-ingresos-mes').textContent = money.format(mes.ingresos);
        $('kpi-ingresos-sub').textContent = `${mes.citas_atendidas} citas cobradas en ${fmtMes.format(new Date())}`;
        $('kpi-clientes-mes').textContent = mes.clientes_atendidos;
    } catch (error) {
        showAlert(alertBox, `No se pudieron cargar los indicadores: ${error.message}`);
    }
}

async function cargarAgenda() {
    const loading = $('agenda-loading');
    const empty = $('agenda-empty');
    const list = $('agenda-list');

    try {
        const [citas, usuarios, servicios, barberos] = await Promise.all([
            apiFetch(`/appointments?fecha=${hoyISO()}`, {}, true),
            apiFetch('/users', {}, true),
            apiFetch('/services/'),
            apiFetch('/barbers/')
        ]);
        const users = new Map(usuarios.map((u) => [u.id, u]));
        const services = new Map(servicios.map((s) => [s.id, s]));
        const barbers = new Map(barberos.map((b) => [b.id, b]));

        const activas = citas
            .filter((c) => c.estado !== 'cancelada')
            .sort((a, b) => a.inicio.localeCompare(b.inicio));

        loading.hidden = true;
        if (activas.length === 0) {
            empty.hidden = false;
            return;
        }

        const ahora = new Date();
        const MAX = 6;
        list.innerHTML = activas.slice(0, MAX).map((c) => {
            const hora = c.inicio.split('T')[1].slice(0, 5);
            const fin = c.fin.split('T')[1].slice(0, 5);
            const [h, m] = hora.split(':').map(Number);
            const yaPaso = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), h, m) < ahora;
            const cliente = users.get(c.cliente_id)?.nombre || `Cliente #${c.cliente_id}`;
            const servicio = services.get(c.servicio_id)?.name || `Servicio #${c.servicio_id}`;
            const barbero = barbers.get(c.barbero_id)?.name || `Barbero #${c.barbero_id}`;
            return `
                <li class="agenda-item${yaPaso ? ' is-past' : ''}">
                    <span class="agenda-time"><strong>${hora}</strong><small>${fin}</small></span>
                    <span class="agenda-info">
                        <strong>${escaparHTML(cliente)}</strong>
                        <small>${escaparHTML(servicio)} · ${escaparHTML(barbero)}</small>
                    </span>
                    <span class="status-badge status-${escaparHTML(c.estado)}">${escaparHTML(c.estado)}</span>
                </li>`;
        }).join('');

        if (activas.length > MAX) {
            list.insertAdjacentHTML('beforeend',
                `<li class="agenda-more"><a href="citas.html">+${activas.length - MAX} citas más hoy</a></li>`);
        }
        list.hidden = false;
    } catch (error) {
        loading.hidden = true;
        showAlert(alertBox, `No se pudo cargar la agenda: ${error.message}`);
    }
}
