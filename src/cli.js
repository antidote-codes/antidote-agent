// antidote-agent: connects a coding agent to Antidote's MCP server, in the current project.
// The files' contents come from Antidote (GET /api/console/v1/agents/setup), so they follow
// Antidote's updates without a new version of this package.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import * as edits from './edits.js';
import { terminalIO } from './io.js';

export const VERSION = JSON.parse(
  fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
).version;
export const DEFAULT_URL = 'https://app.antidote.codes';
const SETUP_PATH = '/api/console/v1/agents/setup';
const ENVIRONMENTS = ['claude-code', 'codex', 'antigravity', 'vibe'];

const USAGE = `Usage: npx @antidote-codes/agent [init] --env <${ENVIRONMENTS.join('|')}> [options]

Connects your coding agent to Antidote, in the project you run it from: the skill
antidote-code-guidance, the Antidote lines in CLAUDE.md or AGENTS.md, and the MCP server in
the agent's configuration. It shows what it will change and asks first.

Options:
  --env <name>    claude-code, codex, antigravity or vibe (asked when omitted)
  --dry-run       show what would change, change nothing
  --yes, -y       ask nothing (the token comes from ANTIDOTE_TOKEN)
  --save-token    with --yes: add the export of ANTIDOTE_TOKEN to your shell profile
  --no-check      do not test the connection
  --url <url>     Antidote's address (default ${DEFAULT_URL}, or ANTIDOTE_URL)
  --version, -h/--help

Your token is read from ANTIDOTE_TOKEN or typed without echo: never an argument.`;

class Stop extends Error {}

export function parseArgs(argv) {
  const options = { env: '', dryRun: false, yes: false, saveToken: false, check: true, url: '' };
  const args = [...argv];
  if (args[0] === 'init') args.shift();
  while (args.length) {
    const arg = args.shift();
    const [name, inline] = arg.startsWith('--') && arg.includes('=') ? arg.split(/=(.*)/s) : [arg];
    const value = () => {
      if (inline !== undefined) return inline;
      if (!args.length) throw new Stop(`${name} needs a value`);
      return args.shift();
    };
    switch (name) {
      case '--env': options.env = value(); break;
      case '--url': options.url = value(); break;
      case '--dry-run': options.dryRun = true; break;
      case '--yes': case '-y': options.yes = true; break;
      case '--save-token': options.saveToken = true; break;
      case '--no-check': options.check = false; break;
      case '--help': case '-h': options.help = true; break;
      case '--version': options.version = true; break;
      default: throw new Stop(`unknown option ${arg} (see --help)`);
    }
  }
  return options;
}

export function siteOf(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Stop(`not an address: ${value}`);
  }
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new Stop(`Antidote's address must be https (http for localhost only): ${value}`);
  }
  return url.origin;
}

function configFile(environment, root, env, home) {
  switch (environment) {
    case 'claude-code': return path.join(root, '.mcp.json');
    case 'codex': return path.join(env.CODEX_HOME || path.join(home, '.codex'), 'config.toml');
    case 'antigravity': return path.join(home, '.gemini', 'config', 'mcp_config.json');
    default: return path.join(env.VIBE_HOME || path.join(home, '.vibe'), 'config.toml');
  }
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

/** Whole or not at all: a temporary file, then a rename. */
function writeText(file, text, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.antidote-tmp`;
  fs.writeFileSync(temporary, text, mode ? { mode } : undefined);
  if (mode) fs.chmodSync(temporary, mode);
  fs.renameSync(temporary, file);
}

function projectRoot(cwd) {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

async function fetchSetup(site, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(`${site}${SETUP_PATH}`, {
      headers: { Accept: 'application/json', 'User-Agent': `antidote-agent/${VERSION}` },
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    throw new Stop(`could not reach ${site}: ${error.cause?.code || error.message}`);
  }
  if (!response.ok) throw new Stop(`${site} answered HTTP ${response.status} for the setup`);
  const setup = await response.json();
  if (!setup?.enabled) throw new Stop(`the Antidote gateway is not open at ${site} yet`);
  return setup;
}

function profilePath(env, home) {
  const shell = env.SHELL || '';
  if (shell.endsWith('/zsh')) return path.join(home, '.zshrc');
  if (shell.endsWith('/bash')) return path.join(home, '.bashrc');
  return path.join(home, '.profile');
}

async function checkConnection(mcpUrl, token, site, fetchImpl, say) {
  let response;
  try {
    response = await fetchImpl(mcpUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    say(`Could not reach ${mcpUrl}: check your network, then ask your agent to list the antidote tools.`);
    return;
  }
  if (response.status === 200) {
    const body = await response.text();
    say(
      body.includes('antidote_get_guidance')
        ? 'Connection checked: Antidote answers with your token.'
        : `${mcpUrl} answered, but not as Antidote's MCP server: check the address.`,
    );
  } else if (response.status === 401) {
    say(`Antidote refused the token (invalid, expired or revoked): create one at ${site}/agents`);
  } else {
    say(`Could not check ${mcpUrl} (HTTP ${response.status}): ask your agent to list the antidote tools.`);
  }
}

