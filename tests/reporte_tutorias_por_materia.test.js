const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const snippet = fs.readFileSync(
  path.join(root, 'snippets', 'reporte_tutorias_por_materia.js'),
  'utf8',
);
const workflow = JSON.parse(
  fs.readFileSync(path.join(root, 'workflows', 'Reporte_Tutorias_por_Materia.json'), 'utf8'),
);
const codeNode = workflow.nodes.find((node) => node.name === 'Agrupar por materia y semana');

class FixedDate extends Date {
  constructor(...args) {
    super(...(args.length ? args : ['2026-12-02T17:00:00-05:00']));
  }

  static now() {
    return new Date('2026-12-02T22:00:00.000Z').getTime();
  }
}

function runReport(rows) {
  const execute = new Function('$input', 'Date', snippet);
  return execute({ all: () => rows.map((json) => ({ json })) }, FixedDate)[0].json;
}

test('n8n workflow embeds the tested Code-node snippet', () => {
  assert.equal(codeNode.parameters.jsCode, snippet.trim());
});

test('counts accepted date formats in the Bogota Monday-to-Sunday week', () => {
  const result = runReport([
    { fecha: '2026-11-30', materia: 'Matemáticas' },
    { fecha: '01/12/2026', materia: 'MATEMATICAS' },
    { fecha: '2026-12-02T12:00:00-05:00', asignatura: 'Programación' },
    { fecha: '2026-12-07T04:30:00Z', materia: 'Química' },
    { fecha: '2026-12-07', materia: 'Química' },
    { fecha: '31/02/2026', materia: 'Química' },
    { fecha: '2026-12-02T25:00:00Z', materia: 'Química' },
  ]);

  assert.equal(result.weekStart, '2026-11-30');
  assert.equal(result.weekEnd, '2026-12-06');
  assert.deepEqual(result.subjects.slice(0, 3).map(({ count }) => count), [2, 1, 1]);
  assert.equal(result.total, 4);
});

test('groups normalized subject names, includes unknown subjects, and excludes cancellations', () => {
  const result = runReport([
    { fecha: '2026-12-01', materia: 'Química' },
    { fecha: '2026-12-02', materia: 'quimica' },
    { fecha: '2026-12-03', materia: 'Biología' },
    { fecha: '2026-12-03', materia: 'Matemáticas', estado: 'Cancelada' },
    { fecha: '2026-12-03', materia: 'Matemáticas', estado: 'Anulada' },
    { fecha: '2026-12-03', materia: 'Matemáticas', estado: 'Asignada' },
  ]);

  assert.equal(result.total, 4);
  assert.match(result.mensaje_telegram, /🧮 Matemáticas: 1/);
  assert.match(result.mensaje_telegram, /🧪 Química: 2/);
  assert.match(result.mensaje_telegram, /📖 Biología: 1/);
  assert.match(result.mensaje_telegram, /📈 TOTAL SEMANA: 4$/);
});

test('renders the required message layout and zero-count subjects for an empty week', () => {
  const result = runReport([]);

  assert.equal(
    result.mensaje_telegram,
    [
      '📚 Resumen de Tutorías por Materia',
      '',
      '----------------------------',
      '',
      '🧮 Matemáticas: 0',
      '💻 Programación: 0',
      '🧪 Química: 0',
      '',
      '📈 TOTAL SEMANA: 0',
    ].join('\n'),
  );
});
