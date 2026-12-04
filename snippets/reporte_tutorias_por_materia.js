function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '');
}

function datePartsInBogota(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function validDateKey(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseDateKey(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : datePartsInBogota(value);
  }
  if (value === null || value === undefined || value === '') return null;

  const text = String(value).trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})(.*)$/);
  if (iso) {
    const [, yearText, monthText, dayText, suffix] = iso;
    const key = validDateKey(Number(yearText), Number(monthText), Number(dayText));
    if (!key) return null;
    if (!suffix) return key;
    if (/^\s*T/i.test(suffix) || /^\s+\d{2}:\d{2}/.test(suffix)) {
      const timestamp = new Date(text);
      if (Number.isNaN(timestamp.getTime())) return null;
      return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)
        ? datePartsInBogota(timestamp)
        : key;
    }
    return null;
  }

  const localDate = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!localDate) return null;
  return validDateKey(Number(localDate[3]), Number(localDate[2]), Number(localDate[1]));
}

function findField(row, aliases) {
  const normalizedAliases = new Set(aliases);
  for (const [key, value] of Object.entries(row ?? {})) {
    if (normalizedAliases.has(normalizeText(key))) return value;
  }
  return undefined;
}

function mondayOfWeek(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

function buildReport(rows) {
  const today = datePartsInBogota(new Date());
  const weekStart = mondayOfWeek(today);
  const weekEndDate = new Date(`${weekStart}T00:00:00.000Z`);
  weekEndDate.setUTCDate(weekEndDate.getUTCDate() + 6);
  const weekEnd = weekEndDate.toISOString().slice(0, 10);
  const subjects = new Map();
  const knownSubjects = [
    { key: 'matematicas', name: 'Matemáticas', emoji: '🧮' },
    { key: 'programacion', name: 'Programación', emoji: '💻' },
    { key: 'quimica', name: 'Química', emoji: '🧪' },
  ];

  for (const row of rows) {
    const dateKey = parseDateKey(findField(row, ['fecha', 'date', 'fechatutoria', 'fechasesion', 'fechasolicitud', 'scheduleddate']));
    if (!dateKey || dateKey < weekStart || dateKey > weekEnd) continue;

    const status = normalizeText(findField(row, ['estado', 'status']));
    if (/^(cancel|anulad)/.test(status)) continue;

    const rawSubject = String(findField(row, ['materia', 'asignatura', 'subject', 'nombremateria', 'course']) ?? '').trim();
    const subjectName = rawSubject || 'Sin materia';
    const key = normalizeText(subjectName);
    const current = subjects.get(key);
    subjects.set(key, {
      name: current?.name ?? subjectName,
      count: (current?.count ?? 0) + 1,
    });
  }

  const orderedSubjects = [];
  for (const known of knownSubjects) {
    const result = subjects.get(known.key);
    orderedSubjects.push({
      name: known.name,
      emoji: known.emoji,
      count: result?.count ?? 0,
    });
    subjects.delete(known.key);
  }

  const additionalSubjects = [...subjects.values()]
    .sort((left, right) => left.name.localeCompare(right.name, 'es'))
    .map(({ name, count }) => ({ name, emoji: '📖', count }));
  const allSubjects = [...orderedSubjects, ...additionalSubjects];
  const total = allSubjects.reduce((sum, subject) => sum + subject.count, 0);
  const lines = [
    '📚 Resumen de Tutorías por Materia',
    '',
    '----------------------------',
    '',
    ...allSubjects.map(({ emoji, name, count }) => `${emoji} ${name}: ${count}`),
    '',
    `📈 TOTAL SEMANA: ${total}`,
  ];

  return [{
    json: {
      weekStart,
      weekEnd,
      subjects: allSubjects,
      total,
      mensaje_telegram: lines.join('\n'),
    },
  }];
}

return buildReport($input.all().map(({ json }) => json));
