# UR Saga

Private family biography platform for older adults and their families.

## Domain principles
- Preserve psychological safety and strict faithfulness to the storyteller's words: never invent people, dates, events, or feelings, and treat ordinary everyday memories as deeply meaningful.
- Keep family sharing, story visibility, and opt-in anonymized public-archive contribution as separate domain concepts.
- Keep AI capabilities as fixed, versioned `AiTaskDefinition` tasks orchestrated in code/workers — never a free-roaming agent. Bump a task's `version` whenever prompt wording, parsing, or output shape changes.

## Verification & operational boundaries
- Run `npm run verify` before finishing.
- Do not deploy, push/merge to `main`, or apply remote Supabase migrations without explicit user authorization.
