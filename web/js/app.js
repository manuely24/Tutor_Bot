import {
  DIAS,
  DISPONIBILIDAD,
  ESTADOS,
  MATERIAS,
  TUTORES,
  TUTORIAS,
  formatearFecha,
  materiaNombre,
  metricas,
  toISO,
  tutorNombre,
  tutoresDeMateria,
} from "./data.js";
import {
  botUsernameValido,
  llamarAPI,
  normalizarBotUsername,
  telegramDeepLink,
  telegramUrl,
} from "./webhook.js";

const SETTINGS_KEY = "tutorbot-settings";
const REQUESTS_KEY = "tutorbot-solicitudes";
const DEFAULT_SETTINGS = { botUsername: "TU_NOMBRE_BOT" };
const LEGACY_BOT_USERNAMES = ["TutorBotCampusBot", "diablitouwubot"];

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

function leerJSON(key, fallback) {
  try {
    const valor = JSON.parse(localStorage.getItem(key) ?? "null");
    return valor ?? fallback;
  } catch {
    return fallback;
  }
}

const settingsGuardados = leerJSON(SETTINGS_KEY, {});
const solicitudesGuardadas = leerJSON(REQUESTS_KEY, []);
const botUsernameGuardado = normalizarBotUsername(settingsGuardados.botUsername);
const state = {
  settings: {
    botUsername: botUsernameValido(botUsernameGuardado) && !LEGACY_BOT_USERNAMES.includes(botUsernameGuardado) ? botUsernameGuardado : DEFAULT_SETTINGS.botUsername,
  },
  solicitudes: Array.isArray(solicitudesGuardadas) ? solicitudesGuardadas.filter((item) => item && typeof item.id === "string") : [],
  view: location.hash === "#coordinacion" ? "coordinacion" : "portal",
  tab: "tutorias",
  materiaId: "",
  fecha: "",
  hora: "",
  slotId: "",
  mode: "request",
  liveSubjects: [],
  liveSlots: [],
  availabilityLoading: false,
  availabilityError: "",
  catalogError: "",
  availabilityRequestId: 0,
  filtro: "Todas",
  busqueda: "",
  resultados: null,
  resultadosError: "",
  log: [],
};

let avisoTimeout;

function escapeHTML(valor) {
  return String(valor ?? "").replace(/[&<>'"]/g, (caracter) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    '"': "&quot;",
  })[caracter]);
}

function avisar(mensaje) {
  const aviso = $("#aviso");
  aviso.textContent = mensaje;
  aviso.hidden = false;
  clearTimeout(avisoTimeout);
  avisoTimeout = setTimeout(() => { aviso.hidden = true; }, 4500);
}

function badge(estado) {
  const clase = ESTADOS.includes(estado) ? estado.toLowerCase() : "solicitada";
  return `<span class="badge badge-${clase}">${escapeHTML(estado)}</span>`;
}

function todasLasTutorias() {
  return [...state.solicitudes, ...TUTORIAS];
}

