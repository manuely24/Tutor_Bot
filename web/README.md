# Portal web de TutorBot

El portal permite consultar materias y franjas reales, crear una tutoría en Google Sheets, buscar su estado y abrir el bot `TU_NOMBRE_BOT` con un deep link. El sitio y su pequeño backend se ejecutan juntos en Docker Compose; el backend guarda la clave de acceso al webhook y nunca la expone al navegador.

## Funciones

- **Catálogo en vivo:** materias y tutores activos desde `Tutor_Bot` → `TUTORES`.
- **Disponibilidad en vivo:** franjas calculadas desde `DISPONIBILIDAD` y cotejadas con tutorías existentes en `TUTORIAS`.
- **Tres formas de continuar:** crear una solicitud pendiente, confirmar una franja libre o abrir el bot en Telegram.
- **Registro y notificación:** las solicitudes web se escriben en `TUTORIAS`; n8n avisa al chat administrativo por Telegram.
- **Seguimiento y enlaces:** consulta tutorías por ID/identificador de estudiante y valida IDs de `TUTORIAS` antes de generar `https://t.me/TU_NOMBRE_BOT?start=<ID_TUTORIA>`.
- **Panel de coordinación:** todavía muestra datos de demostración; no lo uses como informe operativo.

La aplicación no depende de npm ni de un proceso de compilación. Se usa solo la biblioteca estándar de Node.js del contenedor.

## Ejecutar con Docker Compose

Desde la raíz del repositorio, abre PowerShell:

```powershell
Copy-Item .env.example .env
notepad .env
docker volume inspect n8n_data
if ($LASTEXITCODE -ne 0) { docker volume create n8n_data }
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

Completa `.env` con:

| Variable | Uso |
|---|---|
| `WEBHOOK_URL` | URL HTTPS pública del túnel al puerto `5678` para que Telegram llegue al trigger. |
| `WEB_PORT` | Puerto local del portal; predeterminado `8080`. |
| `N8N_WEBHOOK_AUTH_TOKEN` | Secreto aleatorio de al menos 32 caracteres compartido solo entre el backend web y la credencial Header Auth de n8n. |
| `TELEGRAM_ADMIN_CHAT_ID` | ID numérico del chat privado/grupo que recibe notificaciones. El administrador debe iniciar el bot primero; si se usa grupo, añade el bot al grupo. |

El sitio queda en `http://localhost:8080` y n8n en `http://localhost:5678`. Compose publica la web solo en `127.0.0.1`; el navegador no puede llamar el webhook interno ni leer el token. No configures un túnel público al puerto `8080`. El túnel HTTPS de Telegram solo apunta al puerto `5678`.

Genera el token en el equipo local; no lo pongas en la línea de comandos compartida ni en Git. Por ejemplo, Python puede mostrar un valor aleatorio:

```powershell
py -c "import secrets; print(secrets.token_urlsafe(32))"
```

Copia ese valor manualmente a `.env` y a la credencial de n8n. `.env` está excluido por `.gitignore`; comparte únicamente `.env.example`.

## Configurar n8n

