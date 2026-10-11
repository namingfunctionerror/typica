import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const [version, requestedChannel] = process.argv.slice(2);
const files = [
  'package.json',
  'apps/web/package.json',
  'apps/api/package.json',
  'packages/typing-core/package.json',
  'packages/contracts/package.json',
];
const packages = await Promise.all(
  files.map(async (file) => JSON.parse(await readFile(path.join(root, file), 'utf8'))),
);
const channel = requestedChannel ?? packages[0].releaseChannel;
if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version ?? '') || version === '0.0.0') {
  throw new Error(
    'Use a numeric release version starting at 0.1.0: npm run version:set -- 0.1.1 [alpha|beta|stable]',
  );
}
if (version.startsWith('0.0.') || !['alpha', 'beta', 'stable'].includes(channel)) {
  throw new Error('The earliest release is 0.1.0. Valid channels: alpha, beta, stable.');
}
const lockFile = path.join(root, 'package-lock.json');
const lock = JSON.parse(await readFile(lockFile, 'utf8'));
const workspaceNames = new Set(packages.slice(1).map((pkg) => pkg.name));
packages[0].releaseChannel = channel;
lock.version = version;
for (let i = 0; i < files.length; i++) {
  packages[i].version = version;
  for (const group of [
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'optionalDependencies',
  ]) {
    for (const [name, range] of Object.entries(packages[i][group] ?? {})) {
      if (workspaceNames.has(name) && range !== '*') packages[i][group][name] = version;
    }
  }
  const location = i === 0 ? '' : path.dirname(files[i]);
  if (lock.packages[location]) {
    lock.packages[location].version = version;
    for (const group of [
      'dependencies',
      'devDependencies',
      'peerDependencies',
      'optionalDependencies',
    ]) {
      if (packages[i][group]) lock.packages[location][group] = packages[i][group];
    }
  }
}
await Promise.all(
  files.map((file, i) =>
    writeFile(path.join(root, file), JSON.stringify(packages[i], null, 2) + '\n'),
  ),
);
await writeFile(lockFile, JSON.stringify(lock, null, 2) + '\n');
console.log(
  `Typica ${version} (${channel}). Manifests updated; no Git or deployment actions performed.`,
);