function cambiarVista(view, actualizarHash = true) {
  state.view = view;
  $$('[data-view]').forEach((section) => { section.hidden = section.dataset.view !== view; });
  $$('[data-view-target]').forEach((button) => {
    const activo = button.dataset.viewTarget === view;
    button.classList.toggle("is-active", activo && button.classList.contains("nav-link"));
    if (button.classList.contains("nav-link")) {
      if (activo) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
  });
  if (actualizarHash) history.replaceState(null, "", view === "coordinacion" ? "#coordinacion" : "#portal");
  window.scrollTo({ top: 0, behavior: "instant" });
}

function renderCatalogo() {
  if (state.catalogError) {
    $("#catalogo").innerHTML = `<p class="empty-message">${escapeHTML(state.catalogError)}</p>`;
    return;
  }
  if (!state.liveSubjects.length) {
    $("#catalogo").innerHTML = '<p class="empty-message">Conectando con el catálogo de TutorBot…</p>';
    return;
  }
  $("#catalogo").innerHTML = state.liveSubjects.map((materia) => {
    const seleccionada = state.materiaId === materia.nombre;
    const listaTutores = materia.tutores?.length
      ? escapeHTML(materia.tutores.join(", "))
      : '<span class="no-tutors">Sin tutores activos</span>';
    return `
      <button class="subject-card${seleccionada ? " is-selected" : ""}" type="button" data-materia="${escapeHTML(materia.nombre)}" aria-pressed="${seleccionada}">
        <span class="subject-code"><span>${escapeHTML(materia.area || "Tutoría")}</span>${seleccionada ? '<span class="selected-label">Seleccionada</span>' : ""}</span>
        <h3>${escapeHTML(materia.nombre)}</h3>
        <p class="subject-description">Asesoría individual con tutores activos.</p>
        <p class="subject-tutors"><strong>Tutores asociados</strong>${listaTutores}</p>
      </button>`;
  }).join("");
}

function renderMaterias() {
  $("#materia").innerHTML = `<option value="">Selecciona una materia</option>${state.liveSubjects.map((materia) => `<option value="${escapeHTML(materia.nombre)}"${materia.nombre === state.materiaId ? " selected" : ""}>${escapeHTML(materia.nombre)}</option>`).join("")}`;
}

async function consultarCatalogo() {
  state.catalogError = "";
  renderCatalogo();
  try {
    const result = await llamarAPI({ action: "catalog" });
    state.liveSubjects = Array.isArray(result.subjects) ? result.subjects : [];
    if (!state.liveSubjects.length) state.catalogError = "No hay tutores activos con materias registradas en Google Sheets.";
    if (!state.liveSubjects.some((subject) => subject.nombre === state.materiaId)) {
      state.materiaId = state.liveSubjects[0]?.nombre ?? "";
    }
    renderMaterias();
    renderCatalogo();
    renderFranjas();
    if (state.fecha && state.materiaId) await consultarFranjas();
  } catch (error) {
    state.catalogError = `${error.message} Comprueba la conexión del portal con n8n en Coordinación.`;
    state.liveSubjects = [];
    renderMaterias();
    renderCatalogo();
    renderFranjas();
  }
}

async function consultarFranjas() {
  const requestId = ++state.availabilityRequestId;
  state.liveSlots = [];
  state.slotId = "";
  state.hora = "";
  state.availabilityError = "";
  if (!state.fecha || !state.materiaId) {
    state.availabilityLoading = false;
    renderFranjas();
    return;
  }
  state.availabilityLoading = true;
  renderFranjas();
  try {
    const result = await llamarAPI({
      action: "availability",
      materia: state.materiaId,
      fecha: state.fecha,
    });
    if (requestId !== state.availabilityRequestId) return;
    state.liveSlots = Array.isArray(result.slots) ? result.slots : [];
  } catch (error) {
    if (requestId !== state.availabilityRequestId) return;
    state.availabilityError = error.message;
  } finally {
    if (requestId === state.availabilityRequestId) {
      state.availabilityLoading = false;
      renderFranjas();
    }
  }
}

function renderFranjas() {
  const contenedor = $("#franjas");
  if (!state.fecha) {
    contenedor.innerHTML = '<p class="empty-message">Selecciona una fecha para consultar los horarios.</p>';
  } else if (state.availabilityLoading) {
    contenedor.innerHTML = '<p class="empty-message">Consultando disponibilidad en Google Sheets…</p>';
  } else if (state.availabilityError) {
    contenedor.innerHTML = `<p class="empty-message">${escapeHTML(state.availabilityError)}</p>`;
  } else {
    const franjas = state.liveSlots;
    if (state.slotId && !franjas.some((franja) => franja.slotId === state.slotId)) {
      state.slotId = "";
      state.hora = "";
    }
    contenedor.innerHTML = franjas.length
      ? franjas.map((franja) => `<button class="slot${state.slotId === franja.slotId ? " is-selected" : ""}" type="button" data-slot-id="${escapeHTML(franja.slotId)}" aria-pressed="${state.slotId === franja.slotId}" title="Tutor: ${escapeHTML(franja.tutor)}">${escapeHTML(franja.hora)} · ${escapeHTML(franja.tutor)}</button>`).join("")
      : '<p class="empty-message">No hay franjas libres ese día. Prueba otra fecha.</p>';
  }
  renderResumen();
}

function renderResumen() {
  const partes = [state.materiaId || "Selecciona una materia"];
  if (state.fecha) partes.push(formatearFecha(state.fecha));
  if (state.hora) partes.push(state.hora);
  $("#resumen-solicitud").textContent = partes.join(" · ");
}

function seleccionarMateria(materiaId, irAFormulario = false) {
  if (!state.liveSubjects.some((materia) => materia.nombre === materiaId)) return;
  state.materiaId = materiaId;
  state.hora = "";
  state.slotId = "";
  $("#materia").value = materiaId;
  $("#error-horario").textContent = "";
  renderCatalogo();
  consultarFranjas();
  if (irAFormulario) $("#solicitar").scrollIntoView({ behavior: "smooth", block: "start" });
}

function limpiarErrores() {
  ["nombre", "email", "telegram"].forEach((campo) => {
    $(`#error-${campo}`).textContent = "";
    $(`#${campo}`).removeAttribute("aria-invalid");
  });
  $("#error-horario").textContent = "";
  $("#estado-envio").textContent = "";
  $("#estado-envio").className = "form-status";
}

function validarSolicitud() {
  limpiarErrores();
  const datos = {
    nombre: $("#nombre").value.trim(),
    email: $("#email").value.trim(),
    telegram: $("#telegram").value.trim(),
    notas: $("#notas").value.trim(),
  };
  const errores = {};
  if (datos.nombre.length < 2 || datos.nombre.length > 100) errores.nombre = "Ingresa tu nombre completo (mínimo 2 caracteres).";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.email) || datos.email.length > 255) errores.email = "Ingresa un correo válido.";
  if (!/^@?[A-Za-z0-9_]{5,32}$/.test(datos.telegram)) errores.telegram = "Usa de 5 a 32 letras, números o guion bajo.";
  if (!state.materiaId) errores.horario = "Selecciona una materia.";
  if (!state.fecha) errores.horario = "Selecciona una fecha.";
  if (state.mode === "confirm" && !state.slotId) errores.horario = "Selecciona una franja disponible para confirmar.";
  if (state.fecha && state.fecha < toISO(new Date())) errores.horario = "La fecha debe ser hoy o posterior.";

  Object.entries(errores).forEach(([campo, mensaje]) => {
    $(`#error-${campo}`).textContent = mensaje;
    if (campo !== "horario") $(`#${campo}`).setAttribute("aria-invalid", "true");
  });

  return { valido: Object.keys(errores).length === 0, datos };
}

