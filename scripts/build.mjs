import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash, createPublicKey, createSign, generateKeyPairSync } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'src');
const manifestsDir = join(root, 'manifests');
const distDir = join(root, 'dist');

const args = process.argv.slice(2);
const shouldPackage = args.includes('--zip') || args.includes('--package');
const targetArg = args.find(arg => !arg.startsWith('-'));
const targets = targetArg ? [targetArg] : ['chrome', 'firefox'];

for (const target of targets) {
  if (target !== 'chrome' && target !== 'firefox') {
    console.error(`Unknown target "${target}". Expected "chrome" or "firefox".`);
    process.exit(1);
  }
}

function encodeVarint(value) {
  const bytes = [];
  let n = value >>> 0;
  while (n >= 0x80) {
    bytes.push((n & 0x7f) | 0x80);
    n >>>= 7;
  }
  bytes.push(n);
  return Buffer.from(bytes);
}

function encodeLengthDelimited(fieldNumber, payload) {
  const tag = encodeVarint((fieldNumber << 3) | 2);
  const length = encodeVarint(payload.length);
  return Buffer.concat([tag, length, payload]);
}

function getOrCreateSigningKey(keyPath) {
  if (existsSync(keyPath)) {
    const privatePem = readFileSync(keyPath, 'utf8');
    const publicDer = createPublicKey(privatePem).export({ type: 'spki', format: 'der' });
    return { privatePem, publicDer };
  }
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  writeFileSync(keyPath, privateKey, { mode: 0o600 });
  return { privatePem: privateKey, publicDer: publicKey };
}

function buildCrx3(zipBuffer, keyPath) {
  const { privatePem, publicDer } = getOrCreateSigningKey(keyPath);
  const crxId = createHash('sha256').update(publicDer).digest().subarray(0, 16);
  const signedHeaderData = encodeLengthDelimited(1, crxId);

  const signedHeaderLen = Buffer.alloc(4);
  signedHeaderLen.writeUInt32LE(signedHeaderData.length, 0);

  const signer = createSign('RSA-SHA256');
  signer.update(Buffer.from('CRX3 SignedData\x00', 'utf8'));
  signer.update(signedHeaderLen);
  signer.update(signedHeaderData);
  signer.update(zipBuffer);
  const signature = signer.sign(privatePem);

  const asymmetricKeyProof = Buffer.concat([
    encodeLengthDelimited(1, publicDer),
    encodeLengthDelimited(2, signature),
  ]);

  const crxFileHeader = Buffer.concat([
    encodeLengthDelimited(2, asymmetricKeyProof),
    encodeLengthDelimited(10000, signedHeaderData),
  ]);

  const preamble = Buffer.alloc(12);
  preamble.write('Cr24', 0, 4, 'ascii');
  preamble.writeUInt32LE(3, 4);
  preamble.writeUInt32LE(crxFileHeader.length, 8);

  return Buffer.concat([preamble, crxFileHeader, zipBuffer]);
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

  if (shouldPackage) {
    const label = target === 'chrome' ? 'Chrome' : 'Firefox';
    const baseName = `GitHub-Image-Viewer-${label}-${manifest.version}`;
    const zipPath = join(distDir, `${baseName}.zip`);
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
    console.log(`Packaged ${target} zip -> dist/${baseName}.zip`);

    if (target === 'chrome') {
      const crxPath = join(distDir, `${baseName}.crx`);
      const keyPath = process.env.CRX_KEY_PATH || join(distDir, 'chrome.pem');
      const crxBuffer = buildCrx3(readFileSync(zipPath), keyPath);
      writeFileSync(crxPath, crxBuffer);
      console.log(`Packaged chrome crx -> dist/${baseName}.crx`);
    } else if (target === 'firefox') {
      const xpiPath = join(distDir, `${baseName}.xpi`);
      cpSync(zipPath, xpiPath);
      console.log(`Packaged firefox xpi -> dist/${baseName}.xpi`);
    }
  }
}
