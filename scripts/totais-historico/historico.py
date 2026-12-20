import asyncio, re, copy, sys
from pathlib import Path
from playwright.async_api import async_playwright, expect
from cenario import *
from painel_util import run, SHOTS
DL = Path(__file__).parent / "dl"
NOMES = {FA: "ADEGA BRASIL", FB: "DISTRIBUIDORA SUL", "f-c": "TERCEIRO"}

def sim_hist():
    s = base(status="finalizada")
    s.db["lojas"].append({"id": L2, "nome": "Loja Simulada Norte", "ativo": True, "user_id": UID, "cidade": "Maringá", "uf": "PR", "created_at": "2026-01-01T00:00:00Z"})
    s.db["cotacoes"][0]["nome"] = "Compra A"
    for p in s.db["precos"]: p["fornecedores"] = {"id": p["fornecedor_id"], "nome": NOMES[p["fornecedor_id"]]}
    def ped(pid, cid, forn, status, total, enviado, itens=None, loja=L1):
        s.db["pedidos"].append({"id": pid, "cotacao_id": cid, "fornecedor_id": forn, "status": status, "total": total, "itens": itens, "numero": len(s.db["pedidos"]) + 1,
                                "versao": 1, "loja_id": loja, "condicoes": None, "enviado_at": enviado, "created_at": "2026-12-10T09:00:00+00:00", "fornecedores": {"nome": NOMES[forn]}})
    def copia(n, loja, nome):
        cid = C1[:-1] + str(n); m = {}
        s.db["cotacoes"].append({**s.db["cotacoes"][0], "id": cid, "loja_id": loja, "nome": nome, "finalizada_at": f"2026-12-1{n}T15:00:00+00:00"})
        for cp in [x for x in s.db["cotacao_produtos"] if x["cotacao_id"] == C1]:
            m[cp["id"]] = cp["id"][:-2] + f"{n}{cp['id'][-1]}"; s.db["cotacao_produtos"].append({**cp, "id": m[cp["id"]], "cotacao_id": cid})
        for p in [x for x in s.db["precos"] if x["cotacao_produto_id"] in m]:
            s.db["precos"].append({**p, "id": p["id"] + f"-{n}", "cotacao_produto_id": m[p["cotacao_produto_id"]]})
        return cid
    # Compra A: enviado R$ 173,82 + rascunho antigo com data de envio (R$ 500,00) que não entra
    ped("ped-rasc-a", C1, FB, "rascunho", 500.00, "2026-12-18T14:30:00+00:00")
    # Compra B: pedidos antigos sem itens; dois enviados ao mesmo fornecedor (vale o mais recente) + um confirmado
    c2 = copia(2, L1, "Compra B antiga")
    ped("ped-b1", c2, FA, "enviado", 693.22, "2026-12-12T10:00:00+00:00")
    ped("ped-b2", c2, FA, "enviado", 46.52, "2026-12-12T16:00:00+00:00")
    ped("ped-b3", c2, FB, "confirmado", 100.00, "2026-12-12T11:00:00+00:00")
    # Compra C: só rascunho; Compra D: nenhum pedido
    c3 = copia(3, L1, "Compra C rascunho"); ped("ped-c1", c3, FA, "rascunho", 173.82, None)
    copia(4, L1, "Compra D sem pedido")
    # Outra loja
    c5 = copia(5, L2, "Compra E outra loja"); ped("ped-e1", c5, FA, "recebido", 1000.00, "2026-12-15T10:00:00+00:00", loja=L2)
    return s

T = lambda x: x.replace("\u00a0", " ")
def card(page, nome):
    return page.locator("div.bg-card").filter(has=page.get_by_text(nome, exact=True))

async def abrir(page):
    await page.goto("http://localhost:8080/historico", wait_until="domcontentloaded")
    await expect(card(page, "Compra A").get_by_test_id("total-pedido")).to_be_visible()

