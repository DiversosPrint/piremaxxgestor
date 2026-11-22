import struct, zlib

W, H = 1144, 767

def read_png(path):
    with open(path, 'rb') as f: data = f.read()
    pos = 8; idat = b''
    while pos < len(data):
        l = struct.unpack('>I', data[pos:pos+4])[0]; t = data[pos+4:pos+8]
        if t == b'IDAT': idat += data[pos+8:pos+8+l]
        pos += 12 + l
    return zlib.decompress(idat)

# 1. Superior: from crop_center_block top line (x=400..900, y=100..200 in original)
# Let's inspect where Superior bays 01 to 08 are
raw = read_png('g:/Clone/scratch/crop_center_block.png')
# Superior yellow line in crop_center_block is near y=20..40, x from 50 to 350
print("Crop center block read successfully.")
