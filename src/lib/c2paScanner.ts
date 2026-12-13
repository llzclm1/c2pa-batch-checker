export interface C2paInspectionResult {
  id: string;
  fileName: string;
  sourceUrl?: string;
  fileSize: number;
  mimeType: string;
  hasC2pa: boolean;
  signaturePresent: boolean;
  aiDetected: boolean;
  status: 'C2PA_PRESENT' | 'AI_METADATA_ONLY' | 'NO_CREDENTIALS';
  claimGenerator?: string;
  signerIssuer?: string;
  aiTool?: string;
  assertions: string[];
  actions: string[];
  rawSnippets: string[];
  checkedAt: string;
}

export const CORS_PROXY_BASE = 'https://c2pa-cors-proxy.llzclm.workers.dev';
export const SAMPLE_OFFICIAL_C2PA_URL =
  'https://raw.githubusercontent.com/contentauth/c2pa-rs/main/sdk/tests/fixtures/CA.jpg';

const AI_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Adobe Firefly', regex: /adobe\s*firefly|firefly/i },
  { label: 'OpenAI / DALL-E / ChatGPT', regex: /openai|dall-?e|chatgpt|gpt-image/i },
  { label: 'Midjourney', regex: /midjourney/i },
  { label: 'Google Imagen / Gemini', regex: /google\s*imagen|synthid|gemini/i },
  { label: 'Stable Diffusion / ComfyUI', regex: /stable\s*diffusion|comfyui|automatic1111/i },
  {
    label: 'C2PA AI Disclosure (IPTC)',
    regex: /trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia/i,
  },
];

// Minimal RFC 8949 CBOR Decoder
class CborReader {
  private view: DataView;
  private bytes: Uint8Array;
  pos = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  private readLength(ai: number): number {
    if (ai < 24) return ai;
    if (ai === 24) return this.bytes[this.pos++];
    if (ai === 25) {
      const v = this.view.getUint16(this.pos, false);
      this.pos += 2;
      return v;
    }
    if (ai === 26) {
      const v = this.view.getUint32(this.pos, false);
      this.pos += 4;
      return v;
    }
    if (ai === 27) {
      const v = Number(this.view.getBigUint64(this.pos, false));
      this.pos += 8;
      return v;
    }
    return -1; // indefinite
  }

  decode(depth = 0): unknown {
    if (this.pos >= this.bytes.length || depth > 24) return undefined;
    const initial = this.bytes[this.pos++];
    const major = initial >>> 5;
    const ai = initial & 0x1f;

    if (major === 0) return this.readLength(ai);
    if (major === 1) return -1 - this.readLength(ai);
    if (major === 2) {
      const len = this.readLength(ai);
      if (len < 0) {
        const chunks: Uint8Array[] = [];
        while (this.pos < this.bytes.length && this.bytes[this.pos] !== 0xff) {
          const c = this.decode(depth + 1);
          if (c instanceof Uint8Array) chunks.push(c);
        }
        this.pos++;
        const total = chunks.reduce((s, c) => s + c.length, 0);
        const out = new Uint8Array(total);
        let off = 0;
        for (const c of chunks) {
          out.set(c, off);
          off += c.length;
        }
        return out;
      }
      const slice = this.bytes.subarray(this.pos, this.pos + len);
      this.pos += len;
      return slice;
    }
    if (major === 3) {
      const len = this.readLength(ai);
      if (len < 0) {
        const parts: string[] = [];
        while (this.pos < this.bytes.length && this.bytes[this.pos] !== 0xff) {
          const p = this.decode(depth + 1);
          if (typeof p === 'string') parts.push(p);
        }
        this.pos++;
        return parts.join('');
      }
      const slice = this.bytes.subarray(this.pos, this.pos + len);
      this.pos += len;
      return new TextDecoder('utf-8').decode(slice);
    }
    if (major === 4) {
      const len = this.readLength(ai);
      const arr: unknown[] = [];
      if (len < 0) {
        while (this.pos < this.bytes.length && this.bytes[this.pos] !== 0xff) {
          arr.push(this.decode(depth + 1));
        }
        this.pos++;
      } else {
        for (let i = 0; i < len && this.pos < this.bytes.length; i++) {
          arr.push(this.decode(depth + 1));
        }
      }
      return arr;
    }
    if (major === 5) {
      const len = this.readLength(ai);
      const obj: Record<string, unknown> = {};
      if (len < 0) {
        while (this.pos < this.bytes.length && this.bytes[this.pos] !== 0xff) {
          const k = this.decode(depth + 1);
          const v = this.decode(depth + 1);
          obj[String(k)] = v;
        }
        this.pos++;
      } else {
        for (let i = 0; i < len && this.pos < this.bytes.length; i++) {
          const k = this.decode(depth + 1);
          const v = this.decode(depth + 1);
          obj[String(k)] = v;
        }
      }
      return obj;
    }
    if (major === 6) {
      this.readLength(ai); // tag number
      return this.decode(depth + 1);
    }
    if (major === 7) {
      if (ai === 20) return false;
      if (ai === 21) return true;
      if (ai === 22 || ai === 23) return null;
      if (ai === 25) {
        this.pos += 2;
        return 0;
      }
      if (ai === 26) {
        const v = this.view.getFloat32(this.pos, false);
        this.pos += 4;
        return v;
      }
      if (ai === 27) {
        const v = this.view.getFloat64(this.pos, false);
        this.pos += 8;
        return v;
      }
    }
    return undefined;
  }
}

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  let s = '';
  const end = Math.min(bytes.length, start + len);
  for (let i = start; i < end; i++) s += String.fromCharCode(bytes[i]);
  return s;
}

