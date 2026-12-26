import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from fastapi.testclient import TestClient

import library
import shop
from config import Settings
from main import create_app
from providers import Payments
from security import digest


class ShopTests(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(library, 'ROOT', root))
        self.slug = 'orcamento-inteligente'
        for slug in shop.PRODUCTS:
            folder = root / slug
            folder.mkdir()
            (folder/'SKILL.md').write_text('---\nname: '+slug+'\n---\nFree')
            (folder/'completa.md').write_text('Premium')
        self.settings = Settings(db=str(root/'db'), origin='https://testserver', live=True,
                                 mp_token='test', mp_secret='secret', mp_collector='42')
        self.pay = Mock(spec=Payments)
        self.pay.call.return_value = {'init_point':'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=test'}
        app = create_app(self.settings, payments=self.pay, worker=False)
        self.db = app.state.store
        self.client = self.enterContext(TestClient(app, base_url=self.settings.origin, headers={'Origin':self.settings.origin}))
        for uid in ('alice','bob'):
            self.db.execute('INSERT INTO users(id,email,verified) VALUES(?,?,1)',(uid,uid+'@example.org'))
            self.db.execute('INSERT INTO sessions VALUES(?,?,?)',(digest(uid),uid,4102444800))
        self.client.cookies.set('ka_domain_session','alice')
        self.path = '/api/domains/library/'+self.slug
        self.hook = shop.HOOK+'?type=payment&data.id=123'
        self.file = self.path+'/download/txt'

    def buy(self):
        self.assertEqual(self.client.post(self.path+'/buy',json={'amount':1}).status_code,200)
        body = self.pay.call.call_args.args[2]
        self.assertEqual(body['items'][0]['unit_price'],29.9)
        ref = body['external_reference']
        self.pay.payment.return_value = dict(id=123,external_reference=ref,metadata=body['metadata'],
            live_mode=True,status='approved',transaction_amount=29.9,collector_id=42,currency_id='BRL')
        return ref

    def test_confirmation_is_scoped_to_account_product_and_amount(self):
        ref = self.buy()
        self.buy()
        self.assertEqual(self.pay.call.call_count,1)
        self.assertEqual(self.client.get(self.file).status_code,403)
        url = '/api/domains/library/confirm?payment_id=123&reference='+ref
        for key, bad in [('transaction_amount',1),('live_mode',False),('collector_id',99),('currency_id','USD'),('metadata',{})]:
            with patch.dict(self.pay.payment.return_value,{key:bad}):
                self.assertEqual(self.client.post(url,json={}).status_code,400)
        self.assertEqual(self.client.get(self.file).status_code,403)
        self.assertEqual(self.client.post(url,json={}).status_code,200)
        self.assertIn('Premium',self.client.get(self.file).text)
        self.assertNotIn('Premium',self.client.get('/api/domains/skills/'+self.slug+'/txt').text)
        self.assertEqual(self.client.get(self.file.replace(self.slug,'analista-de-editais')).status_code,403)
        self.assertEqual(self.client.post(self.path+'/buy',json={}).status_code,409)
        self.client.cookies.set('ka_domain_session','bob')
        self.assertEqual(self.client.post(url,json={}).status_code,404)
        self.assertEqual(self.client.get(self.file).status_code,403)

    def test_webhook_replay_pending_and_revocation(self):
        self.buy()
        self.pay.valid_signature.return_value = False
        self.assertEqual(self.client.post(self.hook).status_code,401)
        self.pay.valid_signature.return_value = True
        for status, code in [('pending',403),('approved',200),('approved',200),('refunded',403),('approved',403)]:
            self.pay.payment.return_value['status'] = status
            self.assertEqual(self.client.post(self.hook).status_code,200)
            self.assertEqual(self.client.get(self.file).status_code,code)

    def test_refresh_recovers_missed_notification_for_owner(self):
        self.buy()
        self.pay.call.return_value = {'results':[{'id':123}]}
        self.assertTrue(self.client.post(self.path+'/refresh',json={}).json()['owned'])
        self.assertIn('Premium', self.client.get(self.file).text)
        self.client.cookies.set('ka_domain_session','bob')
        self.assertFalse(self.client.post(self.path+'/refresh',json={}).json()['owned'])

    def test_unavailable_and_anonymous(self):
        self.settings.live = False
        self.assertEqual(self.client.post(self.path+'/buy',json={}).status_code,503)
        self.client.cookies.clear()
        self.assertEqual(self.client.post(self.path+'/buy',json={}).status_code,401)
        self.assertEqual(self.client.get(self.file).status_code,401)
        self.pay.call.assert_not_called()
