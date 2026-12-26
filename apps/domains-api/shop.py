"""One-time skill purchases. Only a verified provider payment grants access."""
import logging
import re
import secrets
import time
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from urllib.parse import urlparse

from fastapi import HTTPException, Request

import library
from providers import ProviderError

PRODUCTS = {
    'orcamento-inteligente': ('Orçamento Inteligente', 2990),
    'analista-de-editais': ('Analista de Editais', 5990),
}
PREFIX = '/api/domains'
HOOK = PREFIX + '/webhooks/skills'
TTL = 1800


def available(settings, slug):
    return bool(settings.mp_token and settings.mp_collector and settings.mp_secret
                and settings.live and settings.origin.startswith('https://')
                and library.ready(slug))


def owned(store, user_id, slug):
    return bool(store.one("SELECT 1 FROM skill_orders WHERE user_id=? AND slug=? AND status='approved'",
                          (user_id, slug)))


def preference(payments, settings, order):
    slug = order['slug']
    title = PRODUCTS[slug][0] + ' · Skill completa'
    reference = order['id']
    back = settings.origin + '/conta/?skill=' + slug + '&pedido=' + reference
    result = payments.call('POST', '/checkout/preferences', {
        'items': [dict(id=slug, title=title, quantity=1, currency_id='BRL', unit_price=order['amount']/100)],
        'external_reference': reference,
        'metadata': {'skill_order_id': reference, 'skill_slug': slug},
        'notification_url': settings.origin + HOOK + '?source_news=webhooks',
        'back_urls': dict.fromkeys(['pending', 'success', 'failure'], back),
        'auto_return': 'approved',
        'payment_methods': {'excluded_payment_types': [{'id':'ticket'}]},
        'expires': True,
        'expiration_date_to': (datetime.now(timezone.utc) + timedelta(seconds=TTL)).isoformat(),
    }, reference)
    url = result.get('init_point', '')
    if urlparse(url).scheme != 'https' or urlparse(url).hostname != 'www.mercadopago.com.br':
        raise ProviderError('O Mercado Pago não retornou um checkout válido.')
    return url


def checkout(store, payments, settings, user_id, slug):
    if slug not in PRODUCTS or not available(settings, slug):
        raise HTTPException(503, 'Compra temporariamente indisponível.')
    reconcile(store, payments, settings, user_id, slug)
    now = int(time.time())
    with store.connection() as db:
        db.execute('BEGIN IMMEDIATE')
        previous = db.execute("""SELECT * FROM skill_orders WHERE user_id=? AND slug=?
            AND (status IN ('approved','pending','in_process','authorized','in_mediation') OR
            (status IN ('creating','open') AND created>?))
            ORDER BY status='open' ASC, created DESC LIMIT 1""", (user_id, slug, now-TTL)).fetchone()
        if previous:
            if previous['status'] == 'open':
                return {'url': previous['url']}
            raise HTTPException(409, 'Você já iniciou esta compra. Atualize a biblioteca para conferir.')
        order = dict(id=secrets.token_hex(16), slug=slug, user_id=user_id, amount=PRODUCTS[slug][1], created=now)
        db.execute("""INSERT INTO skill_orders(id,user_id,slug,amount,created,status)
                   VALUES(:id,:user_id,:slug,:amount,:created,'creating')""", order)
    try:
        url = preference(payments, settings, order)
    except ProviderError:
        store.execute("UPDATE skill_orders SET status='failed' WHERE id=? AND status='creating'", (order['id'],))
        raise
    store.execute("UPDATE skill_orders SET url=?,status='open' WHERE id=? AND status='creating'", (url, order['id']))
    return {'url': url}


