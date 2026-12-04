import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const port = Number(process.env.PORT || 8080);
const root = resolve(fileURLToPath(new URL(".", import.meta.url)));
const webhookUrl = process.env.N8N_INTERNAL_WEBHOOK_URL || "http://n8n:5678/webhook/tutorbot-web";
const apiToken = process.env.N8N_WEBHOOK_AUTH_TOKEN || "";
const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID || "";
const publicPort = Number(process.env.WEB_PUBLIC_PORT || port);
const maxBodyBytes = 32 * 1024;
const allowedOrigins = new Set([
  `http://localhost:${publicPort}`,
  `http://127.0.0.1:${publicPort}`,
]);
const rateLimits = new Map();
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(payload));
}

function rateLimitExceeded(request) {
  const now = Date.now();
  const key = request.socket.remoteAddress || "unknown";
  const current = rateLimits.get(key);
  if (!current || now - current.startedAt >= 60_000) {
    rateLimits.set(key, { startedAt: now, count: 1 });
    return false;
  }
  current.count += 1;
  return current.count > 30;
}

async function readJsonBody(request) {
  const chunks = [];
  let bytes = 0;
  let tooLarge = false;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maxBodyBytes) {
      tooLarge = true;
      continue;
    }
    chunks.push(chunk);
  }
  if (tooLarge) return { error: "El cuerpo de la solicitud supera el límite permitido.", statusCode: 413 };
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return { error: "El cuerpo debe ser un objeto JSON.", statusCode: 400 };
    }
    return { body };
  } catch {
    return { error: "El cuerpo no contiene JSON válido.", statusCode: 400 };
  }
}

function validatePayload(payload) {
  if (!["catalog", "availability", "lookup", "book"].includes(payload.action)) {
    return "La acción solicitada no es válida.";
  }
  if (payload.action === "catalog") return "";
  if (payload.action === "lookup") {
    return typeof payload.query === "string" && payload.query.trim().length >= 1 && payload.query.length <= 64
      ? ""
      : "Ingresa un ID de tutoría o usuario de Telegram válido.";
  }
  if (typeof payload.materia !== "string" || payload.materia.trim().length < 2 || payload.materia.length > 120) {
    return "Selecciona una materia válida.";
  }
  if (typeof payload.fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(payload.fecha)) {
    return "Selecciona una fecha válida.";
  }
  if (payload.action === "availability") return "";
  if (!["confirm", "request"].includes(payload.mode)) {
    return "Selecciona una modalidad de reserva válida.";
  }
  if (typeof payload.studentName !== "string" || payload.studentName.trim().length < 2 || payload.studentName.length > 100) {
    return "Ingresa un nombre válido.";
  }
  if (typeof payload.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email) || payload.email.length > 255) {
    return "Ingresa un correo válido.";
  }
  if (typeof payload.telegram !== "string" || !/^@?[A-Za-z0-9_]{5,32}$/.test(payload.telegram)) {
    return "Ingresa un usuario de Telegram válido.";
  }
  if (payload.mode === "confirm" && (typeof payload.slotId !== "string" || payload.slotId.length > 128)) {
    return "Selecciona una franja disponible antes de confirmar.";
  }
  if (payload.notes !== undefined && (typeof payload.notes !== "string" || payload.notes.length > 500)) {
    return "Las notas deben ser texto y no pueden superar 500 caracteres.";
  }
  return "";
}

