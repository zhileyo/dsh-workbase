/**
 * 将宿主兼容声明同步到当前安装的 DeepSeek Harness 版本。
 * 用法：node tools/host-sync.mjs [--version <版本>] [--no-install] [--dry-run] [--quiet]
 */
import { spawnSync } from 'node:child_process';
import { access, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const options = { version: '', install: true, dryRun: false, quiet: false };
for (let index = 0; index < args.length; index++) {
  const key = args[index];
  if (key === '--version') {
    if (!args[index + 1] || args[index + 1].startsWith('--')) throw new Error('--version 缺少版本号');
    options.version = args[++index];
  } else if (key === '--no-install') options.install = false;
  else if (key === '--dry-run') options.dryRun = true;
  else if (key === '--quiet') options.quiet = true;
  else if (key === '--help') {
    console.log('node tools/host-sync.mjs [--version <版本>] [--no-install] [--dry-run] [--quiet]');
    process.exit(0);
  } else throw new Error(`未知参数：${key}`);
}

const semver = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
function runCommand(command, args, spawnOptions = {}) {
  if (process.platform === 'win32') {
    return spawnSync(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', [command, ...args].join(' ')], spawnOptions);
  }
  return spawnSync(command, args, spawnOptions);
}
function installedHostVersion() {
  if (options.version) return options.version;
  if (process.env.DSH_HOST_VERSION) return process.env.DSH_HOST_VERSION;
  const result = runCommand('dsh', ['--version'], { encoding: 'utf8', timeout: 15000 });
  if (result.error || result.status !== 0) return null;
  const line = String(result.stdout ?? '').split(/\r?\n/).map(item => item.trim()).find(Boolean);
  return line && semver.test(line) ? line : null;
}

const target = installedHostVersion();
if (!target) {
  if (!options.quiet) console.log('未检测到可用的 dsh 版本，跳过宿主兼容声明同步。');
  process.exit(0);
}
if (!semver.test(target)) throw new Error(`宿主版本号无效：${target}`);

const packagePath = path.join(root, 'package.json');
const lockPath = path.join(root, 'package-lock.json');
const matrixPath = path.join(root, 'tools/host-matrix.json');
const packageText = await readFile(packagePath, 'utf8');
const packageJson = JSON.parse(packageText);
const current = packageJson.dsh?.compatibility?.dsh;
if (typeof current !== 'string') throw new Error('package.json 缺少 dsh.compatibility.dsh');
const hostDeps = Object.keys(packageJson.devDependencies ?? {}).filter(name => name.startsWith('@deepseek-ai/dsh-'));
const staleDeps = hostDeps.filter(name => packageJson.devDependencies[name] !== target);
if (current === target && staleDeps.length === 0) {
  if (!options.quiet) console.log(`宿主兼容声明已是最新：${target}`);
  process.exit(0);
}

const semverRange = /^[~^]?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
function hostDependencyRange(name) {
  const result = runCommand('npm', ['view', `@deepseek-ai/dsh@${target}`, `dependencies.${name}`, '--json'],
    { encoding: 'utf8', timeout: 20000 });
  if (result.error || result.status !== 0) return null;
  try {
    const value = JSON.parse(String(result.stdout ?? '').trim());
    return typeof value === 'string' && semverRange.test(value) ? value : null;
  } catch { return null; }
}
// 宿主 vendor 的 Cordis 与 loader 版本不在 dsh-* 命名空间内，需从宿主包的依赖声明读取；
// 查询失败不阻塞构建，仅保留当前声明并提示人工核对。
const vendorTargets = new Map();
if (current !== target) {
  for (const name of ['@deepseek-ai/cordis', '@deepseek-ai/cordis-plugin-loader']) {
    const range = hostDependencyRange(name);
    if (range) vendorTargets.set(name, range);
    else if (!options.quiet) console.warn(`无法从 npm 读取宿主依赖 ${name} 的目标版本，保留当前声明。`);
  }
}
const vendorChanges = [];
for (const [name, range] of vendorTargets) {
  for (const field of ['devDependencies', 'peerDependencies']) {
    if (field === 'peerDependencies' && name !== '@deepseek-ai/cordis') continue;
    if (!packageJson[field] || !Object.hasOwn(packageJson[field], name)) continue;
    if (packageJson[field][name] !== range) vendorChanges.push({ field, name, range });
  }
}

const changes = [];
if (current !== target) changes.push(`compatibility.dsh: ${current} -> ${target}`);
if (staleDeps.length) changes.push(`${staleDeps.length} 个 @deepseek-ai/dsh-* devDeps -> ${target}`);
for (const change of vendorChanges) changes.push(`${change.field}.${change.name}: ${packageJson[change.field][change.name]} -> ${change.range}`);
if (options.dryRun) {
  console.log(`[dry-run] 宿主要求 ${target}：\n- ${changes.join('\n- ')}`);
  process.exit(0);
}

packageJson.dsh.compatibility.dsh = target;
for (const name of staleDeps) packageJson.devDependencies[name] = target;
for (const change of vendorChanges) packageJson[change.field][change.name] = change.range;
let originalLock = null;
try { originalLock = await readFile(lockPath, 'utf8'); } catch {}
await writeFile(packagePath, JSON.stringify(packageJson, null, 2) + '\n');

if (staleDeps.length > 0 || vendorChanges.length > 0) {
  if (options.install) {
    const result = runCommand('npm', ['install', '--no-audit', '--no-fund'], { cwd: root, stdio: 'inherit' });
    if (result.error || result.status !== 0) {
      await writeFile(packagePath, packageText);
      if (originalLock !== null) await writeFile(lockPath, originalLock);
      console.error(`宿主依赖安装失败，已回滚 package.json${originalLock !== null ? ' 与 package-lock.json' : ''}。`);
      process.exit(1);
    }
  } else {
    console.warn('已更新声明但未安装依赖；请运行 npm install 同步 package-lock.json 与 node_modules。');
  }
}

const matrixText = await readFile(matrixPath, 'utf8');
const matrix = JSON.parse(matrixText);
const previousVersions = Array.isArray(matrix.versions) ? matrix.versions : [];
matrix.versions = [target, ...previousVersions.filter(version => version !== target)].slice(0, 2);
await writeFile(matrixPath, JSON.stringify(matrix, null, 2) + '\n');

// 只替换当前版本声明；HOST-COMPATIBILITY 的历史核对段落保留原样。
// 新宿主若调整 Cordis/loader 版本，vendorTargets 会同步 package.json 中的声明；README/AGENTS 的 Cordis 行仍需人工复核。
const replacements = [
  ['README.md', text => text.replaceAll(current, target)],
  ['AGENTS.md', text => text.replaceAll(current, target)],
  ['docs/HOST-COMPATIBILITY.md', text => text
    .replaceAll(`当前兼容声明与 devDeps 已对齐 \`${current}\``, `当前兼容声明与 devDeps 已对齐 \`${target}\``)
    .replaceAll(`工作台兼容声明与 devDeps 已对齐 \`${current}\``, `工作台兼容声明与 devDeps 已对齐 \`${target}\``)],
];
for (const [relative, update] of replacements) {
  const filename = path.join(root, relative);
  try {
    await access(filename);
  } catch { continue; }
  const before = await readFile(filename, 'utf8');
  const after = update(before);
  if (after !== before) await writeFile(filename, after);
}

console.log(`宿主兼容声明已同步到 ${target}；请复核 docs/HOST-COMPATIBILITY.md 的验证记录与开发日志。`);