1. En n8n, crea una credencial **Header Auth** con encabezado `X-TutorBot-API-Token` y valor idéntico al de `N8N_WEBHOOK_AUTH_TOKEN`.
2. Importa `TutorBot_Web.json` y asígnale esa credencial al nodo `Webhook Web`.
3. En los nodos de Google Sheets, selecciona las credenciales OAuth2 con acceso a `Tutor_Bot`. Verifica que `TUTORES`, `DISPONIBILIDAD` y `TUTORIAS` devuelvan sus filas y encabezados.
4. En `Guardar tutoría web`, confirma que los encabezados de `TUTORIAS` sean `id_tutoria`, `id_estudiante`, `id_tutor`, `materia`, `fecha`, `hora` y `estado`.
5. Asigna al nodo `Avisar al chat administrativo` tu credencial Telegram, configurada con `TU_TOKEN_TELEGRAM`.
6. Configura `TELEGRAM_ADMIN_CHAT_ID` con el chat ID numérico del administrador (`TU_COORDINADOR_ID` como placeholder). Inicia tu bot desde la cuenta personal que recibirá los mensajes y revisa `message.chat.id` en la ejecución de `TutorBot.json`; para grupos, añade el bot y lee el ID del grupo en una ejecución. Un bot no puede iniciar chats privados por sí solo.
7. Guarda y activa `TutorBot_Web.json`. Su URL de producción debe corresponder a `http://n8n:5678/webhook/tutorbot-web` desde la red Docker.
8. Mantén activo el workflow original `TutorBot.json` para procesar `/start` y los enlaces `?start=<ID_TUTORIA>`.
9. Si cambias `N8N_WEBHOOK_AUTH_TOKEN`, actualiza también la credencial Header Auth en n8n y reinicia el backend web:

   ```powershell
   docker compose up -d --build web
   ```

   Si cambia `TELEGRAM_ADMIN_CHAT_ID`, reinicia el servicio web. Si cambia `WEBHOOK_URL`, recrea n8n y desactiva/activa el workflow de Telegram para registrar el webhook HTTPS actual.

No escribas el token de Telegram, el de Header Auth ni credenciales OAuth en archivos del repositorio. Usa las credenciales protegidas de n8n.

## Cómo se determina la disponibilidad

El webhook lee las filas de `TUTORES`, `DISPONIBILIDAD` y `TUTORIAS` en cada consulta. Solo presenta materias de tutores activos y filas con estado libre/disponible; calcula bloques de 60 minutos dentro de cada rango y descarta horas que se solapen con tutorías vigentes para esa fecha.

Una **solicitud pendiente** se guarda con estado `Solicitada`, sin tutor asignado y con `hora` igual a la hora preferida o `Por definir`. Una **confirmación** vuelve a comprobar la franja y se guarda con estado `Asignada` y su tutor. Ninguno de los modos modifica el estado de la fila semanal de `DISPONIBILIDAD`: cambiarla podría bloquear todo el bloque recurrente. La ocupación se deriva de las filas de `TUTORIAS`.

Google Sheets no ofrece una operación transaccional de bloqueo para este flujo. Para el volumen de demostración se revalida inmediatamente antes de escribir, pero dos confirmaciones simultáneas podrían competir. No uses esta implementación para reservas de alto volumen sin añadir una base de datos con unicidad/transacciones.

El `id_estudiante` de las filas creadas desde la web contiene el usuario de Telegram. Nombre, correo y notas se envían en el aviso de coordinación, pero no se agregan a columnas inexistentes en la hoja. Los logs de n8n pueden incluir datos de ejecución: limita su acceso y retención.

## Prueba manual

1. Abre `http://localhost:8080` y espera a que cargue el catálogo desde Sheets.
2. Selecciona una materia y una fecha futura que tenga disponibilidad.
3. Envía una solicitud pendiente sin franja o confirma una franja visible.
4. Comprueba en `TUTORIAS` el ID devuelto, el estado, la materia, la fecha y el usuario.
5. Comprueba el mensaje enviado a `TELEGRAM_ADMIN_CHAT_ID`.
6. En seguimiento, busca el ID y pulsa **Consultar y validar** en el generador del deep link.
7. Abre el enlace y confirma que tu bot recibe `/start <ID_TUTORIA>` y consulta el registro.
8. Cambia la modalidad a Telegram para abrir el menú sin crear una reserva web.

Si la web muestra un error, revisa `docker compose logs --tail 100 web n8n` y la ejecución del workflow web en n8n. Una notificación puede fallar después de guardar: en ese caso el sitio indica que la tutoría sí quedó registrada y que se debe avisar a coordinación por otro medio.

## Verificaciones seguras

```powershell
docker compose ps
docker compose config --quiet
Invoke-RestMethod http://localhost:8080/healthz
node --test web/tests/*.test.mjs
git status --short
git diff --check
```

Antes de compartir cambios, confirma que `.env` no aparezca en Git y que el export `TutorBot_Web.json` solo contenga nombres/IDs de credenciales, nunca valores de secretos.