function actualizarModalidad() {
  state.mode = $("#modo-reserva").value;
  const esTelegram = state.mode === "telegram";
  $("#datos-estudiante").hidden = esTelegram;
  $("#ayuda-modalidad").textContent = state.mode === "confirm"
    ? "La franja se verificará de nuevo antes de registrarse como asignada."
    : state.mode === "request"
      ? "Coordinación recibirá tu solicitud pendiente y se pondrá en contacto contigo."
      : "Abriremos el bot de TutorBot para que continúes la conversación allí.";
  $("#enviar-solicitud").textContent = esTelegram
    ? "Abrir TutorBot en Telegram"
    : state.mode === "confirm"
      ? "Confirmar tutoría"
      : "Enviar solicitud pendiente";
  $("#resumen-solicitud").textContent = state.mode === "telegram"
    ? "El bot te guiará paso a paso."
    : [state.materiaId || "Selecciona una materia", state.fecha ? formatearFecha(state.fecha) : "", state.hora].filter(Boolean).join(" · ");
}

async function enviarSolicitud(event) {
  event.preventDefault();
  if (state.mode === "telegram") {
    window.location.assign(telegramUrl(state.settings.botUsername));
    return;
  }
  const { valido, datos } = validarSolicitud();
  if (!valido) return;

  const franja = state.liveSlots.find((item) => item.slotId === state.slotId);
  if (state.mode === "confirm" && !franja) {
    $("#error-horario").textContent = "La disponibilidad cambió. Consulta de nuevo y selecciona otra franja.";
    await consultarFranjas();
    return;
  }

  const boton = $("#enviar-solicitud");
  const status = $("#estado-envio");
  const modeAtSubmit = state.mode;
  boton.disabled = true;
  boton.textContent = "Enviando…";
  status.textContent = "Procesando la solicitud…";

  const payload = {
    action: "book",
    mode: modeAtSubmit,
    studentName: datos.nombre,
    email: datos.email,
    telegram: datos.telegram,
    materia: state.materiaId,
    fecha: state.fecha,
    slotId: franja?.slotId || "",
    notes: datos.notas,
  };

  try {
    const result = await llamarAPI(payload);
    const tutoriaId = result.tutoria?.id_tutoria;
    if (!tutoriaId) throw new Error("n8n confirmó la solicitud, pero no devolvió el ID de tutoría. Revisa la ejecución del workflow.");
    $("#form-solicitud").reset();
    $("#modo-reserva").value = "request";
    state.mode = "request";
    state.hora = "";
    state.slotId = "";
    $("#solicitud-exitosa").hidden = false;
    $("#solicitud-etiqueta").textContent = modeAtSubmit === "confirm" ? "Tutoría asignada" : "Solicitud registrada";
    $("#solicitud-id").textContent = `ID ${tutoriaId}`;
    $("#solicitud-mensaje").textContent = modeAtSubmit === "confirm"
      ? "La franja quedó registrada como asignada en Google Sheets."
      : "Tu solicitud quedó registrada como pendiente en Google Sheets.";
    $("#continuar-telegram").href = telegramDeepLink(state.settings.botUsername, tutoriaId);
    actualizarModalidad();
    status.className = "form-status is-success";
    status.textContent = result.adminNotified === false
      ? `Tutoría registrada como ${tutoriaId}, pero n8n no pudo avisar al chat administrativo. Contacta a coordinación.`
      : `Tutoría registrada correctamente como ${tutoriaId}.`;
    await consultarFranjas();
  } catch (error) {
    status.className = "form-status is-error";
    status.textContent = error.message || "No fue posible registrar la tutoría.";
  } finally {
    boton.disabled = false;
    actualizarModalidad();
  }
}

