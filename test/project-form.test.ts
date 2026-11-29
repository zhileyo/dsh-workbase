import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { renderToStaticMarkup } from 'react-dom/server';

test('项目两种提交路径只校验当前模式，隐藏必填字段不拦截提交', async () => {
  const output = await build({ entryPoints: ['src/client/Workbase.tsx'], bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', write: false, external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/*'] });
  for (const mode of ['existing', 'new']) {
    const seeds: unknown[] = ['/existing', 'new-project', mode, false];
    const require = createRequire(import.meta.url);
    const react = require('react');
    const module = { exports: {} as { AddProject(props: any): any } };
    runInNewContext(output.outputFiles[0]!.text, {
      module, exports: module.exports,
      require: (id: string) => id === 'react' ? { ...react, useRef: (current: unknown) => ({ current }),
        useState: (initial: unknown) => [seeds.length ? seeds.shift() : initial, () => {}] } : require(id),
    });
    let called: unknown[] | undefined, closed = false;
    const tree = module.exports.AddProject({ api: { pickDirectory: async () => null }, root: '/root', busy: false,
      save: async (...args: unknown[]) => { called = args; return true; }, onClose: () => { closed = true; } });
    const html = renderToStaticMarkup(tree);
    const inputs = [...html.matchAll(/<input\b[^>]*>/g)].map(m => m[0]);
    assert.equal(inputs.filter(i => i.includes('required') && !i.includes('disabled')).length, 1);
    assert.ok(inputs[mode === 'existing' ? 1 : 0]!.includes('disabled'));
    tree.props.onSubmit({ preventDefault() {} });
    await Promise.resolve();
    assert.deepEqual(called, mode === 'existing' ? ['/existing', undefined] : ['/root', 'new-project']);
    assert.equal(closed, true);
  }
});

test('添加项目不显示初始化配置，失败保留表单且重复提交只执行一次', async () => {
  const output = await build({ entryPoints: ['src/client/Workbase.tsx'], bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', write: false, external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/*'] });
  for (const mode of ['existing', 'new']) {
    const seeds: unknown[] = ['/existing', 'new-project', mode, false];
    const require = createRequire(import.meta.url), react = require('react');
    const module = { exports: {} as { AddProject(props: any): any } };
    runInNewContext(output.outputFiles[0]!.text, {
      module, exports: module.exports,
      require: (id: string) => id === 'react' ? { ...react, useRef: (current: unknown) => ({ current }),
        useState: (initial: unknown) => [seeds.length ? seeds.shift() : initial, () => {}] } : require(id),
    });
    const calls: unknown[][] = [];
    let resolve!: (ok: boolean) => void, closed = false;
    const tree = module.exports.AddProject({ api: {}, root: '/root', busy: false,
      save: (...args: unknown[]) => { calls.push(args); return new Promise<boolean>(done => { resolve = done; }); },
      onClose: () => { closed = true; } });
    const html = renderToStaticMarkup(tree);
    assert.doesNotMatch(html, /初始化模板|初始化 Git|提交规则|将创建的文件/);
    tree.props.onSubmit({ preventDefault() {} });
    tree.props.onSubmit({ preventDefault() {} });
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.[0], mode === 'new' ? '/root' : '/existing');
    assert.equal(calls[0]?.[1], mode === 'new' ? 'new-project' : undefined);
    assert.equal(calls[0]?.length, 2);
    resolve(false); await Promise.resolve(); await Promise.resolve();
    assert.equal(closed, false);
    tree.props.onSubmit({ preventDefault() {} });
    assert.equal(calls.length, 2);
    resolve(true); await Promise.resolve(); await Promise.resolve();
    assert.equal(closed, true);
  }
});

test('创建表单只传位置与名称，由服务端读取已保存默认值', async () => {
  const output = await build({ entryPoints: ['src/client/Workbase.tsx'], bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', write: false, external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/*'] });
  for (const mode of ['existing', 'new']) {
    const seeds: unknown[] = ['/existing', 'new-project', mode, false];
    const require = createRequire(import.meta.url), react = require('react');
    const module = { exports: {} as { AddProject(props: any): any } };
    runInNewContext(output.outputFiles[0]!.text, {
      module, exports: module.exports,
      require: (id: string) => id === 'react' ? { ...react, useRef: (current: unknown) => ({ current }),
        useState: (initial: unknown) => [seeds.length ? seeds.shift() : initial, () => {}] } : require(id),
    });
    let called: unknown[] | undefined;
    const tree = module.exports.AddProject({ api: {}, root: '/root', busy: false,
      save: async (...args: unknown[]) => { called = args; return true; }, onClose() {} });
    tree.props.onSubmit({ preventDefault() {} }); await Promise.resolve();
    assert.deepEqual(called, mode === 'new' ? ['/root', 'new-project'] : ['/existing', undefined]);
  }
});

