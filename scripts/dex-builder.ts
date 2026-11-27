import crypto from 'crypto';

/**
 * Spec-compliant Dalvik DEX v035 assembler for a standalone WebView MainActivity.
 * Generates valid sorted string/type/proto/method IDs, encoded bytecode, map_list,
 * SHA-1 signature, and Adler-32 checksum.
 */

function writeUleb128(out: number[], value: number) {
  let v = value >>> 0;
  do {
    let byte = v & 0x7f;
    v >>>= 7;
    if (v !== 0) byte |= 0x80;
    out.push(byte);
  } while (v !== 0);
}

function encodeMutf8StringData(str: string): Buffer {
  const bytes: number[] = [];
  writeUleb128(bytes, str.length);
  const utf8 = Buffer.from(str, 'utf8');
  for (let i = 0; i < utf8.length; i++) {
    bytes.push(utf8[i]);
  }
  bytes.push(0); // null terminator
  return Buffer.from(bytes);
}

function adler32(buf: Buffer): number {
  const MOD_ADLER = 65521;
  let a = 1;
  let b = 0;
  for (let i = 0; i < buf.length; i++) {
    a = (a + buf[i]) % MOD_ADLER;
    b = (b + a) % MOD_ADLER;
  }
  return ((b << 16) | a) >>> 0;
}

function padTo4(buf: Buffer): Buffer {
  const rem = buf.length % 4;
  if (rem === 0) return buf;
  return Buffer.concat([buf, Buffer.alloc(4 - rem)]);
}

interface ProtoDef {
  shorty: string;
  ret: string;
  params: string[];
}

interface MethodDef {
  cls: string;
  name: string;
  protoKey: string;
}

