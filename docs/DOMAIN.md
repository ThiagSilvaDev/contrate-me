# Vitfolio — Domain Model & Business Rules

This document describes **what the system means**: the vocabulary, the entities, the lifecycle of a job application, and the invariants that must hold. For **how** it is built (components, deployment, security boundaries) see [ARCHITECTURE.md](./ARCHITECTURE.md).

The source of truth for every contract below is `packages/shared/src/` (Zod schemas + pure domain helpers). If this document and the schemas disagree, the schemas win — update this file.

---

## 1. Ubiquitous Language

| Term                           | Meaning                                                                                                                                                                                                                       |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Master Profile**             | The single, structured source of truth about the candidate (identity, summary, experiences, projects, education, skills, certifications, languages). Each user has exactly one.                                               |
| **Record**                     | An experience or project in the Master Profile. Owns an ordered list of bullets.                                                                                                                                              |
| **Bullet**                     | One achievement/responsibility sentence belonging to a record. The smallest unit the AI may rewrite.                                                                                                                          |
| **Skill Category**             | A named group of skills (e.g. "Backend"). The AI may filter or reorder skills inside a category, never add to it.                                                                                                             |
| **CV Import**                  | Filling the Master Profile from a CV the person already has. The AI organizes the text into a draft, the person reviews it, and only what they keep is added.                                                                 |
| **Job Posting / Raw Job Text** | The vacancy text, pasted by the user (40–20 000 chars).                                                                                                                                                                       |
| **Job Analysis**               | Structured extraction of a posting: title, company, location, seniority, summary, must-have and nice-to-have requirements, eligibility conditions, keywords, technologies, responsibilities.                                  |
| **Requirement**                | A single, atomic must-have (`required`, weight 3) or nice-to-have (`preferred`, weight 1) item from the analysis (`{ text, minYears? }`), given a stable id `requirement-N`.                                                  |
| **Eligibility condition**      | A knock-out condition of the posting (CNH, language level, mandatory degree, location, work authorization, travel, work model, schedule). Shown for the user to confirm; never scored or tailored.                            |
| **Tailoring Plan**             | The reviewable proposal: per-item inclusion toggles, per-bullet rewrites with a decision, skill selections, requirement assessments and match score.                                                                          |
| **Proposal**                   | One rewritable text in the plan (headline, summary or bullet): `original`, `proposed`, `finalText`, `decision`, `included`, `reason`, `evidenceIds?`.                                                                         |
| **Decision**                   | `approved` (use AI text), `edited` (user changed it), `original` (revert to profile text).                                                                                                                                    |
| **Evidence**                   | A Master Profile id (profile, record, bullet, education, certification, language, skill category) cited to justify a claim.                                                                                                   |
| **Bullet suggestion**          | A rewrite or a new bullet that "Melhorar com IA" offers inside an experience or project editor. It is never stored: the user takes it into the draft or discards it.                                                          |
| **Assessment**                 | AI verdict for a requirement: `supported`, `partial`, `missing`, with cited evidence.                                                                                                                                         |
| **Match Score**                | 0–100, **computed by the app** from assessments — never produced by the model.                                                                                                                                                |
| **Chat edit**                  | A change asked in the chat (`chatEdit` step) that patches the existing plan and adds a checkpoint.                                                                                                                            |
| **Tailored Resume Data**       | The materialized, final content derived from the profile + approved plan. Input to the DOCX renderer.                                                                                                                         |
| **Template**                   | The single-column Word layout with a configurable section order and density.                                                                                                                                                  |
| **Density Preset**             | `normal` or `compact`: typographic presets (margins, font size, spacing) used to fit the resume on fewer pages.                                                                                                               |
| **Section Order**              | Ordered list of resume sections; default is global (settings), overridable per plan.                                                                                                                                          |
| **Artifact**                   | The generated PDF stored on disk at `data/artifacts/<application-id>.pdf`.                                                                                                                                                    |
| **Instruction Skill**          | A writing preference imported from a `SKILL.md` file ("Skills de IA" in the UI). It shapes tone, emphasis and format only; unrelated to résumé skills or Skill Categories.                                                    |
| **AI Call**                    | Metadata recorded for one provider HTTP request (step, model, attempt, transport attempt, outcome, token counts, retry/rejection reasons, estimated cost in micro-dollars). Never stores prompt, résumé, job, or answer text. |
| **Monthly AI Budget**          | Optional monthly spend cap in USD for the whole app (`monthlyBudgetUsd`), set by an admin and evaluated against estimated spend in the current UTC calendar month. Warns at 80% and blocks new calls at 100%.                 |
| **User Limit**                 | Monthly AI spend cap in USD of one user: the default (`defaultUserLimitUsd`), an amount of their own, or none. Behaves like the Monthly AI Budget.                                                                            |
| **User**                       | Someone who signed in at least once. Owns one Master Profile and everything made from it.                                                                                                                                     |
| **Job Source**                 | Optional label for where the user found the job (§4.11).                                                                                                                                                                      |
| **Invite**                     | Permission for one email to sign in, with a role and a limit. It is `pending` until the first sign-in, then `active`, or `removed`. Cancelling a pending one deletes it.                                                      |
| **Admin / Member**             | The two roles. An admin also manages invites, limits and the app budget.                                                                                                                                                      |

---

## 2. Entities

### 2.1 Master Profile (persisted relationally)

