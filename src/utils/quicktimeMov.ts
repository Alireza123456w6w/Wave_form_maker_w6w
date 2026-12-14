/**
 * Pure TypeScript QuickTime (.mov) Muxer
 * Supports PNG-in-MOV video track (24-bit RGB or 32-bit RGBA alpha transparency)
 * and optional 16-bit little-endian PCM ('sowt') mono audio track.
 */

class ByteWriter {
  private buf: Uint8Array;
  private view: DataView;
  public pos = 0;

  constructor(initialCapacity: number) {
    this.buf = new Uint8Array(initialCapacity);
    this.view = new DataView(this.buf.buffer);
  }

  private ensure(extra: number) {
    if (this.pos + extra <= this.buf.length) return;
    let next = this.buf.length * 2;
    while (next < this.pos + extra) next *= 2;
    const grown = new Uint8Array(next);
    grown.set(this.buf.subarray(0, this.pos));
    this.buf = grown;
    this.view = new DataView(this.buf.buffer);
  }

  u8(v: number) {
    this.ensure(1);
    this.buf[this.pos++] = v & 0xff;
  }

  i16(v: number) {
    this.ensure(2);
    this.view.setInt16(this.pos, v, false);
    this.pos += 2;
  }

  u16(v: number) {
    this.ensure(2);
    this.view.setUint16(this.pos, v >>> 0, false);
    this.pos += 2;
  }

  u32(v: number) {
    this.ensure(4);
    this.view.setUint32(this.pos, v >>> 0, false);
    this.pos += 4;
  }

  zeros(n: number) {
    this.ensure(n);
    this.buf.fill(0, this.pos, this.pos + n);
    this.pos += n;
  }

  ascii(s: string) {
    this.ensure(s.length);
    for (let i = 0; i < s.length; i++) {
      this.buf[this.pos++] = s.charCodeAt(i) & 0xff;
    }
  }

  bytes(data: Uint8Array) {
    this.ensure(data.length);
    this.buf.set(data, this.pos);
    this.pos += data.length;
  }

  patchU32(offset: number, v: number) {
    this.view.setUint32(offset, v >>> 0, false);
  }

  toUint8Array(): Uint8Array {
    return this.buf.subarray(0, this.pos);
  }
}

function atom(type: string, writeBody: (w: ByteWriter) => void): Uint8Array {
  const w = new ByteWriter(256);
  w.u32(0);
  w.ascii(type);
  writeBody(w);
  w.patchU32(0, w.pos);
  return w.toUint8Array();
}

function fullAtom(type: string, version: number, flags: number, writeBody: (w: ByteWriter) => void): Uint8Array {
  return atom(type, (w) => {
    w.u32(((version & 0xff) << 24) | (flags & 0xffffff));
    writeBody(w);
  });
}