export function buildMainActivityDex(packageName: string): Buffer {
  const mainClassDescriptor = `L${packageName.replace(/\./g, '/')}/MainActivity;`;

  const protoDefs: Record<string, ProtoDef> = {
    'V': { shorty: 'V', ret: 'V', params: [] },
    'VL': { shorty: 'VL', ret: 'V', params: ['Landroid/os/Bundle;'] },
    'VContext': { shorty: 'VL', ret: 'V', params: ['Landroid/content/Context;'] },
    'WebSettings': { shorty: 'L', ret: 'Landroid/webkit/WebSettings;', params: [] },
    'VZ': { shorty: 'VZ', ret: 'V', params: ['Z'] },
    'VWebViewClient': { shorty: 'VL', ret: 'V', params: ['Landroid/webkit/WebViewClient;'] },
    'VWebChromeClient': { shorty: 'VL', ret: 'V', params: ['Landroid/webkit/WebChromeClient;'] },
    'VString': { shorty: 'VL', ret: 'V', params: ['Ljava/lang/String;'] },
    'VView': { shorty: 'VL', ret: 'V', params: ['Landroid/view/View;'] },
  };

  const methodList: MethodDef[] = [
    { cls: mainClassDescriptor, name: '<init>', protoKey: 'V' },
    { cls: mainClassDescriptor, name: 'onCreate', protoKey: 'VL' },
    { cls: 'Landroid/app/Activity;', name: '<init>', protoKey: 'V' },
    { cls: 'Landroid/app/Activity;', name: 'onCreate', protoKey: 'VL' },
    { cls: 'Landroid/app/Activity;', name: 'setContentView', protoKey: 'VView' },
    { cls: 'Landroid/webkit/WebView;', name: '<init>', protoKey: 'VContext' },
    { cls: 'Landroid/webkit/WebView;', name: 'getSettings', protoKey: 'WebSettings' },
    { cls: 'Landroid/webkit/WebView;', name: 'setWebViewClient', protoKey: 'VWebViewClient' },
    { cls: 'Landroid/webkit/WebView;', name: 'setWebChromeClient', protoKey: 'VWebChromeClient' },
    { cls: 'Landroid/webkit/WebView;', name: 'loadUrl', protoKey: 'VString' },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setJavaScriptEnabled', protoKey: 'VZ' },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setDomStorageEnabled', protoKey: 'VZ' },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setAllowFileAccess', protoKey: 'VZ' },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setAllowFileAccessFromFileURLs', protoKey: 'VZ' },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setAllowUniversalAccessFromFileURLs', protoKey: 'VZ' },
    { cls: 'Landroid/webkit/WebViewClient;', name: '<init>', protoKey: 'V' },
    { cls: 'Landroid/webkit/WebChromeClient;', name: '<init>', protoKey: 'V' },
  ];

  const stringSet = new Set<string>([
    'MainActivity.java',
    'file:///android_asset/index.html',
    mainClassDescriptor,
    'Landroid/app/Activity;',
    'Landroid/os/Bundle;',
    'Landroid/content/Context;',
    'Landroid/view/View;',
    'Landroid/webkit/WebView;',
    'Landroid/webkit/WebSettings;',
    'Landroid/webkit/WebViewClient;',
    'Landroid/webkit/WebChromeClient;',
    'Ljava/lang/String;',
    'V',
    'Z',
  ]);

  Object.values(protoDefs).forEach((p) => {
    stringSet.add(p.shorty);
    stringSet.add(p.ret);
    p.params.forEach((pr) => stringSet.add(pr));
  });
  methodList.forEach((m) => {
    stringSet.add(m.cls);
    stringSet.add(m.name);
  });

  // 1. Sort strings strictly by UTF-8 byte order (ASCII/MUTF-8 lexicographical)
  const strings = Array.from(stringSet).sort((a, b) =>
    Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'))
  );
  const strIdx = (s: string) => strings.indexOf(s);

  // 2. Types sorted by descriptor_idx
  const typeSet = new Set<string>([
    mainClassDescriptor,
    'Landroid/app/Activity;',
    'Landroid/os/Bundle;',
    'Landroid/content/Context;',
    'Landroid/view/View;',
    'Landroid/webkit/WebView;',
    'Landroid/webkit/WebSettings;',
    'Landroid/webkit/WebViewClient;',
    'Landroid/webkit/WebChromeClient;',
    'Ljava/lang/String;',
    'V',
    'Z',
  ]);
  const types = Array.from(typeSet).sort((a, b) => strIdx(a) - strIdx(b));
  const typeIdx = (t: string) => types.indexOf(t);

  // 3. Protos sorted by (return_type_idx, param_type_idx...)
  const protoEntries = Object.entries(protoDefs).sort(([, a], [, b]) => {
    const rDiff = typeIdx(a.ret) - typeIdx(b.ret);
    if (rDiff !== 0) return rDiff;
    const minLen = Math.min(a.params.length, b.params.length);
    for (let i = 0; i < minLen; i++) {
      const pDiff = typeIdx(a.params[i]) - typeIdx(b.params[i]);
      if (pDiff !== 0) return pDiff;
    }
    return a.params.length - b.params.length;
  });
  const protoIdx = (key: string) => protoEntries.findIndex(([k]) => k === key);

  // 4. Methods sorted by (class_idx, name_idx, proto_idx)
  const methods = [...methodList].sort((a, b) => {
    const cDiff = typeIdx(a.cls) - typeIdx(b.cls);
    if (cDiff !== 0) return cDiff;
    const nDiff = strIdx(a.name) - strIdx(b.name);
    if (nDiff !== 0) return nDiff;
    return protoIdx(a.protoKey) - protoIdx(b.protoKey);
  });
  const methodIdx = (cls: string, name: string, protoKey: string) =>
    methods.findIndex((m) => m.cls === cls && m.name === name && m.protoKey === protoKey);

  // Build Dalvik bytecode for <init>()V
  // registers_size=1, ins_size=1, outs_size=1, p0=v0
  const initInsns: number[] = [];
  const emit16 = (arr: number[], codeUnit: number) => arr.push(codeUnit & 0xffff);
  const emitInvoke1 = (arr: number[], op: number, mId: number, reg: number) => {
    emit16(arr, op | (1 << 12)); // count=1 in high nibble of byte 1
    emit16(arr, mId);
    emit16(arr, reg & 0x0f);
  };
  const emitInvoke2 = (arr: number[], op: number, mId: number, r0: number, r1: number) => {
    emit16(arr, op | (2 << 12)); // count=2
    emit16(arr, mId);
    emit16(arr, (r0 & 0x0f) | ((r1 & 0x0f) << 4));
  };

  // <init>()V
  emitInvoke1(initInsns, 0x70, methodIdx('Landroid/app/Activity;', '<init>', 'V'), 0); // invoke-direct {v0}
  emit16(initInsns, 0x000e); // return-void

  // onCreate(Landroid/os/Bundle;)V
  // registers_size=5 (v0,v1,v2 local; v3=this, v4=bundle), ins_size=2, outs_size=2
  const onCreateInsns: number[] = [];
  // invoke-super {v3, v4}, Activity.onCreate(Bundle)
  emitInvoke2(onCreateInsns, 0x6f, methodIdx('Landroid/app/Activity;', 'onCreate', 'VL'), 3, 4);
  // new-instance v0, WebView
  emit16(onCreateInsns, 0x0022);
  emit16(onCreateInsns, typeIdx('Landroid/webkit/WebView;'));
  // invoke-direct {v0, v3}, WebView.<init>(Context)
  emitInvoke2(onCreateInsns, 0x70, methodIdx('Landroid/webkit/WebView;', '<init>', 'VContext'), 0, 3);
  // invoke-virtual {v0}, WebView.getSettings()
  emitInvoke1(onCreateInsns, 0x6e, methodIdx('Landroid/webkit/WebView;', 'getSettings', 'WebSettings'), 0);
  // move-result-object v1
  emit16(onCreateInsns, 0x010c);
  // const/4 v2, 1
  emit16(onCreateInsns, 0x1212 | (2 << 8) | (1 << 12));
  // Wait: const/4 op=0x12, format 11n: byte0=0x12, byte1=(B<<4)|A => A=v2, B=1 => 0x1212? No: (1<<12)|(2<<8)|0x12 = 0x1212! Let's be explicit:
  onCreateInsns.pop();
  emit16(onCreateInsns, 0x12 | (2 << 8) | (1 << 12));
  // WebSettings flags
  emitInvoke2(onCreateInsns, 0x6e, methodIdx('Landroid/webkit/WebSettings;', 'setJavaScriptEnabled', 'VZ'), 1, 2);
  emitInvoke2(onCreateInsns, 0x6e, methodIdx('Landroid/webkit/WebSettings;', 'setDomStorageEnabled', 'VZ'), 1, 2);
  emitInvoke2(onCreateInsns, 0x6e, methodIdx('Landroid/webkit/WebSettings;', 'setAllowFileAccess', 'VZ'), 1, 2);
  emitInvoke2(onCreateInsns, 0x6e, methodIdx('Landroid/webkit/WebSettings;', 'setAllowFileAccessFromFileURLs', 'VZ'), 1, 2);
  emitInvoke2(onCreateInsns, 0x6e, methodIdx('Landroid/webkit/WebSettings;', 'setAllowUniversalAccessFromFileURLs', 'VZ'), 1, 2);
  // new-instance v2, WebViewClient
  emit16(onCreateInsns, 0x0222);
  emit16(onCreateInsns, typeIdx('Landroid/webkit/WebViewClient;'));
  emitInvoke1(onCreateInsns, 0x70, methodIdx('Landroid/webkit/WebViewClient;', '<init>', 'V'), 2);
  emitInvoke2(onCreateInsns, 0x6e, methodIdx('Landroid/webkit/WebView;', 'setWebViewClient', 'VWebViewClient'), 0, 2);
  // new-instance v2, WebChromeClient
  emit16(onCreateInsns, 0x0222);
  emit16(onCreateInsns, typeIdx('Landroid/webkit/WebChromeClient;'));
  emitInvoke1(onCreateInsns, 0x70, methodIdx('Landroid/webkit/WebChromeClient;', '<init>', 'V'), 2);
  emitInvoke2(onCreateInsns, 0x6e, methodIdx('Landroid/webkit/WebView;', 'setWebChromeClient', 'VWebChromeClient'), 0, 2);
  // const-string v2, "file:///android_asset/index.html"
  emit16(onCreateInsns, 0x021a);
  emit16(onCreateInsns, strIdx('file:///android_asset/index.html'));
  // invoke-virtual {v0, v2}, WebView.loadUrl(String)
  emitInvoke2(onCreateInsns, 0x6e, methodIdx('Landroid/webkit/WebView;', 'loadUrl', 'VString'), 0, 2);
  // invoke-virtual {v3, v0}, Activity.setContentView(View)
  emitInvoke2(onCreateInsns, 0x6e, methodIdx('Landroid/app/Activity;', 'setContentView', 'VView'), 3, 0);
  // return-void
  emit16(onCreateInsns, 0x000e);

  function buildCodeItem(regs: number, ins: number, outs: number, insns: number[]): Buffer {
    const buf = Buffer.alloc(16 + insns.length * 2);
    buf.writeUInt16LE(regs, 0);
    buf.writeUInt16LE(ins, 2);
    buf.writeUInt16LE(outs, 4);
    buf.writeUInt16LE(0, 6); // tries_size
    buf.writeUInt32LE(0, 8); // debug_info_off
    buf.writeUInt32LE(insns.length, 12); // insns_size
    insns.forEach((w, idx) => buf.writeUInt16LE(w & 0xffff, 16 + idx * 2));
    return padTo4(buf);
  }

  const initCodeItem = buildCodeItem(1, 1, 1, initInsns);
  const onCreateCodeItem = buildCodeItem(5, 2, 2, onCreateInsns);

  // Fixed header sizes & ID tables layout
  const headerSize = 0x70;
  const stringIdsOff = headerSize;
  const typeIdsOff = stringIdsOff + strings.length * 4;
  const protoIdsOff = typeIdsOff + types.length * 4;
  const methodIdsOff = protoIdsOff + protoEntries.length * 12;
  const classDefsOff = methodIdsOff + methods.length * 8;
  const dataOff = classDefsOff + 32; // 1 class_def

  // Layout data section cleanly
  let cursor = dataOff;

  // type_list items for protos with params (must be 4-byte aligned)
  const protoParamTypeListOff = new Map<string, number>();
  const typeListBuffers: Buffer[] = [];
  for (const [key, def] of protoEntries) {
    if (def.params.length > 0) {
      protoParamTypeListOff.set(key, cursor);
      const tl = Buffer.alloc(4 + def.params.length * 2);
      tl.writeUInt32LE(def.params.length, 0);
      def.params.forEach((p, idx) => tl.writeUInt16LE(typeIdx(p), 4 + idx * 2));
      const padded = padTo4(tl);
      typeListBuffers.push(padded);
      cursor += padded.length;
    }
  }

  // code_item items (already 4-byte aligned)
  const initCodeOff = cursor;
  cursor += initCodeItem.length;
  const onCreateCodeOff = cursor;
  cursor += onCreateCodeItem.length;

  // string_data_item items
  const stringDataOffsets: number[] = [];
  const stringDataBuffers: Buffer[] = [];
  for (const s of strings) {
    stringDataOffsets.push(cursor);
    const enc = encodeMutf8StringData(s);
    stringDataBuffers.push(enc);
    cursor += enc.length;
  }

  // class_data_item for MainActivity
  const classDataOff = cursor;
  const classDataBytes: number[] = [];
  writeUleb128(classDataBytes, 0); // static_fields_size
  writeUleb128(classDataBytes, 0); // instance_fields_size
  writeUleb128(classDataBytes, 1); // direct_methods_size (<init>)
  writeUleb128(classDataBytes, 1); // virtual_methods_size (onCreate)
  // direct method: <init>
  const initMId = methodIdx(mainClassDescriptor, '<init>', 'V');
  const onCreateMId = methodIdx(mainClassDescriptor, 'onCreate', 'VL');
  writeUleb128(classDataBytes, initMId);
  writeUleb128(classDataBytes, 0x10001); // ACC_PUBLIC | ACC_CONSTRUCTOR
  writeUleb128(classDataBytes, initCodeOff);
  // virtual method: onCreate
  writeUleb128(classDataBytes, onCreateMId);
  writeUleb128(classDataBytes, 0x0004); // ACC_PROTECTED
  writeUleb128(classDataBytes, onCreateCodeOff);
  const classDataBuf = Buffer.from(classDataBytes);
  cursor += classDataBuf.length;

  // Align to 4 before map_list
  const preMapPadLen = (4 - (cursor % 4)) % 4;
  const preMapPad = Buffer.alloc(preMapPadLen);
  cursor += preMapPadLen;
  const mapOff = cursor;

  // Build map_list
  const mapItems: Array<[number, number, number]> = [
    [0x0000, 1, 0],                                    // TYPE_HEADER_ITEM
    [0x0001, strings.length, stringIdsOff],            // TYPE_STRING_ID_ITEM
    [0x0002, types.length, typeIdsOff],                // TYPE_TYPE_ID_ITEM
    [0x0003, protoEntries.length, protoIdsOff],        // TYPE_PROTO_ID_ITEM
    [0x0005, methods.length, methodIdsOff],            // TYPE_METHOD_ID_ITEM
    [0x0006, 1, classDefsOff],                         // TYPE_CLASS_DEF_ITEM
    [0x1001, typeListBuffers.length, protoParamTypeListOff.get(protoEntries.find(([, d]) => d.params.length > 0)![0])!], // TYPE_TYPE_LIST
    [0x2001, 2, initCodeOff],                          // TYPE_CODE_ITEM
    [0x2002, strings.length, stringDataOffsets[0]],    // TYPE_STRING_DATA_ITEM
    [0x2000, 1, classDataOff],                         // TYPE_CLASS_DATA_ITEM
    [0x1000, 1, mapOff],                               // TYPE_MAP_LIST
  ];
  const mapListBuf = Buffer.alloc(4 + mapItems.length * 12);
  mapListBuf.writeUInt32LE(mapItems.length, 0);
  mapItems.forEach(([type, count, offset], idx) => {
    const base = 4 + idx * 12;
    mapListBuf.writeUInt16LE(type, base);
    mapListBuf.writeUInt16LE(0, base + 2);
    mapListBuf.writeUInt32LE(count, base + 4);
    mapListBuf.writeUInt32LE(offset, base + 8);
  });

  const fileSize = mapOff + mapListBuf.length;
  const dex = Buffer.alloc(fileSize);

  // Header (0x70 bytes)
  Buffer.from('dex\n035\0', 'ascii').copy(dex, 0);
  dex.writeUInt32LE(fileSize, 32);
  dex.writeUInt32LE(headerSize, 36);
  dex.writeUInt32LE(0x12345678, 40); // endian_tag
  dex.writeUInt32LE(0, 44); // link_size
  dex.writeUInt32LE(0, 48); // link_off
  dex.writeUInt32LE(mapOff, 52);
  dex.writeUInt32LE(strings.length, 56);
  dex.writeUInt32LE(stringIdsOff, 60);
  dex.writeUInt32LE(types.length, 64);
  dex.writeUInt32LE(typeIdsOff, 68);
  dex.writeUInt32LE(protoEntries.length, 72);
  dex.writeUInt32LE(protoIdsOff, 76);
  dex.writeUInt32LE(0, 80); // field_ids_size
  dex.writeUInt32LE(0, 84); // field_ids_off
  dex.writeUInt32LE(methods.length, 88);
  dex.writeUInt32LE(methodIdsOff, 92);
  dex.writeUInt32LE(1, 96); // class_defs_size
  dex.writeUInt32LE(classDefsOff, 100);
  dex.writeUInt32LE(fileSize - dataOff, 104); // data_size
  dex.writeUInt32LE(dataOff, 108); // data_off

  // string_ids
  stringDataOffsets.forEach((off, idx) => {
    dex.writeUInt32LE(off, stringIdsOff + idx * 4);
  });

  // type_ids
  types.forEach((t, idx) => {
    dex.writeUInt32LE(strIdx(t), typeIdsOff + idx * 4);
  });

  // proto_ids
  protoEntries.forEach(([key, def], idx) => {
    const base = protoIdsOff + idx * 12;
    dex.writeUInt32LE(strIdx(def.shorty), base);
    dex.writeUInt32LE(typeIdx(def.ret), base + 4);
    dex.writeUInt32LE(protoParamTypeListOff.get(key) || 0, base + 8);
  });

  // method_ids
  methods.forEach((m, idx) => {
    const base = methodIdsOff + idx * 8;
    dex.writeUInt16LE(typeIdx(m.cls), base);
    dex.writeUInt16LE(protoIdx(m.protoKey), base + 2);
    dex.writeUInt32LE(strIdx(m.name), base + 4);
  });

  // class_defs[0]: MainActivity
  dex.writeUInt32LE(typeIdx(mainClassDescriptor), classDefsOff);
  dex.writeUInt32LE(0x0001, classDefsOff + 4); // ACC_PUBLIC
  dex.writeUInt32LE(typeIdx('Landroid/app/Activity;'), classDefsOff + 8);
  dex.writeUInt32LE(0, classDefsOff + 12); // interfaces_off
  dex.writeUInt32LE(strIdx('MainActivity.java'), classDefsOff + 16);
  dex.writeUInt32LE(0, classDefsOff + 20); // annotations_off
  dex.writeUInt32LE(classDataOff, classDefsOff + 24);
  dex.writeUInt32LE(0, classDefsOff + 28); // static_values_off

  // Copy data blocks
  let writePos = dataOff;
  for (const b of [
    ...typeListBuffers,
    initCodeItem,
    onCreateCodeItem,
    ...stringDataBuffers,
    classDataBuf,
    preMapPad,
    mapListBuf,
  ]) {
    b.copy(dex, writePos);
    writePos += b.length;
  }

  // Finalize SHA-1 signature (bytes 12..31 over 32..EOF)
  const sha1 = crypto.createHash('sha1').update(dex.subarray(32)).digest();
  sha1.copy(dex, 12);

  // Finalize Adler-32 checksum (bytes 8..11 over 12..EOF)
  const csum = adler32(dex.subarray(12));
  dex.writeUInt32LE(csum, 8);

  return dex;
}