def confirm(store, payments, settings, payment_id, user_id=None, reference=None):
    if not re.fullmatch('[0-9]{1,30}', payment_id):
        raise HTTPException(400, 'Identificador inválido.')
    data = payments.payment(payment_id)
    order = store.one('SELECT * FROM skill_orders WHERE id=?', (data.get('external_reference'),))
    metadata = data.get('metadata') or {}
    try:
        valid = (order and (user_id is None or (user_id == order['user_id'] and order['id'] == reference))
                 and str(data['id']) == payment_id and str(data['collector_id']) == settings.mp_collector
                 and data['live_mode'] is True and settings.live and data['currency_id'] == 'BRL'
                 and Decimal(str(data['transaction_amount'])) * 100 == order['amount']
                 and metadata.get('skill_order_id') == order['id'] and metadata.get('skill_slug') == order['slug'])
    except (KeyError, InvalidOperation, TypeError):
        valid = False
    if not valid:
        raise HTTPException(400, 'O pagamento não corresponde à compra.')
    status = data.get('status')
    if status not in {'approved','authorized','pending','in_process','in_mediation','rejected',
                      'cancelled','refunded','charged_back'}:
        raise HTTPException(400, 'Estado de pagamento inválido.')
    try:
        cents = Decimal(str(data.get('transaction_amount_refunded') or 0)) * 100
        if not 0 <= cents <= order['amount'] or cents != cents.to_integral_value():
            raise ValueError()
    except (InvalidOperation, ValueError):
        raise HTTPException(400, 'Valor de devolução inválido.') from None
    if cents == order['amount'] and status != 'charged_back':
        status = 'refunded'
    elif status == 'refunded' and cents:
        status = 'approved'  # A partial return preserves the license.
    if status in ('refunded','charged_back'):
        cents = order['amount']
    now = int(time.time())
    with store.connection() as db:
        db.execute('BEGIN IMMEDIATE')
        db.execute("""INSERT INTO skill_payments VALUES(?,?,?,?)
            ON CONFLICT(payment_id) DO UPDATE SET status=excluded.status,updated=excluded.updated
            WHERE order_id=excluded.order_id AND status!=excluded.status AND status NOT IN ('refunded','charged_back')
            AND NOT (status IN ('approved','in_mediation') AND excluded.status IN
                ('pending','authorized','in_process','cancelled','rejected'))""",
            (payment_id, order['id'], status, now))
        if cents:
            changed = db.execute('''INSERT INTO skill_refunds VALUES(?,?)
                ON CONFLICT(payment_id) DO UPDATE SET cents=excluded.cents
                WHERE excluded.cents > skill_refunds.cents''', (payment_id, int(cents)))
            if changed.rowcount:
                db.execute('UPDATE skill_payments SET updated=? WHERE payment_id=?', (now,payment_id))
        # An access right follows the strongest remaining payment, even after a duplicate refund.
        best = db.execute("""SELECT * FROM skill_payments WHERE order_id=? ORDER BY
            CASE WHEN status='approved' THEN 0 WHEN status='in_mediation' THEN 1
            WHEN status IN ('pending','authorized','in_process') THEN 2 ELSE 3 END,
            updated DESC,rowid DESC LIMIT 1""", (order['id'],)).fetchone()
        if not best:
            raise HTTPException(409, 'Pagamento em conferência.')
        db.execute('UPDATE skill_orders SET status=?,payment_id=? WHERE id=?',
                   (best['status'], best['payment_id'], order['id']))
    return {'status': best['status']}


def reconcile(store, payments, settings, uid, slug):
    for check in store.all('''SELECT c.* FROM skill_checks c JOIN skill_orders o ON o.id=c.order_id
                              WHERE o.user_id=? AND o.slug=?''', (uid, slug)):
        try:
            confirm(store, payments, settings, check['payment_id'], uid, check['order_id'])
        except HTTPException as exc:
            if exc.status_code != 400:
                raise
        store.execute('DELETE FROM skill_checks WHERE order_id=? AND payment_id=?',
                      (check['order_id'], check['payment_id']))
    for row in store.all("""SELECT * FROM skill_orders WHERE user_id=? AND slug=?
            AND status IN ('expired','open','pending','in_process','authorized','in_mediation','rejected','cancelled','creating')
            ORDER BY created""", (uid, slug)):
        age = int(time.time()) - row['created']
        if row['status'] == 'creating' and age < TTL:
            continue
        offset = 0
        while True:
            page = payments.call('GET', '/v1/payments/search?external_reference=' + row['id']
                                 + '&limit=50&offset=' + str(offset))
            items = page.get('results')
            if not isinstance(items, list):
                raise ProviderError('Não foi possível consultar o pagamento.')
            for item in items:
                confirm(store, payments, settings, str(item['id']), uid, row['id'])
            offset += len(items)
            if offset >= page.get('paging', {}).get('total', offset):
                break
            if not items:
                raise ProviderError('Consulta de pagamentos incompleta.')
        if age >= TTL:
            store.execute("""UPDATE skill_orders SET status='expired' WHERE id=?
                          AND status IN ('open','creating')""", (row['id'],))


