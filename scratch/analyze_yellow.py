# Scan crop_center_block for yellow lines to find exact bays
import struct, zlib

with open('g:/Clone/scratch/crop_center_block.png', 'rb') as f:
    data = f.read()

# Decompress
pos = 8
idat = b''
while pos < len(data):
    l = struct.unpack('>I', data[pos:pos+4])[0]
    t = data[pos+4:pos+8]
    if t == b'IDAT': idat += data[pos+8:pos+8+l]
    pos += 12 + l

raw = zlib.decompress(idat)
# width 500, height 450, RGBA -> stride = 1 + 500*4 = 2001
cw, ch = 500, 450
stride = 1 + cw * 4

# Let's inspect rows around the center vertical yellow lines
# Left yellow line is around x in crop: let's scan for yellow color (high R, high G, low B)
# offset in original image is X0 = 400, Y0 = 100
X0, Y0 = 400, 100
W, H = 1144, 767

yellow_pixels = []
for y in range(ch):
    row_start = y * stride + 1
    for x in range(cw):
        idx = row_start + x * 4
        r, g, b = raw[idx], raw[idx+1], raw[idx+2]
        # yellow is roughly r > 180, g > 150, b < 80
        if r > 170 and g > 130 and b < 80:
            yellow_pixels.append((x, y))

print(f"Total yellow pixels found in crop: {len(yellow_pixels)}")

# Group yellow pixels by X clusters
left_line = [p for p in yellow_pixels if 120 < p[0] < 170]
mid_line = [p for p in yellow_pixels if 290 < p[0] < 340]
top_line = [p for p in yellow_pixels if p[1] < 100]

print(f"Left yellow line pixels: {len(left_line)}, y range: {min(p[1] for p in left_line) if left_line else None} to {max(p[1] for p in left_line) if left_line else None}")
print(f"Mid yellow line pixels: {len(mid_line)}, y range: {min(p[1] for p in mid_line) if mid_line else None} to {max(p[1] for p in mid_line) if mid_line else None}")

# Let's print points along mid_line (where Borracharia 01, 02 and 03..06 are)
# Sample mid_line every 40-50 pixels in Y
if mid_line:
    ys = sorted(list(set(p[1] for p in mid_line)))
    print("Mid-line Y span in crop:", min(ys), "to", max(ys))
    # Height of bays:
    # Top of bay 1 starts around y=110, bay 6 ends around y=380
