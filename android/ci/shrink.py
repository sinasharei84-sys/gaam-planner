# Downscale a screenshot for the CI log: shrink.py in.png out.jpg
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB')
w = 432
im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
im.save(sys.argv[2], 'JPEG', quality=72, optimize=True)
