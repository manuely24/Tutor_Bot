# TutorBot: estados y disponibilidad

Este documento explica cómo funciona el Wizard según el archivo `TutorBot.json`. El workflow usa la hoja `Tutor_Bot` y estas cuatro pestañas: `TUTORES`, `DISPONIBILIDAD`, `TUTORIAS` y `SESSIONS`.

## 1. Qué hace cada parte

1. `Telegram Trigger` recibe mensajes.
2. `Leer_TUTORES`, `Leer_DISPONIBILIDAD`, `Leer_SESSIONS` y `Leer_TUTORIAS` consultan las hojas. `Merge` junta sus resultados.
3. `Cerebro_Wizard` identifica al usuario, busca su sesión más reciente y decide qué mensaje enviar y qué datos guardar.
4. `Send a text message` responde al chat que inició la conversación.
5. `Guardar_SESSION` agrega una fila por mensaje. Al reservar, `Guardar_TUTORIA` agrega la tutoría y `Actualizar_DISPONIBILIDAD` ocupa el cupo. Al cancelar, `Actualizar_TUTORIAS` cambia el estado de la tutoría y `Actualizar_DISPONIBILIDAD` intenta dejar libre el cupo.

El workflow no envía mensajes al tutor ni bloquea cupos mientras dos reservas están en curso.

## 2. Estados del Wizard

`pantalla_actual` se guarda como `SOLICITAR_TUTORIA`. El paso actual va en `paso_actual` y los datos que el bot necesita para seguir se guardan como JSON en `datos_parciales`.

| `paso_actual` | Qué espera el bot | Qué pasa después |
| :--- | :--- | :--- |
| `ELEGIR_MATERIA` | El menú ofrece Programación, Bases de Datos, Matemáticas y Lógica. También permite salir o cancelar. `/start`, `hola` y `menú` muestran el menú. | Una materia válida lleva a `PEDIR_FECHA`. Cancelar lleva a `CANCELAR_TUTORIA`; salir lleva a `CERRADA`. Si la opción no coincide, el bot vuelve a mostrar el menú. |
| `PEDIR_FECHA` | Una fecha real en formato `AAAA-MM-DD`, o el número de una fecha sugerida que siga guardada en la sesión. No comprueba que la fecha sea futura. | Si encuentra cupos, guarda las opciones y pasa a `CONFIRMAR_OPCION`. Si no, busca hasta tres fechas cercanas dentro de 21 días y mantiene `PEDIR_FECHA`. Una fecha inválida también mantiene ese paso. |
| `CONFIRMAR_OPCION` | Un número que corresponda a una de las opciones guardadas. | Una selección válida crea una tutoría `Asignada`, marca el cupo `Ocupado` y vuelve a `ELEGIR_MATERIA`. Un número fuera de rango no cambia de paso. |
| `CANCELAR_TUTORIA` | El código de la tutoría, por ejemplo `TUT-08368`. | Si encuentra el código, marca la tutoría `Cancelada` e intenta liberar el cupo. Si no, avisa que no encontró la tutoría. En ambos casos vuelve al menú. |
| `CERRADA` | Se activa al escribir `salir`. La inactividad se detecta cuando llega un mensaje después de 15 minutos sin actividad. | El bot cierra la conversación y, si expiró por inactividad, informa que la sesión anterior terminó. |

Cada mensaje agrega una fila a `SESSIONS`. Para continuar la conversación, el código toma la última fila que encuentra para ese `telegram_user`. `datos_parciales` puede contener la materia, fecha, opciones disponibles, sugerencias y hora de la última actividad.

## 3. Cómo se revisa la disponibilidad

Para una fecha elegida, `Cerebro_Wizard` hace lo siguiente:

