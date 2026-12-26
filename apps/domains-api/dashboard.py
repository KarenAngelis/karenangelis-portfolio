"""Account-scoped orders and a private, explicitly provisioned sales desk."""
import json
import secrets
import sqlite3
import time
from typing import Literal

from fastapi import HTTPException, Request
from pydantic import Field

from models import Model, split_domain
from shop import PREFIX, TTL, PRODUCTS


class Receipt(Model):
    action: Literal['paid', 'active', 'renewed', 'cancelled']
    reference: str = Field(min_length=3, max_length=80, pattern=r'^[a-zA-Z0-9._/-]+$')
    amount: int = Field(ge=0, le=100000000, strict=True)
    expires: int = Field(ge=0, le=32503680000, strict=True)


def manager(store, user):
    return bool(user['verified'] and store.one('SELECT 1 FROM managers WHERE user_id=?', (user['id'],)))


def register(app, store, current_user, limit):
    with store.connection() as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS managers(user_id TEXT PRIMARY KEY REFERENCES users(id));
            CREATE TABLE IF NOT EXISTS assisted(
              id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),domain TEXT,status TEXT,
              created INTEGER,amount INTEGER DEFAULT 0,expires INTEGER);
            CREATE UNIQUE INDEX IF NOT EXISTS assisted_open ON assisted(user_id,domain)
              WHERE status!='cancelled';
            CREATE TABLE IF NOT EXISTS receipts(
              reference TEXT PRIMARY KEY,order_id TEXT REFERENCES assisted(id),actor TEXT REFERENCES users(id),
              action TEXT,amount INTEGER,expires INTEGER,created INTEGER);
            CREATE INDEX IF NOT EXISTS attempts_order ON payment_events(order_id,updated);
        """)

    def admin(request):
        user = current_user(request)
        if not manager(store, user):
            raise HTTPException(403, 'Acesso restrito à gestão.')
        return user['id']

    @app.post(PREFIX + '/assisted')
    def request_help(request: Request, domain: str):
        uid = current_user(request)['id']
        limit(request, 'assisted', 10, 600)
        try:
            label, suffix = split_domain(domain, ('com','net','org','com.br'))
            if len(suffix) != 1:
                raise ValueError()
        except ValueError:
            raise HTTPException(400, 'Confira o domínio e a extensão.') from None
        name = label + '.' + suffix[0]
        store.execute("""INSERT OR IGNORE INTO assisted(id,user_id,domain,status,created)
                      VALUES(?,?,?,'requested',?)""", (secrets.token_hex(16), uid, name, int(time.time())))
        return store.one("SELECT id FROM assisted WHERE user_id=? AND domain=? AND status!='cancelled'", (uid, name))

    @app.get(PREFIX + '/orders')
    def orders(request: Request, pedido: str = '', offset: int = 0):
        uid = current_user(request)['id']
        rows = store.all("""SELECT * FROM (
            SELECT id,domain,amount,renewal,status,created,expires,note,checkout_url,nameservers,0 assisted,
              coalesce((SELECT status FROM payment_events WHERE payment_id=o.payment_id),
               (SELECT status FROM payment_events WHERE order_id=o.id ORDER BY
                  updated DESC,rowid DESC LIMIT 1)) attempt FROM orders o WHERE user_id=?
            UNION ALL SELECT id,domain,amount,NULL,status,created,expires,NULL,NULL,'[]',1,NULL
              FROM assisted WHERE user_id=?)
            ORDER BY id=? DESC,created DESC,id DESC LIMIT 51 OFFSET ?""", (uid, uid, pedido, max(0, offset)))
        for row in rows:
            if row['status'] != 'awaiting_payment' or row['created'] <= time.time()-TTL or row['attempt'] in (
                    'authorized','in_process','pending','in_mediation','approved'):
                row.pop('checkout_url', None)
            row['nameservers'] = json.loads(row['nameservers']) if row['status'] == 'active' else []
        return {'orders': rows[:50], 'more': len(rows)>50}

    @app.get(PREFIX + '/sales')
    def sales(request: Request):
        admin(request)
        rows = store.all("""SELECT t.*,u.email FROM (
          SELECT 'Skill' kind,o.user_id,o.id,o.slug item,o.created,o.amount,o.status,NULL expires,
             p.payment_id,p.status payment,p.updated,coalesce(r.cents,0) refunded
             FROM skill_orders o LEFT JOIN skill_payments p ON p.order_id=o.id
             LEFT JOIN skill_refunds r ON r.payment_id=p.payment_id
          UNION ALL SELECT 'Domínio',o.user_id,o.id,o.domain,o.created,o.amount,o.status,o.expires,
             p.payment_id,p.status,p.updated,0 FROM orders o LEFT JOIN payment_events p ON p.order_id=o.id
          UNION ALL SELECT 'Assistido',o.user_id,o.id,o.domain,o.created,coalesce(p.amount,0),o.status,o.expires,
             p.reference,CASE WHEN p.action IN ('paid','renewed') THEN 'approved' ELSE p.action END,p.created,0
             FROM assisted o LEFT JOIN receipts p ON p.order_id=o.id
        ) t JOIN users u ON u.id=t.user_id ORDER BY coalesce(t.updated,t.created) DESC""")
        seen = {}
        for row in rows:
            if row['payment'] in ('refunded','charged_back'):
                row['refunded'] = row['amount']
            if row['kind']=='Skill':
                row['title'] = PRODUCTS.get(row['item'], (row['item'],))[0]
            if row['kind']=='Skill' and row['payment']=='approved':
                key = (row['user_id'], row['item'])
                if key in seen:
                    row['duplicate'] = seen[key]['duplicate'] = True
                seen[key] = row
            if row['status'] in ('creating','open') and row['created'] <= time.time()-TTL:
                row['status'] = 'expired'
            del row['user_id']
        return {'rows': rows, 'alerts': store.all("""SELECT order_id,kind FROM alerts
                UNION ALL SELECT order_id,'Confirmação indisponível' FROM skill_checks""")}

    @app.post(PREFIX + '/sales/{order_id}')
    def record(request: Request, order_id: str, data: Receipt):
        actor = admin(request)
        now = int(time.time())
        with store.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT * FROM assisted WHERE id=?', (order_id,)).fetchone()
            expected = dict(paid='requested', cancelled='requested', active='paid', renewed='active')
            if not row or row['status'] != expected[data.action]:
                raise HTTPException(409, 'Atualize o pedido antes de continuar.')
            if (data.action in ('paid','renewed')) != (data.amount > 0) or (
                data.action in ('active','renewed') and data.expires <= max(now, row['expires'] or 0)):
                raise HTTPException(400, 'Confira o valor e a nova validade.')
            try:
                db.execute('INSERT INTO receipts VALUES(?,?,?,?,?,?,?)',
                           (data.reference, order_id, actor, data.action, data.amount, data.expires, now))
            except sqlite3.IntegrityError:
                raise HTTPException(409, 'Referência já registrada.') from None
            db.execute('UPDATE assisted SET status=?,amount=amount+?,expires=? WHERE id=?',
                       ('active' if data.action=='renewed' else data.action, data.amount,
                        data.expires if data.action in ('active','renewed') else None, order_id))
        return {'saved': True}