async function consultarEstado(event) {
  event.preventDefault();
  const termino = $("#consulta").value.trim().toLowerCase().replace(/^@/, "");
  state.resultadosError = "";
  if (!termino) {
    state.resultados = [];
    renderResultados();
    return;
  }
  const boton = $("#form-consulta button");
  boton.disabled = true;
  boton.textContent = "Consultando…";
  try {
    const result = await llamarAPI({ action: "lookup", query: termino });
    state.resultados = Array.isArray(result.tutorias) ? result.tutorias : [];
  } catch (error) {
    state.resultados = [];
    state.resultadosError = error.message;
  } finally {
    boton.disabled = false;
    boton.textContent = "Consultar";
    renderResultados();
  }
}

async function prepararDeepLink(event) {
  event.preventDefault();
  const input = $("#deep-link-id");
  const status = $("#deep-link-status");
  const link = $("#deep-link-open");
  const boton = $("#validar-deep-link");
  const id = input.value.trim();

  input.removeAttribute("aria-invalid");
  link.hidden = true;
  status.className = "form-status";
  status.textContent = "";

  if (!id) {
    input.setAttribute("aria-invalid", "true");
    status.classList.add("is-error");
    status.textContent = "Ingresa un ID existente de la hoja TUTORIAS.";
    return;
  }
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
    input.setAttribute("aria-invalid", "true");
    status.classList.add("is-error");
    status.textContent = "El ID no es válido. Usa de 1 a 64 letras, números, guiones o guiones bajos.";
    return;
  }

  boton.disabled = true;
  boton.textContent = "Consultando…";
  try {
    const result = await llamarAPI({ action: "lookup", query: id });
    const tutorias = Array.isArray(result.tutorias) ? result.tutorias : [];
    const encontrada = tutorias.find((tutoria) => String(tutoria.id_tutoria || "").toLowerCase() === id.toLowerCase());
    if (!encontrada) {
      status.classList.add("is-error");
      status.textContent = `No encontramos ${id} en la hoja TUTORIAS.`;
      return;
    }
    link.href = telegramDeepLink(state.settings.botUsername, encontrada.id_tutoria);
    link.hidden = false;
    status.classList.add("is-success");
    status.textContent = `Tutoría ${encontrada.id_tutoria} verificada. El bot abrirá su información.`;
  } catch (error) {
    status.classList.add("is-error");
    status.textContent = error.message;
  } finally {
    boton.disabled = false;
    boton.textContent = "Consultar y validar";
  }
}

