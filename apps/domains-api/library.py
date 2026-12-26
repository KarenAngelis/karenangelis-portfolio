"""Public catalog metadata, private files mounted read-only outside the web root."""
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

from fastapi import HTTPException, Response

ROOT = Path('/skills')
FREE = {'orcamento-inteligente', 'analista-de-editais', 'foto-de-produto', 'site-de-produto', 'video-de-produto',
        'arquitetura-editorial', 'configurador-3d', 'vinheta-musical',
        'capa-de-disco', 'rotulo-de-cafe',
        'perfumaria-3d', 'convite-animado', 'fones-3d', 'oferta-animada', 'caneca-3d', 'vinheta-com-voz'}


def ready(slug):
    return slug in FREE and all((ROOT / slug / name).is_file() for name in ('SKILL.md', 'completa.md'))


def download(slug: str, format_name: str, premium=False):
    if slug not in FREE or format_name not in {'zip', 'txt'}:
        raise HTTPException(404, 'Skill ou formato não encontrado.')
    try:
        source = (ROOT / slug / 'SKILL.md').read_text(encoding='utf-8')
        if premium:
            extension = (ROOT / slug / 'completa.md').read_text(encoding='utf-8')
            source = source.replace('name: ' + slug + '\n', 'name: ' + slug + '-completa\n', 1)
            source = source.replace(' · Essencial', ' · Completa', 1) + '\n' + extension
            slug += '-completa'
    except OSError:
        raise HTTPException(503, 'Arquivo temporariamente indisponível. Tente mais tarde.') from None

    if format_name == 'zip':
        buffer = BytesIO()
        with ZipFile(buffer, 'w', compression=ZIP_DEFLATED) as archive:
            archive.writestr(f'{slug}/SKILL.md', source)
        content, mime = buffer.getvalue(), 'application/zip'
    else:
        content = source.split('\n---\n', 1)[-1].strip()
        mime = 'text/plain'
    return Response(content, media_type=mime, headers={
        'Content-Disposition': f'attachment; filename="{slug}.{format_name}"'
    })
