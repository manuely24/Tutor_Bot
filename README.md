# TutorBot — Sistema Automatizado de Asesorías Académicas

![Estado](https://img.shields.io/badge/Estado-Demo%20local-blue)
![Orquestación](https://img.shields.io/badge/Orquestación-n8n-orange)
![Interfaz](https://img.shields.io/badge/Interfaz-Telegram%20Bot-blue)
![Base de Datos](https://img.shields.io/badge/Base%20de%20Datos-Google%20Sheets-success)

**TutorBot** es una solución automatizada desarrollada en **n8n** que conecta a estudiantes con tutores académicos mediante una interfaz conversacional guiada (*Wizard*) en **Telegram** y una base de datos centralizada en **Google Sheets (`Tutor_Bot`)**. El sistema valida disponibilidad, sugiere fechas cercanas cuando no hay cupo exacto, asigna y cancela asesorías, libera horarios y mantiene trazabilidad completa de cada operación.

---

## Integrantes del Proyecto

* **Nelly Yulied Benítez Martínez** (`@Yuly18b`)
* **Manuel Esteban Gonzalez Abril**

## Ejecución local en Windows con Docker

n8n se ejecuta en el contenedor `tutorbot-n8n`; no requiere instalación nativa en Windows. El volumen externo `n8n_data` conserva workflows, credenciales y configuración al recrear el contenedor.

1. Instala Docker Desktop y `cloudflared`. Desde PowerShell, clona el repositorio y prepara el archivo de entorno:

   ```powershell
   git clone https://github.com/manuely24/Tutor_Bot.git
   Set-Location Tutor_Bot
   Copy-Item .env.example .env
   notepad .env
   ```

2. Asegúrate de que n8n esté escuchando en el puerto `5678`. Si no tienes ya el contenedor `tutorbot-n8n` en ejecución, para el primer arranque usa temporalmente `WEBHOOK_URL=http://127.0.0.1:5678/`, `N8N_HOST=localhost` y `N8N_PROTOCOL=http` en `.env`, y luego inicia n8n:

   ```powershell
   docker compose up -d n8n
   docker compose ps
   ```

   En otra ventana de PowerShell, abre el túnel hacia IPv4 para evitar conflictos de `localhost`/IPv6:

   ```powershell
   cloudflared tunnel --url http://127.0.0.1:5678
   ```

   Copia la URL HTTPS que muestra Cloudflare. En `.env`, reemplaza los valores temporales: configura `WEBHOOK_URL` con la URL completa, `N8N_HOST` con el hostname solamente (sin `https://`), `N8N_PROTOCOL=https` y `GENERIC_TIMEZONE=America/Bogota`. Por ejemplo, para `https://abc.trycloudflare.com`, el hostname es `abc.trycloudflare.com`. Mantén abierta la ventana de `cloudflared`.

3. Conserva el volumen existente y levanta o actualiza los servicios:

   ```powershell
   docker volume inspect n8n_data
   if ($LASTEXITCODE -ne 0) { docker volume create n8n_data }
   docker compose config --quiet
   docker compose up -d --build
   docker compose ps
   docker compose logs --tail 100 n8n web
   ```

   Abre `http://127.0.0.1:5678` para n8n y `http://localhost:8080` para la web. `WEBHOOK_URL` y `N8N_EDITOR_BASE_URL` indican la dirección pública HTTPS que n8n usa para registrar webhooks; `N8N_HOST` es solo el hostname del túnel y `N8N_PROTOCOL=https` fija el esquema externo. Compose exige un volumen externo llamado exactamente `n8n_data`; no lo elimina al bajar el servicio. No uses `docker compose down -v` si quieres conservar datos.

   Si ya existe un contenedor `tutorbot-n8n` creado con `docker run`, Compose no puede adoptarlo por el nombre. No lo elimines sin revisar antes su volumen y respaldar los datos. Mantén `cloudflared` apuntando a `http://127.0.0.1:5678`.

   ```powershell
   docker inspect tutorbot-n8n --format "{{range .Mounts}}{{.Name}} -> {{.Destination}}{{println}}{{end}}"
   ```

4. El puerto web se publica solo en `127.0.0.1`; el backend llama al webhook de n8n por la red interna de Compose. No se expone el token de autenticación al navegador.

5. Configura la API web antes de hacer reservas:

   - En `.env`, establece `N8N_WEBHOOK_AUTH_TOKEN` con un valor aleatorio de al menos 32 caracteres y `TELEGRAM_ADMIN_CHAT_ID` con el ID numérico del chat que recibirá avisos (`TU_COORDINADOR_ID` es solo un placeholder).
   - En n8n, crea una credencial **Header Auth** con nombre de encabezado `X-TutorBot-API-Token` y el mismo valor del `.env`.
   - Importa `TutorBot_Web.json`, asigna la credencial Header Auth al nodo `Webhook Web`, y verifica las credenciales ya existentes de Google Sheets y Telegram.
   - Activa el workflow. Las solicitudes web se registran en `TUTORIAS` y las notificaciones se envían a `TELEGRAM_ADMIN_CHAT_ID`.

   No incluyas valores reales en el repositorio ni los pegues en capturas, conversaciones o logs.

El `.env` local está excluido de Git. No reemplaces ni subas ese archivo; comparte solo `.env.example` sin valores reales. Añade capturas a `evidencias/` únicamente después de ocultar IDs privados, datos personales, tokens y URLs de túnel.

---

## Arquitectura y Módulos del Sistema

El sistema está organizado en componentes claros que separan la interacción con el usuario, la lógica del flujo y la persistencia de datos:

1. **Interfaz Conversacional (Telegram Bot):**
   * Guía al estudiante paso a paso mediante opciones numéricas y comandos sencillos (`hola`, `menú`, `salir`, `/start`) sin necesidad de manuales.
   * Permite solicitar tutorías por materia y fecha, confirmar opciones disponibles o fechas sugeridas, y cancelar reservas usando su código (`TUT-XXXXX`).
2. **Motor de Automatización (`n8n` — `TutorBot` / `Cerebro_Wizard`):**
   * Lee el estado actual de `TUTORES`, `DISPONIBILIDAD`, `TUTORIAS` y `SESSIONS`.
   * Gestiona el flujo conversacional por usuario, valida horarios, sugiere fechas cercanas si no hay disponibilidad en la fecha solicitada, registra nuevas tutorías y procesa cancelaciones liberando el cupo correspondiente.
3. **Base de Datos (`Tutor_Bot` en Google Sheets):**
   * Almacena los datos operativos y el historial de sesiones y reservas en cuatro pestañas estructuradas.
4. **Interfaz Web Complementaria:**
   * Consulta catálogo/disponibilidad y registra tutorías mediante `TutorBot_Web.json`; el panel de coordinación y sus métricas siguen siendo datos de demostración.

---

## Modelo de Datos (`Tutor_Bot`)

La hoja de cálculo **`Tutor_Bot`** está compuesta por cuatro pestañas:

| Hoja | Campos principales | Propósito en el sistema |
| :--- | :--- | :--- |
| **`TUTORES`** | `id_tutor`, `nombre`, `especialidad_materias`, `estado` | Catálogo de tutores, materias que imparten y su estado (`Activo`/`Inactivo`). |
| **`DISPONIBILIDAD`** | `id_dispo`, `id_tutor`, `dia_semana`, `hora_inicio`, `hora_fin`, `estado` | Franjas horarias por tutor y su disponibilidad (`Libre`/`Ocupado`). |
| **`TUTORIAS`** | `id_tutoria`, `id_estudiante`, `id_tutor`, `materia`, `fecha`, `hora`, `estado` | Historial de reservas y cambios de estado (`Asignada`, `Cancelada`, etc.). |
| **`SESSIONS`** | `telegram_user`, `pantalla_actual`, `paso_actual`, `datos_parciales` | Seguimiento del estado conversacional y datos temporales de cada usuario. |

---

## Trazabilidad y Escalabilidad

* **Trazabilidad total:** Cada acción queda registrada en las hojas de `Tutor_Bot` y en el historial de ejecuciones (*Executions*) de `n8n`. En `TUTORIAS` se conserva el historial completo de solicitudes, asignaciones y cancelaciones (por ejemplo, el cambio de estado de una reserva a `Cancelada`), mientras que `SESSIONS` registra los pasos y marcas de tiempo de cada interacción.
* **Escalabilidad:** La separación de entidades (`TUTORES`, `DISPONIBILIDAD`, `TUTORIAS`) y el control de sesiones por `telegram_user` en `SESSIONS` permiten atender múltiples usuarios de forma ordenada y añadir nuevos tutores o franjas horarias incorporando registros sin rehacer la estructura del flujo.

---

## Acceso a la Base de Datos (`Tutor_Bot`)

* **ID de Google Sheets:** `TU_SHEET_ID` (configura el ID real en tus credenciales/nodos de n8n; no lo publiques si la hoja contiene datos privados).

---

## Estructura del Repositorio

```text
Tutor_Bot/
├── .env.example                  # Plantilla sin secretos
├── .gitignore                    # Excluye entorno local y datos
├── .dockerignore                 # Excluye secretos del contexto de build
├── docker-compose.yml            # n8n en Docker y volumen externo n8n_data
├── TutorBot.json                 # Workflow conversacional de Telegram
├── TutorBot_Web.json             # API web para catálogo, disponibilidad y reservas
├── workflows/                    # Workflows importables para el Examen #1
├── snippets/                     # Código reutilizable para nodos Code
├── tests/                        # Pruebas automatizadas locales
├── evidencias/                   # Capturas sanitizadas
├── docs/ESPECIFICACION_TECNICA.md
├── docs/README_PERFIL_GITHUB.md     # Plantilla para el perfil manuely24
├── web/                          # Portal web y backend local en Docker
└── README.md
```

### Examen #1 — Reporte de Tutorías por Materia

El menú del bot en `TutorBot.json` incorpora `7. Coordinación` y el reporte semanal; el nodo `Cerebro_Wizard` exige que `message.from.id` coincida con `COORDINADOR_TELEGRAM_USER`. El workflow independiente [`workflows/Reporte_Tutorias_por_Materia.json`](./workflows/Reporte_Tutorias_por_Materia.json) permite probar el reporte manualmente. Consulta [la guía del examen](./docs/EXAMEN_1_REPORTE_TUTORIAS.md) para configurar `TU_SHEET_ID`, `TU_COORDINADOR_ID`, `TU_TOKEN_TELEGRAM` y `TU_URL_TUNEL_O_WEBHOOK`.

### Credenciales y menú de Coordinación

1. En n8n, crea una credencial **Telegram API** usando el token del bot que generaste con `@BotFather`, y asígnala a `Telegram Trigger` y `Send a text message`.
2. Crea una credencial **Google Sheets OAuth2** con acceso a tu hoja `Tutor_Bot`; asígnala a los nodos de Sheets y selecciona las pestañas `TUTORES`, `DISPONIBILIDAD`, `TUTORIAS` y `SESSIONS`.
3. En `Cerebro_Wizard`, reemplaza `TU_COORDINADOR_ID` en la constante `COORDINADOR_TELEGRAM_USER` por el ID numérico de usuario que entrega `@userinfobot` o `message.from.id` en una ejecución de Telegram. No pongas el ID del grupo/chat.
4. En Telegram, envía `/start`, selecciona `7. Coordinación` y luego `1` para el reporte; `2` vuelve al menú principal. Cualquier otro usuario recibe acceso denegado.

El `.env` local está excluido de Git. Guarda el token de Telegram en las credenciales de n8n, no en `.env` ni en el JSON exportado.

## Instrucciones de Despliegue y Uso

Con n8n disponible en `http://localhost:5678`, importa `TutorBot.json` desde el menú **Workflows → Import from File**. El export contiene referencias a credenciales, no tokens; selecciona tus propias credenciales de Telegram y Google Sheets en los nodos que las solicitan.

Antes de activar `TutorBot.json`, importa y asigna tus propias credenciales de Telegram y Google Sheets. Los exports no contienen tokens ni IDs de credenciales locales:

1. Confirma que `Telegram Trigger` y `Send a text message` usan tu credencial del bot creada con `@BotFather`.
2. En `Leer_TUTORES`, selecciona el documento `Tutor_Bot`, la hoja `TUTORES` y la operación **Get Row(s)**; ejecuta el nodo y confirma que devuelve filas. Repite la comprobación para `DISPONIBILIDAD`, `SESSIONS` y `TUTORIAS`.
3. Comprueba los encabezados de las cuatro hojas. El mapeo de `Actualizar_DISPONIBILIDAD` contiene actualmente el nombre de columna `estado ` con un espacio final; compáralo con el encabezado real antes de probar escrituras.
4. Activa el workflow y envía `/start` al bot. Revisa la ejecución del trigger, las lecturas de Sheets, el mensaje de respuesta y la fila añadida a `SESSIONS`. Prueba reservas/cancelaciones solo con una copia de los datos, ya que el flujo escribe en Sheets.

El deep link de seguimiento tiene el formato `https://t.me/TU_NOMBRE_BOT?start=TU_ID_TUTORIA` y envía `/start TU_ID_TUTORIA`. El workflow busca ese ID en `TUTORIAS`, responde con sus datos y almacena el ID consultado dentro de `SESSIONS.datos_parciales`. Si no existe en la hoja, informa que no lo encontró. `/start` sin argumento conserva el menú habitual. En **Seguimiento**, la web consulta un ID existente antes de generar el deep link. Después de una solicitud web, el botón de Telegram usa el ID que n8n acaba de guardar.

`TutorBot.json` conserva el flujo conversacional de Telegram. El portal usa el workflow adicional `TutorBot_Web.json`: consulta `TUTORES`, `DISPONIBILIDAD` y `TUTORIAS`, registra solicitudes/reservas en `TUTORIAS`, y avisa al chat administrativo por Telegram. Las solicitudes confirmadas se vuelven a validar contra disponibilidad y tutorías antes de escribir.

La hoja `DISPONIBILIDAD` contiene bloques semanales, no una fila por fecha. Por esa razón, el workflow web no cambia el estado de todo el bloque al reservar una hora: calcula la ocupación para la fecha elegida a partir de las tutorías vigentes. La escritura a Google Sheets no es una transacción con bloqueo; si se atienden reservas concurrentes de alto volumen, migra la disponibilidad a un sistema con restricciones atómicas.

El panel web **Coordinación** y sus métricas de ejemplo siguen siendo demostrativos; el menú de Telegram **Coordinación** sí genera el reporte semanal y valida el usuario autorizado. El formulario público, el catálogo, la consulta de tutorías y el generador de deep links se conectan con los datos actuales por el backend local. El flujo web no escribe en `SESSIONS`; al abrir el enlace con `?start=<ID_TUTORIA>`, continúa la interacción en el bot y el workflow de Telegram procesa ese ID.

### Diagnóstico de Telegram y túnel

```powershell
docker ps -a --filter name=tutorbot-n8n
docker compose config --quiet
docker logs --tail 100 tutorbot-n8n
```

`N8N_CORS_ALLOW_ORIGIN` no registra el webhook de Telegram ni se usa para la comunicación web→n8n (esta pasa por la red Docker privada). `cloudflared` publica el servicio local `http://127.0.0.1:5678`; `WEBHOOK_URL` debe contener la URL HTTPS vigente, `N8N_HOST` su hostname sin esquema, `N8N_PROTOCOL=https` y `GENERIC_TIMEZONE=America/Bogota`. Compose pasa `WEBHOOK_URL` a n8n como URL externa para webhooks y editor. Si la URL rápida cambia, actualiza `.env`, recrea el servicio sin borrar `n8n_data` y desactiva/activa el workflow de Telegram. Verifica que las credenciales de los nodos Telegram usen tu token de `@BotFather`; no lo pegues en logs o Git.

Para comprobar la web:

```powershell
docker compose ps
docker compose logs --tail 100 web n8n
Invoke-RestMethod http://localhost:8080/healthz
```

Prueba el catálogo, una solicitud pendiente, una reserva con franja y un deep link generado desde un ID real de `TUTORIAS`. Confirma la fila añadida en Sheets y el mensaje en el chat administrativo. Si el aviso falla, la web indica que la tutoría sí se guardó y n8n deja el error en la ejecución.

### Git después de validar los cambios

Revisa y prepara solo los archivos del proyecto. No incluyas `.env`, tokens ni exportaciones locales:

```powershell
git status --short
git diff --check
git add .dockerignore .gitignore .env.example docker-compose.yml README.md docs/ESPECIFICACION_TECNICA.md TutorBot.json TutorBot_Web.json web
git diff --cached --check
git commit -m "feat: connect TutorBot web reservations"
git push origin HEAD
```

Estos comandos son una guía para ejecutar cuando la configuración local y las pruebas con credenciales estén listas. Usa la rama de trabajo existente si ya está creada; no abras una rama duplicada para los mismos cambios.


## Capturas del Flujo y Evidencias


1. Flujo en n8n (Vista general y ejecución)


<img width="1920" height="1020" alt="flujo-n8n" src="https://github.com/user-attachments/assets/98f2fd89-2d43-4e01-b032-7fc8dd273099" />


<img width="1920" height="1020" alt="ejecucion-n8n" src="https://github.com/user-attachments/assets/4d9c1f0d-f868-4ae5-bf4c-1a918ed89143" />




2. Solicitud de tutoría, sugerencia de fechas y cierre en Telegram


<img width="1477" height="1020" alt="telegram-solicitud-tutoría" src="https://github.com/user-attachments/assets/1fdb8090-0709-4ade-a737-10211de150d2" />


<img width="1494" height="1020" alt="telegram-solicitud-fechas" src="https://github.com/user-attachments/assets/19f73a90-8ee9-415c-886b-b0d30bbb3eb3" />


<img width="1920" height="1020" alt="telegram-asignacion-salir 1" src="https://github.com/user-attachments/assets/21b3871e-4c5d-4475-a3f5-f106cff6d76d" />




3. Cancelación de tutoría en Telegram


<img width="1920" height="1020" alt="telegram-cancelacion" src="https://github.com/user-attachments/assets/f40caf3d-5318-4971-8780-efe6ad72dba7" />




4. Base de datos Tutor_Bot (TUTORES, DISPONIBILIDAD, TUTORIAS y SESSIONS)


<img width="982" height="974" alt="sheets-tutores" src="https://github.com/user-attachments/assets/0db823d4-b7ca-4053-bb86-b322218305cb" />

<img width="1077" height="984" alt="sheets-disponibilidad" src="https://github.com/user-attachments/assets/d65edc37-aef7-41a3-816b-bdbc257b63d9" />

<img width="1207" height="964" alt="sheets-tutorias" src="https://github.com/user-attachments/assets/cef3a8b3-324b-4d0c-afa1-c7270302b98f" />

<img width="1175" height="974" alt="sheets-sessions" src="https://github.com/user-attachments/assets/7b141957-4352-48c7-a481-ed69ff39c793" />

## Importación del workflow de Telegram

1. En n8n, importa `TutorBot.json` desde **Import from File**.
2. Configura una credencial **Telegram API** con el token del bot y asígnala a los nodos de Telegram.
3. Configura **Google Sheets OAuth2**, conecta la cuenta con acceso a `Tutor_Bot` y selecciónala en los nodos de Google Sheets.
4. Guarda y activa el flujo. Comprueba que las credenciales y la hoja estén disponibles antes de probar el bot.

## Configuración del workflow web

1. Crea una credencial **Header Auth** con encabezado `X-TutorBot-API-Token` y el mismo valor local de `N8N_WEBHOOK_AUTH_TOKEN`.
2. Importa `TutorBot_Web.json` y asígnale esa credencial a `Webhook Web`.
3. Asigna tus credenciales de Google Sheets y Telegram. Comprueba el acceso a `Tutor_Bot` y a tu bot.
4. Pon el ID numérico del chat administrativo en `TELEGRAM_ADMIN_CHAT_ID` del `.env`. El administrador debe haber iniciado el bot por privado; para un grupo, añade el bot y configura el ID del grupo.
5. Activa el workflow. El servicio web lo llama internamente por Compose en `/webhook/tutorbot-web`; no publiques el puerto web ni el token.
6. Prueba catálogo, solicitud pendiente, confirmación, búsqueda de ID y deep link `?start=<ID_TUTORIA>`. Revisa la fila en `TUTORIAS`, la notificación administrativa y la ejecución en n8n.

Las confirmaciones web se vuelven a validar antes de escribirse, pero Sheets no ofrece bloqueo transaccional; evita reservas simultáneas de producción.


## Arquitectura y flujo

Cuando un estudiante escribe al bot, `Telegram Trigger` inicia el workflow. Los nodos de Google Sheets leen `TUTORES`, `DISPONIBILIDAD`, `SESSIONS` y `TUTORIAS`; `Merge` reúne los datos y `Cerebro_Wizard` decide qué responder y qué guardar. Al final, el bot contesta en el chat del estudiante.

```mermaid
flowchart TD
    Estudiante[Estudiante] -->|mensaje| Telegram[Bot de Telegram]
    Telegram --> Trigger[Telegram Trigger en n8n]

    subgraph Sheets["Google Sheets: Tutor_Bot"]
        T[TUTORES]
        D[DISPONIBILIDAD]
        S[SESSIONS]
        R[TUTORIAS]
    end

    Trigger -->|lectura| T
    Trigger -->|lectura| D
    Trigger -->|lectura| S
    Trigger -->|lectura| R
    T --> Merge[Merge de resultados]
    D --> Merge
    S --> Merge
    R --> Merge
    Merge --> Wizard[Cerebro_Wizard]

    Wizard -->|guarda el estado| S
    Wizard --> Valida{¿Hay cupo libre<br/>para la materia y el día?}
    Valida -->|sí: muestra opciones| Estudiante
    Valida -->|no| Sugerencias[Busca fechas cercanas]
    Sugerencias -->|envía alternativas| Telegram
    Estudiante -->|elige una opción| Wizard
    Wizard -->|guarda Asignada| R
    Wizard -->|marca el cupo Ocupado| D
    Wizard -->|código de cancelación| Cancelar[Busca la tutoría]
    Cancelar -->|marca Cancelada| R
    Cancelar -->|libera el cupo| D
    Wizard -->|envía la respuesta| Telegram
    Telegram --> Estudiante

    Wizard -.->|todavía no está configurada| Tutor[Notificación al tutor]
    Portal[Portal web local] --> Backend[Backend Docker]
    Backend -->|Header Auth| Webhook[Webhook Web en n8n]
    Webhook -->|consulta disponibilidad| SheetsWeb[Google Sheets]
    Webhook -->|escribe TUTORIAS| SheetsWeb
    Webhook -->|avisa al administrador| Telegram
```

El workflow conversacional `TutorBot.json` responde al estudiante y no notifica al tutor. El workflow separado `TutorBot_Web.json` notifica al chat administrativo cuando se recibe una solicitud web.

## Datos de `Tutor_Bot`

Google Sheets no aplica validaciones estrictas a estas columnas. Los formatos indicados son los que espera o usa el flujo.

### Hoja `TUTORES`

| Columna | Tipo o valores | Uso |
| :--- | :--- | :--- |
| `id_tutor` | Texto | Identificador relacionado con disponibilidad y tutorías. |
| `nombre` | Texto | Nombre que se muestra al estudiante. |
| `especialidad_materias` | Texto | Materias que sirven para encontrar tutores para la solicitud. |
| `estado` | `Activo` / `Inactivo` | El flujo acepta `Activo` y también un valor vacío. |

### Hoja `DISPONIBILIDAD`

| Columna | Tipo o valores | Uso |
| :--- | :--- | :--- |
| `id_dispo` | Texto | Identifica el cupo que se actualiza al reservar o cancelar. |
| `id_tutor` | Texto | Se relaciona con `TUTORES.id_tutor`. |
| `dia_semana` | Texto | Día en español que se compara con la fecha solicitada. |
| `hora_inicio` | Texto, se recomienda `HH:mm` | Inicio del horario. |
| `hora_fin` | Texto, se recomienda `HH:mm` | Fin del horario que se muestra. |
| `estado` | `Libre` / `Ocupado` | Un cupo ocupado no se ofrece. El nodo de actualización tiene configurado `estado ` con un espacio al final; revisa que coincida con el encabezado de la hoja. |

### Hoja `TUTORIAS`

| Columna | Tipo o valores | Uso |
| :--- | :--- | :--- |
| `id_tutoria` | Texto, prefijo `TUT-` | El flujo de Telegram usa los últimos cinco dígitos de `Date.now()`; el workflow web usa un sufijo aleatorio. |
| `id_estudiante` | Texto (ID o usuario de Telegram) | Identifica al estudiante. Las filas web guardan el usuario `@...`. |
| `id_tutor` | Texto | Tutor seleccionado. |
| `materia` | Texto | Materia solicitada. |
| `fecha` | Texto `AAAA-MM-DD` | Fecha que acepta el Wizard. |
| `hora` | Texto, se recomienda `HH:mm` | Hora de inicio guardada para la tutoría. |
| `estado` | `Solicitada` / `Asignada` / `Cancelada` | El wizard asigna/cancela; la web también puede crear solicitudes `Solicitada`. |

### Hoja `SESSIONS`

| Columna | Tipo o valores | Uso |
| :--- | :--- | :--- |
| `telegram_user` | Texto (ID de Telegram) | Permite encontrar la sesión de cada usuario. |
| `pantalla_actual` | Texto; ahora usa `SOLICITAR_TUTORIA` | Pantalla del Wizard. |
| `paso_actual` | Texto | Puede ser `ELEGIR_MATERIA`, `PEDIR_FECHA`, `CONFIRMAR_OPCION`, `CANCELAR_TUTORIA` o `CERRADA`. |
| `datos_parciales` | Texto con contenido JSON | Guarda los datos necesarios para continuar en el siguiente mensaje. |

La máquina de estados y las reglas de disponibilidad están explicadas en [`docs/ESPECIFICACION_TECNICA.md`](docs/ESPECIFICACION_TECNICA.md).

## Configuración en n8n

1. **Prepara la hoja.** El JSON usa el placeholder `TU_SHEET_ID` y las cuatro pestañas descritas arriba. Selecciona tu documento en cada nodo de Google Sheets.
2. **Importa el flujo.** En n8n, elige **Import from File** y selecciona `TutorBot.json`.
3. **Conecta Telegram.** Crea una credencial **Telegram Bot API** con el token de tu bot de `@BotFather`. Asígnala a `Telegram Trigger` y `Send a text message`.
4. **Conecta Google Sheets.** Crea una credencial **Google Sheets OAuth2** con una cuenta que pueda abrir la hoja. Selecciónala en cada nodo de Sheets y revisa los nombres de las pestañas y columnas, sobre todo `estado` en `DISPONIBILIDAD`.
5. **Activa el workflow.** `Telegram Trigger` recibe mensajes. n8n gestiona el webhook; si la instancia es propia, debe estar disponible desde una URL HTTPS pública. En el JSON no hay un nodo de polling separado.
6. **Haz una prueba.** Envía `/start`, solicita una tutoría y comprueba la ejecución en n8n y los cambios en Sheets. No subas el token ni las credenciales al repositorio.

## Casos de prueba

Estos casos salen de la lógica del JSON y sirven como guía para probar el bot. No se han ejecutado de punta a punta con credenciales reales. Cada mensaje agrega una fila a `SESSIONS`.

| Caso | Qué enviar o preparar | Qué debería hacer n8n | Qué debería cambiar en Sheets |
| :--- | :--- | :--- | :--- |
| Inicio | Un usuario nuevo envía `/start` o `hola`. | Mostrar el menú de materias, salir y cancelar. | Agregar una sesión en `ELEGIR_MATERIA`; no crear tutoría ni cambiar cupos. |
| Reserva exitosa | Elegir una materia, una fecha válida con cupo libre y luego una opción. | Mostrar las opciones y confirmar la reserva con un código. | Agregar una tutoría `Asignada` y marcar el cupo `Ocupado`. |
| Fecha incorrecta | En `PEDIR_FECHA`, enviar una fecha que no existe, como `2026-02-30`. | Rechazarla y volver a pedir una fecha `AAAA-MM-DD`. | No crear tutoría ni cambiar cupos; guardar la sesión en `PEDIR_FECHA`. |
| Cupo ocupado | Pedir una fecha cuyo cupo ya esté en `Ocupado`. | No ofrecer ese cupo; buscar fechas cercanas si no quedan opciones. | No agregar una tutoría para ese cupo. Si dos personas confirman casi al mismo tiempo, ambas podrían tener una opción vieja: el flujo no bloquea ni vuelve a revisar el cupo antes de guardar. |
| Consultar estado | Enviar algo como `estado TUT-12345`. | El flujo no tiene consulta por código; muestra el menú en lugar del estado. | No cambiar `TUTORIAS` ni `DISPONIBILIDAD`; agregar la fila de sesión. |
| Cancelación válida | Elegir cancelar y enviar un código existente. | Buscar el código y procesar la cancelación. | Marcar la tutoría `Cancelada` e intentar dejar el cupo `Libre`. |
| Código inexistente | Elegir cancelar y enviar un código que no existe. | Avisar que no encontró la tutoría y volver al menú. | No cambiar tutorías ni disponibilidad. |

Para llamar estos casos “validados”, ejecútalos en una instancia de pruebas con una copia de la hoja y guarda la evidencia de n8n.

## Problemas comunes

| Problema | Qué revisar |
| :--- | :--- |
| Falla Telegram o Google Sheets | Revisa el token, vuelve a autorizar Google OAuth2 y confirma que la credencial esté asignada a todos los nodos que la necesitan. |
| El bot no acepta la fecha | Usa una fecha real en formato `AAAA-MM-DD`, por ejemplo `2026-11-30`, con guiones y ceros iniciales. |
| La conversación parece trabada | Revisa la fila más reciente de `SESSIONS` para ese `telegram_user` y el contenido de `datos_parciales`. Tras 15 minutos sin actividad, el flujo cierra la sesión al recibir el siguiente mensaje. Prueba `/start`; si sigue igual, puedes poner el último paso en `ELEGIR_MATERIA` y `datos_parciales` en `{}`. |
| La reserva se guarda pero el cupo no cambia | El nodo `Actualizar_DISPONIBILIDAD` tiene `estado ` con espacio final. Compara ese nombre con el encabezado real y prueba el cambio en una copia de la hoja. |
| El tutor no recibe un aviso | Esa función aún no está en el JSON. Hace falta agregar un nodo de notificación y configurar cómo contactar al tutor. |

## Equipo y aportes

| Integrante | Aporte en el proyecto |
| :--- | :--- |
| **Nelly Yulied Benítez Martínez** (`@Yuly18b`) | Subió el flujo principal `TutorBot.json`: el bot de Telegram, el Wizard y la conexión con Google Sheets para consultar tutores, disponibilidad y sesiones, y guardar o cancelar tutorías. También preparó la documentación original y las evidencias del proyecto. |
| **Manuel Esteban Gonzalez Abril** | Preparó la guía de configuración y esta documentación técnica: estados del Wizard, reglas de disponibilidad, diccionario de datos, diagrama y casos de prueba. Los casos son una guía; no se presentan como pruebas ya ejecutadas. |
