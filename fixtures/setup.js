export const MCP_URL = 'https://antidote.test/mcp';
export const TOKEN = `atd_0123456789ab_${'A'.repeat(43)}`;

const claude = JSON.stringify(
  {
    mcpServers: {
      antidote: {
        type: 'http',
        url: MCP_URL,
        headers: { Authorization: 'Bearer ${ANTIDOTE_TOKEN}' },
      },
    },
  },
  null,
  2,
);

export const SETUP = {
  enabled: true,
  mcpUrl: MCP_URL,
  tokenVariable: 'ANTIDOTE_TOKEN',
  skill: { name: 'antidote-code-guidance', file: 'SKILL.md', content: '---\nname: antidote-code-guidance\n---\nCall antidote_get_guidance.\n' },
  instructions: '## Antidote\n\n- Use the antidote-code-guidance skill.\n',
  clients: [
    { id: 'claude-code', label: 'Claude Code', skillDir: '.claude/skills/antidote-code-guidance/', instructions: { file: 'CLAUDE.md' }, config: { content: claude } },
    { id: 'codex', label: 'Codex', skillDir: '.agents/skills/antidote-code-guidance/', instructions: { file: 'AGENTS.md' }, config: { content: `[mcp_servers.antidote]\nurl = "${MCP_URL}"\nhttp_headers = { "Authorization" = "Bearer <paste your ANTIDOTE_TOKEN here>" }\n` } },
    { id: 'antigravity', label: 'Antigravity', skillDir: '.agents/skills/antidote-code-guidance/', instructions: { file: 'AGENTS.md' }, config: { content: '{}' } },
    { id: 'vibe', label: 'Vibe CLI', skillDir: '.vibe/skills/antidote-code-guidance/', instructions: { file: 'AGENTS.md' }, config: { content: `[[mcp_servers]]\nname = "antidote"\ntransport = "streamable-http"\nurl = "${MCP_URL}"\n` } },
  ],
};
