"""Run with VOICE_MODEL set to the pinned Cadu model and httpx installed."""
import io
import unittest
import wave
from fastapi.testclient import TestClient
from main import app, recent


class TestVoice(unittest.TestCase):
    def setUp(self):
        recent.clear()
        self.client = TestClient(app)

    def post(self, text, **headers):
        return self.client.post('/api/voice', content=text,
                                headers={'Content-Type': 'text/plain', **headers})

    def test_voice(self):
        result = self.post('Olá! Esta é a sua marca.')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.headers['cache-control'], 'no-store')
        with wave.open(io.BytesIO(result.content)) as wav:
            self.assertEqual(wav.getframerate(), 22050)
            self.assertGreater(wav.getnframes(), 11025)
            self.assertLess(wav.getnframes(), 8 * 22050)

    def test_reject_before_synthesis(self):
        for text in [' ', 'Oi' * 56, '<tag>', '[]', '1234567890']:
            self.assertEqual(self.post(text).status_code, 422)
        self.assertEqual(self.post(b'X' * 481).status_code, 413)
        self.assertEqual(self.post(b'\xff').status_code, 400)
        self.assertEqual(self.post('Oi', **{'Sec-Fetch-Site': 'cross-site'}).status_code, 403)
        self.assertEqual(self.client.post('/api/voice', json={}).status_code, 415)
        self.assertFalse(recent)
