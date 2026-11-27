import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import os from 'os';
import { execFileSync } from 'child_process';
import { buildBinaryAndroidManifest, buildResourcesArsc } from './android-binary-builders';
import { buildMainActivityDex } from './dex-builder';

interface ApkOptions {
  distDir: string;
  outputApkPath: string;
  versionName: string;
  versionCode: number;
  packageName?: string;
  appName?: string;
}

const DEFAULT_PACKAGE_NAME = 'br.com.smarttarget.drawing';
const DEFAULT_APP_NAME = 'Drawing Studio';

// CRC-32 for ZIP entries
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function calculateCrc32(buf: Buffer): number {
  if (typeof (zlib as any).crc32 === 'function') {
    return (zlib as any).crc32(buf);
  }
  let crc = 0 ^ -1;
  for (let i = 0; i < buf.length; i++) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buf[i]) & 0xff];
  }
  return (crc ^ -1) >>> 0;
}

interface ZipEntry {
  name: string;
  data: Buffer;
  compressedData: Buffer;
  crc32: number;
  offset: number;
  method: number;
  align4: boolean;
}

class ZipArchive {
  private entries: ZipEntry[] = [];

  public addFile(
    name: string,
    content: Buffer | string,
    options?: { storeUncompressed?: boolean; align4?: boolean }
  ) {
    const data = typeof content === 'string' ? Buffer.from(content, 'utf-8') : content;
    const crc = calculateCrc32(data);

    let method = 8; // DEFLATE
    let compressed: Buffer = options?.storeUncompressed ? Buffer.from(data) : zlib.deflateRawSync(data);

    if (options?.storeUncompressed || compressed.length >= data.length) {
      method = 0; // STORED
      compressed = Buffer.from(data);
    }

    this.entries.push({
      name: name.replace(/\\/g, '/'),
      data,
      compressedData: compressed,
      crc32: crc,
      offset: 0,
      method,
      align4: Boolean(options?.align4),
    });
  }

  public build(): {
    buffer: Buffer;
    cdOffset: number;
    eocdOffset: number;
  } {
    const localParts: Buffer[] = [];
    let currentOffset = 0;

    for (const entry of this.entries) {
      entry.offset = currentOffset;
      const nameBuf = Buffer.from(entry.name, 'utf-8');

      let extraLen = 0;
      if (entry.align4 && entry.method === 0) {
        const dataOffsetBeforePad = currentOffset + 30 + nameBuf.length;
        extraLen = (4 - (dataOffsetBeforePad % 4)) % 4;
      }

      const header = Buffer.alloc(30);
      header.writeUInt32LE(0x04034b50, 0);
      header.writeUInt16LE(20, 4);
      header.writeUInt16LE(0, 6);
      header.writeUInt16LE(entry.method, 8);
      header.writeUInt16LE(0, 10);
      header.writeUInt16LE(0, 12);
      header.writeUInt32LE(entry.crc32, 14);
      header.writeUInt32LE(entry.compressedData.length, 18);
      header.writeUInt32LE(entry.data.length, 22);
      header.writeUInt16LE(nameBuf.length, 26);
      header.writeUInt16LE(extraLen, 28);

      const extraBuf = extraLen > 0 ? Buffer.alloc(extraLen) : Buffer.alloc(0);
      localParts.push(header, nameBuf, extraBuf, entry.compressedData);
      currentOffset += 30 + nameBuf.length + extraLen + entry.compressedData.length;
    }

    const cdOffset = currentOffset;
    const cdParts: Buffer[] = [];

    for (const entry of this.entries) {
      const nameBuf = Buffer.from(entry.name, 'utf-8');
      const cd = Buffer.alloc(46);
      cd.writeUInt32LE(0x02014b50, 0);
      cd.writeUInt16LE(0x031e, 4);
      cd.writeUInt16LE(20, 6);
      cd.writeUInt16LE(0, 8);
      cd.writeUInt16LE(entry.method, 10);
      cd.writeUInt16LE(0, 12);
      cd.writeUInt16LE(0, 14);
      cd.writeUInt32LE(entry.crc32, 16);
      cd.writeUInt32LE(entry.compressedData.length, 20);
      cd.writeUInt32LE(entry.data.length, 24);
      cd.writeUInt16LE(nameBuf.length, 28);
      cd.writeUInt16LE(0, 30);
      cd.writeUInt16LE(0, 32);
      cd.writeUInt16LE(0, 34);
      cd.writeUInt16LE(0, 36);
      cd.writeUInt32LE(0x81a40000, 38);
      cd.writeUInt32LE(entry.offset, 42);

      cdParts.push(cd, nameBuf);
      currentOffset += 46 + nameBuf.length;
    }

    const eocdOffset = currentOffset;
    const cdSize = eocdOffset - cdOffset;

    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(this.entries.length, 8);
    eocd.writeUInt16LE(this.entries.length, 10);
    eocd.writeUInt32LE(cdSize, 12);
    eocd.writeUInt32LE(cdOffset, 16);
    eocd.writeUInt16LE(0, 20);

    return {
      buffer: Buffer.concat([...localParts, ...cdParts, eocd]),
      cdOffset,
      eocdOffset,
    };
  }
}

