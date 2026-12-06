/**
 * 宿主版本矩阵：把源码放进临时目录，按 `@deepseek-ai/dsh-*` 的指定版本装依赖，
 * 依次跑类型检查、测试与构建。只做开发期验证，不进 `npm run check`。
 *
 * 用法：node tools/host-matrix.mjs [--refresh] [--version 0.2.2-rc.2]
 * --refresh 强制重装依赖；不传时沿用已有 node_modules。
 */
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const root = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const hostDeps = name => name.startsWith('@deepseek-ai/dsh-');
const args = process.argv.slice(2);
const refresh = args.includes('--refresh');
const only = args.includes('--version') ? args[args.indexOf('--version') + 1] : undefined;
if (args.includes('--help')) {
  console.log('node tools/host-matrix.mjs [--refresh] [--version <宿主版本>]');
  process.exit(0);
}

const config = JSON.parse(await readFile(path.join(root, 'tools/host-matrix.json'), 'utf8'));
const versions = config.versions.filter(version => !only || version === only);
if (!versions.length) throw new Error(`host-matrix.json 里没有 ${only ?? '(任何)'} 版本`);

const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const scripts = { ...pkg.dependencies, ...pkg.devDependencies };
if (only) for (const name of Object.keys(scripts)) if (hostDeps(name)) scripts[name] = only;

// 复制源码与构建链，不带 node_modules、dist、lib 和证据目录。
const sources = ['src', 'test', 'tsconfig.json', 'build.mjs', 'sync-ui.mjs', 'localize-ui.mjs', 'third-party.mjs',
  'release-notes-writer.mjs', 'release-notes-writer.d.mts', path.join('docs', 'ui', 'ui-directions.html')];
// 矩阵工作区是整份源码的副本（含测试夹具里的凭据形式 URL），放系统临时目录：
// 留在仓库里会被秘密扫描当成真实发现，也会让 git/IDE 一直盯着这几个目录。
const environment = path.join(tmpdir(), 'dsh-workbase-matrix');

async function prepare(version) {
  const target = path.join(environment, version);
  if (refresh) await rm(target, { recursive: true, force: true });
  // 已存在的目录只补缺失文件，避免每次重装依赖。
  for (const source of sources) {
    const destination = path.join(target, source);
    if (await stat(destination).then(() => true, () => false)) continue;
    await mkdir(path.dirname(destination), { recursive: true });
    await cp(path.join(root, source), destination, { recursive: true });
  }
  const manifest = path.join(target, 'package.json');
  if (!await stat(manifest).then(() => true, () => false)) {
    const pinned = Object.fromEntries(Object.entries(scripts)
      .map(([name, spec]) => [name, hostDeps(name) ? version : spec]));
    await writeFile(manifest, JSON.stringify({ ...pkg, name: `matrix-${version}`,
      private: true, devDependencies: pinned, scripts: {} }, null, 2));
  }
  if (refresh || !await stat(path.join(target, 'node_modules')).then(() => true, () => false)) {
    run(target, 'npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts', '--no-package-lock'], true);
  }
  return target;
}

function run(cwd, command, params, shell = false) {
  const result = spawnSync(command, params, { cwd, stdio: 'inherit', shell });
  if (result.status !== 0) throw new Error(`${command} ${params.join(' ')} 失败（退出码 ${result.status ?? result.signal}）`);
}
function node(cwd, params) { run(cwd, process.execPath, params); }

// 测试不进退出码：本机沙箱缺符号链接、sqlite3 等能力，当前版本的 `npm run check` 已经把关；
// 矩阵在这里只提供参考，重点看类型与构建在旧宿主版本上是否还成立。
const steps = [
  ['类型', true, (cwd) => node(cwd, ['node_modules/typescript/bin/tsc', '--noEmit'])],
  ['测试', false, async (cwd) => {
    const files = (await readdir(path.join(cwd, 'test'))).filter(file => file.endsWith('.test.ts'))
      .map(file => `test/${file}`);
    node(cwd, ['node_modules/tsx/dist/cli.mjs', '--test', ...files]);
  }],
  ['构建', true, (cwd) => node(cwd, ['build.mjs'])],
];

const rows = [];
for (const version of versions) {
  const row = { version, failed: false };
  try {
    const cwd = await prepare(version);
    for (const [label, required, step] of steps) {
      try { await step(cwd); row[label] = '通过'; }
      catch (error) {
        row[label] = `失败：${error instanceof Error ? error.message.split('\n')[0] : error}`;
        if (required) row.failed = true;
      }
    }
  } catch (error) {
    row.类型 = row.测试 = row.构建 = '未跑（准备失败）';
    row.说明 = error instanceof Error ? error.message : String(error);
    row.failed = true;
  }
  rows.push(row);
}

for (const row of rows)
  console.log(`${row.version}\t类型 ${row.类型}\t测试 ${row.测试}\t构建 ${row.构建}${row.说明 ? `\t${row.说明}` : ''}`);
process.exit(rows.some(row => row.failed) ? 1 : 0);
