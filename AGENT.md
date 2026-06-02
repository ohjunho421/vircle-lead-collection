# AI Agent Guide

This guide is for AI agents to effectively contribute to this codebase.

This is the **vircle 리드 수집 자동화** Apps Script: enrich brand names via Perplexity/Gemini,
write to the `리드수집` sheet and (optionally) the Notion 리드 수집 DB, with Fit Score/Tier scoring.

## Codebase Structure

- `src/config/lead-db-schema.ts`: Single source of truth for the 리드 DB schema (columns, Notion types, select options, scoring rules, mapping tables).
- `src/lead-scoring/fit-score.ts`: Fit Score / Fit Tier computation (mirrors the Notion formula).
- `src/enrichment/lead-enrichment.ts`: Brand → `LeadRecord` enrichment (reuses the API layer).
- `src/api`: API call logic (Perplexity, Gemini, hosting/PG detection, Notion REST client, etc.).
- `src/sheets/lead-sheet.ts`: `리드수집` sheet I/O (header by name, never by index).
- `src/utils`: Shared utility functions.
- `src/index.ts`: `onOpen` menu wiring.
- `src/entrypoints.ts`: All UI-referenced entry points (`ui_*`) — kept here so the bundle exposes them as globals.
- `src/config/constants.ts`: API-key getters (script properties).

## Development Guidelines

### Linting & Style

- New code must follow `eslint` and `prettier` rules.
- Run `npm run lint` to check for and fix linting issues.
- Avoid adding comments unless they clarify complex logic.

### Configuration

- API keys live in script properties, read via `src/config/constants.ts`.
- Notion uses `NOTION_TOKEN` / `NOTION_LEAD_DB_ID` script properties (see `src/api/notion-api.ts`).

### Data Access

- The 리드 DB schema is defined once in `src/config/lead-db-schema.ts`. Extend it there, not ad hoc.
- Access sheet columns by header name via `getLeadHeaderIndexMap` (`src/sheets/lead-sheet.ts`); never by hardcoded column number.