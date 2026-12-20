"""Read the server-only credential without sourcing executable shell syntax."""
import os
from pathlib import Path


def openaq_key(path=None):
    for name in ('OPENAQ_API_KEY', 'openaq'):
        if os.getenv(name, '').strip():
            return os.environ[name].strip()
    if os.getenv('AWS_LAMBDA_FUNCTION_NAME'):
        return ''
    file = path or Path(__file__).resolve().parent.parent / '.env'
    if not file.is_file():
        return ''
    for line in file.read_text(encoding='utf-8-sig').splitlines():
        name, sep, value = line.partition('=')
        if sep and name.strip().lower() in ('openaq','openaq_api_key'):
            value = value.strip()
            if value.startswith(('"', "'")):
                value, end, _ = value[1:].partition(value[0])
                if not end:
                    return ''
            else:
                value = value.split('#',1)[0]
            return value.strip()
    return ''