// Reassemble JUMBF superbox payload from JPEG XT APP11 (0xFFEB), PNG caBX, WebP C2PA, or BMFF uuid/jumb
function extractJumbfPayloads(bytes: Uint8Array): Uint8Array[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const results: Uint8Array[] = [];

  // 1. JPEG (FF D8) -> Reassemble APP11 (FF EB 'JP') packets by En + Z
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    const instances = new Map<number, Array<{ z: number; data: Uint8Array }>>();
    let pos = 2;
    while (pos + 4 <= bytes.length) {
      if (bytes[pos] !== 0xff) {
        pos++;
        continue;
      }
      const marker = bytes[pos + 1];
      if (marker === 0xff) {
        pos++;
        continue;
      }
      if (marker === 0xda || marker === 0xd9) break; // SOS or EOI
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        pos += 2;
        continue;
      }
      const segLen = view.getUint16(pos + 2, false);
      if (segLen < 2 || pos + 2 + segLen > bytes.length) break;

      if (marker === 0xeb && segLen >= 18) {
        const segStart = pos + 4;
        const segEnd = pos + 2 + segLen;
        if (bytes[segStart] === 0x4a && bytes[segStart + 1] === 0x50) {
          // 'JP'
          const en = view.getUint16(segStart + 2, false);
          const z = view.getUint32(segStart + 4, false);
          const lbox = view.getUint32(segStart + 8, false);
          const tbox = readAscii(bytes, segStart + 12, 4);
          if (tbox === 'jumb') {
            const hdrSize = lbox === 1 ? 24 : 16;
            if (segStart + hdrSize <= segEnd) {
              const list = instances.get(en) || [];
              list.push({ z, data: bytes.subarray(segStart + hdrSize, segEnd) });
              instances.set(en, list);
            }
          }
        }
      }
      pos += 2 + segLen;
    }

    for (const packets of instances.values()) {
      packets.sort((a, b) => a.z - b.z);
      const total = packets.reduce((sum, p) => sum + p.data.length, 0);
      const merged = new Uint8Array(total);
      let off = 0;
      for (const p of packets) {
        merged.set(p.data, off);
        off += p.data.length;
      }
      results.push(merged);
    }
    if (results.length > 0) return results;
  }

  // 2. PNG (89 50 4E 47) -> caBX chunk
  if (
    bytes.length > 16 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    let pos = 8;
    while (pos + 12 <= bytes.length) {
      const len = view.getUint32(pos, false);
      const type = readAscii(bytes, pos + 4, 4);
      if (pos + 12 + len > bytes.length) break;
      if (type === 'caBX' && len > 8) {
        // caBX data is a full jumb box (<len32> 'jumb' <children>)
        const innerType = readAscii(bytes, pos + 12, 4);
        results.push(
          innerType === 'jumb'
            ? bytes.subarray(pos + 16, pos + 8 + len)
            : bytes.subarray(pos + 8, pos + 8 + len)
        );
      }
      pos += 12 + len;
    }
    if (results.length > 0) return results;
  }

  // 3. Generic ISO-BMFF (AVIF / HEIC / MP4) or raw JUMBF box scan
  for (let i = 0; i + 8 <= Math.min(bytes.length, 2_000_000); i++) {
    if (
      bytes[i + 4] === 0x6a &&
      bytes[i + 5] === 0x75 &&
      bytes[i + 6] === 0x6d &&
      bytes[i + 7] === 0x62
    ) {
      // 'jumb'
      const boxLen = view.getUint32(i, false);
      if (boxLen >= 16 && i + boxLen <= bytes.length) {
        results.push(bytes.subarray(i + 8, i + boxLen));
        break;
      }
    }
  }
  return results;
}

