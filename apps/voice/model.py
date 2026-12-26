"""Pin the Brazilian Portuguese Cadu voice and verify it at image build time."""
from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen

base = ('https://huggingface.co/rhasspy/piper-voices/resolve/'
        '6992629d6fdfcf57cbf19cae34e747a532a390f6/pt/pt_BR/cadu/medium/')
for suffix, checksum in [
    ('', 'd5a662e3f606d5a49dd29ba9ce90c304ae45dd9543f8b0c773bcb0de282499de'),
    ('.json', '28c27ae86debf5e304176c5be533bbb3a483e456f42272eeb7dbfede48dae741'),
]:
    with urlopen(base + 'pt_BR-cadu-medium.onnx' + suffix, timeout=90) as response:
        data = response.read()
    if sha256(data).hexdigest() != checksum:
        raise RuntimeError('Unexpected voice model')
    Path('voice.onnx' + suffix).write_bytes(data)
