/**
 * Pure TypeScript builders for Android Binary XML (AXML) and Binary Resource Table (resources.arsc).
 * Ensures Android PackageManager and AssetManager can parse AndroidManifest.xml and resources natively.
 */

// Standard Android framework attribute resource IDs (android.R.attr.*)
const ANDROID_ATTR_IDS: Record<string, number> = {
  theme: 0x01010000,
  label: 0x01010001,
  icon: 0x01010002,
  name: 0x01010003,
  exported: 0x01010010,
  configChanges: 0x0101001f,
  minSdkVersion: 0x0101020c,
  versionCode: 0x0101021b,
  versionName: 0x0101021c,
  targetSdkVersion: 0x01010270,
  allowBackup: 0x01010280,
  hardwareAccelerated: 0x010102d3,
  supportsRtl: 0x010103af,
  usesCleartextTraffic: 0x010104ec,
};

const ANDROID_NS = 'http://schemas.android.com/apk/res/android';

// ResChunk types
const RES_STRING_POOL_TYPE = 0x0001;
const RES_TABLE_TYPE = 0x0002;
const RES_XML_TYPE = 0x0003;
const RES_XML_START_NAMESPACE_TYPE = 0x0100;
const RES_XML_END_NAMESPACE_TYPE = 0x0101;
const RES_XML_START_ELEMENT_TYPE = 0x0102;
const RES_XML_END_ELEMENT_TYPE = 0x0103;
const RES_XML_RESOURCE_MAP_TYPE = 0x0180;
const RES_TABLE_PACKAGE_TYPE = 0x0200;
const RES_TABLE_TYPE_TYPE = 0x0201;
const RES_TABLE_TYPE_SPEC_TYPE = 0x0202;

// Res_value types
const TYPE_REFERENCE = 0x01;
const TYPE_STRING = 0x03;
const TYPE_INT_DEC = 0x10;
const TYPE_INT_HEX = 0x11;
const TYPE_INT_BOOLEAN = 0x12;

function encodeStringPoolUtf16(strings: string[]): Buffer {
  const encodedStrings: Buffer[] = [];
  const offsets: number[] = [];
  let currentOffset = 0;

  for (const s of strings) {
    offsets.push(currentOffset);
    const charLen = s.length;
    const lenBuf = charLen > 0x7fff ? Buffer.alloc(4) : Buffer.alloc(2);
    if (charLen > 0x7fff) {
      lenBuf.writeUInt16LE(0x8000 | (charLen >> 16), 0);
      lenBuf.writeUInt16LE(charLen & 0xffff, 2);
    } else {
      lenBuf.writeUInt16LE(charLen, 0);
    }
    const strBytes = Buffer.from(s, 'utf16le');
    const nullTerm = Buffer.alloc(2); // 0x0000
    const entry = Buffer.concat([lenBuf, strBytes, nullTerm]);
    encodedStrings.push(entry);
    currentOffset += entry.length;
  }

  let dataBuf = Buffer.concat(encodedStrings);
  const padLen = (4 - (dataBuf.length % 4)) % 4;
  if (padLen > 0) {
    dataBuf = Buffer.concat([dataBuf, Buffer.alloc(padLen)]);
  }

  const headerSize = 28;
  const offsetsSize = strings.length * 4;
  const stringsStart = headerSize + offsetsSize;
  const chunkSize = stringsStart + dataBuf.length;

  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(RES_STRING_POOL_TYPE, 0);
  header.writeUInt16LE(headerSize, 2);
  header.writeUInt32LE(chunkSize, 4);
  header.writeUInt32LE(strings.length, 8); // stringCount
  header.writeUInt32LE(0, 12);             // styleCount
  header.writeUInt32LE(0, 16);             // flags (0 = UTF-16)
  header.writeUInt32LE(stringsStart, 20);  // stringsStart
  header.writeUInt32LE(0, 24);             // stylesStart

  const offsetsBuf = Buffer.alloc(offsetsSize);
  offsets.forEach((off, idx) => offsetsBuf.writeUInt32LE(off, idx * 4));

  return Buffer.concat([header, offsetsBuf, dataBuf]);
}