1. Calcula el día de la semana y busca filas de `DISPONIBILIDAD` para ese día.
2. Busca tutores que tengan la materia solicitada. Acepta tutores con estado `Activo` o vacío.
3. Descarta los cupos cuyo estado contenga `ocupado`, `reservado` o `asignado`. Un estado vacío o `Libre` puede ofrecerse.
4. Muestra las horas y los tutores que encontró. Al confirmar, cambia el estado del cupo a `Ocupado`.
5. Si no encuentra cupo, busca hasta tres fechas con disponibilidad en un rango de 21 días alrededor de la fecha pedida.

### Límites actuales

- La búsqueda compara el día y el estado del cupo. No compara los rangos de horas para detectar cruces entre horarios.
- Las opciones se guardan antes de que el estudiante confirme y no se consultan otra vez en ese momento. Dos solicitudes al mismo tiempo podrían recibir el mismo cupo libre. No hay bloqueo ni actualización atómica en Google Sheets.
- Al reservar se escribe `Asignada`; al cancelar, `Cancelada`. El flujo no escribe `Solicitada`, `Confirmada` ni `Finalizada`.
- Telegram responde al chat del estudiante. No hay nodo ni destino configurado para avisarle al tutor.
- Para cancelar, el flujo busca el código en `TUTORIAS`, pero no comprueba que esa fila pertenezca al usuario que envía el código. Hay que agregar esa comprobación antes de usarlo con usuarios reales.
- El nodo `Actualizar_DISPONIBILIDAD` tiene configurada la columna `estado ` con un espacio al final. El encabezado de la hoja debe coincidir; de lo contrario, hay que corregir el mapeo.
- No hay una opción para consultar el estado de una tutoría sin cancelarla.

## 4. Campos que usa el flujo

Sheets no fuerza estos tipos; son los formatos que espera el workflow.

| Pestaña | Campos | Notas |
| :--- | :--- | :--- |
| `TUTORES` | `id_tutor`, `nombre`, `especialidad_materias`, `estado` | Los campos son texto. Para `estado`, el código acepta `Activo` o vacío. |
| `DISPONIBILIDAD` | `id_dispo`, `id_tutor`, `dia_semana`, `hora_inicio`, `hora_fin`, `estado` | Horas recomendadas en `HH:mm`; día en español; estado habitual `Libre` u `Ocupado`. Revisa el espacio final en el mapeo de `estado `. |
| `TUTORIAS` | `id_tutoria`, `id_estudiante`, `id_tutor`, `materia`, `fecha`, `hora`, `estado` | `fecha` usa `AAAA-MM-DD`. `id_tutoria` se genera como `TUT-` más los últimos cinco dígitos de `Date.now()`, por lo que puede repetirse. El nodo guarda `hora`, no `hora_inicio` ni `hora_fin`. Los estados que escribe son `Asignada` y `Cancelada`. |
| `SESSIONS` | `telegram_user`, `pantalla_actual`, `paso_actual`, `datos_parciales` | `telegram_user` es el ID de Telegram; `pantalla_actual` usa `SOLICITAR_TUTORIA`; `datos_parciales` contiene texto JSON. |

## 5. Antes de usarlo con estudiantes

1. Prueba qué pasa si dos personas intentan reservar el mismo cupo y vuelve a revisar la disponibilidad justo antes de guardar.
2. Confirma que el nodo actualice la fila correcta y corrige el espacio final de `estado ` si no coincide con el encabezado real.
3. Al cancelar, comprueba que el código pertenece al estudiante que lo envió.
4. Si necesitas una consulta de estado, agrégala como una opción distinta de cancelar.
5. Si el tutor debe recibir avisos, agrega el nodo y configura su medio de contacto.

## 6. Inicio de Telegram y vínculo desde el portal

El código de `Cerebro_Wizard` distingue `/start` de `/start <ID_TUTORIA>`. El comando sin argumento conserva el menú. El comando con ID acepta únicamente entre 1 y 64 caracteres alfanuméricos, `-` o `_`, busca una coincidencia sin distinguir mayúsculas en `TUTORIAS`, responde con los datos de esa fila y escribe el ID consultado en `SESSIONS.datos_parciales`. Un ID inexistente produce un mensaje claro y no modifica tutorías ni disponibilidad.

