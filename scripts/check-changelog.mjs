import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';
import process from 'node:process';

const root = new URL('../', import.meta.url);
const [packageText, lockText, changelog] = await Promise.all(
  ['package.json', 'package-lock.json', 'CHANGELOG.md'].map(file => readFile(new URL(file, root), 'utf8')),
);
const { version } = JSON.parse(packageText);
const lock = JSON.parse(lockText);
if (lock.version !== version || lock.packages?.['']?.version !== version) {
  throw new Error('package.json 与 package-lock.json 的版本号不一致，请同步更新。');
}

const headings = [...changelog.matchAll(/^## (.+)\r?$/gm)];
const versions = new Set();
for (const [index, heading] of headings.entries()) {
  const title = heading[1].trim();
  if (title === '未发布' && index === 0) continue;
  const release = /^(\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?) - (\d{4}-\d{2}-\d{2})$/.exec(title);
  if (!release) throw new Error(`更新日志标题格式应为「## 版本号 - YYYY-MM-DD」：${title}`);
  if (versions.size === 0 && release[1] !== version) {
    throw new Error(`请先在 CHANGELOG.md 顶部补充 ${version} 的更新日志，汇总上一版本至本次升版前的修改。`);
  }
  if (versions.has(release[1])) throw new Error(`更新日志存在重复版本：${release[1]}`);
  const notes = changelog.slice(heading.index + heading[0].length, headings[index + 1]?.index);
  if (!/^[-*] \S.+/m.test(notes)) throw new Error(`${release[1]} 的更新日志缺少修改条目。`);
  versions.add(release[1]);
}
if (!versions.has(version)) throw new Error(`CHANGELOG.md 缺少当前版本 ${version} 的更新日志。`);
process.stdout.write(`更新日志检查通过：v${version}\n`);