interface AxmlAttr {
  ns: string | null;
  name: string;
  type: number;
  data: number | string;
  rawValue?: string;
}

interface AxmlNode {
  tag: string;
  attrs: AxmlAttr[];
  children?: AxmlNode[];
}

export interface ManifestOptions {
  packageName: string;
  versionCode: number;
  versionName: string;
  minSdkVersion: number;
  targetSdkVersion: number;
  appLabelResId: number;
  appIconResId: number;
  activityName: string;
}

export function buildBinaryAndroidManifest(options: ManifestOptions): Buffer {
  const root: AxmlNode = {
    tag: 'manifest',
    attrs: [
      { ns: ANDROID_NS, name: 'versionCode', type: TYPE_INT_DEC, data: options.versionCode },
      { ns: ANDROID_NS, name: 'versionName', type: TYPE_STRING, data: options.versionName },
      { ns: null, name: 'package', type: TYPE_STRING, data: options.packageName },
    ],
    children: [
      {
        tag: 'uses-sdk',
        attrs: [
          { ns: ANDROID_NS, name: 'minSdkVersion', type: TYPE_INT_DEC, data: options.minSdkVersion },
          { ns: ANDROID_NS, name: 'targetSdkVersion', type: TYPE_INT_DEC, data: options.targetSdkVersion },
        ],
      },
      {
        tag: 'uses-permission',
        attrs: [
          { ns: ANDROID_NS, name: 'name', type: TYPE_STRING, data: 'android.permission.INTERNET' },
        ],
      },
      {
        tag: 'uses-permission',
        attrs: [
          { ns: ANDROID_NS, name: 'name', type: TYPE_STRING, data: 'android.permission.ACCESS_NETWORK_STATE' },
        ],
      },
      {
        tag: 'application',
        attrs: [
          { ns: ANDROID_NS, name: 'theme', type: TYPE_REFERENCE, data: 0x01030007 }, // Theme.NoTitleBar.Fullscreen
          { ns: ANDROID_NS, name: 'label', type: TYPE_REFERENCE, data: options.appLabelResId },
          { ns: ANDROID_NS, name: 'icon', type: TYPE_REFERENCE, data: options.appIconResId },
          { ns: ANDROID_NS, name: 'allowBackup', type: TYPE_INT_BOOLEAN, data: -1 },
          { ns: ANDROID_NS, name: 'hardwareAccelerated', type: TYPE_INT_BOOLEAN, data: -1 },
          { ns: ANDROID_NS, name: 'supportsRtl', type: TYPE_INT_BOOLEAN, data: -1 },
          { ns: ANDROID_NS, name: 'usesCleartextTraffic', type: TYPE_INT_BOOLEAN, data: -1 },
        ],
        children: [
          {
            tag: 'activity',
            attrs: [
              { ns: ANDROID_NS, name: 'name', type: TYPE_STRING, data: options.activityName },
              { ns: ANDROID_NS, name: 'exported', type: TYPE_INT_BOOLEAN, data: -1 },
              { ns: ANDROID_NS, name: 'configChanges', type: TYPE_INT_HEX, data: 0x05a0 },
            ],
            children: [
              {
                tag: 'intent-filter',
                attrs: [],
                children: [
                  {
                    tag: 'action',
                    attrs: [
                      { ns: ANDROID_NS, name: 'name', type: TYPE_STRING, data: 'android.intent.action.MAIN' },
                    ],
                  },
                  {
                    tag: 'category',
                    attrs: [
                      { ns: ANDROID_NS, name: 'name', type: TYPE_STRING, data: 'android.intent.category.LAUNCHER' },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  // Build string pool: resource-ID mapped attribute names MUST come first in exact order of resourceMap
  const attrNamesOrdered = Object.keys(ANDROID_ATTR_IDS);
  const resourceMap = attrNamesOrdered.map((name) => ANDROID_ATTR_IDS[name]);
  const strings: string[] = [...attrNamesOrdered];
  const stringMap = new Map<string, number>();
  strings.forEach((s, idx) => stringMap.set(s, idx));

  const addStr = (s: string): number => {
    const existing = stringMap.get(s);
    if (existing !== undefined) return existing;
    const idx = strings.length;
    strings.push(s);
    stringMap.set(s, idx);
    return idx;
  };

  addStr('android');
  addStr(ANDROID_NS);

  function collectStrings(node: AxmlNode) {
    addStr(node.tag);
    for (const attr of node.attrs) {
      addStr(attr.name);
      if (attr.ns) addStr(attr.ns);
      if (attr.type === TYPE_STRING && typeof attr.data === 'string') {
        addStr(attr.data);
      }
      if (attr.rawValue !== undefined) {
        addStr(attr.rawValue);
      }
    }
    node.children?.forEach(collectStrings);
  }
  collectStrings(root);

  const stringPoolChunk = encodeStringPoolUtf16(strings);

  // Resource Map chunk (0x0180)
  const resMapSize = 8 + resourceMap.length * 4;
  const resMapChunk = Buffer.alloc(resMapSize);
  resMapChunk.writeUInt16LE(RES_XML_RESOURCE_MAP_TYPE, 0);
  resMapChunk.writeUInt16LE(8, 2);
  resMapChunk.writeUInt32LE(resMapSize, 4);
  resourceMap.forEach((id, idx) => resMapChunk.writeUInt32LE(id, 8 + idx * 4));

  const xmlNodes: Buffer[] = [];
  let lineNumber = 1;

  // Start Namespace (0x0100)
  const startNs = Buffer.alloc(24);
  startNs.writeUInt16LE(RES_XML_START_NAMESPACE_TYPE, 0);
  startNs.writeUInt16LE(16, 2);
  startNs.writeUInt32LE(24, 4);
  startNs.writeUInt32LE(lineNumber++, 8);
  startNs.writeInt32LE(-1, 12);
  startNs.writeUInt32LE(stringMap.get('android')!, 16);
  startNs.writeUInt32LE(stringMap.get(ANDROID_NS)!, 20);
  xmlNodes.push(startNs);

  function emitNode(node: AxmlNode) {
    // Android ResXMLTree requires attributes with resourceId to be sorted ascending by resourceId,
    // followed by attributes without a resourceId.
    const sortedAttrs = [...node.attrs].sort((a, b) => {
      const idA = a.ns === ANDROID_NS ? (ANDROID_ATTR_IDS[a.name] ?? 0x7fffffff) : 0x7fffffff;
      const idB = b.ns === ANDROID_NS ? (ANDROID_ATTR_IDS[b.name] ?? 0x7fffffff) : 0x7fffffff;
      return idA - idB;
    });

    const attrCount = sortedAttrs.length;
    const startElemSize = 36 + attrCount * 20;
    const startElem = Buffer.alloc(startElemSize);
    startElem.writeUInt16LE(RES_XML_START_ELEMENT_TYPE, 0);
    startElem.writeUInt16LE(16, 2);
    startElem.writeUInt32LE(startElemSize, 4);
    startElem.writeUInt32LE(lineNumber++, 8);
    startElem.writeInt32LE(-1, 12); // comment
    startElem.writeInt32LE(-1, 16); // ns
    startElem.writeUInt32LE(stringMap.get(node.tag)!, 20); // name
    startElem.writeUInt16LE(20, 24); // attributeStart (from end of header=16, so 16+20=36)
    startElem.writeUInt16LE(20, 26); // attributeSize
    startElem.writeUInt16LE(attrCount, 28); // attributeCount
    startElem.writeUInt16LE(0, 30); // idIndex
    startElem.writeUInt16LE(0, 32); // classIndex
    startElem.writeUInt16LE(0, 34); // styleIndex

    sortedAttrs.forEach((attr, idx) => {
      const off = 36 + idx * 20;
      const nsIdx = attr.ns ? stringMap.get(attr.ns)! : -1;
      const nameIdx = stringMap.get(attr.name)!;
      const strIdx = attr.type === TYPE_STRING && typeof attr.data === 'string'
        ? stringMap.get(attr.data)!
        : -1;
      const rawIdx = attr.rawValue !== undefined ? stringMap.get(attr.rawValue)! : strIdx;
      const valData = attr.type === TYPE_STRING ? strIdx : (attr.data as number);

      startElem.writeInt32LE(nsIdx, off);
      startElem.writeUInt32LE(nameIdx, off + 4);
      startElem.writeInt32LE(rawIdx, off + 8);
      startElem.writeUInt16LE(8, off + 12); // Res_value.size
      startElem.writeUInt8(0, off + 14);  // Res_value.res0
      startElem.writeUInt8(attr.type, off + 15);
      startElem.writeInt32LE(valData, off + 16);
    });

    xmlNodes.push(startElem);
    node.children?.forEach(emitNode);

    const endElem = Buffer.alloc(24);
    endElem.writeUInt16LE(RES_XML_END_ELEMENT_TYPE, 0);
    endElem.writeUInt16LE(16, 2);
    endElem.writeUInt32LE(24, 4);
    endElem.writeUInt32LE(lineNumber++, 8);
    endElem.writeInt32LE(-1, 12);
    endElem.writeInt32LE(-1, 16);
    endElem.writeUInt32LE(stringMap.get(node.tag)!, 20);
    xmlNodes.push(endElem);
  }

  emitNode(root);

  // End Namespace (0x0101)
  const endNs = Buffer.alloc(24);
  endNs.writeUInt16LE(RES_XML_END_NAMESPACE_TYPE, 0);
  endNs.writeUInt16LE(16, 2);
  endNs.writeUInt32LE(24, 4);
  endNs.writeUInt32LE(lineNumber++, 8);
  endNs.writeInt32LE(-1, 12);
  endNs.writeUInt32LE(stringMap.get('android')!, 16);
  endNs.writeUInt32LE(stringMap.get(ANDROID_NS)!, 20);
  xmlNodes.push(endNs);

  const body = Buffer.concat([stringPoolChunk, resMapChunk, ...xmlNodes]);
  const xmlHeader = Buffer.alloc(8);
  xmlHeader.writeUInt16LE(RES_XML_TYPE, 0);
  xmlHeader.writeUInt16LE(8, 2);
  xmlHeader.writeUInt32LE(8 + body.length, 4);

  return Buffer.concat([xmlHeader, body]);
}

function buildResourceTypeBlock(
  typeId: number,
  keyIndex: number,
  valueStringIndex: number
): Buffer {
  // ResTable_typeSpec (16 + 4 = 20 bytes)
  const spec = Buffer.alloc(20);
  spec.writeUInt16LE(RES_TABLE_TYPE_SPEC_TYPE, 0);
  spec.writeUInt16LE(16, 2);
  spec.writeUInt32LE(20, 4);
  spec.writeUInt8(typeId, 8);
  spec.writeUInt8(0, 9);
  spec.writeUInt16LE(0, 10);
  spec.writeUInt32LE(1, 12); // entryCount = 1
  spec.writeUInt32LE(0, 16); // flags = 0

  // ResTable_type (header = 20 + ResTable_config(56) = 76 bytes)
  const configSize = 56;
  const typeHeaderSize = 20 + configSize;
  const entriesOffset = typeHeaderSize + 4; // 1 uint32 offset
  const entrySize = 16; // ResTable_entry (8) + Res_value (8)
  const totalTypeSize = entriesOffset + entrySize;

  const typeBuf = Buffer.alloc(totalTypeSize);
  typeBuf.writeUInt16LE(RES_TABLE_TYPE_TYPE, 0);
  typeBuf.writeUInt16LE(typeHeaderSize, 2);
  typeBuf.writeUInt32LE(totalTypeSize, 4);
  typeBuf.writeUInt8(typeId, 8);
  typeBuf.writeUInt8(0, 9);
  typeBuf.writeUInt16LE(0, 10);
  typeBuf.writeUInt32LE(1, 12); // entryCount
  typeBuf.writeUInt32LE(entriesOffset, 16); // entriesStart
  typeBuf.writeUInt32LE(configSize, 20); // ResTable_config.size (all config fields 0 = default config)

  // Entry offset[0] = 0
  typeBuf.writeUInt32LE(0, typeHeaderSize);

  // ResTable_entry (8 bytes)
  typeBuf.writeUInt16LE(8, entriesOffset); // size
  typeBuf.writeUInt16LE(0, entriesOffset + 2); // flags
  typeBuf.writeUInt32LE(keyIndex, entriesOffset + 4); // key.index

  // Res_value (8 bytes)
  typeBuf.writeUInt16LE(8, entriesOffset + 8); // size
  typeBuf.writeUInt8(0, entriesOffset + 10); // res0
  typeBuf.writeUInt8(TYPE_STRING, entriesOffset + 11);
  typeBuf.writeUInt32LE(valueStringIndex, entriesOffset + 12);

  return Buffer.concat([spec, typeBuf]);
}

export function buildResourcesArsc(
  packageName: string,
  appName: string,
  iconAssetPath: string
): Buffer {
  // Global string pool: [0] iconAssetPath, [1] appName
  const globalPool = encodeStringPoolUtf16([iconAssetPath, appName]);

  // Package string pools:
  // typeStrings: [0] "mipmap" (typeId=1), [1] "string" (typeId=2)
  const typeStringsPool = encodeStringPoolUtf16(['mipmap', 'string']);
  // keyStrings: [0] "ic_launcher", [1] "app_name"
  const keyStringsPool = encodeStringPoolUtf16(['ic_launcher', 'app_name']);

  const mipmapTypeChunk = buildResourceTypeBlock(1, 0, 0);
  const stringTypeChunk = buildResourceTypeBlock(2, 1, 1);

  const pkgHeaderSize = 288;
  const typeStringsOffset = pkgHeaderSize;
  const keyStringsOffset = typeStringsOffset + typeStringsPool.length;
  const pkgBody = Buffer.concat([
    typeStringsPool,
    keyStringsPool,
    mipmapTypeChunk,
    stringTypeChunk,
  ]);
  const pkgSize = pkgHeaderSize + pkgBody.length;

  const pkgHeader = Buffer.alloc(pkgHeaderSize);
  pkgHeader.writeUInt16LE(RES_TABLE_PACKAGE_TYPE, 0);
  pkgHeader.writeUInt16LE(pkgHeaderSize, 2);
  pkgHeader.writeUInt32LE(pkgSize, 4);
  pkgHeader.writeUInt32LE(0x7f, 8); // id = 0x7f
  // name (128 UTF-16 code units = 256 bytes at offset 12..268)
  const pkgNameBuf = Buffer.from(packageName.slice(0, 127), 'utf16le');
  pkgNameBuf.copy(pkgHeader, 12);
  pkgHeader.writeUInt32LE(typeStringsOffset, 268);
  pkgHeader.writeUInt32LE(2, 272); // lastPublicType
  pkgHeader.writeUInt32LE(keyStringsOffset, 276);
  pkgHeader.writeUInt32LE(2, 280); // lastPublicKey
  pkgHeader.writeUInt32LE(0, 284); // typeIdOffset

  const pkgChunk = Buffer.concat([pkgHeader, pkgBody]);

  const tableHeaderSize = 12;
  const totalSize = tableHeaderSize + globalPool.length + pkgChunk.length;
  const tableHeader = Buffer.alloc(tableHeaderSize);
  tableHeader.writeUInt16LE(RES_TABLE_TYPE, 0);
  tableHeader.writeUInt16LE(tableHeaderSize, 2);
  tableHeader.writeUInt32LE(totalSize, 4);
  tableHeader.writeUInt32LE(1, 8); // packageCount = 1

  return Buffer.concat([tableHeader, globalPool, pkgChunk]);
}
