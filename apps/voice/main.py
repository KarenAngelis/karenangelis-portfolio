"""One bounded CPU worker. Never persist submitted narration or audio."""
import asyncio
import io
import os
import re
import wave
from collections import deque
import logging
from time import monotonic

from fastapi import FastAPI, HTTPException, Request, Response
from piper_tts import PiperVoice

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
voice = PiperVoice.load(os.getenv('VOICE_MODEL', 'voice.onnx'))
worker = asyncio.Lock()
recent = deque()


def synthesize(text):
    output = io.BytesIO()
    with wave.open(output, 'wb') as wav:
        voice.synthesize_wav(text, wav)
    return output.getvalue()


@app.post('/api/voice')
async def narrate(request: Request):
    if request.headers.get('content-type', '').split(';')[0] != 'text/plain':
        raise HTTPException(415)
    if request.headers.get('sec-fetch-site', 'same-origin') != 'same-origin':
        raise HTTPException(403)
    payload = bytearray()
    async for chunk in request.stream():
        if len(payload) + len(chunk) > 480:
            raise HTTPException(413)
        payload.extend(chunk)
    try:
        text = ' '.join(payload.decode().split())
    except UnicodeError:
        raise HTTPException(400)
    if not re.fullmatch(r"""[\w .,!?%$@&'":;()á-ž–—/+…-]{1,110}""", text) or not any(c.isalnum() for c in text):
        raise HTTPException(422)
    if re.search(r'\d{10}', text):
        raise HTTPException(422)
    now = monotonic()
    while recent and now - recent[0] > 60:
        recent.popleft()
    if len(recent) >= 60 or worker.locked():
        raise HTTPException(429, headers={'Retry-After': '3'})
    recent.append(now)
    async with worker:
        try:
            data = await asyncio.to_thread(synthesize, text)
        except Exception as exc:
            logging.error("Synthesis failed (%s)", type(exc).__name__)
            raise HTTPException(503) from None
    if len(data) < 1000:
        raise HTTPException(422)
    return Response(data, media_type='audio/wav', headers={'Cache-Control': 'no-store'})