```mermaid
classDiagram
    Profile "1" --> "*" Experience
    Experience "1" --> "*" ExperienceBullet
    Profile "1" --> "*" Project
    Project "1" --> "*" ProjectBullet
    Profile "1" --> "*" Education
    Profile "1" --> "*" SkillCategory
    Profile "1" --> "*" Certification
    Profile "1" --> "*" Language
    class Profile {
      fullName required
      headline
      email
      phone
      location
      linkedinUrl
      githubUrl
      portfolioUrl
      summary max 3000
    }
    class Experience {
      company required
      role required
      location
      startDate required
      endDate
      isCurrent
      sortOrder
    }
    class ExperienceBullet {
      content required, max 800
      sortOrder
    }
    class Project {
      name required
      roleOrContext
      url
      repoUrl
      techStack list
      startDate
      endDate
      isCurrent
      sortOrder
    }
    class ProjectBullet {
      content required, max 800
      sortOrder
    }
    class Education {
      institution required
      degree required
      fieldOfStudy
      startDate
      endDate
      sortOrder
    }
    class SkillCategory {
      name required
      skills list, max 80 chars each
    }
    class Certification {
      name required
      issuer
      issueDate
      url
    }
    class Language {
      name required
      proficiency required
    }
```

Fields marked _required_ must be non-empty. All ids are opaque strings; **every AI-proposed change must reference one of these ids**.

Rules:

- Dates are free-form short strings (≤ 40 chars) formatted by `formatPeriod(start, end, { isCurrent })`; `isCurrent` overrides `endDate`.
- Ordering inside a collection is controlled by `sortOrder`.
- Skill categories without skills are dropped from AI input and from rendered output.
- Each user has one profile, created empty the first time it is needed. It never holds sample text, and documents cannot be generated until it has a name.

### 2.2 Application (aggregate root of the tailoring workflow)

An **Application** is one attempt to apply to one job. It aggregates, as JSON columns, the artifacts of each pipeline stage:

| Field                                                   | Produced by                                | Type                  |
| ------------------------------------------------------- | ------------------------------------------ | --------------------- |
| `rawJobText`, `jobUrl` (legacy, read-only)              | user                                       | text                  |
| `jobAnalysisJson`                                       | `analyzeJob`                               | `JobAnalysis`         |
| `fitAssessmentJson`                                     | `assessFit`, user focus                    | `FitAssessment`       |
| `evidenceQuestionsJson`                                 | `askEvidenceQuestions`, user answers       | `EvidenceQuestionSet` |
| `tailoringPlanJson`                                     | `proposeTailoring`, user edits, `chatEdit` | `TailoringPlan`       |
| `tailoredDataJson`                                      | `buildResumeDataFromPlan`                  | `TailoredResumeData`  |
| `docxPath`, `pdfPath`, `pageCount`                      | Document export                            | disk / ints / text    |
| `modelUsed`, `reasoningUsed`, `densityPreset`, `status` | workflow                                   | enums                 |
| `instructionSkillsJson`                                 | `createApplication` (snapshot, see §2.4)   | `[{id, name, body}]`  |
| `source`                                                | user, optional (§4.11)                     | enum / null           |
| `submittedAt` … `outcomeAt` (`tracking`)                | user, after the résumé is ready (§3.1)     | dates / enum / null   |

### 2.3 Tailoring Plan

```text
TailoringPlan
├─ matchScore (0–100, app-computed)
├─ requirementAssessments[] { text, priority, status, evidenceIds }
├─ strengths[], gaps[]            ← derived from assessments
├─ strategySummary, reasoningContent
├─ headline?                      { included: true, original, proposed, finalText, decision, reason }
├─ summary                        { included, original, proposed, finalText, decision, reason }
├─ experiences[]  { id, company, role, period, included, reason, bullets[Proposal] }
├─ projects[]     { id, name, techStack, period, included, reason, bullets[Proposal] }
├─ skillCategories[] { id, name, originalSkills, proposedSkills, finalSkills?, included }
├─ selectedEducationIds[], selectedCertificationIds[], selectedLanguageIds[]
├─ sectionOrder?                  ← overrides the global default
└─ resumeEdits?                   ← per-application edits of profile facts (role, dates, contact…)

Plans stored before the chat may hold a `refinementHistory` list; parsing drops it.
```

#### Text resolution (`resolveProposalText`)

The text that ends up in the resume for any Proposal is, in order:

1. `decision === 'original'` → `original`
2. otherwise the first non-empty of `finalText` → `proposed` → `original`

The headline resolves the same way through `planHeadline`, which also covers plans stored before the headline proposal: without a `headline` item the résumé prints the profile headline, or the legacy per-application edit in `resumeEdits.basics.headline` as an edited decision. `withPlanHeadline` fills the item in and drops that legacy edit; the review and `chatEdit` apply it, so the headline has a single source.

Skills resolve through `resolveSkillSelection`: `finalSkills` ▸ `proposedSkills` (if non-empty) ▸ `originalSkills` ▸ profile skills.

#### Initial (base) plan

Before the AI speaks, `basePlan(profile)` yields a plan where **everything is included, every text is its original with `decision: 'approved'`, and all education/certifications/languages are selected**. The AI only ever _patches_ this base — omitted items stay as they are.

### 2.4 Instruction Skill (persisted in `instruction_skills`)

A user-owned writing preference, imported from the same `SKILL.md` files people already use with chatbots. It is plain text for the model: nothing in it is executed.

```text
InstructionSkill
├─ id, name, description
├─ body            ← Markdown after the frontmatter, stored intact
├─ enabled         ← enabled skills are pre-selected for new applications
├─ warnings[]      { code, message }  (stored in warnings_json)
└─ createdAt, updatedAt
```

