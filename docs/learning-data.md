# Learning data

[The published library](../data/library.json) holds the verified OpenAlex taxonomy, field discipline definitions, and two collections. It is the source of truth for the read-only SQLite database that serves the site. Resources are material Kian learns from. Practice is Kian's own work, including writing, videos, and projects. Everything in the file is public, including practice drafts. For the release process, see [Publishing](publishing.md).

Use `version: 1` and keep both `resources` and `practice` as arrays. Give each entry a nonempty `id` and `title`. IDs must be unique within their collection and should remain stable across edits. Use ISO 8601 for `createdAt` and `updatedAt`. The validator requires parseable date strings.

## Catalog commands

Run `./catalog` from the repository root using Python 3 on Linux or macOS and the repository’s Node.js version.

```sh
./catalog add "Thinking in Systems by Donella Meadows" "https://docs.python.org/3/tutorial/"
./catalog complete --dry-run feeling-good
./catalog complete feeling-good
./catalog verify
./catalog sync-taxonomy
```

**Add** accepts a title, ISBN, or URL, plus any progress you explicitly report on that line. It researches each item with Antigravity (`agy`) using Gemini 4 Hydrogen (High)—checking the resource's title/name, publisher/catalog summary, and table of contents, syllabus, or episode list while keeping `description` empty—classifies taught `topics`, assumed background `prerequisiteTopics` (`[]` if none), and `keywords`, verifies every ID against live `https://api.openalex.org`, and hydrates canonical names and `Subfield → Field → Domain` hierarchy into `taxonomy`. Any unverified ID rejects the whole batch. It reports duplicates and unresolved items and prints elapsed time every 15 seconds while waiting. For first-time setup, run `agy login`.

**Complete** matches existing resources locally by ID, full title (case-insensitive), ISBN-13, or exact resource URL. It sets status to `completed`, progress to 100, and updates the modification time. Already-completed entries are skipped. An unknown or ambiguous input stops the whole batch before saving. Published completions count toward tier prerequisites.

**Verify** checks every taught and prerequisite OpenAlex topic ID, keyword slug, display name, and `Topic → Subfield → Field → Domain` parent chain in `data/library.json` against live `https://api.openalex.org`. **Sync-taxonomy** refreshes `taxonomy` in `data/library.json` from the live OpenAlex API for all referenced topics (`topics` and `prerequisiteTopics`) and `keywords` (supports `--dry-run`).

`add` and `complete` accept several quoted arguments, piped input, or one resource per line pasted into the terminal and finished with Ctrl-D. Use `--dry-run` after the command name to preview. Start with a clean catalog to publish. The script validates the full catalog, commits changed entries together on `main`, runs the build and tests, then pushes to `origin`. Previews and batches with no changes skip publication.

## Taxonomy

The top-level `taxonomy` object stores verified OpenAlex entities referenced by the catalog:

- `domains`: keyed by OpenAlex domain ID (`1`–`4`), each with `{ "name": "..." }`.
- `fields`: keyed by OpenAlex field ID (`\d+`), each with `{ "name": "...", "domainId": "..." }`.
- `subfields`: keyed by OpenAlex subfield ID (`\d+`), each with `{ "name": "...", "fieldId": "..." }`.
- `topics`: keyed by OpenAlex topic ID (`T\d+`), each with `{ "name": "...", "subfieldId": "..." }`.
- `keywords`: keyed by OpenAlex keyword slug (`[a-z0-9]+(?:-[a-z0-9]+)*`), each with `{ "name": "..." }`.

Each resource stores `topics` (subjects taught), `prerequisiteTopics` (assumed background subjects, `[]` if none), and `keywords`. Subfields, fields, and domains for taught browsing and tier readiness are derived in primary-first order from `topics` through `openalex_topics → openalex_subfields → openalex_fields → openalex_domains` rather than stored redundantly on resources.

## Resources

```json
{
  "id": "my-resource",
  "title": "The title of a book or course",
  "creator": "Its author or creator",
  "format": "Book",
  "tier": 2,
  "topics": ["T10853"],
  "prerequisiteTopics": ["T10136"],
  "keywords": ["cognitive-behavioral-therapy", "depression"],
  "areas": ["Cognition"],
  "url": "https://example.com/book",
  "description": "",
  "notes": "",
  "status": "learning",
  "progress": 40,
  "createdAt": "2026-10-26T12:00:00Z",
  "updatedAt": "2026-10-26T12:00:00Z"
}
```

Choose a format from `YouTube playlist`, `Course`, `Book`, `Textbook`, `Article`, and `Other`. Supply a non-empty, unique `topics` array of verified OpenAlex topic IDs taught by the resource (primary taught topic first), a required unique `prerequisiteTopics` array of verified OpenAlex topic IDs assumed as prior background (may be empty `[]` for introductory works), and a unique `keywords` array of verified OpenAlex keyword slugs (may be empty `[]`). Legacy `subjects` are rejected.