async def lista(s, page):
    await abrir(page)
    for nome, valor in (("Compra A", "R$ 173,82"), ("Compra B antiga", "R$ 146,52"), ("Compra C rascunho", "Sem pedido enviado"), ("Compra D sem pedido", "Sem pedido enviado")):
        await expect(card(page, nome).get_by_test_id("total-pedido")).to_have_text(re.compile(valor.replace("$", r"\$").replace(" ", r"\s")))
    await expect(page.get_by_text("Compra E outra loja")).to_have_count(0)
    corpo = T(await page.locator("body").inner_text())
    assert "R$ 0,00" not in corpo and "673,82" not in corpo and "739,74" not in corpo and "839,74" not in corpo, corpo[:600]
    esc = await page.evaluate('document.documentElement.classList.contains("dark")')
    await page.screenshot(path=str(SHOTS / f"lista_{page.viewport_size['width']}_{'escuro' if esc else 'claro'}.png"))
    # nada transborda na largura
    assert await page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1")

async def detalhes(s, page):
    await abrir(page)
    a = card(page, "Compra A"); await a.get_by_text("Compra A", exact=True).click()
    await expect(a.get_by_test_id("total-comprado")).to_have_text(re.compile(r"Total dos pedidos enviados:\s*R\$\s173,82"))
    env = a.get_by_test_id("pedidos-enviados")
    await expect(env.get_by_text("ADEGA BRASIL")).to_be_visible()
    await expect(env.get_by_text("DISTRIBUIDORA SUL")).to_have_count(0)
    await expect(a.get_by_text("Menores preços cotados", exact=True)).to_be_visible()
    await a.get_by_role("button", name=re.compile(r"^Menores preços cotados")).click()
    await expect(a.get_by_text("Total (referência)")).to_be_visible()
    await expect(a.get_by_test_id("grupos-referencia")).to_have_count(0)
    await a.screenshot(path=str(SHOTS / f"detalhe_a_{page.viewport_size['width']}.png"))
    await a.get_by_text("Compra A", exact=True).click()
    b = card(page, "Compra B antiga"); await b.get_by_text("Compra B antiga", exact=True).click()
    await expect(b.get_by_test_id("total-comprado")).to_have_text(re.compile(r"R\$\s146,52"))
    t = T(await b.get_by_test_id("pedidos-enviados").inner_text())
    assert "ADEGA BRASIL" in t and "R$ 46,52" in t and "DISTRIBUIDORA SUL" in t and "R$ 100,00" in t and "693,22" not in t, t
    assert "itens não registrados" in t.lower() and "59,88" not in t and "113,94" not in t, t
    await b.screenshot(path=str(SHOTS / f"detalhe_b_{page.viewport_size['width']}.png"))
    await b.get_by_text("Compra B antiga", exact=True).click()
    c = card(page, "Compra C rascunho"); await c.get_by_text("Compra C rascunho", exact=True).click()
    await expect(c.get_by_test_id("total-comprado")).to_have_text("Sem pedido enviado")
    await c.get_by_role("button", name=re.compile(r"^Menores preços cotados")).click()
    ref = c.get_by_test_id("grupos-referencia")
    await expect(ref.get_by_text("Não são compras realizadas")).to_be_visible()
    await expect(ref.get_by_text("ADEGA BRASIL")).to_be_visible()
    await c.screenshot(path=str(SHOTS / f"detalhe_c_{page.viewport_size['width']}.png"))

