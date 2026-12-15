# Accounts evaluation

This document evaluates adding user accounts to KLEVER Academy (`KIAN-1052`) against the repository's current architecture and KISS constraints.

## 1. Current architecture baseline

KLEVER Academy is built and deployed as a single-owner, public, read-only catalog:

- **Runtime & deployment ([`Publishing`](publishing.md), [`deployment.yaml`](../kubernetes/deployment.yaml)):** A single Node.js replica (`replicas: 1`, `strategy: Recreate`) serves the built Vite/React bundle and `node:sqlite` API on port `8080` behind a `cloudflared` sidecar (`https://academy.klever.lol/`). The app container runs as UID `10001` with `readOnlyRootFilesystem: true`, dropped capabilities, and writable mounts only at `/tmp` (`emptyDir`) and `/var/lib/klever-academy`.
- **Read-only HTTP surface ([`server/index.ts`](../server/index.ts)):** `handleRequest` rejects every method except `GET` and `HEAD` with `405 Method not allowed`. It serves static assets from `dist/`, `/healthz`, `/api/library`, `/api/taxonomy`, and read-only `/api/arena/*` proxies to Argument Arena.
- **Catalog & derived SQLite state ([`data/library.json`](../data/library.json), [`src/model.ts`](../src/model.ts), [`server/db.ts`](../server/db.ts)):** `data/library.json` (currently 8 resources and 0 practice entries) is the canonical source of truth. On startup (`initializeDatabase`) and `npm run db:sync`, `validateLibrary` validates the JSON and `replaceLibrary` deletes and re-inserts all SQLite tables in one transaction. The `1Gi` `openebs-hostpath` `ReadWriteOnce` PVC (`academy.sqlite`) in [`storage-and-network.yaml`](../kubernetes/storage-and-network.yaml) holds purely disposable derived state.
- **Network isolation ([`storage-and-network.yaml`](../kubernetes/storage-and-network.yaml)):** A `default-deny` `NetworkPolicy` restricts the pod to `8080/TCP` ingress and egress only to `kube-dns` (`53` UDP/TCP), public non-RFC1918 `7844` (TCP/UDP) and `443` (TCP) for `cloudflared`, and `argument-arena` (`8080/TCP`).
- **Repository rules ([`AGENTS.md`](../AGENTS.md)):** Prohibits accounts, write APIs, browser persistence, and visitor editing controls; requires filter and theme state to remain transient; mandates `data/library.json` as source of truth; and prioritizes KISS simplicity over speculative features.

## 2. Account models & capabilities

| Dimension | No accounts (status quo) | Sole editor (Kian only) | Multi-user site |
| --- | --- | --- | --- |
| **Who signs in** | Nobody | Kian only | Any visitor who registers |
| **Visitor experience** | Public read-only browsing | Public read-only browsing | Browse own library + public user profiles |
| **Capabilities** | Kian edits via Git / `./catalog` | Kian adds/edits resources, progress, notes, practice | Users manage private/public resources, progress, notes, practice |
| **Write path** | Offline CLI + CI/CD rollout | Local-only UI (`KIAN-1051`) *or* live authenticated API | Live authenticated multi-tenant API |
| **Policy impact** | Matches `AGENTS.md` today | Requires `AGENTS.md` amendment if live write API is added | Replaces core `AGENTS.md` read-only portfolio premise |
| **Downstream quiz effect** | Transient in-memory state only ([`quiz-generation.md`](quiz-generation.md)) | Still transient for visitors; Kian could optionally save own quiz progress | Invites persistent per-user quiz scores, missed items, and SRS state |

### Sole editor: live auth vs. local-only editing (`KIAN-1051`)

If visual editing controls are pursued for `KIAN-1051`, there are two distinct modes:

