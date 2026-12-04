// Integraciones de TutorBot: webhook de n8n y deep links de Telegram.

export function normalizarBotUsername(valor) {
  return String(valor ?? "")
    .trim()
    .replace(/^https?:\/\/(www\.)?t\.me\//i, "")
    .replace(/^@+/, "")
    .split(/[/?]/)[0]
    .trim();
}

export function botUsernameValido(valor) {
  return /^[A-Za-z0-9_]{5,32}$/.test(normalizarBotUsername(valor));
}

export function telegramUrl(username) {
  const bot = normalizarBotUsername(username);
  return botUsernameValido(bot) ? `https://t.me/${bot}` : "https://t.me/";
}

/** Payload de Telegram: entre 1 y 64 caracteres ASCII alfanuméricos, "_" o "-". */
export function telegramDeepLink(username, tutoriaId) {
  const id = String(tutoriaId ?? "").trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
    throw new TypeError("El ID de tutoría no es válido para un enlace de Telegram.");
  }
  return `${telegramUrl(username)}?start=${id}`;
}

export async function llamarAPI(payload, timeoutMs = 45000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch("/api/tutorbot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("El backend web no devolvió JSON. Inicia su servicio con Docker Compose y verifica n8n.");
    }
    if (!response.ok || !data.ok) {
      throw new Error(data.message || `n8n respondió con HTTP ${response.status}.`);
    }
    return data;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("La conexión superó el tiempo de espera.");
    }
    if (error instanceof TypeError) {
      throw new Error("No se pudo conectar con el portal. Verifica Docker y n8n.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
