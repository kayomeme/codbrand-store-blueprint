/**
 * browser.mjs — starts the browser live-check.mjs drives, in a fresh folder of the system's temp folder, and removes
 * that folder however the script ends. You never run it yourself.
 *
 *   const { profile, close } = startBrowser('live-check', chrome, ['--headless=new', …]);   … await close();
 *
 * A second small process, the keeper, starts the browser and waits. When the script ends — done, on an error, by Ctrl+C,
 * killed — the pipe between them closes: the keeper ends the browser, then removes the folder. A browser that was just
 * ended keeps its files a moment (measured on a busy Windows computer: 34 seconds), so it tries again for 1 minute — no
 * longer: started from PowerShell, the keeper holds the script's output open, and who reads it to its end waits for both.
 * What it could not remove, or was killed before it could, a later start removes: only a folder of this script's name,
 * holding a browser's files, over 1 hour old, that no running program uses.
 */
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const THIS_FILE = fileURLToPath(import.meta.url);

export function startBrowser(name, browser, args) {
  const profile = mkdtempSync(join(tmpdir(), `${name}-`));
  const keeper = spawn(process.execPath, [THIS_FILE, name, profile, resolve(browser), `--user-data-dir=${profile}`, ...args],
    { cwd: tmpdir(), detached: true, stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
  keeper.stdin.on('error', () => { /* it ended first */ });
  keeper.unref();
  keeper.stdin.unref();
  // Done when the folder is gone; after 5 seconds the keeper goes on alone.
  const close = () => new Promise((done) => { keeper.once('exit', done); setTimeout(done, 5000); keeper.stdin.end(); });
  return { profile, close };
}

function removeLeft(name) {
  // Windows refuses to rename a folder while a program has a file of it open; elsewhere the running programs' command
  // lines name it (-ww: whole, not cut at the screen's width). They cannot be read: this throws, nothing is removed.
  const running = process.platform === 'win32' ? '' : execFileSync('ps', ['-A', '-ww', '-o', 'args'], { encoding: 'utf8', maxBuffer: 1e8 });
  const ours = new RegExp(`^${name}-\\w{6}(-left)*$`);
  for (const entry of readdirSync(tmpdir()).filter((e) => ours.test(e) && !running.includes(e))) {
    const folder = join(tmpdir(), entry);
    try {
      if (!existsSync(join(folder, 'Default')) || Date.now() - statSync(folder).mtimeMs < 3600e3) continue;
      renameSync(folder, `${folder}-left`);
      rmSync(`${folder}-left`, { recursive: true, force: true });
    } catch { /* in use */ }
  }
}

// The keeper.
if (process.argv[1] === THIS_FILE) {
  const [name, profile, exe, ...args] = process.argv.slice(2);
  // Its own temporary files go in the folder too (TEMP and TMP: Windows). Measured there: each start left a half-done
  // download of 0.2 MB beside the folder.
  const browser = spawn(exe, args, { stdio: 'ignore', env: { ...process.env, TEMP: profile, TMP: profile } });
  browser.on('error', () => { /* the script says that it did not start */ });
  try { removeLeft(name); } catch { /* at the next start */ }
  try { for await (const _ of process.stdin); } catch { /* the script was killed */ }
  if (browser.exitCode === null && browser.signalCode === null) {
    // On Windows, ending the browser alone leaves its child processes, which keep the folder's files open.
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(browser.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    browser.kill('SIGKILL');
  }
  for (const end = Date.now() + 60e3; Date.now() < end; await new Promise((r) => setTimeout(r, 500))) {
    try { rmSync(profile, { recursive: true, force: true }); break; } catch { /* still held */ }
  }
}
