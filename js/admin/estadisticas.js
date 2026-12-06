// js/admin/estadisticas.js
import { apiFetch, showAlert, hideAlert } from '../api.js';
import { verificarAccesoAdmin, configurarUIAdmin } from './admin-common.js';

// Paleta Grove (mismos tokens que admin-shared.css)
const COLORS = {
    forest: '#003D2B',
    forestLight: '#0E5640',
    sage: '#A8B8A8',
    sageDark: '#6E8270',
    grid: 'rgba(0, 61, 43, 0.07)',
    text: '#7A867F'
};
// Degradado de verde bosque a verde salvia para el ranking de servicios
const SERVICE_SHADES = ['#003D2B', '#1F5844', '#3F735E', '#5F8C77', '#7FA290', '#96AF9E', '#A8B8A8', '#C3CEC3'];

const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 });
const dayFmt = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' });
const longFmt = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });

const state = {
    periodo: 'mes',
    fecha: hoyISO(),
    desde: null,
    hasta: null,
    requestId: 0,
    charts: {}
};

// Referencias al DOM
const $ = (id) => document.getElementById(id);
const alertBox = $('alert-box');
const tabs = $('periodo-tabs');
const thumb = tabs.querySelector('.segmented-thumb');
const inputFecha = $('fecha-ref');
const inputDesde = $('fecha-desde');
const inputHasta = $('fecha-hasta');
const refControls = $('ref-controls');
const customControls = $('custom-controls');
const estadoCarga = $('estado-carga');
const wrapper = document.querySelector('.stats-wrapper');

document.addEventListener('DOMContentLoaded', async () => {
    configurarUIAdmin();

    try {
        // 1. Solo administradores: si no lo es, verificarAccesoAdmin redirige
        const admin = await verificarAccesoAdmin();
        if (!admin) return;
    } catch (error) {
        document.body.classList.remove('stats-locked');
        showAlert(alertBox, error.message);
        return;
    }

    document.body.classList.remove('stats-locked');
    requestAnimationFrame(() => document.body.classList.add('stats-ready'));

    if (!window.Chart) {
        showAlert(alertBox, 'No se pudo cargar Chart.js (revisa tu conexión a internet).');
        return;
    }

    inicializarControles();
    crearGraficas();
    cargarDatos();
});

// ---------- Utilidades de fecha (en hora local, sin desfases UTC) ----------

function hoyISO() {
    return aISO(new Date());
}

function aISO(d) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function deISO(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
}

function desplazar(iso, periodo, dir) {
    const d = deISO(iso);
    if (periodo === 'dia') d.setDate(d.getDate() + dir);
    else if (periodo === 'semana') d.setDate(d.getDate() + 7 * dir);
    else if (periodo === 'mes') d.setMonth(d.getMonth() + dir, 1);
    return aISO(d);
}

// ---------- Controles ----------

function inicializarControles() {
    inputFecha.value = state.fecha;

    // Por defecto el rango personalizado son los últimos 30 días
    const hace30 = new Date();
    hace30.setDate(hace30.getDate() - 29);
    inputDesde.value = aISO(hace30);
    inputHasta.value = state.fecha;

    tabs.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => cambiarPeriodo(btn.dataset.periodo));
    });

    inputFecha.addEventListener('change', () => {
        if (!inputFecha.value) return;
        state.fecha = inputFecha.value;
        cargarDatos();
    });

    $('btn-prev').addEventListener('click', () => mover(-1));
    $('btn-next').addEventListener('click', () => mover(1));
    $('btn-hoy').addEventListener('click', () => {
        state.fecha = hoyISO();
        inputFecha.value = state.fecha;
        cargarDatos();
    });

    [inputDesde, inputHasta].forEach((input) => input.addEventListener('change', cargarDatos));

    moverThumb();
    window.addEventListener('resize', moverThumb);
}

function cambiarPeriodo(periodo) {
    if (periodo === state.periodo) return;
    state.periodo = periodo;
    tabs.querySelectorAll('button').forEach((b) => {
        const activo = b.dataset.periodo === periodo;
        b.classList.toggle('active', activo);
        b.setAttribute('aria-selected', activo);
    });
    moverThumb();

    const esCustom = periodo === 'personalizado';
    refControls.hidden = esCustom;
    customControls.hidden = !esCustom;
    cargarDatos();
}

