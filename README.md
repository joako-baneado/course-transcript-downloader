# Course Transcript Downloader

Extensión de Chrome (**Manifest V3**) diseñada para exportar automáticamente **transcripts de videos**, **lecturas interactivas (`html_bundle`)**, **quizzes (`ql-quiz`)** y **documentos/PDF** de cursos en **Markdown (`.md`)** limpio y organizado por carpetas numeradas.

> **Plataformas soportadas actualmente:** `skills.google`, `cloudskillsboost.google` (y módulos embebidos en `storage.googleapis.com/cloud-training/*`), con arquitectura modular por adaptadores lista para sumar otras plataformas.

---

## Características principales

- **Descarga automática inteligente:** Al abrir una lección, espera a que el contenido se estabilice (con debounce para no ralentizar la página) y guarda el archivo sin repetir sesiones ya descargadas.
- **Organización automática por curso, módulo y orden:** Usa `<ql-contents-menu>` y los breadcrumbs para numerar carpetas de módulos y archivos (`01 - ...`, `02 - ...`).
- **Soporte completo de formatos de curso:**
  - **Videos:** Extrae el transcript con marcas de tiempo opcionales y añade el enlace normalizado de YouTube (`https://www.youtube.com/watch?v=...`).
  - **Lecturas interactivas (`html_bundle`):** Convierte encabezados, párrafos, listas, tablas, **flipcards**, **pestañas (tabs)**, **carruseles/sliders**, **acordeones** e **hipervínculos en línea** (`[texto](url)`), además de delimitar el transcript de videos embebidos con `### Transcript del video`.
  - **Quizzes (`ql-quiz`):** Exporta porcentaje mínimo, tipo de pregunta (*Opción única* / *Selección múltiple*), opciones en checkboxes (`- [ ]` / `- [x]`) y resultado/feedback si ya fue enviado.
  - **Documentos / PDF:** Descarga guías de estudio y archivos adjuntos directamente en la carpeta del módulo correspondiente.
- **Descarga por módulo o curso completo:** Desde el popup puedes descargar la sesión actual, recorrer **solo el módulo actual** o descargar **todo el curso en lote**.

---

## Showcase: Estructura de carpetas generada

Dentro de tu carpeta **Descargas**, los archivos quedan ordenados exactamente en la secuencia del curso:

```text
Descargas/
└── Gen AI- Beyond the Chatbot/
    ├── 01 - Course introduction/
    │   └── 01 - Executive introduction.md
    ├── 02 - Introduction to gen AI for businesses/
    │   ├── 01 - Introduction to Gen AI- Beyond the Chatbot.md
    │   ├── 02 - The business impact of generative AI.md
    │   ├── 03 - Agent Platform and multimodal gen AI.md
    │   └── 04 - Quiz 1.md
    ├── 03 - Introduction to gen AI foundations/
    │   ├── 01 - Foundations of gen AI.md
    │   └── ...
    └── 05 - Course resources/
        └── 01 - Course study guide.pdf
```

---

## Showcases de salida en Markdown

### 1. Sesión de Video (Transcript)

```markdown
# Executive introduction

- **Ruta:** Generative AI Leader Certification
- **Curso:** Gen AI: Beyond the Chatbot
- **Módulo:** Course introduction
- **Plataforma:** Google Skills
- **Tipo:** Video (Transcript)
- **URL:** https://www.skills.google/paths/1951/course_templates/1268/video/638548
- **Video:** https://www.youtube.com/watch?v=_DMrYuPzUII
- **Fecha:** 2026-11-28

---

## Transcript

- **00:00** — EUGÉNIE RIVES: So when leader and team member are not leveraging gen AI, we see different risk coming with it.
- **00:06** — One of the risk is slowing down productivity.
```

*(Si desactivas **Incluir timestamps**, el transcript se agrupa automáticamente en párrafos corridos).*

### 2. Lectura interactiva (`html_bundle` con widgets, enlaces y video embebido)