function renderResultados() {
  const contenedor = $("#resultados-consulta");
  if (state.resultadosError) {
    contenedor.innerHTML = `<p class="field-error" role="alert">${escapeHTML(state.resultadosError)}</p>`;
    return;
  }
  if (state.resultados === null) {
    contenedor.innerHTML = "";
    return;
  }
  contenedor.innerHTML = state.resultados.length
    ? state.resultados.map((tutoria) => {
      const id = tutoria.id_tutoria || tutoria.id || "";
      const materia = tutoria.materia || materiaNombre(tutoria.materiaId);
      const tutor = tutoria.id_tutor || tutorNombre(tutoria.tutorId);
      return `
      <article class="result-item">
        <div>
          <p class="result-title">${escapeHTML(id)} · ${escapeHTML(materia)}</p>
          <p class="result-meta">${escapeHTML(tutoria.fecha || "")} ${escapeHTML(tutoria.hora || "")} · Tutor: ${escapeHTML(tutor)}</p>
        </div>
        ${badge(tutoria.estado || "Solicitada")}
      </article>`;
    }).join("")
    : '<p class="empty-message">No encontramos tutorías con ese dato.</p>';
}

function renderMetricas() {
  const datos = metricas(todasLasTutorias());
  $("#metrica-rapida").textContent = `${datos.tasaRapida}%`;
  $("#metrica-total").textContent = datos.total;
  $("#metrica-tutores").textContent = datos.tutoresActivos;
  $("#metrica-criticas").textContent = datos.criticas.length;
  $("#detalle-criticas").textContent = datos.criticas.length ? datos.criticas.map((materia) => materia.nombre).join(", ") : "Sin alertas";
  $("#detalle-criticas").title = datos.criticas.map((materia) => materia.nombre).join(", ");
}

function renderFiltros() {
  const lista = todasLasTutorias();
  $("#filtros-estado").innerHTML = ["Todas", ...ESTADOS].map((estado) => {
    const cantidad = estado === "Todas" ? lista.length : lista.filter((tutoria) => tutoria.estado === estado).length;
    return `<button class="filter-button${state.filtro === estado ? " is-active" : ""}" type="button" data-estado="${estado}" aria-pressed="${state.filtro === estado}">${estado}<span>(${cantidad})</span></button>`;
  }).join("");
}

function renderTablaTutorias() {
  const busqueda = state.busqueda.toLowerCase();
  const filas = todasLasTutorias().filter((tutoria) => {
    const coincideEstado = state.filtro === "Todas" || tutoria.estado === state.filtro;
    const texto = `${tutoria.id} ${tutoria.estudiante} ${tutoria.telegram} ${tutorNombre(tutoria.tutorId)} ${materiaNombre(tutoria.materiaId)}`.toLowerCase();
    return coincideEstado && texto.includes(busqueda);
  });

  $("#tabla-tutorias").innerHTML = filas.length ? filas.map((tutoria) => `
    <tr>
      <td class="cell-id">${escapeHTML(tutoria.id)}</td>
      <td><span class="cell-title">${escapeHTML(tutoria.estudiante)}</span><span class="cell-subtitle">${escapeHTML(tutoria.telegram)} · creada ${escapeHTML(tutoria.creada)}</span></td>
      <td>${escapeHTML(materiaNombre(tutoria.materiaId))}</td>
      <td class="cell-date">${escapeHTML(tutoria.fecha)} ${escapeHTML(tutoria.hora)}</td>
      <td class="${tutoria.tutorId ? "" : "cell-empty"}">${escapeHTML(tutorNombre(tutoria.tutorId))}</td>
      <td>${tutoria.minutosAsignacion !== null ? `${escapeHTML(tutoria.minutosAsignacion)} min` : "—"}</td>
      <td>${badge(tutoria.estado)}</td>
    </tr>`).join("") : '<tr><td class="empty-row" colspan="7">Sin resultados para los filtros seleccionados.</td></tr>';
}

