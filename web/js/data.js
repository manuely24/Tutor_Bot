// Modelos y datos de demostración de TutorBot.
// Las estructuras replican las hojas de Google Sheets utilizadas por el flujo de n8n.
// Sustituye estos arreglos por respuestas de tu API cuando conectes datos en tiempo real.

/** @typedef {"Solicitada" | "Asignada" | "Confirmada" | "Finalizada"} Estado */
export const ESTADOS = ["Solicitada", "Asignada", "Confirmada", "Finalizada"];
export const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

export const MATERIAS = [
  { id: "MAT101", nombre: "Cálculo Diferencial", area: "Ciencias Básicas", descripcion: "Límites, derivadas y aplicaciones." },
  { id: "MAT201", nombre: "Álgebra Lineal", area: "Ciencias Básicas", descripcion: "Matrices, vectores y transformaciones." },
  { id: "FIS101", nombre: "Física Mecánica", area: "Ciencias Básicas", descripcion: "Cinemática, dinámica y energía." },
  { id: "PRG101", nombre: "Programación I", area: "Ingeniería", descripcion: "Lógica, Python y estructuras de control." },
  { id: "EST201", nombre: "Estadística", area: "Ciencias Básicas", descripcion: "Probabilidad, inferencia y regresión." },
  { id: "QUI101", nombre: "Química General", area: "Ciencias Naturales", descripcion: "Estequiometría, enlaces y reacciones." },
];

// Hoja TUTORES: un tutor puede orientar varias materias.
export const TUTORES = [
  { id: "T01", nombre: "Laura Méndez", email: "laura.mendez@campus.edu", telegram: "@lauramendez", materias: ["MAT101", "MAT201"], activo: true },
  { id: "T02", nombre: "Carlos Rivas", email: "carlos.rivas@campus.edu", telegram: "@crivas", materias: ["FIS101", "MAT101"], activo: true },
  { id: "T03", nombre: "Ana Torres", email: "ana.torres@campus.edu", telegram: "@anatorres", materias: ["PRG101"], activo: true },
  { id: "T04", nombre: "Diego Paredes", email: "diego.paredes@campus.edu", telegram: "@dparedes", materias: ["EST201", "MAT201"], activo: true },
  { id: "T05", nombre: "Sofía Lara", email: "sofia.lara@campus.edu", telegram: "@sofialara", materias: ["QUI101"], activo: false },
];

// Hoja DISPONIBILIDAD: dia usa 0=domingo, 1=lunes, ..., 6=sábado.
export const DISPONIBILIDAD = [
  { tutorId: "T01", dia: 1, inicio: "08:00", fin: "11:00" },
  { tutorId: "T01", dia: 3, inicio: "14:00", fin: "17:00" },
  { tutorId: "T02", dia: 2, inicio: "09:00", fin: "12:00" },
  { tutorId: "T02", dia: 4, inicio: "15:00", fin: "18:00" },
  { tutorId: "T03", dia: 1, inicio: "13:00", fin: "16:00" },
  { tutorId: "T03", dia: 5, inicio: "08:00", fin: "12:00" },
  { tutorId: "T04", dia: 2, inicio: "14:00", fin: "17:00" },
  { tutorId: "T04", dia: 4, inicio: "08:00", fin: "10:00" },
  { tutorId: "T05", dia: 3, inicio: "10:00", fin: "12:00" },
];

// Hoja TUTORIAS: minutosAsignacion permite medir la rapidez de asignación.
export const TUTORIAS = [
  { id: "TB-1042", estudiante: "María Gómez", email: "maria@est.edu", telegram: "@mariag", materiaId: "MAT101", fecha: "2026-11-30", hora: "09:00", tutorId: "T01", estado: "Confirmada", creada: "2026-11-25", minutosAsignacion: 12 },
  { id: "TB-1043", estudiante: "Juan Pérez", email: "juan@est.edu", telegram: "@juanp", materiaId: "PRG101", fecha: "2026-11-30", hora: "14:00", tutorId: "T03", estado: "Asignada", creada: "2026-11-25", minutosAsignacion: 25 },
  { id: "TB-1044", estudiante: "Lucía Ramos", email: "lucia@est.edu", telegram: "@luciar", materiaId: "QUI101", fecha: "2026-12-02", hora: "10:00", tutorId: null, estado: "Solicitada", creada: "2026-11-26", minutosAsignacion: null },
  { id: "TB-1045", estudiante: "Pedro Silva", email: "pedro@est.edu", telegram: "@pedros", materiaId: "FIS101", fecha: "2026-11-24", hora: "10:00", tutorId: "T02", estado: "Finalizada", creada: "2026-11-20", minutosAsignacion: 8 },
  { id: "TB-1046", estudiante: "Valentina Cruz", email: "vale@est.edu", telegram: "@valecruz", materiaId: "EST201", fecha: "2026-12-01", hora: "15:00", tutorId: "T04", estado: "Confirmada", creada: "2026-11-26", minutosAsignacion: 40 },
  { id: "TB-1047", estudiante: "Andrés Mora", email: "andres@est.edu", telegram: "@amora", materiaId: "QUI101", fecha: "2026-12-02", hora: "11:00", tutorId: null, estado: "Solicitada", creada: "2026-11-27", minutosAsignacion: null },
  { id: "TB-1048", estudiante: "Camila Ortiz", email: "camila@est.edu", telegram: "@camilao", materiaId: "MAT201", fecha: "2026-11-23", hora: "08:00", tutorId: "T04", estado: "Finalizada", creada: "2026-11-19", minutosAsignacion: 15 },
  { id: "TB-1049", estudiante: "Sebastián Ruiz", email: "seba@est.edu", telegram: "@sebar", materiaId: "MAT101", fecha: "2026-12-03", hora: "15:00", tutorId: "T01", estado: "Asignada", creada: "2026-11-27", minutosAsignacion: 90 },
];

