# Vitfolio — System Architecture & Technical Design

This document captures the architecture, key technical trade-offs, persistence model, AI pipeline, and document export strategy of **Vitfolio**. For the vocabulary, entities, lifecycle and business invariants, see [DOMAIN.md](./DOMAIN.md). For day-to-day contributor rules, see [AGENTS.md](../AGENTS.md).

---

## 1. Architectural Overview

Vitfolio is an AI résumé-tailoring workbench (invite-only and multi-user, being prepared for hosting as a service) split into two decoupled apps sharing a common package, and a landing page in front of them:

1. **Frontend SPA (`apps/web`)** — Svelte 5 (Runes) + Vite + Tailwind CSS v4. Handles nested profile editing, interactive bullet-by-bullet review, SSE progress streaming, and Word and PDF downloads with preview and extracted Word text.
2. **Backend API (`apps/api`)** — Fastify 5 + TypeScript + PostgreSQL via Prisma ORM (Prisma 7 with `@prisma/adapter-pg` and `pg`). Owns sign-in (Better Auth), persistence, AI orchestration, and Word rendering and optional PDF conversion via LibreOffice Writer.
3. **Landing page (`apps/landing`)** — static HTML written from Svelte components when it is built. It presents the app to visitors, and its only request is the one for an invite (ADR-13).

Shared Zod schemas, domain helpers and TypeScript types live in **`packages/shared`** and are the contract between DeepSeek JSON validation, Fastify routes and the Svelte client.

```mermaid
flowchart TB
    subgraph Web["apps/web (Svelte 5 + Vite)"]
        LoginUI["Sign-in"]
        ProfileUI["Master Profile CRUD"]
        AppUI["Application Chat<br/>conversation + side panel (Currículo · Vaga · Histórico)"]
        SettingsUI["Settings Modal<br/>(General · AI · Usage · Order · Skills<br/>admins: People · Keys and budget)"]
        AnalyticsUI["Analytics"]
    end

    subgraph Api["apps/api (Fastify + TypeScript)"]
        Guard["access guard — session, admin, same origin"]
        Routes["routes/ — thin REST + SSE handlers"]
        Service["services — Application (+ Document, tracking),<br/>Profile, Settings, Usage, InstructionSkill, Chat,<br/>Auth, Admin"]
        AI["ai/ — providers, prompts, budget guard,<br/>evidence guard, plan patcher, scoring"]
        Builder["resume-builder — plan → TailoredResumeData"]
        Renderer["documents/ — Word + PDF export"]
        Repos["repositories/ — Prisma queries"]
        Postgres[("Postgres")]
        Artifacts[("data/artifacts/")]
    end

    Landing["apps/landing (static HTML)"] -->|invite requests| Guard
    Web <-->|HTTP / SSE via /api proxy| Guard
    Guard --> Routes
    Routes --> Service
    Service --> AI
    Service --> Builder --> Renderer
    Renderer --> Writer["LibreOffice Writer"]
    Service --> Repos <--> Postgres
    Service --> Artifacts
    Service --> Signin["SMTP server / Google"]
    AI <-->|HTTPS| DSAPI["api.deepseek.com / api.openai.com"]
    Shared[["packages/shared<br/>Zod schemas + domain helpers"]]
    Web -.-> Shared
    Api -.-> Shared
```

### 1.1 Layering rules (backend)

| Layer        | Location             | Responsibility                                                                  | Must not                        |
| ------------ | -------------------- | ------------------------------------------------------------------------------- | ------------------------------- |
| Routes       | `src/routes/`        | Parse/validate input with shared Zod schemas, call a service, shape the reply   | Contain business logic or SQL   |
| Services     | `src/services/`      | Workflow, AI, and document export                                               | Know about HTTP request objects |
| Lib          | `src/lib/`           | Framework-free helpers: `HttpError`, lenient JSON parsing, `KeyedMutex`, SSE    | Import services or repositories |
| Repositories | `src/repositories/`  | All Prisma/Postgres access, raw `FOR UPDATE` locks, row ↔ DTO mapping          | Call services or external APIs  |
| DB           | `src/db/`, `prisma/` | `prisma/schema.prisma`, `PrismaPg` + `pg.Pool` client, migrations, transactions | —                               |

Routes never reach a repository or the database: each route module receives its service from `app.ts` (the composition root). Services that touch a person's data are built per request for one user (`ForUser<T> = (userId) => T`), and what must outlive a request (file locks, running chat turns, the spend cache) is shared between them. `ProfileService`, `SettingsService`, `UsageService` and `InstructionSkillService` are thin wrappers over their repositories that own the 404/400 decisions; profile writes and the profile they answer with share one transaction. `ApplicationService` orchestrates the application workflow and delegates to `DocumentService` (Word/PDF generation, downloads and the startup sweep of orphan artifact files) and to the pure tracking state machine in `services/tracking.ts`. Both services share one `KeyedMutex`, so deleting an application never races a generation of its files. `AiUsageRecorder` and `AiBudgetGuard` are wired into `AiService` in `app.ts`, with `AdminService` invalidating the budget guard cache whenever a budget or limit changes.

External dependencies of `ApplicationService` and `ChatService` (`ai`, `pdfExporter`) are injected through interfaces (`AiClient`, `PdfExporter`), so the API test suite runs without outbound network access, LibreOffice, or an API key (only local Docker for Testcontainers Postgres).

