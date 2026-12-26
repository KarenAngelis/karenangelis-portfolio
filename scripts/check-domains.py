"""Run with Python Playwright and Chrome. No live accounts or registrar requests."""
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

WEB = Path(__file__).resolve().parents[1] / "web"


class StaticSite(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB), **kwargs)

    def log_message(self, *args):
        pass


def check(browser, url, width):
    page = browser.new_page(viewport={"width": width, "height": 800}, is_mobile=width < 500)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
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
            offer = dict(domain="exemplo.com", available=True, annual_cents=100,
                         renewal_cents=100, quote_expires=time.time() + 2)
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
    query.fill("https://www.exemplo.com:8080/oferta@loja?x=1")
    page.locator("#search-button").click()
    expect(query).to_have_value("exemplo.com")
    expect(page.locator(".result-price")).to_be_visible()
    query.fill("https://blog.exemplo.com/oferta")
    page.locator("#search-button").click()
    page.get_by_role("button", name="Buscar exemplo.com").click()
    with page.expect_request("**/search?*alternatives=true"):
        page.get_by_text("Buscar nomes parecidos").click()
    page.locator(".result-price button").click()
    expect(page.locator("#assisted a")).to_be_focused()
    pending.pop().fulfill(json=dict(incomplete=True, suggestions=[
        dict(domain="meuexemplo.com", available=True, annual_cents=100,
             renewal_cents=100, quote_expires=time.time()+2)
    ]))
    expect(page.locator("#results")).to_contain_text("Resultado parcial")
    expect(page.locator("#assisted a")).to_be_focused()
    expect(page.locator("#summary")).to_be_visible()
    expect(page.get_by_text("Verificar de novo")).to_have_count(2)
    expect(page.locator("#summary")).to_be_hidden()
    expect(page.locator("#results")).not_to_contain_text("10 minutos")
    assert not errors, errors
    page.close()
    print(width, "OK")


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), StaticSite) as server, sync_playwright() as playwright:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = playwright.chromium.launch(channel="chrome")
        try:
            for width in (320, 390, 1366):
                check(browser, f"http://127.0.0.1:{server.server_port}/dominios/", width)
        finally:
            browser.close()
            server.shutdown()
