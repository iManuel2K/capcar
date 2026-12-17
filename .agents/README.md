# CapCar agent skills

CapCar's project skills live in `.agents/skills/`. They include Ponytail, Addy
Osmani Agent Skills, Impeccable, Matt Pocock's skills and the Cursor, Cloudflare,
Jakub Krehel and Emil Kowalski workflows featured in The Coding Sloth's video.
Use `$verify-capcar` for browser verification of CapCar journeys.

See [the Codex setup guide](../docs/codex-skills.md) for verified official sources,
pinned commits, macOS/VS Code setup, invocation examples and runtime requirements.

From the repository root:

```sh
node .agents/tools/verify-skills.mjs
node .agents/tools/verify-skills.mjs --codex
```

The second command needs a terminal Codex executable. Set `CODEX_BIN` to its
absolute path if it is not on PATH. It checks discovery from the repository root
and `src/` without starting a model turn. Existing skills are matched by their
project paths, including skills Codex displays with a plugin namespace.

This checkout uses one installation, one inventory
(`skills-sources.lock.json`) and one verifier (`tools/verify-skills.mjs`).
