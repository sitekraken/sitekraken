import base64
import struct


def square_png(value):
    if value:
        data = base64.b64decode(value, validate=True)
        if not data.startswith(
            b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR" + struct.pack(">II", 96, 96)
        ) or not data.endswith(b"IEND\xaeB`\x82"):
            raise ValueError("Choose a valid profile photo or icon.")
    return value