// Extract X.509 Organization (2.5.4.10 -> 55 04 0a) and Common Name (2.5.4.3 -> 55 04 03) from DER bytes
function extractX509Entity(der: Uint8Array): string | undefined {
  const readOidValue = (oidByte: number): string[] => {
    const vals: string[] = [];
    for (let i = 0; i + 6 < der.length; i++) {
      if (der[i] === 0x06 && der[i + 1] === 0x03 && der[i + 2] === 0x55 && der[i + 3] === 0x04 && der[i + 4] === oidByte) {
        const strTag = der[i + 5];
        const strLen = der[i + 6];
        if (
          (strTag === 0x0c || strTag === 0x13 || strTag === 0x16) &&
          strLen > 1 &&
          strLen < 80 &&
          i + 7 + strLen <= der.length
        ) {
          const val = new TextDecoder('utf-8')
            .decode(der.subarray(i + 7, i + 7 + strLen))
            .trim();
          if (val) vals.push(val);
        }
      }
    }
    return vals;
  };
  const orgs = readOidValue(0x0a);
  const cns = readOidValue(0x03);
  // Subject usually comes after Issuer in X.509 TBSCertificate
  if (orgs.length > 0) return orgs[orgs.length - 1];
  if (cns.length > 0) return cns[cns.length - 1];
  return undefined;
}

interface ParsedJumbfInfo {
  labels: Set<string>;
  claimGenerator?: string;
  title?: string;
  signerIssuer?: string;
  signaturePresent: boolean;
  actions: string[];
  aiTool?: string;
}

