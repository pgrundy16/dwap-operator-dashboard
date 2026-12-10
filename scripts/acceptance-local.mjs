// Local synthetic evidence only. Never contacts a deployed service.
import { spawnSync } from 'node:child_process';
const revision = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
console.log(`Candidate ${revision}; LOCAL evidence; ${new Date().toISOString()}`);
let failed = false;
for (const [command, args] of [['npm', ['test']], ['npm', ['run', 'build']], ['npm', ['run', 'build', '--prefix', 'test-fixtures/booking-site']], ['git', ['diff', '--check']]]) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  const pass = result.status === 0;
  failed ||= !pass;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${command} ${args.join(' ')}`);
  if (!pass) console.log('Inspect this command locally; output omitted to avoid sharing configuration.');
}
process.exitCode = failed ? 1 : 0;