// Hoja SESSIONS: vincula la conversación de Telegram con una tutoría.
// chatId es un dato sensible en una implementación real: no debe publicarse en el navegador.
export const SESSIONS = [
  { sessionId: "SS-7001", tutoriaId: "TB-1042", telegram: "@mariag", chatId: "DEMO-1001", canal: "Telegram", ultimoEvento: "tutoria_confirmada", actualizada: "2026-11-26T10:30:00Z" },
  { sessionId: "SS-7002", tutoriaId: "TB-1043", telegram: "@juanp", chatId: "DEMO-1002", canal: "Telegram", ultimoEvento: "tutor_asignado", actualizada: "2026-11-26T11:05:00Z" },
  { sessionId: "SS-7003", tutoriaId: "TB-1046", telegram: "@valecruz", chatId: "DEMO-1003", canal: "Telegram", ultimoEvento: "recordatorio_enviado", actualizada: "2026-11-27T08:00:00Z" },
  { sessionId: "SS-7004", tutoriaId: "TB-1049", telegram: "@sebar", chatId: "DEMO-1004", canal: "Telegram", ultimoEvento: "tutor_asignado", actualizada: "2026-11-27T09:15:00Z" },
];

export const materiaNombre = (id) => MATERIAS.find((materia) => materia.id === id)?.nombre ?? id;
export const tutorNombre = (id) => (id ? TUTORES.find((tutor) => tutor.id === id)?.nombre ?? id : "Sin asignar");
export const tutoresDeMateria = (materiaId) => TUTORES.filter((tutor) => tutor.activo && tutor.materias.includes(materiaId));

export function toISO(fecha) {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}-${String(fecha.getDate()).padStart(2, "0")}`;
}

export function fechaLocal(iso) {
  return new Date(`${iso}T12:00:00`);
}

export function formatearFecha(iso) {
  return new Intl.DateTimeFormat("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(fechaLocal(iso));
}

/**
 * Devuelve franjas de una hora disponibles para una materia y fecha.
 * Una franja desaparece cuando el tutor ya tiene una tutoría no finalizada.
 */
export function franjasLibres(materiaId, fecha, ocupadas = TUTORIAS) {
  const iso = toISO(fecha);
  const dia = fecha.getDay();
  const franjas = [];

  for (const tutor of tutoresDeMateria(materiaId)) {
    const bloques = DISPONIBILIDAD.filter((item) => item.tutorId === tutor.id && item.dia === dia);
    for (const bloque of bloques) {
      for (let horaNumero = Number(bloque.inicio.slice(0, 2)); horaNumero < Number(bloque.fin.slice(0, 2)); horaNumero += 1) {
        const hora = `${String(horaNumero).padStart(2, "0")}:00`;
        const ocupada = ocupadas.some((item) => item.tutorId === tutor.id && item.fecha === iso && item.hora === hora && item.estado !== "Finalizada");
        if (!ocupada && !franjas.some((item) => item.hora === hora)) {
          franjas.push({ hora, tutorId: tutor.id });
        }
      }
    }
  }

  return franjas.sort((a, b) => a.hora.localeCompare(b.hora));
}

export function metricas(lista) {
  const asignadas = lista.filter((tutoria) => tutoria.minutosAsignacion !== null);
  const rapidas = asignadas.filter((tutoria) => (tutoria.minutosAsignacion ?? 999) <= 30).length;
  const pendientesPorMateria = new Map();

  for (const tutoria of lista) {
    if (tutoria.estado === "Solicitada") {
      pendientesPorMateria.set(tutoria.materiaId, (pendientesPorMateria.get(tutoria.materiaId) ?? 0) + 1);
    }
  }

  const criticas = MATERIAS.filter((materia) => tutoresDeMateria(materia.id).length === 0 || (pendientesPorMateria.get(materia.id) ?? 0) >= 2);

  return {
    tasaRapida: asignadas.length ? Math.round((rapidas / asignadas.length) * 100) : 0,
    total: lista.length,
    tutoresActivos: TUTORES.filter((tutor) => tutor.activo).length,
    criticas,
  };
}