- **Parsing** (`parseInstructionSkillMarkdown`, pure, shared by web preview and API): only flat `key: value` frontmatter is read (plus quoted values and `|`/`>` blocks), with no YAML dependency. `name` falls back to the file name (except the generic `SKILL.md`), then to the first `# heading`; with none of them the import fails.
- **Rejected imports**: content over the limit, a frontmatter that opens with `---` and never closes, an empty body, or no name.
- **Warnings never block** an import; the body is kept as written. Codes: `tools` (`allowed-tools`/`tools` in the frontmatter), `bundled-files` (mentions `scripts/`, `references/`, `assets/`), `code-blocks` (shell or Python blocks), `relative-links`, `name-truncated`, `description-truncated`. They tell the user that tools, scripts and attached files are not available here.
- **Limits** (`packages/shared/src/domain/constants.ts`): content ≤ 10 000 chars (`MAX_INSTRUCTION_SKILL_CONTENT_LENGTH`), name ≤ 80 and description ≤ 300 (longer values are truncated with a warning), at most 30 saved skills and 3 per application.
- **Snapshot**: when an application is created, the chosen skills are copied into `applications.instruction_skills_json` as `[{id, name, body}]`. Editing, disabling or deleting a skill later never changes an existing application; the skills of an application cannot be changed after creation. The review shows their names (`ApplicationDetail.appliedInstructionSkills: [{id, name}]`, without the body).

### 2.5 AI Call & Usage Summary (persisted in `ai_calls`)

Every provider HTTP request — accepted, retried, failed, or aborted — is recorded as an `AiCallRecord` (`packages/shared/src/schemas/ai-usage.ts`):

```text
AiCallRecord
├─ id, createdAt, applicationId?, chatMessageId?
├─ step, provider, model, reasoning
├─ attempt (1..N corrective) · transportAttempt (1..N HTTP retry)
├─ outcome ('accepted' | 'retried' | 'failed' | 'aborted')
├─ errorKind?, httpStatus?, durationMs
├─ promptTokens?, cachedTokens?, cacheMissTokens?, completionTokens?, reasoningTokens?
├─ retryReason?, schemaIssues?, rejections? { evidence, number, term, length }
└─ estCostMicros?  ← estimated integer micro-dollars (1 USD = 1,000,000 micros)
```

- **Cost estimation (`estimateCostMicros` in `packages/shared/src/domain/ai-pricing.ts`)**: derives `estCostMicros` from `MODEL_PRICING` (each model records an `asOf` reference date exposed on usage summaries as `pricingAsOf`). Returns `null` when the provider reports no token usage at all. Uncached input uses `cacheMissTokens` when reported (DeepSeek) or `max(0, promptTokens - cachedTokens)` (OpenAI); billed output uses `max(completionTokens, reasoningTokens)` so thinking tokens already counted inside `completionTokens` are never double-counted or dropped. All displayed spend figures are estimates.
- **Retention & independence**: `ai_calls` intentionally has no foreign key to `applications`, so spend history survives deleting an application and initial `analyzeJob` calls can be recorded before the application row exists. It has no user either once that person's data is deleted. Rows older than the configured retention window (`AI_USAGE_RETENTION_MONTHS`, default 12 calendar months) are purged at startup and once a day, whole months at a time. `ai_calls` is excluded from the temporary Master Profile backup/restore (`ProfileBackup`).
- **Usage summaries**: `UsageSummary` (`GET /api/usage`) aggregates calls, failures, aborts, retries, tokens, and estimated spend over an optional ISO date/timestamp range grouped by `model`, `step`, `application`, or `day`; when `groupBy` is `step`, it also includes per-`(step, model)` quality metrics (`UsageQualityRow`: `retryRate`, `invalidJsonRate`, and summed evidence-guard `rejections`). `ApplicationUsageSummary` (`GET /api/applications/:id/usage`) returns one application's totals and per-model breakdown.

---

## 3. Application Lifecycle

```mermaid
stateDiagram-v2
    [*] --> analyzed: POST /applications<br/>(analyzeJob)
    analyzed --> reviewing: chat turn (first draft)
    reviewing --> reviewing: chat edit, manual edit,<br/>undo or restore
    reviewing --> generated: chat generates ✓
    reviewing --> failed: chat generates ✗
    generated --> generated: chat generates ✓
    failed --> generated: chat generates ✓
    failed --> failed: chat generates ✗
```

`draft` exists in `ApplicationStatus` but is not entered by the current flow (applications are created directly as `analyzed`).

Preconditions enforced by `ApplicationService`:

| Operation           | Requires                                                                                   | Error     |
| ------------------- | ------------------------------------------------------------------------------------------ | --------- |
| Create              | `rawJobText` ≥ 40 chars, without counting links                                            | 400       |
| Replace job text    | Text ≥ 40 chars                                                                            | 400       |
| Evidence questions  | Job analysis **and** a stored diagnosis                                                    | 400       |
| Answer / add answer | A stored question with that id; for add, an existing experience, project or skill category | 404       |
| Propose             | Job analysis present                                                                       | 400       |
| Chat edit           | Job analysis **and** an existing plan                                                      | 400       |
| Generate            | Approved plan for an existing application                                                  | 400 / 500 |
| Download DOCX / PDF | `docxPath` / `pdfPath` present                                                             | 404       |

Model selection: when an application is **created**, it takes the global default (DB setting ▸ `DEEPSEEK_DEFAULT_MODEL` / `DEEPSEEK_DEFAULT_REASONING` ▸ `auto`) for any of `model` and `reasoning` the request omits. Afterwards every AI step uses the request's `model` and `reasoning` if given, otherwise the application's own `modelUsed` and `reasoningUsed`; changing the global default never alters existing applications. The discontinued IDs `deepseek-chat` and `deepseek-reasoner` are still accepted and mean Flash with reasoning `off` and `high`.

Density on generate: a request `densityPreset` wins. Otherwise the résumé is rendered in `normal` and, when the PDF has more than one page, rendered again in `compact`, whatever its page count then. Without a PDF page count (export failed or unknown), `estimateResumePages` decides. Each generation decides again, so a shorter résumé returns to `normal`.