function walkJumbfChildren(buf: Uint8Array, info: ParsedJumbfInfo, currentLabel = ''): void {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let pos = 0;
  let boxLabel = currentLabel;

  while (pos + 8 <= buf.length) {
    let size = view.getUint32(pos, false);
    const type = readAscii(buf, pos + 4, 4);
    let hdr = 8;
    if (size === 1 && pos + 16 <= buf.length) {
      size = Number(view.getBigUint64(pos + 8, false));
      hdr = 16;
    } else if (size === 0) {
      size = buf.length - pos;
    }
    if (size < hdr || pos + size > buf.length) break;

    const body = buf.subarray(pos + hdr, pos + size);

    if (type === 'jumd' && body.length >= 17) {
      const toggles = body[16];
      if ((toggles & 0x02) !== 0 && body.length > 17) {
        let nul = 17;
        while (nul < body.length && body[nul] !== 0) nul++;
        const lbl = new TextDecoder('utf-8').decode(body.subarray(17, nul)).trim();
        if (lbl) {
          boxLabel = lbl;
          // Record clean assertion / C2PA box labels (skip internal manifest URN UUIDs)
          if (
            (lbl.startsWith('c2pa.') || lbl.startsWith('stds.') || lbl.startsWith('com.')) &&
            lbl !== 'c2pa.assertions'
          ) {
            // Strip multi-instance suffixes like __1 if desired, or keep clean label
            info.labels.add(lbl);
          }
        }
      }
    } else if (type === 'jumb') {
      walkJumbfChildren(body, info, boxLabel);
    } else if (type === 'c2cs' || (boxLabel === 'c2pa.signature' && type !== 'jumd')) {
      info.signaturePresent = true;
      try {
        const cose = new CborReader(body).decode();
        if (Array.isArray(cose) && cose.length === 4) {
          const unprot = cose[1] as Record<string, unknown> | undefined;
          const x5 = unprot?.['33'] || unprot?.x5chain;
          const firstCert = Array.isArray(x5) ? x5[0] : x5;
          if (firstCert instanceof Uint8Array) {
            info.signerIssuer = extractX509Entity(firstCert);
          }
        }
      } catch {
        // fallback below
      }
      if (!info.signerIssuer) {
        info.signerIssuer = extractX509Entity(body);
      }
    } else if (type === 'cbor') {
      try {
        const decoded = new CborReader(body).decode() as Record<string, unknown> | undefined;
        if (decoded && typeof decoded === 'object') {
          // 1. c2pa.claim / c2pa.claim.v2
          if (boxLabel.startsWith('c2pa.claim')) {
            if (typeof decoded.claim_generator === 'string') {
              info.claimGenerator = decoded.claim_generator.split(/\s+/)[0].replace(/_/g, ' ');
              if (decoded.claim_generator.length <= 48) {
                info.claimGenerator = decoded.claim_generator;
              }
            }
            const genInfo = decoded.claim_generator_info;
            const infoObj = Array.isArray(genInfo) ? genInfo[0] : genInfo;
            if (infoObj && typeof infoObj === 'object' && 'name' in infoObj) {
              const nm = String((infoObj as Record<string, unknown>).name || '');
              const ver = String((infoObj as Record<string, unknown>).version || '');
              if (nm) info.claimGenerator = ver ? `${nm} ${ver}` : nm;
            }
            if (typeof decoded['dc:title'] === 'string') {
              info.title = decoded['dc:title'];
            }
          }

          // 2. c2pa.actions / c2pa.actions.v2
          if (boxLabel.startsWith('c2pa.actions') && Array.isArray(decoded.actions)) {
            for (const act of decoded.actions as Array<Record<string, unknown>>) {
              if (typeof act?.action === 'string') {
                const dst = typeof act.digitalSourceType === 'string' ? act.digitalSourceType : '';
                const isAi =
                  /trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia/i.test(dst);
                info.actions.push(isAi ? `${act.action} (AI Generated)` : act.action);
                if (isAi && !info.aiTool) {
                  info.aiTool =
                    typeof act.softwareAgent === 'string'
                      ? act.softwareAgent
                      : 'C2PA AI Disclosure (IPTC)';
                }
              }
            }
          }
        }
      } catch {
        // ignore malformed CBOR
      }
    }

    pos += size;
  }
}

export function inspectBytes(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string,
  sourceUrl?: string
): C2paInspectionResult {
  const jumbfPayloads = extractJumbfPayloads(bytes);
  const info: ParsedJumbfInfo = {
    labels: new Set<string>(),
    signaturePresent: false,
    actions: [],
  };

  for (const payload of jumbfPayloads) {
    walkJumbfChildren(payload, info);
  }

  // Also scan raw metadata window (first 1.5MB) for XMP/EXIF/PNG-tEXt AI markers & fallback labels
  const windowBytes = bytes.length <= 1_500_000 ? bytes : bytes.subarray(0, 1_500_000);
  const rawText = new TextDecoder('latin1').decode(windowBytes);

  if (info.claimGenerator) {
    for (const p of AI_PATTERNS) {
      if (p.regex.test(info.claimGenerator)) {
        info.aiTool = p.label;
        break;
      }
    }
  }
  if (!info.aiTool) {
    for (const p of AI_PATTERNS) {
      if (p.regex.test(rawText)) {
        info.aiTool = p.label;
        break;
      }
    }
  }

  const hasC2pa = jumbfPayloads.length > 0 && (info.labels.size > 0 || info.signaturePresent);
  const assertions = Array.from(info.labels);

  const snippets: string[] = [];
  if (hasC2pa) {
    snippets.push('Verified JUMBF / C2PA manifest container structure');
    if (info.claimGenerator) snippets.push(`Claim Generator: ${info.claimGenerator}`);
    if (info.signaturePresent) {
      snippets.push(
        info.signerIssuer
          ? `COSE_Sign1 cryptographic signature present (X.509 Signer: ${info.signerIssuer})`
          : 'COSE_Sign1 cryptographic signature box (c2pa.signature) present'
      );
    }
    if (info.actions.length > 0) {
      snippets.push(`Recorded C2PA Actions: ${Array.from(new Set(info.actions)).join(', ')}`);
    }
  } else if (info.aiTool) {
    snippets.push(`AI generation metadata detected (${info.aiTool}) without C2PA signature`);
  } else {
    snippets.push('No JUMBF/C2PA manifest or AI disclosure metadata found.');
  }

  const status: C2paInspectionResult['status'] = hasC2pa
    ? 'C2PA_PRESENT'
    : info.aiTool
    ? 'AI_METADATA_ONLY'
    : 'NO_CREDENTIALS';

  return {
    id: `${fileName}-${bytes.length}-${Math.random().toString(36).slice(2, 7)}`,
    fileName,
    sourceUrl,
    fileSize: bytes.length,
    mimeType: mimeType || 'application/octet-stream',
    hasC2pa,
    signaturePresent: info.signaturePresent,
    aiDetected: Boolean(info.aiTool),
    status,
    claimGenerator: info.claimGenerator,
    signerIssuer: info.signerIssuer,
    aiTool: info.aiTool,
    assertions,
    actions: Array.from(new Set(info.actions)),
    rawSnippets: snippets,
    checkedAt: new Date().toISOString(),
  };
}