async function handleApi(request, response) {
  if (request.method !== "POST") {
    sendJson(response, 405, { ok: false, message: "Usa POST para consultar la API." });
    return;
  }
  const origin = request.headers.origin;
  if (origin && !allowedOrigins.has(origin)) {
    sendJson(response, 403, { ok: false, message: "Origen no permitido." });
    return;
  }
  if (rateLimitExceeded(request)) {
    sendJson(response, 429, { ok: false, message: "Demasiadas solicitudes. Intenta de nuevo en un minuto." });
    return;
  }
  const parsed = await readJsonBody(request);
  if (parsed.error) {
    sendJson(response, parsed.statusCode, { ok: false, message: parsed.error });
    return;
  }
  const payload = parsed.body;
  const validationError = validatePayload(payload);
  if (validationError) {
    sendJson(response, 400, { ok: false, message: validationError });
    return;
  }
  if (apiToken.length < 32) {
    sendJson(response, 503, { ok: false, message: "Falta configurar N8N_WEBHOOK_AUTH_TOKEN en el entorno local y la credencial Header Auth de n8n." });
    return;
  }
  if (payload.action === "book" && !/^-?\d{5,20}$/.test(adminChatId)) {
    sendJson(response, 503, { ok: false, message: "Falta configurar TELEGRAM_ADMIN_CHAT_ID para las notificaciones administrativas." });
    return;
  }

  const requestBody = payload.action === "book"
    ? { ...payload, adminChatId }
    : payload;
  let upstream;
  try {
    upstream = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-TutorBot-API-Token": apiToken,
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(45_000),
    });
  } catch (error) {
    console.error("n8n webhook request failed:", error.message);
    sendJson(response, 502, { ok: false, message: "No se pudo conectar con n8n. Verifica que el webhook esté importado y activo." });
    return;
  }

  let result;
  try {
    result = await upstream.json();
  } catch {
    sendJson(response, 502, { ok: false, message: "n8n devolvió una respuesta no válida. Revisa la ejecución del workflow." });
    return;
  }
  if (!upstream.ok) {
    const workflowStatus = Number(result.httpStatus);
    if (result.ok === false && Number.isInteger(workflowStatus) && workflowStatus >= 400 && workflowStatus < 500) {
      sendJson(response, workflowStatus, result);
      return;
    }
    if (upstream.status === 404) {
      sendJson(response, 503, { ok: false, message: "El webhook TutorBot Web no está registrado. Importa y activa TutorBot_Web.json en n8n." });
      return;
    }
    if (upstream.status === 401 || upstream.status === 403) {
      sendJson(response, 502, { ok: false, message: "n8n rechazó la autenticación. Verifica la credencial Header Auth del webhook." });
      return;
    }
    sendJson(response, 502, { ok: false, message: "n8n rechazó la solicitud. Verifica la credencial Header Auth del webhook." });
    return;
  }
  const statusCode = Number.isInteger(result.httpStatus) && result.httpStatus >= 200 && result.httpStatus <= 599
    ? result.httpStatus
    : 200;
  sendJson(response, statusCode, result);
}

async function handleStatic(request, response, pathname) {
  if (!["GET", "HEAD"].includes(request.method)) {
    sendJson(response, 405, { ok: false, message: "Método no permitido." });
    return;
  }
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    response.writeHead(400).end("Bad request");
    return;
  }
  const requestedPath = decodedPath === "/" ? "/index.html" : decodedPath;
  if (requestedPath !== "/index.html" && !requestedPath.startsWith("/css/") && !requestedPath.startsWith("/js/")) {
    response.writeHead(404).end("Not found");
    return;
  }
  const file = resolve(root, `.${requestedPath}`);
  if (file !== root && !file.startsWith(`${root}${sep}`)) {
    response.writeHead(403).end();
    return;
  }
  try {
    const content = await readFile(file);
    response.writeHead(200, {
      "Cache-Control": "no-store",
      "Content-Type": mimeTypes[extname(file)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(request.method === "HEAD" ? undefined : content);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "EISDIR") {
      response.writeHead(404).end("Not found");
      return;
    }
    throw error;
  }
}

createServer(async (request, response) => {
  let pathname;
  try {
    pathname = new URL(request.url, `http://${request.headers.host || "localhost"}`).pathname;
  } catch {
    sendJson(response, 400, { ok: false, message: "La ruta solicitada no es válida." });
    return;
  }
  if (pathname === "/healthz") {
    sendJson(response, 200, { ok: true });
    return;
  }
  if (pathname === "/api/tutorbot") {
    try {
      await handleApi(request, response);
    } catch (error) {
      console.error("TutorBot API request failed:", error.message);
      sendJson(response, 500, { ok: false, message: "Ocurrió un error interno al procesar la solicitud." });
    }
    return;
  }
  try {
    await handleStatic(request, response, pathname);
  } catch (error) {
    console.error("Static web request failed:", error.message);
    response.writeHead(500).end("Internal server error");
  }
}).listen(port, "0.0.0.0", () => {
  console.log(`TutorBot web listening on port ${port}`);
});