`creator`, `url`, `description`, and `notes` can be empty strings. Use a full HTTP or HTTPS URL for a resource link. Follow the [catalog editing rules](../AGENTS.md#rules) for sourced descriptions and Kian's own notes.

### Tiers

`tier` is a required integer from 1 to 5. It describes the work's intended audience and assumed knowledge.

| Tier | Meaning |
| --- | --- |
| 1 | You can start here on your own, without prior study or a university background. |
| 2 | You have seen the basic ideas before and recognize the main terms. |
| 3 | You understand the core concepts and have read about related topics. |
| 4 | You know the field well and can apply its methods to unfamiliar problems. |
| 5 | You already know the research questions and techniques of the specific specialty this resource covers. |

### Readiness and progress

Store `planned` with progress 0 for an unstarted resource, `learning` with 0–99, or `completed` with 100. Only record activity Kian reports. The site calculates **Prerequisites needed** or **To learn** for unstarted resources. It preserves published progress on started and completed resources.

The first topic (`topics[0]`) determines the primary OpenAlex **Field** for both earning and using credit. The top-level `disciplines` object maps each active OpenAlex Field ID (present in `taxonomy.fields`) to its list of at least four distinct foundational areas. Define these once per Field rather than substituting OpenAlex Subfields directly (several OpenAlex Fields have fewer than four Subfields). Reuse their exact area names when adding resources.

- Set `overview: true` only for a Tier I introduction spanning its primary OpenAlex Field.
- On Tier II and III resources, list the Field’s foundational `areas` substantively covered. Omit the field when none apply.
- On Tier IV, assign a `specialty` if the resource covers a specific specialty. Tier V requires the exact specialty name. Reuse the same spelling for matching resources in that Field.

Only completed entries in the target’s primary OpenAlex Field count. Tier I is open. Tier II needs two Tier I completions, including a Field overview. Tier III also needs three Tier II completions covering two distinct areas. Tier IV adds four Tier III completions and requires four distinct areas across Tiers II and III. Tier V adds four Tier IV completions in the target’s specific specialty. All lower requirements carry forward. A resource can cover multiple areas but counts only once toward its tier quota.

### Publication records

A resource can include an edition-specific `publication` object.

```json
{
  "year": 2023,
  "publisher": "The Guilford Press",
  "edition": "4th",
  "binding": "Hardcover",
  "isbn": "9781462552795",
  "pages": 338,
  "sourceUrl": "https://www.guilford.com/books/Motivational-Interviewing/Miller-Rollnick/9781462552795"
}
```

Supply an integer `year` from 1 to 9999, a nonblank `publisher`, and an HTTP or HTTPS `sourceUrl` for the supporting publisher or catalog record. For books and textbooks, include a valid ISBN-13 with its checksum. The validator allows spaces and hyphens in ISBNs. Only books and textbooks can carry an ISBN.

`edition` and `binding` are optional nonblank strings. `pages` is an optional positive integer. The year, ISBN, binding, and page count refer to the edition described by the source.

## Practice

```json
{
  "id": "my-essay",
  "title": "An idea explained in my own words",
  "format": "Essay",
  "subject": "Mathematics",
  "resourceId": "my-resource",
  "url": "",
  "content": "My writing goes here.\n\nA second paragraph.",
  "status": "finished",
  "createdAt": "2026-10-26T12:00:00Z",
  "updatedAt": "2026-10-26T12:00:00Z"
}
```

Choose a format from `Essay`, `Video`, `Project`, `Notes`, and `Other`, and a status of `draft` or `finished`. Use one `subject` string. Set `resourceId` to an existing resource ID or use `null` for independent work.

Put published writing in `content`. Use `url` for an HTTP or HTTPS link to a video, project, or a file hosted elsewhere, including this repository on GitHub. Either field can be an empty string.

## Validation and origin

The browser fetches the catalog from `/api/library` through [src/library.ts](../src/library.ts); `/api/taxonomy` also serves the OpenAlex taxonomy from SQLite. The Node server seeds SQLite (with `PRAGMA foreign_keys = ON` and relational OpenAlex tables `openalex_domains`, `openalex_fields`, `openalex_subfields`, `openalex_topics`, `openalex_keywords`, `resource_topics`, `resource_prerequisite_topics`, and `resource_keywords`) from [the published library](../data/library.json) after validation, then queries it for each API response; SQLite is derived state, never the source of truth. API responses include the computed readiness status, while the file stores only `planned`, `learning`, or `completed`. The [data model](../src/model.ts) validates OpenAlex ID formats, display names, `topic → subfield → field → domain` integrity, Field-keyed `disciplines`, links from practice entries to resource IDs, and computes prerequisite readiness. The [command-line validator](../scripts/validate-data.mjs) uses the same function. It exits with an error when the file is unreadable, invalid JSON, or violates the data contract. Invalid data also fails server startup before the existing database is replaced. `npm run db:sync` performs the same validate-and-sync step explicitly during development.

The first seven resources came from the original curriculum. Their IDs, titles, authors, links, and tiers were retained. The restoration started with zero recorded progress and an empty practice list because the source contained resource records alone. Creation timestamps on the restored entries record when they entered the published catalog, and update timestamps record later edits. [Original curriculum](https://github.com/klever-lab/klever-academy/blob/7642e74/js/curriculum.js)