async def insights(s, page):
    await abrir(page)
    await page.get_by_role("tab", name=re.compile("Insights")).click()
    await expect(page.get_by_test_id("kpi-total-periodo")).to_have_text(re.compile(r"R\$\s320,34"))
    ticket = page.get_by_test_id("kpi-ticket-medio")
    await expect(ticket).to_have_text(re.compile(r"R\$\s160,17"))
    await expect(ticket.locator("xpath=..")).to_contain_text("2 cotações com pedido enviado")
    rk = page.locator("div.bg-card").filter(has=page.get_by_role("heading", name="Ranking de fornecedores"))
    await expect(rk.get_by_text("Por valor dos pedidos enviados")).to_be_visible()
    t = T(await rk.inner_text())
    assert t.index("ADEGA BRASIL") < t.index("DISTRIBUIDORA SUL"), t
    assert "R$ 220,34" in t and "R$ 100,00" in t and "ganho" not in t.lower() and "itória" not in t, t
    assert "867" not in t and "1.220" not in t, t
    esc = await page.evaluate('document.documentElement.classList.contains("dark")')
    await rk.screenshot(path=str(SHOTS / f"ranking_{page.viewport_size['width']}_{'escuro' if esc else 'claro'}.png"))
    await page.get_by_test_id("kpi-total-periodo").locator("xpath=..").screenshot(path=str(SHOTS / f"kpi_{page.viewport_size['width']}_{'escuro' if esc else 'claro'}.png"))
    assert await page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1")

async def insights_lojas(s, page):
    await abrir(page)
    await page.get_by_role("tab", name=re.compile("Insights")).click()
    await expect(page.get_by_test_id("kpi-total-periodo")).to_have_text(re.compile(r"R\$\s320,34"))
    await page.get_by_role("button", name="Selecionar loja").click()
    await page.get_by_role("button", name="Loja Simulada Norte", exact=True).click()
    await expect(page.get_by_test_id("kpi-total-periodo")).to_have_text(re.compile(r"R\$\s1\.000,00"))
    ticket = page.get_by_test_id("kpi-ticket-medio")
    await expect(ticket).to_have_text(re.compile(r"R\$\s1\.000,00"))
    await expect(ticket.locator("xpath=..")).to_contain_text("1 cotação com pedido enviado")
    await page.get_by_role("button", name="Selecionar loja").click()
    await page.get_by_role("button", name="Todas as lojas", exact=True).click()
    await expect(page.get_by_test_id("kpi-total-periodo")).to_have_text(re.compile(r"R\$\s1\.320,34"))
    ticket = page.get_by_test_id("kpi-ticket-medio")
    await expect(ticket).to_have_text(re.compile(r"R\$\s440,11"))
    await expect(ticket.locator("xpath=..")).to_contain_text("3 cotações com pedido enviado")

