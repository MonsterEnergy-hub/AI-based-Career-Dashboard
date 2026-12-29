[← Back to the README](../README.en.md)

# Technical details

CareerOS is a local-first application. The front end (Next.js, React, TypeScript) and the back end (Python, FastAPI, SQLite) run only on `127.0.0.1`, so other devices on the same network should not be able to connect. This does not protect against malware on the same computer.

- **AI providers:** Claude through your own subscription (Claude Code), ChatGPT through your own subscription (Codex CLI); OpenAI, Anthropic and Google Gemini through API keys, which are stored in the operating system's keychain.
- **Privacy:** Email addresses, phone numbers, Swiss social security numbers, IBANs and recognisable address patterns are replaced by placeholders locally. You can mark further details such as names yourself. The recognition is not complete, so knowledge sources need your approval first.
- **ChatGPT:** CareerOS removes every tool except web search. An [automatic test](../.github/workflows/codex-sandbox.yml) checks weekly with the latest Codex version whether that still holds.

## Running it for development

Requirements: Python 3.11+, Node.js 20.9+.

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install --require-hashes -r requirements.lock
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

In a second terminal:

```bash
cd web
npm ci
npm run dev
```

Dashboard: http://127.0.0.1:3000  
Health check: http://127.0.0.1:8000/api/health

The other documents are in German: [Architecture](../ARCHITECTURE.md) · [Roadmap](../DEVELOPMENT_ROADMAP.md) · [Specification](../MASTER_SPECIFICATION.md) · [Tests](../TESTING.md) · [Design](../DESIGN_GUIDELINES.md) · [Third-party notices](../THIRD_PARTY_NOTICES.md) · [Agent rules](../AGENTS.md)
