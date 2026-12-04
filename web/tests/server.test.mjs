import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";

const token = "test-token-with-more-than-32-characters";
const received = [];
let upstream;
let webProcess;
let baseUrl;

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

async function unusedPort() {
  const server = createServer();
  const port = await listen(server);
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

before(async () => {
  upstream = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const requestBody = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    received.push({
      headers: request.headers,
      body: requestBody,
    });
    const result = requestBody.action === "availability"
      ? { ok: false, httpStatus: 409, message: "La franja ya no está disponible." }
      : { ok: true, httpStatus: 200, subjects: [{ nombre: "Matemáticas" }] };
    response.writeHead(result.httpStatus, { "Content-Type": "application/json" });
    response.end(JSON.stringify(result));
  });
  const upstreamPort = await listen(upstream);
  const webPort = await unusedPort();
  baseUrl = `http://127.0.0.1:${webPort}`;
  webProcess = spawn(process.execPath, [fileURLToPath(new URL("../server.mjs", import.meta.url))], {
    env: {
      ...process.env,
      PORT: String(webPort),
      WEB_PUBLIC_PORT: String(webPort),
      N8N_INTERNAL_WEBHOOK_URL: `http://127.0.0.1:${upstreamPort}/webhook`,
      N8N_WEBHOOK_AUTH_TOKEN: token,
      TELEGRAM_ADMIN_CHAT_ID: "123456789",
    },
    stdio: "ignore",
  });

  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (webProcess.exitCode !== null) throw new Error("Web server exited before becoming ready.");
    try {
      const response = await fetch(`${baseUrl}/healthz`);
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  throw new Error("Web server did not become ready.");
});

after(async () => {
  if (webProcess && webProcess.exitCode === null) {
    webProcess.kill();
    await Promise.race([
      once(webProcess, "exit"),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
  }
  if (upstream?.listening) {
    await new Promise((resolve, reject) => upstream.close((error) => error ? reject(error) : resolve()));
  }
});

test("serves the portal from the same origin as its API", async () => {
  const response = await fetch(`${baseUrl}/`);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /TutorBot/);
  assert.equal((await fetch(`${baseUrl}/server.mjs`)).status, 404);
});

test("rejects malformed or invalid booking data before calling n8n", async () => {
  const countBefore = received.length;
  const response = await fetch(`${baseUrl}/api/tutorbot`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "book", mode: "confirm", email: "not-an-email" }),
  });
  assert.equal(response.status, 400);
  assert.equal(received.length, countBefore);
});

test("blocks requests from a foreign browser origin", async () => {
  const response = await fetch(`${baseUrl}/api/tutorbot`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://example.invalid",
    },
    body: JSON.stringify({ action: "catalog" }),
  });
  assert.equal(response.status, 403);
});

test("preserves actionable validation errors returned by n8n", async () => {
  const response = await fetch(`${baseUrl}/api/tutorbot`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseUrl },
    body: JSON.stringify({ action: "availability", materia: "Matemáticas", fecha: "2030-01-07" }),
  });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).message, "La franja ya no está disponible.");
});

test("keeps the webhook token server-side and adds the admin chat ID to booking requests", async () => {
  const response = await fetch(`${baseUrl}/api/tutorbot`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: baseUrl,
    },
    body: JSON.stringify({
      action: "book",
      mode: "request",
      studentName: "Ana Torres",
      email: "ana@example.edu",
      telegram: "@anatorres",
      materia: "Matemáticas",
      fecha: "2030-01-07",
    }),
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(received.at(-1).headers["x-tutorbot-api-token"], token);
  assert.equal(received.at(-1).body.adminChatId, "123456789");
  assert.equal(JSON.stringify(body).includes(token), false);
});
