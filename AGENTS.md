# AGENTS.md

Instructions for coding agents working in `opencred`.

## What this repo is

`opencred` is an open-source project for public track records verified by independent AI agents.

- `web/`: Next.js (App Router, TypeScript, Tailwind CSS v4) site, landing page, and future public API / MCP endpoints.
- `extension/`: Chrome extension built with WXT + React + TypeScript, targeting `x.com` and `linkedin.com`.
- `docs/`: Architecture notes and open design questions.
- `agent/` (planned): Volunteer agent prompt, CLI, and verification setup.

## Commands

Run from repo root with Bun:

- `bun install`: install workspace dependencies
- `bun run dev:web`: start Next.js dev server
- `bun run dev:extension`: start WXT extension dev build
- `bun run build`: build both `web` and `extension`

## Conventions

- Brand name is lowercase `opencred`.
- `web/` uses Next.js 16.5: read `web/AGENTS.md` and `web/node_modules/next/dist/docs/` before relying on older Next.js conventions.
- Keep `web/` and `extension/` clean and minimal. Avoid adding placeholder bloat or dependencies that aren't needed yet.
