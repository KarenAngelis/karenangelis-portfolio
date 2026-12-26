"""Alternative names for a typed label. Candidates are only offered after the registrar confirms availability."""
import re

VALID_LABEL = re.compile(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?')
PREFIXES = ('meu', 'minha', 'grupo')
SUFFIXES = ('online', 'oficial', 'digital', 'pro')
HYPHENATED = ('sp', 'oficial')


def candidates(label, limit=6):
    """Return up to `limit` distinct, valid variations of `label`, never the label itself."""
    options = [f'{prefix}{label}' for prefix in PREFIXES]
    options += [f'{label}{suffix}' for suffix in SUFFIXES]
    options += [f'{label}-{suffix}' for suffix in HYPHENATED]
    found = []
    for option in options:
        if option == label or option in found or len(option) > 63 or not VALID_LABEL.fullmatch(option):
            continue
        found.append(option)
        if len(found) == limit:
            break
    return found