Section order precedence: `plan.sectionOrder` ▸ global default (settings) ▸ `DEFAULT_RESUME_SECTION_ORDER`. `normalizeSectionOrder` drops unknown/duplicate keys and appends missing ones, so an order is always a full permutation.

### 3.1 After the résumé is ready (tracking)

What happens outside the app is registered by the user, apart from `status`. `applicationStage` reads both: an outcome wins, then the latest step, then the `status`.

```mermaid
stateDiagram-v2
    [*] --> ready: status generated
    ready --> submitted
    submitted --> responded
    responded --> interview
    interview --> offer
    offer --> accepted
    submitted --> rejected
    submitted --> no_response
    ready --> withdrawn
    submitted --> withdrawn
    accepted --> [*]
    rejected --> [*]
    no_response --> [*]
    withdrawn --> [*]
```

- **Steps** (`submittedAt`, `respondedAt`, `interviewAt`, `offerAt`) hold the moment each one was registered. Moving to a step fills the earlier ones, clears the later ones and reopens a closed application. The first submission needs a generated résumé.
- **Outcomes** (`outcome`, `outcomeAt`) close the application and keep its steps. `accepted` also fills the offer. `withdrawn` needs nothing before it, so a job the user gave up on leaves the next actions without being deleted. The others need the submission.
- **`interviewDate`** is when the interview takes place, which `interviewAt` does not say. It may be unknown, ahead or in the past, and is replaced each time the interview is registered.
- **`followedUpAt`** is the last time the user asked the company for news. **`remindAt`** is a day chosen by the user before which the application is not among the next actions; any new step clears it.
- Every change can be taken back: `PUT …/tracking` stores what the application had before it.
- None of it changes `updatedAt`, which says how long a résumé has been waiting.

---

## 4. Business Rules & Invariants

### 4.1 Truthfulness (the central invariant)

A resume line may only assert what the Master Profile already supports.

