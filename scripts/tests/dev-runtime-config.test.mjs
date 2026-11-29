import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'

// Run the actual CLI with only OS/network boundaries replaced. No Docker or DB calls escape.
function cli(script, scenario = 'ok') {
  const setup = `
    import cp from 'node:child_process';
    import fs from 'node:fs';
    import { syncBuiltinESMExports } from 'node:module';
    import { EventEmitter } from 'node:events';
    const scenario = ${JSON.stringify(scenario)};
    const readFile = fs.readFileSync;
    fs.readFileSync = (file, ...args) => {
      const normalized = String(file).replaceAll('\\\\', '/');
      if (normalized.endsWith('/backend/.env')) {
        return 'DATABASE_URL=mysql://fixture:fixture@127.0.0.1:3306/daodao_dev';
      }
      if (normalized.endsWith('/.env')) {
        if (scenario === 'root-env') return 'BACKEND_PORT="4218" # fixture host port';
        throw Object.assign(new Error('fixture has no root env'), { code: 'ENOENT' });
      }
      return readFile(file, ...args);
    };
    delete process.env.DATABASE_URL;
    delete process.env.BACKEND_PORT;
    if (scenario === 'override') process.env.BACKEND_PORT = '4217';
    if (scenario === 'invalid-port') process.env.BACKEND_PORT = '0';
    if (scenario === 'cancel') process.env.DEV_READY_TIMEOUT_MS = '1000';
    const record = (value) => console.log('BOUNDARY:' + JSON.stringify(value));
    cp.spawn = (command, args, options) => {
      record({args, port: options.env?.PORT, api: options.env?.VITE_API_BASE_URL});
      const child = new EventEmitter(); child.exitCode = null; child.signalCode = null;
      child.kill = () => { record({killed: args}); child.exitCode = 0; return true; };
      process.nextTick(() => {
        if (args.includes('watch') || args.some(a => a.includes('vite.js'))) {
          if (scenario === 'spawn-error') { child.emit('error', new Error('ENOENT')); }
          else if (scenario === 'cancel') { process.emit('SIGINT'); }
          else if ((scenario === 'backend-fail' && args.includes('watch')) || (scenario === 'vite-fail' && args.some(a => a.includes('vite.js')))) {
            child.exitCode = 7; child.emit('exit', 7, null);
          }
        } else { child.exitCode = 0; child.emit('exit', 0, null); child.emit('close', 0, null); }
      });
      return child;
    };
    cp.execFileSync = (command, args) => {
      record({args});
      if (command === 'git') return 'test-sha';
      if (scenario === 'docker-fail' && (command === 'docker' || args.includes('scripts/docker-compose.mjs'))) {
        throw new Error('Docker daemon unavailable');
      }
      if (args.includes('status')) {
        if (scenario === 'pending' || scenario === 'migration-error') {
          const e = new Error('status failed');
          e.stdout = scenario === 'pending' ? 'Following migration have not yet been applied: new_migration' : '';
          e.stderr = scenario === 'pending' ? '' : 'P1001 cannot reach database'; throw e;
        }
        return 'Database schema is up to date!';
      }
      return args.includes('--services') ? (scenario === 'postgres-down' ? '' : 'postgres') : 'running';
    };
    syncBuiltinESMExports();
    const seen = new Set();
    globalThis.fetch = async (url) => {
      record({url: String(url)});
      await new Promise(r => setImmediate(r));
      const isBackend = String(url).endsWith('/ready');
      const alreadyRunning = scenario === 'existing' || (scenario === 'backend-running' && isBackend) || (scenario === 'admin-running' && !isBackend);
      if (${JSON.stringify(script)} === 'start-dev-all.mjs' && !seen.has(url) && !alreadyRunning) {
        seen.add(url); throw new Error('not started');
      }
      if (scenario === 'cancel') return {ok: false, status: 503};
      return {ok: scenario !== 'http-fail', status: scenario === 'http-fail' ? 503 : 200};
    };
    await import(${JSON.stringify(new URL(`../${script}`, import.meta.url).href)});
  `
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', setup], {
    encoding: 'utf8', timeout: 10000,
    env: { ...process.env, PORT: '3001', DEV_READY_TIMEOUT_MS: '15' }
  })
  assert.ifError(result.error)
  const events = result.stdout.split(/\r?\n/).filter(s => s.startsWith('BOUNDARY:')).map(s => JSON.parse(s.slice(9)))
  return { ...result, events, output: result.stdout + result.stderr }
}

