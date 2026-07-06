# ControlKit Documentation

Welcome to the ControlKit documentation. ControlKit is a remote feature‑management and
remote‑configuration platform: an Android app integrates a lightweight SDK, the SDK fetches a
single JSON document from the backend, and developers manage that document from a web portal —
so app behavior can change **without shipping a new release**.

This folder is the canonical, in‑depth documentation. Each component also keeps a short
quick‑start README next to its code:
[`backend/README.md`](../backend/README.md),
[`portal/README.md`](../portal/README.md),
[`android/README.md`](../android/README.md), and the
project overview in [`../README.md`](../README.md).

## Contents

| # | Guide | What's inside |
|---|-------|---------------|
| 1 | [Getting Started](./getting-started.md) | What ControlKit is, the problem it solves, architecture overview, repository structure |
| 2 | [Installation](./installation.md) | Backend, database, portal, Android SDK, and demo‑app setup; every environment variable |
| 3 | [SDK Integration Guide](./sdk-integration.md) | Step‑by‑step integration of the SDK into an existing Android app |
| 4 | [SDK API Reference](./sdk-api-reference.md) | Every public SDK function: purpose, params, return, example, best practices |
| 5 | [Internal SDK Architecture](./sdk-architecture.md) | How the SDK works internally, with sequence diagrams |
| 6 | [Backend](./backend.md) | Endpoints, authentication, database schema, versioning, audit logging, design rationale |
| 7 | [Portal](./portal.md) | Every screen and the day‑to‑day developer workflow |
| 8 | [Usage Guide (How‑To)](./usage-guide.md) | Practical, task‑oriented recipes |
| 9 | [Examples](./examples.md) | Complete, copy‑paste code samples |
| 10 | [Best Practices](./best-practices.md) | Recommended patterns for production use |
| 11 | [FAQ](./faq.md) | Frequently asked questions |
| 12 | [Troubleshooting](./troubleshooting.md) | Common problems and fixes |

## Quick links by role

- **"I'm adding ControlKit to my Android app."** → [SDK Integration Guide](./sdk-integration.md) →
  [SDK API Reference](./sdk-api-reference.md) → [Best Practices](./best-practices.md)
- **"I'm running the whole stack locally."** → [Installation](./installation.md) →
  [Getting Started](./getting-started.md)
- **"I manage flags and config."** → [Portal](./portal.md) → [Usage Guide](./usage-guide.md)
- **"I'm working on the backend."** → [Backend](./backend.md)

## Conventions used in these docs

- Shell commands assume you are in the directory named at the start of the block.
- `ck_…` is a placeholder for a real API key printed by `npm run seed`.
- `10.0.2.2` is the Android emulator's alias for your host machine; a physical device uses your
  machine's LAN IP instead.
