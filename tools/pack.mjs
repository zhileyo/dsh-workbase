// 出包：先构建，再 npm pack，最后按 tarball 的 SHA-256 前 8 位改名。
// 改名不是洁癖：profile 用 pnpm hoisted，同版本同路径的 tarball 会复用上一次的安装内容。
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, renameSync, rmSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

execFileSync('npm run build', { stdio: 'inherit', shell: true });
execFileSync('npm pack', { stdio: 'inherit', shell: true });

const packed = `dsh-workbase-${version}.tgz`;
const digest = createHash('sha256').update(readFileSync(packed)).digest('hex').slice(0, 8);
const target = `dsh-workbase-${version}-${digest}.tgz`;

rmSync(target, { force: true });
renameSync(packed, target);
console.log(target);
