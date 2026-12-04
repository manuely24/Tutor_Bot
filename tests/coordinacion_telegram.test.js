const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const workflow = JSON.parse(
  fs.readFileSync(path.join(root, 'TutorBot.json'), 'utf8'),
);
const wizardCode = workflow.nodes.find((node) => node.name === 'Cerebro_Wizard').parameters.jsCode;
const coordinatorConfig = "const COORDINADOR_TELEGRAM_USER = 'TU_COORDINADOR_ID';";

function runWizard(inputRows, authorizedUserId = '12345') {
  const code = wizardCode.replace(
    coordinatorConfig,
    `const COORDINADOR_TELEGRAM_USER = '${authorizedUserId}';`,
  );
  assert.notEqual(code, wizardCode, 'the coordinator ID constant should be present');
  const execute = new Function('$input', '$', 'Date', code);
  return execute(
    { all: () => inputRows.map((json) => ({ json })) },
    () => {
      throw new Error('The Telegram Trigger fallback should not be needed in these tests');
    },
    Date,
  )[0].json;
}

function telegramMessage(userId, text, chatId = userId) {
  return {
    message: {
      chat: { id: chatId },
      from: { id: userId },
      text,
    },
  };
}

function session(userId, step) {
  return {
    telegram_user: userId,
    pantalla_actual: step === 'MENU_COORDINACION' ? 'COORDINACION' : 'SOLICITAR_TUTORIA',
    paso_actual: step,
    datos_parciales: '{}',
  };
}

function currentBogotaMonday() {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(new Date())
      .map(({ type, value }) => [type, value]),
  );
  const date = new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)));
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

test('denies the coordination menu to users other than the configured Telegram user', () => {
  const result = runWizard([
    telegramMessage('99999', '7', '-100123456'),
    session('99999', 'ELEGIR_MATERIA'),
  ]);

  assert.equal(result.paso_actual, 'ELEGIR_MATERIA');
  assert.match(result.mensaje_telegram, /acceso denegado/i);
  assert.doesNotMatch(result.mensaje_telegram, /TOTAL SEMANA/);
});

test('authorizes by Telegram from.id rather than a group chat ID', () => {
  const menu = runWizard([telegramMessage('12345', '/start')]);
  assert.match(menu.mensaje_telegram, /7\. Coordinaci/);

  const result = runWizard([
    telegramMessage('12345', '7', '-100123456'),
    session('12345', 'ELEGIR_MATERIA'),
  ]);

  assert.equal(result.paso_actual, 'MENU_COORDINACION');
  assert.equal(result.pantalla_actual, 'COORDINACION');
  assert.match(result.mensaje_telegram, /Reporte de tutorías por materia/);
});

test('the authorized coordination option sends this week’s report', () => {
  const monday = currentBogotaMonday();
  const result = runWizard([
    telegramMessage('12345', '1'),
    session('12345', 'MENU_COORDINACION'),
    { id_tutoria: 'TUT-1', fecha: monday, materia: 'Matemáticas', estado: 'Asignada' },
    { id_tutoria: 'TUT-2', fecha: monday, materia: 'Programación', estado: 'Asignada' },
    { id_tutoria: 'TUT-3', fecha: monday, materia: 'Química', estado: 'Cancelada' },
  ]);

  assert.equal(result.mensaje_telegram, [
    '📚 Resumen de Tutorías por Materia',
    '',
    '----------------------------',
    '',
    '🧮 Matemáticas: 1',
    '💻 Programación: 1',
    '🧪 Química: 0',
    '',
    '📈 TOTAL SEMANA: 2',
  ].join('\n'));
});
