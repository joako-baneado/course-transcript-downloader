<div align="center">

<img src="icons/icon128.png" alt="Course Transcript Downloader" width="84" />

# Course Transcript Downloader

**Turn online courses into a clean, structured Markdown knowledge base — automatically.**

[![Chrome Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/mv3/)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-Zero-10B981)](#architecture)
[![Local First](https://img.shields.io/badge/Privacy-100%25%20Local-6366F1)](#why-course-transcript-downloader)
[![Obsidian & Notion Ready](https://img.shields.io/badge/Output-Markdown%20%2B%20PDF-0F172A)](#showcases)

[Features](#features) • [Showcases](#showcases) • [Quick Start](#quick-start) • [Architecture](#architecture) • [Add a Platform](#add-a-new-platform)

</div>

---

## Why Course Transcript Downloader?

Online learning platforms lock valuable knowledge inside dynamic web players, nested iframes, interactive widgets, and unsearchable quizzes. **Course Transcript Downloader** runs quietly in your browser and exports every session you open — or an entire module/course at once — into **numbered folders of clean `.md` and `.pdf` files**, ready for **Obsidian**, **Notion**, **NotebookLM**, or **AI/RAG workflows**.

- **100% local & private:** Zero external servers, zero telemetry, zero accounts required.
- **Zero build step:** Pure vanilla JavaScript with Manifest V3 — load it directly in Chrome in 15 seconds.
- **Adapter-first architecture:** Built for **Google Skills** (`skills.google` / `cloudskillsboost.google`) out of the box, and cleanly extensible to any course platform.

---

## Features

| Capability | What it does |
| :--- | :--- |
| **Auto-Capture Mode** | Automatically saves each lesson once the SPA settles, skipping duplicates via local history. |
| **4 Content Extractors** | Supports **Video Transcripts**, **Interactive Readings (`html_bundle`)**, **Quizzes**, and **PDF / Study Guides**. |
| **Numbered Folder Tree** | Organizes files into `<Course>/<01 - Module>/<01 - Lesson>.md` matching the exact syllabus order. |
| **Interactive Widget Parser** | Extracts **flipcards**, **tabs**, **carousels/sliders**, **accordions**, **tables**, and **inline links** `[text](url)`. |
| **Clean Video Metadata** | Normalizes embedded YouTube links (`watch?v=...`) and isolates video speech under `### Transcript del video`. |
| **Module & Course Batching** | Download the **current session**, **current module only**, or **entire course** hands-free. |
| **Performance & UX Safe** | Debounced DOM observer, cached syllabus parsing, and automatic pause while watching videos in fullscreen. |

---

## Showcases

### Organized Output Tree

Inside your Chrome **Downloads** directory, every course becomes a clean, ordered archive:

```text
Downloads/
└── Cloud Architecture Fundamentals/
    ├── 01 - Core Concepts/
    │   └── 01 - Welcome & Course Overview.md
    ├── 02 - Designing Scalable Systems/
    │   ├── 01 - Distributed Systems Principles.md
    │   ├── 02 - Load Balancing & Caching Patterns.md
    │   └── 03 - Module Checkpoint Quiz.md
    └── 03 - Course Resources/
        └── 01 - Reference Architecture Study Guide.pdf
```

### Markdown Output Examples

<details open>
<summary><strong>1. Video Session — Normalized YouTube link + timestamped or paragraph transcript</strong></summary>

```markdown
# Welcome & Course Overview

- **Ruta:** Cloud Architect Learning Path
- **Curso:** Cloud Architecture Fundamentals
- **Módulo:** Core Concepts
- **Plataforma:** Google Skills
- **Tipo:** Video (Transcript)
- **URL:** https://www.skills.google/paths/100/course_templates/200/video/1001
- **Video:** https://www.youtube.com/watch?v=dQw4w9WgXcQ
- **Fecha:** 2026-11-28

---

## Transcript

- **00:00** — SPEAKER: Welcome to Cloud Architecture Fundamentals.
- **00:05** — In this module, we explore how resilient systems handle traffic spikes.
- **00:12** — Let us start by examining stateless services and horizontal scaling.
```

> Toggle **Incluir timestamps** off in the popup to merge cues into clean prose paragraphs instead.

</details>

<details>
<summary><strong>2. Interactive Reading — Flipcards, Tabs, Carousels, Inline Links & Embedded Video Transcript</strong></summary>

```markdown
# Distributed Systems Principles

- **Ruta:** Cloud Architect Learning Path
- **Curso:** Cloud Architecture Fundamentals
- **Módulo:** Designing Scalable Systems
- **Plataforma:** Google Skills
- **Tipo:** Lectura interactiva
- **URL:** https://www.skills.google/paths/100/course_templates/200/html_bundles/1002
- **Fecha:** 2026-11-28

---

## Overview

> [Distributed Systems Intro](https://www.youtube.com/watch?v=abc123XYZ00)

---

### Transcript del video

Host: Every distributed system balances consistency, availability, and partition tolerance.

---

## Core Pillars

- **Reliability:** Recover gracefully from hardware or network failures.
- **Scalability:** Handle growing load without degrading latency.

#### Caching Strategies

- Cache static assets at the edge using [Cloud CDN](https://cloud.google.com/cdn).
- Reduce database read pressure with in-memory stores.
```

</details>

<details>
<summary><strong>3. Quiz — Question types, passing threshold & Markdown checkboxes</strong></summary>

```markdown
# Module Checkpoint Quiz

- **Ruta:** Cloud Architect Learning Path
- **Curso:** Cloud Architecture Fundamentals
- **Módulo:** Designing Scalable Systems
- **Plataforma:** Google Skills
- **Tipo:** Quiz
- **Porcentaje mínimo:** 75%
- **URL:** https://www.skills.google/paths/100/course_templates/200/quizzes/1003
- **Fecha:** 2026-11-28

---

## Pregunta 1 *(Opción única)*

Which pattern improves read throughput by offloading repeated queries from the primary database?

- [ ] Synchronous two-phase commit
- [ ] Read replicas paired with a caching layer
- [ ] Increasing single-node vertical lock contention

## Pregunta 2 *(Selección múltiple)*

Which two practices improve fault tolerance across regions? Select two.

- [ ] Multi-region active-active deployment
- [ ] Hardcoding single-zone IP addresses
- [ ] Automated health checks with failover routing
```

</details>

<details>
<summary><strong>4. Resource / Study Guide — Automatic PDF & Document download</strong></summary>

When a session contains a downloadable guide or slide deck (`document` activity), the extension resolves its file extension (`.pdf`, `.docx`, `.pptx`, `.xlsx`, etc.) and saves it directly into the numbered module folder:

```text
Downloads/Cloud Architecture Fundamentals/03 - Course Resources/01 - Reference Architecture Study Guide.pdf
```

You can enable or disable automatic PDF/document downloads anytime from the popup's **Descargar documentos / PDF** switch.

</details>

---

## Popup Controls

| Control | Behavior |
| :--- | :--- |
| **Descarga automática** | Automatically saves supported lessons on navigation (deduplicated via history). |
| **Incluir timestamps** | Switch between `00:00` timestamp bullets and clean prose paragraphs. |
| **Descargar documentos / PDF** | Toggle automatic download of attached PDFs and study guides. |
| **Descargar sesión actual** | Immediately export the active video, interactive reading, quiz, or PDF. |
| **Descargar módulo actual (N)** | Batch-download only the `N` items in the current module, then stop cleanly. |
| **Descargar curso en lote** | Step through the entire course via `Next` until completion. |
| **Limpiar historial** | Reset download history so previously captured sessions can be auto-saved again. |

---

## Quick Start

1. **Clone or download** this repository:
   ```bash
   git clone https://github.com/joako-baneado/course-transcript-downloader.git
   ```
2. Open **`chrome://extensions`** in Google Chrome.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `course-transcript-downloader` folder.
5. Open any course on **`skills.google`** or **`cloudskillsboost.google`** and start navigating!

---

## Architecture

```mermaid
flowchart LR
    A["Course Page (Light + Shadow DOM)"] --> B["Platform Adapter (google-skills.js)"]
    F["Embedded Iframe (html-bundle-frame.js)"] -->|postMessage| C["Orchestrator (content.js)"]
    B --> C
    C -->|Format Markdown & Path| D["Shared Core (adapters/base.js)"]
    C -->|Download & History| E["Service Worker (background.js)"]
    P["Popup UI (popup.html / popup.js)"] <-->|Settings & Batch State| E
    E -->|chrome.downloads| G["Downloads/<Course>/<01 - Module>/<01 - Lesson>.md"]
```

```text
course-transcript-downloader/
├── manifest.json                 # Manifest V3 config, host permissions & content scripts
├── background.js                 # Service worker: chrome.downloads, storage, history & batch queue
├── content.js                    # Debounced SPA observer, fullscreen guard, toast & batch runner
├── popup.html / .css / .js       # Popup UI with toggles, session status, batch controls & history
├── icons/                        # Extension icons (16x16, 48x48, 128x128)
└── adapters/
    ├── base.js                   # CTD namespace, deep Shadow DOM walker, path builder & Markdown formatter
    ├── google-skills.js          # Google Skills / Cloud Skills Boost adapter (videos, quizzes, docs, syllabus)
    └── html-bundle-frame.js      # Cross-origin iframe extractor for HTML5 interactive lessons & WebVTT
```

---

## Add a New Platform

Extending the extension to **Coursera**, **Udemy**, **edX**, or custom LMS portals takes two small steps:

1. Create `adapters/<platform>.js` and register an adapter:
   ```javascript
   CTD.registerAdapter({
     id: "my-platform",
     name: "My Platform",
     matches(url) {
       return new URL(url).hostname.includes("example.com");
     },
     extract() {
       return {
         platform: "My Platform",
         course: "Course Name",
         module: "Module Name",
         title: "Lesson Title",
         url: location.href,
         cues: [{ time: "00:00", text: "..." }]
       };
     },
     getNextControl() {
       return document.querySelector("button.next-lesson");
     }
   });
   ```
2. Add the platform's host pattern and adapter script to `manifest.json`.

---

## Roadmap

- [ ] Additional platform adapters (Coursera, Udemy, edX)
- [ ] Optional single-file course bundle export (`.md` merged per module/course)
- [ ] Custom filename template settings in the popup
- [ ] Keyboard shortcut to trigger instant capture

---

## Contributing

Contributions, bug reports, and new platform adapters are welcome! Feel free to open an issue or submit a pull request.

If this project saves you time while studying, consider giving it a **Star** ⭐ on GitHub!
