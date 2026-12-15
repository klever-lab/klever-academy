# Public Self-Study Catalog Review

Comparative review of four public self-study catalogs against KLEVER Academy's current architecture ([learning data](learning-data.md), [interface](interface.md), [data/library.json](../data/library.json), and [AGENTS.md](../AGENTS.md)). Inspected read-only via public web pages and repository documentation on December 15, 2026.

## 1. Reference Catalogs

### Dantes (`dantes.io/subject/sleep-science`)

- **Organization:** Fixed three-level hierarchy (`Category → Subcategory → Topic`, e.g., `Health & Medicine → Medical Sciences → Sleep Science`), with per-resource format buckets (`Videos`, `Books`, `Courses`, `Websites`, `Papers`, `Podcasts`) and a plain-markdown mirror (`<url>.md` plus `llms.txt` / `.well-known/search`).
- **Entry-point & filtering cues:** Topic pages expose inline filters for `Level` (`Beginner`, `Intermediate`, `Advanced`), `Language`, `Type`, `Sort` (`Curated order`, `Most upvoted`, `Newest`), and a `Group by` toggle (`Level` vs. `Type`). `Sleep Science` defaults to grouping by `Level` (`Beginner` first), surfacing three free websites and an introductory Coursera course before intermediate/advanced texts.
- **Access & curation:** Cards display `FREE` or `PAID` labels and cite a review month (`Reviewed Nov 2026`). Curation follows four published rules on `/how-we-curate`: Authority, Rigor, "It replaces three others", and Free first (book links use Amazon affiliate tags). Topic pages also append generated FAQs and a prompt to an external AI tutor (`openLesson`).

### SkillTree / LearnDB (`learndb.vercel.app/#/topics` & `learn-awesome/learndb`)

- **Schema & aspiration:** Stores `topics.json`, `creators.json`, and `items.json` mirrored to PostgreSQL (`db/schema.sql`). The README and SQL schema propose a Wikipedia-scale knowledge graph with `is-a-subtopic-of` and `is-a-prerequisite-of` edges, per-topic `roadmap` graphs, `items.prereqs`, `difficulty` (`childlike` through `research`), 0–100 `rating`, quality `tags` (`visual`, `entertaining`, `challenging`, `inspirational`, `interactive`, `oer`), expert `reviews`, and `splinks` (`format|url|tags` encoding open-access status).
- **Observed catalog reality:** In the committed `db/topics.json` (2,948 topics) and `db/items.json` (17,407 items) on `main`, 2,589 topics have no `parent` (falling into `Misc`), 0 topics define `roadmap`, 0 items populate `prereqs` or `difficulty`/`level`, only 1 item has `cost`, 69 have `rating`, and 1,309 carry `tags` (solely `oer`). Topic pages like `#/topic/mathematics` and `#/topic/linear-algebra` render flat, unsequenced lists sorted mostly by year or format (`Books`, `Videos`, `Courses`), leaving learners without a clear starting point.
- **Persistence:** Client bookmarks ("Want to learn", "Finished learning") use browser `localStorage`, with Supabase user accounts and social features listed as future schema TODOs.

### Five Books (`fivebooks.com/best-books/clinical-psychology-susan-llewelyn/`)

- **Curated scope:** Constrains each list to exactly five books chosen by a named specialist (here, Oxford clinical psychologist Prof. Susan Llewelyn interviewed by an editor).
- **Entry-point & sequence framing:** Instead of numeric levels or filters, the Q&A provides explicit curator rationale for *why* each book belongs and *who* it suits: moving from group process (`Yalom`), to integrative therapy (`Ryle & Kerr`), to layperson self-help (`Butler, Hope & Grey`), to an empirical reference text (`Roth & Fonagy` — explicitly noted as a reference rather than cover-to-cover reading), and an accessible attachment summary (`Dent`).
- **Scope limits:** Covers books only (with affiliate purchase links) and uses broad topic tags (`Applied Psychology`, `Mental Health`, `Psychotherapy`) rather than a structured skill progression or authored practice log.

### Math and Physics How-To (`github.com/OJB-Quantum/Math-and-Physics-How-To`)