def register(app, store, settings, payments, current_user, limit):
    store.execute("""CREATE TABLE IF NOT EXISTS skill_orders (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), slug TEXT NOT NULL,
        amount INTEGER NOT NULL, created INTEGER NOT NULL, status TEXT NOT NULL, url TEXT, payment_id TEXT UNIQUE)""")
    store.execute('''CREATE TABLE IF NOT EXISTS skill_checks(
        order_id TEXT PRIMARY KEY REFERENCES skill_orders(id), payment_id TEXT NOT NULL)''')
    store.execute('CREATE INDEX IF NOT EXISTS library_user ON skill_orders(user_id,slug,status)')

    store.execute("""CREATE TABLE IF NOT EXISTS skill_payments(
        payment_id TEXT PRIMARY KEY,order_id TEXT REFERENCES skill_orders(id),status TEXT,updated INTEGER)""")
    store.execute('''CREATE TABLE IF NOT EXISTS skill_refunds(
        payment_id TEXT PRIMARY KEY REFERENCES skill_payments(payment_id), cents INTEGER NOT NULL)''')
    store.execute('CREATE INDEX IF NOT EXISTS skill_attempts ON skill_payments(order_id)')
    store.execute("""INSERT OR IGNORE INTO skill_payments SELECT payment_id,id,status,created
                     FROM skill_orders WHERE payment_id IS NOT NULL""")

    @app.get(PREFIX + '/prices')
    def prices():
        return {slug: price for slug, (_, price) in PRODUCTS.items()}

    @app.get(PREFIX + '/library')
    def catalog(request: Request):
        uid = current_user(request)['id']
        result = {}
        for slug, (_, price) in PRODUCTS.items():
            rows = store.all("""SELECT id,amount,created,status,payment_id FROM skill_orders
                WHERE user_id=? AND slug=? ORDER BY created DESC,rowid DESC""", (uid, slug))
            attempts = {}
            for payment in store.all('''SELECT p.order_id,p.payment_id,p.status,p.updated,
                    CASE WHEN p.status IN ('refunded','charged_back') THEN o.amount
                         ELSE coalesce(r.cents,0) END refunded
                    FROM skill_payments p JOIN skill_orders o ON o.id=p.order_id
                    LEFT JOIN skill_refunds r ON r.payment_id=p.payment_id
                    WHERE o.user_id=? AND o.slug=? ORDER BY p.updated DESC''', (uid,slug)):
                attempts.setdefault(payment.pop('order_id'), []).append(payment)
            approvals = sum(p['status']=='approved' for group in attempts.values() for p in group)
            for row in rows:
                row['payments'] = attempts.get(row['id'], [])
                row['duplicate'] = approvals > 1 and row['status']=='approved'
            needs_check = any(row['status'] in ('open','creating') and row['created'] <= time.time()-TTL for row in rows)
            for row in rows:
                if row['status'] in ('open','creating') and row['created'] <= time.time()-TTL:
                    row['status'] = 'expired'
            checking = store.one('''SELECT 1 FROM skill_checks c JOIN skill_orders o ON o.id=c.order_id
                                    WHERE o.user_id=? AND o.slug=?''', (uid,slug))
            states = [r['status'] for r in rows]
            pending = 'checking' if checking else next((s for s in ('in_mediation','authorized','in_process','pending','creating') if s in states), None)
            result[slug] = dict(price=price, owned='approved' in states, available=available(settings, slug),
                                started='open' in states, needsCheck=needs_check, pending=bool(pending), state=pending or
                                ('open' if 'open' in states else next(iter(states), None)), orders=rows)
        return result

    @app.post(PREFIX + '/library/{slug}/buy')
    def buy(slug: str, request: Request):
        user = current_user(request)
        limit(request, 'skill-buy', 15, 300)
        return checkout(store, payments, settings, user['id'], slug)

    @app.get(PREFIX + '/library/{slug}/download/{fmt}')
    def premium(slug: str, fmt: str, request: Request):
        if not owned(store, current_user(request)['id'], slug):
            raise HTTPException(403, 'Esta versão exige uma compra aprovada.')
        return library.download(slug, fmt, premium=True)

    @app.post(PREFIX + '/library/confirm')
    def check(request: Request, payment_id: str, reference: str):
        user = current_user(request)
        limit(request, 'skill-confirm', 20, 300)
        if not store.one('SELECT 1 FROM skill_orders WHERE id=? AND user_id=?', (reference, user['id'])):
            raise HTTPException(404, 'Pedido não encontrado nesta conta.')
        try:
            result = confirm(store, payments, settings, payment_id, user['id'], reference)
        except ProviderError:
            store.execute('INSERT OR REPLACE INTO skill_checks VALUES(?,?)', (reference, payment_id))
            logging.warning('Skill payment confirmation deferred, recovery required')
            raise
        store.execute('DELETE FROM skill_checks WHERE order_id=? AND payment_id=?', (reference,payment_id))
        return result

    @app.post(PREFIX + '/library/{slug}/refresh')
    def refresh(slug: str, request: Request):
        user = current_user(request)
        limit(request, 'skill-refresh', 8, 300)
        reconcile(store, payments, settings, user['id'], slug)
        return {'owned': owned(store, user['id'], slug)}

    @app.post(HOOK)
    def notification(request: Request):
        payment_id = request.query_params.get('data.id', '')
        if not payments.valid_signature(payment_id, request.headers.get('x-request-id',''),
                                        request.headers.get('x-signature','')):
            raise HTTPException(401, 'Notificação inválida.')
        if request.query_params.get('type', 'payment') == 'payment':
            confirm(store, payments, settings, payment_id)
        return {'received': True}