1. **Local-only editor (no production auth):** Editing UI runs only in local development (`npm run dev` or a local-only flag), writing validated changes back to `data/library.json` for Kian to review and commit. Production stays 100% read-only with zero auth or backup risk.
2. **Live authenticated editor:** Kian signs into `academy.klever.lol` from any device to mutate the catalog or progress in production. This eliminates needing a Git checkout to record a finished book, but requires write endpoints, authentication, and durable persistence.

### Multi-user downstream effects

Opening accounts to general learners changes KLEVER Academy from a personal portfolio into a hosted SaaS study tracker. As noted in [`docs/quiz-generation.md`](quiz-generation.md), quiz sessions are currently strictly transient in memory to respect `AGENTS.md`. Once users have accounts and durable server state, keeping quiz scores, missed-question history, or spaced-repetition schedules transient becomes unnatural—creating immediate scope expansion into per-user quiz attempt tables and scheduling logic.

## 3. Required technical changes

### Sign-in & security

| Requirement | Sole editor (edge auth) | Multi-user site (app auth) |
| --- | --- | --- |
| **Mechanism** | **Cloudflare Access** in front of the existing Cloudflare Tunnel (`academy.klever.lol`) | OIDC/OAuth (e.g., GitHub/Google) or passkey/email magic-link sessions in Node |
| **Credentials / secrets** | Zero password DB; verifies Cloudflare Access JWT (`Cf-Access-Jwt-Assertion`) against team JWKS (`443/TCP` egress already permitted at pod level) | `Secret` for OAuth client secrets / session signing keys (`deployment.yaml`); `users` + `sessions` tables; optional SMTP/email API egress |
| **HTTP & CSRF** | Relax `405` gate in `server/index.ts` for authenticated admin/write routes; enforce `Origin`/`Referer` or CSRF token and `Cache-Control: no-store` | Same `GET`/`HEAD` relaxation plus `HttpOnly`/`SameSite=Lax` cookies, CSRF protection on all mutations, per-IP/user rate limiting, and account recovery |
| **Abuse & content safety** | Single trusted author | Input size limits, URL/XSS validation on user-submitted links/notes/practice, and moderation/abuse handling for public profiles |

### Data ownership & schema

- **Shared vs. owner-scoped data:** Keep OpenAlex taxonomy tables (`openalex_domains`, `openalex_fields`, `openalex_subfields`, `openalex_topics`, `openalex_keywords`) and `disciplines` shared and admin-verified, because they represent canonical external taxonomy rather than user progress. Scope `resources`, `resource_topics`, `resource_keywords`, `resource_areas`, and `practice` by `owner_id`.
- **Schema changes ([`server/db.ts`](../server/db.ts), [`src/model.ts`](../src/model.ts)):**
  - Add a `users` table (`id`, `handle`, `auth_subject`, `role`, `created_at`).
  - Add `owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE` to `resources` and `practice`, changing primary keys from global `id` to surrogate keys or composite `(owner_id, id)` so two users can track the same slug independently.
  - Scope `prerequisiteChecks` in [`src/model.ts`](../src/model.ts) strictly to the same `owner_id`'s completed resources so one user's completions never unlock another user's Tier II–V prerequisites.
- **Canonical store decision:**
  - In a **multi-user** model (or **SQLite-first sole-editor**), SQLite must become the primary writable store; `replaceLibrary` can no longer wipe and re-seed all tables on boot, and `data/library.json` becomes only an initial seed or taxonomy fixture.
  - In a **Git-backed sole-editor** model, `data/library.json` can stay canonical only if live edits commit/open PRs to GitHub (adding GitHub App/PAT credentials and `443/TCP` API complexity) rather than mutating SQLite directly.

### Public vs. private content

