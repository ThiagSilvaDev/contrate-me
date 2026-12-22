# Spec: Gap Plan ("Como chegar a 100%")

Status: **draft, not implemented**. When it ships, move the lasting rules to `DOMAIN.md` and `ARCHITECTURE.md` and delete this file.

## 1. Goal

After the fit diagnosis of a job, suggest projects and courses that would close the gaps between the Master Profile and that job, and show how far they could raise the match score.

Evidence questions (ADR-10) recover experience the candidate **already has**. The gap plan covers what the candidate **does not have yet**.

## 2. Product decisions

| Decision                  | Choice                                                                  |
| ------------------------- | ----------------------------------------------------------------------- |
| Scope                     | Per job. No plan across applications.                                   |
| What is suggested         | Personal projects and courses (including certifications).               |
| What is never suggested   | Hackathons and university projects: they are not in the user's control. |
| Who writes to the profile | Only the user, after doing the work.                                    |
| When it runs              | Only when the user clicks. It is never part of the automatic pipeline.  |

**The control rule.** A suggestion must be something the user can start and finish alone. This excludes hackathons and university projects, and also anything that needs a selection process, an employer, a client or a maintainer's approval. It applies to the "done" criteria too: "deployed, with automated tests" is valid; "100 active users" is not.

If the user has already done a hackathon or university project, they can still add it to the profile as a project. The rule only limits suggestions.

## 3. User flow

1. With a diagnosis that has gaps, the job tab shows **"Como chegar a 100%"** next to "Refazer diagnóstico" and "Buscar novas perguntas". The fit card in the chat shows it too.
2. The app posts a plan card in the chat:
   - the current and reachable scores: "Hoje 39% · com este plano, até 79%";
   - up to 5 suggestions, highest gain first, each with the gaps it covers, its gain ("até +29 pontos"), the effort and the "done" criteria;
   - **"O que este plano não resolve"**: the remaining gaps, each with a reason;
   - a reminder that experience the user already has belongs in "Tenho essa experiência", in the job tab.
3. When the work is done, **"Já concluí"** opens the new-project or new-certification form in the Master Profile. The form starts empty and the user describes what they did.
4. **"Refazer diagnóstico"** updates the score. The user can then ask for a new plan.

A plan is a snapshot of one diagnosis. When the diagnosis changes, older plan cards show "O diagnóstico mudou depois deste plano" and offer a new one.

If the reachable score is below 100, the app says so. It never promises 100%, and the gains are estimates: the next diagnosis decides.

## 4. Rules

### 4.1 Reachable score

Computed in code, never by the AI, with the formula in `DOMAIN.md` §4.2. Each gap a suggestion covers rises to a **ceiling**, and never drops below its current status:

| Case                                                              | Ceiling     |
| ----------------------------------------------------------------- | ----------- |
| Requirement with `minYears`                                       | `partial`   |
| Covered by a project                                              | `supported` |
| Covered by a course, and the requirement asks for a certification | `supported` |
| Covered by a course, any other requirement                        | `partial`   |

- **Years**: `timelineEvidence` counts only professional experience, so a project can show the technology but not the years.
- **Courses**: a course shows study, not use. This is deliberately conservative; the diagnosis may accept a certification as full evidence.
- The gain of a suggestion is the score with only its gaps raised, minus the current score.
- The reachable score raises the gaps of all suggestions together. When two suggestions cover the same gap, their gains do not add up.

Example: four required items (one supported, one partial, one missing, one missing with `minYears`) and two preferred ones (one supported, one missing). The total weight is 14.

| State                                                     | Points | Score |
| --------------------------------------------------------- | ------ | ----- |
| Today                                                     | 5.5    | 39%   |
| Project A covers the missing required and preferred items | 9.5    | 68%   |
| Project B covers the partial item                         | 7      | 50%   |
| Both                                                      | 11     | 79%   |

The remaining 21 points belong to the years requirement.

### 4.2 Content

- Prefer one project that covers several gaps to several small ones.
- Prefer a project when the requirement asks for practice. Suggest a course for theory, or when the job asks for a certification.
- A course suggestion names the topic and what the syllabus should cover. It never names a school, a specific course, a price or a link: the model could invent them, and the app does not fetch third-party pages to check.
- The exception is a certification the requirement itself names.
- Never suggest work for requirements with focus `ignore`. They still count in the score, so they are listed as remaining.
- Eligibility conditions are not requirements and never appear in the plan.
- Text is in pt-BR.

### 4.3 Truthfulness

