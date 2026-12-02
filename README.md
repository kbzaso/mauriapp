# Mis casos — maqueta

Maqueta para validar si a un encargado de salud municipal le sirve una herramienta simple de **gestión de casos**. Hoy trabaja con WhatsApp y de memoria.

No es un producto. Es una demo para mostrar en un teléfono, conversar y recoger reacciones antes de construir algo real.

> **Datos de ejemplo.** Todos los pacientes, RUT y documentos de esta maqueta son inventados. No cargue datos reales de pacientes.

## Qué incluye

- **Asistente (chat):** simula cómo funcionaría un bot dentro de WhatsApp. Entiende mensajes como "pendientes", "cómo va Luis", "listo Rosa", "tiene hora Luis", "nota Luis: no contesta" o un mensaje reenviado con los datos de un paciente.
- **Hoy:** lo pendiente del día, agrupado por lugar (CESFAM, Hospital San Felipe, Hospital Los Andes, Red Salud).
- **Casos:** búsqueda por nombre y filtros por estado (Nuevo, En espera, Con hora, Derivado, Listo).
- **Ficha:**
  - Teléfono, necesidad, lugar, próximo paso y estado.
  - Consentimiento: No pedido, Pedido o Recibido.
  - Derivación: Red Salud Estación Central, o Colina y Chicureo, estos dos *por confirmar*.
  - Recetas y documentos.
  - Notas.
- **Nuevo caso:** pegue un mensaje de WhatsApp y la maqueta rellena nombre, RUT, fecha de nacimiento y teléfono.
- **Teléfonos:** todos se tratan como celulares de Chile. Si el número viene sin código (por ejemplo `8765 4321`), se agrega `+56 9`.
- **Botones de WhatsApp:** abren WhatsApp con un mensaje ya escrito (enlace `wa.me`). No envían nada solos ni hay integración con WhatsApp.
- **Adjuntos estilo WhatsApp:** fotos y PDF, por ejemplo recetas u órdenes, guardados en la ficha del paciente.

### Modo con IA (opcional)

Si el servidor tiene una clave de OpenAI, el asistente:

- Entiende lenguaje natural y ejecuta acciones: crear casos, cambiar estados, agregar notas, guardar teléfonos y preparar mensajes de WhatsApp.
- Transcribe **audios**, grabados en la app o subidos como nota de voz reenviada.
- Lee **fotos de recetas y PDF**, los resume y los adjunta al caso correcto.

Sin clave, el chat funciona igual con respuestas programadas.

## Cómo correrlo

Requisitos: **Node 18 o superior**. No hay dependencias que instalar.

```bash
npm start
# → http://localhost:3000
```

También se puede abrir `index.html` directamente en el navegador. En ese caso funciona solo el modo sin IA.

### Variables de entorno

Créelas en un archivo `.env`. Ese archivo **no se sube al repositorio**.

| Variable | Para qué |
|---|---|
| `AI_KEY` | Clave de OpenAI. Activa el modo con IA, los audios y la lectura de documentos. También sirve `OPENAI_API_KEY`. |
| `DEMO_PIN` | PIN que pide la página antes de usar la IA. **Obligatorio si la app es pública**, para que nadie más gaste la clave. |
| `HOST` | `127.0.0.1` por defecto (en Render usa `0.0.0.0` automáticamente). Use `0.0.0.0` para la red local. |
| `PORT` | `3000` por defecto. Render y otros servicios lo definen solos. |
| `OPENAI_MODEL` | Modelo de chat. Por defecto `gpt-5.4-mini`. |
| `OPENAI_TRANSCRIBE_MODEL` | Modelo de transcripción. Por defecto `gpt-4o-transcribe`. |

Ejemplo de `.env`:

```
AI_KEY=sk-...
DEMO_PIN=2580
```

## Publicarlo en Render

1. En Render, elija **New → Web Service** y conecte este repositorio (rama `main`).
2. Configure lo siguiente:
   - Runtime: **Node**.
   - Build Command: vacío o `npm install`.
   - Start Command: `npm start`.
3. Agregue estas variables de entorno:
   - `AI_KEY`: su clave de OpenAI.
   - `HOST` no hace falta: en Render el servidor escucha en `0.0.0.0` automáticamente.
   - `DEMO_PIN`: un PIN a elección.
4. Abra la URL `https://…onrender.com` en el teléfono.

En el plan gratuito la app se duerme cuando no se usa, y la primera carga demora entre 30 y 50 segundos. Ábrala un minuto antes de la demo.

Grabar audio y tomar fotos desde el teléfono requiere **HTTPS**. Render lo entrega automáticamente.

## Dónde quedan los datos

- Los casos se guardan en el navegador (`localStorage`), y las fotos y PDF en IndexedDB.
- Cada teléfono o navegador tiene su propia copia. No hay base de datos ni sincronización.
- **Reiniciar demo** vuelve a los datos de ejemplo.
- En modo IA, los mensajes, audios y documentos se envían a OpenAI a través del servidor. La clave nunca llega al navegador.

## Antes de usar datos reales

Esta maqueta **no está preparada para datos reales de pacientes**. Antes hay que resolver:

- Quién es dueño de los datos (municipalidad) y cómo se registra el consentimiento.
- El cumplimiento de la Ley 21.719 (datos sensibles de salud).
- Un acuerdo de tratamiento de datos con el proveedor de IA, idealmente sin retención.
- El texto del consentimiento, que es un borrador pendiente de revisión.

## Próximo paso posible

Si la herramienta sirve, el siguiente paso sería un bot real en WhatsApp:

- WhatsApp Business API, con un servidor y una base de datos.
- El mismo asistente con IA que tiene esta maqueta.
- Al principio, el bot conversaría solo con el encargado, no con pacientes.

## Archivos

- `index.html`: toda la app (HTML, CSS y JavaScript, sin compilación).
- `server.js`: servidor mínimo en Node. Sirve la página y hace de intermediario con OpenAI.
- `package.json`: script `npm start`.