1. **No translation.** The candidate's original language and technical names are preserved. (The job analysis uses the vacancy's language.)
2. **Id-bound proposals.** Rewrites address existing bullet/record/category ids. Unknown ids are ignored.
3. **Cited evidence required.** A rewritten text is accepted only if `evidenceIds` is non-empty and every id exists in the profile. Bullets may cite only their own record (record id + its bullets); the summary and the headline may cite any profile entity and the computed timeline evidence. The accepted ids stay on the item as `evidenceIds`, replaced by each new rewrite, and the chat shows them as the sources of a change. They are not sent back to the model and never make a generated document stale (`planHash`).
4. **Numbers are copied, not invented.** Every numeric token in a proposal (`\d+(?:[.,]\d+)*\s*%?`, with spaces removed so "40 %" equals "40%") must appear in the cited evidence.
5. **No imported vocabulary.** If a proposal contains a _known term_ (job keyword, job technology, profile skill, project tech) that is not present in the cited evidence, it is rejected. The job analysis lists every technology the posting names in `technologies`, without the 5–15 limit of `keywords`, so the guard covers them all. An equivalent spelling from the curated alias table (`JS`/`JavaScript`, `K8s`/`Kubernetes`) counts as present, and an equivalent of a known term is itself a known term; common-word spellings such as `Go` never count as evidence (see ARCHITECTURE §4.3).
6. **Skills are a subset.** `proposedSkills` is matched (case/accent-insensitive via `normalizeLookupKey`) against the category's own skills; anything else is discarded. An explicitly empty list clears the category's skills; use `included: false` to hide a category.
7. **Rejection is safe and reported.** A rejected rewrite leaves the current text untouched (visibility toggles in the same patch still apply). The user never receives text that failed the guard. The guard reports each rejection (item id and reason); proposals and chat edits retry once with that list, and a chat edit that still kept some rewrites out lists them in its change card.
8. **Education, certifications and languages are never rewritten** — only selected/deselected. The initial proposal never changes these selections; only a chat edit (or the user) may.
9. **Evidence questions never write the profile.** An **Evidence Question** (`EvidenceQuestion`: `id`, optional `requirementId`, `recordId`, `bulletId`, pt-BR `question` and `why`, the user's `answer`, `addedAt`) asks the candidate for facts that could prove a partial or missing requirement or give scope to a relevant bullet. Questions must be neutral: they never suggest an answer or presume a skill. Only questions with valid ids survive (at most 8, must-have gaps first, then highlighted requirements). The user's edited text enters the Master Profile only through "Adicionar ao perfil" (a new bullet appended to an experience or project, or a skill appended to an existing category, deduplicated). Adding it never reruns the diagnosis or the proposal; the user reassesses when ready. Regenerated questions keep the id and the answer of the same question; a new question never takes an id used before.
10. **Bullet suggestions use only what the person told.** "Melhorar com IA" may use the record in the editor, the notes and the answers typed there, and nothing else. A suggestion is refused when it has something those sources do not state: a quantity, a tool or a blank such as "X%" or "NN clientes"; or when it does not fit in a bullet. Quantities are compared by value and kind, in digits or words: "vinte" is 20 and "um ano" is 12 months, but "10 mil" is not 10, "R$ 10 mil" is not "US$ 10 mil" nor 10 mil clientes, and "Windows 11", "9º ano" and "desde 2019" count nothing. An implied one ("dobrou", "metade", "centenas") needs a source that says so, and a figure that only follows from others ("10% acima da meta" from "110%") is refused. The period of the record supports its dates, its years and its own length in whole months or years, never an amount; the last month may be counted or not, and a current job lasts until today. The tools are the known terms of the profile plus a curated list of names across professions (`KNOWN_TOOLS`), because the profile of a new user is empty. The user never sees a refused suggestion, and a reason or a question with the same problem is left out. The questions are neutral, optional and at most 3, and their text never counts as a source, only the answers do. Taking a suggestion changes the draft of the editor; the profile changes only when the user saves it. Closing the editor asks first when that would lose a change or text typed for the AI.

### 4.2 Scoring

Computed by `evaluateRequirements`, not by the LLM:

```text
weight   = required ? 3 : 1
points   = weight × (supported 1 | partial 0.5 | missing 0)
matchScore = round(100 × Σpoints / Σweight)        (0 if there are no requirements)
```

- An assessment counts only if it cites at least one **existing** evidence id; otherwise it is downgraded to `missing`.
- Unassessed requirements are `missing`.
- Self-declared evidence proves a requirement only partially: when every cited id is the profile itself (headline and summary) or a skill category, a `supported` assessment is capped at `partial`. Its note is kept, because its evidence still stands.
- Minimum years: when a requirement has `minYears` and the assessment cites computed timeline items (`timeline-total`, `timeline-<term>`), a `supported` status whose highest cited years fall below `minYears` is capped at `partial`. Only cited timeline items count: the app never infers years the model did not cite, and it never upgrades a status. Evidence and note are kept.
- Time requirements ("5+ anos com …") are assessed with a `timeline` computed in code (`apps/api/src/services/ai/timeline.ts`): the reference date, each experience's and project's duration in months, and total professional experience with overlapping periods counted once. Free-text dates are parsed tolerantly ("2023", "Mar 2023", "03/2023", "2023-03"); a year without a month counts as mid-year and is flagged `approximate`. The timeline is not evidence a rewrite may cite.
- If the job has no assessable requirements the score is **not shown** (`planMatchScore` returns `null`). The score is also stored in `applications.match_score` so the history list doesn't parse every plan.
- Tiers (`matchTier`): `high` ≥ 80, `good` ≥ 60, otherwise `partial`. UI labels and colors for tiers and statuses live in one module, `apps/web/src/features/applications/presentation.ts`.
- `strengths` = supported requirements. `gaps` = non-supported ones, phrased "Evidência parcial de …" / "Sem evidência no perfil de …".
- Requirements are de-duplicated by `normalizeLookupKey`; required items win over duplicates in the preferred list.

### 4.3 What is _not_ a requirement

Eligibility conditions — **driver's license, required language level, mandatory degree or registration, location/relocation, work authorization, travel availability, work model (remote/hybrid/on-site) and schedule** — are extracted into the analysis's `eligibility` list. The user confirms them in "Condições da vaga"; they never become requirements, so they never lower the match score and never steer tailoring. Salary and benefits are neither.

As a safety net, `filterResumeGaps` / `splitJobConditions` also catch **schedule/shift availability, salary/compensation expectations, and remote/hybrid/on-site arrangement** by regex: at analysis time such items move from the requirements to `eligibility`, and they are dropped again when building the requirement list (which also covers analyses stored before `eligibility` existed).

### 4.4 Review semantics

- `included: false` removes an experience, project, bullet or skill category from the output; `summary.included: false` renders no summary.
- Excluding items is the only mechanism to shorten the resume besides density presets.
- The proposal aims at a configured length (`targetPages`: 1, 2 — the default — or none). The AI receives `resumeSize`: the words of the summary and included bullets, the included bullet count and, with a target, a word budget estimated by `resumeWordBudget` (calibrated on generated Word exports and adjusted for the compact density). Above the budget it hides the least relevant items; below it, it does not hide relevant items just to shorten. Chat edits receive the same size data for instructions such as "caber em uma página". The real page count comes only from the generated PDF.
- The summary section cannot be dropped by the AI; the user can toggle it.
- The headline (the line under the name) is always printed. The AI may propose one of at most `MAX_AI_HEADLINE_LENGTH` (120) characters: a target-role title grounded in roles the profile shows, optionally followed by 2–4 evidence-backed technologies the job asks for. Longer proposals are rejected (`reason: 'length'`) and the current headline is kept. The user accepts, rejects or edits it in the review like the summary.
- A chat edit never changes the diagnosis or the match score: rewording the resume does not change what the profile proves. The diagnosis is sent as read-only context, with the focus the user chose per requirement. To change the diagnosis, the user runs the assessment again.
- A chat edit that changes nothing leaves the plan as it is and adds no checkpoint.
- The AI may reorder the bullets of a record by relevance (`bulletOrder`); bullets it leaves out keep their relative order after the listed ones. Experiences and projects are never reordered.
- A chat edit grounds rewrites in the profile with this application's `resumeEdits` applied (role, company, dates, contact…), so it states the same facts as the rest of the résumé.
- The review warns when the Master Profile changed after the proposal (`planProfileDrift`: changed texts, including the headline and summary, added and removed records, bullets and skill categories). The plan keeps the texts it was proposed from, so those changes reach the résumé only through a new proposal.
- The review shows a deterministic writing lint (`lintPlan`, `packages/shared/src/domain/writing-lint.ts`; no model call) next to each item and as a count in the action bar. It checks the resolved text of the headline, the included summary and the included bullets of included records: `BANNED_PHRASES` clichés (whole phrase, accent- and case-insensitive), bullets above 30 words or 220 characters or below 6 words, bullets that open with a pronoun or "Responsável"/"Responsible", an opening word repeated across bullets of the same record, first person in the headline or summary, and a summary word repeated 3+ times. Warnings are hints only: they never block saving or generation.
- The AI never overrides user decisions implicitly: on a chat edit, the current plan (including user edits) is sent back and the model must return only the fields that change.

### 4.5 Generation

`buildResumeDataFromPlan` (pure, deterministic):

- Includes only `included` experiences/projects whose ids still exist in the profile (stale plan entries are dropped).
- Bullets: `included` and non-empty after `resolveProposalText`.
- Immutable facts (company, role, dates, location, contact data, URLs) always come **from the database**, never from the plan.
- Education/certification/language come from the profile filtered by the selected ids.
- Skill categories with no remaining skills are omitted.

The materialized content includes edits made for this application. A successful Word export sets `generated`. Both formats record the saved revision they were built from. A PDF conversion failure keeps any previous PDF available and publishes the new Word file.

### 4.6 Job ingestion

- Pasted text is the only input.
- One limit applies everywhere: `MAX_JOB_TEXT_LENGTH` (20 000 chars). Pasted text above it is rejected by validation, and the AI never sees more.
- Job text is always pasted by the user. The system never opens job links: a link alone, or with only the few words a phone shares along with it, is rejected with a request to paste the text. `jobTextError` in the shared package decides it for the web, which says it next to the field before sending, and for the API.
- The user can replace the job text later (`reanalyze` in the chat). The analysis and the diagnosis are redone, keeping the focus of unchanged requirements; the tailoring plan is not changed.

### 4.7 Settings

- Two levels: **preferences** belong to each user (`defaultModel`, `defaultReasoning`, `defaultSectionOrder`, `targetPages`; an unset one follows the app default) and **app settings** belong to the admins (`monthlyBudgetUsd`, `defaultUserLimitUsd`).
- `defaultModel` ∈ {`auto`, `deepseek-flash`, `gpt-6.2-sol`} (stored `deepseek-v4-pro` values migrate to Flash). `auto` picks the model per step (`AUTO_STEP_MODELS`), needs both keys and has no thinking level. `defaultReasoning` ∈ {`off`, `low`, `high`, `max`} for Flash and {`medium`, `high`} for Sol; a level the model does not offer becomes the next one up, or its highest.
- Each provider (DeepSeek, OpenAI) has its own environment key, and a model only runs when its provider's key is configured on the server. Users see only whether each provider is configured; keys are never returned or stored in the database.
- `defaultSectionOrder` applies to future generations unless a plan overrides it.
- `welcomeSeenAt` and `firstStepsDismissedAt` are facts about the user, not preferences (§4.13). They can only be recorded, never cleared, and saving a preference leaves them as they are.
- `monthlyBudgetUsd` (the whole app) and `defaultUserLimitUsd` (each user without a limit of their own) are positive USD caps up to `10 000`, or `null` for no limit. A change counts from the next AI request on.

### 4.8 Instruction skills

- **Skills never authorize facts.** A skill may change only tone, emphasis and format. It ranks below every truthfulness rule of §4.1 and never authorizes facts, numbers, terms or ids outside the Master Profile, nor a different JSON shape. The prompt says so (`instructionSkills` rule in `writingRules`), but the guarantee is deterministic: every rewrite still passes the evidence guard and the plan patcher, so an invented number or unknown id is dropped even when the model obeys the skill. Known limit: the term guard knows only job and profile terms, so a technology that neither the job nor the profile names is held back by the prompt alone.
- **Selection at creation** (`instructionSkillIds` on `POST /api/applications`): absent → the enabled skills, in import order, capped at 3; `[]` → none; an unknown id or more than 3 ids → 400 before any AI call.
- **Where skills are used**: only the proposal (`proposeTailoring`, `proposeFromFit`) and chat edits (`chatEdit`) receive them, as `instructionSkills: [{name, body}]`. Job analysis and fit assessment never see them, so skills cannot change the diagnosis or the match score.
- **Precedence**: what the user asks in the chat wins over a skill.
- Out of scope: running scripts or tools, importing folders, a marketplace, versioning, automatic skill selection, and changing the skills of an existing application.

### 4.9 AI usage monitoring & monthly budget

- **No content stored**: `ai_calls` records only operational metadata, token counts, retry/rejection diagnostics, and estimated cost. Prompt, résumé, job, and answer text are never written to usage records.
- **Recording never fails a step**: an insert error is only logged as a warning. The next budget check waits for the inserts still pending, and so does a graceful shutdown.
- **Retry accounting**: each HTTP attempt to a provider is recorded separately (`attempt` for corrective/improvement retries; `transportAttempt` for app-level transport retries of `rate_limit`, `server`, `network`, or `timeout` errors).
- **Requests without an answer**: a provider may charge for a request that was stopped or timed out, but does not say how much. Its cost is estimated from the length of the prompt and the time it ran.
- **Two caps**: the user's own monthly limit and the app-wide budget. Both work the same way, and the first one reached blocks. A user's limit is the default, an amount of their own, or none. Spend counts toward the user even after the application is deleted.
- **Monthly caps**: checked before each provider request against the current UTC calendar month's summed `estCostMicros` (of that user, or of everyone; without a cap, `ai_calls` is not queried). At ≥ 80% of the cap, a warning is emitted at most once per chat turn (`budget_warning`). At ≥ 100%, new requests are rejected with HTTP 402 `BUDGET_EXCEEDED` (`retryable: false`) until an admin raises or removes the cap, or the next UTC month starts.
- **How far a cap can be passed**: a request's cost is known only when it ends, so the ones already running are not counted. Each person has at most 3 AI steps running at a time, and the others wait in line. A prompt over 200 000 characters is refused before it is sent (`PROMPT_TOO_LARGE`).

### 4.10 Access and ownership

- **Invite-only**: an email can sign in, by Google or by code, only while it has an invite that was not removed. The admin's invite goes out by email; if that fails the invite still stands, and the admin can copy the text or send it again. Neither method can create an account otherwise. Someone uninvited who asks for a code gets the same answer as anyone, but no email.
- **Codes**: 6 digits, valid for 5 minutes, 3 attempts each. An address receives at most 5 every 15 minutes and 20 a day, and sign-in requests are also limited by IP. Someone who knows an address can use up its codes, so the admin should have Google sign-in too.
- **Google** signs in only an address that Google has verified.
- **Sessions** last 7 days and are renewed while in use. The invite is checked again on every request.
- **Removing someone** ends their sessions and running chat turns at once and keeps their data. Inviting the same email again gives back the data and, unless the admin sets another, the limit they had.
- **Deleting someone's data** is a separate step, only for people already removed. It deletes the account, profile, applications (with their chat, versions and files), skills and preferences for good. Their AI calls stay without an owner or an application, so the month's spend and the app budget remain right. Copies in database backups last as long as the backups: 14 days on the server.
- **Admins** manage invites, roles, limits and the app budget, and see each person's account name, last access and month spend. They cannot read other people's profiles or applications in the app. Nobody can remove or demote themselves, nor the `ADMIN_EMAIL` account.
- **Ownership**: profile, applications (with their chat, versions and files), instruction skills, preferences and AI usage belong to one user. For anyone else they do not exist: reads and changes answer 404.

### 4.11 Job source and search metrics

**Source** (`source`, nullable): `linkedin`, `gupy`, `indeed`, `infojobs`, `catho`, `company_site`, `referral`, `recruiter` or `other`. The user may choose it when starting an application and set, change or clear it later from the status menu. It is only a label: nothing is ever fetched from it, and changing it does not change `updatedAt`.

**Rules for every number**:

- A **reply** is `respondedAt` or, without it, `outcomeAt` of a rejection (`replyAt`). `no_response` and `withdrawn` are not replies. It is derived when read; the stored dates stay as the user registered them.
- Only sent applications (`submittedAt`) enter a denominator, and each one counts in every stage it ever reached, even if it was rejected later.
- Counts are always shown. A percentage needs at least 10 applications in its denominator (`MIN_RATE_SAMPLE`).
- A period is the last 30 or 90 local days by send date, today included, or everything.
- The dates are when the user registered each step, so the UI says "registrado" where that matters. Only `interviewDate` is the date of the event itself. A wait is shown in local calendar days: something from last night is one day old.

| Metric                | Definition                                                                                                                                             | Where                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| Next actions          | What needs the user now, by the rules below                                                                                                            | Início, Candidaturas         |
| Sent / waiting        | Sent in the period / of those, without a reply and not closed                                                                                          | Início (30 days), Desempenho |
| Replies, interviews   | Applications that got a reply / reached an interview, over those sent in the period                                                                    | Início (30 days), Desempenho |
| Offers                | Applications sent in the period that reached an offer                                                                                                  | Desempenho                   |
| Stage conversion      | Interviews over replies, offers over interviews                                                                                                        | Desempenho                   |
| Time to first reply   | Median days from send to reply. Skips pairs with the same instant (a move straight to a later stage fills both) and needs 3 valid ones                 | Desempenho                   |
| Trend                 | Difference in percentage points from the previous period of the same length, only when both have at least 10 sent applications                         | Desempenho                   |
| Results by source     | Sent, replies and interviews per source, applications without one last                                                                                 | Desempenho                   |
| Recurring gaps        | Assessed jobs, of any date, where a requirement is `missing` or `partial`, over all assessed jobs. Repeated ones first, then those most often required | Desempenho                   |
| Replies by match tier | Replies over sent applications with a score, of any date, per tier (§4.2). It shows what happened and claims no cause                                  | Desempenho                   |

**Next actions** (`nextActions`), in this order. All waits are in local calendar days, the longest first within each kind:

| Kind                  | When                                                                                  | What it leads to                               |
| --------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `interview`           | An interview with a date ahead, the nearest first                                     | Preparing for it in the chat                   |
| `interview-follow-up` | From the day after the interview, or after it was registered when its date is unknown | Telling how it went, or a thank-you message    |
| `submit`              | Résumé generated, not sent                                                            | Registering the submission                     |
| `follow-up`           | From 7 days after the send, without a reply                                           | A message that asks the company for news       |
| `check-in`            | From 7 days after a reply, an offer or the last request for news, with nothing new    | Telling what happened, asking again or closing |
| `review`, `generate`  | A draft to review; a job without a draft                                              | The chat                                       |

A request for news starts the wait again and `remindAt` postpones it, so each item can always be answered with the truth. Closed applications never appear.

### 4.12 CV import

- **It extracts and never writes.** The step copies what the CV says, in its own language and words. An item whose name is not in the CV, and a skill or technology the CV does not have, are dropped and named to the person (`leftOut`). A date keeps only what the CV has of it, and is marked when that is less than the AI answered; another spelling of the same month is the same date. Any other field, number or word that is not in the CV is marked (`unverified`) for the person to check. What the CV does not say stays empty.
- **Each item is checked against its own part of the CV**, from the lines that name it to the next item. Roles of one company are told apart even when one title contains the other (“Analista”, “Analista Sênior”). What is only in another part (a figure, a date, the role, “atual”) is kept and marked, never dropped, because the columns of a file can come out in any order.
- **Personal data stays out of the AI.** Email, phone, web addresses, the city and the name are taken out before the call and put back afterwards. Identity documents, street, postal code, birth date and details such as marital status are discarded and never stored. They are found by pattern, so this is best effort: a name written in an unusual way can still go through. Where a CV has its contacts (the top, a contact section, near the name, a footer with an email and a phone), whatever still looks like one in the end is removed too: a word with “@”, eight or more digits that are not a date or an amount, or a handle made of the name. In the rest of the text only a sure match is removed, so no figure is lost without a word.
- **Only the person's own contacts are proposed**: those found where contacts are, or whose handle carries the person's name. The email or phone of a reference is hidden from the AI and not proposed, and the address of someone else's GitHub stays a link of its project.
- **Nothing is kept until the person saves.** The file never leaves the browser. Neither the text nor the draft is stored or logged.
- **Saving adds.** It never deletes or changes an item. A field of the basic data is filled only when it is empty, or when the person chose to replace it.
- **Repeated items** start left out of the review, and saving applies the same rules, so saving twice changes nothing. A job is the same when company, role and start match, by month when both have one and by year otherwise; a project or a language, when the name matches; education and certifications also compare degree, course and issuer when both have them. Saving a repeated job or project only adds the bullets it lacks. A skill in any category is not added again.

### 4.13 Welcome and first steps

- **Who sees the welcome**: someone who has not seen it (`welcomeSeenAt` is null), whose profile has no items and who has no applications. A profile with only a name still counts as empty. It opens in place of Início and never in place of another address, so a deep link opens what was asked. When the settings are the first page, it comes after they are closed. If this cannot be decided (a failed or slow request, an older server), Início opens.
- **Seen once**: skipping it and reaching its end both record it. If that cannot be saved, the person goes on and may see it again on the next visit. **Configurações → Geral** opens it again.
- **It never erases**: it writes to the profile only what the person confirmed. A field left empty or untouched keeps what is stored, and an import follows §4.12.
- **The page beside it is a preview**: it shows what the profile has with what is typed or still under review, by the same rules the save uses. Nothing on it is stored before the person saves. Checking every part is optional, and all of it can be saved at any point.
- **First steps** (Início): a name in the profile, an experience or project, a first application and a first generated résumé. Each one is read from real data, never recorded. A step that needs the AI follows the chat's rule for blocking itself: it leads to the settings when another model can run, and only says so when the server has no provider key. Generating a written draft needs no AI. The job field of the page is the third step itself, so a newcomer sees it only when there is a profile to compare and a model that can run. The list is gone when all are done or when the person dismisses it (`firstStepsDismissedAt`).
- **No job before a profile**: until the profile has a name and an experience or project, a new application asks for them, by import or by hand, instead of asking for the job. A job text already typed there waits. The profile page says what is still missing until the first application exists.

---

## 5. Resume Sections

Keys: `summary`, `experiences`, `projects`, `skills`, `educations`, `certifications`.
Languages are not a section of their own: they render as an "Idiomas" line inside the Skills section.

| Preset         | Order                                                                   |
| -------------- | ----------------------------------------------------------------------- |
| `professional` | summary → experiences → projects → skills → educations → certifications |
| `student`      | summary → educations → projects → skills → experiences → certifications |

Labels (pt-BR): _Resumo Profissional, Experiência Profissional, Projetos, Habilidades Técnicas, Formação Acadêmica, Certificações_.

---

## 6. Language & Localization

- User-facing UI text, errors and toasts are **pt-BR**.
- Resume content stays in whatever language the candidate wrote it.
- Job analysis follows the vacancy's predominant language; empty strings represent missing data.

---

## 7. Glossary of Invariant Owners

| Invariant                             | Enforced in                                                                            |
| ------------------------------------- | -------------------------------------------------------------------------------------- |
| Schema/contract validity              | `packages/shared/src/schemas/*`, `parseModelJson` and `JsonCompletion` (Zod + 1 retry) |
| Evidence, number & term grounding     | `apps/api/src/services/ai/evidence-guard.ts`                                           |
| Skill subset, id validity             | `apps/api/src/services/ai/plan-patcher.ts`                                             |
| Evidence question id validity         | `apps/api/src/services/ai/evidence-questions.ts`                                       |
| Bullet suggestion grounding           | `apps/api/src/services/ai/bullet-suggestions.ts`                                       |
| CV personal data redaction            | `redactCv` in `packages/shared/src/domain/cv-contacts.ts`                              |
| CV import grounding                   | `apps/api/src/services/ai/imported-profile.ts` and `cv-source.ts`                      |
| Repeated items in a CV import         | `packages/shared/src/domain/profile-import.ts`                                         |
| Dates written as free text            | `packages/shared/src/domain/resume-date.ts`                                            |
| Who sees the welcome                  | `apps/web/src/features/welcome/needs-welcome.ts`                                       |
| First steps                           | `apps/web/src/features/welcome/first-steps.ts`                                         |
| Minimum profile for an application    | `missingForApplications` in `apps/web/src/lib/readiness.ts`                            |
| Score & gap derivation                | `apps/api/src/services/ai/requirement-scoring.ts`                                      |
| Text resolution                       | `packages/shared/src/domain/proposal.ts`                                               |
| Plan → resume materialization         | `packages/shared/src/domain/resume-builder.ts`                                         |
| Pasted-text-only policy               | `jobTextError` in `packages/shared/src/domain/job-text.ts`                             |
| SKILL.md parsing & limits             | `packages/shared/src/domain/skill-markdown.ts`                                         |
| Skill selection & snapshot            | `apps/api/src/services/application-service.ts` (`chooseInstructionSkills`)             |
| AI cost estimation & pricing          | `packages/shared/src/domain/ai-pricing.ts` (`MODEL_PRICING`, `estimateCostMicros`)     |
| AI usage contracts & queries          | `packages/shared/src/schemas/ai-usage.ts`                                              |
| Non-blocking AI call persistence      | `apps/api/src/services/ai-usage-recorder.ts`                                           |
| Monthly AI caps (user and app)        | `apps/api/src/services/ai/budget-guard.ts`                                             |
| Search metrics and next actions       | `packages/shared/src/domain/application-metrics.ts`                                    |
| Tracking moves                        | `apps/api/src/services/tracking.ts`                                                    |
| Session, admin and same-origin checks | `apps/api/src/routes/access-guard.ts`                                                  |
| Invite required to sign in            | `databaseHooks` in `apps/api/src/services/auth-service.ts`                             |
| Ownership of every record             | `userId` filters in `apps/api/src/repositories/*`; `isolation.routes.test.ts`          |
