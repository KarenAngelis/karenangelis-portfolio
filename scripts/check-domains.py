"""Run with Python Playwright and Chrome. No live accounts or registrar requests."""
import threading
import time
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

WEB = Path(__file__).resolve().parents[1] / "web"


class TestServer(ThreadingHTTPServer):
    request_queue_size = 128


class StaticSite(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB), **kwargs)

    def log_message(self, *args):
        pass


def check(browser, url, width):
    page = browser.new_page(viewport={"width": width, "height": 800}, is_mobile=width < 500)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    quoted_price = 100
    page.clock.install()
    lifetime = 60
    offline = True
    pending = []
    order = dict(id="x", domain="example.org", amount=100, renewal=100,
                 status="active", nameservers=["ns.example.org"])

    def respond(route):
        endpoint = route.request.url.split("?")[0].split("/")[-1]
        if endpoint == "config":
            if offline:
                return route.abort()
            return route.fulfill(json=dict(search_ready=True, sales_ready=False,
                                           tlds=["com", "net", "org"], email_ready=True))
        if endpoint == "me":
            return route.fulfill(status=401, json={})
        if endpoint == "login":
            return route.fulfill(json=dict(email="longname" * 7 + "@example.org"))
        if endpoint == "email" or "alternatives=true" in route.request.url:
            pending.append(route)
            return
        if endpoint == "orders":
            return route.fulfill(json=dict(orders=[order]))
        if endpoint == "search":
            assert route.request.url.endswith("?q=exemplo.com"), route.request.url
            offer = dict(domain="exemplo.com", available=True, annual_cents=quoted_price,
                         renewal_cents=100, quote_expires=time.time() + lifetime)
            return route.fulfill(json=dict(results=[offer], sales_ready=False))
        route.abort()

    page.route("https://**/*", lambda route: route.abort())
    page.route("**/api/domains/**", respond)
    page.goto(url)
    expect(page.locator("#store-help")).to_be_visible()
    offline = False
    page.locator("#retry-store").click()
    page.locator("#account-button").click()
    page.locator("#auth-form input[name=email]").fill("test@example.org")
    with page.expect_request("**/auth/email?kind=reset"):
        page.locator("#forgot-password").dblclick()
    expect(page.locator("#forgot-password")).to_be_disabled()
    page.locator("#close-auth").click()
    assert len(pending) == 1
    pending.pop().fulfill(json=dict(message="Resposta anterior"))
    page.locator("#account-button").click()
    expect(page.locator("#forgot-password")).to_be_enabled()
    expect(page.locator("#auth-status")).to_be_empty()
    page.locator("#auth-form input[name=password]").fill("teste-de-fluxo")
    page.locator("button[value=login]").click()
    expect(page.locator("#account-email")).to_be_in_viewport()
    assert page.evaluate("document.documentElement.scrollWidth") <= width
    page.locator("#orders-list summary").click()
    order["note"] = "Dados atualizados"
    page.locator("#refresh-orders").click()
    expect(page.get_by_text(order["note"])).to_be_visible()
    expect(page.locator("#orders-list pre")).to_be_visible()

    query = page.locator("#domain-query")
    query.fill("minha_loja.com")
    query.press("Enter")
    expect(page.locator("#domain-error")).to_be_in_viewport(ratio=1)
    expect(query).to_have_attribute("aria-invalid","true")
    query.fill("https://www.exemplo.com:8080/oferta@loja?x=1")
    expect(page.locator("#domain-error")).to_be_empty()
    page.locator("#search-button").click()
    expect(query).to_have_value("exemplo.com")
    expect(page.locator(".result-price")).to_be_visible()
    query.fill("https://blog.exemplo.com/oferta")
    page.locator("#search-button").click()
    page.get_by_role("button", name="Buscar exemplo.com").click()
    with page.expect_request("**/search?*alternatives=true"):
        page.get_by_text("Buscar nomes parecidos").click()
    page.locator(".result-price button").click()
    expect(page.locator("#assisted button.lime")).to_be_focused()
    pending.pop().fulfill(json=dict(incomplete=True, suggestions=[
        dict(domain="meuexemplo.com", available=True, annual_cents=100,
             renewal_cents=100, quote_expires=time.time()+lifetime)
    ]))
    expect(page.locator("#results")).to_contain_text("Resultado parcial")
    expect(page.locator("#assisted button.lime")).to_be_focused()
    expect(page.locator("#summary")).to_be_visible()
    # Let both quotes expire only after checking the live selection and its focus.
    page.clock.fast_forward((lifetime+1)*1000)
    expect(page.get_by_text("Verificar de novo")).to_have_count(2)
    expect(page.locator("#summary")).to_be_hidden()
    expect(page.locator("#results")).not_to_contain_text("10 minutos")
    page.clock.set_system_time(datetime.now(timezone.utc))
    lifetime=120
    page.fill("#domain-query","exemplo.com")
    page.click("#search-button")
    page.click(".result-price button")
    page.reload()
    expect(page.locator("#summary")).to_be_visible()
    expect(page.locator("#chosen-domain")).to_have_text("exemplo.com")
    for title in (".result-name","#chosen-domain"):
        suffix=page.locator(title+" wbr + span").first
        expect(suffix).to_have_text(".com")
        assert suffix.evaluate("e=>getComputedStyle(e).whiteSpace==='nowrap'")
    expect(page.locator("#assisted button.lime")).to_be_visible()
    page.screenshot(path=f".artifacts/domain-reload-{width}.jpg")
    quoted_price=170
    page.reload()
    expect(page.locator("#results")).to_contain_text("O preço mudou")
    expect(page.locator("#summary")).to_be_hidden()
    expect(page.locator(".result-price button")).to_be_enabled()
    expect(page.locator("#results")).to_contain_text("1,70")
    assert not errors, errors
    page.close()
    print(width, "OK")