function concatAtoms(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function writeIdentityMatrix(w: ByteWriter) {
  w.u32(0x00010000);
  w.u32(0);
  w.u32(0);
  w.u32(0);
  w.u32(0x00010000);
  w.u32(0);
  w.u32(0);
  w.u32(0);
  w.u32(0x40000000);
}

export interface QuicktimeMovOptions {
  width: number;
  height: number;
  fps: number;
  transparent: boolean;
  pngFrames: Uint8Array[];
  audioSamples?: Int16Array | null;
  audioSampleRate?: number;
  repeat?: number;
}

interface QuicktimeMovParts {
  ftypAndMdatHeader: Uint8Array;
  pngFrames: Uint8Array[];
  repeat: number;
  singleAudioBytes: Uint8Array | null;
  moovAtom: Uint8Array;
  totalBytes: number;
}

function prepareQuicktimeMovParts(opts: QuicktimeMovOptions): QuicktimeMovParts {
  const { width, height, fps, transparent, pngFrames } = opts;
  const repeat = Math.max(1, Math.min(50, Math.round(opts.repeat || 1)));
  if (!pngFrames.length) {
    throw new Error('No video frames to mux into MOV');
  }

  const singleFrames = pngFrames.length;
  const totalFrames = singleFrames * repeat;
  const movieTimescale = 600;
  const videoTimescale = 60000;
  const frameDurationUnits = Math.max(1, Math.round(videoTimescale / fps));
  const videoDuration = totalFrames * frameDurationUnits;
  const movieDuration = Math.max(1, Math.round((videoDuration / videoTimescale) * movieTimescale));

  // Prepare audio PCM bytes ('sowt' = 16-bit little-endian) if audio is requested
  const audioSr = Math.max(8000, Math.round(opts.audioSampleRate || 32000));
  const hasAudio = Boolean(opts.audioSamples && opts.audioSamples.length > 0);
  const clipSingleDuration = singleFrames / fps;
  const audioSamplesPerPass = hasAudio
    ? Math.min(opts.audioSamples!.length, Math.max(1, Math.round(clipSingleDuration * audioSr)))
    : 0;
  const totalAudioSamples = hasAudio ? audioSamplesPerPass * repeat : 0;

  let singleAudioBytes: Uint8Array | null = null;
  if (hasAudio && opts.audioSamples) {
    singleAudioBytes = new Uint8Array(audioSamplesPerPass * 2);
    const dv = new DataView(singleAudioBytes.buffer);
    for (let i = 0; i < audioSamplesPerPass; i++) {
      dv.setInt16(i * 2, opts.audioSamples[i], true);
    }
  }

  // Compute ftyp + mdat header size so chunk offsets inside mdat are exact
  const ftypAtom = atom('ftyp', (w) => {
    w.ascii('qt  ');
    w.u32(0x00000200);
    w.ascii('qt  ');
  });

  let mdatPayloadSize = 0;
  for (let r = 0; r < repeat; r++) {
    for (let k = 0; k < singleFrames; k++) {
      mdatPayloadSize += pngFrames[k].length;
    }
  }
  if (hasAudio && singleAudioBytes) {
    mdatPayloadSize += singleAudioBytes.length * repeat;
  }

  const mdatOffset = ftypAtom.length;
  const mdatHeaderSize = 8;
  let cursor = mdatOffset + mdatHeaderSize;

  // Record exact offsets & sizes for all video frames
  const videoOffsets = new Uint32Array(totalFrames);
  const videoSizes = new Uint32Array(totalFrames);
  let vIdx = 0;
  for (let r = 0; r < repeat; r++) {
    for (let k = 0; k < singleFrames; k++) {
      videoOffsets[vIdx] = cursor;
      videoSizes[vIdx] = pngFrames[k].length;
      cursor += pngFrames[k].length;
      vIdx++;
    }
  }

  // Record audio chunks (split into ~1s chunks cleanly)
  const audioChunkOffsets: number[] = [];
  const audioChunkSampleCounts: number[] = [];
  if (hasAudio && singleAudioBytes) {
    const chunkSamplesTarget = audioSr; // ~1 sec per chunk
    for (let r = 0; r < repeat; r++) {
      let rem = audioSamplesPerPass;
      while (rem > 0) {
        const count = Math.min(chunkSamplesTarget, rem);
        audioChunkOffsets.push(cursor);
        audioChunkSampleCounts.push(count);
        cursor += count * 2;
        rem -= count;
      }
    }
  }

  // Build mvhd
  const mvhd = fullAtom('mvhd', 0, 0, (w) => {
    w.u32(0); // creation
    w.u32(0); // modification
    w.u32(movieTimescale);
    w.u32(movieDuration);
    w.u32(0x00010000); // rate 1.0
    w.u16(0x0100); // volume 1.0
    w.zeros(10);
    writeIdentityMatrix(w);
    w.zeros(24);
    w.u32(hasAudio ? 3 : 2); // nextTrackId
  });

  // Shared dinf -> dref
  const dinf = atom('dinf', (w) => {
    w.bytes(
      fullAtom('dref', 0, 0, (dw) => {
        dw.u32(1);
        dw.bytes(fullAtom('url ', 0, 1, () => {}));
      })
    );
  });

  // Video track
  const videoStsd = fullAtom('stsd', 0, 0, (w) => {
    w.u32(1);
    w.bytes(
      atom('png ', (vw) => {
        vw.zeros(6);
        vw.u16(1); // data_reference_index
        vw.u16(0); // version
        vw.u16(0); // revision
        vw.ascii('appl'); // vendor
        vw.u32(0); // temporal quality
        vw.u32(512); // spatial quality
        vw.u16(width);
        vw.u16(height);
        vw.u32(0x00480000); // 72 dpi
        vw.u32(0x00480000); // 72 dpi
        vw.u32(0); // data size
        vw.u16(1); // frame count
        // 32-byte Pascal string compressor name ("PNG")
        vw.u8(3);
        vw.ascii('PNG');
        vw.zeros(28);
        vw.u16(transparent ? 32 : 24); // depth (32 = RGBA with Alpha)
        vw.i16(-1); // standard color table
      })
    );
  });

  const videoStts = fullAtom('stts', 0, 0, (w) => {
    w.u32(1);
    w.u32(totalFrames);
    w.u32(frameDurationUnits);
  });

  const videoStsc = fullAtom('stsc', 0, 0, (w) => {
    w.u32(1);
    w.u32(1);
    w.u32(1);
    w.u32(1);
  });

  const videoStsz = fullAtom('stsz', 0, 0, (w) => {
    w.u32(0);
    w.u32(totalFrames);
    for (let i = 0; i < totalFrames; i++) {
      w.u32(videoSizes[i]);
    }
  });

  const videoStco = fullAtom('stco', 0, 0, (w) => {
    w.u32(totalFrames);
    for (let i = 0; i < totalFrames; i++) {
      w.u32(videoOffsets[i]);
    }
  });

  const videoTrak = atom('trak', (w) => {
    w.bytes(
      fullAtom('tkhd', 0, 0x0f, (tw) => {
        tw.u32(0);
        tw.u32(0);
        tw.u32(1); // trackId
        tw.u32(0);
        tw.u32(movieDuration);
        tw.zeros(8);
        tw.u16(0); // layer
        tw.u16(0); // alternateGroup
        tw.u16(0); // volume
        tw.u16(0);
        writeIdentityMatrix(tw);
        tw.u32((width & 0xffff) << 16);
        tw.u32((height & 0xffff) << 16);
      })
    );
    w.bytes(
      atom('mdia', (mw) => {
        mw.bytes(
          fullAtom('mdhd', 0, 0, (dw) => {
            dw.u32(0);
            dw.u32(0);
            dw.u32(videoTimescale);
            dw.u32(videoDuration);
            dw.u16(0x55c4); // 'und'
            dw.u16(0);
          })
        );
        mw.bytes(
          fullAtom('hdlr', 0, 0, (hw) => {
            hw.ascii('mhlr');
            hw.ascii('vide');
            hw.u32(0);
            hw.u32(0);
            hw.u32(0);
            hw.u8(12);
            hw.ascii('VideoHandler');
          })
        );
        mw.bytes(
          atom('minf', (nw) => {
            nw.bytes(
              fullAtom('vmhd', 0, 1, (vw) => {
                vw.u16(0);
                vw.u16(0);
                vw.u16(0);
                vw.u16(0);
              })
            );
            nw.bytes(dinf);
            nw.bytes(atom('stbl', (sw) => sw.bytes(concatAtoms([videoStsd, videoStts, videoStsc, videoStsz, videoStco]))));
          })
        );
      })
    );
  });

  const tracks: Uint8Array[] = [videoTrak];

  // Optional Audio Track ('sowt' 16-bit LE PCM)
  if (hasAudio && audioChunkOffsets.length > 0) {
    const audioStsd = fullAtom('stsd', 0, 0, (w) => {
      w.u32(1);
      w.bytes(
        atom('sowt', (aw) => {
          aw.zeros(6);
          aw.u16(1); // data_reference_index
          aw.u16(0); // version
          aw.u16(0); // revision
          aw.u32(0); // vendor
          aw.u16(1); // channels (mono)
          aw.u16(16); // bits per sample
          aw.u16(0); // compression id
          aw.u16(0); // packet size
          aw.u32((audioSr & 0xffff) << 16); // sample rate fixed 16.16
        })
      );
    });

    const audioStts = fullAtom('stts', 0, 0, (w) => {
      w.u32(1);
      w.u32(totalAudioSamples);
      w.u32(1);
    });

    // Compress consecutive chunks with identical sample counts in stsc
    const stscEntries: Array<{ firstChunk: number; samplesPerChunk: number }> = [];
    for (let i = 0; i < audioChunkSampleCounts.length; i++) {
      const cnt = audioChunkSampleCounts[i];
      if (!stscEntries.length || stscEntries[stscEntries.length - 1].samplesPerChunk !== cnt) {
        stscEntries.push({ firstChunk: i + 1, samplesPerChunk: cnt });
      }
    }

    const audioStsc = fullAtom('stsc', 0, 0, (w) => {
      w.u32(stscEntries.length);
      for (const e of stscEntries) {
        w.u32(e.firstChunk);
        w.u32(e.samplesPerChunk);
        w.u32(1);
      }
    });

    const audioStsz = fullAtom('stsz', 0, 0, (w) => {
      w.u32(2); // fixed sample size = 2 bytes per mono 16-bit sample
      w.u32(totalAudioSamples);
    });

    const audioStco = fullAtom('stco', 0, 0, (w) => {
      w.u32(audioChunkOffsets.length);
      for (const off of audioChunkOffsets) {
        w.u32(off);
      }
    });

    const audioTrak = atom('trak', (w) => {
      w.bytes(
        fullAtom('tkhd', 0, 0x0f, (tw) => {
          tw.u32(0);
          tw.u32(0);
          tw.u32(2); // trackId
          tw.u32(0);
          tw.u32(movieDuration);
          tw.zeros(8);
          tw.u16(0);
          tw.u16(0);
          tw.u16(0x0100); // volume 1.0
          tw.u16(0);
          writeIdentityMatrix(tw);
          tw.u32(0);
          tw.u32(0);
        })
      );
      w.bytes(
        atom('mdia', (mw) => {
          mw.bytes(
            fullAtom('mdhd', 0, 0, (dw) => {
              dw.u32(0);
              dw.u32(0);
              dw.u32(audioSr);
              dw.u32(totalAudioSamples);
              dw.u16(0x55c4);
              dw.u16(0);
            })
          );
          mw.bytes(
            fullAtom('hdlr', 0, 0, (hw) => {
              hw.ascii('mhlr');
              hw.ascii('soun');
              hw.u32(0);
              hw.u32(0);
              hw.u32(0);
              hw.u8(12);
              hw.ascii('SoundHandler');
            })
          );
          mw.bytes(
            atom('minf', (nw) => {
              nw.bytes(
                fullAtom('smhd', 0, 0, (sw) => {
                  sw.u16(0);
                  sw.u16(0);
                })
              );
              nw.bytes(dinf);
              nw.bytes(atom('stbl', (sw) => sw.bytes(concatAtoms([audioStsd, audioStts, audioStsc, audioStsz, audioStco]))));
            })
          );
        })
      );
    });
    tracks.push(audioTrak);
  }

  const moovAtom = atom('moov', (w) => {
    w.bytes(mvhd);
    for (const tr of tracks) w.bytes(tr);
  });

  const ftypAndMdatHeader = new Uint8Array(ftypAtom.length + mdatHeaderSize);
  ftypAndMdatHeader.set(ftypAtom, 0);
  const mdatHeadView = new DataView(ftypAndMdatHeader.buffer, ftypAtom.length, 8);
  mdatHeadView.setUint32(0, mdatHeaderSize + mdatPayloadSize, false);
  ftypAndMdatHeader[ftypAtom.length + 4] = 'm'.charCodeAt(0);
  ftypAndMdatHeader[ftypAtom.length + 5] = 'd'.charCodeAt(0);
  ftypAndMdatHeader[ftypAtom.length + 6] = 'a'.charCodeAt(0);
  ftypAndMdatHeader[ftypAtom.length + 7] = 't'.charCodeAt(0);

  const totalBytes = ftypAndMdatHeader.length + mdatPayloadSize + moovAtom.length;
  return {
    ftypAndMdatHeader,
    pngFrames,
    repeat,
    singleAudioBytes,
    moovAtom,
    totalBytes,
  };
}

/**
 * Zero-copy chunked Blob builder for large/long QuickTime (.mov) exports in browsers.
 */
export function buildQuicktimeMovBlob(opts: QuicktimeMovOptions): { blob: Blob; sizeBytes: number } {
  const parts = prepareQuicktimeMovParts(opts);
  const blobParts: BlobPart[] = [parts.ftypAndMdatHeader.slice()];
  for (let r = 0; r < parts.repeat; r++) {
    for (let k = 0; k < parts.pngFrames.length; k++) {
      const f = parts.pngFrames[k];
      blobParts.push(new Uint8Array(f.buffer as ArrayBuffer, f.byteOffset, f.byteLength));
    }
  }
  if (parts.singleAudioBytes) {
    const ab = parts.singleAudioBytes;
    for (let r = 0; r < parts.repeat; r++) {
      blobParts.push(new Uint8Array(ab.buffer as ArrayBuffer, ab.byteOffset, ab.byteLength));
    }
  }
  blobParts.push(parts.moovAtom.slice());
  return {
    blob: new Blob(blobParts, { type: 'video/quicktime' }),
    sizeBytes: parts.totalBytes,
  };
}

/**
 * Builds a complete, self-contained QuickTime (.mov) file as a contiguous Uint8Array.
 */
export function buildQuicktimeMov(opts: QuicktimeMovOptions): Uint8Array {
  const parts = prepareQuicktimeMovParts(opts);
  const out = new Uint8Array(parts.totalBytes);
  let writePos = 0;

  out.set(parts.ftypAndMdatHeader, writePos);
  writePos += parts.ftypAndMdatHeader.length;

  for (let r = 0; r < parts.repeat; r++) {
    for (let k = 0; k < parts.pngFrames.length; k++) {
      out.set(parts.pngFrames[k], writePos);
      writePos += parts.pngFrames[k].length;
    }
  }
  if (parts.singleAudioBytes) {
    for (let r = 0; r < parts.repeat; r++) {
      out.set(parts.singleAudioBytes, writePos);
      writePos += parts.singleAudioBytes.length;
    }
  }

  out.set(parts.moovAtom, writePos);
  return out;
}
