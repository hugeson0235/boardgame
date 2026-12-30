import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SHOTS = fileURLToPath(new URL('../../test-results/visual-audit/', import.meta.url));
const git = (...args: string[]) => execFileSync('git', args, { cwd: fileURLToPath(new URL('../../', import.meta.url)), encoding: 'utf8' }).trim();

/** After every run, says which commit each audit picture shows and when it was taken, so an old one is never taken for a new one. */
export default function writeManifest() {
  mkdirSync(SHOTS, { recursive: true });
  const started = new Date();
  const commit = git('rev-parse', 'HEAD');
  const changed = git('status', '--porcelain', '--untracked-files=no') !== '';
  return () => {
    const files = readdirSync(SHOTS);
    const shots = files.filter((name) => name.endsWith('.png')).map((name) => {
      const taken = statSync(SHOTS + name).mtime;
      return { name, taken: taken.toISOString(), thisRun: taken >= started };
    });
    const lightness = Object.fromEntries(files.filter((name) => /^lightness-.*\.json$/.test(name))
      .map((name) => [name.slice(10, -5), JSON.parse(readFileSync(SHOTS + name, 'utf8'))]));
    writeFileSync(`${SHOTS}manifest.json`, `${JSON.stringify({ commit, uncommittedChanges: changed, started: started.toISOString(), lightness, shots }, null, 2)}\n`);
  };
}