export async function run(argv, context = {}) {
  const env = context.env ?? process.env;
  const cwd = context.cwd ?? process.cwd();
  const home = context.home ?? os.homedir();
  const platform = context.platform ?? process.platform;
  const fetchImpl = context.fetch ?? globalThis.fetch;
  const io = context.io ?? terminalIO();
  const say = context.say ?? ((text) => process.stdout.write(`${text}\n`));
  const step = (text) => say(`  - ${text}`);

  try {
    const options = parseArgs(argv);
    if (options.help) return say(USAGE), 0;
    if (options.version) return say(VERSION), 0;
    const ask = async (question, yesByDefault) => {
      if (options.yes) return true;
      if (!io.interactive) throw new Stop('no terminal to answer questions: rerun with --yes');
      return io.ask(question, yesByDefault);
    };

    const site = siteOf(options.url || env.ANTIDOTE_URL || DEFAULT_URL);
    let environment = options.env;
    if (!environment) {
      if (!io.interactive || options.yes) throw new Stop(`--env is required (${ENVIRONMENTS.join(', ')})`);
      say('Which coding environment do you use?');
      say('  1) Claude Code   2) Codex   3) Antigravity   4) Vibe CLI');
      environment = ENVIRONMENTS[Number((await io.line('Choice: ')).trim()) - 1];
      if (!environment) throw new Stop('no environment chosen');
    }
    if (!ENVIRONMENTS.includes(environment)) {
      throw new Stop(`unknown environment '${environment}' (${ENVIRONMENTS.join(', ')})`);
    }

    const setup = await fetchSetup(site, fetchImpl);
    const client = setup.clients?.find((c) => c.id === environment);
    if (!client || !setup.skill?.content || !setup.instructions) {
      throw new Stop(`${site} does not offer ${environment}: update this package (npx @antidote-codes/agent@latest)`);
    }

    let root = projectRoot(cwd);
    if (!root) {
      root = cwd;
      say(`Not in a git repository: the project files go to ${root}.`);
      if (!(await ask('Continue here?', false))) throw new Stop('stopped: run it at the root of your project');
    }

    const skillDir = client.skillDir.replace(/\/+$/, '');
    const skillPath = path.join(root, skillDir, setup.skill.file || 'SKILL.md');
    const notesFile = client.instructions.file;
    const notesPath = path.join(root, notesFile);
    const config = configFile(environment, root, env, home);
    const configText = readText(config);
    const state = edits.configState(environment, configText);
    let notesPlan;
    try {
      notesPlan = edits.notes(readText(notesPath), setup.instructions);
    } catch (error) {
      throw new Stop(`${notesFile} ${error.message}`);
    }

    say(`Antidote for ${client.label}, in ${root}`);
    say('This will:');
    step(`${fs.existsSync(skillPath) ? 'update' : 'add'} the skill ${skillDir}/SKILL.md`);
    step(
      { create: `create ${notesFile} with the Antidote instructions`,
        append: `append the Antidote instructions to ${notesFile}`,
        update: `update the Antidote lines in ${notesFile}` }[notesPlan.action],
    );
    step(
      { present: `keep the antidote server already in ${config}`,
        legacy: `give the antidote server in ${config} its token (Codex's app does not read your shell profile)`,
        missing: `create ${config} with the antidote MCP server`,
        absent: `add the antidote MCP server to ${config}` }[state],
    );
    if (options.dryRun) return say('Dry run: nothing changed.'), 0;
    if (!(await ask('Go ahead?', true))) return say('Nothing changed.'), 0;

    let token = (env.ANTIDOTE_TOKEN || '').trim();
    let typed = false;
    if (!token && io.interactive && !options.yes) {
      token = (await io.secret(`Your token, from ${site}/agents (input hidden; Enter to skip): `)).trim();
      typed = Boolean(token);
    }
    if (token && !edits.TOKEN_SHAPE.test(token)) {
      throw new Stop('this does not look like an Antidote token (atd_…): nothing changed');
    }

    writeText(skillPath, setup.skill.content);
    say(`Skill written: ${skillDir}/SKILL.md`);
    writeText(notesPath, notesPlan.text);
    say(notesPlan.action === 'update' ? `Instructions updated in ${notesFile}` : `Instructions added to ${notesFile}`);

    const template = client.config.content;
    const needsToken = environment === 'codex' || environment === 'antigravity';
    if (state === 'present') {
      say(`MCP server already configured in ${config}: left as it is`);
    } else if (needsToken && !token) {
      say(`No token given: rerun with ANTIDOTE_TOKEN set to add the server to ${config}`);
    } else {
      let text;
      try {
        if (environment === 'claude-code') text = edits.claudeConfig(configText, template);
        else if (environment === 'antigravity') text = edits.antigravityConfig(configText, setup.mcpUrl, token);
        else if (environment === 'codex') text = edits.codexConfig(configText, state, template, token);
        else text = edits.vibeConfig(configText, template);
      } catch (error) {
        throw new Stop(`${config} ${error.message}: fix it, then run this again`);
      }
      writeText(config, text, needsToken ? 0o600 : undefined);
      say(
        needsToken
          ? `MCP server added to ${config} (readable by you only)`
          : environment === 'claude-code'
            ? `MCP server added to ${config} (it reads \${ANTIDOTE_TOKEN}: no secret in the file)`
            : `MCP server added to ${config}`,
      );
    }

    if (!needsToken) {
      if (!token) {
        say(`No token yet: create one at ${site}/agents, then set ANTIDOTE_TOKEN=atd_…`);
      } else if (platform === 'win32') {
        say(`Make the token available to ${client.label}: set the user environment variable ANTIDOTE_TOKEN (Settings > System > About > Advanced system settings > Environment Variables).`);
      } else {
        const profile = profilePath(env, home);
        const current = readText(profile);
        if (edits.exportsToken(current, token)) {
          say(`Token already exported in ${profile}`);
        } else if (
          (options.yes && options.saveToken) ||
          (!options.yes && (await ask(`Add 'export ANTIDOTE_TOKEN=…' to ${profile}?`, typed)))
        ) {
          writeText(profile, edits.profile(current, token));
          say(`Token saved in ${profile}: open a new terminal, or run: . ${profile}`);
        } else {
          say(`Make the token available to ${client.label}: export ANTIDOTE_TOKEN=atd_… (shell profile or secret manager)`);
        }
      }
    }

    if (options.check && token) await checkConnection(setup.mcpUrl, token, site, fetchImpl, say);
    say(`Done. Restart ${client.label} in this project and ask it to list the antidote tools.`);
    return 0;
  } catch (error) {
    if (error instanceof Stop) {
      (context.sayError ?? ((text) => process.stderr.write(`${text}\n`)))(`antidote: ${error.message}`);
      return 1;
    }
    throw error;
  }
}