- **Hybrid catalog + authored work:** A single-curator GitHub repository by Onri Jay Benally pairing curated open-access textbook links and ASCII directory trees (e.g., `Theoretical Foundations`, `Engineering & Device Physics`, `Quantum Information & Measurement`, `Study Aids`) with the curator's own LaTeX/PDF treatises, Markdown reference tables (`Critical Equations Table.md`, `Proof Emulation Library_OJB.md`), and Jupyter/Colab notebooks (`*.ipynb`).
- **Prerequisite mapping:** Uses color-coded Mermaid DAGs (`Foundation → Core → Advanced`) adapted from *Map of Mathematics* to show dependencies across topics (e.g., `Logic`, `Sets and Maps`, `Real Numbers → Real Analysis → Functional Analysis → Hilbert Spaces`).
- **Maintenance pattern:** High personal expressiveness with low tooling overhead (plain Markdown + GitHub rendering), but taxonomy, links, study workflows, LLM-training diagrams, and original derivations live together in one long `README.md` with no schema validation or structured filtering.

---

## 2. Comparative Breakdown: How Readers Decide Where to Start

| Dimension | Dantes | SkillTree / LearnDB | Five Books | Math & Physics How-To |
| --- | --- | --- | --- | --- |
| **Taxonomy & grouping** | Fixed 3-level tree (`Category → Subcategory → Topic`) + `Group by Level \| Type` | Self-referential `topics.parent` tree; aspirational graph edges largely unpopulated | Broad editorial categories + flat tags (`Psychotherapy`, `Mental Health`) | Ad-hoc README sections, ASCII trees, and Mermaid topic graphs |
| **Difficulty & prerequisites** | `Beginner` / `Intermediate` / `Advanced` filter + level grouping (`Beginner` first) | Schema has `level` & `prereqs`, but `0` items populate them in `db/items.json` | Narrative audience cues inside interview (e.g., "layperson" vs. "reference text") | Color-coded Mermaid prerequisite DAG (`Foundation → Core → Advanced`) |
| **Format & access cues** | Format icons/tabs + `FREE` / `PAID` badges; "Free first" curation rule | `splinks` (`format\|url\|tags`) + `oer` tag (on ~7.5% of items); `cost` unused | Books only; commercial/affiliate buy links | Explicitly favors free PDFs/Internet Archive links, QuTiP tutorials, and Colab |
| **Curator commentary & authored work** | Short utilitarian description per item + separate first-person blog guides | Third-party `reviews` / `blurb` attached to items; no curator practice log | Long-form expert interview explaining *why* each of the 5 picks fits | Extensive authored PDFs, proof pattern tables, and `.ipynb` notebooks alongside links |
| **Maintenance overhead** | Moderate: curated editorial copy, link checks, and AI FAQ/tutor hooks | High: 2,948 topics / 17,407 items outpaced manual tagging and graph curation | High editorial cost per list (commissioned interviews), low schema upkeep | Low infra overhead, but unvalidated README accumulates mixed content |

### Key Patterns Across Catalogs

1. **Grouping by readiness beats alphabetical or publication-year dumps.** Dantes (`Group by Level`, `Beginner` first) and Math and Physics How-To (Foundation → Core → Advanced) immediately orient a newcomer. LearnDB demonstrates the failure mode: when difficulty and prerequisites are optional across 17k items, topic pages collapse into unranked bibliographies.
2. **Entry points require an explicit signal, not just a topic tree.** Five Books uses editorial framing ("start with theory, or read this layperson guide") and Dantes pairs a `Beginner` group with "Free first" access tags. Without an explicit entry-point cue, a reader still has to open every item to see what assumes prior study.
3. **Authored work builds trust when cleanly linked to source material.** Math and Physics How-To gains credibility from the curator's own derivations and notebooks, whereas mixing them into one unvalidated README makes browsing harder than a structured index.

---

## 3. Fit Analysis for KLEVER Academy

KLEVER Academy already runs a compact, read-only SQLite-backed React portfolio ([src/App.tsx](../src/App.tsx), [src/model.ts](../src/model.ts), [src/collections.tsx](../src/collections.tsx)) grounded in strict rules ([AGENTS.md](../AGENTS.md)): verified OpenAlex taxonomy, Field-scoped Tiers I–V, separate `Resources` and `Practice` collections, sourced edition-specific `publication` records, and zero generated descriptions, study prompts, or visitor persistence.

