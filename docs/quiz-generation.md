# Quiz generation

KLEVER Academy can support self-check quizzes without compromising catalog accuracy or its read-only architecture by gating generation on verified source text, running an **explicit offline CLI** via `agy`, storing reviewed quizzes in a separate validated `data/quizzes.json` file, and keeping all visitor quiz state transient in memory.

## 1. Source material audit and reliability boundaries

[`data/library.json`](../data/library.json) currently holds **8 resources** and **0 practice entries** (`"practice": []`). Every resource currently has empty `description` (`""`) and `notes` (`""`) fields, `status: "planned"`, and `progress: 0` (runtime validation in [`src/model.ts`](../src/model.ts) derives `"prerequisites"` for Tier II+ items when prerequisite completions are unmet):

| Resource ID | Format | Tier | Stored bibliographic / source fields | Reliability tier |
| --- | --- | --- | --- | --- |
| `why-we-sleep-critical-review` | `Article` | I | Open web URL (`guzey.com`), `publication` (2019), OpenAlex topics/keywords | **High** (if full text fetched) |
| `alexey-guzey-on-sleep` | `Article` | I | Open web URL (`statmodeling.stat.columbia.edu`), `publication` (2022), OpenAlex topics/keywords | **High** (if full text fetched) |
| `human-biology` | `YouTube playlist` | II | Playlist URL, OpenAlex topics/keywords, `areas` (no `publication` block) | **High** (if transcripts fetched) |
| `feeling-good` | `Book` | I | Publisher/Google Books URL, `publication` (1999, ISBN-13, 736 pp.), OpenAlex topics/keywords | **Unreliable** (metadata only) |
| `why-we-get-mad` | `Book` | I | Publisher URL, `publication` (2021, ISBN-13, 216 pp.), OpenAlex topics/keywords | **Unreliable** (metadata only) |
| `great-psychotherapy-debate` | `Book` | III | Publisher URL, `publication` (2015, 2nd ed., ISBN-13, 334 pp.), OpenAlex topics/keywords, `areas` | **Unreliable** (metadata only) |
| `motivational-interviewing-4` | `Book` | II | Publisher URL, `publication` (2023, 4th ed., ISBN-13, 338 pp.), OpenAlex topics/keywords, `areas` | **Unreliable** (metadata only) |
| `physiology-of-sport-and-exercise-8` | `Textbook` | III | VitalSource URL, `publication` (2022, 8th ed., ISBN-13), OpenAlex topics/keywords, `areas` | **Unreliable** (metadata only) |

### Reliability classification and gating rule

