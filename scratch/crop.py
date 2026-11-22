import struct, zlib

def crop_png(src_path, dst_path, x_pct1, y_pct1, x_pct2, y_pct2):
    with open(src_path, 'rb') as f:
        data = f.read()
    
    # Read PNG header
    w, h = struct.unpack('>LL', data[16:24])
    
    # Parse IDAT chunks
    idat = b''
    pos = 8
    while pos < len(data):
        length = struct.unpack('>I', data[pos:pos+4])[0]
        ctype = data[pos+4:pos+8]
        if ctype == b'IDAT':
            idat += data[pos+8:pos+8+length]
        pos += 12 + length
    
    decompressed = zlib.decompress(idat)
    
    # Each row has 1 filter byte + w * 4 bytes (RGBA) or w * 3 (RGB)
    bpp = 4 if data[25] == 6 else 3
    stride = 1 + w * bpp
    
    x1, y1 = int(w * x_pct1), int(h * y_pct1)
    x2, y2 = int(w * x_pct2), int(h * y_pct2)
    cw, ch = x2 - x1, y2 - y1
    
    # Simple unfilter (assuming filter 0 or let's read raw scanlines)
    # Actually, Python can use tkinter or System.Drawing via PowerShell!
    print(f"Source size: {w}x{h}, Crop size: {cw}x{ch}")

crop_png('D:/Print/vagas_patio/public/imagens/patio-print-sem-veiculos.png', 'crop.png', 0.55, 0.2, 0.85, 0.6)
