"""Browser regressions using Chrome, Python Playwright and a temporary local server."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import threading

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"


class TestServer(ThreadingHTTPServer):
    # Chromium opens multiple connections at once for the page and its modules.
    request_queue_size = 128


class StaticSite(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB), **kwargs)

    def log_message(self, *args):
        pass


def catalog(page, base):
    page.goto(base)
    search = page.locator("#skills-ia input[type=search]")
    categories = page.locator("#categories")
    categories.locator('button[value="Sites"]').click()
    sites = page.locator("article[data-example]:visible")
    count = sites.count()
    assert count > 0
    for language in ("en-US", "it-IT", "pt-PT", "pt-BR"):
        page.locator(f'[data-locale="{language}"]').click()
        expect(page.locator("html")).to_have_attribute("lang", language)
        expect(sites).to_have_count(count)
    expect(page.locator("#catalog-clear")).to_be_visible()
    page.locator("#catalog-clear").click()
    expect(search).to_be_focused()
    search.fill("orcamento")
    expect(page.locator("article[data-example=orcamento]")).to_be_visible()
    example = page.locator("article[data-example=orcamento] .skill-footer button")
    example.focus()
    page.keyboard.press("Enter")
    expect(page.locator("#demo-close")).to_be_focused()
    page.keyboard.press("Escape")
    expect(example).to_be_focused()
    page.locator("#catalog-clear").click()
    expect(search).to_have_value("")
    page.locator("#catalog-pages button").last.click()
    first = page.locator("article[data-example]:visible").first.get_attribute("data-example")
    page.locator("article[data-example]:visible .skill-footer a:not(.edit-link)").first.click()
    page.wait_for_url("**/conta/**")
    page.go_back()
    expect(page.locator(f'article[data-example="{first}"]')).to_be_visible()
    page.set_viewport_size({"width": 390, "height": 844})
    expect(page.locator(f'article[data-example="{first}"]')).to_be_visible()
    page.locator("#catalog-pages button").first.click()
    page.locator("#catalog-pages button").first.click()
    seen = set()
    while True:
        for card in page.locator("article[data-example]:visible").all():
            key = card.get_attribute("data-example")
            card.locator(".skill-footer button").first.click()
            expect(page.locator("#skill-demo")).to_be_visible()
            expect(page.locator("#" + key)).to_be_visible()
            assert page.locator("#demo-account").get_attribute("href").endswith(
                card.locator(".skill-footer a:not(.edit-link)").get_attribute("href"))
            page.locator("#demo-close").click()
            seen.add(key)
        more = page.locator("#catalog-pages button").last
        if more.is_disabled():
            break
        more.click()
    assert len(seen) == page.locator("article[data-example]").count()
    print("catalog", len(seen))


def recovery(browser, base, width):
    page = browser.new_page(viewport={"width": width, "height": 820}, is_mobile=width<500,
                            has_touch=width<500, reduced_motion="reduce")
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://**/*", lambda route: route.abort())
    page.route("**/data/translations.json", lambda route: route.abort())
    page.route("**/api/domains/prices", lambda route: route.abort())
    page.goto(base)
    page.fill("#skills-ia input[type=search]", "Orçamento")
    price = page.locator("article[data-example=orcamento] .skill-pricing a")
    expect(price).to_be_visible()
    assert "skill=orcamento-inteligente" in price.get_attribute("href")
    news(page,base)
    page.goto(base+"demos/curriculo/")
    expect(page.locator("#skills details").first).to_be_attached()
    page.route("**/data/profile.json", lambda route: route.abort())
    page.route("**/api/profile", lambda route: route.abort())
    page.reload()
    expect(page.locator("#source button")).to_be_visible()
    page.goto(base+"laboratorio/")
    expect(page.locator("#skill-count button")).to_be_visible()
    expect(page.locator("#skill-search")).to_be_disabled()
    page.unroute("**/data/profile.json")
    page.click("#skill-count button")
    for term in ("automacao","automação","seguranca","relatorios"):
        page.fill("#skill-search",term)
        expect(page.locator("#skill-catalog details").first).to_be_visible()
    task=page.locator('[data-task="interface"]')
    task.tap() if width<500 else task.click()
    expect(page.locator('[data-stage="1"] [data-task="interface"]')).to_be_visible()
    task.press("Enter")
    expect(page.locator('[data-stage="2"] [data-task="interface"]')).to_be_visible()
    task.press("Space")
    expect(page.locator('[data-stage="0"] [data-task="interface"]')).to_be_visible()
    page.click('[data-locale="en-US"]')
    expect(page.get_by_text("Tradução indisponível. Tente novamente.",exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.unroute("**/data/translations.json")
    page.click('[data-locale="en-US"]')
    expect(page.locator("html")).to_have_attribute("lang","en-US")
    assert not errors,errors
    page.context.close()
    print("recovery",width,"OK")


def access_feedback(browser,base):
    for width,height in ((320,568),(360,640),(390,844),(1366,768)):
        page=browser.new_page(viewport={"width":width,"height":height},is_mobile=width<500,has_touch=width<500)
        page.route("**/api/domains/config",lambda r:r.fulfill(json={"email_ready":True}))
        page.route("**/api/domains/me",lambda r:r.fulfill(status=401,json={}))
        page.route("**/api/domains/prices",lambda r:r.fulfill(json={"orcamento-inteligente":2990}))
        page.route("**/api/domains/auth/login",lambda r:r.fulfill(status=401,json={"detail":"Confira e-mail e senha."}))
        page.goto(base+"conta/?skill=orcamento-inteligente")
        expect(page.locator("#chosen")).to_contain_text("29,90")
        expect(page.locator("[data-mode=register]")).to_be_in_viewport(ratio=1)
        page.fill("#mail input","visitante@example.org")
        page.fill("#pass input","senha-errada-de-teste")
        page.evaluate("window.scrollTo(0,document.body.scrollHeight)")
        page.click("#submit")
        expect(page.locator("#status")).to_contain_text("Confira e-mail e senha.")
        expect(page.locator("#status")).to_be_in_viewport(ratio=1)
        expect(page.locator("#pass input")).to_have_attribute("aria-errormessage","status")
        page.click("[data-mode=register]")
        expect(page.locator("#status")).to_be_empty()
        expect(page.locator("#mail input")).to_have_value("visitante@example.org")
        expect(page.locator("#pass input")).to_have_value("")
        expect(page.locator("#chosen")).to_contain_text("29,90")
        page.close()
        print("access",width,"OK")


def email_hint(browser,base):
    """Only a confirmed, recent, unambiguous address may prefill another tab."""
    for width in (390,1366):
        ctx=browser.new_context(viewport={"width":width,"height":820},is_mobile=width<500,has_touch=width<500)
        ctx.route("**/api/domains/config",lambda r:r.fulfill(json=dict(search_ready=True,sales_ready=False,email_ready=True,tlds=["com"])))
        ctx.route("**/api/domains/me",lambda r:r.fulfill(status=401,json={}))
        ctx.route("**/api/domains/auth/register",lambda r:r.fulfill(json={"message":"Confira seu e-mail"}))
        ctx.route("**/api/domains/auth/verify",lambda r:r.fulfill(json={"message":"E-mail confirmado."}))
        page=ctx.new_page()
        page.goto(base+"conta/")
        page.click("[data-mode=register]")
        page.fill("#mail input","novo@example.org")
        page.fill("#pass input","teste-somente-local")
        page.click("#submit")
        expect(page.locator("#status")).to_contain_text("Confira seu e-mail")
        tab=ctx.new_page()
        tab.goto(base+"conta/#verify=teste")
        expect(tab.locator("#mail input")).to_have_value("novo@example.org")
        expect(tab.locator("#pass input")).to_have_value("")
        assert "novo" not in tab.url
        tab.evaluate("localStorage.setItem('ka-confirm-email',JSON.stringify({email:'antigo@example.org',until:1}))")
        tab.goto(base+"conta/?lang=pt-BR#verify=expirado")
        expect(tab.locator("#status")).to_contain_text("confirmado")
        expect(tab.locator("#mail input")).to_have_value("")
        ctx.close()
        print("email hint",width,"OK")


def google_layout(browser,base):
    for width in (320,390,1366):
        for path,slot,submit in (("conta","#google","#submit"),("dominios","#google-button","#auth-form [type=submit]")):
            page=browser.new_page(viewport={"width":width,"height":820},is_mobile=width<500,has_touch=width<500)
            page.set_default_timeout(8000)
            page.route("**/api/domains/config",lambda r:r.fulfill(json=dict(search_ready=True,sales_ready=False,email_ready=True,google_client_id="demo",tlds=["com"])))
            page.route("**/api/domains/me",lambda r:r.fulfill(status=401,json={}))
            page.route("**/api/domains/auth/google/nonce",lambda r:r.fulfill(json={"nonce":"test"}))
            pending=[]
            page.route("https://accounts.google.com/gsi/client",lambda r:pending.append(r))
            page.goto(base+path+"/?lang=pt-BR",wait_until="domcontentloaded")
            if path=="dominios":
                page.click("#account-button")
            page.wait_for_selector(submit)
            def request():
                for _ in range(100):
                    if pending:
                        return pending.pop()
                    page.wait_for_timeout(50)
                raise AssertionError("Google request missing")
            first=request()
            page.wait_for_timeout(400)
            def position():
                return page.locator(submit).bounding_box()["y"]
            y=position()
            first.abort()
            retry=page.locator(slot+" button")
            expect(retry).to_have_text("Tentar Google novamente")
            assert abs(position()-y)<1,(width,path,y,position())
            retry.click()
            request().fulfill(content_type="text/javascript",body="window.google={accounts:{id:{initialize(){},renderButton(target){const b=document.createElement('button');b.textContent='Google';target.append(b)}}}};")
            expect(retry).to_have_text("Google")
            assert abs(position()-y)<1,(width,path,y,position())
            print("Google",width,path,"OK")
            page.close()


def account_recovery(browser, base):
    """An outdated dependency or failed API must never strand the login page."""
    for width in (390,1366):
        page=browser.new_page(viewport={"width":width,"height":820},is_mobile=width<500,has_touch=width<500)
        page.set_default_timeout(8000)
        target=base+"conta/?lang=pt-BR"
        page.route("**/api/domains/config",lambda r:r.abort())
        page.route("**/api/domains/me",lambda r:r.fulfill(status=401,json={}))
        page.route("**/conta/states.js",lambda r:r.fulfill(content_type="text/javascript",body="export const old=true;"))
        page.route("**/conta/orders.js*",lambda r:r.abort())
        page.goto(target)
        expect(page.locator("#restart")).to_have_text("Tentar novamente",timeout=4500)
        expect(page.locator("#auth")).to_be_hidden()
        page.unroute("**/conta/orders.js*")
        page.click("#restart")
        expect(page.locator("#connection")).to_be_visible()
        expect(page.locator("#submit")).to_have_text("Entrar no meu painel")
        expect(page.locator("#session-check")).to_be_hidden()
        page.route("**/api/domains/me",lambda r:r.fulfill(json={"email":"visitante@example.org"}))
        page.route("**/api/domains/library",lambda r:r.fulfill(json={}))
        page.route("**/api/domains/orders",lambda r:r.fulfill(json={"orders":[]}))
        page.reload()
        expect(page.locator("#session .session-label")).to_be_visible()
        expect(page.locator("#overview")).to_be_visible()
        expect(page.locator("#access")).to_be_hidden()
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        page.context.close()
        print("session recovery",width,"OK")


def sessions(context, base):
    account, domains = context.new_page(), context.new_page()
    active = True
    unavailable = True

    def respond(route):
        nonlocal active
        key = route.request.url.split("/")[-1]
        if key == "config":
            return route.fulfill(json=dict(search_ready=True, sales_ready=False,
                                           email_ready=True, tlds=["com"]))
        if key == "me" and active:
            if unavailable:
                return route.abort()
            return route.fulfill(json=dict(email="test@example.org"))
        if key == "logout":
            active = False
            return route.fulfill(json={})
        if key == "orders":
            return route.fulfill(json=dict(orders=[]))
        if key == "library":
            assert route.request.headers["x-account-email"] == "test%40example.org"
            return route.fulfill(json={})
        return route.fulfill(status=401, json={})

    context.route("**/api/domains/**", respond)
    account.goto(base + "conta/?skill=caneca-3d")
    expect(account.locator("#status button")).to_be_visible()
    unavailable = False
    account.locator("#status button").click()
    expect(account.locator(".selected")).to_have_attribute("data-slug", "caneca-3d")
    domains.goto(base + "dominios/")
    domains.locator("#logout").click()
    expect(account.locator("#submit")).to_be_visible()
    expect(account.locator("#session")).to_be_hidden()
    expect(account.locator(".actions")).to_have_count(0)
    print("sessions OK")


def news(page, base):
    calls = []

    def respond(route):
        calls.append(route.request.url)
        if len(calls) == 1:
            return route.abort()
        route.fulfill(json=dict(items=[dict(title="Teste", publisher="Exemplo")]))

    page.route("**/api/news?*", respond)
    page.goto(base + "demos/trends/")
    page.fill("#topic", "Python")
    page.click("#load")
    page.click("#retry-search")
    expect(page.locator(".result-card")).to_contain_text("Teste")
    expect(page.locator("#retry-search")).to_be_hidden()
    assert len(calls) == 2 and calls[0] == calls[1]
    print("news OK")


def dashboard(page, base):
    pending = []
    requests = []

    def respond(route):
        days = int(route.request.url.split("=")[-1])
        requests.append(days)
        if days == 30:
            pending.append(route)
            return
        if days == 90 and requests.count(90) == 1:
            return route.abort()
        totals = dict(views=days, visitors=1, clicks=0)
        route.fulfill(json=dict(totals=totals, daily=[dict(day="2026-01-01", **totals)],
                                clicks=[], pages=[], referrers=[], languages=[], devices=[]))

    page.route("**/api/stats/summary?*", respond)
    with page.expect_request("**/api/stats/summary?days=30"):
        page.goto(base + "painel/")
    page.select_option("#panel-days", "7")
    expect(page.locator("#total-views")).to_have_text("7")
    pending.pop().abort()
    page.set_viewport_size({"width": 390, "height": 800})
    page.wait_for_timeout(450)
    expect(page.locator("#panel-error")).to_be_hidden()
    assert requests == [30, 7], requests
    page.select_option("#panel-days", "90")
    expect(page.locator("#panel-retry")).to_be_visible()
    expect(page.locator("#panel-data")).to_be_hidden()
    page.locator("#panel-retry").click()
    expect(page.locator("#total-views")).to_have_text("90")
    print("dashboard OK")


def offline(browser, base):
    context = browser.new_context()
    page = context.new_page()
    page.goto(base + "app/?version=kotlin", wait_until="domcontentloaded")
    page.wait_for_function("!document.querySelector('#splash')", timeout=45000)
    page.wait_for_function("""async () => {
        const keys = await (await caches.open('resume-app-v2')).keys();
        return keys.filter(r => r.url.endsWith('.wasm')).length >= 2;
    }""")
    context.set_offline(True)
    page.reload(wait_until="domcontentloaded")
    page.wait_for_function("document.querySelector('#app-root')?.shadowRoot?.querySelector('canvas')")
    context.close()
    print("offline OK")


if __name__ == "__main__":
    with TestServer(("127.0.0.1", 0), StaticSite) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(channel="chrome", args=["--enable-unsafe-swiftshader"])
        url = f"http://127.0.0.1:{server.server_port}/"
        try:
            context = browser.new_context(reduced_motion="reduce")
            context.set_default_timeout(7000)
            context.route("https://**/*", lambda route: route.abort())
            catalog(context.new_page(), url)
            news(context.new_page(), url)
            dashboard(context.new_page(), url)
            sessions(context, url)
            account_recovery(browser,url)
            google_layout(browser,url)
            access_feedback(browser,url)
            email_hint(browser,url)
            for width in (320,390,1366):
                recovery(browser,url,width)
            offline(browser, url)
        finally:
            browser.close()
            server.shutdown()