def check_tabs(browser, url):
    context = browser.new_context()
    active = "first@example.org"
    pending = []

    def respond(route):
        nonlocal active
        endpoint = route.request.url.split("?")[0].split("/")[-1]
        if endpoint == "config":
            return route.fulfill(json=dict(search_ready=True, sales_ready=True,
                                           tlds=["com"], email_ready=True))
        if endpoint == "login":
            active = "second@example.org"
        if not active:
            return route.fulfill(status=401, json={})
        if endpoint in ("me", "login"):
            return route.fulfill(json=dict(email=active))
        if endpoint == "search":
            return route.fulfill(json=dict(sales_ready=True, results=[
                dict(domain="exemplo.com", available=True, annual_cents=100, renewal_cents=100,
                     quote_id="x"*24, quote_expires=time.time()+600)]))
        if endpoint == "checkout":
            pending.append(route)
            return
        if endpoint == "logout":
            active = None
            return route.fulfill(json={})
        if endpoint == "orders":
            return route.fulfill(json=dict(orders=[]))
        route.abort()

    context.route("https://**/*", lambda route: route.abort())
    context.route("**/api/domains/**", respond)
    first, second = context.new_page(), context.new_page()
    for page in (first, second):
        page.goto(url)
        expect(page.locator("#account-email")).to_have_text(active)
    first.locator("#domain-query").fill("exemplo.com")
    first.locator("#search-button").click()
    first.locator(".result-price button").click()
    form = first.locator("#registrant-form")
    for field, value in dict(name="Nome de Teste", document="11111111111", address="Rua Exemplo 123",
                             city="Curitiba", zipcode="80000-000", phone="47999999999").items():
        form.locator(f"[name={field}]").fill(value)
    form.locator("[name=state]").select_option("PR")
    form.locator("[name=accepted_terms]").check()
    with first.expect_request("**/api/domains/checkout"):
        first.locator("#checkout-button").click()
    assert pending[0].request.headers["x-account-email"] == "first%40example.org"
    second.locator("#logout").click()
    expect(second.locator("#my-domains")).to_be_hidden()
    expect(first.locator("#my-domains")).to_be_hidden(timeout=3000)
    second.locator("#account-button").click()
    second.locator("#auth-form input[name=email]").fill("second@example.org")
    second.locator("#auth-form input[name=password]").fill("teste-de-fluxo")
    second.locator("button[value=login]").click()
    expect(first.locator("#account-email")).to_have_text("second@example.org")
    pending.pop().fulfill(json=dict(checkout_url="https://sandbox.mercadopago.com.br/test"))
    expect(first.locator("#session-notice")).to_be_visible()
    expect(first.locator("#domain-query")).to_be_enabled()
    expect(form.locator("[name=name]")).to_have_value("")
    expect(form.locator("[name=accepted_terms]")).not_to_be_checked()
    expect(first).to_have_url(url)
    context.close()
    print("tabs OK")


if __name__ == "__main__":
    with TestServer(("127.0.0.1", 0), StaticSite) as server, sync_playwright() as playwright:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = playwright.chromium.launch(channel="chrome")
        try:
            check_tabs(browser, f"http://127.0.0.1:{server.server_port}/dominios/")
            for width in (320, 390, 1366):
                check(browser, f"http://127.0.0.1:{server.server_port}/dominios/", width)
        finally:
            browser.close()
            server.shutdown()
