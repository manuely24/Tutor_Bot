# Update: Examen 1

**Estudiante:** Manuel Esteban Gonzalez Abril
**Docente:** Didier Vallejo

## Objetivo

Permitir que coordinación consulte qué materias concentran más tutorías durante la semana actual sin revisar cada registro. El reporte toma la semana de lunes a domingo según `America/Bogota`, cuenta filas de `TUTORIAS` con fecha válida y excluye las que estén marcadas como canceladas o anuladas.

## Archivos

- `workflows/Reporte_Tutorias_por_Materia.json`: flujo importable de n8n, con ejecución manual y nodos de Google Sheets, Code y Telegram.
- `snippets/reporte_tutorias_por_materia.js`: código probado que debe coincidir con el contenido del nodo Code.
- `snippets/coordinacion_telegram.js`: lógica de autorización del menú que se integra en `Cerebro_Wizard`.
- `tests/reporte_tutorias_por_materia.test.js`: pruebas locales de rangos de semana, formatos de fecha, materias y formato Telegram.
- `tests/coordinacion_telegram.test.js`: pruebas de acceso, selección por `message.from.id` y reporte desde el menú.
- `evidencias/`: tres capturas sanitizadas del flujo, el mensaje y las pestañas de Sheets.

## Docker, n8n y túnel de Cloudflare

1. Inicia Docker Desktop. Si `tutorbot-n8n` ya está activo en `5678`, consérvalo y comprueba `http://127.0.0.1:5678`. Si no existe, copia `.env.example` a `.env`, usa temporalmente `WEBHOOK_URL=http://127.0.0.1:5678/`, `N8N_HOST=localhost` y `N8N_PROTOCOL=http`, y luego ejecuta:

   ```powershell
   docker compose up -d n8n
   docker compose ps
   ```
2. En una segunda ventana de PowerShell ejecuta y deja abierto:

   ```powershell
   cloudflared tunnel --url http://127.0.0.1:5678
   ```

   Usa `127.0.0.1` explícitamente para evitar conflictos IPv6/502 con `localhost`. Cloudflare mostrará una URL HTTPS de Quick Tunnel.
3. En `.env`, reemplaza los valores temporales: configura `WEBHOOK_URL` con la URL completa, `N8N_HOST` con el hostname solamente (sin esquema), `N8N_PROTOCOL=https` y `GENERIC_TIMEZONE=America/Bogota`. Ejemplo: para `https://abc.trycloudflare.com`, usa `N8N_HOST=abc.trycloudflare.com`. No guardes esa URL real en Git.
4. Ejecuta `docker compose up -d n8n` para aplicar las variables y `docker compose up -d --build` para levantar también la web. `WEBHOOK_URL` es la dirección pública de webhooks, `N8N_HOST` el hostname externo y `N8N_PROTOCOL` el esquema externo HTTPS; Compose establece `N8N_PROXY_HOPS=1`. `GENERIC_TIMEZONE` mantiene las fechas del reporte en `America/Bogota`.
5. Si la URL rápida cambia, actualiza `.env`, recrea el servicio n8n sin borrar el volumen `n8n_data` y vuelve a activar el workflow de Telegram para registrar el webhook con la URL actual. No uses `docker compose down -v`.

El `.env` está excluido de Git. No incluyas tokens, claves, URLs de túnel ni credenciales en exports o capturas.

## Credenciales de Telegram, Google Sheets y coordinador

1. En n8n, crea una credencial **Telegram API** con el token de tu bot creado mediante `@BotFather`. Asígnala a `Telegram Trigger` y `Send a text message` en `TutorBot.json`.
2. Crea una credencial **Google Sheets OAuth2** con acceso a tu hoja `Tutor_Bot`. Asígnala a los nodos de Sheets y selecciona sus pestañas `TUTORES`, `DISPONIBILIDAD`, `TUTORIAS` y `SESSIONS`. En `Leer_TUTORIAS`, verifica que los encabezados correspondan a `materia`, `fecha` y, opcionalmente, `estado`; también acepta `TUTORÍAS`.
3. En el nodo `Cerebro_Wizard`, busca `COORDINADOR_TELEGRAM_USER` y cambia `TU_COORDINADOR_ID` por el ID numérico de tu usuario, consultándolo con `@userinfobot` o leyendo `message.from.id` en una ejecución del trigger. No uses el ID de grupo/chat. Sin configurar un ID numérico válido, el acceso queda denegado.
4. Envía `/start` al bot y elige `7. Coordinación`; elige `1` para el reporte semanal o `2` para volver al menú principal. La autorización se comprueba con `message.from.id` en cada acceso; los demás usuarios reciben “Acceso denegado”.
5. Para probar el reporte por separado, importa `workflows/Reporte_Tutorias_por_Materia.json`, selecciona el documento `Tutor_Bot`, asigna credenciales de Sheets/Telegram y configura `TU_COORDINADOR_ID` para el nodo de envío.

Los JSON no incluyen referencias a credenciales locales ni secretos; asígnalos en tu instancia. No copies valores reales de tokens o IDs personales a Git.

## Reglas del procesamiento

- Acepta fechas `AAAA-MM-DD`, `DD/MM/AAAA` y timestamps ISO con zona horaria. Las fechas ISO con offset se convierten al día calendario de Bogotá; las fechas sin zona conservan el día escrito.
- Solo incluye fechas de la semana calendario actual, de lunes a domingo inclusive.
- Normaliza mayúsculas y tildes al agrupar materias (por ejemplo, `QUIMICA` y `Química`). Incluye materias adicionales y cuenta filas sin materia como `Sin materia`.
- Excluye estados que comienzan con `Cancelada`, `Cancelado`, `Anulada`, `Anulado`, `Canceled` o `Cancelled`.
- El mensaje deja Matemáticas, Programación y Química en ese orden, muestra otras materias después y suma todas las categorías para `TOTAL SEMANA`.

El mensaje usa el formato:

```text
📚 Resumen de Tutorías por Materia

----------------------------

🧮 Matemáticas: [Cantidad]

💻 Programación: [Cantidad]

🧪 Química: [Cantidad]

📈 TOTAL SEMANA: [Suma_Total]
```

## Comprobación local

Desde la raíz del repositorio:

```powershell
node --test tests/reporte_tutorias_por_materia.test.js
```

No se necesita instalar paquetes para estas pruebas.

## Capturas de evidencia

Guarda tres capturas en `evidencias/`, después de ocultar IDs privados, nombres/datos de estudiantes, tokens, credenciales y URLs de Cloudflare:

1. **Nodos en n8n:** muestra `Telegram Trigger`, `Leer_TUTORIAS`, `Cerebro_Wizard` y `Send a text message`; al abrir `Cerebro_Wizard`, oculta el valor personal de `COORDINADOR_TELEGRAM_USER`.
2. **Respuesta en Telegram:** muestra el menú `Coordinación` y el resumen con las cantidades de Matemáticas, Programación, Química y `TOTAL SEMANA`.
3. **Datos en Google Sheets:** muestra la pestaña `TUTORIAS` con encabezados y registros ficticios o anonimizados que correspondan a la semana usada en la respuesta.

Nombres sugeridos: `01-nodos-n8n.png`, `02-reporte-telegram.png` y `03-datos-tutorias.png`.
