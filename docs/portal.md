# Portal

The portal is a React + Vite + TypeScript dashboard for managing projects, API keys, feature
flags, remote config, releases, and audit history. Run it with `npm run dev` (see
[Installation](./installation.md#3-portal-setup)); it opens at `http://localhost:5173` and talks
to the backend at `VITE_API_URL`.

## Global layout

Every screen shares a top bar with three controls that scope everything below them:

- **Project** — the project you're working in. Persisted in `localStorage`.
- **Environment** — e.g. `production` / `staging`. Flags, config, versions, and the publish state
  are all per‑environment. The list is derived from what exists in the project; you can reorder it.
- **User** — a free‑text name stored in `localStorage` and sent as `userName` on every write, so
  the [Audit Logs](#audit-logs) show who did what. (There is no real authentication in the MVP.)

The left sidebar navigates between the six screens below.

## Dashboard

A read‑only overview of the selected (project, environment):

- **Stat cards:** total flags, flags enabled, config values, the version the SDK currently serves
  (`SDK serves vN`), and the number of pending drafts.
- **Pending‑changes banner** appears when there are unpublished edits, linking to
  [Versions](#versions).
- **Draft‑state preview:** the exact JSON that *would* be released if you published right now —
  useful for eyeballing a release before cutting it. Until you publish, the SDK keeps serving the
  last published version.

## Projects

Manage projects and their API keys.

- **Projects table** — name, ID, created date. **+ New project** creates one and auto‑generates a
  `production` API key so it's immediately usable.
- **API keys table** (for the selected project) — the key string, its environment, and created
  date. **+ New API key** opens a dialog where you pick an existing environment or type a new name
  to create one on the fly.

> **API keys** are managed here, on the Projects screen — there is no separate "API Keys" page.
> Each key is bound to one project + one environment and is what the SDK sends as `x-api-key`.

## Feature Flags

List, create, edit, toggle, and delete boolean feature flags for the selected (project,
environment).

- Toggle a flag inline with its switch, or **Edit** to rename / set its state, or **Delete** it.
- **+ New flag** creates one with a name and initial state.
- All of these are **draft** edits. The [publish bar](#the-publish-bar) at the top of the screen
  shows how many changes are pending and lets you release them.

## Remote Config

List, create, edit, and delete typed configuration values for the selected (project, environment).

- Supported types: `string`, `int`, `boolean`, `json`. The value editor adapts to the type (a
  dropdown for booleans, a multi‑line editor with validation for JSON).
- A value's **key and type are set on creation**; editing changes the value (and type). Like flags,
  edits are drafts gated by the [publish bar](#the-publish-bar).

## Versions

The release history and rollout controls for the selected environment.

- **Version list** — every published release (newest first) with its version number, note, author,
  and timestamp. The currently‑served version is tagged **current**.
- **View** — opens a release's snapshot and a diff against the previous release (added / removed /
  changed keys), with the raw snapshot JSON available.
- **Promote** — copy a release into another environment (e.g. `staging` → `production`) and publish
  it there. Additive: keys not in the snapshot are left untouched in the target.
- **Rollback** — restore an earlier release in the current environment; this publishes a new
  version with the restored state (history is preserved, nothing is deleted). You can't roll back
  to the version already being served.

## Audit Logs

A chronological record (newest first, up to 200 entries) of every change: flag/config
create/update/delete, project and API‑key creation, and publish/promote/rollback. Each row shows
when, who (`userName`), the entity type, the action, and an expandable old/new diff.

## The publish bar

The **Feature Flags**, **Remote Config**, and **Versions** screens share a banner that reflects the
publish gate for the current environment:

- **"N pending changes since the last release (vX). SDK is still serving vX."** with an enabled
  **Publish** button when drafts exist.
- **"Up to date. SDK is serving vX."** when there's nothing to publish.

Clicking **Publish** asks for a required release note, snapshots the current draft state, and cuts a
new version that the SDK will serve on its next fetch.

## Developer workflow

The everyday loop:

```mermaid
flowchart LR
    A[Pick project + environment] --> B[Edit flags / config]
    B --> C{"Publish bar:<br/>N pending changes"}
    C --> D["Review draft-state<br/>preview on Dashboard"]
    D --> E[Publish with a note]
    E --> F[SDK fetches new version]
    F -. rollback / promote .-> G[Versions screen]
    G -. restore or copy .-> F
```

1. **Select** the project and environment in the top bar.
2. **Edit** flags and config. Changes are saved immediately as drafts but are invisible to apps.
3. **Review** the pending count in the publish bar and the JSON preview on the Dashboard.
4. **Publish** with a descriptive note — this releases the snapshot; connected SDKs pick it up on
   their next refresh (or immediately on a manual `fetch`/`refresh`).
5. **Promote** a vetted `staging` release to `production`, or **Rollback** instantly from the
   Versions screen if something's wrong.
6. **Audit Logs** capture every step with the author's name.

For matching SDK‑side recipes, see the [Usage Guide](./usage-guide.md).