test('startup injects host PORT and aligned Vite API, probes ready before success', () => {
  const r = cli('start-dev-all.mjs')
  assert.equal(r.status, 0, r.output)
  assert.equal(r.events.find(e => e.args?.includes('watch'))?.port, '39217')
  assert.equal(r.events.find(e => e.args?.some(a => a.includes('vite.js')))?.api, 'http://127.0.0.1:39217/api')
  assert.ok(r.events.some(e => e.url === 'http://127.0.0.1:39217/ready'))
  assert.match(r.output, /已就绪/)
})

for (const scenario of ['pending', 'migration-error', 'backend-fail', 'vite-fail', 'spawn-error', 'http-fail']) {
  test(`startup fails closed for ${scenario}`, () => {
    const r = cli('start-dev-all.mjs', scenario)
    assert.notEqual(r.status, 0, r.output)
    assert.doesNotMatch(r.output, /已就绪|已请求启动/)
    assert.ok(!r.events.some(e => e.args?.includes('deploy')))
    if (['pending', 'migration-error'].includes(scenario)) {
      assert.ok(!r.events.some(e => e.args?.includes('watch')))
    }
    if (scenario === 'pending') assert.match(r.output, /迁移.*审查|审查.*迁移/)
    if (scenario === 'vite-fail') assert.ok(r.events.some(e => e.killed?.includes('watch')))
  })
}

for (const [scenario, expectedWatch, expectedVite] of [
  ['existing', false, false],
  ['backend-running', false, true],
  ['admin-running', true, false]
]) {
  test(`startup reuses healthy services for ${scenario}`, () => {
    const r = cli('start-dev-all.mjs', scenario)
    assert.equal(r.status, 0, r.output)
    assert.equal(r.events.some(e => e.args?.includes('watch')), expectedWatch)
    assert.equal(r.events.some(e => e.args?.some(a => a.includes('vite.js'))), expectedVite)
    assert.match(r.output, /已就绪/)
  })
}

test('startup does not invoke Docker or deploy migrations', () => {
  const r = cli('start-dev-all.mjs')
  assert.ok(!r.events.some(e => e.args?.some(a => ['deploy', 'up', 'restart', 'start'].includes(a))), r.output)
  assert.ok(r.events.some(e => e.args?.includes('status')))
  assert.ok(!r.events.some(e => e.args?.includes('scripts/docker-compose.mjs')))
})

test('root env port drives host processes when shell has no BACKEND_PORT', () => {
  const r = cli('start-dev-all.mjs', 'root-env')
  assert.equal(r.status, 0, r.output)
  assert.equal(r.events.find(e => e.args?.includes('watch'))?.port, '4218')
})

test('shell BACKEND_PORT overrides root env for both child processes and status', () => {
  const r = cli('start-dev-all.mjs', 'override')
  assert.equal(r.status, 0, r.output)
  assert.equal(r.events.find(e => e.args?.includes('watch'))?.port, '4217')
  assert.equal(r.events.find(e => e.args?.some(a => a.includes('vite.js')))?.api, 'http://127.0.0.1:4217/api')
  assert.ok(cli('dev-status.mjs', 'override').events.some(e => e.url === 'http://127.0.0.1:4217/ready'))
})

test('invalid port prevents all process and database checks', () => {
  const r = cli('start-dev-all.mjs', 'invalid-port')
  assert.notEqual(r.status, 0)
  assert.equal(r.events.length, 0)
})

test('cancellation stops readiness polling immediately and never starts Vite', () => {
  const r = cli('start-dev-all.mjs', 'cancel')
  assert.notEqual(r.status, 0)
  assert.ok(!r.events.some(e => e.args?.some(a => a.includes('vite.js'))))
  assert.equal(r.events.filter(e => e.url).length, 3, r.output)
})

test('status probes configured host port', () => {
  const r = cli('dev-status.mjs')
  assert.equal(r.status, 0, r.output)
  assert.ok(r.events.some(e => e.url === 'http://127.0.0.1:39217/ready'))
})

for (const scenario of ['pending', 'http-fail']) {
  test(`status exits nonzero for ${scenario}`, () => {
    const r = cli('dev-status.mjs', scenario)
    assert.notEqual(r.status, 0, r.output)
    if (scenario === 'docker-fail') assert.match(r.output, /Docker 不可用/)
  })
}
