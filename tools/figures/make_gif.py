"""帧序列 -> GIF：全局调色板 + 仅编码变化像素（其余设为透明）+ 按变化区域裁剪。
用法: python3 make_gif.py <frames_dir> <out.gif> <delay_cs> [verify]
"""
import sys, glob, io, struct
import numpy as np
from PIL import Image

frames_dir, out, delay = sys.argv[1], sys.argv[2], int(sys.argv[3])
verify = len(sys.argv) > 4
files = sorted(glob.glob(frames_dir + '/f*.png'))
N = len(files)
TRANSP = 255

# 1. 全局调色板：用若干帧拼接后做中位切分（255 色，留 1 个给透明）
sample_idx = sorted(set([0, N // 4, N // 2, (3 * N) // 4]))
samples = [Image.open(files[i]).convert('RGB') for i in sample_idx]
W, H = samples[0].size
small = [s.resize((W // 2, H // 2), Image.NEAREST) for s in samples]
mont = Image.new('RGB', (W // 2, H // 2 * len(small)))
for k, s in enumerate(small):
    mont.paste(s, (0, k * (H // 2)))
q = mont.quantize(colors=255, method=Image.Quantize.MEDIANCUT, kmeans=3, dither=Image.Dither.NONE)
pal = q.getpalette()[:255 * 3]
pal += [0, 0, 0] * (256 - len(pal) // 3)
pal_img = Image.new('P', (1, 1)); pal_img.putpalette(pal)
pal_arr = np.array(pal, dtype=np.uint8).reshape(256, 3)


def extract_image_block(b):
    packed = b[10]; pos = 13
    if packed & 0x80:
        pos += 3 * (2 ** ((packed & 7) + 1))
    while True:
        c = b[pos]
        if c == 0x21:
            pos += 2
            while b[pos]:
                pos += b[pos] + 1
            pos += 1
        elif c == 0x2C:
            ipacked = b[pos + 9]
            assert not (ipacked & 0x80), 'unexpected local palette'
            assert not (ipacked & 0x40), 'unexpected interlace'
            start = pos + 10
            p = start + 1
            while b[p]:
                p += b[p] + 1
            return b[start:p + 1]
        else:
            raise ValueError('bad gif block %x' % c)


def encode(idx):
    im = Image.fromarray(idx, 'P'); im.putpalette(pal)
    buf = io.BytesIO(); im.save(buf, 'GIF', optimize=False, interlace=False)
    b = buf.getvalue()
    # 确认 Pillow 没有改动调色板顺序
    assert b[10] & 0x80 and (b[10] & 7) == 7, 'palette size changed'
    assert b[13:13 + 768] == bytes(pal), 'palette reordered'
    return extract_image_block(b)


outb = bytearray(b'GIF89a')
outb += struct.pack('<HHBBB', W, H, 0xF7, 0, 0)
outb += bytes(pal)
outb += b'\x21\xFF\x0BNETSCAPE2.0\x03\x01\x00\x00\x00'
prev = None
quant_frames = {}
for i, f in enumerate(files):
    img = Image.open(f).convert('RGB')
    idx = np.array(img.quantize(palette=pal_img, dither=Image.Dither.NONE))
    if verify and i in (0, 1, N // 3, N - 1):
        quant_frames[i] = idx.copy()
    if prev is None:
        x0, y0, sub = 0, 0, idx
    else:
        ch = idx != prev
        if not ch.any():
            ys, xs = np.array([0]), np.array([0]); ch[0, 0] = True
        ys = np.where(ch.any(axis=1))[0]; xs = np.where(ch.any(axis=0))[0]
        y0, y1, x0, x1 = ys[0], ys[-1] + 1, xs[0], xs[-1] + 1
        sub = np.where(ch[y0:y1, x0:x1], idx[y0:y1, x0:x1], TRANSP).astype(np.uint8)
    prev = idx
    h, w = sub.shape
    outb += struct.pack('<BBBBHB', 0x21, 0xF9, 4, 0x05, delay, TRANSP) + b'\x00'
    outb += struct.pack('<BHHHHB', 0x2C, int(x0), int(y0), w, h, 0)
    outb += encode(np.ascontiguousarray(sub))
outb += b'\x3B'
open(out, 'wb').write(outb)
print(f'{out}: {N} frames, {len(outb)/1e6:.2f} MB')

if verify:
    g = Image.open(out)
    for i, qi in quant_frames.items():
        g.seek(i)
        got = np.array(g.convert('RGB'))
        exp = pal_arr[qi]
        print('verify frame', i, 'max diff', int(np.abs(got.astype(int) - exp.astype(int)).max()))
    src = np.array(Image.open(files[0]).convert('RGB')).astype(int)
    print('quantization error frame0: mean %.2f  p99 %.1f' % (np.abs(src - pal_arr[quant_frames[0]]).mean(), np.percentile(np.abs(src - pal_arr[quant_frames[0]]).max(axis=2), 99)))