// 48x48 PNG launcher icon encoded in base64
const APP_ICON_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAAAXNSR0IArs4c6QAAAARnQU1BAACx' +
  'jwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAGrSURBVGhD7ZhPcoIwEMb5d84z9AiehSdwh+54' +
  'A0/gWbwhPIF76Y08gSdwh0a7iKAEtE1bWvN9M8kkg2Dfbz/AQi4uLi4uLm8q6093ZVm2s22ba0mS' +
  'HJEW3nZJknxD+eB939dZlvHjOKq2bY/DMDwhLVzb9z09Ho8Vvud5tG3bu/f+eRzH7/f7jfZ13+8m' +
  'y5P+XyH0g5qmfY1j/fIe0oWf3f+F0F+jKOpw7r5F+k1o8+y+Rfqd1/c9D9/3v5G+57f3Py7P9/1X' +
  'i1+zLNtpmpq2bU9d1x05d98ifc9v739c3ul0+v3eN88L15/3/178/wXbQj82mF2m4Bf4fUHzPD8f' +
  'x3FAeoJj/f9L93t+e//j8nCOzT/F49h8i/Q7r+97Hs6x+ad4HJtvi/Qbv73/cXm73W7P1+P138Xj' +
  '2Hxf0vb89v7H5Z1OJ948F8eL17/3P64H59j8UzyOzbdIv/Pb+x+X5/v+q8U/W7xpmr3z7i7St0h/' +
  '89v7H5fHf92/F++f9/9efN/3+/k/5f1i/P/2/sfl4Xj/q8Xr8v/b+x+Xd7vd7r8e7yrtv7z9n/n/' +
  '7f2Py+O/59+Lv5//e/F/3v+4vH+Xk5OTi8sf0Bs+QW47P44FfAAAAABJRU5ErkJggg==';

function ensureSigningCredentials(): { keyPath: string; certPath: string; keyPem: string; certPem: string } {
  const certsDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'certs');
  if (!fs.existsSync(certsDir)) {
    fs.mkdirSync(certsDir, { recursive: true });
  }
  const keyPath = path.join(certsDir, 'drawing-studio-release.key.pem');
  const certPath = path.join(certsDir, 'drawing-studio-release.cert.pem');

  if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
    execFileSync('openssl', [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      keyPath,
      '-out',
      certPath,
      '-days',
      '10000',
      '-sha256',
      '-subj',
      '/CN=Drawing Studio/O=Smart Target/C=BR',
    ]);
  }

  return {
    keyPath,
    certPath,
    keyPem: fs.readFileSync(keyPath, 'utf-8'),
    certPem: fs.readFileSync(certPath, 'utf-8'),
  };
}

