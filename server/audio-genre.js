import { spawn } from 'node:child_process';
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts', 'audio-genre.py');
const MAX_BYTES = 80_000_000;
const TIMEOUT_MS = 90_000;

/** Python that can import essentia. A missing install means the genre stays on Discogs. */
export function audioGenrePython() {
  const fromEnv = process.env.ESSENTIA_PYTHON?.trim();
  const candidates = [
    fromEnv,
    path.join(ROOT, '.essentia', 'venv', 'bin', 'python'),
    '/tmp/essentia-test/venv/bin/python',
  ].filter(Boolean);
  return candidates;
}

export function audioGenreModels() {
  const fromEnv = process.env.ESSENTIA_MODEL_DIR?.trim();
  return fromEnv || path.join(ROOT, '.essentia', 'models');
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function resolvePython() {
  for (const candidate of audioGenrePython()) {
    if (await exists(candidate)) return candidate;
  }
  return '';
}

/**
 * One warm process. The model stays loaded between tracks.
 * Requests run one at a time so the stdout lines stay in order.
 */
export function createAudioGenreRunner({ python, models, script = SCRIPT, spawnImpl = spawn } = {}) {
  let child = null;
  let buffer = '';
  let pending = null;
  let chain = Promise.resolve();
  let timer = null;

  function failPending(error) {
    if (!pending) return;
    const current = pending;
    pending = null;
    if (timer) clearTimeout(timer);
    timer = null;
    current.reject(error);
  }

  function stop() {
    const current = child;
    child = null;
    buffer = '';
    if (current && !current.killed) current.kill();
    failPending(new Error('The audio model stopped.'));
  }

  function start() {
    const spawned = spawnImpl(python, [script], {
      env: { ...process.env, ESSENTIA_MODEL_DIR: models },
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    child = spawned;
    spawned.stdout.on('data', (chunk) => {
      if (child !== spawned) return;
      buffer += chunk.toString('utf8');
      let breakAt = buffer.indexOf('\n');
      while (breakAt !== -1) {
        const line = buffer.slice(0, breakAt).trim();
        buffer = buffer.slice(breakAt + 1);
        breakAt = buffer.indexOf('\n');
        if (!line || !pending) continue;
        const current = pending;
        pending = null;
        if (timer) clearTimeout(timer);
        timer = null;
        current.resolve(line);
      }
    });
    spawned.on('exit', () => {
      if (child !== spawned) return;
      child = null;
      buffer = '';
      failPending(new Error('The audio model stopped.'));
    });
  }

  function ask(file) {
    const run = chain.then(
      () =>
        new Promise((resolve, reject) => {
          if (!child || child.killed || child.exitCode !== null) start();
          pending = { resolve, reject };
          timer = setTimeout(() => {
            if (timer) clearTimeout(timer);
            timer = null;
            const current = pending;
            pending = null;
            stop();
            current?.reject(new Error('The audio model took too long.'));
          }, TIMEOUT_MS);
          child.stdin.write(`${file}\n`);
        }),
    );
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  return {
    ask,
    stop,
  };
}

let runner = null;

async function runnerFor(options) {
  if (options.runner) return options.runner;
  if (runner) return runner;
  const python = await resolvePython();
  const models = audioGenreModels();
  if (!python || !(await exists(path.join(models, 'genre_discogs400-discogs-effnet-1.pb')))) return null;
  runner = createAudioGenreRunner({ python, models });
  return runner;
}

/** Classify one audio buffer. 503 means the local model is not installed. */
export async function handleAudioGenre(bytes, options = {}) {
  if (!bytes || bytes.length === 0) return { status: 400, body: { labels: [], error: 'empty' } };
  if (bytes.length > MAX_BYTES) return { status: 413, body: { labels: [], error: 'too large' } };
  const active = await runnerFor(options);
  if (!active) return { status: 503, body: { labels: [], error: 'unavailable' } };
  const dir = await mkdtemp(path.join(tmpdir(), 'tt-genre-'));
  const file = path.join(dir, 'track.mp3');
  try {
    await writeFile(file, bytes);
    const line = await active.ask(file);
    const parsed = JSON.parse(line);
    if (!parsed || parsed.error) {
      return { status: parsed?.error === 'unavailable' ? 503 : 502, body: { labels: [], error: parsed?.error || 'failed' } };
    }
    const labels = Array.isArray(parsed.labels) ? parsed.labels : [];
    return { status: 200, body: { labels } };
  } catch {
    return { status: 502, body: { labels: [], error: 'failed' } };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
