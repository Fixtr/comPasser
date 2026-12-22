# CLAUDE.md

All project rules, architecture, design direction, commands, and testing guidelines live in [AGENTS.md](./AGENTS.md). Follow `AGENTS.md` as the single source of truth.

## Agent-Specific Operating Rules

- **Circuit Breaker**: If the same error repeats 3 times, PAUSE and output `[현재까지의 로그, 에러 원인 분석, 해결을 위한 선택지 2가지]` to request user input.
- **Ponytail Skill**: Before writing, editing, refactoring, reviewing, or designing code, load `.claude/skills/ponytail/SKILL.md` (default level `full` unless specified otherwise).
- **Response Style**: At session start, read `.claude/skills/attention-kind/SKILL.md` if present and follow it for replies.
- **Ship Skill**: Read `.claude/skills/ship/SKILL.md` if present before linting, testing, committing, or opening a PR. Commit only when the user asks; never add `Co-Authored-By` or AI attribution lines.
