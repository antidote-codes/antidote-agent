import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as edits from '../src/edits.js';
import { SETUP, TOKEN } from '../fixtures/setup.js';

const block = (text) => `${edits.BEGIN_MARK}\n${text}\n${edits.END_MARK}\n`;

test('the instructions are created, appended, then replaced in place', () => {
  assert.deepEqual(edits.notes(null, 'A\n'), { action: 'create', text: block('A') });
  const appended = edits.notes('# Project\n', 'A\n');
  assert.equal(appended.action, 'append');
  assert.equal(appended.text, `# Project\n\n${block('A')}`);
  const updated = edits.notes(`${appended.text}\n## Mine\n`, 'B\n');
  assert.equal(updated.action, 'update');
  assert.equal(updated.text, `# Project\n\n${block('B')}\n## Mine\n`);
});

test('a begin marker without its end is refused', () => {
  assert.throws(() => edits.notes(`${edits.BEGIN_MARK}\nold\n`, 'A'), /without/);
});

test('the configuration state of each agent', () => {
  assert.equal(edits.configState('claude-code', null), 'missing');
  assert.equal(edits.configState('claude-code', '{"mcpServers":{}}'), 'absent');
  assert.equal(edits.configState('antigravity', '{"mcpServers":{"antidote":{}}}'), 'present');
  assert.equal(edits.configState('vibe', '[[mcp_servers]]\nname = "antidote"\n'), 'present');
  const legacy = '[mcp_servers.antidote]\nurl = "x"\nbearer_token_env_var = "ANTIDOTE_TOKEN"\n';
  assert.equal(edits.configState('codex', legacy), 'legacy');
  assert.equal(edits.configState('codex', '[mcp_servers.antidote]\nurl = "x"\n'), 'present');
  assert.equal(edits.configState('codex', '[mcp_servers.other]\nbearer_token_env_var = "ANTIDOTE_TOKEN"\n'), 'absent');
});

test("Claude Code's .mcp.json keeps the other servers and holds no secret", () => {
  const text = edits.claudeConfig('{"mcpServers":{"other":{"url":"o"}},"x":1}', SETUP.clients[0].config.content);
  const config = JSON.parse(text);
  assert.deepEqual(Object.keys(config.mcpServers), ['other', 'antidote']);
  assert.equal(config.x, 1);
  assert.equal(config.mcpServers.antidote.headers.Authorization, 'Bearer ${ANTIDOTE_TOKEN}');
});

test('an invalid JSON configuration is refused, not overwritten', () => {
  assert.throws(() => edits.claudeConfig('{oops', SETUP.clients[0].config.content));
  assert.throws(() => edits.antigravityConfig('[]', 'u', TOKEN), /JSON object/);
});

test('Codex gets the token in its header, and a legacy entry is upgraded in place', () => {
  const added = edits.codexConfig('model = "o3"\n', 'absent', SETUP.clients[1].config.content, TOKEN);
  assert.match(added, /^model = "o3"\n\n\[mcp_servers\.antidote\]\n/);
  assert.ok(added.includes(`http_headers = { "Authorization" = "Bearer ${TOKEN}" }`));
  assert.ok(!added.includes('<paste'));
  const legacy = '[mcp_servers.antidote]\nurl = "x"\nbearer_token_env_var = "ANTIDOTE_TOKEN"\n[other]\nbearer_token_env_var = "ANTIDOTE_TOKEN"';
  const upgraded = edits.codexConfig(legacy, 'legacy', '', TOKEN);
  assert.equal(
    upgraded,
    `[mcp_servers.antidote]\nurl = "x"\nhttp_headers = { "Authorization" = "Bearer ${TOKEN}" }\n[other]\nbearer_token_env_var = "ANTIDOTE_TOKEN"`,
  );
});

test('the shell profile holds one export of the token', () => {
  const once = edits.profile("alias x=y\nexport ANTIDOTE_TOKEN='old'\n\n", TOKEN);
  assert.equal(once, `alias x=y\nexport ANTIDOTE_TOKEN='${TOKEN}'\n`);
  assert.ok(edits.exportsToken(once, TOKEN));
  assert.equal(edits.profile(null, TOKEN), `export ANTIDOTE_TOKEN='${TOKEN}'\n`);
});
