const COORDINADOR_TELEGRAM_USER = 'TU_COORDINADOR_ID';

function esCoordinadorAutorizado() {
  return (
    telegramUserIdentified &&
    /^\d+$/.test(COORDINADOR_TELEGRAM_USER) &&
    String(telegramUser).trim() === COORDINADOR_TELEGRAM_USER
  );
}

function esOpcionCoordinacion(entrada) {
  const entradaNorm = normalizar(entrada);
  return entradaNorm === String(opcionCoordinacionNumero) || entradaNorm === 'coordinacion';
}

function responderMenuCoordinacion(entrada, autorizado, filasTutorias, ahora) {
  const base = { datos: { ultima_actividad_ms: ahora } };
  if (!autorizado) {
    return {
      ...base,
      paso: 'ELEGIR_MATERIA',
      pantalla: 'SOLICITAR_TUTORIA',
      mensaje: '⛔ Acceso denegado. Esta opción es exclusiva de coordinación.',
    };
  }

  const entradaNorm = normalizar(entrada);
  if (['abrir', String(opcionCoordinacionNumero), 'coordinacion'].includes(entradaNorm)) {
    return {
      ...base,
      paso: 'MENU_COORDINACION',
      pantalla: 'COORDINACION',
      mensaje:
        `🛠️ *Coordinación*\n\n` +
        `1. Reporte de tutorías por materia\n` +
        `2. Volver al menú principal`,
    };
  }

  if (['1', 'reporte', 'reporte tutorias', 'reporte tutorias por materia'].includes(entradaNorm)) {
    return {
      ...base,
      paso: 'MENU_COORDINACION',
      pantalla: 'COORDINACION',
      mensaje: buildReport(filasTutorias)[0].json.mensaje_telegram,
    };
  }

  if (['2', 'volver', 'menu principal'].includes(entradaNorm)) {
    return {
      ...base,
      paso: 'ELEGIR_MATERIA',
      pantalla: 'SOLICITAR_TUTORIA',
      mensaje:
        `¡Hola! Soy *TutorBot*, tu asistente de asesorías académicas.\n\n` +
        `Para *solicitar una tutoría*, elige una opción del menú:\n` +
        `${menuMaterias}`,
    };
  }

  return {
    ...base,
    paso: 'MENU_COORDINACION',
    pantalla: 'COORDINACION',
    mensaje: `No reconocí esa opción.\n\n${responderMenuCoordinacion('abrir', true, [], ahora).mensaje}`,
  };
}