test('克隆远程仓库页签：位置与目录名跟随设置，地址必填、目录名自动取仓库名、地址不合法不提交、失败保留表单', async () => {
  const output = await build({ entryPoints: ['src/client/Workbase.tsx'], bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', write: false, external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/*'] });
  const require = createRequire(import.meta.url), react = require('react');
  const mount = (url: string, clone: (...args: unknown[]) => Promise<boolean>, describedBy?: string, error = '', root = '/root') => {
    // 前四个 seed 属于已有两种模式，后面两个是克隆面板的：地址、字段错误；克隆位置与目录名不再有输入框。
    const seeds: unknown[] = ['/existing', 'new-project', 'clone', false, url, error];
    const module = { exports: {} as { AddProject(props: any): any } };
    runInNewContext(output.outputFiles[0]!.text, { module, exports: module.exports,
      require: (id: string) => id === 'react' ? { ...react, useRef: (current: unknown) => ({ current }),
        useState: (initial: unknown) => [seeds.length ? seeds.shift() : initial, () => {}] } : require(id) });
    let closed = false;
    const tree = module.exports.AddProject({ api: {}, root, busy: false, save: async () => true, clone, onClose: () => { closed = true; }, describedBy });
    return { tree, html: renderToStaticMarkup(tree), closed: () => closed };
  };
  const calls: unknown[][] = [];
  let fail = true;
  const form = mount('https://github.com/org/repo.git', async (...args) => { calls.push(args); return !fail; });
  assert.ok(form.html.includes('克隆远程仓库'));
  assert.ok(form.html.includes('add-project-clone'));
  assert.ok(form.html.includes('将克隆到 /root/repo'));
  // 帮助文案只说落点：不再解释补齐规则与私有仓库凭据。
  assert.ok(!form.html.includes('私有仓库请先在本机配置'));
  assert.ok(!form.html.includes('克隆完成后按'));
  // 位置与目录名不再是字段：只剩地址一个必填输入。
  assert.ok(!form.html.includes('>克隆到<'));
  assert.ok(!form.html.includes('>目录名<'));
  assert.equal([...form.html.matchAll(/<input\b[^>]*required(?![^>]*disabled)[^>]*>/g)].length, 1);
  // Windows 根目录用反斜杠拼接，不显示成 `D:\Projects/repo` 这种混用。
  const win = mount('https://github.com/org/repo.git', async () => true, undefined, '', 'D:\\Projects');
  assert.ok(win.html.includes('将克隆到 D:\\Projects\\repo'));
  form.tree.props.onSubmit({ preventDefault() {} }); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  // 组件在 vm 上下文里创建对象，跨 realm 的 deepEqual 会因原型不同失败，按 JSON 比较。
  assert.equal(JSON.stringify(calls), JSON.stringify([[{ url: 'https://github.com/org/repo.git', parent: '/root', name: 'repo' }]]));
  assert.equal(form.closed(), false);
  fail = false;
  // clone → then → finally 三段微任务，第三次 tick 之后 submitting 才复位。
  form.tree.props.onSubmit({ preventDefault() {} }); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  assert.equal(form.closed(), true);
  // 地址不合法：不提交，错误挂在字段下方并指向弹窗的错误说明位。
  const bad = mount('file:///tmp/x', async () => { throw new Error('不应提交'); }, 'add-error', '仅支持 http、https、ssh、git 协议或 git@主机:路径 形式的地址');
  bad.tree.props.onSubmit({ preventDefault() {} }); await Promise.resolve();
  assert.ok(bad.html.includes('仅支持 http'));
  assert.ok(bad.html.includes('aria-describedby="add-error wb-clone-url-error"'));
  // 没有默认项目根目录时不提交，并提示先去设置里配好根目录。
  const unsetCalls: unknown[] = [];
  const unset = mount('https://github.com/org/repo.git', async (...args) => { unsetCalls.push(args); return true; }, undefined, '', '');
  assert.ok(unset.html.includes('设置默认项目根目录'));
  unset.tree.props.onSubmit({ preventDefault() {} }); await Promise.resolve();
  assert.equal(unsetCalls.length, 0);
});
