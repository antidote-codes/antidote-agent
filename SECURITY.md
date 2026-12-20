# Security

Report a vulnerability privately with GitHub's **Report a vulnerability** button on this
repository's Security tab, not in a public issue. We answer within five working days.

What the installer does with your token: it reads it from `ANTIDOTE_TOKEN` or from hidden
input, never from the command line; it writes it only where your agent needs it (Codex's and
Antigravity's configurations in your home directory, mode 600, and, if you agree, your shell
profile); it sends it only to Antidote's MCP address over HTTPS, once, to check the connection
(`--no-check` skips that). It has no dependency outside Node.js.
