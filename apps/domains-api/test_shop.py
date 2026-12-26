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
        self.pay.call.return_value = {'results': []}
        self.assertEqual(self.client.post(self.path+'/buy', json={}).status_code, 200)
        self.assertEqual(self.pay.call.call_count,2)
        self.assertEqual(self.pay.call.call_args.args[0], 'GET')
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

    def test_duplicate_dispute_replay_and_sales_scope(self):
        ref = self.buy()
        url = '/api/domains/sales'
        self.assertEqual(self.client.get(url).status_code,403)
        self.db.execute("INSERT INTO managers VALUES('alice')")
        self.pay.valid_signature.return_value = True
        payment = self.pay.payment.return_value
        def set_status(pid, status):
            payment.update(id=pid,status=status)
            self.assertEqual(self.client.post(self.hook.replace('123',str(pid))).status_code,200)
        set_status(123,'in_mediation')
        self.pay.call.return_value = {'results':[]}
        self.assertEqual(self.client.post(self.path+'/buy',json={}).status_code,409)
        for pid in (123,456,456):
            set_status(pid,'approved')
        rows = self.client.get(url).json()['rows']
        self.assertEqual(len(rows),2)
        self.assertTrue(all(r['duplicate'] and r['id']==ref for r in rows))
        set_status(456,'refunded')
        self.assertEqual(self.client.get(self.file).status_code,200)
        set_status(123,'charged_back')
        self.assertEqual(self.client.get(self.file).status_code,403)

    def test_stale_checkout_requires_reconciliation(self):
        ref = self.buy()
        self.db.execute("UPDATE skill_orders SET created=0 WHERE id=?", (ref,))
        self.assertFalse(self.client.get('/api/domains/library').json()[self.slug]['started'])
        self.pay.call.return_value = {}
        self.assertEqual(self.client.post(self.path+'/buy',json={}).status_code,503)
        self.pay.call.return_value = {'results':[{'id':123}]}
        self.assertEqual(self.client.post(self.path+'/buy',json={}).status_code,409)
        self.assertEqual(self.client.get(self.file).status_code,200)

    def test_assisted_and_history(self):
        route = '/api/domains/assisted?domain=teste.com.br'
        ref = self.client.post(route,json={}).json()['id']
        self.assertEqual(self.client.post(route,json={}).json()['id'],ref)
        endpoint = '/api/domains/sales/'+ref
        data = dict(action='paid',amount=1000,reference='receipt',expires=0)
        self.assertEqual(self.client.post(endpoint,json=data).status_code,403)
        self.db.execute("INSERT INTO managers VALUES('alice')")
        self.assertEqual(self.client.post(endpoint,json=data).status_code,200)
        self.assertEqual(self.client.post(endpoint,json=data).status_code,409)
        data.update(action='active',amount=0,reference='registration',expires=4102444800)
        self.assertEqual(self.client.post(endpoint,json=data).status_code,200)
        data.update(action='renewed',amount=1500,reference='renewal',expires=4202444800)
        self.assertEqual(self.client.post(endpoint,json=data).status_code,200)
        for i in range(101):
            self.db.execute("INSERT INTO assisted VALUES(?, 'alice',?,'requested',4102444800,0,NULL)",
                            (str(i),str(i)+'.com'))
        url = '/api/domains/orders'
        self.assertTrue(self.client.get(url).json()['more'])
        self.assertEqual(len(self.client.get(url+'?offset=100').json()['orders']),2)
        row = self.client.get(url+'?pedido='+ref).json()['orders'][0]
        self.assertEqual((row['id'],row['amount'],row['status']),(ref,2500,'active'))
        self.client.cookies.set('ka_domain_session','bob')
        self.assertFalse(self.client.get(url+'?pedido='+ref).json()['orders'])
        self.assertEqual(self.client.get('/api/domains/sales').status_code,403)

    def test_recover_confirmation_without_url(self):
        from providers import ProviderError
        ref = self.buy()
        self.pay.payment.side_effect = ProviderError('timeout')
        url = '/api/domains/library/confirm?payment_id=123&reference='+ref
        self.assertEqual(self.client.post(url,json={}).status_code,503)
        product = self.client.get('/api/domains/library').json()[self.slug]
        self.assertEqual(product['state'],'checking')
        self.assertEqual(self.client.post(self.path+'/buy',json={}).status_code,503)
        self.pay.payment.side_effect = None
        self.assertTrue(self.client.post(self.path+'/refresh',json={}).json()['owned'])

    def test_domain_checkout_buffer(self):
        import time
        now = int(time.time())
        self.db.execute("""INSERT INTO orders(id,user_id,domain,amount,renewal,registrant,status,
            created,updated,idempotency,checkout_url) VALUES('o','alice','test.com',100,200,'{}',
            'awaiting_payment',?,?,'k','https://www.mercadopago.com.br/')""",(now-1850,now))
        self.db.execute("INSERT INTO payment_events VALUES('44','o','rejected',?)",(now,))
        row = self.client.get('/api/domains/orders').json()['orders'][0]
        self.assertNotIn('checkout_url',row)
        self.assertEqual(row['attempt'],'rejected')
        self.db.execute("UPDATE orders SET created=? WHERE id='o'",(now,))
        self.assertIn('checkout_url',self.client.get('/api/domains/orders').json()['orders'][0])

    def test_price_source_and_all_product_totals(self):
        prices = self.client.get('/api/domains/prices').json()
        self.assertEqual(prices, {'orcamento-inteligente':2990,'analista-de-editais':5990})
        for slug, price in prices.items():
            self.client.post('/api/domains/library/'+slug+'/buy',json={})
            self.assertEqual(self.pay.call.call_args.args[2]['items'][0]['unit_price'],price/100)

    def test_late_approval_after_expired_search(self):
        self.buy()
        self.db.execute('UPDATE skill_orders SET created=1')
        self.pay.call.return_value = {'results': []}
        self.assertFalse(self.client.post(self.path+'/refresh', json={}).json()['owned'])
        self.pay.call.return_value = {'results': [{'id':123}]}
        self.assertEqual(self.client.post(self.path+'/buy', json={}).status_code,409)
        self.assertEqual(self.client.get(self.file).status_code,200)

    def test_partial_refund_and_duplicate_customer_history(self):
        self.buy()
        self.db.execute("INSERT INTO managers VALUES('alice')")
        self.pay.valid_signature.return_value = True
        for amount in (5,5,3):
            self.pay.payment.return_value['transaction_amount_refunded'] = amount
            self.assertEqual(self.client.post(self.hook).status_code,200)
        self.assertEqual(self.client.get(self.file).status_code,200)
        row = self.client.get('/api/domains/sales').json()['rows'][0]
        self.assertEqual((row['amount'],row['refunded']),(2990,500))
        self.pay.payment.return_value.update(id=456,transaction_amount_refunded=0)
        self.assertEqual(self.client.post(self.hook.replace('123','456')).status_code,200)
        order = self.client.get('/api/domains/library').json()[self.slug]['orders'][0]
        self.assertTrue(order['duplicate'])
        self.assertEqual({p['payment_id']:p['refunded'] for p in order['payments']},{'123':500,'456':0})
        for pid in (456,123):
            self.pay.payment.return_value.update(id=pid,transaction_amount_refunded=29.9)
            self.assertEqual(self.client.post(self.hook.replace('123',str(pid))).status_code,200)
        self.assertEqual(self.client.get(self.file).status_code,403)
        self.client.cookies.set('ka_domain_session','bob')
        self.assertFalse(self.client.get('/api/domains/library').json()[self.slug]['orders'])
