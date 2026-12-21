// ===== 纯原生零依赖 BPE 分词引擎（支持全部 10 套官方词表，浏览器 & Node 双端通用） =====
(function (root) {
  const TD = new TextDecoder('utf-8', { fatal: false });
  const TD_FATAL = new TextDecoder('utf-8', { fatal: true });
  const TE = new TextEncoder();

  const CONTRACTION = "'(?:[sSdDmMtT]|[lL][lL]|[vV][eE]|[rR][eE])";
  const PRE_PATTERNS = {
    gpt2: [new RegExp("'(?:[sdmt]|ll|ve|re)| ?\\p{L}+| ?\\p{N}+| ?[^\\s\\p{L}\\p{N}]+|\\s+(?!\\S)|\\s+", 'gu')],
    cl100k: [new RegExp(`${CONTRACTION}|[^\\r\\n\\p{L}\\p{N}]?\\p{L}+|\\p{N}{1,3}| ?[^\\s\\p{L}\\p{N}]+[\\r\\n]*|\\s*[\\r\\n]|\\s+(?!\\S)|\\s+`, 'gu')],
    llama3: [new RegExp(`${CONTRACTION}|[^\\r\\n\\p{L}\\p{N}]?\\p{L}+|\\p{N}{1,3}| ?[^\\s\\p{L}\\p{N}]+[\\r\\n]*|\\s*[\\r\\n]+|\\s+(?!\\S)|\\s+`, 'gu')],
    o200k: [new RegExp(`[^\\r\\n\\p{L}\\p{N}]?[\\p{Lu}\\p{Lt}\\p{Lm}\\p{Lo}\\p{M}]*[\\p{Ll}\\p{Lm}\\p{Lo}\\p{M}]+(?:${CONTRACTION})?|[^\\r\\n\\p{L}\\p{N}]?[\\p{Lu}\\p{Lt}\\p{Lm}\\p{Lo}\\p{M}]+[\\p{Ll}\\p{Lm}\\p{Lo}\\p{M}]*(?:${CONTRACTION})?|\\p{N}{1,3}| ?[^\\s\\p{L}\\p{N}]+[\\r\\n/]*|\\s*[\\r\\n]+|\\s+(?!\\S)|\\s+`, 'gu')],
    qwen: [new RegExp(`${CONTRACTION}|[^\\r\\n\\p{L}\\p{N}]?\\p{L}+|\\p{N}| ?[^\\s\\p{L}\\p{N}]+[\\r\\n]*|\\s*[\\r\\n]+|\\s+(?!\\S)|\\s+`, 'gu')],
    kimi: [new RegExp(`[\\p{sc=Han}]+|[^\\r\\n\\p{L}\\p{N}]?(?:(?!\\p{sc=Han})[\\p{Lu}\\p{Lt}\\p{Lm}\\p{Lo}\\p{M}])*(?:(?!\\p{sc=Han})[\\p{Ll}\\p{Lm}\\p{Lo}\\p{M}])+(?:${CONTRACTION})?|[^\\r\\n\\p{L}\\p{N}]?(?:(?!\\p{sc=Han})[\\p{Lu}\\p{Lt}\\p{Lm}\\p{Lo}\\p{M}])+(?:(?!\\p{sc=Han})[\\p{Ll}\\p{Lm}\\p{Lo}\\p{M}])*(?:${CONTRACTION})?|\\p{N}{1,3}| ?[^\\s\\p{L}\\p{N}]+[\\r\\n]*|\\s*[\\r\\n]+|\\s+(?!\\S)|\\s+`, 'gu')],
    deepseek: [
      /\p{N}{1,3}/gu,
      /[\u4e00-\u9fa5\u3040-\u309f\u30a0-\u30ff]+/gu,
      /[!"#$%&'()*+,\-./:;<=>?@\[\\\]^_`{|}~][A-Za-z]+|[^\r\n\p{L}\p{P}\p{S}]?[\p{L}\p{M}]+| ?[\p{P}\p{S}]+[\r\n]*|\s*[\r\n]+|\s+(?!\S)|\s+/gu
    ]
  };

  function bytesToKey(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    return s;
  }

  function bytesToHex(u8) {
    let out = '';
    for (let i = 0; i < u8.length; i++) {
      if (i) out += ' ';
      out += u8[i].toString(16).toUpperCase().padStart(2, '0');
    }
    return out;
  }

  function splitIsolated(chunks, re) {
    const out = [];
    for (let c = 0; c < chunks.length; c++) {
      const str = chunks[c];
      if (!str) continue;
      re.lastIndex = 0;
      let pos = 0;
      let m;
      while ((m = re.exec(str)) !== null) {
        if (m.index > pos) out.push(str.slice(pos, m.index));
        if (m[0]) out.push(m[0]);
        pos = m.index + m[0].length;
        if (m[0].length === 0) re.lastIndex++;
      }
      if (pos < str.length) out.push(str.slice(pos));
    }
    return out;
  }

  /** 解析紧凑二进制词表（解压后的 Uint8Array） */
  function parseBinaryVocab(u8, mode) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const count = dv.getUint32(0, true);
    let off = 4;
    const isSp = mode === 'sp_bpe';
    const rankMap = new Map();
    const idToBytes = new Array(count);
    const idToStr = isSp ? new Array(count) : null;

    for (let id = 0; id < count; id++) {
      let len = u8[off++];
      if (len === 255) {
        len = dv.getUint16(off, true);
        off += 2;
      }
      if (!len) {
        idToBytes[id] = null;
        if (isSp) idToStr[id] = '';
        continue;
      }
      const slice = u8.subarray(off, off + len);
      off += len;

      if (isSp) {
        const piece = TD.decode(slice);
        idToStr[id] = piece;
        if (/^<0x[0-9A-F]{2}>$/.test(piece)) {
          idToBytes[id] = new Uint8Array([parseInt(piece.slice(3, 5), 16)]);
          rankMap.set(piece, id);
        } else {
          idToBytes[id] = TE.encode(piece.replace(/▁/g, ' '));
          if (!(piece.startsWith('<') && piece.endsWith('>'))) {
            rankMap.set(piece, id);
          }
        }
      } else {
        idToBytes[id] = slice;
        rankMap.set(bytesToKey(slice), id);
      }
    }

    return { mode, count, rankMap, idToBytes, idToStr };
  }

  function bpeMerge(parts, rankMap) {
    if (parts.length <= 1) return parts;
    while (parts.length > 1) {
      let bestRank = Infinity;
      let bestIdx = -1;
      for (let i = 0; i < parts.length - 1; i++) {
        const r = rankMap.get(parts[i] + parts[i + 1]);
        if (r !== undefined && r < bestRank) {
          bestRank = r;
          bestIdx = i;
        }
      }
      if (bestIdx === -1) break;
      parts.splice(bestIdx, 2, parts[bestIdx] + parts[bestIdx + 1]);
    }
    return parts;
  }

  /** 将任意文本按指定官方模型编码为精确 Token ID 数组 */
  function encodeIds(vocab, text) {
    if (!text) return [];
    const { mode, rankMap } = vocab;

    if (mode === 'sp_bpe') {
      const s = text.replace(/ /g, '▁');
      const parts = [];
      for (const ch of s) {
        if (rankMap.has(ch)) {
          parts.push(ch);
        } else {
          const b = TE.encode(ch);
          for (let i = 0; i < b.length; i++) {
            parts.push('<0x' + b[i].toString(16).toUpperCase().padStart(2, '0') + '>');
          }
        }
      }
      bpeMerge(parts, rankMap);
      return parts.map(p => rankMap.get(p));
    }

    const input = mode === 'qwen' ? text.normalize('NFC') : text;
    let chunks = [input];
    const pats = PRE_PATTERNS[mode];
    for (let i = 0; i < pats.length; i++) {
      chunks = splitIsolated(chunks, pats[i]);
    }

    const ids = [];
    for (let c = 0; c < chunks.length; c++) {
      const bytes = TE.encode(chunks[c]);
      if (!bytes.length) continue;
      const fullKey = bytesToKey(bytes);
      const direct = rankMap.get(fullKey);
      if (direct !== undefined) {
        ids.push(direct);
        continue;
      }
      const parts = new Array(bytes.length);
      for (let i = 0; i < bytes.length; i++) parts[i] = String.fromCharCode(bytes[i]);
      bpeMerge(parts, rankMap);
      for (let i = 0; i < parts.length; i++) ids.push(rankMap.get(parts[i]));
    }
    return ids;
  }

  /** 编码并附带丰富的可视化元信息：解码文字、整词/单字/碎字节识别与所属原字反推 */
  function tokenizeDetailed(vocab, text) {
    const ids = encodeIds(vocab, text);
    const tokens = ids.map((id, idx) => {
      const raw = vocab.idToBytes[id] || new Uint8Array(0);
      let dec = '';
      let broken = false;
      try {
        dec = TD_FATAL.decode(raw);
      } catch {
        dec = TD.decode(raw);
        broken = true;
      }
      const trimmed = dec.trim();
      const zhChars = trimmed.match(/[\u4e00-\u9fff]/g) || [];
      const isPureZh = trimmed.length > 0 && zhChars.length === trimmed.length;
      return {
        idx,
        id,
        bytes: raw,
        byteLen: raw.length,
        hex: bytesToHex(raw),
        dec,
        broken,
        isZhMulti: !broken && zhChars.length >= 2 && isPureZh,
        isZhSingle: !broken && zhChars.length === 1 && isPureZh,
        hasZh: !broken && zhChars.length > 0,
        charGroup: null,
        groupPos: 0,
        groupTotal: 0
      };
    });

    // 将相邻的碎字节组拼回完整 UTF-8 字符，标注每个碎字节属于哪个原字（如「饕」被拆成 2 块）
    let i = 0;
    while (i < tokens.length) {
      if (!tokens[i].broken) { i++; continue; }
      let j = i;
      const merged = [];
      while (j < tokens.length && tokens[j].broken) {
        const b = tokens[j].bytes;
        for (let k = 0; k < b.length; k++) merged.push(b[k]);
        j++;
        try {
          const okStr = TD_FATAL.decode(new Uint8Array(merged));
          if (okStr) {
            const total = j - i;
            for (let m = i; m < j; m++) {
              tokens[m].charGroup = okStr;
              tokens[m].groupPos = m - i + 1;
              tokens[m].groupTotal = total;
            }
            break;
          }
        } catch {
          // 继续拼接直到凑成完整 UTF-8 字符
        }
      }
      i = j;
    }

    return tokens;
  }

  /** 在已加载词表中精确查找一个词是否作为单个原生 Token 被收录 */
  function lookupExact(vocab, word) {
    if (!word) return null;
    if (vocab.mode === 'sp_bpe') {
      const w = word.replace(/ /g, '▁');
      const id = vocab.rankMap.get(w);
      return id !== undefined ? { id, exact: true } : null;
    }
    const key = bytesToKey(TE.encode(word));
    const id = vocab.rankMap.get(key);
    return id !== undefined ? { id, exact: true } : null;
  }

  /** 词典模糊检索（查所有包含该子串的完整词条，限制返回上限） */
  function searchVocab(vocab, query, multiZhOnly, limit = 60) {
    const res = [];
    const q = query.trim().toLowerCase();
    for (let id = 0; id < vocab.count; id++) {
      const raw = vocab.idToBytes[id];
      if (!raw || !raw.length) continue;
      let dec;
      try { dec = TD_FATAL.decode(raw); } catch { continue; }
      const trimmed = dec.trim();
      if (multiZhOnly) {
        if (trimmed.length < 2 || !/^[\u4e00-\u9fff]+$/.test(trimmed)) continue;
      }
      if (q && !dec.toLowerCase().includes(q) && String(id) !== q) continue;
      res.push({ id, dec, hex: bytesToHex(raw) });
      if (res.length >= limit) break;
    }
    return res;
  }

  const api = { parseBinaryVocab, encodeIds, tokenizeDetailed, lookupExact, searchVocab };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DADA_BPE = api;
})(typeof window !== 'undefined' ? window : globalThis);