Every failure answers with the shared `ApiErrorBody` shape `{ error, code?, details? }`. `HttpError` messages are written for the user and pass through; any other 5xx is logged with `request.log.error` (in production without the error's message, see [OBSERVABILITY.md](./OBSERVABILITY.md)) and answers a generic pt-BR message, and Fastify's own client errors (unreadable JSON, oversized body) and unknown routes (`ROUTE_NOT_FOUND`) use the same shape.

### 1.2 Repository map

| Path                              | Purpose                                                                                                                                                                                                      |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/shared`                 | Schemas (`schemas/`), pure domain logic (`domain/`: proposal text resolution, formatting, section order, degrees, `SKILL.md` parsing, AI pricing)                                                            |
| `apps/api/src/services/ai`        | `ai-client` (contract), `ai-service`, `json-completion`, `provider-adapters`, `request-policy`, `ai-context`, `budget-guard`, `ai-usage`, `prompts`, `evidence-guard`, `plan-patcher`, `requirement-scoring` |
| `apps/api/src/services/chat`      | `chat-service` (dispatcher and turn lock), `commands/`, `plan-store`, `cards`, `copy`, `conversation`, `evidence-answers`, `chat-turns`                                                                      |
| `apps/api/src/services/documents` | DOCX rendering, text extraction, and PDF conversion                                                                                                                                                          |
| `apps/web/src/features`           | `profile`, `applications` (job / review / output / history), `analytics`, `settings` (Geral, Modelo de IA, Uso de IA, Ordem das seções, Skills de IA), `admin` (page: people, limits, budget, keys)          |
| `apps/web/src/lib`                | API client, router, app state, unsaved-changes guard, toasts, PDF preview helpers                                                                                                                            |
| `apps/landing`                    | `src/sections` (the page, top to bottom), `src/parts`, `src/content` (example and questions), `src/behavior` (form and job switch), `plugins/static-page.ts` (components to HTML)                            |

---

## 2. Architecture Decision Records

### ADR-01: Structured Master Profile and Word Export

- Persist résumé entities relationally and render the approved content into a Word document. Keep application-specific edits in the review plan.
- **Pros**: Prevents structural hallucination (every proposal references a real database ID); deterministic escaping; clean bullet-level diffs; one profile tailors for many roles.

### ADR-02: Svelte 5 + Vite with a Dedicated Fastify Backend

- **Decision**: Separate SPA and API in an npm-workspaces monorepo instead of an SSR meta-framework.
- **Pros**: Runes reduce boilerplate for deeply nested forms and inline review. Fastify avoids bundler friction with long-lived SSE.
- **Cons**: Two dev processes (handled by `concurrently` + Vite `/api` proxy).

### ADR-04: DeepSeek and OpenAI Models

- **Decision**: Offer two models through the OpenAI SDK's Chat Completions: `deepseek-flash` (thinking `off | low | high | max`) and OpenAI's `gpt-6.2-sol` (`medium | high`). Model and level are selectable globally (settings) and per message, and every step of a turn uses them. `MODEL_INFO` in `packages/shared` maps each model to its provider and levels, and `normalizeModelChoice` adjusts a level the model does not offer. Each provider has its own key and base URL. `deepseek-v4-pro` was dropped: stored rows, settings, and old clients that name it map to Flash with thinking `high`.
- **Automatic choice**: `auto`, the default, is stored like a model and resolved per step by `stepModel` inside the AI client. `AUTO_STEP_MODELS` uses Sol `medium` for the fit diagnosis and Sol `high` for the draft, because they decide the result and run about once per application. The job analysis (`off`), evidence questions (`high`), answer polishing (`low`), bullet suggestions (`low`), and chat edits and questions (`high`) run on Flash; chat turns resend the whole context, so they would cost the most on Sol. `auto` needs both keys and does not fall back when one is missing. Existing applications keep the model they were created with; changing the default setting affects only new applications.
- **Both providers**: every request uses `response_format: json_object`.
- **OpenAI request**: `gpt-6.2-sol` always thinks, so the request sends `reasoning_effort` and `max_completion_tokens` (which includes thinking), without `thinking` or `temperature`. Chat Completions returns no reasoning text, so these plans have no `reasoningContent`. The app uses no function tools, so it does not need the Responses API.
- **DeepSeek request**: thinking is a request parameter (`thinking: {type: enabled | disabled}` plus `reasoning_effort`); with thinking off the request also sends `temperature: 0.2`, which thinking mode ignores. Thinking answers also return `reasoning_content`, which is stored with the plan. Both modes go through the same pipeline: defensive JSON-fence extraction → Zod validation → one corrective retry (§4.3).
- **Legacy model IDs**: DeepSeek discontinued `deepseek-chat` and `deepseek-reasoner` on 2026-07-24. `AiModelSchema` coerces the old IDs from older clients, stored records, and `.env` files (`deepseek-chat` → Flash with thinking `off`, `deepseek-reasoner` → Flash with thinking `high`).

### ADR-05: No Automatic Translation & Strict Truthfulness

- **Decision**: Prompts (written in English) keep the résumé in its own language, write user-facing explanations in pt-BR, and forbid invented employers, titles, dates, credentials, metrics or technologies. **Prompts are advisory; the guarantee is enforced in code** (ADR-06).

### ADR-06: Defense in Depth for AI Output — Validate, Ground, Derive

- **Decision**: Treat the model as an untrusted _suggestion generator_. Its output is (1) schema-validated, (2) applied as a **patch** over a deterministic base plan, (3) grounded against cited evidence, and (4) never trusted for derived values such as the match score.
- **Why**: Prompt rules alone can't guarantee truthfulness. Moving the guarantee into pure, unit-tested functions makes it testable and model-independent.
- **Trade-off**: A rewrite that violates grounding is dropped (the original text stays). Prompts tell the model the exact grounding rules so rejections stay rare, and the guard reports each rejection so the client can ask once for a corrected patch.

### ADR-07: Persist Pipeline Stages as JSON Columns on `applications`

- **Decision**: Store `job_analysis_json`, `tailoring_plan_json` and `tailored_data_json` as JSON text on the application row, validated by shared Zod schemas on the way in.
- **Pros**: Each stage is an immutable-ish snapshot of what the user reviewed, independent of later profile edits; simple single-row reads; no joins to reconstruct history.
- **Cons**: No SQL querying inside plans (analytics are computed in app code); schema evolution relies on Zod defaults and tolerant parsing (`parseJsonOrNull`).

### ADR-08: Document Artifacts on Disk

- Write each export to a fresh path under `data/artifacts/`. Store its path and revision hash in the database.
- Replace artifact references after the new files are written. A failed PDF conversion preserves the last successful PDF.
- On startup the API moves files in the artifacts folder that are named like an export (`<uuid>.docx|pdf`) but that no application references, such as those a crash left behind, into `<artifactsDir>/.trash/`, and deletes trash entries older than 30 days. The sweep is conservative, since the app may start against a wrong, empty or restored database or share the folder with another instance: it ignores files modified in the last 24 hours, and it skips entirely (logging a warning) when the applications table is empty but the folder holds exports. Other files are never touched. `readArtifact` treats only a missing file as absent; other read errors fail the request.

### ADR-09: Instruction Skills as Snapshotted Preferences Below the Guard

- **Decision**: Let the user import the `SKILL.md` files they already use with chatbots as plain-text writing preferences. A pure parser in `packages/shared` (no YAML dependency) reads the frontmatter; the browser reads the file with `FileReader` and posts `{fileName, content}` as JSON. Chosen skills are copied into the application at creation and sent as `instructionSkills` to the proposal and chat edit prompts only.
- **Why**: Users keep their own tone and format rules without a second editor. A snapshot keeps every application reproducible after skills change. Analysis and diagnosis stay skill-free, so a skill cannot move the match score.
- **Guarantee**: A skill ranks below every truthfulness rule; the prompt says so, and ADR-06 enforces it in code. Invented numbers, terms or ids are dropped by the evidence guard and plan patcher even when the model obeys the skill (covered by a test with a fake model that does).
- **Not supported**: running scripts or tools, bundled files, folder imports. They raise non-blocking import warnings instead.

### ADR-10: Evidence Questions Enrich the Profile Only by User Action

- **Decision**: After the diagnosis, the model may ask the candidate up to eight questions (`askEvidenceQuestions`) where an answer could add evidence: partial or missing requirements and job-relevant bullets that lack scope or metrics. The candidate answers in free text. An answer enters the Master Profile only when the user clicks "Adicionar como bullet" or "Adicionar como habilidade", edits the text and saves it. The AI never writes text into the profile.
- **Why**: Rewriting cannot prove more than the profile holds. Asking targeted questions is the honest way to close gaps. Because every profile edit is the user's own words, ADR-05 and ADR-06 still hold: later proposals cite the new bullet or skill like any other record.
- **Guarantee**: The question ids are checked in code (`validateEvidenceQuestions`). Questions with unknown requirement, record or bullet ids, a bullet outside its record, an ignored requirement, or an already proven requirement (unless they ask about a bullet) are dropped. The add-to-profile endpoint stores only the text in its request body. Adding text never reruns the diagnosis or the proposal; the UI suggests "Reavaliar" instead.

### ADR-11: The Application Is a Chat Over the Same Guarded Pipeline

- **Decision**: The application page is one conversation per application, but there is no open message box. The first message (the job text) runs job analysis, fit diagnosis and evidence questions. From then on the user picks an action for the current step, and every turn says what it is for: a command (`continue`, `proceed`, `generate`, `reassess`, `ask_questions`, `reanalyze`, `add_evidence`) or text with an intent. `edit` runs `chatEdit`, which returns a reply and a plan patch; `question` runs `chatQuestion`, which can only reply. Edits apply at once and every plan change stores a checkpoint (`application_checkpoints`); restoring or undoing adds a new checkpoint, so nothing is lost.
- **Why**: The app has one job and a known sequence, so an open box only made the user guess what is possible and the model guess what was meant. Explicit intents replaced the earlier router call (`chatTurn`): commands need no routing call, a question can never change the résumé, and the question prompt keeps to the job, the résumé and the application. A change asked in the question field comes back as an `edit_suggestion` card that runs it as an edit with one click. The patcher and evidence guard are unchanged (ADR-06).
- **Evidence answers**: answers given in the chat count as citable sources for this application only (`candidateAnswers`), whether written in the questions card or inside an edit request: a bullet may cite an answer about its own record, the summary and headline any answer. They reach the Master Profile only through the "Adicionar ao Perfil mestre" card (ADR-10). Question ids are never reused within an application: a question asked again keeps its id and answer, a new one gets a new id, and answers to a replaced question are refused with 409.

### ADR-12: Better Auth Inside the API, Behind an Invite Check

- **Decision**: Better Auth runs in the Fastify process and stores users and cookie sessions in our Postgres. People sign in with Google or a 6-digit email code; there are no passwords. An `invites` row decides who may sign in, and the check sits in the database hooks that create users and sessions, where both methods end.
- **Why**: One process and one database, no external identity service, and sessions that end the moment access is removed.
- **Boundaries**: only the five Better Auth endpoints the app uses are served; any other answers 404. Its rate limits are kept in Postgres. Email goes through the small `EmailSender` interface, implemented over SMTP so that no provider is built in.
- **Production by default**: `src/index.ts` always demands the production settings. The shortcuts (codes in the terminal, a derived cookie secret, fake data) live in `src/dev/`, which is not compiled into `dist/`.

### ADR-13: A Static Landing Page at the App's Address

- **Decision**: `apps/landing` is an app of its own. Its Svelte components become HTML when it is built, so the browser gets HTML, CSS and about 3 KB of script, for the invite form and the example that changes with the job. Caddy serves it at `/` to whoever has no session cookie, and at `/landing/` to everyone.
- **Why**: Visitors and search engines read the page without running the app, and it opens fast on a slow phone. One address needs no second domain, certificate or CORS.
- **Trade-off**: The page repeats the app's brand colors instead of importing them, because it uses none of the app's components.

---

## 3. Data Model (PostgreSQL + Prisma ORM)

```mermaid
erDiagram
    users ||--o{ sessions : has
    users ||--o{ accounts : has
    users ||--o| profiles : owns
    users ||--o| user_settings : has
    users ||--o{ instruction_skills : owns
    users ||--o{ ai_calls : spends
    profiles ||--o{ experiences : has
    experiences ||--o{ experience_bullets : has
    profiles ||--o{ educations : has
    profiles ||--o{ projects : has
    projects ||--o{ project_bullets : has
    profiles ||--o{ skill_categories : has
    profiles ||--o{ certifications : has
    profiles ||--o{ languages : has
    profiles ||--o{ applications : creates

    users {
        text id PK
        text email UK
        text name
        timestamp last_seen_at
    }
    invites {
        text id PK
        text email UK
        text role
        text limit_kind
        float limit_usd
        text removed_at
    }
    invite_requests {
        text id PK
        text email UK
        timestamp requested_at
    }
    user_settings {
        text user_id PK
        text default_model
        text default_reasoning
        text section_order_json
        text target_pages
        timestamp welcome_seen_at
        timestamp first_steps_dismissed_at
    }
    applications {
        text id PK
        text profile_id FK
        text job_url
        text job_title
        text company_name
        text raw_job_text
        text job_analysis_json
        text fit_assessment_json
        text evidence_questions_json
        text tailoring_plan_json
        integer match_score
        text tailored_data_json
        text docx_path
        text pdf_path
        integer page_count
        text density_preset
        text model_used
        text reasoning_used
        text status
        text instruction_skills_json
        text created_at
        text updated_at
        text source
    }
    instruction_skills {
        text id PK
        text user_id FK
        text name
        text description
        text body
        boolean enabled
        integer seq
        text warnings_json
        text created_at
        text updated_at
    }
    app_settings {
        text key PK
        text value
    }
    ai_calls {
        text id PK
        text user_id FK
        text created_at
        text application_id
        text chat_message_id
        text step
        text provider
        text model
        text reasoning
        integer attempt
        integer transport_attempt
        text outcome
        text error_kind
        integer http_status
        integer duration_ms
        integer prompt_tokens
        integer cached_tokens
        integer cache_miss_tokens
        integer completion_tokens
        integer reasoning_tokens
        text retry_reason
        text schema_issues
        text rejections_json
        integer est_cost_micros
    }
```

- `app_settings` is a key/value table for what admins control: the app-wide monthly AI budget and the default user limit. `user_settings` holds each user's default model and thinking level, section order and target length; an empty column follows the app default. It also holds when the user saw the welcome and dismissed the first steps (`welcome_seen_at`, `first_steps_dismissed_at`; null means never).
- `users`, `sessions`, `accounts`, `verifications` and `rate_limits` are written by Better Auth. Codes are stored hashed and Google tokens encrypted. `invites` is ours, keyed by lowercase email, and has no foreign key to `users` because an invite comes before the first sign-in. `sign_in_code_limits` is ours too: it counts the codes sent to each address, which Better Auth limits only by IP. `invite_requests` holds who asked for an invite on the landing page, until an admin answers.
- `users.last_seen_at` is ours: `AuthService` writes it at most every 5 minutes per person, because signing out deletes the sessions that could tell.
- Applications belong to a user through their profile. Deleting a `users` row that still owns a profile or skills is refused by the database; `deleteRemovedPerson` deletes those first, in one transaction, and leaves the person's `ai_calls` with a null `user_id`.
- `ai_calls` records metadata for every provider call — accepted answers, retries, provider failures, and user aborts — including `attempt`, `transport_attempt`, token/cache counts, retry reasons, schema issue paths, evidence-guard rejection counts, and estimated cost in micro-dollars (`est_cost_micros`). It never stores prompt, résumé, job, or answer text. It intentionally has no foreign key to `applications`, so spend history survives deleting an application and initial `analyzeJob` calls can be logged before the application row exists. Indexed on `(created_at)` and `(application_id, created_at)`. At startup and once a day, `purgeUsageOlderThanMonths` deletes rows older than `AI_USAGE_RETENTION_MONTHS` (default 12 months). `ai_calls` is intentionally excluded from the temporary Master Profile JSON backup/restore (`ProfileBackup`).
- `application_messages` and `application_checkpoints` hold the chat: messages ordered by `seq` (unique per application) with JSON `cards_json` and `references_json`, `request_json` (the intent or command of a user message, so a retry repeats it), and one full plan copy per checkpoint (`origin`: `initial`, `ai`, `manual`, `restore`). Both cascade when the application is deleted.
- `instruction_skills` holds imported `SKILL.md` preferences, listed by `created_at` and then by the identity column `seq`. It has no foreign key to `applications`: each application keeps its own copy in `instruction_skills_json` (`[{id, name, body}]`), so editing or deleting a skill never changes an existing application (DOMAIN §2.4).
- `evidence_questions_json` stores the latest `EvidenceQuestionSet`: the generated questions, the user's answers and when an answer was added to the profile. Regenerating keeps the answers of questions with the same text.
- Detailed column lists and indexes for all 24 tables live in `apps/api/prisma/schema.prisma` (the single source of truth; profile table shapes mirror `packages/shared/src/schemas/profile.ts`).
- Schema workflow: write a migration with `mise run db:migration -- --name what_changed` and apply pending ones with `mise run db:migrate` (`src/db/migrations.ts`). Regenerate the Prisma client into `apps/api/src/generated/prisma/` with `mise run db:generate` (also wired into build, lint, typecheck, and test), and inspect data with `mise run db:studio` or `mise run db:psql`.
- Startup: `createDatabase` connects to PostgreSQL via `pg.Pool` + `@prisma/adapter-pg` (`PrismaPg`) and refuses a database with pending migrations; it never applies them. `buildApp` then makes sure `ADMIN_EMAIL` has an admin invite, and refuses to start while there is no admin.
- Dates stay ISO-8601 text and JSON stays text columns, as in the earlier SQLite schema; moving them to `timestamptz` and `jsonb` is a later, separate change.
- `DATABASE_URL` is always a PostgreSQL connection string (`postgres://…`). The local server comes from `compose.yaml` (`mise run db:up`, `postgres:18-alpine`). `mise run dev:fake` depends on `db:up` and uses a dedicated `vitfolio_fake` database on that container (created, migrated and seeded automatically) with artifacts under `data/fake/artifacts/`. Back up the server with `pg_dump`.
- Transactions & locks: `withTransaction(db, work)` (`src/db/transaction.ts`) wraps `PrismaClient` / `Prisma.TransactionClient` with `AsyncLocalStorage` + `Proxy`, so queries made through `db` inside `work` join the active transaction (and nested calls join the outer one) without passing a transaction object around. Row-level locks (`SELECT … FOR UPDATE`) use parameterized `db.$queryRaw` inside transactions (e.g., `findByIdForUpdate`, chat sequence locking, and profile bullet/skill appends).
- Generated Word and PDF files live in `data/artifacts/`; `data/` is gitignored.

### 3.1 Access and ownership

1. **Guard** (`routes/access-guard.ts`): an `onRequest` hook that covers every route. It refuses changes that do not come from `APP_URL`, then requires a session unless the route is in `PUBLIC_ROUTES`, then requires the admin role under `/api/admin/`. A new route is protected without doing anything.
2. **Session** (`AuthService.currentUser`): the cookie must match a session, and the user's invite must still stand. Both are read on every request, so removing someone takes effect at once.
3. **Ownership** (repositories): each query on a person's data filters by `userId`. IDs in a path or a body that belong to someone else are not found, so they answer 404.
4. **Running work**: chat turns are kept per user, so nobody can follow or stop another person's turn, and removing someone stops theirs. Deleting a removed person's data waits for those turns to end first.

`routes/isolation.routes.test.ts` calls every registered route that takes an ID as another user, and fails when a route has no case.

---

## 4. Core Pipelines

### 4.1 Job Ingestion: Pasted Text Only

The user pastes the text of the posting, in the chat or as `rawJobText` on `POST /api/applications`. For legal reasons the system has no scraping: it never opens job links, crawls job sites, or captures pages from the browser. `assertJobText` rejects a bare link with `400` and asks for the text.

`applications.job_url` is a legacy column. Nothing writes it anymore; applications created before the removal still show their link so the user can open the posting.

### 4.2 Interactive Review State Machine

| Step | Endpoint                                                                   | Effect                                                                                                                                                                                                                                                                                                                   | Status after           |
| ---- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- |
| 1    | `POST /api/applications`                                                   | `analyzeJob` → snapshot chosen skills (`instructionSkillIds`) → persist                                                                                                                                                                                                                                                  | `analyzed`             |
| 2    | Chat turn (§4.5)                                                           | `assessFit` diagnoses each requirement against the profile → persist `FitAssessment` (keeps focus)                                                                                                                                                                                                                       | unchanged              |
| 3    | Chat turn (§4.5)                                                           | Persist the user's focus per requirement (`highlight` / `normal` / `ignore`)                                                                                                                                                                                                                                             | unchanged              |
| 3a   | Chat turn (§4.5)                                                           | Optional. `askEvidenceQuestions` over the profile, analysis and diagnosis → persist `EvidenceQuestionSet`                                                                                                                                                                                                                | unchanged              |
| 3b   | Chat turn (§4.5)                                                           | Persist the user's answer; a changed answer drops its stale suggestion                                                                                                                                                                                                                                                   | unchanged              |
| 3c   | Chat turn (§4.5)                                                           | Save the answer and `polishEvidenceAnswer` → an `EvidenceSuggestion` on the question: a bullet with its `recordId`, a skill with its `categoryId`, or `none` with a pt-BR note. Uses only facts from the answer and retries once when the text adds numbers the answer does not state. Nothing is written to the profile | unchanged              |
| 3d   | `POST /api/applications/:id/evidence-questions/:questionId/add-to-profile` | Append the text the user confirmed to the Master Profile as a bullet (`{target: 'bullet', recordId, text}`) or a skill (`{target: 'skill', categoryId, text}`) and mark the question as added. Returns `{application, profile}`                                                                                          | unchanged              |
| 4    | Chat turn (§4.5)                                                           | `proposeTailoring` over full profile + analysis + diagnosis → persist plan and its checkpoint                                                                                                                                                                                                                            | `reviewing`            |
| 5    | Chat turn (§4.5)                                                           | Build resume data → export Word → optionally convert to PDF                                                                                                                                                                                                                                                              | `generated` / `failed` |

The chat (§4.5) runs these steps; they have no endpoints of their own. An application created with `POST /api/applications` continues in the chat. Only the chat changes the plan (drafts, edits, undo, restore), so every change leaves a checkpoint. The diagnosis is the latest assessment and owns the listed `matchScore`; a proposal copies its score, strengths and gaps into the plan. Applications created before the diagnosis step have no `fitAssessment`: their first proposal assesses requirements itself (legacy path) and stores the result as the diagnosis.

`ApplicationService.generate` reports its progress as `GenerateProgressEvent` (`preparing → rendering → compiling → completed`), which the chat forwards as `status` events.

Other routes: `GET/DELETE /api/applications[/:id]`, `PATCH /api/applications/:id/tracking`, `PATCH /api/applications/:id/source` (`{ source }`, null clears it), `GET /api/applications/analytics` (application summaries plus requirement gaps and seniorities counted on the server), `GET …/download/{docx,pdf}` (`?inline=1` for preview), `GET/PUT /api/profile` plus CRUD for each profile collection, `POST /api/profile/bullet-suggestions` (`{record, notes?, answers?}` → `{suggestions, questions}`; stateless, see below), `GET/PUT /api/settings` (own preferences; a PUT changes only what it carries, and `welcomeSeen: true` or `firstStepsDismissed: true` records the moment), `GET/PUT /api/admin/settings`, `GET/POST /api/admin/invites`, `PATCH/DELETE /api/admin/invites/:id`, `POST /api/admin/invites/:id/email`, `DELETE /api/admin/invites/:id/data`, `POST /api/invite-requests` (public), `GET /api/admin/invite-requests`, `DELETE /api/admin/invite-requests/:id`, `GET /api/session`, `GET /api/auth/options`, `/api/auth/*`, `GET /api/usage` (`from?`, `to?`, `groupBy?: model | step | application | day`; includes per-step/model `quality` metrics when `groupBy=step`), `GET /api/applications/:id/usage`, `GET/POST /api/instruction-skills`, `PATCH/DELETE /api/instruction-skills/:id`, `GET /api/health`.

**Bullet suggestions** (`improveBullets`): the request carries the draft of the editor, each bullet under a key made by the client, so it works before the record is saved and the route needs no id. The profile is read only for its known terms and is not sent to the model. Unknown keys and unchanged texts are ignored, and an answer with refused suggestions gets the one improvement retry. Closing the connection cancels the provider request, also when the person left before the handler ran; the route then ends with 499, which is not logged as a failure.

The guard of these suggestions reads both sides with `readQuantities` and compares them with a small table of which kind may support which (`stated-quantities.ts`). It does not understand the text, and these limits are known and accepted:

- **Passes, though it may be invented:**
  - What is counted is not compared: "30 clientes" supports "30 vendas", "3 filiais" supports "3 anos", and "12 leitos" supports "uma dúzia de estagiárias".
  - Quantities in some words are not read: ordinals ("primeiro lugar", "pela segunda vez"), "double" as a verb, "a maioria", "um par", "um ponto", "zerou", "um quarto dos custos", and months without a year ("desde março").
  - A number before an English adjective ("30 new clients") does not count as a number of things, so money or a duration of the same value supports it.
  - Claims without a quantity, a known tool or a blank are not checked: "eleito funcionário do mês". The prompt forbids them, and the person decides.
- **Refused, though it is honest:**
  - Anything that needs arithmetic: totals, differences, percentages of change, "30 dias" for "um mês", and a length worked out from years in the notes.
  - "9º ano" for "nono ano", because ordinals in words are not read.
  - "receita de 2021" and "lucro de 2021" when only the year is stated: they are taken as amounts. "vendas de 2021" and "meta de 2021" are years.
  - The length of a record with a month on one date and only a year on the other, or of a current one that has only the year.
- **Tools:** in rough notes "excel" supports the tool even if it was the verb, and a rewrite that writes "excel" or "sap" in lower case is read as the word.

### 4.3 AI Pipeline (`apps/api/src/services/ai/`)

```mermaid
flowchart LR
    Raw["raw job text<br/>(≤20k chars)"] --> A["analyzeJob<br/>prompt + JobAnalysisSchema"]
    A --> F["splitJobConditions<br/>move schedule / salary / work-model<br/>to eligibility"]
    F --> JA[("JobAnalysis")]

    JA --> R["jobRequirements<br/>dedupe + ids requirement-N + minYears"]
    Profile[("FullProfile")] --> P["projectProfile<br/>whitelist fields only"]
    R --> Fit["assessFit<br/>prompt + fitSchema"]
    P --> Fit
    Fit --> Score["evaluateFit<br/>evidence ids checked, minYears cap, score"]
    Score --> FA[("FitAssessment<br/>+ user focus")]
    FA --> Q["askEvidenceQuestions<br/>prompt + evidenceQuestionsSchema<br/>ids validated, ≤8 questions"]
    P --> Q
    Q -->|user answers, edits and adds| Profile
    FA --> Prop["proposeTailoring<br/>prompt + diagnosedProposalSchema"]
    P --> Prop
    Prop --> Patch["applyPlanPatch over basePlan<br/>evidence-guard + skill subset + id validity"]
    Patch --> Plan[("TailoringPlan")]
    FA -->|planFitFields| Plan

    Plan --> Edit["chatEdit (chat turn)<br/>userMessage + current plan"]
    Edit --> Patch
```

**Components**

| File                     | Role                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prompts.ts`             | English system prompts (`analyze`, `assessFit`, `evidenceQuestions`, `proposeFromFit`, `proposeTailoring` (applications without a diagnosis), `chatEdit`, `chatQuestion`) and retry feedback, built from fixed sections (Goal, Inputs, Hard rules, Writing guidelines, Response format): a shared _data boundary_ against prompt injection, a language rule (résumé text stays in its own language, never translated; explanations such as `strategySummary`, `reason` and `note` always in pt-BR), writing guidelines (bullet formula and length, recency density, headline and summary shape, cliché list `BANNED_PHRASES` from `packages/shared`), a fictional Portuguese rewrite example that passes the evidence guard, and an example JSON shape. User payloads put `masterProfile` (and `timeline`) first for cache-prefix reuse, job data next, and `userMessage` last in the chat steps. The chat payload goes from the most stable fields to the most volatile (`masterProfile`, `jobAnalysis`, `timelineEvidence`, `requirements`, `instructionSkills`, then `evidenceQuestions`, `candidateAnswers`, `currentPlan`, `resumeSize`, `conversation`, `references`, `userMessage`), so consecutive turns share the longest prefix in the provider's prompt cache. `chatQuestion` keeps the full `currentPlan` because a question may be about any text of the résumé. |
| `ai-client.ts`           | `AiClient`, the provider-neutral contract of the AI steps, and their input and result types (`ProposeTailoringInput`, `ChatTurnContext`, `ChatEditResult`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `ai-service.ts`          | `AiService implements AiClient`: builds each step's payload, runs it through `JsonCompletion` and builds plans from the patch.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `json-completion.ts`     | `JsonCompletion.run`: checks the monthly budget before each attempt, calls the model through its provider adapter with explicit limits and app-level transport retries (`transportAttempt`), parses with `parseModelJson`, retries unusable or rejected answers, records every call outcome (accepted, retried, failed, aborted) and classifies provider failures.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `model-json.ts`          | `extractJsonString` and `parseModelJson(raw, schema, { truncated })`, which returns `{ ok: true, value }` or `{ ok: false, reason: 'truncated' \| 'empty' \| 'invalid_json' \| 'schema', modelFeedback, userError }`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `provider-adapters.ts`   | One `ProviderAdapter` per provider (`buildRequest`, `readAnswer`, `thinks`, `label`). DeepSeek's `thinking` field, its `max` effort and `reasoning_content` are typed only there; OpenAI gets `max_completion_tokens` and no sampling settings.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `request-policy.ts`      | `DEFAULT_AI_REQUEST_POLICY`, `resolveRequestPolicy`, `isRetryableTransportError`, and `transportRetryDelayMs`: per-request timeout, app-level transport retry limits and exponential backoff (honoring `retry-after-ms` / `retry-after`, capped at 60 s), and model attempts per step.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `ai-context.ts`          | `AsyncLocalStorage` store (`withAiContext`, `getAiContext`) propagating `applicationId`, `chatMessageId`, and `onBudgetWarning` across `ApplicationService` and `ChatService` without changing `AiClient` signatures.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `budget-guard.ts`        | `AiBudgetGuard`: monthly caps of the user and of the whole app, checked before each provider request against the current UTC calendar month's spend, at most 3 AI steps at a time per person, firing a warning callback at ≥ 80% and throwing HTTP 402 `BUDGET_EXCEEDED` at ≥ 100%.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ai-usage.ts`            | `AiCallUsage`, provider token/cache normalization (`tokenUsage`), and guard rejection counters (`countRejections`); consumed by `AiUsageRecorder` (`services/ai-usage-recorder.ts`) for fire-and-forget persistence into `ai_calls`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `evidence-guard.ts`      | `projectProfile` (what the model may see) and `patchGroundedText` (what it may change).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `plan-patcher.ts`        | Patch schemas, `basePlan`, `applyPlanPatch`, skill-subset and id-selection rules.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `requirement-scoring.ts` | `filterResumeGaps` / `splitJobConditions` (regex safety net for job conditions), `jobRequirements`, `evaluateFit` / `evaluateRequirements` (score is computed here; self-declared evidence and cited timeline years below `minYears` are capped at `partial`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `evidence-questions.ts`  | `evidenceQuestionsSchema` and `validateEvidenceQuestions`: drops questions with invalid ids, ignored or already proven requirements and duplicates, orders must-have gaps first, then highlighted requirements, caps at `MAX_EVIDENCE_QUESTIONS` and assigns `question-N` ids.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `bullet-suggestions.ts`  | `checkBulletSuggestions` (refuses quantities, tools and blanks absent from the record, the notes and the answers, and texts that are too long; blanks a reason that fails the same check) and `bulletSuggestions` (what passed in the answer and its retry, without repeats).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `quantities.ts`          | `readQuantities`: a tokenizer and reader of the quantities in a Portuguese or English text. Each has a value, a unit and a kind (count, money, duration, year, name with a number, …). The words it knows are in `quantity-words.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `stated-quantities.ts`   | `unstatedQuantities`: which quantities of a rewrite the sources and the period of the record do not support, by value and kind. Only the bullet suggestions use it; the tailoring guard compares numbers as written.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `known-tools.ts`         | `KNOWN_TOOLS`, the curated tool names policed only by the bullet suggestions, with the spellings of rough notes ("powerbi", "zap", "node") and the names that are also ordinary words ("excel").                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `imported-profile.ts`    | `importedProfileSchema` (lenient: a CV may lack any field) and `groundImportedProfile`, the source check of the CV import (§4.6). `cv-source.ts` splits the CV by its items for it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `timeline.ts`            | `profileTimeline` (durations and total experience computed from profile dates), `timelineEvidence` (citable whole years for the summary and headline) and `periodMonths` (the length of one record, for the bullet suggestions).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

**Request shaping**

- **Job analysis**: `analyzeJob` asks for atomic requirements (a compound item such as "Node.js e AWS, 3+ anos" becomes one item per skill, in the posting's wording), each an object `{ text, minYears? }` where `minYears` is set only when the posting states a minimum. Knock-out conditions the candidate confirms rather than proves (driver's license, language level, mandatory degree, location or relocation, work authorization, travel, work model and schedule) go to a separate `eligibility` list; requirements the regex safety net (`splitJobConditions`) still catches move there too. Eligibility is shown in the web as "Condições da vaga" and never enters the fit score or the tailoring. `seniority` is the level the posting states, inferred only from explicit cues, else empty. Analyses stored with plain-string requirements and no `eligibility` still parse: `JobRequirementItemSchema` preprocesses strings and the repository reads stored analyses through `JobAnalysisSchema` (`parseJobAnalysis`).
- **Privacy-minimizing input**: `projectProfile` sends only ids, headline/summary, work/project/education/certification/language data and skills. Contact data (email, phone, URLs, location) is never sent to the model.
- **Timeline**: `assessFit` and the legacy proposal also send `profileTimeline` (reference date, durations in months, total experience without overlaps) so the model never does date arithmetic. It sits beside `masterProfile`, outside the evidence the guard accepts.
- **Timeline evidence**: every assessment, proposal and chat call also sends `timelineEvidence`, citable items derived by `timelineEvidence` from the experience dates: `timeline-total` (total professional experience) and `timeline-<term>` per job term, profile skill or project tech that an experience's role or bullets mention (union of those experiences, overlaps counted once). Years are whole and floored over conservative spans (a year-only start counts from December, a year-only end up to January), so they are a lower bound even with approximate dates; under one year is omitted, and projects never count. Each text states the number in both résumé languages (`4 anos de experiência com Node.js (4 years of experience with Node.js)`), so the model copies it in the profile's language and the number check passes either way. Only the summary and the headline may cite these ids; bullets citing them are rejected as outside their record. Assessments may cite them, and because they derive from experience records they can make a duration requirement `supported`. The web shows them as "Tempo de experiência" next to the summary.
- **Size budget**: proposals and chat turns send `resumeSize` (words and bullets the plan prints and, when the `targetPages` setting is 1 or 2, a word budget for the application's density). It is an estimate that guides exclusions, not a layout guarantee.
- **User skills**: proposals (`proposeTailoring`, `proposeFromFit`) and chat edits send the application's skill snapshot as `instructionSkills: [{name, body}]`, only when it is not empty. `analyzeJob` and `assessFit` never receive it. A `writingRules` entry limits skills to tone, emphasis and format, below all truthfulness rules; the chat's `userMessage` wins over them.
- **Job text** is limited to `MAX_JOB_TEXT_LENGTH` (20 000 characters; validated on input) and passed as a JSON field, with an explicit instruction to treat it as data.
- **Token limits**: `max_tokens` 8192 with thinking off / 16384 with thinking on (thinking tokens count against it), and `max_completion_tokens` 32768 on OpenAI. They double only when retrying a truncated answer, or from the start for a step with `longAnswer`.
- **Usage logging & persistence**: every provider call — `accepted`, `retried`, `failed`, or `aborted` — is logged by the API (`AI call`, `ai-usage.ts`) and persisted asynchronously into `ai_calls` by `AiUsageRecorder` (`services/ai-usage-recorder.ts`). The recorder captures `applicationId` and `chatMessageId` synchronously from `aiContext` (`AsyncLocalStorage`), estimates cost in integer micro-dollars via `estimateCostMicros` (`packages/shared/src/domain/ai-pricing.ts`), and writes fire-and-forget so insert failures only log a warning and never fail an AI step. `usageRecorder.flush()` runs in the Fastify `onClose` hook before closing the database. Grouped spend and step-quality summaries (`retryRate`, `invalidJsonRate`, summed guard rejections) are queried by `ai-usage-repository.ts` and exposed via `UsageService` on `GET /api/usage` and `GET /api/applications/:id/usage`. It never logs or stores prompt, résumé, job, or answer text.

**Timeouts, transport retries and provider errors**

- Every request passes `maxRetries: 0` to the OpenAI SDK and runs transport retries inside `JsonCompletion` so each HTTP attempt is recorded with its `transportAttempt` (`1`, `2`, …). Steps that think (DeepSeek with thinking on, every OpenAI step) get 6 minutes and 1 transport retry; direct steps get 2 minutes and 2 retries. Only retryable transport failures (`rate_limit`, `server`, `network`, `timeout`) retry, with exponential backoff (500 ms base) or the provider's `retry-after-ms` / `retry-after` header (capped at 60 s), aborting immediately on the turn's stop signal. `AI_TIMEOUT_MS`, `AI_THINKING_TIMEOUT_MS`, `AI_MAX_RETRIES` and `AI_MAX_ATTEMPTS` override them (`.env.example`).
- A failed request becomes an `AiProviderError` (`lib/ai-errors.ts`) with `kind` `auth`, `quota`, `rate_limit`, `timeout`, `server`, `network` or `rejected`, classified from the SDK error class and HTTP status. `toUserError` shows the fixed pt-BR message of the kind and whether retrying can help; the provider's text stays in the log. A request the user stopped is recorded as `aborted` and passed on unchanged.

**Monthly caps (`AiBudgetGuard`)**

- Before each attempt, `JsonCompletion` calls `budgetGuard.check(userId)` with the user in `aiContext`; a call without one is refused. The guard checks the user's own limit, then the app-wide budget. Without a cap, `ai_calls` is not queried for it. With one, the guard waits for the usage rows still being written and sums `est_cost_micros` for the current UTC calendar month.
- `JsonCompletion.run` puts each step through `runStep`, a per-person line of 3 (`KeyedLimiter`): requests already running are not in the sum yet, so this is what bounds how far a cap can be passed.
- At ≥ 80% of either cap, `onBudgetWarning` fires for the closest one (read from `aiContext`, emitted at most once per chat turn as a `status` event with `stage: 'budget_warning'`). At ≥ 100%, the guard throws HTTP 402 with `code: 'BUDGET_EXCEEDED'` (`retryable: false`) before making a provider request.

**Validation & retry (`JsonCompletion.run`)**

1. Call the model (`maxAttempts`, 2 by default).
2. A `length` finish reason is treated as failure (truncated JSON), and so is blank content, which DeepSeek's JSON mode can return.
3. `parseModelJson`: `extractJsonString` strips code fences / surrounding prose, `JSON.parse`, then `schema.safeParse`; every failure is a typed result, not an exception.
4. On failure the retry appends the previous answer as an `assistant` message (content only, never `reasoning_content`) and one user message: a truncation notice asking for minimal output, or the Zod issue paths (paths and codes only).
5. A valid answer can also get one improvement retry through `retryFeedback`: proposals and chat edits retry when the evidence guard rejected rewrites (listing item ids, reasons, the offending numbers or known terms and, for a short list, the source ids the item may cite), and chat edits also retry when nothing changed. The corrected patch is applied over the first one, so accepted changes are kept; if the retry fails validation, the first valid answer is used.
6. After the last failed attempt without a valid answer, an `InvalidAiResponseError` is thrown and surfaced to the user.

**Patch semantics** (see DOMAIN §4.1 for the full rules)

- The model returns _only what changes_; omissions mean "keep".
- Records may carry `bulletOrder` to reorder their bullets; unknown ids are ignored.
- `applyPlanPatch` is a pure function: `(plan, patch, projectedProfile, jobKeywords, rejections?, timelineEvidence?) → plan`; the timeline evidence joins the summary's and the headline's citable sources only.
- `headline` follows the summary's evidence scope and rules, plus a length cap: a proposal longer than `MAX_AI_HEADLINE_LENGTH` (120 characters) is rejected with `reason: 'length'` and reported in the retry feedback. Plans stored without a `headline` item fall back to the profile headline (`planHeadline`); `chatEdit` fills the item in first (`withPlanHeadline`) and sends its text in `currentPlan.headline`.
- A text rewrite is applied only if it cites valid evidence, introduces no new numeric token, and imports no known term absent from the cited evidence. Otherwise only visibility toggles apply.
- Known terms are matched as whole tokens after `normalizeLookupKey`, widened by the curated alias table in `packages/shared/src/domain/term-aliases.ts` (`TERM_ALIAS_GROUPS`, `equivalentTerms`): a known term in a rewrite passes when the cited text contains it or an equivalent spelling (`JS`/`JavaScript`, `K8s`/`Kubernetes`, `AWS`/`Amazon Web Services`), so the rewrite can mirror the job's spelling and the "Full Name (ACRONYM)" form. Equivalents of known terms are known terms too, so a different spelling of a job term is still policed. Only unambiguous equivalences are listed; spellings that are also common words (`Go`, `Node`) are marked ambiguous and never count as evidence for, or are added as, their equivalents. The per-term timeline evidence counts experiences that mention an equivalent spelling.
- The end of a dotted name is not a term of its own when the sources have that name: "Node.js" written for a stated "NodeJS" claims no "JS" (`namesUnstatedTerm`). "R$" never counts as the skill "R".
- `proposedSkills` may name a stored skill in an equivalent spelling; it maps back to the user's stored skill text, so skill lists never gain a new spelling or skill.
- `selectedEducation/Certification/LanguageIds` from the _initial_ proposal are discarded in code regardless of what the model returns; a chat edit may change them.
- The score is recomputed from assessments on every diagnosis; a proposal copies it from the diagnosis, and `chatEdit` always preserves it. The diagnosis is read-only context for `chatEdit`, because rewording the resume does not change what the profile proves. Evidence ids that do not exist in the projected profile or the timeline evidence are dropped, and a requirement without remaining evidence becomes `missing` (its AI note is discarded).
- The user's focus guides the proposal only. It never changes the score and never authorizes text without evidence.

### 4.4 Document export

- The API builds `TailoredResumeData` from the approved plan and the profile. Application-specific edits override profile fields for that export. The headline printed under the name is the plan's resolved headline item (`planHeadline` + `resolveProposalText`), so Word and PDF show the accepted, edited or original headline.
- The Word renderer writes a single-column DOCX with named heading styles and native Word bullet lists. The output workspace can extract the document body in order.
- The API passes that Word file to LibreOffice Writer. One persistent LibreOffice profile (`data/.soffice-profile`, next to the artifacts folder) is reused by every conversion, which avoids rebuilding a profile per export; since one profile cannot serve two `soffice` processes, conversions run one at a time through a queue (`createPdfExporter`). Poppler's `pdfinfo` reads the resulting page count when available.
- `GET /api/health` runs `SELECT 1` against the database and reports LibreOffice's version, cached for 60 seconds so polling does not start `soffice` each time. It answers 503 while the database does not respond, for uptime checks.
- The API stores DOCX and PDF as separate artifacts linked to the approved plan hash. If PDF conversion fails, the new Word export is available and the last good PDF is preserved.

### 4.5 Application Chat

| Endpoint                                           | Effect                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/applications/:id/chat`                   | `{messages, checkpoints, activeTurnId?}`. An application with a plan and no checkpoint gets its plan as the `initial` checkpoint                                                                                                                                                                        |
| `POST /api/applications/chat` (SSE)                | First message of a new application: `analyzeJob` → fit → evidence questions; stops at the questions or writes the draft when none                                                                                                                                                                       |
| `POST /api/applications/:id/chat` (SSE)            | One turn, exactly one of: `{text, intent: edit \| question, references?}`, `{command}` (`proceed` also takes `answers`) or `{retry: true}` (repeats the last user message's stored request)                                                                                                             |
| `POST /api/applications/:id/chat/restore`          | Puts a checkpoint's plan back as a new `restore` checkpoint                                                                                                                                                                                                                                             |
| `POST /api/applications/:id/chat/manual-edit`      | Sets one text item (headline, summary or bullet) to the user's text as an `edited` decision, with a `manual` checkpoint                                                                                                                                                                                 |
| `POST /api/applications/:id/chat/undo`             | `{messageId, changeIndexes?}` undoes changes of one message on top of the current plan (`revertPlanChanges`), with an `undo` checkpoint. Items that changed later are kept and named; 409 when nothing could be undone. First-draft changes go back to the Master Profile text and need `changeIndexes` |
| `POST /api/applications/:id/chat/manual-items`     | `{visibility: [{itemId, included}]}` or `{move: {itemId, direction}}`: shows, hides or moves items without the AI, as one `manual` checkpoint                                                                                                                                                           |
| `PATCH /api/applications/:id/fit/focus`            | `{requirementId, focus}` sets the priority of a requirement; the next draft or edit follows it                                                                                                                                                                                                          |
| `GET /api/chat/turns/:turnId/events` (SSE)         | Replays a running (or just ended) turn and follows it to the end; 404 when unknown                                                                                                                                                                                                                      |
| `POST /api/chat/turns/:turnId/stop`                | Stops a turn; a finished one is ignored, and one that has not arrived yet stops as it starts                                                                                                                                                                                                            |
| `GET /api/applications/:id/chat/compare?from=&to=` | `{changes}` between two checkpoints                                                                                                                                                                                                                                                                     |

- **Events** (`ChatTurnEvent`): `status` (stage + pt-BR text, including `budget_warning` emitted at most once per turn when monthly AI spend reaches 80%), `message` (each stored message, the user's first), `done` (application + checkpoints), and `error` only for a failed start that stored nothing. Later failures are stored as an assistant message with an `error` card and change nothing. A `: ping` comment every 15 s keeps a waiting stream open.
- **Errors**: `toUserError` (`apps/api/src/lib/user-error.ts`) turns a failure into a short pt-BR message by error type and HTTP status, never by message text. The original goes to the server log. The `error` card carries an optional `code` and sets `retryable: false` when only the user can fix it (missing or refused key, no balance, or `BUDGET_EXCEEDED` 402, which the UI renders with an "Abrir Configurações" button).
- **Turns outlive requests**: `ChatTurns` (`apps/api/src/services/chat/chat-turns.ts`) owns the running turns and keeps their events in memory, and for ten minutes after they end. Closing the connection only stops listening, so a reload, a page change or a dropped connection loses nothing: the thread names the running turn in `activeTurnId`, and the page replays it from the first event. The client picks the `turnId`, so it can stop or find a first turn whose application does not exist yet. `status` events carry `at`, the time the stage began.
- **Stop & AI context**: only `POST /api/chat/turns/:turnId/stop` (or a server shutdown) aborts a turn. It cancels the provider request in progress, so the next message can be sent right away. The signal reaches the AI client through `requestSignal` (an `AsyncLocalStorage` set around the turn) rather than as a parameter: a turn calls the AI through `ApplicationService` workflows that the REST routes share, and threading a signal through all of them and the `AiClient` methods would change every signature for a value only the chat has. `aiContext` (`services/ai/ai-context.ts`) uses the same `AsyncLocalStorage` pattern to carry `applicationId`, `chatMessageId`, and `onBudgetWarning` to `AiUsageRecorder` and `AiBudgetGuard`. The service checks the signal before storing, and the user's message is marked `interrupted`. Stopping before the first analysis ends creates no application.
- **Declared experience**: `add_evidence` ("Tenho essa experiência") turns what the user says about a requirement into an evidence answer marked `declared`, linked by the question text because requirement ids change with each diagnosis. It follows the same rules as any answer: citable in this application, in the Master Profile only after an explicit click, and no effect on the score until then. New question rounds keep it.
- **Crash recovery**: when a thread is read, a last user message without a reply and without a running turn is marked `interrupted`, so the UI offers to send it again.
- **Consistency**: the plan, its checkpoint and its message are stored in one transaction (`PlanStore.storePlan`). If the stored plan changed while the model was working, the edit or draft fails with a retryable 409 and nothing is overwritten; the check compares the stored plan JSON with the one the model saw, inside that same transaction, which first locks the application row (`SELECT … FOR UPDATE`).
- **Single process (current limitation)**: the turn lock (`ChatService.active`) and the running turns (`ChatTurns`) live in memory. Production runs one API process, so these have no shared store yet; scaling to multiple API processes for a hosted SaaS deployment will require moving that lock to Postgres (an advisory lock or a lock row) or a shared store.
- **Module layout**: `services/chat/chat-service.ts` holds the public API, the turn lock and the dispatch; each command lives in `commands/` (`pipeline` for continue, reassess and questions, `proceed` for answers and declared evidence, `edit`, `question`, `reanalyze`, `generate`) and works on a `ChatTurn` (application, model, stop signal, event stream). `plan-store.ts` stores plans with their checkpoints, `plan-mutations.ts` runs restore, undo and manual edits, `evidence-answers.ts` saves answers and polishes at most 3 at a time, `cards.ts` builds cards, `conversation.ts` builds the history the model reads and `copy.ts` holds the pt-BR text.
- **New job text**: `reanalyze` runs `analyzeJob` and `assessFit` on `jobText` and stores the text, title, company, analysis and diagnosis together at the end, so a failure or a stop changes nothing. The plan stays as it is; without one, new evidence questions follow.
- **Cards**: `job`, `fit`, `questions`, `changes` (diff from `diffPlans`, rejected rewrites, `beforeCheckpointId` for "Desfazer", and the `sources` each rewrite cited), `profile_suggestion`, `documents`, `restore`, `undo`, `edit_suggestion`, `error`. The model sees the last `CHAT_HISTORY_WINDOW` (12) messages, with cards summarized in one line each and every entry cut to 1500 characters. A marker replaces the pasted job posting, so it never reads as the user's own words.
- **Model**: the action bar picks the model and thinking level (ADR-04); every step of the turn runs on that choice.

### 4.6 CV Import

```mermaid
flowchart LR
  File["PDF, DOCX or pasted text"] --> Read["browser: read-cv-file<br/>text only"]
  Read -->|"POST /api/profile/import/draft"| Redact["redactCv<br/>placeholders for personal data"]
  Redact --> AI["importProfile<br/>+ groundImportedProfile"]
  AI --> Draft["ProfileImportDraft<br/>personal data and links restored"]
  Draft --> Review["review in the browser"]
  Review -->|"POST /api/profile/import"| Save["one transaction → FullProfile"]
```

- **Privacy decision**: the file is read in the browser and never uploaded; only its text reaches the API. `redactCv` (shared, pure) runs **on the server**, so no client can skip it. It swaps the name, contacts and every web address for placeholders such as `[EMAIL]` and `[LINK_1]`, and discards documents, street, postal code and birth date. The model can still say which project `[LINK_1]` belongs to without seeing the address. No address found in a CV is ever opened.
- **How the redaction matches**: patterns run on a copy with plain hyphens and digits of the same length (`cv-fold.ts`), so `11 98765–4321` is found and the rest of the text keeps its dashes. Emails go first and over the whole text, since a line break can split them. The other steps go line by line, those of the contact area first, and there a final `sweep` removes what no pattern knew. Every pattern is bounded, so hostile text takes a fraction of a second.
- **Reading files** (`features/profile/import/read/`): each reader is a chunk fetched on demand. `pdfjs-dist` reads PDFs in a worker emitted under `/assets`, which the production CSP allows (`default-src 'self'`). A small reader over `fflate` handles DOCX. The first bytes of the file decide the format. Limits: 10 MB, 20 pages, 30 000 characters, and for DOCX the unpacked size, checked before unpacking.
- **AI step**: `importProfile` runs with the person's default model; `auto` uses Flash with thinking off. The answer repeats most of the CV, so `longAnswer` gives it the larger token and time limits at once. `CvItems` (`cv-source.ts`) finds where each answered item is named and which lines are about it. `groundImportedProfile` looks for each fact there first and in the whole CV after: found only elsewhere marks it, found nowhere drops it or marks it, by the rules of [DOMAIN.md](./DOMAIN.md) §4.12.
- **Endpoints**: neither takes an ID. The draft writes nothing, and its AI call stops when the person cancels or leaves. The save locks the profile row, so two saves at once take turns, and applies the rules of `domain/profile-import.ts` that the review also uses.
- **Screen**: `CvImport.svelte` holds the whole flow and knows no route (`onDone`, `onCancel`, `cancelLabel`), so other screens can embed it. Leaving during a save does not undo it; `onDone` is then not called. `/profile/import` is one of them and the welcome is another; `startMode="paste"` opens it on the text field.

## 5. Frontend Architecture

- **Routing**: custom History-API router (`lib/router.svelte.ts`) with an unsaved-changes guard (`lib/unsaved-guard.svelte.ts`) that blocks navigation away from dirty forms. Each history entry keeps the path it was opened from (`previousPath`), which survives a reload. A `Modal` only asks its owner to close, so it stays open behind the confirmation, which stacks above every dialog.
- **State**: Svelte 5 runes only (`$state`, `$derived`, `$effect`, `$props`, `$bindable`); module-level rune stores in `lib/*.svelte.ts` (app state, theme, toasts, confirm dialogs). No legacy stores.
- **Session**: `Root.svelte` asks `GET /api/session` first and shows the sign-in page or loads the app. A 401 at any time opens the sign-in page, which returns to the same address afterwards. Signing out clears chat drafts from the browser, reloads the page so nothing stays in memory, and signs out the other tabs.
- **Welcome** (`/welcome/:step?`, `WelcomePage.svelte` and `features/welcome/`): hello, how to start, the chosen path (`CvImport` or a name and role) and the end. Each step is an address, so the browser's back button works. `App.svelte` asks `needsWelcome()` the first time Início would open in a visit and shows the loading state until it answers, for 5 seconds at most, so Início never flashes before it, nor shows behind settings opened first. Rules in DOMAIN §4.13.
- **Pages** (`src/pages/`): Login, Home (overview with a quick start that opens the chat), Applications (history), Profile, ApplicationChat (one page for `/applications/new` and `/applications/:id`; a new chat keeps its state when it adopts the created id, and the header displays a per-application estimated cost and call count line fetched silently from `GET /api/applications/:id/usage`), Analytics, and Settings (`SettingsPage.svelte`, rendered as a ChatGPT/Claude-style dialog modal overlaid on the active background route).
- **Features** (`src/features/`): `profile` (section editors, modals, preview, and `writing/`, the "Melhorar com IA" panel that `BulletListEditor` opens when a form passes it the record), `chat` (messages and cards, the action bar with the buttons of the current step, the text field they open and the model picker, and the side panel: **Currículo** with the live preview (or the generated PDF), the latest changes tinted, a jump from a change card to the passages it touched, edits, questions and quick text fixes about a clicked passage; **Vaga** with the job analysis, requirement coverage, a new diagnosis and new questions; **Histórico** with checkpoints to restore), `applications` (history list, status menu, résumé preview), `settings` (modal tabs: **Geral**, **Modelo de IA**, **Uso de IA**, **Ordem das seções**, **Skills de IA**), `admin` (the **Administração** page), `analytics` (metrics derived client-side from application summaries by the pure functions in `packages/shared/src/domain/application-metrics.ts`, in the user's time zone; definitions in DOMAIN §4.11). On phones the side panel opens as a bottom sheet. Typed text that was not sent stays in `localStorage` per application (`draft-store.ts`); the tab title, an optional system notification and a toast tell when a turn ends out of sight (`turn-alerts.ts`, which also maps `BUDGET_EXCEEDED` alerts to a non-retryable action that opens Settings, while `budget_warning` SSE status events raise a toast linking to Settings).
- **Settings modal & AI usage**: Settings is opened from the sidebar profile footer dropdown (`SidebarProfileFooter.svelte`) and keeps the underlying route mounted while `/settings`, `/settings/ai`, `/settings/usage`, `/settings/section-order` (alias `/template`) and `/settings/instruction-skills` switch modal tabs:
  - `GeneralSettings.svelte` (**Geral**): appearance theme, target page length, a way back to the welcome, and environment health checks.
  - `AiSettings.svelte` (**Modelo de IA**): default model/thinking level.
  - `UsageSettings.svelte` (**Uso de IA**): the user's own current-month estimated spend, call/token/failure counts, per-model breakdown, a collapsible "Qualidade das respostas" table (loaded lazily via `GET /api/usage?groupBy=step` with per-step/model retry rate, invalid-JSON rate, and guard rejections), pricing `asOf` note, and progress toward their monthly limit.
  - `SectionOrderSettings.svelte` (**Ordem das seções**): default résumé section order.
  - `InstructionSkillsSettings.svelte` (**Skills de IA**): import a `.md` file or pasted text, inspect warnings, enable/disable and delete (the API also accepts a rename). New applications use the enabled skills (at most 3).
- **Admin page** (`/admin`, `AdminPage.svelte`, only for admins; anyone else sees the overview there): month spend against the app budget, the default limit, invite requests, people with their spend and last access, pending invites and removed people. `features/admin/state/admin-panel.svelte.ts` holds its state and actions.
- **API access** through a typed client in `lib/api/` (types come from `@vitfolio/shared`; `lib/api/usage.ts` also validates usage responses against `UsageSummarySchema` and `ApplicationUsageSummarySchema`); SSE is consumed via `lib/api/sse.ts` for generation progress.
- **Language**: all user-facing copy is pt-BR.
- **Readiness**: `lib/readiness.ts` scores profile completeness (identity, experiences/projects, skills, education) so the UI can tell the user what is missing before they start an application. API-key and optional PDF exporter status come from `/api/settings` and `/api/health` in the Settings modal.

---

## 6. Configuration

| Variable                                    | Default                     | Notes                                                                                                                                         |
| ------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT` / `HOST`                             | `3001` / `127.0.0.1`        | Keep loopback-only, behind a reverse proxy                                                                                                    |
| `ADMIN_EMAIL`                               | —                           | First admin; required until an admin exists                                                                                                   |
| `APP_URL`                                   | `http://localhost:5173`     | Public origin of the app; HTTPS in production                                                                                                 |
| `AUTH_SECRET`                               | —                           | Signs session cookies; required in production                                                                                                 |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | —                           | Optional Google sign-in                                                                                                                       |
| `SMTP_URL` / `EMAIL_FROM`                   | —                           | Sends the codes; required in production                                                                                                       |
| `TRUSTED_PROXIES`                           | —                           | Proxies allowed to report the client IP; required when `APP_URL` is HTTPS                                                                     |
| `DATABASE_URL`                              | local Docker Postgres       | PostgreSQL connection string (`postgres://…`); local Docker Postgres comes from `compose.yaml` (`mise run db:up`)                             |
| `ARTIFACTS_DIR`                             | `./data/artifacts`          | Word and PDF output                                                                                                                           |
| `DEEPSEEK_API_KEY`                          | —                           | DeepSeek API key; never returned                                                                                                              |
| `DEEPSEEK_BASE_URL`                         | `https://api.deepseek.com`  |                                                                                                                                               |
| `DEEPSEEK_DEFAULT_MODEL`                    | `auto`                      | `auto`, `deepseek-flash` or `gpt-6.2-sol`; legacy IDs map to Flash                                                                            |
| `DEEPSEEK_DEFAULT_REASONING`                | `off`                       | `off`, `low`, `high`, `max`; Sol: `medium`, `high`                                                                                            |
| `OPENAI_API_KEY`                            | —                           | OpenAI API key; never returned                                                                                                                |
| `OPENAI_BASE_URL`                           | `https://api.openai.com/v1` |                                                                                                                                               |
| `AI_TIMEOUT_MS`                             | `120000`                    | Per-request timeout of direct steps                                                                                                           |
| `AI_THINKING_TIMEOUT_MS`                    | `360000`                    | Per-request timeout of thinking steps (all OpenAI steps)                                                                                      |
| `AI_MAX_RETRIES`                            | `2` direct / `1` thinking   | App-level transport retries of `rate_limit`, `server`, `network`, and `timeout` failures; `0` turns them off; thinking steps never exceed `1` |
| `AI_MAX_ATTEMPTS`                           | `2`                         | Model calls per step, counting the corrective retry                                                                                           |
| `AI_USAGE_RETENTION_MONTHS`                 | `12`                        | Months to retain `ai_calls` rows before the daily cleanup purges them                                                                         |

`.env` is loaded from the repo root (and by `mise`). `.env` and `data/` are never committed.

---

## 7. Security Considerations

| Concern             | Control                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Network exposure    | Fastify binds to `127.0.0.1`. In production only Caddy is reachable from outside; it adds HTTPS and a content security policy, and serves the web app and `/api` from one origin ([DEPLOYMENT.md](./DEPLOYMENT.md)).                                                                                                                                                                                      |
| Access              | Every route needs a session by default, admin routes an admin, and every record its owner (§3.1). Sign-in needs an invite, with either method (ADR-12).                                                                                                                                                                                                                                                   |
| Cross-site requests | Session cookies are `HttpOnly`, `SameSite=Lax` and, over HTTPS, `Secure`. Requests that change something must also carry the app's own `Origin`. There is no CORS.                                                                                                                                                                                                                                        |
| Guessing codes      | Codes are hashed, expire, and allow 3 attempts. Requests are limited per address and per IP. `X-Forwarded-For` counts only when it comes from `TRUSTED_PROXIES`, so a forged one changes nothing.                                                                                                                                                                                                         |
| Account discovery   | Asking for a code answers the same for invited and uninvited emails, without waiting for the email to be sent. Asking for an invite answers the same for everyone.                                                                                                                                                                                                                                        |
| Public form         | Invite requests are limited per IP and per day, store one row per email, and ignore programs that fill the hidden field. The counts live in memory, so a restart clears them.                                                                                                                                                                                                                             |
| Third-party content | No scraping: job links are never opened and the user pastes the text (§4.1).                                                                                                                                                                                                                                                                                                                              |
| Prompt injection    | Job text and profile fields treated as data (explicit boundary in every prompt); output limited to a schema'd patch; rewrites must be evidence-grounded; the model cannot add data, change dates/employers, or reach contact details. Imported `SKILL.md` text is the user's own preference, sent as `instructionSkills` below every truthfulness rule; it is never executed and cannot bypass the guard. |
| Secret hygiene      | Provider keys come only from environment variables and are never returned; `/api/settings` exposes only whether each one is set. Production settings live in GitHub's secrets.                                                                                                                                                                                                                            |
| Data egress         | Job and résumé text goes only to the API of the chosen model (DeepSeek or OpenAI), without the profile's contact fields. An imported CV goes without the personal data `redactCv` finds (§4.6). Sign-in also reaches the configured SMTP server and, when enabled, Google. Logs, metrics and browser errors can go to Grafana Cloud, without personal content ([OBSERVABILITY.md](./OBSERVABILITY.md)).   |

---

## 8. Testing & Quality Gates

- **API** (`apps/api/src/__tests__`, Vitest, requires Docker): runs against PostgreSQL via Testcontainers (`@testcontainers/postgresql` with `postgres:18-alpine`, matching `compose.yaml`). Vitest `globalSetup` starts one container per run and applies the migrations once to a template database (`vitfolio_template`); each test clones an isolated database from that template and drops it on cleanup. Suites are grouped by layer: `routes/` (access, isolation between users, sign-in, admin, route, usage and chat tests with fake `ai` / `pdfExporter`), `services/` (workflows, documents, tracking, `ai-usage-recorder`), `ai/` (the AI client split by area: `ai-service`, `ai-context`, `ai-usage`, `budget-guard`, `transport-retry`, `provider-requests`, `model-json`, `job-requirements`, `tailoring-prompts`, `payload-order`, `timeline-evidence`, plus guard, patcher and fake AI), `db/` (database setup, transactions/locks, repositories including `ai-usage-repository`) and `lib/`. `test-helpers.ts` and `fixtures.ts` stay at the root.
- **Shared** (`packages/shared/src/__tests__`, Vitest): schemas, response bodies, AI pricing/usage contracts, and pure domain helpers.
- **Skills**: synthetic `SKILL.md` fixtures in `apps/api/src/__tests__/fixtures/instruction-skills/` (valid, malformed frontmatter, over the size limit, with tools and scripts) are imported through the API in `routes/instruction-skill-fixtures.test.ts`. Real user skills are never committed.
- **Web** (`apps/web/src/__tests__`, Vitest): state, diffing, usage API/formatting, budget alerts, analytics and UI logic.
- **Landing page** (`apps/landing/src/__tests__`, Vitest): the finished HTML, the invite form, the job switch, and that the example résumés say only what the example profile says.
- **Gate**: `npm run check` = ESLint 9 + Prettier + `tsc`/`svelte-check` + all tests. Rebuild `@vitfolio/shared` (`npm run build:shared`) before running workspace-scoped checks after changing it. `npm run dev` and `dev:fake` also run `tsc --watch` on shared, so its `dist/` stays current while the API and web dev servers run.

When changing AI behavior, add a regression test for the **guard or patcher** (deterministic) rather than depending on live model output.

---

## 9. Extension Points & Known Limits

- **New LLM provider**: for an OpenAI-compatible API, add a `ProviderAdapter` in `provider-adapters.ts`; otherwise implement `AiClient`. Either way, reuse `projectProfile`, `applyPlanPatch` and `evaluateRequirements` unchanged to keep the truthfulness guarantees.
- **Word layout**: update the renderer styles in `services/documents/docx.ts`.
- **New resume section**: add a key in `domain/resume-sections.ts`, a label, a template block, and builder support.
- **Hosted service**: people, sessions and ownership are in place (§3.1). Still missing is turn locking across processes; until then, run a single API process.
- **Limits**: one current Word file and one last successful PDF per application; page-fit is controlled by exclusions and one automatic density step (Normal, then Compacto when the PDF passes one page), not a full layout search; the grounding guard is lexical (exact numbers, known-term matching), so paraphrases that add unlisted facts in prose are mitigated by prompts and human review, not by code.