export async function inspectMediaFile(file: File): Promise<C2paInspectionResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return inspectBytes(bytes, file.name, file.type);
}

export async function inspectRemoteUrl(rawUrl: string): Promise<C2paInspectionResult> {
  const target = rawUrl.trim();
  const proxyUrl = `${CORS_PROXY_BASE}/?url=${encodeURIComponent(target)}`;
  const res = await fetch(proxyUrl);
  if (!res.ok) {
    throw new Error(`Failed to fetch URL (${res.status}): ${target}`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  const urlObj = new URL(target);
  const fileName = urlObj.pathname.split('/').filter(Boolean).pop() || urlObj.hostname;
  return inspectBytes(bytes, fileName, res.headers.get('content-type') || 'image/jpeg', target);
}

export const SAMPLE_RESULTS: C2paInspectionResult[] = [
  {
    id: 'sample-1',
    fileName: 'leica_m11p_street_photo.jpg',
    fileSize: 4_820_110,
    mimeType: 'image/jpeg',
    hasC2pa: true,
    signaturePresent: true,
    aiDetected: false,
    status: 'C2PA_PRESENT',
    claimGenerator: 'Leica M11-P Hardware Signer',
    signerIssuer: 'Leica Camera AG',
    assertions: ['c2pa.actions', 'c2pa.hash.data', 'c2pa.claim', 'c2pa.signature', 'stds.exif'],
    actions: ['c2pa.created'],
    rawSnippets: [
      'Verified JUMBF / C2PA manifest container structure',
      'Claim Generator: Leica M11-P Hardware Signer',
      'COSE_Sign1 cryptographic signature present (X.509 Signer: Leica Camera AG)',
    ],
    checkedAt: new Date().toISOString(),
  },
  {
    id: 'sample-2',
    fileName: 'hero_banner_firefly_v3.png',
    fileSize: 2_310_450,
    mimeType: 'image/png',
    hasC2pa: true,
    signaturePresent: true,
    aiDetected: true,
    status: 'C2PA_PRESENT',
    claimGenerator: 'Adobe Firefly 3.0',
    signerIssuer: 'Adobe Inc.',
    aiTool: 'Adobe Firefly',
    assertions: ['c2pa.actions.v2', 'c2pa.claim.v2', 'c2pa.signature', 'c2pa.ingredient'],
    actions: ['c2pa.created (AI Generated)'],
    rawSnippets: [
      'Verified JUMBF / C2PA manifest container structure',
      'Claim Generator: Adobe Firefly 3.0',
      'COSE_Sign1 cryptographic signature present (X.509 Signer: Adobe Inc.)',
      'Recorded C2PA Actions: c2pa.created (AI Generated)',
    ],
    checkedAt: new Date().toISOString(),
  },
  {
    id: 'sample-3',
    fileName: 'whatsapp_recompressed_img.jpg',
    fileSize: 184_320,
    mimeType: 'image/jpeg',
    hasC2pa: false,
    signaturePresent: false,
    aiDetected: false,
    status: 'NO_CREDENTIALS',
    assertions: [],
    actions: [],
    rawSnippets: ['No JUMBF/C2PA manifest or AI disclosure metadata found.'],
    checkedAt: new Date().toISOString(),
  },
];
