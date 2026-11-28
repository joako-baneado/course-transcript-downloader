# Course Transcript Downloader

Extensión de Chrome (Manifest V3) para descargar automáticamente los transcripts de sesiones de cursos en formato **Markdown (`.md`)**, iniciando con **Google Skills** (`skills.google` y `cloudskillsboost.google`) y con arquitectura modular basada en adaptadores para añadir nuevas plataformas fácilmente.

## Características

- **Descarga automática con interruptor:** Al abrir una sesión con transcript, lectura interactiva (`html_bundle`), quiz (`ql-quiz`) o documento/PDF, espera a que cargue y lo guarda automáticamente en `Descargas/<Curso>/<Módulo>/<Lección>.md` (o `.pdf`) sin duplicar sesiones ya descargadas.
- **Descarga de documentos / PDF opcional:** Interruptor independiente en el popup para guardar automáticamente las guías y PDFs del curso dentro de la carpeta del módulo.
- **Descarga manual, por módulo y por curso:** Desde el popup puedes descargar la sesión actual, descargar todas las sesiones del módulo actual (**Descargar módulo actual**), o recorrer el curso completo (**Descargar curso en lote**).
- **Timestamps opcionales:** Interruptor para incluir o quitar marcas de tiempo (`00:00`) en el Markdown generado.
- **Historial de descargas:** Lista las últimas descargas y permite limpiar el historial para volver a descargar sesiones automáticamente.

## Instalación en Chrome (Modo desarrollador)

1. Abre `chrome://extensions` en Google Chrome.
2. Activa el **Modo de desarrollador** (esquina superior derecha).
3. Haz clic en **Cargar descomprimida** (`Load unpacked`).
4. Selecciona la carpeta:
   `C:\Users\User\.gemini\antigravity\scratch\course-transcript-downloader`

## Estructura del proyecto

- `manifest.json` — Configuración Manifest V3 y permisos (`downloads`, `storage`, `tabs`).
- `adapters/base.js` — Utilidades compartidas (`CTD`), recorrido de Light + Shadow DOM, sanitización de rutas y formateador Markdown.
- `adapters/google-skills.js` — Adaptador para `skills.google` y `cloudskillsboost.google`.
- `content.js` — Detección de navegación SPA, estabilización del transcript, descarga automática y flujo en lote.
- `background.js` — Service worker para descargas (`chrome.downloads`), historial y estado del lote.
- `popup.html`, `popup.css`, `popup.js` — Interfaz emergente con interruptores, acciones y descargas recientes.
