"""Exercise new accounts through delivery with local FastAPI and simulated external services."""
import time
import sys
import re
import tempfile
from pathlib import Path
from unittest.mock import patch

from fastapi.staticfiles import StaticFiles
from fastapi.testclient import TestClient
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps/domains-api"))
from security import digest
import library
import main
from providers import Payments
from test_domains import FakeRegistrar
from service import process_order

BASE = "https://store.test"
CHECKOUT = "https://www.mercadopago.com.br/checkout/test"
SLUG = "orcamento-inteligente"


class Checkout(Payments):
    body = None
    result = "approved"

    def call(self, method, path, body=None, key=None):
        if method=="GET" and path.startswith("/v1/payments/search?external_reference="):
            assert self.body["external_reference"] in path
            return {"results":[{"id":12345}]}
        assert (method,path) == ("POST","/checkout/preferences")
        self.body = body
        return {"id":"test","init_point":CHECKOUT}

    def payment(self, payment_id):
        assert payment_id == "12345"
        return dict(id=12345,status=self.result,currency_id="BRL",collector_id=42,live_mode=True,
                    transaction_amount=self.body["items"][0]["unit_price"],
                    external_reference=self.body["external_reference"],metadata=self.body["metadata"])

    def valid_signature(self, payment_id, *args):
        return payment_id == "12345"


def check_request_search(page):
    request=page.locator(".order-card")
    expect(request.locator("a.support-link")).to_have_text("Continuar no WhatsApp")
    expect(request).to_contain_text("não reserva o domínio")
    request.locator("button",has_text="Copiar número").click()
    reference=page.evaluate("window.copied")
    expect(request).to_contain_text("Pedido "+reference[:8])
    printed=request.locator("p").first.inner_text()
    for term in (printed,reference,reference[:8],"Pedido "+reference[:8],"#"+reference[:8],"Pedido #"+reference.upper(),"Referência "+reference[:8],"Referencia "+reference[:8]+"."):
        page.fill("#domain-filter",term)
        expect(request).to_be_visible()
    page.fill("#domain-filter","inexistente")
    expect(page.locator("#no-orders-found")).to_be_visible()
    search=page.locator("#domain-filter").bounding_box()
    assert page.locator("#no-orders-found").bounding_box()["y"] >= search["y"]+search["height"]+10
    page.click("#clear-filter")


def recover_checkout(page, mail, scenario, back, password):
    """Provider approved, but no webhook arrived. Enter with the original buyer."""
    page.context.clear_cookies()
    page.goto(back)
    expect(page.locator("#chosen")).to_contain_text("não pague novamente")
    email="visitante@example.org"
    if scenario=="reset":
        page.fill("#auth [name=email]",email)
        page.click("#links [data-mode=forgot]")
        page.click("#submit")
        expect(page.locator("#status")).to_contain_text("enviaremos")
        _,_,token,kind,destination=mail.call_args.args
        assert kind=="reset" and destination=="/conta/?skill="+SLUG
        page.goto(BASE+destination+"#reset="+token)
        password="senha-nova-somente-teste"
        page.fill("#auth [name=password]",password)
        page.click("#submit")
        expect(page.locator("#status")).to_contain_text("Senha atualizada")
    else:
        other="outra-conta@example.org"
        signup=page.context.new_page()
        signup.goto(BASE+"/conta/?skill="+SLUG)
        signup.click("[data-mode=register]")
        signup.fill("#auth [name=email]",other)
        signup.fill("#auth [name=password]",password)
        signup.click("#submit")
        expect(signup.locator("#status")).to_contain_text("Confira seu e-mail")
        _,_,token,kind,destination=mail.call_args.args
        assert kind=="verify"
        signup.goto(BASE+destination+"#verify="+token)
        expect(signup.locator("#status")).to_contain_text("Agora entre")
        signup.close()
        page.fill("#auth [name=email]",other)
        page.fill("#auth [name=password]",password)
        page.click("#submit")
        expect(page.locator("#status")).to_contain_text("Pedido não encontrado nesta conta")
        expect(page.locator("#purchased strong")).to_have_text("0")
        expect(page.locator(".selected .offer .primary, .selected .offer .actions")).to_have_count(0)
        assert "pedido=" not in page.url and email not in page.inner_text("main")
        page.click("#status .switch-account")
        expect(page.locator("#chosen")).to_contain_text("não pague novamente")
    page.fill("#auth [name=email]",email)
    page.fill("#auth [name=password]",password)
    page.click("#submit")
    expect(page.locator("#status .receipt")).to_be_visible()
    expect(page.locator("#purchased strong")).to_have_text("1")
    expect(page.locator(".selected .offer .primary")).to_have_count(0)
    expect(page.locator(".selected .offer .actions > button")).to_have_count(2)