function renderTutores() {
  $("#tabla-tutores").innerHTML = TUTORES.map((tutor) => `
    <tr>
      <td class="cell-id">${escapeHTML(tutor.id)}</td>
      <td><span class="cell-title">${escapeHTML(tutor.nombre)}</span><span class="cell-subtitle">${escapeHTML(tutor.email)}</span></td>
      <td>${escapeHTML(tutor.telegram)}</td>
      <td>${escapeHTML(tutor.materias.map(materiaNombre).join(", "))}</td>
      <td>${tutor.activo ? badge("Confirmada").replace("Confirmada", "Activo") : badge("Finalizada").replace("Finalizada", "Inactivo")}</td>
    </tr>`).join("");

  $("#tabla-disponibilidad").innerHTML = DISPONIBILIDAD.map((bloque) => `
    <tr><td>${escapeHTML(tutorNombre(bloque.tutorId))}</td><td>${escapeHTML(DIAS[bloque.dia] ?? "")}</td><td>${escapeHTML(bloque.inicio)}</td><td>${escapeHTML(bloque.fin)}</td></tr>`).join("");

  const celdas = ['<div></div>', ...[1, 2, 3, 4, 5].map((dia) => `<div class="coverage-heading">${DIAS[dia]}</div>`)];
  for (const tutor of TUTORES) {
    celdas.push(`<div class="coverage-name">${escapeHTML(tutor.nombre)}</div>`);
    for (const dia of [1, 2, 3, 4, 5]) {
      const bloques = DISPONIBILIDAD.filter((item) => item.tutorId === tutor.id && item.dia === dia);
      const texto = bloques.length ? bloques.map((item) => `${item.inicio}–${item.fin}`).join(" ") : "—";
      celdas.push(`<div class="coverage-cell${bloques.length ? " has-time" : ""}${!tutor.activo && bloques.length ? " is-inactive" : ""}">${escapeHTML(texto)}</div>`);
    }
  }
  $("#cobertura").innerHTML = celdas.join("");
  const sinTutor = MATERIAS.filter((materia) => tutoresDeMateria(materia.id).length === 0).map((materia) => materia.nombre);
  $("#materias-sin-tutor").textContent = `Materias sin tutor activo: ${sinTutor.join(", ") || "ninguna"}.`;
}

function cambiarTab(tab) {
  if (!["tutorias", "tutores", "config"].includes(tab)) return;
  state.tab = tab;
  $$('[data-tab]').forEach((button) => {
    const activo = button.dataset.tab === tab;
    button.classList.toggle("is-active", activo);
    button.setAttribute("aria-selected", String(activo));
    button.tabIndex = activo ? 0 : -1;
    $(`#panel-${button.dataset.tab}`).hidden = !activo;
  });
}

function actualizarVistaPrevia() {
  const bot = normalizarBotUsername($("#bot-username").value) || "bot";
  $("#deep-link-preview").textContent = `https://t.me/${bot}?start=ID_TUTORIA`;
}

function guardarConfiguracion(event) {
  event.preventDefault();
  const botUsername = normalizarBotUsername($("#bot-username").value);
  const status = $("#estado-config");

  if (!botUsernameValido(botUsername)) {
    status.className = "form-status is-error";
    status.textContent = "Ingresa un usuario de Telegram válido, sin @ ni enlaces.";
    return;
  }

  state.settings = { botUsername };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
    $("#bot-username").value = botUsername;
    $("#header-telegram").href = telegramUrl(botUsername);
    status.className = "form-status is-success";
    status.textContent = "Usuario de Telegram guardado en este navegador.";
    avisar("Configuración de TutorBot guardada.");
  } catch {
    status.className = "form-status is-error";
    status.textContent = "El navegador no permitió guardar la configuración.";
  }
}

async function probarWebhook() {
  const status = $("#estado-config");
  const boton = $("#probar-webhook");
  boton.disabled = true;
  boton.textContent = "Comprobando…";
  status.className = "form-status";
  status.textContent = "Consultando el workflow de TutorBot…";
  try {
    const resultado = await llamarAPI({ action: "catalog" });
    const mensaje = `Conexión activa · ${resultado.subjects?.length ?? 0} materias disponibles.`;
    state.log.unshift({ at: new Date().toLocaleTimeString("es-CO"), ok: true, status: 200, body: mensaje });
    status.className = "form-status is-success";
    status.textContent = mensaje;
  } catch (error) {
    state.log.unshift({ at: new Date().toLocaleTimeString("es-CO"), ok: false, status: 0, body: error.message });
    status.className = "form-status is-error";
    status.textContent = `Falló la conexión: ${error.message}`;
  } finally {
    state.log = state.log.slice(0, 10);
    renderLog();
    boton.disabled = false;
    boton.textContent = "Comprobar conexión";
  }
}

