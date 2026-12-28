"""Read-only first visit checks. Run from repo root with Chrome and Playwright."""
import sys
from pathlib import Path
from urllib.parse import urlsplit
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
    context.route("**/*", serve)
    p = context.new_page()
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
    for term in ("gratis","grátis","gratuita","gratuito"):
        q.fill(term)
        expect(summary).to_contain_text("16 skills")
    p.select_option("#edition","free")
    expect(summary).to_contain_text("14 skills")
    p.select_option("#edition","plus")
    expect(cards).to_have_count(2)
    for i,price in enumerate(["29,90","59,90"]):
        card=cards.nth(i)
        expect(card.locator("[data-price]")).to_contain_text(price)
        card.locator("summary").click()
        expect(card.locator(".compare p").last).to_be_visible()
        card.locator(".skill-footer button").click()
        expect(p.locator("#skill-demo")).to_be_visible()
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
    expect(p.locator("#title")).to_have_text("Sign in to your account")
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
    p.click('.launch a[href*="/dominios/"]')
    expect(p.locator("#store-status")).to_contain_text("WhatsApp")
    expect(p.locator("#extension-hint")).to_contain_text("Automatic search")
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
    assert not errors,errors
    print(w,"OK",flush=True)
    context.close()


if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="chrome",args=["--enable-unsafe-swiftshader"])
        for width in (390,1366,320,780,901,1024,1100,1101,1280):
            check(browser,width)
        browser.close()