def visit(browser, width, flow, tmp, mail, scenario="approved"):
    domain="primeiravisita.com.br" if flow=="br" else "primeiravisita.com"
    settings=main.Settings(db=str(tmp/"db"), origin=BASE, enabled=flow=="automatic",live=True,
        reseller_id="test",reseller_key="test",mp_token="test",mp_secret="test",mp_collector="42",
        google_id="",smtp_host="test",smtp_user="test",smtp_password="test",mail_from="test@example.org",
        nameservers=["ns1.example.org","ns2.example.org"],prices={"com":{"register":7500,"renew":8500}})
    registrar, payments = FakeRegistrar(), Checkout(settings)
    if scenario in ("pending","rejected"): payments.result=scenario
    app=main.create_app(settings,registrar=registrar,payments=payments,worker=False)
    app.mount("/",StaticFiles(directory=ROOT/"web",html=True))
    store=app.state.store
    ctx=browser.new_context(viewport={"width":width,"height":820},is_mobile=width<500,
                            has_touch=width<500,reduced_motion="reduce",service_workers="block")
    ctx.add_init_script("Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}})")
    page=ctx.new_page()
    page.set_default_timeout(18000)
    def shot(tag):
        if "--shots" in sys.argv and scenario=="approved":
            page.screenshot(path=f".artifacts/journey-{width}-{flow}-{tag}.jpg")
    errors=[]
    chats=[]
    outage=False
    page.on("pageerror",lambda error:errors.append(str(error)))
    with TestClient(app,base_url=BASE) as api:
        def intercept(route):
            req=route.request
            if req.url.startswith("https://wa.me/"):
                chats.append(req.url)
                return route.fulfill(content_type="text/plain",body="WhatsApp de teste")
            if req.url==CHECKOUT:
                return route.fulfill(content_type="text/html",body="<h1>Checkout de teste</h1>")
            if not req.url.startswith(BASE+"/"):
                return route.abort()
            if "/api/stats/" in req.url:
                return route.fulfill(json={})
            if outage and req.url==BASE+"/api/domains/orders":
                return route.fulfill(status=503,json={"detail":"indisponível"})
            api.cookies.clear()
            response=api.request(req.method,req.url,headers=req.all_headers(),content=req.post_data_buffer)
            route.fulfill(status=response.status_code,headers=dict(response.headers),body=response.content)

        ctx.route("**/*",intercept)
        page.goto(BASE+"/")
        if flow=="skill":
            page.fill("#skills-ia input[type=search]","orcamento")
            page.click('[data-example=orcamento] .skill-footer a[href*="skill="]')
            expect(page.locator("#chosen")).to_contain_text("29,90")
            expect(page.locator("[data-mode=register]")).to_be_in_viewport(ratio=1)
            page.click("[data-mode=register]")
            expect(page.locator("[data-mode=register]")).to_have_attribute("aria-pressed","true")
            form="#auth"
        else:
            if width<500:
                page.click(".menu-toggle")
            page.click('#main-nav a[href*="/dominios/"]')
            page.fill("#domain-query",domain)
            page.click("#search-button")
            if flow=="br":
                page.click("#results .request-help button.lime")
            else:
                page.locator(".result-price button").first.click()
            if flow=="assisted":
                expect(page.locator("#assisted h3")).to_have_text("Solicitar registro pelo WhatsApp")
                expect(page.locator(".result-row.selected .result-price")).to_contain_text("estimativa anual")
                expect(page.locator("#assisted button.lime")).to_have_text("Entrar ou criar conta")
                page.click("#assisted button.lime")
                expect(page.locator("#auth-form")).to_be_visible()
                page.reload()
                expect(page.locator("#auth-dialog")).to_be_visible()
                expect(page.locator("#auth-context")).to_contain_text(domain)
                page.go_back()
                expect(page.locator("#auth-dialog")).to_be_hidden()
                expect(page.locator("#assisted button.lime")).to_be_focused()
                shot("resumed")
                expect(page.locator("#assisted button.lime")).to_have_text("Entrar ou criar conta")
                page.click("#assisted button.lime")
            form="#auth-form"
            page.click("#domain-mode")
            if flow=="br":
                page.fill("#auth-form [name=email]","visitante@example.org")
                page.fill("#auth-form [name=password]","discard-this-password")
                page.reload()
                expect(page.locator("#auth-title")).to_have_text("Crie sua conta")
                expect(page.locator("#auth-dialog")).to_be_visible()
                expect(page.locator("#auth-context")).to_contain_text(domain)
                expect(page.locator("#auth-form [name=password]")).to_have_value("")
                page.fill("#auth-form [name=email]","visitante@example.org")
                page.go_back()
                expect(page.locator("#auth-dialog")).to_be_hidden()
                expect(page.locator("#domain-query")).to_have_value(domain)
                expect(page.locator("#results .request-help button.lime")).to_be_focused()
                page.click("#results .request-help button.lime")
                expect(page.locator("#auth-form [name=password]")).to_have_value("")
                expect(page.locator("#auth-form [name=email]")).to_have_value("visitante@example.org")
            expect(page.locator("#auth-title")).to_have_text("Crie sua conta")

        login_password="senha-somente-teste"
        def credentials():
            page.fill(form+" [name=email]","visitante@example.org")
            page.fill(form+" [name=password]",login_password)

        password=page.locator(form+" [name=password]")
        toggle=page.locator(form+" .password-tools button")
        password.fill("curta")
        expect(page.locator(form+" .password-tools span")).to_contain_text("12 a 128")
        toggle.click()
        expect(password).to_have_attribute("type","text")
        toggle.click()
        expect(password).to_have_attribute("type","password")
        credentials()
        expect(page.locator(form+" .password-tools .valid")).to_be_visible()
        if flow=="skill":
            expect(page.locator("#access [aria-current=step]")).to_contain_text("Conta")
        shot("register")
        page.click("#submit" if flow=="skill" else form+" [value=register]")
        expect(page.locator("#status" if flow=="skill" else "#auth-status")).to_contain_text("cadastro")
        notice=page.locator("#status" if flow=="skill" else "#auth-status")
        expect(notice).to_contain_text("Confira seu e-mail")
        expect(notice).to_be_in_viewport()
        shot("notice")
        _,_,token,kind,destination=mail.call_args.args
        assert kind=="verify"
        if flow in ("skill","assisted") and scenario=="approved":
            verification=ctx.new_page()
            verification.goto(BASE+destination+"#verify="+token)
            expect(verification.locator("#status" if flow=="skill" else "#auth-status")).to_contain_text("confirmado")
            expect(notice).to_contain_text("Agora entre")
            expect(password).to_have_attribute("type","password")
            expect(page.locator(form)).to_be_visible()
            verification.close()
            page.bring_to_front()
            shot("two-tabs")
        else:
            page.goto(BASE+destination+"#verify="+token)
        expect(page.locator("#status" if flow=="skill" else "#auth-status")).to_contain_text("confirmado")
        expect(notice).to_contain_text("Agora entre")
        expect(page.locator(form+" [name=email]")).to_have_value("visitante@example.org")
        assert not page.evaluate("localStorage.getItem('ka-confirm-email')")
        shot("verified")
        if flow=="assisted":
            if width==320:
                page.set_viewport_size({"width":320,"height":568})

            def check_notice(text):
                expect(notice).to_contain_text(text)
                expect(notice).to_be_in_viewport(ratio=1)
                # A sticky dialog header can still cover a visible element.
                header=page.locator("#auth-dialog .access-heading").bounding_box()
                assert notice.bounding_box()["y"] >= header["y"]+header["height"]-1

            password.fill("senha-incorreta-de-teste")
            page.click("#auth-form [value=login]")
            check_notice("Confira e-mail e senha")
            page.click("#forgot-password")
            check_notice("enviaremos um link")
            expect(password).to_have_value("")
            _,_,token,kind,destination=mail.call_args.args
            assert kind=="reset"
            page.goto(BASE+destination+"#reset="+token)
            expect(page.locator("#auth-title")).to_have_text("Criar nova senha")
            expect(page.locator("#auth-context")).to_contain_text(domain)
            login_password="nova-senha-somente-teste"
            page.fill("#reset-form [name=password]",login_password)
            page.click("#reset-form button[type=submit]")
            check_notice("Senha atualizada")
            expect(page.locator("#auth-title")).to_have_text("Entrar para continuar")
            expect(page.locator("#auth-context")).to_contain_text(domain)
            if width==320:
                page.set_viewport_size({"width":320,"height":820})
        credentials()
        page.click("#submit" if flow=="skill" else form+" [value=login]")
        if flow=="skill":
            expect(page.locator(".selected .offer .primary")).to_be_visible()
            expect(page.locator("#session .panel-link")).to_be_in_viewport(ratio=1)
            expect(page.locator("#session .session-label")).to_be_in_viewport(ratio=1)
            expect(page.locator(".selected .offer [aria-current=step]")).to_contain_text("Pagamento opcional")
            expect(page.locator(".selected .free-download summary")).to_be_in_viewport()
            shot("prebuy")
            free=page.locator(".selected .free-download")
            expect(free.locator(".actions > button")).to_have_count(2)
            expect(free.locator("button").first).to_be_hidden()
            free.locator("summary").click()
            expect(free.locator("button").first).to_be_visible()
            if scenario=="approved":
                free.locator(".example-prompt button").click()
                assert page.evaluate("window.copied")==free.locator(".example-prompt p").inner_text()
                previous=ctx.new_page()
                previous.goto(BASE+"/conta/?lang=pt-BR")
                expect(previous.locator("#overview")).to_be_visible()
                expect(previous.locator(".cards")).to_be_hidden()
                expect(previous.locator("#recent")).to_contain_text("Você ainda não tem pedidos")
                if "--shots" in sys.argv:
                    previous.screenshot(path=f".artifacts/journey-{width}-welcome.jpg")
                expect(previous.locator("#purchased strong")).to_have_text("0")
                previous.click("#purchased")
                page.bring_to_front()
                page.route("**/library/orcamento-inteligente/buy",
                           lambda r:r.fulfill(status=503,json={"detail":"Serviço indisponível."}),times=2)
                for _ in range(2):
                    page.click(".selected .offer .primary")
                    expect(page.locator(".selected .offer .primary")).to_be_enabled()
                    expect(page.locator(".selected .offer output")).to_have_text("Serviço indisponível.")
                    assert page.locator(".selected").inner_text().count("Serviço indisponível.")==1
                    expect(page.locator("#session + #status")).to_have_count(1)
            page.click(".selected .offer .primary")
        else:
            expect(page.locator("#my-domains")).to_be_visible()
            save="#results .request-help button:not(.lime)" if flow=="br" else "#assisted button:not(.lime)"
            expect(page.locator("#checkout-button" if flow=="automatic" else save)).to_be_visible()
            if flow=="assisted":
                expect(page.locator("#assisted button.lime")).to_have_text("Salvar e continuar no WhatsApp")
            assert not payments.body
            if flow=="automatic":
                fields={"name":"Nome de Teste","document":"52998224725","address":"Rua de Teste 123",
                        "city":"Joinville","zipcode":"89200000","phone":"47999998888"}
                for name,value in fields.items():
                    page.fill("#registrant-form [name="+name+"]",value)
                page.select_option("[name=state]","SC")
                page.check("[name=accepted_terms]")
                page.click("#checkout-button")
            else:
                if flow=="br":
                    expect(page.locator(".request-help button.lime")).to_be_in_viewport()
                    suffix=page.locator(".chosen-domain span").first
                    expect(suffix).to_have_text(".com.br")
                    assert suffix.evaluate("el=>el.getClientRects().length===1")
                    shot("chat")
                    with ctx.expect_page() as popup:
                        page.click(".request-help button.lime")
                    popup.value.wait_for_url("https://wa.me/**")
                    assert len(chats)==1 and domain in chats[0]
                    assert page.locator(".request-help a.button").get_attribute("href")==chats[0]
                    assert "Refer%C3%AAncia" in chats[0]
                    popup.value.close()
                else:
                    page.route("**/api/domains/orders*",lambda r:r.fulfill(
                        status=503,json={"detail":"Lista indisponível."}),times=1)
                    page.click(save)
                    expect(page.locator(".list-retry")).to_contain_text("Pedido salvo")
                    expect(page.locator(".request-help button.lime")).to_be_hidden()
                    # A successful but stale list must not offer to save the same request again.
                    page.route("**/api/domains/orders*",lambda r:r.fulfill(json={"orders":[]}),times=1)
                    page.click(".list-retry button")
                    expect(page.locator("#orders-status")).to_contain_text("Pedido salvo")
                    expect(page.locator(".request-help button.lime")).to_be_hidden()
                    retry=page.locator(".list-retry button")
                    retry.focus()
                    with page.expect_response("**/api/domains/orders*") as refresh:
                        retry.press("Enter")
                    assert refresh.value.request.method=="GET"
                    expect(page.locator(".list-retry")).to_have_count(0)
                    expect(page.locator(".order-card")).to_have_count(1)
                    expect(page.locator(".request-help a.lime")).to_be_focused()
                    assert not chats
                page.wait_for_selector(".order-card")
                assert page.locator(".saved-links a").last.evaluate("el=>el.pathname") == "/conta/"
                expect(page.locator(".customer-bar .panel-link")).to_be_in_viewport(ratio=1)
                shot("saved")
                detail=page.locator(".saved-links a").first.get_attribute("href")
                chat=page.locator(".request-help a.button").first.get_attribute("href")
                page.reload()
                expect(page.locator(".saved-links a").first).to_have_attribute("href",detail)
                expect(page.locator(".request-help a.button").first).to_have_attribute("href",chat)
                expect(page.locator(".request-help button:visible")).to_have_count(0)
                expect(page.locator(".order-card")).to_have_count(1)
                check_request_search(page)
                page.locator(".saved-links").first.scroll_into_view_if_needed()
                shot("restored")
                if flow=="assisted":
                    page.route("**/api/domains/orders*",lambda r:r.fulfill(
                        status=503,json={"detail":"Lista indisponível."}),times=1)
                    page.reload()
                    expect(page.locator("#orders-status")).to_have_text("Lista indisponível.")
                    page.fill("#domain-filter",domain)
                    expect(page.locator("#no-orders-found")).to_be_hidden()
                    retry=page.locator("#assisted button.lime")
                    expect(retry).to_have_text("Atualizar pedidos")
                    retry.focus()
                    retry.press("Enter")
                    expect(page.locator(".order-card:visible")).to_have_count(1)
                    expect(page.locator(".request-help a.lime")).to_be_focused()
                    page.fill("#domain-filter","inexistente")
                    expect(page.locator("#no-orders-found")).to_be_visible()
                assert not payments.body
                page.goto(BASE+"/conta/")
                expect(page.locator("#registered")).to_have_text("0")
                expect(page.locator("#overview")).to_be_visible()
                expect(page.locator("#recent")).to_contain_text(domain)
                page.click("#domains-tab")
                expect(page.locator("#filter")).to_be_visible()
                expect(page.locator("#domain-list")).to_contain_text("sem pagamento")
                page.fill("#filter","dominio-ausente")
                expect(page.locator("#empty")).to_contain_text("Nenhum domínio")
                expect(page.locator("#filter")).to_be_visible()
                page.fill("#filter","")
                expect(page.locator("#domain-list")).to_contain_text(domain)
                expect(page.locator("#manage")).to_be_hidden()
                store.execute("INSERT INTO users(id,email,verified) VALUES('operator','operator@example.org',1)")
                store.execute("INSERT INTO sessions VALUES(?,?,?)",(digest('operator'),"operator",int(time.time())+3600))
                store.execute("INSERT INTO managers VALUES('operator')")
                staff=browser.new_context(viewport={"width":width,"height":820})
                staff.route("**/*",intercept)
                staff.add_cookies([dict(name="ka_domain_session",value="operator",url=BASE)])
                admin=staff.new_page()
                admin.set_default_timeout(7000)
                admin.goto(BASE+"/gestao/")
                admin.on("dialog",lambda d:d.accept())
                for action in ("paid","active"):
                    if action=="active":
                        page.reload()
                        expect(page.locator("#registered")).to_have_text("0")
                        expect(page.locator("#domain-list")).to_contain_text("aguardando registro")
                        expect(page.locator("#attention")).to_be_hidden()
                        expect(page.locator("#requested")).to_have_text("1")
                        expect(page.locator("#domain-list")).to_be_visible()
                        shot("paid")
                    admin.locator("summary").first.click()
                    admin.fill("[name=ref]","test-"+action)
                    if action=="paid":
                        admin.fill("[name=amount]","75.00")
                    else:
                        admin.fill("[name=until]","2099-12-31")
                    with admin.expect_navigation():
                        admin.locator("#ledger form button").first.click()
                staff.close()
                page.goto(BASE+"/conta/?lang=pt-BR")
                expect(page.locator("#recent")).to_contain_text(domain)
                page.click("#domains-tab")

        if flow in ("skill","automatic"):
            page.wait_for_url(CHECKOUT)
            order=payments.body["external_reference"]
            assert payments.body["items"][0]["unit_price"]==(29.9 if flow=="skill" else 75)
            page.goto(BASE+"/conta/")
            expect(page.locator("#purchased strong")).to_have_text("0")
            expect(page.locator("#registered")).to_have_text("0")
            page.click("#history")
            expect(page.locator("#records")).to_contain_text(order[:8])
            expect(page.locator("#records")).to_contain_text("Pagamento iniciado" if flow=="skill" else "Aguardando pagamento")
            back=payments.body["back_urls"]["success"]+"&payment_id=12345"
            if flow=="automatic":
                assert api.post("/api/domains/webhooks/mercadopago?data.id=12345").is_success
                for _ in range(2):
                    process_order(store,registrar,payments,store.one("SELECT * FROM orders WHERE id=?",(order,)))
                assert registrar.register_calls==1
            if scenario in ("reset","switch"):
                recover_checkout(page, mail, scenario, back, login_password)
                assert not errors,errors
                ctx.close()
                print(width,scenario,"OK",flush=True)
                return
            if scenario=="abandoned":
                back=payments.body["back_urls"]["failure"]
            if flow=="skill" and scenario=="approved":
                held=[]
                page.route("**/api/domains/orders",lambda route:held.append(route))
            page.goto(back)
            if scenario!="approved":
                expected={"pending":"Não pague novamente","rejected":"Tentar novamente",
                          "abandoned":"Pagamento ainda não confirmado"}[scenario]
                expect(page.locator("#status")).to_contain_text(expected)
                expect(page.locator("#purchased strong")).to_have_text("0")
                expect(page.locator(".selected .offer .actions")).to_have_count(0)
                if scenario=="pending":
                    expect(page.locator(".selected .offer .primary")).to_have_count(0)
                    expect(page.locator("#history")).to_have_attribute("aria-pressed","true")
                    expect(page.locator("#records > h2")).to_have_text("Aguardando confirmação")
                    page.select_option("#situation","paid")
                    expect(page.locator("#status")).to_be_hidden()
                    page.select_option("#situation","")
                    page.fill("#filter","edital")
                    expect(page.locator("#status")).to_be_hidden()
                    page.fill("#filter","")
                    expect(page.locator("#status")).to_contain_text("Não pague novamente")
                    expect(page.locator("#attention")).to_be_hidden()
                    expect(page.locator("#records article")).to_have_count(1)
                    if "--shots" in sys.argv:
                        page.screenshot(path=f".artifacts/journey-{width}-pending.jpg")
                    page.click("#domains-tab")
                    expect(page.locator("#attention")).to_be_hidden()
                    expect(page.locator("#status")).to_be_hidden()
                    expect(page.locator("#filter")).to_be_hidden()
                    expect(page.locator("#empty a.primary")).to_have_text("Consultar domínio")
                    expect(page.locator("#empty a.primary")).to_have_attribute("href",re.compile(r"/dominios/"))
                    page.click("[data-view=all]")
                    page.click("[data-view=free]")
                    expect(page.locator("#status")).to_be_hidden()
                    expect(page.locator("#attention")).to_be_hidden()
                    page.click("#purchased")
                    expect(page.locator("#purchased strong")).to_have_text("0")
                    expect(page.locator("#attention")).to_contain_text("após a confirmação")
                    expect(page.locator("#empty")).to_be_hidden()
                    page.fill("#filter","zzzz")
                    expect(page.locator("#attention")).to_be_hidden()
                    page.fill("#filter","orcamento")
                    expect(page.locator("#attention")).to_contain_text("Não pague novamente")
                    home=ctx.new_page()
                    home.goto(BASE+"/")
                    if width<500:
                        home.locator("#toggle-filters").click()
                    home.locator("#edition").select_option("free")
                    home.locator("#skills-ia input[type=search]").fill("orçamento")
                    skill=home.locator('[data-example=orcamento]')
                    free=skill.get_by_role("link",name=re.compile("Acessar Essencial grátis"))
                    payment=skill.get_by_role("link",name="Ver pagamento",exact=True)
                    expect(free).to_be_visible()
                    expect(payment).to_be_visible()
                    free.click()
                    expect(home.locator("[data-view=free]")).to_have_attribute("aria-pressed","true")
                    expect(home.locator(".selected .free-download")).to_have_attribute("open","")
                    expect(home.locator(".selected .free-download button").first).to_be_visible()
                    expect(home.locator(".selected .offer")).to_be_hidden()
                    home.go_back()
                    expect(payment).to_be_visible()
                    payment.click()
                    expect(home.locator(".selected .offer .recheck")).to_be_visible()
                    home.close()
                    page.fill("#filter","R$ 29,90")
                    shortcut=page.get_by_role("button",name="Ver pagamento em Meus pedidos")
                    expect(shortcut).to_be_visible()
                    shot("find-pending")
                    shortcut.click()
                    expect(page.locator("#filter")).to_have_value("R$ 29,90")
                    expect(page.locator("#situation")).to_have_value("waiting")
                    expect(page.locator("#records article")).to_have_count(1)
                    expect(page.locator("#records article")).to_contain_text(order[:8])
                    expect(page.locator("#records .order-tools")).to_contain_text("Conferir pagamento")
                    expect(page.locator("#records time")).to_be_visible()
                    with page.expect_navigation():
                        page.click("#records .order-tools .primary")
                    expect(page.locator("#history")).to_have_attribute("aria-pressed","true")
                    expect(page.locator("#records article")).to_contain_text("Pagamento pendente")
                    expect(page.locator("#records .payment-time")).to_contain_text("Última consulta")
                    expect(page.locator("#records .order-tools .primary")).to_be_visible()
                    if "--shots" in sys.argv:
                        page.locator("#records article").scroll_into_view_if_needed()
                        page.screenshot(path=f".artifacts/journey-{width}-checked.jpg")
                    expect(page.locator("#attention")).to_be_hidden()
                    page.select_option("#situation","waiting")
                    page.fill("#filter","orçamento")
                    payments.result="approved"
                    with page.expect_navigation():
                        page.click("#records .order-tools .primary")
                    expect(page.locator("#situation")).to_have_value("waiting")
                    expect(page.locator("#status")).to_contain_text("Pagamento aprovado")
                    page.get_by_role("button",name="Ver pedido aprovado").click()
                    expect(page.locator("#records article")).to_contain_text(order[:8])
                    expect(page.locator("#records article")).to_contain_text("Pagamento aprovado")
                    page.go_back()
                    expect(page.locator("#situation")).to_have_value("waiting")
                    expect(page.locator("#filter")).to_have_value("orçamento")
                    access=page.get_by_role("button",name="Acessar minha skill",exact=True)
                    expect(access).to_be_in_viewport(ratio=1)
                    access.click()
                    expect(page.locator("#purchased")).to_have_attribute("aria-pressed","true")
                    expect(page.locator(f"article[data-slug='{SLUG}'] .offer .actions button").first).to_be_in_viewport()
                else:
                    actions=page.locator("#status .payment-actions button")
                    if scenario=="abandoned":
                        expect(actions.first).to_have_text("Conferir pagamento")
                        expect(actions.last).to_have_text("Retomar pagamento")
                        actions.last.click()
                    else:
                        actions.first.click()
                    expect(page.locator(".selected .offer .primary")).to_be_focused()
                    if scenario=="abandoned":
                        expect(page.locator(".selected .resume-choices button")).to_have_count(2)
                        if "--shots" in sys.argv:
                            page.screenshot(path=f".artifacts/journey-{width}-resume.jpg")
                assert not errors,errors
                ctx.close()
                print(width,scenario,"OK",flush=True)
                return
            if flow=="skill":
                expect(page.locator("#purchased strong")).to_have_text("1")
                expect(page.locator(".selected .offer .actions")).to_be_visible()
                assert held
                # The order list has not returned yet. Approval must already be actionable.
                expect(page.locator("#status .receipt")).to_be_visible()
                shot("slow")
                page.click("[data-view=domains]")
                with page.expect_response(BASE+"/api/domains/orders"):
                    for pending_route in held: intercept(pending_route)
                page.unroute("**/api/domains/orders")
                expect(page.locator("#empty a")).to_have_text("Consultar domínio")
                expect(page.locator("#empty button")).to_be_visible()
                shot("empty-domains")
                expect(page.locator("[data-view=domains]")).to_have_attribute("aria-pressed","true")
                page.click("#purchased")
                def check_file(selector,ext):
                    with page.expect_download() as download:
                        page.locator(selector).click()
                    assert download.value.suggested_filename==SLUG+"-completa."+ext
                    assert download.value.path().stat().st_size>0
                expect(page.locator(".selected .offer [aria-current=step]")).to_contain_text("Acesso")
                shot("approved")
                prompt=page.locator(".selected .offer .example-prompt")
                expect(prompt).to_be_visible()
                prompt.locator("button").click()
                shot("prompt")
                guide=page.locator(".selected .usage-guide")
                guide.locator("summary").click()
                for item in ("Claude","ChatGPT","Codex","SKILL.md"):
                    expect(guide).to_contain_text(item)
                guide.evaluate("e=>e.scrollIntoView({block:'center'})")
                expect(prompt.locator("span")).to_have_text("Comando copiado")
                assert page.evaluate("window.copied")==prompt.locator("p").inner_text()
                assert len(page.evaluate("window.copied"))>55
                shot("guide")
                guide.locator("summary").click()
                page.click("[data-view=domains]")
                expect(page.locator("#status")).to_be_hidden()
                shot("context")
                page.click("#purchased")
                expect(page.locator("#status")).to_be_visible()
                previous.bring_to_front()
                expect(previous.locator("#purchased strong")).to_have_text("1")
                expect(previous.locator(".offer:visible .actions button").first).to_be_visible()
                if "--shots" in sys.argv:
                    previous.screenshot(path=f".artifacts/sync-{width}.jpg")
                previous.close()
                page.bring_to_front()
                expect(page.locator("#status .actions")).to_have_count(0)
                expect(page.locator(".offer:visible .format-guide")).to_contain_text("TXT")
                check_file(".selected .offer .actions button:first-child","zip")
                check_file(".selected .offer .actions button:nth-child(2)","txt")
                page.click("[data-view=all]")
                page.fill("#filter","orcamento")
                expect(page.locator("#status")).to_be_hidden()
                page.click("[data-view=free]")
                expect(page.locator(".selected small")).to_have_text("Essencial grátis")
                page.click("#purchased")
                page.click("#status .receipt")
                expect(page.locator("#status")).to_be_hidden()
                expect(page.locator("#records")).to_contain_text(order[:8])
                expect(page.locator("#tools")).to_be_hidden()
                expect(page.locator("#filter")).to_have_value("")
                expect(page.locator("#records article")).to_be_focused()
                expect(page.locator("#all-from-detail")).to_be_in_viewport()
                title=page.locator("#records article h2").inner_text()
                page.click("#all-from-detail")
                page.fill("#filter",title)
                expect(page.locator("#records article")).to_contain_text(order[:8])
                page.click("#purchased")
                expect(page.locator("#purchased span")).to_have_text("Skills compradas")
                for term in (title,"versão completa","comprada","29,90","R$ 29,90","29.90"):
                    page.fill("#filter",term)
                    expect(page.locator(".cards article:visible h2")).to_have_text("Orçamento Inteligente")
                page.fill("#filter","sem-resultado")
                expect(page.locator("#empty")).to_be_visible()
                assert page.locator("#empty").bounding_box()["y"] >= page.locator("#filter").evaluate(
                    "e=>e.getBoundingClientRect().bottom+12")
                page.click("#history")
                expect(page.locator("#tools")).to_be_visible()
                for code, approved, action in [
                    ("en-US","Payment approved","Download ZIP"),
                    ("it-IT","Pagamento approvato","Scarica ZIP"),
                    ("pt-PT","Pagamento aprovado","Descarregar ZIP"),
                    ("pt-BR","Pagamento aprovado","Baixar ZIP")]:
                    if width<=1100:
                        page.select_option(".language-short select",code)
                    else:
                        page.click(f'[data-locale="{code}"]')
                    expect(page.locator("#records small")).to_have_text(approved)
                    expect(page.locator("#records button").first).to_have_text(action)
                    if code=="en-US":
                        expect(page.locator("#records")).to_contain_text("Payment 12345")
                        expect(page.locator("#records")).to_contain_text("Order "+order[:8])
                        expect(page.locator("#records a")).to_have_text("Contact support")
                        for term in ("Payment approved","Order "+order,"Payment 12345"):
                            page.fill("#filter",term)
                            expect(page.locator("#records article")).to_have_count(1)
                        shot("english")
                        page.fill("#filter","")
                page.click("#records .order-tools button")
                assert page.evaluate("window.copied")==order
                expect(page.locator("#records output:visible")).to_contain_text("Código copiado")
                shot("history")
                check_file("#records .actions button:first-child","zip")
                check_file("#records .actions button:nth-child(2)","txt")
                page.goto(BASE+"/dominios/")
                page.fill("#domain-query","novosite.com.br")
                page.click("#search-button")
                page.click("#results .request-help button:not(.lime)")
                page.wait_for_selector(".order-card")
                assert page.locator(".saved-links a").last.evaluate("el=>el.pathname") == "/conta/"
                expect(page.locator(".customer-bar .panel-link")).to_be_in_viewport(ratio=1)
                shot("saved")
                detail=page.locator(".saved-links a").first.get_attribute("href")
                chat=page.locator(".request-help a.button").first.get_attribute("href")
                page.reload()
                expect(page.locator(".saved-links a").first).to_have_attribute("href",detail)
                expect(page.locator(".request-help a.button").first).to_have_attribute("href",chat)
                expect(page.locator(".request-help button:visible")).to_have_count(0)
                expect(page.locator(".order-card")).to_have_count(1)
                check_request_search(page)
                page.locator(".saved-links").first.scroll_into_view_if_needed()
                shot("restored")
                page.goto(BASE+"/conta/")
                expect(page.locator("#history strong")).to_have_text("2")
                expect(page.locator("#overview")).to_be_visible()
                expect(page.locator("#recent .recent-item")).to_have_count(2)
                expect(page.locator("#recent")).to_contain_text("Orçamento Inteligente")
                expect(page.locator("#domains-tab strong")).to_have_text("1")
                expect(page.locator("#domains-tab > span")).to_have_text("Solicitações")
                expect(page.locator("#request-summary")).to_contain_text("Domínios ativos · 0")
                expect(page.locator("#purchased strong")).to_have_text("1")
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
                expect(page.locator("#attention")).to_be_hidden()
                contact=page.locator("#recent a")
                expect(contact).to_have_text("Continuar no WhatsApp")
                assert "novosite.com.br" in contact.get_attribute("href")
                with page.expect_popup() as opened:
                    contact.click()
                opened.value.wait_for_load_state()
                assert chats and "novosite.com.br" in chats[-1]
                opened.value.close()
                expect(page.locator("#recent h2").first).to_have_text("Precisa da sua atenção")
                expect(page.locator("#action-count strong")).to_have_text("1")
                shot("panel")
                page.click("#action-count")
                expect(page.locator("#records article")).to_have_count(1)
                expect(page.locator("#records")).to_contain_text("novosite.com.br")
                shot("counter")
                page.click("#session .panel-link")
                expect(page.locator("#overview")).to_be_visible()
                # Either service can fail without suppressing the other service's data.
                probe=ctx.new_page()
                def fail(route):
                    route.fulfill(status=503,json={"detail":"indisponível"})
                probe.route("**/api/domains/orders",fail)
                probe.goto(BASE+"/conta/?view=orders")
                expect(probe.locator("#records article")).to_have_count(1)
                expect(probe.locator("#order-warning")).to_contain_text("Lista incompleta")
                if "--shots" in sys.argv:
                    probe.screenshot(path=f".artifacts/journey-{width}-partial.jpg")
                probe.click(".panel-link")
                expect(probe.locator("#order-warning")).to_be_visible()
                probe.unroute("**/api/domains/orders")
                probe.click("#order-warning button")
                expect(probe.locator("#order-warning")).to_be_hidden()
                expect(probe.locator("#recent .recent-item")).to_have_count(2)
                probe.route("**/api/domains/library",fail)
                probe.goto(BASE+"/conta/?view=domains")
                expect(probe.locator("#domains-tab")).to_have_attribute("aria-pressed","true")
                expect(probe.locator("#domain-list")).to_contain_text("novosite.com.br")
                expect(probe.locator("#intro")).to_be_hidden()
                expect(probe.locator("#filter")).to_have_attribute("placeholder","Nome ou pedido")
                if "--shots" in sys.argv:
                    probe.screenshot(path=f".artifacts/journey-{width}-independent.jpg")
                probe.click("#purchased")
                expect(probe.locator("#intro button")).to_be_visible()
                probe.unroute("**/api/domains/library")
                probe.click("#intro button")
                expect(probe.locator("#purchased strong")).to_have_text("1")
                if width==390:
                    probe.set_viewport_size({"width":844,"height":390})
                    probe.click(".profile-toggle")
                    expect(probe.locator("#logout")).to_be_in_viewport(ratio=1)
                    if "--shots" in sys.argv:
                        probe.screenshot(path=".artifacts/journey-390-landscape.jpg")
                    probe.mouse.click(10,10)
                    expect(probe.locator("#profile-links")).to_be_hidden()
                probe.close()
                page.bring_to_front()
                page.locator("#recent button",has_text="Acessar skill").click()
                expect(page.locator(".offer:visible .actions")).to_be_visible()
                page.click("#session .panel-link")
                expect(page.locator("#overview")).to_be_visible()
                page.click("#history")
                expect(page.locator("#records article").first).to_be_in_viewport()
                expect(page.locator("#records > h2")).to_have_text(["Sua ação é necessária","Concluídos"])
                expect(page.locator("#records .usage-guide")).to_have_count(1)
                shot("orders")
                # WhatsApp describes both the quotation skill and manual registration.
                page.fill("#filter","WhatsApp")
                expect(page.locator("#records article")).to_have_count(2)
                for term in ("domínio WhatsApp","registro"):
                    page.fill("#filter",term)
                    expect(page.locator("#records article")).to_have_count(1)
                    expect(page.locator("#records")).to_contain_text("novosite.com.br")
                page.click("#stage-filters [value=stage0]")
                page.click("[data-view=paid]")
                page.reload()
                expect(page.locator("#purchased")).to_have_attribute("aria-pressed","true")
                page.go_back()
                expect(page.locator("#filter")).to_have_value("registro")
                expect(page.locator("#stage-filters [value=stage0]")).to_have_attribute("aria-pressed","true")
                expect(page.locator("#records article")).to_have_count(1)
                shot("back-filter")
                page.click("#clear-orders")
                for term in ("paga","pago","pagas","solicitação","solicitações"):
                    page.fill("#filter",term)
                    expect(page.locator("#records article")).to_have_count(1)
                    expect(page.locator("#records")).to_contain_text("Orçamento Inteligente" if term.startswith("pag") else "novosite.com.br")
                    if term=="paga":shot("paid-search")
                page.fill("#filter","")
                date=re.search(r"\d{2}/\d{2}/\d{4}",page.locator("#records").inner_text()).group()
                page.fill("#filter",date)
                expect(page.locator("#records article").first).to_contain_text(date)
                shot("date")
                page.fill("#filter","")
                page.click("#stage-filters [value=stage2]")
                page.fill("#filter","novosite")
                expect(page.locator("#records article")).to_have_count(0)
                expect(page.locator(".other-stages")).to_be_visible()
                shot("other")
                page.click(".other-stages")
                expect(page.locator("#filter")).to_have_value("novosite")
                expect(page.locator("#records article")).to_have_count(1)
                page.fill("#filter","")
                for key,term,expected in [("stage0","sua ação é necessária","novosite.com.br"),("stage2","concluídos","Orçamento Inteligente")]:
                    chip=page.locator("#stage-filters [value="+key+"]")
                    expect(chip.locator("strong")).to_have_text("1")
                    chip.click()
                    expect(page.locator("#records article")).to_have_count(1)
                    expect(page.locator("#records")).to_contain_text(expected)
                    if key=="stage2":
                        page.reload()
                        expect(chip).to_have_attribute("aria-pressed","true")
                        shot("chip")
                    chip.click()
                    expect(page.locator("#records article")).to_have_count(2)
                    page.fill("#filter",term)
                    expect(page.locator("#records article")).to_have_count(1)
                    expect(page.locator("#records")).to_contain_text(expected)
                    if key=="stage2":shot("search")
                    page.fill("#filter","")
                page.fill("#filter",order[:8])
                expect(page.locator("#records article")).to_have_count(1)
                expect(page.locator("#records")).to_contain_text(order[:8])
                page.fill("#filter","domínio")
                expect(page.locator("#records")).to_contain_text("novosite.com.br")
                expect(page.locator("#order-count")).to_contain_text("1 / 2")
                page.fill("#filter","impossivelxyz")
                expect(page.locator("#order-count")).to_contain_text("0 / 2")
                shot("zero")
                page.click("#clear-orders")
                expect(page.locator("#records article")).to_have_count(2)
                for term in ("R$29,90","29,90","R$ 29,90","29.90","pago","orçamentos","Pagamento aprovado","Pedido "+order,"Pagamento 12345"):
                    page.fill("#filter",term)
                    expect(page.locator("#records article")).to_have_count(1)
                    expect(page.locator("#records")).to_contain_text(order[:8])
                page.fill("#filter","")
                page.fill("#filter","R$29,90")
                shot("price")
                page.fill("#filter","")
                page.select_option("#situation","requested")
                expect(page.locator("#records article")).to_have_count(1)
                page.fill("#filter","novosite")
                page.reload()
                expect(page.locator("#situation")).to_have_value("requested")
                expect(page.locator("#filter")).to_have_value("novosite")
                page.click("#records .order-tools button")
                copied=page.evaluate("window.copied")
                assert len(copied)>8 and copied[:8] in page.inner_text("#records")
                assert copied not in page.inner_text("#records")
                details=page.locator("#records a[href*='dominios/']")
                assert copied in details.get_attribute("href")
                chat=page.locator("#records .continue-chat")
                expect(chat).to_have_text("Continuar no WhatsApp")
                assert "novosite.com.br" in chat.get_attribute("href") and copied in chat.get_attribute("href")
                details.click()
                expect(page.locator(".returned")).to_contain_text("novosite.com.br")
                page.go_back()
                expect(page.locator("#records")).to_be_visible()
                expect(page.locator("#filter")).to_have_value("novosite")
                expect(page.locator("#records article")).to_have_count(1)
                shot("back")
                page.click("#purchased")
                expect(page.locator("#filter")).to_have_value("")
                expect(page.locator(".offer:visible .actions button").first).to_be_in_viewport()
                page.fill("#filter","orçamentos")
                expect(page.locator(".cards article:visible")).to_have_count(1)
                shot("bought")
                page.click("[data-view=domains]")
                expect(page.locator("#domain-list a").first).to_be_visible()
                shot("domains")
                page.click("#purchased")
                check_file(".offer:visible .actions button:first-child","zip")
                page.goto(BASE+"/")
                expect(page.locator("#main-nav .account-link")).to_have_text("Meu painel")
                page.fill("#skills-ia input[type=search]","orçamentos")
                link=page.locator('[data-example=orcamento] .skill-footer a[href*="skill="]')
                expect(link).to_have_text("Acessar minha skill")
                link.scroll_into_view_if_needed()
                shot("owned")
                page.route("**/api/domains/library",lambda r:r.fulfill(status=503,json={"detail":"indisponível"}))
                page.reload()
                expect(link).to_have_text("Verificar minhas compras")
                expect(page.locator(".session-label")).to_have_text("Sessão ativa")
                link.scroll_into_view_if_needed()
                shot("library-offline")
                page.unroute("**/api/domains/library")
                page.reload()
                expect(link).to_have_text("Acessar minha skill")
                link.click()
                expect(page.locator(".selected .offer .actions")).to_be_visible()
                expect(page.locator(".selected .offer .primary")).to_have_count(0)
                expect(page.locator("#purchased")).to_have_attribute("aria-pressed","true")
                page.click(".profile-toggle")
                expect(page.locator("#profile-links")).to_be_visible()
                page.click("#logout")
                expect(page.locator("#auth")).to_be_visible()
                page.goto(BASE+"/?lang=pt-BR")
                if width<500:
                    page.click(".menu-toggle")
                expect(page.locator("#main-nav .account-link")).to_have_text("Minha conta")
                page.click("#main-nav .account-link")
                expect(page.locator("#auth")).to_be_visible()
                expect(page.locator(".catalog")).to_be_hidden()
                expect(page.locator("#connection")).to_be_visible()
                expect(page.locator("#submit")).to_have_text("Entrar no meu painel")
                credentials()
                page.click("#submit")
                expect(page.locator("#recent .recent-item")).to_have_count(2)
                expect(page.locator("#overview")).to_be_visible()
                expect(page.locator(".cards")).to_be_hidden()
                expect(page.locator("#history span")).to_have_text("Meus pedidos")
                expect(page.locator("#session .session-label")).to_have_text("Sessão ativa")
                expect(page.locator("#connection")).to_be_hidden()
                shot("signin")
                page.click("#purchased")
                expect(page.locator("#session .panel-link")).to_be_in_viewport(ratio=1)
                expect(page.locator("#session .session-label")).to_be_in_viewport(ratio=1)
                page.click(".profile-toggle")
                shot("menu")
                page.keyboard.press("Escape")
                page.click("#explore")
                for term,count in [("Claude",16),("ChatGPT",16),("site",5),("orçamento grátis",1)]:
                    page.fill("#filter",term)
                    expect(page.locator(".cards article:visible")).to_have_count(count)
                page.click("[data-view=free]")
                page.fill("#filter","grátis")
                expect(page.locator(".cards article:visible")).to_have_count(16)
                page.click("[data-view=free]")
                page.fill("#filter","edital")
                expect(page.locator(".cards article:visible h2")).to_have_text("Analista de Editais")
                page.fill("#filter","orcamento")
                page.click("[data-view=free]")
                expect(page.locator("#filter")).to_have_value("orcamento")
                expect(page.locator(".cards article:visible")).to_have_count(1)
                expect(page.locator(".panel-heading h1")).to_be_in_viewport(ratio=1)
                assert page.locator(".panel-heading h1").bounding_box()["y"] >= page.locator("#session").evaluate("e=>e.getBoundingClientRect().bottom")
                shot("filter")
                page.click("[data-view=free]")
                expect(page.locator("#filter")).to_have_value("orcamento")
                page.fill("#filter","")
                demo=page.locator('.cards article a[href*="modelo=caneca"]')
                demo.scroll_into_view_if_needed()
                expect(demo).to_be_visible()
                assert demo.bounding_box()["height"]>=44
                shot("explore")
                page.click(".profile-toggle")
                page.click("[data-destination=domains]")
                expect(page.locator("#domain-list")).to_be_visible()
                expect(page.locator("#attention")).to_be_hidden()
                assert "view=domains" in page.url
                page.click("#history")
                assert "view=orders" in page.url
                expect(page.locator("#history span")).to_have_text("Meus pedidos")
                page.go_back()
                expect(page.locator("#domains-tab")).to_have_attribute("aria-pressed","true")
                page.go_forward()
                expect(page.locator("#history")).to_have_attribute("aria-pressed","true")
                link=ctx.new_page()
                link.goto(page.url)
                expect(link.locator("#history")).to_have_attribute("aria-pressed","true")
                link.close()
                page.bring_to_front()
                page.click("#session .panel-link")
                expect(page.locator("#overview")).to_be_visible()
                page.route("**/api/domains/me",lambda r:r.fulfill(status=503,json={"detail":"Indisponível"}))
                page.evaluate("window.dispatchEvent(new Event('focus'))")
                expect(page.locator(".session-warning")).to_be_visible()
                expect(page.locator("#session .session-label")).to_have_text("Sessão não confirmada")
                shot("outage")
                page.unroute("**/api/domains/me")
                page.click(".session-warning button")
                expect(page.locator("#session .session-label")).to_have_text("Sessão ativa")
                page.goto(BASE+"/")
                expect(page.locator(".customer-bar .panel-link")).to_be_visible()
                page.evaluate("scrollTo(0,document.body.scrollHeight/2)")
                page.wait_for_timeout(400)
                expect(page.locator(".customer-bar .panel-link")).to_be_in_viewport(ratio=1)
                shot("home")
                page.click(".customer-bar .panel-link")
                expect(page.locator("#overview")).to_be_visible()
                for path in ("/conta/","/","/dominios/"):
                    page.goto(BASE+path)
                    expect(page.locator(".profile-toggle")).to_be_visible()
                    attempts=[]
                    def fail_once(route):
                        attempts.append(route.request.method)
                        if len(attempts)==1:
                            route.fulfill(status=503,json={"detail":"Indisponível"})
                        else:
                            intercept(route)
                    page.route("**/api/domains/auth/logout",fail_once)
                    page.click(".profile-toggle")
                    page.click(".profile-links button")
                    expect(page.locator(".session-warning")).to_be_visible()
                    page.evaluate("window.dispatchEvent(new Event('focus'))")
                    page.wait_for_timeout(250)
                    expect(page.locator(".session-warning")).to_be_visible()
                    page.click(".session-warning button")
                    expect(page.locator(".customer-bar")).to_be_hidden()
                    assert attempts==["POST","POST"],(path,attempts)
                    page.unroute("**/api/domains/auth/logout")
                    page.goto(BASE+"/conta/")
                    expect(page.locator("#submit")).to_be_visible()
                    if path=="/conta/":shot("retrylogout")
                    credentials()
                    page.click("#submit")
                    expect(page.locator("#overview")).to_be_visible()
                page.route("**/api/domains/library",fail)
                page.goto(BASE+"/conta/?view=domains")
                expect(page.locator("#domain-list")).to_contain_text("novosite.com.br")
                page.unroute("**/api/domains/library")
                ctx.clear_cookies()
                page.evaluate("window.dispatchEvent(new Event('focus'))")
                expect(page.locator("#submit")).to_be_visible()
                expect(page.locator("#session")).to_be_hidden()
                shot("expired")
            else:
                expect(page.locator(".returned")).to_contain_text("Domínio registrado")
                page.click('#my-domains a[href*="/conta/"]')
        if flow!="skill":
            expect(page.locator("#registered")).to_have_text("1")
            expect(page.locator("#domain-list")).to_contain_text(domain)
            expect(page.locator("[data-view=domains]")).to_have_attribute("aria-pressed","true")
            expect(page.locator("#domain-list a").last).to_have_text("Solicitar renovação")
            assert domain in page.locator("#domain-list a").last.get_attribute("href")
            shot("active")
            page.fill("#filter","https://www."+domain+"/contato?origem=teste")
            expect(page.locator("#domain-list")).to_contain_text(domain)
            page.fill("#filter","")
            if flow=="automatic":
                expect(page.locator("#domain-list")).to_contain_text("Conectar ao site")
            else:
                expect(page.locator("#domain-list")).not_to_contain_text("Consulte os dados de conexão no pedido.")
                help_link=page.locator("#domain-list").get_by_role("link",name="Pedir ajuda para conectar")
                expect(help_link).to_be_visible()
                assert domain in help_link.get_attribute("href")
            if flow=="assisted":
                for outage in (True,False):
                    with page.expect_response(BASE+"/api/domains/orders") as response:
                        page.evaluate("window.dispatchEvent(new Event('focus'))")
                    assert response.value.status==(503 if outage else 200)
                    expect(page.locator("#domain-info button" if outage else "#domain-info a:first-child")).to_be_visible()
                shot("recovered")
                page.fill("#filter","naoexiste")
                expect(page.locator("#empty")).to_contain_text("Nenhum domínio")
                expect(page.locator("#skill-help")).to_be_hidden()
                expect(page.locator("#total")).to_contain_text("0 / 1")
                shot("none")
                page.click("#clear-orders")
                expect(page.locator("#domain-list")).to_contain_text(domain)
                expect(page.locator("#filter")).to_have_value("")
            if flow=="assisted":
                store.execute("UPDATE assisted SET expires=? WHERE domain=?",(int(time.time())+5*86400,domain))
                page.goto(BASE+"/dominios/")
                page.fill("#domain-filter",domain)
                page.fill("#domain-query","novopedido.com.br")
                page.click("#search-button")
                page.click("#results .request-help button:not(.lime)")
                expect(page.locator(".request-help .hint")).to_contain_text("Solicitação salva")
                expect(page.locator(".filtered-request")).to_be_visible()
                page.click(".filtered-request button")
                expect(page.locator("#domain-filter")).to_have_value("")
                expect(page.locator(".order-card:visible")).to_have_count(2)
                page.goto(BASE+"/conta/")
                expect(page.locator("#attention>div").first).to_contain_text("Renovação próxima")
                expect(page.locator("#attention>div")).to_have_count(1)
                expect(page.locator("#recent")).to_contain_text("novopedido.com.br")
                expect(page.locator("#recent")).not_to_contain_text(domain)
                shot("priority")
            page.click("#history")
            page.fill("#filter",domain)
            expect(page.locator("#records")).to_contain_text(domain)
            page.click("#records a")
            expect(page.locator(".returned")).to_contain_text(domain)
            page.fill("#domain-filter","www."+domain)
            expect(page.locator(".order-card:visible")).to_have_count(1)
            if flow=="automatic":
                expect(page.locator(".returned details[open] pre")).to_contain_text("ns1.example.org")
            if flow=="assisted":
                page.fill("#domain-query","dominiotrescliente.com")
                page.click("#search-button")
                page.locator(".result-price button").first.click()
                expect(page.locator("#assisted button.lime")).to_be_visible()
                assert "#my-domains" not in page.url and "pedido=" not in page.url
                page.reload()
                expect(page.locator("#my-domains")).to_be_visible()
                expect(page.locator("#domain-query")).to_have_value("dominiotrescliente.com")
                expect(page.locator("#assisted button.lime")).to_be_visible()
                expect(page.locator(".returned")).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        assert not errors,errors
        print(width,flow,"OK",flush=True)
        ctx.close()


if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="chrome")
        for width in (1366,390,320):
            scenarios=[(flow,"approved") for flow in ("skill","assisted","automatic","br")]
            scenarios.extend(("skill",state) for state in ("reset","switch","pending"))
            if width!=320:
                scenarios.extend(("skill",state) for state in ("rejected","abandoned"))
            for flow,scenario in scenarios:
                with tempfile.TemporaryDirectory() as folder, patch("main.send_account_mail") as mail:
                    tmp=Path(folder)
                    library.ROOT=tmp
                    (tmp/SLUG).mkdir()
                    (tmp/SLUG/"SKILL.md").write_text("---\nname: "+SLUG+"\n---\nFree")
                    (tmp/SLUG/"completa.md").write_text("Premium")
                    visit(browser,width,flow,tmp,mail,scenario)
        browser.close()
