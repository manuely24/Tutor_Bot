import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = JSON.parse(readFileSync(new URL("../../TutorBot_Web.json", import.meta.url), "utf8"));
const code = workflow.nodes.find((node) => node.name === "Procesar solicitud web").parameters.jsCode;

const tutors = [
  { id_tutor: "T01", nombre: "Ana Torres", especialidad_materias: "Matemáticas", estado: "Activo" },
  { id_tutor: "T02", nombre: "Luis Mora", especialidad_materias: "Física", estado: "Inactivo" },
  { id_tutor: "T03", nombre: "Eva Ríos", especialidad_materias: "Química", estado: "" },
];
const availability = [
  { id_dispo: "D01", id_tutor: "T01", dia_semana: "Lunes", hora_inicio: "09:00", hora_fin: "11:00", "estado ": "Libre" },
];

function run(body, extraTutorias = []) {
  const rows = [...tutors, ...availability, ...extraTutorias].map((json) => ({ json }));
  const context = (name) => {
    assert.equal(name, "Webhook Web");
    return { first: () => ({ json: { body } }) };
  };
  const input = { all: () => rows };
  return new Function("$", "$input", code)(context, input).map((item) => item.json)[0];
}

test("catalog exposes only active tutors and their subjects", () => {
  const result = run({ action: "catalog" });
  assert.equal(result.ok, true);
  assert.deepEqual(result.subjects.map((subject) => subject.nombre), ["Matemáticas", "Química"]);
  assert.deepEqual(result.subjects[0].tutores, ["Ana Torres"]);
});

test("availability creates one-hour slots and reads the trailing-space status header", () => {
  const result = run({ action: "availability", materia: "Matemáticas", fecha: "2030-01-07" });
  assert.deepEqual(result.slots.map((slot) => slot.slotId), ["D01|540", "D01|600"]);
});

test("confirmation rechecks booked slots and rejects a collision", () => {
  const result = run({
    action: "book",
    mode: "confirm",
    studentName: "María Gómez",
    email: "maria@example.edu",
    telegram: "@mariag",
    materia: "Matemáticas",
    fecha: "2030-01-07",
    slotId: "D01|540",
    adminChatId: "123456789",
  }, [{
    id_tutoria: "TUT-OLD",
    id_tutor: "T01",
    fecha: "2030-01-07",
    hora: "09:00",
    estado: "Asignada",
  }]);
  assert.equal(result.ok, false);
  assert.equal(result.httpStatus, 409);
});

test("pending requests without a preferred slot are stored without tutor assignment", () => {
  const result = run({
    action: "book",
    mode: "request",
    studentName: "María Gómez",
    email: "maria@example.edu",
    telegram: "mariag",
    materia: "Matemáticas",
    fecha: "2030-01-07",
    adminChatId: "123456789",
  });
  assert.equal(result.ok, true);
  assert.equal(result.shouldWrite, true);
  assert.equal(result.tutoria.id_tutor, "");
  assert.equal(result.tutoria.hora, "Por definir");
  assert.equal(result.tutoria.estado, "Solicitada");
  assert.match(result.tutoria.id_tutoria, /^TUT-W[A-Z0-9-]+$/);
});

test("lookup returns only the fields needed for status and Telegram deep links", () => {
  const result = run({ action: "lookup", query: "TUT-OLD" }, [{
    id_tutoria: "TUT-OLD",
    id_estudiante: "@mariag",
    id_tutor: "T01",
    materia: "Matemáticas",
    fecha: "2030-01-07",
    hora: "09:00",
    estado: "Asignada",
    correo_privado: "not-returned@example.edu",
  }]);
  assert.equal(result.tutorias.length, 1);
  assert.equal(result.tutorias[0].id_tutoria, "TUT-OLD");
  assert.equal("correo_privado" in result.tutorias[0], false);
});