```markdown
# The business impact of generative AI

- **Ruta:** Generative AI Leader Certification
- **Curso:** Gen AI: Beyond the Chatbot
- **Módulo:** Introduction to gen AI for businesses
- **Plataforma:** Google Skills
- **Tipo:** Lectura interactiva
- **URL:** https://www.skills.google/paths/1951/course_templates/1268/html_bundles/638550
- **Fecha:** 2026-11-28

---

## Introduction

> [The business impact of generative AI - Intro](https://www.youtube.com/watch?v=YovkGe8FtEY)

---

### Transcript del video

Brett: What do you think of when you hear generative AI? ...

---

## Using generative AI

- **Create:** Generate new content.
- **Summarize:** Condense large amounts of information into concise summaries.

#### Create

- Draft emails to clients using [Gemini in Gmail](https://workspace.google.com/products/gmail/).
```

### 3. Quiz (`ql-quiz`)

```markdown
# Quiz 1

- **Ruta:** Generative AI Leader Certification
- **Curso:** Gen AI: Beyond the Chatbot
- **Módulo:** Introduction to gen AI for businesses
- **Plataforma:** Google Skills
- **Tipo:** Quiz
- **Porcentaje mínimo:** 75%
- **URL:** https://www.skills.google/paths/1951/course_templates/1268/quizzes/638552
- **Fecha:** 2026-11-28

---

## Pregunta 1 *(Opción única)*

Which of the following defines generative AI?

- [ ] A specific application, like a chatbot, that utilizes AI technology.
- [ ] A type of artificial intelligence that analyzes existing data to identify patterns and make predictions.
- [ ] A type of artificial intelligence that focuses on automating repetitive tasks and improving efficiency.
- [ ] A type of artificial intelligence that can create new content, including images, text and music.
```

### 4. Documento / PDF

Las sesiones de recursos (`Course study guide`, etc.) se descargan directamente desde su URL firmada con su extensión original (por ejemplo `05 - Course resources/01 - Course study guide.pdf`) cuando el interruptor **Descargar documentos / PDF** está activado.

---

## Controles del Popup

| Control | Descripción |
| :--- | :--- |
| **Descarga automática** | Guarda cada sesión al abrirla (evita duplicados usando el historial). |
| **Incluir timestamps** | Alterna entre marcas de tiempo (`00:00`) o párrafos continuos. |
| **Descargar documentos / PDF** | Habilita o deshabilita la descarga automática de PDFs y guías. |
| **Descargar sesión actual (.md / .pdf)** | Fuerza la descarga inmediata de la actividad abierta. |
| **Descargar módulo actual (N)** | Recorre únicamente las `N` sesiones del módulo actual y se detiene al terminar. |
| **Descargar curso en lote** | Avanza automáticamente sesión por sesión con el botón `Next`. |
| **Limpiar historial** | Borra el registro para permitir volver a descargar sesiones automáticamente. |

---

## Instalación en Chrome (Modo desarrollador)

1. Clona o descarga este repositorio.
2. Abre `chrome://extensions` en Google Chrome.
3. Activa el **Modo de desarrollador** (esquina superior derecha).
4. Haz clic en **Cargar descomprimida** (`Load unpacked`) y selecciona la carpeta del proyecto (`course-transcript-downloader`).
5. Abre cualquier curso en `skills.google` o `cloudskillsboost.google`.

---

## Arquitectura y cómo agregar otra plataforma

```text
course-transcript-downloader/
├── manifest.json                 # Configuración Manifest V3 y permisos
├── background.js                 # Service worker: chrome.downloads, historial y estado del lote
├── content.js                    # Observador SPA con debounce, toast y orquestación de lote
├── popup.html / .css / .js       # Interfaz emergente con interruptores, acciones e historial
├── icons/                        # Iconos PNG (16, 48, 128)
└── adapters/
    ├── base.js                   # Namespace CTD, Shadow DOM walker, rutas y formateador Markdown
    ├── google-skills.js          # Adaptador para skills.google y cloudskillsboost.google
    └── html-bundle-frame.js      # Extractor en iframe para lecturas HTML5 y pistas WebVTT
```

Para añadir soporte a otra plataforma (Coursera, Udemy, Platzi, etc.):
1. Crea un nuevo archivo en `adapters/<plataforma>.js` llamando a `CTD.registerAdapter({ id, name, matches, extract, getNextControl })`.
2. Registra su dominio en `host_permissions` y `content_scripts` dentro de `manifest.json`.