### Already Covered

- **Verified multi-level taxonomy:** OpenAlex `Domain → Field → Subfield → Topic` plus independent `Keyword` browsing in quick filters, column filters, full-text search, and detail drawers—without maintaining a bespoke topic tree like LearnDB or Dantes.
- **Deterministic readiness & prerequisite math:** `prerequisiteChecks` in [src/model.ts](../src/model.ts) computes `Prerequisites needed` vs. `To learn` per primary OpenAlex Field from published completions (Tier I open; Tier II needs 2 Tier I completions including `overview: true`; Tier III adds 3 Tier II across 2 `disciplines` areas; Tier IV adds 4 Tier III across 4 areas; Tier V adds 4 Tier IV in matching `specialty`).
- **Resource vs. Practice separation:** `Resources` (external books, textbooks, courses, playlists, articles) and `Practice` (Kian's essays, videos, projects, notes) stay distinct with bidirectional `resourceId` links and counts—avoiding Math and Physics How-To's mixed README.
- **Compact Grakata UI & bibliographic integrity:** Dense sortable/resizable table, compact Roman-numeral tier tags, and sourced `publication` metadata (`year`, `publisher`, `edition`, `binding`, `isbn`, `pages`, `sourceUrl`) validate strictly before seeding SQLite.

### Small KISS Ideas Worth Considering

1. **Surface Tier I `overview` and "Where to start" cues in the Resources view:** `overview: true` currently renders only inside `ResourceDetails` ([src/components/Details.tsx](../src/components/Details.tsx#L59)), and none of the eight entries in [data/library.json](../data/library.json) set it yet. Tagging Field overviews as data matures and showing a compact `Overview` indicator in the table (or defaulting/offering a single-click Tier I / `To learn` sort or filter cue) gives visitors Dantes-style orientation using schema fields KLEVER Academy already validates.
2. **Sort or group Field exploration by `Tier` ascending:** When a visitor filters to a `Field` or `Topic`, sorting by `Tier` (`I → V`) mimics Math and Physics How-To's Foundation → Core → Advanced path using existing table sort priorities, with zero new schema or graph state.
3. **Optional sourced access/cost cue on resources:** Like Dantes' `FREE`/`PAID` tag or LearnDB's `oer` tag, a simple optional sourced field (e.g., open-access vs. commercial edition, strictly verified from the `url` or `publication.sourceUrl`) helps readers spot zero-cost starting points without adding affiliate links or subjective tags.
4. **Keep rationale strictly inside Kian's `notes` and `Practice`:** Five Books shows the value of explaining *why* a work matters in a sequence. In KLEVER Academy, any personal takeaway or reading-order note belongs strictly in Kian's own `notes` or linked `Practice` entries (never generated summaries in `description`), and surfacing `Notes` / `Practice` preview cues on resource rows makes that authored context easier to discover.

### Explicit Non-Fits / Reject

- **Crowdsourced knowledge graphs or arbitrary DAG edges:** LearnDB's `is-a-subtopic-of` / `is-a-prerequisite-of` schema proves how quickly custom graphs rot under manual maintenance. OpenAlex + Field-scoped Tiers I–V already gives deterministic progression with zero taxonomy invention.
- **Generated descriptions, AI study prompts, or editorial blurbs:** Dantes' per-item summaries, generated FAQs, and `openLesson` AI tutor prompts—and LearnDB's scraped `reviews` blurbs—directly violate [AGENTS.md](../AGENTS.md) rules against generated descriptions, audience commentary, and study prompts.
- **Subjective quality tags and numerical ratings:** LearnDB's `visual`, `entertaining`, `inspirational`, and `0–100` ratings add subjective noise and maintenance overhead that conflict with KLEVER Academy's factual, read-only catalog.
- **Visitor persistence, upvotes, or accounts:** LearnDB's `localStorage` bookmarks / Supabase auth plans and Dantes' "Most upvoted" sorting conflict with the strict read-only, transient-state rule in [AGENTS.md](../AGENTS.md).
- **Fixed "top 5" list caps or unvalidated Markdown bundles:** Five Books' 5-book limit does not fit a growing multi-tier study record, and Math and Physics How-To's single-README approach bypasses the schema validation that keeps KLEVER Academy's build and server guarantees intact.