function moverThumb() {
    const activo = tabs.querySelector('button.active');
    if (!activo) return;
    thumb.style.width = `${activo.offsetWidth}px`;
    thumb.style.transform = `translateX(${activo.offsetLeft}px)`;
}

function mover(dir) {
    state.fecha = desplazar(state.fecha, state.periodo, dir);
    inputFecha.value = state.fecha;
    cargarDatos();
}

function construirQuery() {
    const params = new URLSearchParams({ periodo: state.periodo });
    if (state.periodo === 'personalizado') {
        params.set('desde', inputDesde.value);
        params.set('hasta', inputHasta.value);
    } else {
        params.set('fecha', state.fecha);
    }
    return params.toString();
}

// ---------- Carga de datos ----------

async function cargarDatos() {
    hideAlert(alertBox);

    if (state.periodo === 'personalizado') {
        if (!inputDesde.value || !inputHasta.value) return;
        if (inputDesde.value > inputHasta.value) {
            showAlert(alertBox, 'La fecha "Desde" no puede ser posterior a "Hasta".');
            return;
        }
    }

    // Si el usuario cambia rápido de periodo, solo pintamos la última respuesta
    const id = ++state.requestId;
    marcarCargando(true);

    try {
        const data = await apiFetch(`/stats/dashboard?${construirQuery()}`, {}, true);
        if (id !== state.requestId) return;
        pintar(data);
    } catch (error) {
        if (id !== state.requestId) return;
        showAlert(alertBox, error.message);
    } finally {
        if (id === state.requestId) marcarCargando(false);
    }
}

function marcarCargando(cargando) {
    wrapper.classList.toggle('is-refreshing', cargando);
    estadoCarga.classList.toggle('is-loading', cargando);
    estadoCarga.lastChild.textContent = cargando ? 'Actualizando…' : 'Actualizado';
}

// ---------- Pintado ----------

function pintar({ resumen, ingresos_por_dia, clientes_por_dia, servicios_top }) {
    // Rango
    const desde = deISO(resumen.desde);
    const hasta = deISO(resumen.hasta);
    $('rango-label').textContent = resumen.desde === resumen.hasta
        ? longFmt.format(desde)
        : `${longFmt.format(desde)} – ${longFmt.format(hasta)}`;

    // KPIs
    const est = resumen.citas_por_estado;
    animarNumero($('kpi-ingresos'), resumen.ingresos, true);
    animarNumero($('kpi-citas'), resumen.total_citas);
    animarNumero($('kpi-clientes'), resumen.clientes_atendidos);
    animarNumero($('kpi-ticket'), resumen.ticket_promedio, true);
    $('kpi-ingresos-sub').textContent = `${resumen.citas_atendidas} cita${resumen.citas_atendidas === 1 ? '' : 's'} cobrada${resumen.citas_atendidas === 1 ? '' : 's'}`;
    $('kpi-citas-sub').textContent = `${est.completada} completadas · ${est.confirmada} confirmadas · ${est.pendiente} pendientes · ${est.cancelada} canceladas`;
    $('kpi-clientes-sub').textContent = 'Clientes únicos con cita atendida';

    // Ingresos en el tiempo
    const etiquetas = ingresos_por_dia.map((p) => dayFmt.format(deISO(p.fecha)));
    actualizarGrafica(state.charts.ingresos, etiquetas, ingresos_por_dia.map((p) => p.valor));
    $('meta-ingresos').textContent = `Total: ${money.format(resumen.ingresos)}`;

    // Clientes por día
    actualizarGrafica(state.charts.clientes, etiquetas, clientes_por_dia.map((p) => p.valor));
    const maxDia = clientes_por_dia.reduce((max, p) => (p.valor > max.valor ? p : max), { valor: 0 });
    $('meta-clientes').textContent = maxDia.valor
        ? `Día más fuerte: ${dayFmt.format(deISO(maxDia.fecha))} (${maxDia.valor})`
        : '';

    // Servicios
    const chartServ = state.charts.servicios;
    chartServ.$ingresos = servicios_top.map((s) => s.ingresos);
    chartServ.data.datasets[0].backgroundColor = servicios_top.map((_, i) => SERVICE_SHADES[i % SERVICE_SHADES.length]);
    actualizarGrafica(chartServ, servicios_top.map((s) => s.servicio), servicios_top.map((s) => s.reservas));
    $('empty-servicios').hidden = servicios_top.length > 0;
}

