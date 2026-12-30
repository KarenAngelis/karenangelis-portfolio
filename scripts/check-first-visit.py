"""Read-only first visit checks. Run from repo root with Chrome and Playwright."""
import sys
import re
import time
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import expect, sync_playwright

LIVE = "--live" in sys.argv
BASE = "https://karenangelis.com" if LIVE else "https://portfolio.test"
ROOT = Path("web").resolve()


def serve(route):
    req = route.request
    url = urlsplit(req.url)
    if "/api/stats/" in url.path:
        return route.fulfill(json={})
    if req.method != "GET" or not req.url.startswith(BASE + "/"):
        return route.abort()
    if LIVE:
        return route.continue_()
    if url.path == "/api/domains/prices":
        return route.fulfill(json={"orcamento-inteligente": 2990, "analista-de-editais": 5990})
    if url.path == "/api/domains/config":
        return route.fulfill(json={"tlds": ["com", "org", "net"], "search_ready": True,
                                   "sales_ready": False, "email_ready": True})
    if url.path.startswith("/api/"):
        return route.fulfill(status=401, json={"detail": "Login"})
    path = (ROOT / url.path.lstrip("/")).resolve()
    if path.is_dir():
        path /= "index.html"
    if not path.is_relative_to(ROOT) or not path.is_file():
        return route.fulfill(status=404)
    route.fulfill(path=path)


