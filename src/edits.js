// What the installer changes, as pure functions of the files' current text: each returns the
// new text (or null for "leave it"), so every decision is tested without touching a disk.

export const BEGIN_MARK = '<!-- antidote:begin -->';
export const END_MARK = '<!-- antidote:end -->';
export const TOKEN_SHAPE = /^atd_[0-9a-f]{12}_[A-Za-z0-9_-]{43}$/;

const lines = (text) => text.split(/\r?\n/);

/** The Antidote block in CLAUDE.md or AGENTS.md: created, appended, or replaced in place. */
export function notes(existing, instructions) {
  const block = `${BEGIN_MARK}\n${instructions.replace(/\n+$/, '')}\n${END_MARK}\n`;
  if (existing === null) return { action: 'create', text: block };
  const all = lines(existing);
  const begin = all.indexOf(BEGIN_MARK);
  if (begin === -1) {
    const separator = existing === '' ? '' : existing.endsWith('\n') ? '\n' : '\n\n';
    return { action: 'append', text: `${existing}${separator}${block}` };
  }
  const end = all.indexOf(END_MARK, begin + 1);
  if (end === -1) {
    throw new Error(`has '${BEGIN_MARK}' without '${END_MARK}': fix it, then run this again`);
  }
  const updated = [...all.slice(0, begin), ...lines(block.slice(0, -1)), ...all.slice(end + 1)];
  return { action: 'update', text: updated.join('\n') };
}

function codexSection(text) {
  let inside = false;
  const section = [];
  for (const line of lines(text)) {
    if (line.startsWith('[')) inside = line === '[mcp_servers.antidote]';
    if (inside) section.push(line);
  }
  return section;
}

/** present | legacy | absent | missing: what the agent's configuration already says. */
export function configState(environment, text) {
  if (text === null) return 'missing';
  switch (environment) {
    case 'claude-code':
    case 'antigravity':
      return text.includes('"antidote"') ? 'present' : 'absent';
    case 'codex':
      if (!lines(text).includes('[mcp_servers.antidote]')) return 'absent';
      return codexSection(text).includes('bearer_token_env_var = "ANTIDOTE_TOKEN"')
        ? 'legacy'
        : 'present';
    case 'vibe':
      return lines(text).includes('name = "antidote"') ? 'present' : 'absent';
    default:
      throw new Error(`unknown environment ${environment}`);
  }
}

function addServer(text, key, server) {
  const config = text === null || text.trim() === '' ? {} : JSON.parse(text);
  if (typeof config !== 'object' || config === null || Array.isArray(config)) {
    throw new Error('is not a JSON object');
  }
  config.mcpServers ??= {};
  config.mcpServers[key] ??= server;
  return `${JSON.stringify(config, null, 2)}\n`;
}

/** Claude Code's project .mcp.json: the template reads ${ANTIDOTE_TOKEN}, no secret in it. */
export function claudeConfig(text, template) {
  return addServer(text, 'antidote', JSON.parse(template).mcpServers.antidote);
}

/** Antigravity has no variable for the token: its own file, in the home directory, holds it. */
export function antigravityConfig(text, mcpUrl, token) {
  return addServer(text, 'antidote', {
    serverUrl: mcpUrl,
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** Codex connects from a background process that does not read the shell profile. */
export function codexConfig(text, state, template, token) {
  const header = `http_headers = { "Authorization" = "Bearer ${token}" }`;
  if (state === 'legacy') {
    let inside = false;
    return lines(text)
      .map((line) => {
        if (line.startsWith('[')) inside = line === '[mcp_servers.antidote]';
        return inside && line === 'bearer_token_env_var = "ANTIDOTE_TOKEN"' ? header : line;
      })
      .join('\n');
  }
  const section = lines(template.replace(/\n+$/, ''))
    .map((line) => (line.startsWith('http_headers = ') ? header : line))
    .join('\n');
  return appendSection(text, section);
}

export function vibeConfig(text, template) {
  return appendSection(text, template.replace(/\n+$/, ''));
}

function appendSection(text, section) {
  if (text === null || text === '') return `${section}\n`;
  return `${text}${text.endsWith('\n') ? '\n' : '\n\n'}${section}\n`;
}

/** The shell profile with one `export ANTIDOTE_TOKEN=…` line, replacing an older one. */
export function profile(text, token) {
  const line = `export ANTIDOTE_TOKEN='${token}'`;
  const kept = text === null ? [] : lines(text).filter((l) => !l.startsWith('export ANTIDOTE_TOKEN='));
  while (kept.length && kept[kept.length - 1] === '') kept.pop();
  return `${[...kept, line].join('\n')}\n`;
}

export function exportsToken(text, token) {
  return text !== null && lines(text).includes(`export ANTIDOTE_TOKEN='${token}'`);
}