function actualizarGrafica(chart, labels, valores) {
    chart.data.labels = labels;
    chart.data.datasets[0].data = valores;
    chart.update();
}

function animarNumero(el, destino, esDinero = false) {
    const inicio = Number(el.dataset.valor || 0);
    el.dataset.valor = destino;
    const formatear = (v) => (esDinero ? money.format(v) : Math.round(v).toLocaleString('es-MX'));

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || inicio === destino) {
        el.textContent = formatear(destino);
        return;
    }

    const duracion = 700;
    const t0 = performance.now();
    const paso = (t) => {
        const p = Math.min((t - t0) / duracion, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = formatear(inicio + (destino - inicio) * eased);
        if (p < 1 && el.dataset.valor == destino) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
}

// ---------- Gráficas (Chart.js) ----------

function crearGraficas() {
    const { Chart } = window;
    Chart.defaults.font.family = "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif";
    Chart.defaults.color = COLORS.text;
    Chart.defaults.animation.duration = 700;
    Chart.defaults.animation.easing = 'easeOutQuart';
    Chart.defaults.plugins.tooltip.backgroundColor = COLORS.forest;
    Chart.defaults.plugins.tooltip.padding = 10;
    Chart.defaults.plugins.tooltip.cornerRadius = 8;
    Chart.defaults.plugins.tooltip.displayColors = false;

    const ejes = (formatoY) => ({
        x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 10 } },
        y: {
            beginAtZero: true,
            grid: { color: COLORS.grid },
            border: { display: false },
            ticks: formatoY ? { precision: 0, callback: formatoY } : { precision: 0 }
        }
    });

    // Ingresos: línea con relleno degradado
    const ctxIng = $('chart-ingresos').getContext('2d');
    state.charts.ingresos = new Chart(ctxIng, {
        type: 'line',
        data: {
            labels: [],
            datasets: [{
                label: 'Ingresos',
                data: [],
                borderColor: COLORS.forest,
                borderWidth: 2.5,
                tension: 0.35,
                fill: true,
                backgroundColor: (ctx) => {
                    const { chart } = ctx;
                    if (!chart.chartArea) return 'rgba(168, 184, 168, 0.25)';
                    const g = chart.ctx.createLinearGradient(0, chart.chartArea.top, 0, chart.chartArea.bottom);
                    g.addColorStop(0, 'rgba(168, 184, 168, 0.55)');
                    g.addColorStop(1, 'rgba(168, 184, 168, 0)');
                    return g;
                },
                pointBackgroundColor: '#FFFFFF',
                pointBorderColor: COLORS.forest,
                pointBorderWidth: 1.5,
                pointRadius: (ctx) => (ctx.chart.data.labels.length > 31 ? 0 : 3),
                pointHoverRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: (c) => money.format(c.parsed.y) } }
            },
            scales: ejes((v) => money.format(v))
        }
    });

    // Servicios: barras horizontales
    state.charts.servicios = new Chart($('chart-servicios'), {
        type: 'bar',
        data: { labels: [], datasets: [{ label: 'Reservas', data: [], borderRadius: 6, maxBarThickness: 28 }] },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: (c) => {
                            const ingresos = c.chart.$ingresos?.[c.dataIndex] ?? 0;
                            return [`${c.parsed.x} reserva${c.parsed.x === 1 ? '' : 's'}`, `Ingresos: ${money.format(ingresos)}`];
                        }
                    }
                }
            },
            scales: {
                x: { beginAtZero: true, grid: { color: COLORS.grid }, border: { display: false }, ticks: { precision: 0 } },
                y: { grid: { display: false } }
            }
        }
    });

    // Clientes por día: columnas
    state.charts.clientes = new Chart($('chart-clientes'), {
        type: 'bar',
        data: {
            labels: [],
            datasets: [{
                label: 'Clientes',
                data: [],
                backgroundColor: COLORS.sage,
                hoverBackgroundColor: COLORS.forest,
                borderRadius: 5,
                maxBarThickness: 34
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: (c) => `${c.parsed.y} cliente${c.parsed.y === 1 ? '' : 's'}` } }
            },
            scales: ejes()
        }
    });
}
