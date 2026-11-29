import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const command = process.execPath;
const children = [
  ['Node server', [join(root, 'server/index.ts')]],
  ['Vite', [join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1']],
].map(([name, args]) => ({ name, child: spawn(command, args, { cwd: root, stdio: 'inherit' }) }));

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const { child } of children) child.kill('SIGTERM');
  process.exitCode = code;
}

for (const { name, child } of children) {
  child.on('exit', (code, signal) => {
    if (stopping) return;
    console.error(`${name} exited (${signal ?? code}).`);
    stop(code ?? 1);
  });
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
