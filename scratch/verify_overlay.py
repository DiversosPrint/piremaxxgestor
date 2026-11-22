import struct, zlib

W, H = 1144, 767
X0, Y0 = 400, 100
cw, ch = 500, 450

with open('g:/Clone/scratch/crop_center_block.png', 'rb') as f: data = f.read()
pos = 8; idat = b''
while pos < len(data):
    l = struct.unpack('>I', data[pos:pos+4])[0]; t = data[pos+4:pos+8]
    if t == b'IDAT': idat += data[pos+8:pos+8+l]
    pos += 12 + l
raw = bytearray(zlib.decompress(idat))
stride = 1 + cw * 4

# Adjusted slots
test_slots = [
    # Borracharia 01 and 02 (Orange: 234, 88, 12)
    ('01', '01 🛞', 70.0, 30.5, (234, 88, 12)),
    ('02', '02 🛞', 70.0, 35.0, (234, 88, 12)),
    # Centro Direita 03 to 06 (Blue: 23, 105, 170)
    ('03', '03', 70.0, 39.5, (23, 105, 170)),
    ('04', '04', 70.0, 44.2, (23, 105, 170)),
    ('05', '05', 70.0, 48.8, (23, 105, 170)),
    ('06', '06', 70.0, 53.5, (23, 105, 170)),
    # Centro Esquerda 03 to 06
    ('03-E', '03-E', 53.5, 44.2, (23, 105, 170)),
    ('04-E', '04-E', 53.5, 49.0, (23, 105, 170)),
    ('05-E', '05-E', 53.5, 53.8, (23, 105, 170)),
    ('06-E', '06-E', 53.5, 58.5, (23, 105, 170)),
    # Parte Superior 01 to 08
    ('S-01', 'S-01', 30.5, 5.0, (23, 105, 170)),
    ('S-02', 'S-02', 37.5, 5.0, (23, 105, 170)),
    ('S-03', 'S-03', 44.5, 5.0, (23, 105, 170)),
    ('S-04', 'S-04', 51.5, 5.0, (23, 105, 170)),
    ('S-05', 'S-05', 58.5, 5.0, (23, 105, 170)),
    ('S-06', 'S-06', 65.5, 5.0, (23, 105, 170)),
    ('S-07', 'S-07', 73.5, 5.0, (23, 105, 170)),
    ('S-08', 'S-08', 81.0, 5.0, (23, 105, 170)),
]

def draw_rect(cx, cy, rw, rh, rgb):
    x1, x2 = max(0, cx - rw//2), min(cw-1, cx + rw//2)
    y1, y2 = max(0, cy - rh//2), min(ch-1, cy + rh//2)
    for y in range(y1, y2+1):
        for x in range(x1, x2+1):
            idx = y * stride + 1 + x * 4
            is_border = (x == x1 or x == x2 or y == y1 or y == y2)
            c = (255, 255, 255) if is_border else rgb
            raw[idx] = c[0]
            raw[idx+1] = c[1]
            raw[idx+2] = c[2]

for sid, label, xp, yp, col in test_slots:
    abs_x = xp * W / 100
    abs_y = yp * H / 100
    crop_x = int(abs_x - X0)
    crop_y = int(abs_y - Y0)
    if 0 <= crop_x < cw and 0 <= crop_y < ch:
        draw_rect(crop_x, crop_y, 44, 26, col)

compressed = zlib.compress(raw, 6)
def p_chunk(t, d):
    return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)

out = b'\x89PNG\r\n\x1a\n'
out += p_chunk(b'IHDR', struct.pack('>IIBBBBB', cw, ch, 8, 6, 0, 0, 0))
out += p_chunk(b'IDAT', compressed)
out += p_chunk(b'IEND', b'')

with open('g:/Clone/scratch/verify_overlay.png', 'wb') as f:
    f.write(out)
print("Saved verify_overlay.png")
