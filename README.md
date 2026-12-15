# AnimeRPG Local

**A local-first AI roleplay platform with a visual-novel interface.**
Build your own worlds, characters and long-running campaigns with a model of your choice. Everything is stored on your machine; the database starts empty and you shape the experience from scratch.

[![CI](https://github.com/Bacuchito/Anime-Play/actions/workflows/ci.yml/badge.svg)](https://github.com/Bacuchito/Anime-Play/actions/workflows/ci.yml)
[![Python](https://img.shields.io/badge/Python-3.11+-3776AB?style=flat-square&logo=python&logoColor=white)](#tech-stack)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.168-009688?style=flat-square&logo=fastapi&logoColor=white)](#tech-stack)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](#tech-stack)
[![SQLite](https://img.shields.io/badge/Storage-SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white)](#tech-stack)

## Overview

AnimeRPG Local is a full-stack playground for narrative roleplay with large language models. Instead of a fixed demo story, it gives you a blank canvas:

- create a world (or let the optional AI world assistant help you),
- build characters, casts and lore,
- start a story and chat with the AI in a streaming visual-novel-style interface,
- track affinity, stats, inventory, quests and conflicts while the story unfolds.

The project is intentionally **empty by design**. No demo worlds, characters, conversations, lore notes, gacha items, images or API keys are bundled. On first start the backend creates only the SQLite schema and a single default LLM configuration row. You configure a provider and create everything else yourself.

## Features

- **Worlds and stories** – `story_chat` and visual-novel-style worlds with editable name, description, rules and art.
- **AI world assistant** – optional guided world-building helper with validated JSON drafts.
- **Characters and casts** – avatars, system prompts, opening scenes, world casts, affinity and relationship tracking.
- **Character sheets** – attributes, skills, equipment, inventory and XP-driven progression.
- **Lore and memory** – categorized lore notes, world entries, relevance selection and background memory extraction.
- **Streaming chat** – Server-Sent Events (SSE) with regenerate, polish and suggested next actions.
- **Story tracker** – quests, reputation, factions, agenda and location-aware state.
- **Optional gacha system** – world-scoped banners, pull history, drop rates and pity mechanics.
- **Multiple LLM providers** – OpenAI, OpenRouter, Anthropic, Google Gemini, NVIDIA NIM, Ollama and OmniRoute-compatible local gateways.
- **Local data store** – SQLite via `aiosqlite`; uploads are stored under `anime-rpg-v2/data/uploads`.
- **Security defaults** – optional API-key guard, per-IP rate limiting on LLM endpoints, CORS restricted to the local dev server, loopback-only Vite dev server, image-upload validation and SSRF checks for custom base URLs.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite 7, Tailwind CSS 3, React Router 7, Lucide |
| Backend | Python 3.11+, FastAPI, Pydantic, `aiosqlite` |
| LLM transport | Async SSE streaming with provider adapters (OpenAI-compatible, Anthropic, Ollama) |
| Storage | SQLite (local file) and local image uploads |
| Tests | Python `unittest` (41 tests covering migrations, prompt assembly and world types) |

## Architecture

```text
┌──────────────────────────────┐
│  React / Vite / Tailwind UI  │
│  world builder · chat · HUD  │
└──────────────┬───────────────┘
               │ REST + SSE
┌──────────────▼───────────────┐
│        FastAPI backend       │
│  routers · services · prompts│
└───────┬──────────────┬───────┘
        │              │
        ▼              ▼
┌──────────────┐  ┌──────────────────────────────────────┐
│ SQLite local │  │ LLM provider (OpenAI, OpenRouter,    │
│ + local files│  │ Anthropic, Gemini, NVIDIA, Ollama…)  │
└──────────────┘  └──────────────────────────────────────┘
```

## Getting started

### Requirements

- Python 3.11+
- Node.js 20.19+ or 22.12+ (Node 22 LTS recommended)
- Optional: an API key for one of the supported LLM providers, or a running Ollama instance

### 1. Backend

```bash
cd anime-rpg-v2/backend

python -m venv .venv
# Windows (PowerShell):
.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt

# Optional: create a local .env from the example and add provider keys.
# You can also configure providers and keys inside the app.
cp .env.example .env

uvicorn main:app --reload --port 8000
```

The API is available at `http://localhost:8000`, with interactive documentation at `http://localhost:8000/docs`.

### 2. Frontend

```bash
cd anime-rpg-v2/frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

For a single-port local build, run `npm run build` and then open `http://localhost:8000` (FastAPI serves the built frontend when `frontend/dist` exists).

On Windows you can start both servers with `anime-rpg-v2/start.bat` once dependencies are installed.

### First run

1. Open the app.
2. Open **LLM Settings** and choose a provider, model and API key (or select Ollama without a key).
3. Create a world and a character.
4. Start a story and write your first action.

The database is created automatically at `anime-rpg-v2/data/anime_rpg.db` and starts empty.

## Configuration

The backend reads optional values from `anime-rpg-v2/backend/.env` (see [`.env.example`](anime-rpg-v2/backend/.env.example)):

| Variable | Purpose |
|---|---|
| `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `NVIDIA_API_KEY`, `OMNIROUTE_API_KEY` | Provider keys; keys can also be configured in the UI |
| `OLLAMA_BASE_URL` | Ollama endpoint, default `http://localhost:11434` |
| `DATABASE_PATH` | SQLite database path, default `../data/anime_rpg.db` |
| `UPLOADS_DIR` | Local uploads directory, default `../data/uploads` |
| `ANIMERPG_API_KEY` | Optional API key required on every request (`X-API-Key` header) |
| `ANIMERPG_RATE_LIMIT` | Requests per minute per IP, default `30` |

The Vite dev server is intentionally bound to `127.0.0.1`. Do not expose it to a LAN or the internet; for remote access use a VPN or an authenticating reverse proxy. The optional `ANIMERPG_API_KEY` is a lightweight shared-secret guard for trusted clients, not user authentication. When the frontend is built with `VITE_ANIMERPG_API_KEY`, that value is part of the client bundle. See [SECURITY.md](SECURITY.md) for the deployment caveats.

> **API keys entered through the UI are stored in the local SQLite database.** Do not commit `anime-rpg-v2/data/` or a real `.env` file. Both are gitignored.

## Tests

```bash
cd anime-rpg-v2/backend
python -m unittest discover -s tests -v
```

The suite runs with the standard `unittest` runner and needs no database or LLM credentials.

## Project layout

```text
.
├── README.md
├── SECURITY.md
└── anime-rpg-v2/
    ├── backend/
    │   ├── main.py            # FastAPI entry point
    │   ├── models.py          # Pydantic models
    │   ├── security.py        # Optional API-key guard and rate limiting
    │   ├── db/                # Schema, migrations and helpers
    │   ├── routers/           # Worlds, characters, chat, lore, gacha…
    │   ├── services/          # LLM adapters, prompt building, memory…
    │   ├── tests/             # unittest suite
    │   └── .env.example
    ├── frontend/
    │   ├── src/               # React pages, components, hooks and API client
    │   ├── public/            # App icons and service-worker shim
    │   └── .env.example
    └── start.bat              # Windows launcher
```

## Privacy and local-first notes

- **No telemetry, accounts or hosted backend.** Conversations, worlds, characters, lore and uploads live in your local files.
- **LLM calls leave your machine only when the selected provider is remote.** Prompts and context are sent to the provider you configure. Ollama keeps generation local.
- **The repository contains no personal campaign data.** Database files, uploaded images and `.env` files are excluded from Git.
- **The app starts empty.** All content is user-created; no campaign or media data is pre-seeded.

## Status

Active personal project; built as part of a software-development/DevOps portfolio. Contributions, issues and ideas are welcome.

## Deutsch

**AnimeRPG Local** ist eine lokale, KI-gestützte Rollenspiel-Plattform im Visual-Novel-Stil. Welten, Charaktere, Lore, Uploads und Gespräche bleiben auf dem eigenen Rechner; nur Anfragen an den konfigurierten LLM-Anbieter verlassen ihn.

- Stack: React/Vite/Tailwind, FastAPI, SQLite, SSE-Streaming, mehrere LLM-Anbieter.
- Die Datenbank startet **vollständig leer**: keine Demo-Welten, Charaktere, Medien oder API-Schlüssel im Repository.
- Einrichtung und alle Details stehen oben in der englischen Anleitung; die Tests laufen mit `python -m unittest discover -s tests -v`.

---

Built by **Sergio Lattke** · [GitHub](https://github.com/Bacuchito)
