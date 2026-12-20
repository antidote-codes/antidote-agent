# @antidote-codes/agent

Connect your coding agent to [Antidote](https://app.antidote.codes/agents): before it writes
code, it asks Antidote which engineering practices the best teams already adopted for what it
is about to change.

```sh
npx @antidote-codes/agent --env claude-code
```

Run it at the root of your project. It shows what it will change and asks before writing:

- the skill `antidote-code-guidance`, in the project, where your agent reads skills;
- the Antidote instructions in `CLAUDE.md` or `AGENTS.md`, between `<!-- antidote:begin -->`
  and `<!-- antidote:end -->` (running it again updates them; the rest of the file is left as
  it is);
- the `antidote` MCP server in your agent's configuration (added if absent, never replaced).

| `--env` | Skill | Instructions | MCP server |
| --- | --- | --- | --- |
| `claude-code` | `.claude/skills/` | `CLAUDE.md` | `.mcp.json` (reads `${ANTIDOTE_TOKEN}`) |
| `codex` | `.agents/skills/` | `AGENTS.md` | `~/.codex/config.toml` |
| `antigravity` | `.agents/skills/` | `AGENTS.md` | `~/.gemini/config/mcp_config.json` |
| `vibe` | `.vibe/skills/` | `AGENTS.md` | `~/.vibe/config.toml` |

## Your token

Create one on [app.antidote.codes/agents](https://app.antidote.codes/agents). The installer
reads it from `ANTIDOTE_TOKEN`, or asks for it without echo: it is never a command-line
argument, and never written into the project. Codex and Antigravity connect from processes
that do not read your shell profile, so their own configuration, in your home directory and
readable by you alone, holds it. For Claude Code and Vibe, it offers to add
`export ANTIDOTE_TOKEN=…` to your shell profile.

## Options

```
--env <name>    claude-code, codex, antigravity or vibe (asked when omitted)
--dry-run       show what would change, change nothing
--yes, -y       ask nothing (the token comes from ANTIDOTE_TOKEN)
--save-token    with --yes: add the export of ANTIDOTE_TOKEN to your shell profile
--no-check      do not test the connection
--url <url>     Antidote's address (default https://app.antidote.codes, or ANTIDOTE_URL)
```

The files' contents come from Antidote (`GET /api/console/v1/agents/setup`) when you run it,
so they follow Antidote's updates without a new version of this package. No dependency:
Node.js 18 or later.

## Contributing

Questions, bug reports and pull requests:
[issues](https://github.com/antidote-codes/antidote-agent/issues). Vulnerabilities: privately,
see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © Antidote SA. The package is free software; the Antidote service it connects
to needs an Antidote account and its token.