- A suggestion is never evidence. It is not sent to `assessFit`, `proposeTailoring` or `chatEdit`, and never enters a résumé. In the chat history the model sees only `[gap plan shown: N suggestions]`.
- "Já concluí" does not mark anything as proven and saves nothing by itself.
- The form is not prefilled with suggested technologies or results, because those describe the plan and not what the user did.

## 5. Contract (`packages/shared`)

New `schemas/gap-plan.ts`:

```ts
export const MAX_GAP_SUGGESTIONS = 5;

export const GapSuggestionSchema = z.object({
  kind: z.enum(['project', 'course']),
  title: z.string(),
  description: z.string(),
  /** Requirement texts: ids change with every diagnosis. */
  covers: z.array(z.string()).min(1),
  doneCriteria: z.array(z.string()).min(1),
  effort: z.enum(['days', 'weeks', 'months']),
  gain: z.number().int().min(0)
});

export const GapPlanSchema = z.object({
  /** `assessedAt` of the diagnosis this plan was made from. */
  assessedAt: z.string(),
  currentScore: z.number(),
  reachableScore: z.number(),
  suggestions: z.array(GapSuggestionSchema).max(MAX_GAP_SUGGESTIONS),
  remaining: z.array(z.object({ text: z.string(), reason: z.string() }))
});
```

- `domain/gap-plan.ts`: pure functions for ceilings, gains and the reachable score.
- `domain/fit.ts`: move the score formula here from `evaluateFit`, so the diagnosis and the plan share it.
- `schemas/chat.ts`: a `gap_plan` card, a `suggest_gap_plan` command and a `planning_gaps` stage.
- `schemas/ai-model.ts`: a `suggestGapPlan` step. In `auto`, start with DeepSeek Flash at `high`, like `askEvidenceQuestions`.

**No database migration.** The plan is stored in its chat card (`application_messages.cards_json`), so it is still there when the user returns weeks later.

## 6. API (`apps/api`)

- `services/ai/gap-plan.ts`: the raw output schema and `validateGapPlan`.
- `ai-client.ts`, `ai-service.ts`, `prompts.ts`: `suggestGapPlan`, which receives the job analysis, the diagnosis and the Master Profile, so it can build on what the user already knows.
- `services/chat/commands/gap-plan.ts`: runs the step and posts the card. Without a diagnosis or without gaps, it replies with a message and makes no AI call.
- `services/chat/copy.ts` and `conversation.ts`: command text, status line and card summary.
- `dev/fake-ai.ts`: a deterministic plan for `dev:fake`.

The budget guard and usage tracking apply through the existing completion path.

The model returns suggestions with requirement ids, and optionally a reason for each gap it cannot cover. `validateGapPlan` then:

1. drops requirement ids that are unknown, already `supported` or marked `ignore`;
2. drops suggestions left without a requirement or without "done" criteria;
3. drops suggestions that contain a URL or mention a hackathon or university project (accent- and case-insensitive), as a safety net for the prompt;
4. computes gains, drops suggestions with no gain, sorts by gain and keeps the first 5;
5. lists as `remaining` every requirement still short of `supported` after the plan. For `minYears` the reason is fixed text; otherwise it is the model's reason or a generic one.

If no suggestion survives, the card shows only the remaining gaps.

## 7. Web (`apps/web`)

- `features/chat/cards/GapPlanCard.svelte`, rendered by `ChatCardView.svelte`.
- The button in `JobAnalysisDetails.svelte` and in the fit card, hidden when there are no gaps and disabled while the AI is running or blocked.
- `lib/router.svelte.ts` and `ProfilePage.svelte`: a query parameter that opens the new-project or new-certification form.
- `features/settings/general/usage-format.ts`: the label of the new AI step.

## 8. Tests

- **Shared**: every row of the ceiling table, the example in §4.1, overlapping suggestions, and a plan that reaches exactly 100.
- **API**: each validation rule; the command with no diagnosis and with no gaps; the profile unchanged after a plan; suggestion text absent from the chat history sent to the model; the fake AI step.
- **Web**: the card with and without suggestions, the outdated notice, button visibility, and "Já concluí" opening the right form.

## 9. Out of scope

Plans across applications, course search or links, progress tracking, deadlines and reminders.

## 10. Implementation order

1. Shared contract, score extraction and gap-plan functions, with tests.
2. AI step, validator and fake AI, with tests.
3. Chat command and card persistence, with route tests.
4. Card, buttons and profile form link, with component tests.
5. `DOMAIN.md` and `ARCHITECTURE.md` (a new ADR), then `mise run check`.