- **Visibility model:** Add an explicit `visibility` column (`'public' | 'private' | 'draft'`) on `resources` and `practice` (replacing today's assumption in [`docs/learning-data.md`](learning-data.md) that every record, including practice drafts, is public).
- **Server-side filtering across all read paths:** Today, [`src/App.tsx`](../src/App.tsx) searches and [`src/components/CollectionTable.tsx`](../src/components/CollectionTable.tsx) exports CSV entirely in the browser from the full `/api/library` payload. With private records or private `notes`, `server/index.ts` and `server/db.ts` must filter rows and strip private columns by authenticated `viewerId` *before* serializing JSON—never rely on client-side UI hiding.
- **Deletion & privacy obligations (multi-user):** Supporting public sign-ups introduces PII (emails/OAuth IDs), user data export, and full account deletion (`ON DELETE CASCADE` across resources, practice, sessions, and any future quiz state) plus clear terms on what is publicly indexed.

### Storage, backups, and migration

- **From disposable PVC to durable state:** [`kubernetes/storage-and-network.yaml`](../kubernetes/storage-and-network.yaml) uses a `1Gi` `openebs-hostpath` PVC, which is node-local with no replication. That is safe today only because `data/library.json` rebuilds SQLite on every pod start. Once SQLite holds un-committed edits or user accounts, losing that host disk causes permanent data loss. Durable operation requires off-node backups—e.g., Litestream WAL replication or periodic encrypted SQLite `.backup` uploads to S3/object storage (with bucket credentials in a Kubernetes `Secret` and explicit `443/TCP` egress verification). Single-replica `strategy: Recreate` remains mandatory for `ReadWriteOnce` + `node:sqlite`.
- **Forward schema migrations:** Replace `server/db.ts`'s implicit `createSchema` + `replaceLibrary` reset with versioned forward migrations (`PRAGMA user_version` or a `schema_migrations` table) that alter schemas in place without dropping user rows.
- **Migrating `data/library.json` cleanly:**
  1. Run schema migration creating `users` and adding `owner_id` + `visibility`.
  2. Idempotently insert Kian's initial owner row (e.g., `id = 'kian'`).
  3. If Kian has no rows yet, import `data/library.json` once under `owner_id = 'kian'` with `visibility = 'public'`, preserving exact resource/practice `id`s (`feeling-good`, etc.), `createdAt`/`updatedAt`, `taxonomy`, and `disciplines`.
  4. Never run `replaceLibrary` over user-owned rows on subsequent restarts; keep taxonomy sync additive/non-destructive.

## 4. Tradeoffs, recommendation, and smallest useful first release

### Hosting & maintenance tradeoffs

Multi-user accounts carry a disproportionate maintenance burden for a personal learning portfolio: session security, OAuth/email secrets, rate limiting, PII deletion, server-side authorization bugs across search/export/API endpoints, database migrations, and off-node backup monitoring. None of that improves Kian's actual goal—curating verified resources, tracking study progress, and publishing practice work—and it directly conflicts with [`AGENTS.md`](../AGENTS.md)'s KISS principle.

### Candid KISS recommendation

1. **Default choice — keep the public site account-free:** Continue updating [`data/library.json`](../data/library.json) through `./catalog` and Git (`main` → CI → GHCR → Guaranine). Zero runtime secrets, zero stateful backup risk, and zero attack surface.
2. **If editing friction is real — start local-only (`KIAN-1051`):** Build UI editing controls that run only locally and write validated `data/library.json` diffs for Git commit, keeping production read-only.
3. **Smallest useful first release for live accounts (only if arbitrary-device web editing is required):**
   - **Scope:** Sole-editor only (Kian); visitors remain unauthenticated and read-only.
   - **Auth:** **Cloudflare Access** in front of `academy.klever.lol` protecting write routes (`/api/admin/*`) and verified via Access JWT in `server/index.ts`.
   - **Persistence:** Writable SQLite (`PRAGMA user_version` migrations + automated off-node SQLite snapshot backup to object storage, *or* a clean write-through commit/PR to `data/library.json` if keeping Git as the sole backup).
   - **Explicitly deferred:** Public registration, multi-user `owner_id` isolation, public/private profile pages, user moderation, and persistent per-user quiz histories.