def check(browser, w):
    context = browser.new_context(viewport={"width": w, "height": 844}, is_mobile=w < 500,
                                  has_touch=w < 500, reduced_motion="reduce", service_workers="block")
    context.add_init_script("""Object.defineProperty(navigator,'clipboard',{value:{
        writeText:async text=>{if(window.blockClipboard)throw new Error('Denied');window.copiedQuote=text;}
    }})""")
    context.route("**/*", serve)
    p = context.new_page()
    previews = set()
    p.on("request", lambda request: previews.add(urlsplit(request.url).path)
         if urlsplit(request.url).path.endswith(("cabana.webp", "sola.webp", "pulso.webp")) else None)
    errors = []
    p.on("pageerror", lambda exc: errors.append(str(exc)))
    p.set_default_timeout(12000)
    def width():
        p.evaluate("document.fonts.ready")
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"), (w,p.url)
    def language(code):
        if w <= 1100:
            p.select_option(".language-short select",code)
        else:
            p.click(f'[data-locale="{code}"]')
        expect(p.locator("html")).to_have_attribute("lang", code)
    p.goto(BASE+"/")
    expect(p.locator(".catalog-tools")).to_be_visible()
    width()
    assert p.locator("#toggle-filters").is_visible()==(w<=780)
    print(w, "nav",p.locator("header.nav").bounding_box()["height"],flush=True)
    if w not in (320,390,1366):
        language("it-IT")
        width()
        context.close()
        return
    if "--shots" in sys.argv:
        p.screenshot(path=f".artifacts/ux-home-{w}.jpg")
    p.click('.studio-actions a[href="#skills-ia"]')
    q=p.locator("#skills-ia input[type=search]")
    summary=p.locator("#catalog-result")
    cards=p.locator(".catalog-grid article:visible")
    assert [cards.nth(i).get_attribute("data-example") for i in range(2)]==["orcamento","edital"]
    expect(cards.first.locator(".skill-footer button")).to_be_in_viewport()
    if w==320:
        buy=cards.first.locator('.skill-footer a').bounding_box()
        assert buy["y"]+buy["height"]<=640, buy
    print(w,"first action",cards.first.locator(".skill-footer button").bounding_box(),flush=True)
    assert not previews, previews
    if "--shots" in sys.argv:
        p.screenshot(path=f".artifacts/sale-catalog-{w}.jpg")
    for term in ("orçamento","orçamentos","orcamentos"):
        q.fill(term)
        expect(cards).to_have_count(1)
        expect(cards.first).to_have_attribute("data-example","orcamento")
    for term in ("paga","comprar","premium"):
        q.fill(term)
        expect(cards).to_have_count(2)
    q.fill("semresultados")
    expect(p.locator("#show-upgrades")).to_have_text("Ver todas as versões pagas")
    p.click("#show-upgrades")
    expect(cards).to_have_count(2)
    p.click("#catalog-clear")
    for term in ("gratis","grátis","gratuita","gratuito"):
        q.fill(term)
        expect(summary).to_contain_text("16 skills")
    if w<=780:
        p.click("#toggle-filters")
    p.select_option("#edition","free")
    expect(summary).to_contain_text("16 skills")
    q.fill("orçamento")
    expect(cards).to_have_count(1)
    expect(cards.locator(".skill-footer a")).to_have_text("Acessar Essencial grátis")
    assert parse_qs(urlsplit(cards.locator(".skill-footer a").get_attribute("href")).query)["view"] == ["free"]
    setup=cards.locator(".setup-offer")
    expect(setup).to_contain_text("R$ 149")
    setup_url=setup.locator("a").get_attribute("href")
    message=parse_qs(urlsplit(setup_url).query)["text"][0]
    assert "Orçamento Inteligente" in message and "R$ 149" in message
    q.fill("")
    category=p.locator('#categories button[value="Licitações"]')
    category.click()
    q.fill("editais")
    expect(cards).to_have_count(1)
    expect(cards.locator(".skill-footer a")).to_have_text("Acessar Essencial grátis")
    expect(p.locator("#show-upgrades")).to_be_hidden()
    p.select_option("#edition","plus")
    expect(cards.locator(".skill-footer a")).to_have_text("Comprar versão completa")
    expect(q).to_have_value("editais")
    expect(category).to_have_attribute("aria-pressed","true")
    expect(p.locator("#edition")).to_have_value("plus")
    expect(cards).to_have_count(1)
    expect(cards.first).to_have_attribute("data-example","edital")
    if "--shots" in sys.argv:
        p.screenshot(path=f".artifacts/edital-filter-{w}.jpg")
    p.click("#catalog-clear")
    p.select_option("#edition","plus")
    expect(cards).to_have_count(2)
    for i,price in enumerate(["29,90","59,90"]):
        card=cards.nth(i)
        expect(card.locator("[data-price]")).to_contain_text(price)
        card.locator("summary").click()
        expect(card.locator(".compare p").last).to_be_visible()
        card.locator(".skill-footer button").click()
        expect(p.locator("#skill-demo")).to_be_visible()
        if i==0:
            demo_offer=p.locator("#orcamento .setup-offer")
            expect(demo_offer).to_be_visible()
            expect(demo_offer).to_contain_text("R$ 149")
            expect(demo_offer.locator("a")).to_have_attribute("href",setup_url)
            price=p.locator("#orcamento [name=price]")
            for value,total in [("1.250,00","2.500,00"),("R$ 350,00","700,00"),("350.50","701,00"),
                                ("1.000","2.000,00"),("0,01","0,02")]:
                price.fill(value)
                expect(p.locator("#demo-total")).to_contain_text(total)
                expect(p.locator("#demo-total")).to_be_in_viewport(ratio=1)
            for value in ("-25","1,234","0","5,1234","1.5.2","1.000.000,00"):
                price.fill(value)
                expect(p.locator("#price-error")).not_to_be_empty()
                expect(p.locator("#demo-total")).to_be_empty()
            price.fill("R$ 1.250,00")
            p.fill("#orcamento [name=quantity]","100")
            expect(p.locator("#quantity-error")).not_to_be_empty()
            expect(p.locator("#price-error")).to_be_empty()
            p.fill("#orcamento [name=quantity]","2")
            expect(p.locator("#demo-total")).to_contain_text("2.500,00")
            copy=p.locator("#copy-quote")
            copy.click()
            expect(p.locator("#copy-quote-status")).to_contain_text("Mensagem copiada")
            assert p.evaluate("window.copiedQuote")==p.locator("#demo-message").inner_text()
            p.evaluate("window.blockClipboard=true")
            copy.click()
            expect(p.locator("#copy-quote-fallback")).to_be_focused()
            expect(p.locator("#copy-quote-fallback")).to_have_value(p.locator("#demo-message").inner_text())
            p.evaluate("window.blockClipboard=false")
            price.fill("0")
            expect(copy).to_be_disabled()
            expect(p.locator("#copy-quote-fallback")).to_be_hidden()
            price.fill("350,00")
            p.click("#quote-preview summary")
            expect(p.locator("#preview-current")).to_have_text("30%")
            expect(p.locator("#preview-floor")).to_contain_text("857,15")
            expect(p.locator("#preview-adjustment")).to_contain_text("142,85")
            p.fill("#orcamento [name=preview_price]","800")
            expect(p.locator("#preview-adjustment-label")).to_have_text("Reajuste mínimo")
            expect(p.locator("#preview-adjustment")).to_contain_text("57,15")
            p.fill("#orcamento [name=preview_rate]","80")
            expect(p.locator("#preview-error")).to_contain_text("menor que 100%")
            expect(p.locator("#preview-result")).to_be_hidden()
            p.fill("#orcamento [name=preview_rate]","10,50")
            expect(p.locator("#preview-result")).to_be_visible()
            expect(p.locator("#demo-total")).to_contain_text("700,00")
            expect(p.locator("#preview-buy")).to_have_attribute("href",re.compile(r"/conta/\?skill=orcamento-inteligente"))
            p.click("#demo-reset")
            expect(p.locator("#quote-preview")).not_to_have_attribute("open","")
            expect(p.locator("#orcamento [name=preview_price]")).to_have_value("1.000,00")
        width()
        p.keyboard.press("Escape")
    p.click("#catalog-clear")
    p.click('#categories button[value=Sites]')
    p.select_option("#edition","free")
    q.fill("caneca")
    p.click('[data-example=caneca-3d] .edit-link')
    p.click('footer a[href*="voltar-skills"]')
    expect(q).to_have_value("caneca")
    expect(p.locator("#edition")).to_have_value("free")
    expect(p.locator('#categories button[value=Sites]')).to_have_attribute("aria-pressed","true")
    expect(p.locator('[data-example=caneca-3d] .edit-link')).to_be_focused()
    p.click("#catalog-clear")
    language("en-US")
    q.fill("free")
    expect(summary).to_contain_text("16 skills")
    q.fill("")
    p.click("#catalog-pages button:last-child")
    editor=cards.locator(".edit-link").first
    key=editor.locator("xpath=ancestor::article").get_attribute("data-example")
    editor.click()
    expect(p.locator("footer a")).to_have_text("Back to skills")
    width()
    p.click("footer a")
    expect(p.locator("#catalog-pages span")).to_contain_text("Page 2")
    expect(p.locator(f'[data-example="{key}"] .edit-link')).to_be_focused()
    p.click("#catalog-pages button:first-child")
    expect(p.locator('[data-example=caneca-3d] h3')).to_have_text("3D Mug")
    p.locator('[data-example=orcamento] .skill-footer button').click()
    expect(p.locator("#demo-message")).to_contain_text("Installation")
    p.keyboard.press("Escape")
    p.click('[data-example=edital] .skill-footer button')
    expect(p.locator('#demo-gap')).to_contain_text("required units")
    p.keyboard.press("Escape")
    if "--shots" in sys.argv:
        p.locator('[data-example=orcamento]').scroll_into_view_if_needed()
        p.screenshot(path=f".artifacts/ux-skills-{w}.jpg")
    p.click('[data-example=orcamento] .skill-footer a')
    expect(p.locator("#chosen")).to_contain_text("full edition")
    if w>1100:
        assert p.locator('.language-picker svg').evaluate_all("els=>els.length===4 && els.every(e=>getComputedStyle(e).paddingTop==='0px')")
    if "--shots" in sys.argv:
        p.locator('header.nav').screenshot(path=f'.artifacts/head-account-{w}.jpg')
    expect(p.locator("#title")).to_have_text("Sign in to your dashboard")
    p.click("[data-mode=register]")
    expect(p.locator("#title")).to_have_text("Create an account")
    language("pt-BR")
    expect(p.locator("#chosen")).to_contain_text("Orçamento Inteligente")
    language("en-US")
    width()
    if "--shots" in sys.argv:
        p.screenshot(path=f".artifacts/ux-auth-{w}.jpg")
    p.goto(BASE+"/")
    expect(q).to_have_value("")
    expect(p.locator("#edition")).to_have_value("")
    p.click('.launch a[href*="/empresas/"]')
    expect(p.locator(".offer-note").filter(has_text="solicite o registro pelo WhatsApp")).to_be_visible()
    p.go_back()
    held=[]
    p.route("**/api/domains/config",lambda route:held.append(route),times=1)
    p.click('.launch a[href*="/dominios/"]')
    expect(p.locator("#search-button")).to_be_enabled()
    q_domain=p.locator("#domain-query")
    q_domain.fill("meunegocio.com.br")
    q_domain.press("Enter")
    expect(p.locator("#search-button")).to_be_disabled()
    assert len(held)==1
    if LIVE:
        held.pop().continue_()
    else:
        serve(held.pop())
    expect(p.locator("#results")).to_contain_text("meunegocio.com.br")
    expect(p.locator("#store-status")).to_contain_text("WhatsApp")
    # Typing exposes extensions immediately. Availability arrives after the pause.
    def search_domains(route):
        params=parse_qs(urlsplit(route.request.url).query)
        def offer(domain,expiry=None):
            return {"domain":domain,"status":"available","available":True,
                    "annual_cents":7500,"renewal_cents":8500,"quote_expires":expiry or int(time.time())+600}
        if params.get("alternatives")==["true"]:
            return route.fulfill(json={"results":[],"suggestions":[offer(name) for name in (
                "amoronline.com","amoronline.net","amorzinho.com","amar.com","amorlegal.org")],"sales_ready":False})
        if params.get("q")==["expirado"]:
            return route.fulfill(json={"results":[offer("expirado.com",int(time.time())+3)],"sales_ready":False})
        return route.fulfill(json={"results":[{"domain":"amor.com",
            "status":"regthroughothers","available":False}],"sales_ready":False})
    p.route("**/api/domains/search?*", search_domains)
    p.fill("#domain-query","amor")
    expect(p.locator("#domain-extensions button",has_text=".com.br")).to_be_visible()
    expect(p.locator("#results .suggestion-group")).to_have_count(3)
    first=p.locator("#results .suggestion-group").first
    expect(first.locator("h3")).to_have_text("amoronline")
    expect(first.locator(".result-name")).to_have_text([".com",".net"])
    expect(first.locator("[data-domain='amoronline.net'] button")).to_be_visible()
    expect(p.locator("#domain-query")).to_be_focused()
    if "--shots" in sys.argv:
        p.locator("#domain-query").scroll_into_view_if_needed()
        p.screenshot(path=f".artifacts/qa25-type-{w}.jpg")
    p.locator("#domain-extensions button",has_text=".com.br").click()
    expect(p.locator("#results .chosen-domain")).to_have_text("amor.com.br")
    p.fill("#domain-query","ab.dev")
    expect(p.locator("#results>h2")).to_have_text("Unsupported extension")
    p.fill("#domain-query","expirado")
    expect(p.locator("#results>h2")).to_have_text("Available in this search")
    expect(p.locator("#results>h2").last).to_have_text("Expired checks",timeout=10000)
    expect(p.locator("#results .result-price strong")).to_have_count(0)
    p.unroute("**/api/domains/search?*",search_domains)

    assert p.locator(".language-short").is_visible()==(w<=1100)
    assert p.locator(".language-picker button").first.is_visible()==(w>1100)
    if "--shots" in sys.argv:
        p.locator("header.nav").screenshot(path=f".artifacts/head-domain-{w}.jpg")
    p.fill("#domain-query","meunegocio.com.br")
    p.click("#search-button")
    expect(p.locator("#results")).to_contain_text("Request a Brazilian domain")
    expect(p.locator("#results")).to_contain_text("meunegocio.com.br")
    width()
    language("pt-PT")
    expect(p.locator("#results")).to_contain_text("Solicitar registo")
    language("it-IT")
    expect(p.locator("#results")).to_contain_text("Richiedi un dominio")
    language("pt-BR")
    expect(p.locator("#results")).to_contain_text("Solicitar registro")
    p.reload()
    expect(p.locator("#domain-query")).to_have_value("meunegocio.com.br")
    expect(p.locator("#results")).to_contain_text("meunegocio.com.br")
    expect(p.locator("#results .request-help .button:visible")).to_have_count(2)
    p.click("#results .request-help button.lime")
    expect(p.locator("#auth-context")).to_contain_text("meunegocio.com.br")
    expect(p.locator("#auth-description")).to_contain_text("não reserva")
    if w==320:
        p.set_viewport_size({"width":320,"height":568})
    p.click("#domain-mode")
    p.locator("#auth-form input[name=password]").focus()
    p.locator("#auth-dialog").evaluate("d=>d.scrollTop=d.scrollHeight")
    for selector in ("#auth-title","#auth-context strong","#close-auth"):
        expect(p.locator(selector)).to_be_in_viewport(ratio=1)
    if w==320:
        p.set_viewport_size({"width":320,"height":844})
    if "--shots" in sys.argv:
        p.screenshot(path=f".artifacts/sale-domain-{w}.jpg")
    p.keyboard.press("Escape")
    p.goto(BASE+"/empresas/")
    p.click(".package-link")
    quote=p.locator('#oferta a[href*="wa.me"]')
    expect(quote).to_be_in_viewport()
    assert "Site%20Essencial" in quote.get_attribute("href")
    width()
    if "--shots" in sys.argv:
        p.screenshot(path=f".artifacts/sale-site-{w}.jpg")
    p.goto(BASE+"/")
    p.fill("#skills-ia input[type=search]", "orçamentos")
    p.click("[data-example=orcamento] .skill-footer button")
    p.fill("#orcamento [name=price]", "1.250,00")
    p.fill("#orcamento [name=quantity]", "4")
    p.click("#demo-account")
    expect(p.locator("#submit")).to_be_visible()
    help_link=p.locator("#access > a")
    expect(help_link).to_contain_text("WhatsApp")
    assert help_link.bounding_box()["height"]>=44
    p.go_back()
    expect(p.locator("#skill-demo")).to_be_visible()
    expect(p.locator("#demo-total")).to_contain_text("5.000,00")
    p.click("#demo-close")
    p.fill("#skills-ia input[type=search]", "cabana")
    p.click('[data-example=arquitetura-editorial] .skill-footer button')
    expect(p.locator("#arquitetura-editorial img")).to_have_attribute("src","/demos/aura/cabana.webp")
    if not LIVE:
        p.goto(BASE+"/conta/?skill=orcamento-inteligente&pedido=afe9c9db11223344556677889900aabb")
        expect(p.locator("#submit")).to_be_visible()
        expect(p.locator("#chosen")).to_contain_text("não pague novamente")
        expect(p.locator("#chosen")).not_to_contain_text("R$")
    assert not errors,errors
    print(w,"OK",flush=True)
    context.close()


if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="chrome",args=["--enable-unsafe-swiftshader"])
        for width in (390,1366,320,780,901,1024,1100,1101,1280):
            check(browser,width)
        browser.close()