function renderLog() {
  $("#registro-webhook").innerHTML = state.log.length ? state.log.map((item) => `
    <article class="log-item ${item.ok ? "is-ok" : "is-error"}">
      <p>${escapeHTML(item.at)} · HTTP ${escapeHTML(item.status || "—")}</p>
      <pre>${escapeHTML(item.body || "(sin cuerpo de respuesta)")}</pre>
    </article>`).join("") : '<p class="empty-message">Aún no has enviado pruebas.</p>';
}

function registrarEventos() {
  $$('[data-view-target]').forEach((button) => button.addEventListener("click", () => cambiarVista(button.dataset.viewTarget)));

  $("#catalogo").addEventListener("click", (event) => {
    const boton = event.target.closest("[data-materia]");
    if (boton) seleccionarMateria(boton.dataset.materia, true);
  });
  $("#materia").addEventListener("change", (event) => seleccionarMateria(event.target.value));
  $("#fecha").addEventListener("change", (event) => {
    state.fecha = event.target.value;
    $("#error-horario").textContent = "";
    consultarFranjas();
  });
  $("#franjas").addEventListener("click", (event) => {
    const boton = event.target.closest("[data-slot-id]");
    if (!boton) return;
    state.slotId = boton.dataset.slotId;
    state.hora = state.liveSlots.find((slot) => slot.slotId === state.slotId)?.hora || "";
    $("#error-horario").textContent = "";
    renderFranjas();
  });
  $("#modo-reserva").addEventListener("change", actualizarModalidad);
  $("#form-solicitud").addEventListener("submit", enviarSolicitud);
  $("#form-consulta").addEventListener("submit", consultarEstado);
  $("#form-deep-link").addEventListener("submit", prepararDeepLink);
  $("#deep-link-id").addEventListener("input", () => {
    $("#deep-link-open").hidden = true;
    $("#deep-link-status").textContent = "";
    $("#deep-link-status").className = "form-status";
    $("#deep-link-id").removeAttribute("aria-invalid");
  });

  $("#filtros-estado").addEventListener("click", (event) => {
    const boton = event.target.closest("[data-estado]");
    if (!boton) return;
    state.filtro = boton.dataset.estado;
    renderFiltros();
    renderTablaTutorias();
  });
  $("#buscar-tutorias").addEventListener("input", (event) => {
    state.busqueda = event.target.value.trim();
    renderTablaTutorias();
  });

  $$('[data-tab]').forEach((button) => {
    button.addEventListener("click", () => cambiarTab(button.dataset.tab));
    button.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      const tabs = $$('[data-tab]');
      const actual = tabs.indexOf(button);
      const direccion = event.key === "ArrowRight" ? 1 : -1;
      const siguiente = tabs[(actual + direccion + tabs.length) % tabs.length];
      cambiarTab(siguiente.dataset.tab);
      siguiente.focus();
    });
  });

  $("#form-config").addEventListener("submit", guardarConfiguracion);
  $("#probar-webhook").addEventListener("click", probarWebhook);
  $("#bot-username").addEventListener("input", actualizarVistaPrevia);
}

function iniciar() {
  $("#fecha").min = toISO(new Date());
  $("#bot-username").value = state.settings.botUsername;
  $("#header-telegram").href = telegramUrl(state.settings.botUsername);
  renderMaterias();
  renderCatalogo();
  renderFranjas();
  renderResultados();
  renderMetricas();
  renderFiltros();
  renderTablaTutorias();
  renderTutores();
  renderLog();
  actualizarVistaPrevia();
  actualizarModalidad();
  registrarEventos();
  cambiarVista(state.view, false);
  cambiarTab(state.tab);
  consultarCatalogo();
}

iniciar();
