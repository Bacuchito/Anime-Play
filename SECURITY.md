# Security Policy

## Supported versions

Security fixes are applied to the latest commit on `main`.

## Reporting a vulnerability

Please do **not** open a public issue for security problems.

Use GitHub's private vulnerability reporting:

1. Open the repository's **Security** tab.
2. Select **Report a vulnerability**.
3. Include affected versions, reproduction steps and the potential impact.

You can also use the same channel for questions about the security model of the project.

## Security model and deployment caveats

AnimeRPG Local is designed to run on your own machine.

- The Vite development server binds to `127.0.0.1`. Do not expose it to a LAN or the public internet.
- The FastAPI backend binds to loopback when started with the documented commands. If you expose it, put it behind a VPN or an authenticating reverse proxy.
- The optional `ANIMERPG_API_KEY` / `X-API-Key` guard is a lightweight shared secret for trusted clients. It is not user authentication, and a value embedded in the frontend build through `VITE_ANIMERPG_API_KEY` is readable by anyone who can load the frontend.
- The backend allows loopback requests without an API key when none is configured. Behind a local reverse proxy or tunnel those requests can still appear to come from loopback, so do not rely on that behavior for internet-facing deployments.
- API keys configured through the UI are stored in the local SQLite database. Keep `.env`, `anime-rpg-v2/data/` and any database or upload files out of version control.
- Uploaded files are stored locally and validated by MIME type, extension and size. Only expose upload endpoints to people you trust.
- Prompts, lore and images are sent to the LLM provider you configure unless you use a local model such as Ollama.

## Scope

Reports about the application code, dependency configuration, GitHub workflows and repository settings are in scope. Reports about the content of the private development archive or local development copies are out of scope for the public release.