- **High reliability (full open-access text, verified transcripts, or Kian's notes):** Open-access articles, lecture transcripts, or Kian's own `notes` and linked `practice` content give the generator exact claims, definitions, and section anchors to cite.
- **Moderate reliability (published TOC or official syllabus):** Supports high-level conceptual and scope-check questions only (e.g., module boundaries or core terminology), never granular empirical claims or page-level trivia.
- **Unreliable / blocked (title, ISBN, OpenAlex tags, or publisher blurb only):** Generating from bibliographic metadata alone invites fabricated chapter claims, wrong-edition specifics (critical when editions differ, such as *Motivational Interviewing* 4th ed. or *The Great Psychotherapy Debate* 2nd ed.), and generic field trivia.

**Recommendation:** Gate quiz generation strictly on verified input (`full-text`, `transcript`, `toc`, or `notes`). If a resource has only bibliographic metadata (currently all 4 `Book` entries and 1 `Textbook` entry), the generator must refuse to run unless Kian supplies a verified TOC, excerpt, or personal notes.

## 2. Policy and architecture alignment

Two rules in [`AGENTS.md`](../AGENTS.md) directly constrain any quiz design and require explicit tradeoffs before implementation:

1. **No generated descriptions or study prompts in resource panels:** [`AGENTS.md`](../AGENTS.md#L13-L15) mandates sourced, edition-specific bibliographic facts in resource panels, prohibits *"generated descriptions, audience commentary, study prompts, or invented notes"*, and requires keeping learning resources and Kian's authored `practice` distinct.
   - *Tradeoff:* Even human-reviewed generated questions are study prompts. Adopting quizzes requires an explicit opt-in amendment to [`AGENTS.md`](../AGENTS.md) (and [`docs/learning-data.md`](learning-data.md)) permitting **reviewed** self-check quizzes only when kept structurally and visually separate from `publication` facts, `description`/`notes`, and Kian's `practice` collection.
2. **Public read-only portfolio and transient UI state:** [`AGENTS.md`](../AGENTS.md#L16) and [`server/index.ts`](../server/index.ts#L91-L96) (which rejects every method except `GET` and `HEAD` with `405`) forbid visitor accounts, write APIs, browser persistence, and visitor editing controls, requiring UI state to stay transient.
   - *Tradeoff:* Visitor scores, missed-question history, and spaced-repetition state cannot persist across reloads in SQLite or `localStorage`/`IndexedDB`. Quiz sessions must remain purely in-memory unless persistent learner state is explicitly reconsidered in `KIAN-1052`.

## 3. Generation pipeline, cost, and refresh

| Approach | Determinism & CI | Secrets & network in runtime | Cost profile | Fit |
| --- | --- | --- | --- | --- |
| **Build-time** (`npm run build`) | Non-deterministic builds; slows CI | Requires LLM credentials in CI | Re-runs on builds without caching | **Poor fit** |
| **On-demand runtime** (`server/index.ts`) | Violates read-only static/SQLite serving | Needs LLM API keys + outbound LLM egress (`kubernetes/storage-and-network.yaml`) | Unbounded per-visitor API cost & latency | **Rejected** |
| **Explicit offline CLI** (parallel to `./catalog`) | Deterministic builds & CI; git-reviewed output | Zero LLM credentials or egress in CI/prod | Paid/triggered once per resource by Kian | **Recommended** |

### Offline CLI architecture

Implement an explicit offline CLI (for example `./quiz` backed by `scripts/quiz.py`, parallel to [`./catalog`](../catalog) and [`scripts/catalog.py`](../scripts/catalog.py)) that reuses the existing headless Antigravity pattern established after `KIAN-1418`:

- Invoke `agy --model gemini-4-hydrogen-xhigh --effort xhigh --disable-slash-commands --dangerously-skip-permissions --output-format json --print-timeout 600s --print=...` in a temporary directory and parse the envelope via the same `parse_research_output` pattern used in [`scripts/catalog.py`](../scripts/catalog.py#L135-L173).
- Keep generation strictly read-only against `data/library.json`: read resource metadata, fetch or read the gated source text/transcript/TOC/notes, and write draft quiz data (or print to stdout under `--dry-run`) without auto-committing or pushing.
- Because generation happens offline on Kian's machine, `npm run build`, GitHub Actions ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)), and the read-only Guaranine deployment ([`docs/publishing.md`](publishing.md)) need zero LLM keys or external AI network egress.

### Per-resource cost and refresh model

- **Context sizing by source type:**
  - *Open `Article` (2k–15k input tokens):* Single prompt produces 5–8 questions in ~1k–2k output tokens.
  - *`YouTube playlist` transcripts (e.g., Sapolsky's full lecture series, ~150k–300k+ tokens across lectures):* Too large and noisy for one-shot generation; generate per lecture or selected video URL and merge into the resource's question set.
  - *`Book` / `Textbook` with supplied TOC or Kian's notes (1k–20k input tokens):* Bounded by the supplied outline/notes rather than full copyrighted book text.
- **Subscription vs. metered API:** Using `agy` reuses Kian's existing `agy login` subscription workflow with zero separate API billing or key rotation in CI/prod, trading metered transparency for subscription rate/effort limits (`xhigh` effort).
- **Manual refresh with source fingerprinting:** Never auto-regenerate on `npm run build` or `./catalog sync-taxonomy`. Store a deterministic SHA-256 `sourceFingerprint` over `{ resourceId, url, edition, isbn, sourceBasis, sourceDigest }` (where `sourceDigest` hashes the fetched text/transcript/TOC or Kian's `notes`). A status check (`./quiz check` or validator warning) can compare the current catalog/notes against `sourceFingerprint` and regenerate only when Kian explicitly requests it.

## 4. Question types, data shape, and validation

### Question formats (zero runtime LLM grading)

- **Multiple-choice (`mcq`):** Prompt, 3–4 plausible options, zero-based `correctIndex`, brief `rationale`, and `sourceRef`. Supports deterministic client-side checking and transient session scoring.
- **Reveal-answer recall (`recall`):** Active-recall prompt, concise `answer`, `rationale`, and `sourceRef`. User mentally answers and clicks **Reveal answer**—ideal for conceptual synthesis without fragile string matching.
- **Rejected — Free-text graded responses:** Requires either a runtime LLM call (violating read-only/zero-cost runtime) or brittle keyword matching.

### Data placement: `data/quizzes.json` vs. `data/library.json`

| Option | Pros | Cons | Fit |
| --- | --- | --- | --- |
| **Separate `data/quizzes.json`** | Keeps `data/library.json` lean; avoids bloating [`scripts/catalog.py`](../scripts/catalog.py#L216) prompts (`library["resources"]`); separates AI-assisted quiz diffs from Kian's learning progress | Adds one validated JSON file | **Recommended** |
| **Nested inside `data/library.json`** | Single JSON file | Mixes generated quiz payloads into catalog records and `./catalog` LLM prompts | **Avoid** |

### Proposed schema and SQLite sync

Keep `data/quizzes.json` flat and explicit:

```json
{
  "version": 1,
  "quizzes": [
    {
      "resourceId": "why-we-sleep-critical-review",
      "status": "reviewed",
      "sourceBasis": "full-text",
      "sourceFingerprint": "sha256:...",
      "editionRef": "2019 · Alexey Guzey",
      "generatedAt": "2026-12-15T00:00:00Z",
      "reviewedAt": "2026-12-15T00:10:00Z",
      "questions": [
        {
          "id": "q1",
          "type": "mcq",
          "prompt": "Concise question grounded in the source text",
          "choices": ["Option A", "Option B", "Option C", "Option D"],
          "correctIndex": 1,
          "rationale": "Why Option B matches the source argument.",
          "sourceRef": "Section: Key Findings"
        },
        {
          "id": "q2",
          "type": "recall",
          "prompt": "Active-recall prompt",
          "answer": "Concise verified answer.",
          "rationale": "Supporting context from the source.",
          "sourceRef": "Section: Methodology"
        }
      ]
    }
  ]
}
```

- **Validation ([`src/model.ts`](../src/model.ts) & [`scripts/validate-data.mjs`](../scripts/validate-data.mjs)):** Validate `data/quizzes.json` alongside `data/library.json` on build, validator CLI runs, and server startup. Fail fast on: unknown `resourceId`, duplicate `resourceId` or question `id`, invalid `status` (`"draft" | "reviewed"`), invalid `sourceBasis` (`"full-text" | "transcript" | "toc" | "notes"`), empty `sourceRef` or `rationale`, `mcq` with `< 2` choices or out-of-range `correctIndex`, or `"reviewed"` entries missing `reviewedAt`.
- **SQLite sync ([`server/db.ts`](../server/db.ts)):** Add derived tables `quizzes` (`resource_id PRIMARY KEY REFERENCES resources(id) ON DELETE CASCADE`, `status`, `source_basis`, `source_fingerprint`, `edition_ref`, `generated_at`, `reviewed_at`) and `quiz_questions` (`id`, `resource_id`, `position`, `type`, `prompt`, `choices_json` or normalized `quiz_choices`, `correct_index`, `answer`, `rationale`, `source_ref`). Replace transactionally inside `writeLibrary` / `syncLibrary`. Expose reviewed quizzes read-only via `GET /api/quizzes/:resourceId` (or embedded `quizzes` on `GET /api/library` filtered strictly to `status = 'reviewed'`).

## 5. Human review workflow and hallucination controls

Unlike `./catalog` (which commits and pushes directly to `main`), quiz generation must enforce a git-backed human gate:

1. **Generate drafts locally:** `./quiz generate <resource-id>` (with `--dry-run` to preview without writing) writes entries with `"status": "draft"` and `"reviewedAt": null` into `data/quizzes.json`.
2. **Verify against the source:** Kian reviews each question's `prompt`, distractors, `answer`/`correctIndex`, `rationale`, and `sourceRef` (heading, timestamp, or chapter) against the source material, pruning weak or ungrounded items before setting `"status": "reviewed"` and `"reviewedAt"`.
3. **Commit and validate:** Commit reviewed updates to `main` (or review via PR diff). [`scripts/validate-data.mjs`](../scripts/validate-data.mjs) and [`server/db.ts`](../server/db.ts) validate every constraint on `npm run build`, `npm run test:server`, and container startup.

**Hallucination controls:**
- Refuse generation when only metadata (`title`, `isbn`, `topics`, publisher landing page) is available.
- Require a non-empty `sourceRef` on every question so reviewers can spot-check provenance immediately.
- Never surface `"draft"` quizzes in the public API or UI (`status = 'reviewed'` filter in `server/db.ts` and optional CI/build check rejecting unreviewed entries on `main`).

## 6. Public UI and transient interaction design

Render reviewed quizzes inside the existing resource drawer ([`ResourceDetails`](../src/components/Details.tsx#L8-L67)) rather than adding a new route or table column:

- **Opt-in placement:** Add a compact `<section className="detail-section">` below `Notes` / `Related practice` only when the resource has a reviewed quiz, starting collapsed behind a toggle button (e.g., `Self-check quiz` with a `.count` pill showing question count) so bibliographic panels stay uncluttered.
- **Provenance and separation:** Display a single muted subtitle (`Generated from <sourceBasis>; reviewed against <editionRef>`) so visitors never confuse quiz prompts with bibliographic facts or Kian's authored `practice`.
- **Grakata visual tokens ([`src/styles.css`](../src/styles.css)):** Reuse `--surface`, `--surface-raised`, `--line`, `--ink`, `--ink-strong`, `--muted`, `--faint`, `--accent`, `.mono` score badges, `.button`, and the existing `@media (max-width: 640px)` drawer rules across both dark and light themes.
- **Transient state only:** Hold `selectedChoices`, `revealedIds`, and a `Reset` action in local React state inside the drawer. Closing the drawer or reloading resets the session—zero `localStorage`, zero cookies, and zero `POST` endpoints.
