import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash, createPublicKey, createSign, generateKeyPairSync } from 'node:crypto';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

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

// Precompute CRC32 table for pure-Node POSIX ZIP creation.
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[i] = c >>> 0;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = crcTable[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function collectFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function createPosixZip(sourceDir) {
  const files = collectFiles(sourceDir);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const filePath of files) {
    const entryName = relative(sourceDir, filePath).split('\\').join('/');
    const nameBuf = Buffer.from(entryName, 'utf8');
    const rawData = readFileSync(filePath);
    const compressed = deflateRawSync(rawData, { level: 9 });
    const checksum = crc32(rawData);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(0x0314, 4); // UNIX + version 2.0
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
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
    const zipBuffer = createPosixZip(outDir);
    writeFileSync(zipPath, zipBuffer);
    console.log(`Packaged ${target} zip -> dist/${baseName}.zip`);

    if (target === 'chrome') {
      const crxPath = join(distDir, `${baseName}.crx`);
      const keyPath = process.env.CRX_KEY_PATH || join(distDir, 'chrome.pem');
      const crxBuffer = buildCrx3(zipBuffer, keyPath);
      writeFileSync(crxPath, crxBuffer);
      console.log(`Packaged chrome crx -> dist/${baseName}.crx`);
    } else if (target === 'firefox') {
      const xpiPath = join(distDir, `${baseName}.xpi`);
      writeFileSync(xpiPath, zipBuffer);
      console.log(`Packaged firefox xpi -> dist/${baseName}.xpi`);
    }
  }
}