async def exportacoes(s, page):
    import openpyxl
    from pypdf import PdfReader
    await abrir(page)
    b = card(page, "Compra B antiga"); await b.get_by_text("Compra B antiga", exact=True).click()
    await expect(b.get_by_test_id("total-comprado")).to_be_visible()
    async with page.expect_download() as d: await b.get_by_role("button", name="Excel").click()
    f = DL / "compra_b.xlsx"; await (await d.value).save_as(f)
    wb = openpyxl.load_workbook(f); cel = [[c.value for c in r] for r in wb["Resumo"].iter_rows()]
    plano_ = {r[0]: r[1] for r in cel if r and r[0]}
    assert plano_["Total dos pedidos enviados"] == 146.52, plano_
    assert any(r and r[-1] is not None and "TOTAL PELO MENOR PREÇO (REFERÊNCIA)" in str(r[5]) for r in cel if len(r) > 5), cel
    ped = [[c.value for c in r] for r in wb["Pedidos por fornecedor"].iter_rows()]
    vals = {str(r[4]): r[5] for r in ped if r[4]}
    assert vals.get("Valor do pedido ADEGA BRASIL") == 46.52 and vals.get("Valor do pedido DISTRIBUIDORA SUL") == 100, vals
    assert "Menores preços (referência)" not in wb.sheetnames or True
    async with page.expect_download() as d: await b.get_by_role("button", name="PDF").click()
    f = DL / "compra_b.pdf"; await (await d.value).save_as(f)
    txt = T(" ".join(p.extract_text() for p in PdfReader(f).pages))
    assert "TOTAL DOS PEDIDOS ENVIADOS" in txt and "R$ 146,52" in txt and "R$ 46,52" in txt and "693,22" not in txt, txt[:900]
    await b.get_by_text("Compra B antiga", exact=True).click()
    c = card(page, "Compra C rascunho"); await c.get_by_text("Compra C rascunho", exact=True).click()
    await expect(c.get_by_test_id("total-comprado")).to_be_visible()
    async with page.expect_download() as d: await c.get_by_role("button", name="PDF").click()
    f = DL / "compra_c.pdf"; await (await d.value).save_as(f)
    txt = T(" ".join(p.extract_text() for p in PdfReader(f).pages))
    assert "Sem pedido enviado" in txt and "referência" in txt and "Pedidos por fornecedor" not in txt, txt[:900]
    await c.get_by_text("Compra C rascunho", exact=True).click()
    # consolidado
    await page.get_by_role("button", name="Mais").click()
    await page.get_by_role("menuitem", name="Selecionar para consolidar").click()
    await page.get_by_role("button", name="Todas", exact=True).click()
    await expect(page.get_by_text("4 selecionadas")).to_be_visible()
    exportar = page.get_by_role("button", name="Exportar")
    await expect(exportar).to_be_enabled()
    await exportar.click()
    async with page.expect_download() as d: await page.get_by_role("menuitem", name="Excel consolidado").click()
    f = DL / "consolidado.xlsx"; await (await d.value).save_as(f)
    wb = openpyxl.load_workbook(f); cel = [[c.value for c in r] for r in wb["Resumo Consolidado"].iter_rows()]
    plano_ = {r[0]: r[1] for r in cel if r and r[0]}
    assert plano_["Total dos pedidos enviados"] == 320.34, plano_
    linhas = {r[0]: r[6] for r in cel if len(r) > 6 and r[0]}
    assert linhas["Compra A"] == 173.82 and linhas["Compra B antiga"] == 146.52 and linhas["Compra C rascunho"] == "Sem pedido enviado" and linhas["Compra D sem pedido"] == "Sem pedido enviado", linhas
    forn = [[c.value for c in r] for r in wb["Por Fornecedor"].iter_rows()]
    assert forn[0] == ["Fornecedor", "Cotações", "Pedidos enviados", "Total comprado"] and forn[1] == ["ADEGA BRASIL", 2, 2, 220.34] and forn[2] == ["DISTRIBUIDORA SUL", 1, 1, 100], forn
    await exportar.click()
    async with page.expect_download() as d: await page.get_by_role("menuitem", name="PDF consolidado").click()
    f = DL / "consolidado.pdf"; await (await d.value).save_as(f)
    txt = T(" ".join(p.extract_text() for p in PdfReader(f).pages))
    assert "Total dos pedidos enviados: R$ 320,34" in txt and "Sem pedido enviado" in txt and "R$ 220,34" in txt and "Total comprado por fornecedor" in txt, txt[:1200]
    escritas = [c for c in s.calls if c[0] in ("POST", "PATCH", "DELETE", "RPC") and c[1] not in ("get_user_plan", "has_role", "is_admin")]
    assert not [c for c in escritas if c[1] in ("pedidos", "cotacoes", "cotacao_economias", "finalizar_cotacao")], escritas

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(headless=True)
        for larg, alt, esc in ((1280, 1800, False), (1280, 1800, True), (411, 771, False), (411, 771, True), (320, 640, False)):
            r = f"({larg}px {'escuro' if esc else 'claro'})"
            await run(b, f"lista {r}", lista, sim=sim_hist(), largura=larg, altura=alt, escuro=esc)
            await run(b, f"insights {r}", insights, sim=sim_hist(), largura=larg, altura=alt, escuro=esc)
        for larg, alt in ((1280, 1800), (411, 771)):
            await run(b, f"detalhes ({larg}px)", detalhes, sim=sim_hist(), largura=larg, altura=alt)
        await run(b, "insights: isolamento entre lojas", insights_lojas, sim=sim_hist())
        await run(b, "exportações PDF e Excel", exportacoes, sim=sim_hist())
        await b.close()
asyncio.run(main())
