import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'src');
const manifestsDir = join(root, 'manifests');
const distDir = join(root, 'dist');

const args = process.argv.slice(2);
const shouldZip = args.includes('--zip');
const targetArg = args.find(arg => !arg.startsWith('-'));
const targets = targetArg ? [targetArg] : ['chrome', 'firefox'];

for (const target of targets) {
  if (target !== 'chrome' && target !== 'firefox') {
    console.error(`Unknown target "${target}". Expected "chrome" or "firefox".`);
    process.exit(1);
  }
}

mkdirSync(distDir, { recursive: true });

for (const target of targets) {
  const outDir = join(distDir, target);
  const manifestPath = join(manifestsDir, `${target}.json`);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  cpSync(srcDir, outDir, { recursive: true });
  cpSync(manifestPath, join(outDir, 'manifest.json'));

  console.log(`Built ${target} extension -> dist/${target}`);

  if (shouldZip) {
    const label = target === 'chrome' ? 'Chrome' : 'Firefox';
    const zipName = `GitHub-Image-Viewer-${label}-${manifest.version}.zip`;
    const zipPath = join(distDir, zipName);
    rmSync(zipPath, { force: true });

    if (process.platform === 'win32') {
      execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          `Compress-Archive -Path '${outDir}\\*' -DestinationPath '${zipPath}' -Force`,
        ],
        { stdio: 'inherit' },
      );
    } else {
      execFileSync('zip', ['-r', '-q', zipPath, '.'], { cwd: outDir, stdio: 'inherit' });
    }

    console.log(`Packaged ${target} zip -> dist/${zipName}`);
  }
}