function signCertSfWithOpenSsl(certSfBuf: Buffer, keyPath: string, certPath: string): Buffer {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'apk-sign-'));
  const sfFile = path.join(tmpDir, 'CERT.SF');
  const rsaFile = path.join(tmpDir, 'CERT.RSA');
  try {
    fs.writeFileSync(sfFile, certSfBuf);
    execFileSync('openssl', [
      'cms',
      '-sign',
      '-binary',
      '-in',
      sfFile,
      '-signer',
      certPath,
      '-inkey',
      keyPath,
      '-out',
      rsaFile,
      '-outform',
      'DER',
      '-noattr',
      '-md',
      'sha256',
    ]);
    return fs.readFileSync(rsaFile);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function uint32LenPrefixed(buf: Buffer): Buffer {
  const out = Buffer.alloc(4 + buf.length);
  out.writeUInt32LE(buf.length, 0);
  buf.copy(out, 4);
  return out;
}

function computeApkV2ContentDigest(sections: Buffer[]): Buffer {
  const CHUNK_SIZE = 1024 * 1024; // 1 MB chunks
  const chunkDigests: Buffer[] = [];

  for (const section of sections) {
    for (let off = 0; off < section.length; off += CHUNK_SIZE) {
      const chunk = section.subarray(off, Math.min(section.length, off + CHUNK_SIZE));
      const prefix = Buffer.alloc(5);
      prefix.writeUInt8(0xa5, 0);
      prefix.writeUInt32LE(chunk.length, 1);
      const digest = crypto.createHash('sha256').update(prefix).update(chunk).digest();
      chunkDigests.push(digest);
    }
  }

  const topPrefix = Buffer.alloc(5);
  topPrefix.writeUInt8(0x5a, 0);
  topPrefix.writeUInt32LE(chunkDigests.length, 1);

  return crypto
    .createHash('sha256')
    .update(topPrefix)
    .update(Buffer.concat(chunkDigests))
    .digest();
}

function applyApkSignatureSchemeV2(
  zipBuf: Buffer,
  cdOffset: number,
  eocdOffset: number,
  keyPem: string,
  certPem: string
): Buffer {
  const contentsSection = zipBuf.subarray(0, cdOffset);
  const cdSection = zipBuf.subarray(cdOffset, eocdOffset);
  // Section 4 during digest computation has EOCD's cdOffset equal to the APK Signing Block offset (== cdOffset)
  const eocdForDigest = Buffer.from(zipBuf.subarray(eocdOffset));
  eocdForDigest.writeUInt32LE(cdOffset, 16);

  const contentDigest = computeApkV2ContentDigest([contentsSection, cdSection, eocdForDigest]);

  const x509 = new crypto.X509Certificate(certPem);
  const certDer = x509.raw;
  const pubKeySpkiDer = crypto.createPublicKey(certPem).export({ type: 'spki', format: 'der' }) as Buffer;

  // Signature algorithm ID: 0x0103 = RSASSA-PKCS1-v1_5 with SHA-256
  const SIG_ALG_RSA_PKCS1_V15_SHA256 = 0x0103;

  const digestEntry = Buffer.alloc(4 + 4 + contentDigest.length);
  digestEntry.writeUInt32LE(SIG_ALG_RSA_PKCS1_V15_SHA256, 0);
  digestEntry.writeUInt32LE(contentDigest.length, 4);
  contentDigest.copy(digestEntry, 8);

  const digestsSeq = uint32LenPrefixed(uint32LenPrefixed(digestEntry));
  const certsSeq = uint32LenPrefixed(uint32LenPrefixed(certDer));
  const attrsSeq = uint32LenPrefixed(Buffer.alloc(0));

  const signedData = Buffer.concat([digestsSeq, certsSeq, attrsSeq]);
  const signatureBytes = crypto.sign('RSA-SHA256', signedData, keyPem);

  const sigEntry = Buffer.alloc(4 + 4 + signatureBytes.length);
  sigEntry.writeUInt32LE(SIG_ALG_RSA_PKCS1_V15_SHA256, 0);
  sigEntry.writeUInt32LE(signatureBytes.length, 4);
  signatureBytes.copy(sigEntry, 8);
  const signaturesSeq = uint32LenPrefixed(uint32LenPrefixed(sigEntry));

  const signer = Buffer.concat([
    uint32LenPrefixed(signedData),
    signaturesSeq,
    uint32LenPrefixed(pubKeySpkiDer),
  ]);
  const signersSeq = uint32LenPrefixed(uint32LenPrefixed(signer));

  // APK Signing Block ID-value pair for v2 scheme: 0x7109871a
  const pairLen = BigInt(4 + signersSeq.length);
  const pairBuf = Buffer.alloc(8 + 4 + signersSeq.length);
  pairBuf.writeBigUInt64LE(pairLen, 0);
  pairBuf.writeUInt32LE(0x7109871a, 8);
  signersSeq.copy(pairBuf, 12);

  // Total size_of_block excluding first 8 bytes = pairs + uint64(size) + 16-byte magic
  const sizeOfBlock = BigInt(pairBuf.length + 8 + 16);
  const topSizeBuf = Buffer.alloc(8);
  topSizeBuf.writeBigUInt64LE(sizeOfBlock, 0);
  const bottomSizeAndMagic = Buffer.alloc(24);
  bottomSizeAndMagic.writeBigUInt64LE(sizeOfBlock, 0);
  Buffer.from('APK Sig Block 42', 'ascii').copy(bottomSizeAndMagic, 8);

  const signingBlock = Buffer.concat([topSizeBuf, pairBuf, bottomSizeAndMagic]);

  const eocdFinal = Buffer.from(zipBuf.subarray(eocdOffset));
  eocdFinal.writeUInt32LE(cdOffset + signingBlock.length, 16);

  return Buffer.concat([contentsSection, signingBlock, cdSection, eocdFinal]);
}

function makeOfflineAssetHtml(html: string): string {
  // Convert absolute /assets/ paths to relative ./assets/ so file:///android_asset/index.html loads offline
  return html
    .replace(/\bcrossorigin\b/g, '')
    .replace(/(src|href)=(["'])\/(?!\/)/g, '$1=$2./');
}

export function packageAndroidApk(options: ApkOptions): string {
  const {
    distDir,
    outputApkPath,
    versionName,
    versionCode,
    packageName = DEFAULT_PACKAGE_NAME,
    appName = DEFAULT_APP_NAME,
  } = options;

  console.log(`Packaging Standalone Android APK: ${outputApkPath}`);

  const zip = new ZipArchive();
  const fileHashes: Record<string, string> = {};

  const addEntry = (
    name: string,
    buf: Buffer,
    opts?: { storeUncompressed?: boolean; align4?: boolean }
  ) => {
    zip.addFile(name, buf, opts);
    fileHashes[name] = crypto.createHash('sha256').update(buf).digest('base64');
  };

  // 1. Compiled Binary AndroidManifest.xml (AXML)
  const manifestBuf = buildBinaryAndroidManifest({
    packageName,
    versionCode,
    versionName,
    minSdkVersion: 21,
    targetSdkVersion: 34,
    appLabelResId: 0x7f020000, // @string/app_name
    appIconResId: 0x7f010000,  // @mipmap/ic_launcher
    activityName: `${packageName}.MainActivity`,
  });
  addEntry('AndroidManifest.xml', manifestBuf);

  // 2. Compiled Binary resources.arsc (MUST be uncompressed and 4-byte aligned for Android 11+)
  const iconAssetPath = 'res/mipmap-hdpi/ic_launcher.png';
  const resourcesArscBuf = buildResourcesArsc(packageName, appName, iconAssetPath);
  addEntry('resources.arsc', resourcesArscBuf, { storeUncompressed: true, align4: true });

  // 3. Real Dalvik DEX bytecode (classes.dex) for MainActivity WebView launcher
  const dexBuf = buildMainActivityDex(packageName);
  addEntry('classes.dex', dexBuf);

  // 4. Launcher icon resource
  const iconBuffer = Buffer.from(APP_ICON_PNG_BASE64, 'base64');
  addEntry(iconAssetPath, iconBuffer, { storeUncompressed: true, align4: true });

  // 5. Offline Web App bundle under assets/
  if (fs.existsSync(distDir)) {
    function addDirToZip(dir: string, base: string) {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        const rel = path.relative(base, full).replace(/\\/g, '/');
        if (rel === 'downloads' || rel.startsWith('downloads/') || entry.name.endsWith('.apk')) {
          continue;
        }
        if (entry.isDirectory()) {
          addDirToZip(full, base);
        } else {
          let content = fs.readFileSync(full);
          if (rel === 'index.html') {
            content = Buffer.from(makeOfflineAssetHtml(content.toString('utf-8')), 'utf-8');
          }
          addEntry(`assets/${rel}`, content);
        }
      }
    }
    addDirToZip(distDir, distDir);
  }

  // 6. JAR Signature v1: META-INF/MANIFEST.MF, CERT.SF, CERT.RSA (real CMS/PKCS#7 DER)
  const { keyPath, certPath, keyPem, certPem } = ensureSigningCredentials();

  let manifestMf =
    'Manifest-Version: 1.0\r\n' +
    'Created-By: 1.0 (Drawing Studio Standalone Packager)\r\n' +
    'Built-By: Smart Target\r\n\r\n';
  for (const name of Object.keys(fileHashes).sort()) {
    manifestMf += `Name: ${name}\r\nSHA-256-Digest: ${fileHashes[name]}\r\n\r\n`;
  }
  const manifestMfBuf = Buffer.from(manifestMf, 'utf-8');
  zip.addFile('META-INF/MANIFEST.MF', manifestMfBuf);

  const manifestSha256 = crypto.createHash('sha256').update(manifestMfBuf).digest('base64');
  let certSf =
    'Signature-Version: 1.0\r\n' +
    'Created-By: 1.0 (Drawing Studio APK Signer)\r\n' +
    `SHA-256-Digest-Manifest: ${manifestSha256}\r\n\r\n`;

  for (const name of Object.keys(fileHashes).sort()) {
    const entrySection = `Name: ${name}\r\nSHA-256-Digest: ${fileHashes[name]}\r\n\r\n`;
    const sectionDigest = crypto.createHash('sha256').update(Buffer.from(entrySection, 'utf-8')).digest('base64');
    certSf += `Name: ${name}\r\nSHA-256-Digest: ${sectionDigest}\r\n\r\n`;
  }
  const certSfBuf = Buffer.from(certSf, 'utf-8');
  zip.addFile('META-INF/CERT.SF', certSfBuf);

  const certRsaBuf = signCertSfWithOpenSsl(certSfBuf, keyPath, certPath);
  zip.addFile('META-INF/CERT.RSA', certRsaBuf);

  // 7. Build ZIP & attach APK Signature Scheme v2 block
  const { buffer: rawZipBuf, cdOffset, eocdOffset } = zip.build();
  const signedApkBuf = applyApkSignatureSchemeV2(rawZipBuf, cdOffset, eocdOffset, keyPem, certPem);

  const targetDir = path.dirname(outputApkPath);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  fs.writeFileSync(outputApkPath, signedApkBuf);
  const sizeMb = (signedApkBuf.length / (1024 * 1024)).toFixed(2);
  console.log(`✓ Standalone Android APK packaged & v1+v2 signed: ${outputApkPath} (${sizeMb} MB)`);

  return outputApkPath;
}
