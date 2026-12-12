# Spec-driven development with OpenSpec

OpenSpec is the project workflow for substantive changes. AGENTS.md contains durable Codex rules, docs/architecture records durable decisions, openspec/specs contains accepted implemented behavior, and openspec/changes contains active proposals (archive after acceptance). ROADMAP remains high-level direction; issues/PRs track execution. Avoid duplicating entire documents.

## Initial setup (Codex)
From the repository root, install the official OpenSpec CLI (macOS: brew install openspec; alternatively npm install -g @fission-ai/openspec@2.4.0 with Node >=22.20). Check openspec --version and openspec init --help. Run:
```sh
openspec init --tools codex --scope project --profile core --language English --no-animation
openspec list
openspec validate --all --strict
```
Keep the existing project config and proposals; inspect changes before committing generated .agents/skills/ files. Use the core profile initially. If the installed version does not support --scope, use its documented project-local option; prefer OpenSpec 2.x. Do not hand-edit generated upstream skills. Record the installed version in the setup PR and refresh using openspec update --dry-run then openspec update when intentionally upgrading.

The pinned CLI is OpenSpec 2.4.0. The OpenSpec GitHub Actions workflow validates all changes in strict mode and generates project-local Codex skills in an isolated runner. Initial generated files must be reviewed and committed; see the workflow run for actual verification results. Do not claim validation passed unless the run succeeded.

## Change lifecycle
1. Explore using the openspec-explore skill when needed; inspect relevant specs, docs, current branch and open PRs.
2. In Codex invoke $openspec-propose or ask to create a named change. Review proposal.md, design.md, specs/<capability>/spec.md and tasks.md. Validate with openspec validate <id> --strict.
3. Maintainer approves scope; apply using the openspec-apply-change skill (or natural-language request). Use a feature branch and focused PR; update tasks as verified.
4. Run all applicable checks, review actual behavior against scenarios, record failures/limitations. Use the verification workflow if installed or perform manual spec-to-test verification.
5. After maintainer acceptance and integration of implementation, sync delta specs and archive the completed change using OpenSpec skills/CLI; ensure canonical specs reflect shipped behavior. Never archive unfinished work.
6. Link the change ID and evidence in PR. Do not bypass a proposal for substantial changes. Small non-behavior maintenance may be exempt under AGENTS.md.

For an existing codebase, establish baseline specs incrementally from verified behavior. Do not populate canonical specs from unimplemented proposals. The first active change is introduce-studio-shell. It depends on the Data Explorer work and must be reconciled with the active implementation branch.

References: https://github.com/Fission-AI/OpenSpec ; https://learn.chatgpt.com/docs/agent-configuration/agents-md .
