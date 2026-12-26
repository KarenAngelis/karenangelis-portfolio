import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

from fastapi.testclient import TestClient

import library
from config import Settings
from main import create_app


class LibraryTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.enterContext(patch.object(library, 'ROOT', self.root))
        self.settings = Settings(db=str(self.root / 'test.db'), origin='https://testserver', google_id='test')
        app = create_app(self.settings, worker=False)
        self.client = self.enterContext(TestClient(app, base_url=self.settings.origin))
        self.url = '/api/domains/skills/orcamento-inteligente/'

    def post(self, path, **body):
        return self.client.post('/api/domains/auth/' + path, json=body, headers={'Origin': self.settings.origin})

    def login(self):
        nonce = self.post('google/nonce').json()['nonce']
        payload = dict(sub='test', email='test@gmail.com', email_verified=True, nonce=nonce)
        with patch('google.oauth2.id_token.verify_oauth2_token', return_value=payload):
            self.assertEqual(self.post('google', credential='x'*32).status_code, 200)

    def test_skills_require_session_and_logout_revokes_access(self):
        self.assertEqual(self.client.get(self.url+'zip').status_code, 401)
        self.login()
        for slug in library.FREE:
            (self.root / slug).mkdir()
            source = '---\nname: '+slug+'\n---\n# Ação'
            (self.root / slug / 'SKILL.md').write_text(source, encoding='utf8')
            base = '/api/domains/skills/'+slug+'/'
            result = self.client.get(base+'zip')
            self.assertEqual(result.headers['cache-control'], 'no-store')
            with ZipFile(BytesIO(result.content)) as archive:
                self.assertEqual(archive.namelist(), [slug+'/SKILL.md'])
                self.assertEqual(archive.read(slug+'/SKILL.md').decode(), source)
            self.assertEqual(self.client.get(base+'txt').text, '# Ação')
        self.assertEqual(self.post('logout').status_code, 200)
        self.assertEqual(self.client.get(self.url+'txt').status_code, 401)

    def test_unsupported_files_and_missing_mount(self):
        self.login()
        self.assertEqual(self.client.get(self.url+'zip').status_code, 503)
        self.assertEqual(self.client.get(self.url+'pdf').status_code, 404)
        self.assertEqual(self.client.get('/api/domains/skills/private/zip').status_code, 404)
