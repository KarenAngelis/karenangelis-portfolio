"""One-time skill purchases. Only a verified provider payment grants access."""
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
    now = int(time.time())
    with store.connection() as db:
        db.execute('BEGIN IMMEDIATE')
        previous = db.execute("""SELECT * FROM skill_orders WHERE user_id=? AND slug=?
            AND (status IN ('approved','pending','in_process','authorized') OR
            (status IN ('creating','open') AND created>?))
            ORDER BY status='approved' DESC, created DESC LIMIT 1""", (user_id, slug, now-TTL)).fetchone()
        if previous:
            if previous['status'] == 'open':
                return {'url': previous['url']}
            if previous['status'] != 'creating' or now-previous['created'] < 90:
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
    if data.get('transaction_amount_refunded'):
        status = 'refunded'
    # Separate attempts can share a preference. Never let another attempt undo a paid order.
    with store.connection() as db:
        db.execute('BEGIN IMMEDIATE')
        db.execute("""UPDATE skill_orders SET status=?, payment_id=? WHERE id=?
                   AND (payment_id=? OR status NOT IN ('approved','refunded','charged_back'))
                   AND status NOT IN ('refunded','charged_back')""", (status, payment_id, order['id'], payment_id))
    return {'status':store.one('SELECT status FROM skill_orders WHERE id=?', (order['id'],))['status']}


def register(app, store, settings, payments, current_user, limit):
    store.execute("""CREATE TABLE IF NOT EXISTS skill_orders (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), slug TEXT NOT NULL,
        amount INTEGER NOT NULL, created INTEGER NOT NULL, status TEXT NOT NULL, url TEXT, payment_id TEXT UNIQUE)""")
    store.execute('CREATE INDEX IF NOT EXISTS library_user ON skill_orders(user_id,slug,status)')

    @app.get(PREFIX + '/library')
    def catalog(request: Request):
        uid = current_user(request)['id']
        return {slug: dict(price=price, owned=owned(store, uid, slug), available=available(settings, slug),
                           started=bool(store.one("SELECT 1 FROM skill_orders WHERE user_id=? AND slug=? AND status='open'", (uid, slug))),
                           pending=bool(store.one("""SELECT 1 FROM skill_orders WHERE user_id=? AND slug=?
                           AND status IN ('pending','in_process','authorized')""", (uid, slug))))
                for slug, (_, price) in PRODUCTS.items()}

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
        return confirm(store, payments, settings, payment_id, user['id'], reference)

    @app.post(PREFIX + '/library/{slug}/refresh')
    def refresh(slug: str, request: Request):
        user = current_user(request)
        limit(request, 'skill-refresh', 8, 300)
        order = store.one("""SELECT id FROM skill_orders WHERE user_id=? AND slug=?
                           AND status IN ('open','pending','in_process','authorized','in_mediation')
                           ORDER BY created DESC LIMIT 1""", (user['id'],slug))
        if order:
            result = payments.call('GET','/v1/payments/search?external_reference=' + order['id'])
            for item in result.get('results', [])[:5]:
                result = confirm(store, payments, settings, str(item['id']), user['id'], order['id'])
                if result['status'] == 'approved':
                    break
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