El enlace generado tiene el formato `https://t.me/TU_NOMBRE_BOT?start=TUT-12345`. El workflow `TutorBot_Web.json` puede crear filas en `TUTORIAS`; los enlaces creados tras una reserva web apuntan al ID real que se acaba de guardar.

## 7. Configuración de n8n en este repositorio

El canvas del workflow agrupa visualmente la entrada y lecturas, la combinación y lógica del Wizard, la sesión y respuesta, y las ramas de reserva/cancelación mediante notas adhesivas. Las posiciones y notas no cambian las conexiones.

El export `TutorBot.json` no contiene tokens ni IDs de credenciales locales. Después de importarlo, asigna las credenciales creadas en tu instancia y configura `TU_SHEET_ID` en los nodos de Google Sheets. Ejecuta `Leer_TUTORES` y confirma que entrega filas antes de activar el flujo.

La columna de actualización de disponibilidad se llama `estado ` en el mapeo exportado, con un espacio al final. Verifica si el encabezado real en `DISPONIBILIDAD` coincide exactamente antes de ejecutar una reserva o cancelación; no cambies la hoja de datos de producción para compensar el nombre sin confirmar cuál es el correcto.

El contenedor local se gestiona desde `docker-compose.yml`, con `WEBHOOK_URL` HTTPS en `.env` (mapeada por Compose a `WEBHOOK_URL` en n8n) y el volumen externo `n8n_data`. El servicio `web` se publica solo en `127.0.0.1:8080` y llama al webhook web usando la red Docker privada.

## 8. API web y reservas

El workflow adicional `TutorBot_Web.json` expone un webhook `POST /webhook/tutorbot-web` con **Header Auth**. El servicio web agrega el encabezado `X-TutorBot-API-Token` desde `N8N_WEBHOOK_AUTH_TOKEN`; el secreto no se incluye en `web/` ni en el JSON del workflow. Crea la credencial Header Auth en n8n y asigna esa credencial al nodo `Webhook Web`.

El webhook lee `TUTORES`, `DISPONIBILIDAD` y `TUTORIAS` para responder el catálogo, calcular franjas, buscar IDs y verificar de nuevo una reserva. Los modos web son:

- **Pendiente:** agrega una fila `Solicitada` a `TUTORIAS`, sin tutor asignado. La hora preferida es opcional; si no se elige, guarda `Por definir`.
- **Confirmación inmediata:** vuelve a comprobar fecha, tutor, estado de disponibilidad y cruces con tutorías existentes; agrega una fila `Asignada` con el tutor y la hora elegidos.
- **Continuar por Telegram:** abre `TU_NOMBRE_BOT` sin crear otra fila. Configura el nombre de usuario de tu bot en la web para que el botón abra el bot con `?start=<ID_TUTORIA>`.

Ambos modos de escritura notifican `TELEGRAM_ADMIN_CHAT_ID` mediante la credencial Telegram de n8n. Si la fila se guardó pero la notificación falla, la respuesta API conserva el éxito de la reserva e indica que el aviso no se envió.

El workflow web no actualiza la fila de `DISPONIBILIDAD`: esa hoja representa bloques semanales y marcar todo el bloque como ocupado podría eliminar futuras horas válidas. Las tutorías existentes se usan para calcular cruces en la fecha específica. Google Sheets no proporciona bloqueo transaccional en esta implementación; las revalidaciones reducen conflictos pero no eliminan la carrera entre solicitudes simultáneas. Para operación de alto volumen se requiere persistencia transaccional.

El sitio pide nombre, correo, usuario de Telegram y notas opcionales para enviar el aviso administrativo. En `TUTORIAS`, el campo `id_estudiante` guarda el usuario de Telegram; correo, nombre y notas no se escriben en columnas que no existen. Protege las ejecuciones y políticas de retención de n8n porque contienen los datos del webhook.
