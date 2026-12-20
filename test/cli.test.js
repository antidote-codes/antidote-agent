import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { parseArgs, run, siteOf } from '../src/cli.js';
import { BEGIN_MARK } from '../src/edits.js';
import { MCP_URL, SETUP, TOKEN } from '../fixtures/setup.js';

function sandbox() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'antidote-agent-'));
  const project = path.join(base, 'project');
  const home = path.join(base, 'home');
  fs.mkdirSync(project);
  fs.mkdirSync(home);
  execFileSync('git', ['init', '-q'], { cwd: project });
  return { project: fs.realpathSync(project), home };
}

/** Antidote stand-in: the setup, and the MCP server's answer to tools/list. */
function server({ status = 200, setup = SETUP } = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url, init });
    if (url.endsWith('/api/console/v1/agents/setup')) {
      return new Response(JSON.stringify(setup), { status: 200 });
    }
    assert.equal(url, MCP_URL);
    assert.equal(init.headers.Authorization, `Bearer ${TOKEN}`);
    return new Response(status === 200 ? '{"result":{"tools":[{"name":"antidote_get_guidance"}]}}' : '', { status });
  };
  return { fetch, calls };
}

async function install(args, { env = {}, answers = [], secret = '', status, setup } = {}) {
  const box = sandbox();
  const out = [];
  const errors = [];
  const asked = [];
  const api = server({ status, setup });
  const io = {
    interactive: true,
    ask: async (question) => (asked.push(question), answers.shift() ?? true),
    line: async () => '1',
    secret: async () => secret,
  };
  const code = await run(args, {
    env: { ANTIDOTE_URL: 'https://antidote.test', SHELL: '/bin/zsh', ...env },
    cwd: box.project,
    home: box.home,
    platform: 'darwin',
    fetch: api.fetch,
    io,
    say: (text) => out.push(text),
    sayError: (text) => errors.push(text),
  });
  const read = (file) => {
    const full = path.isAbsolute(file) ? file : path.join(box.project, file);
    return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : null;
  };
  return { code, out: out.join('\n'), errors: errors.join('\n'), asked, read, box, calls: api.calls };
}

test('Claude Code: skill, CLAUDE.md, .mcp.json without secret, token in the profile', async () => {
  const result = await install(['--env', 'claude-code'], { secret: TOKEN });
  assert.equal(result.code, 0, result.errors);
  assert.equal(result.read('.claude/skills/antidote-code-guidance/SKILL.md'), SETUP.skill.content);
  assert.ok(result.read('CLAUDE.md').startsWith(BEGIN_MARK));
  const config = JSON.parse(result.read('.mcp.json'));
  assert.equal(config.mcpServers.antidote.headers.Authorization, 'Bearer ${ANTIDOTE_TOKEN}');
  assert.ok(!result.read('.mcp.json').includes(TOKEN));
  assert.equal(result.read(path.join(result.box.home, '.zshrc')), `export ANTIDOTE_TOKEN='${TOKEN}'\n`);
  assert.match(result.out, /Connection checked/);
});

test('Codex: the token goes in its own configuration, readable by the user only', async () => {
  const result = await install(['--env', 'codex', '--yes'], { env: { ANTIDOTE_TOKEN: TOKEN } });
  assert.equal(result.code, 0, result.errors);
  const config = path.join(result.box.home, '.codex', 'config.toml');
  assert.ok(result.read(config).includes(`"Bearer ${TOKEN}"`));
  if (process.platform !== 'win32') assert.equal(fs.statSync(config).mode & 0o777, 0o600);
  assert.ok(result.read('AGENTS.md').includes('antidote-code-guidance'));
  assert.equal(result.read(path.join(result.box.home, '.zshrc')), null);
});

test('Antigravity without a token writes the project files and says how to finish', async () => {
  const result = await install(['--env', 'antigravity', '--yes']);
  assert.equal(result.code, 0, result.errors);
  assert.match(result.out, /No token given: rerun with ANTIDOTE_TOKEN set/);
  assert.equal(result.read(path.join(result.box.home, '.gemini', 'config', 'mcp_config.json')), null);
  assert.ok(result.read('.agents/skills/antidote-code-guidance/SKILL.md'));
});

test('Vibe: the server is appended to its configuration', async () => {
  const result = await install(['--env', 'vibe', '--yes', '--no-check']);
  assert.equal(result.code, 0, result.errors);
  assert.match(result.read(path.join(result.box.home, '.vibe', 'config.toml')), /name = "antidote"/);
  assert.equal(result.calls.length, 1);
});

test('a dry run changes nothing', async () => {
  const result = await install(['--env', 'claude-code', '--dry-run']);
  assert.equal(result.code, 0);
  assert.match(result.out, /add the skill .claude\/skills\/antidote-code-guidance\/SKILL.md/);
  assert.match(result.out, /Dry run: nothing changed/);
  assert.equal(result.read('CLAUDE.md'), null);
  assert.equal(result.read('.mcp.json'), null);
});

test('saying no changes nothing', async () => {
  const result = await install(['--env', 'claude-code'], { answers: [false] });
  assert.equal(result.code, 0);
  assert.match(result.out, /Nothing changed/);
  assert.equal(result.read('CLAUDE.md'), null);
});

test('a malformed token stops before any file is written', async () => {
  const result = await install(['--env', 'claude-code', '--yes'], { env: { ANTIDOTE_TOKEN: 'sk-nope' } });
  assert.equal(result.code, 1);
  assert.match(result.errors, /does not look like an Antidote token/);
  assert.equal(result.read('CLAUDE.md'), null);
});

test('a refused token is reported', async () => {
  const result = await install(['--env', 'claude-code', '--yes'], {
    env: { ANTIDOTE_TOKEN: TOKEN },
    status: 401,
  });
  assert.equal(result.code, 0);
  assert.match(result.out, /refused the token/);
});

test('a closed gateway stops with the reason', async () => {
  const result = await install(['--env', 'codex', '--yes'], { setup: { enabled: false } });
  assert.equal(result.code, 1);
  assert.match(result.errors, /not open/);
});

test('arguments, and the address must be https', () => {
  assert.deepEqual(parseArgs(['init', '--env=codex', '-y']).env, 'codex');
  assert.throws(() => parseArgs(['--token', 'x']), /unknown option/);
  assert.equal(siteOf('https://app.antidote.codes/'), 'https://app.antidote.codes');
  assert.equal(siteOf('http://localhost:8000'), 'http://localhost:8000');
  assert.throws(() => siteOf('http://antidote.test'), /https/);
});
