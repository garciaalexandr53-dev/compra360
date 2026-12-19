import asyncio, re, copy
from playwright.async_api import async_playwright, expect
from cenario import *
from painel_util import run, SHOTS

def sim_hist(falha_leitura=False):
    s = base(status="finalizada")
    s.db["lojas"].append({"id": L2, "nome": "Loja Simulada Norte", "ativo": True, "user_id": UID, "cidade": "Maringá", "uf": "PR", "created_at": "2026-01-01T00:00:00Z"})
    def copia(n, loja):
        cid = C1[:-1] + str(n); m = {}
        s.db["cotacoes"].append({**s.db["cotacoes"][0], "id": cid, "loja_id": loja, "nome": f"Cotação simulada {n}", "finalizada_at": f"2026-12-1{n}T15:00:00+00:00"})
        for cp in [x for x in s.db["cotacao_produtos"] if x["cotacao_id"] == C1]:
            m[cp["id"]] = cp["id"][:-2] + f"{n}{cp['id'][-1]}"; s.db["cotacao_produtos"].append({**cp, "id": m[cp["id"]], "cotacao_id": cid})
        for p in [x for x in s.db["precos"] if x["cotacao_produto_id"] in m]:
            s.db["precos"].append({**p, "id": p["id"] + f"-{n}", "cotacao_produto_id": m[p["cotacao_produto_id"]]})
        pid = P1[:-1] + str(n)
        s.db["pedidos"].append({**copy.deepcopy(s.db["pedidos"][0]), "id": pid, "cotacao_id": cid, "loja_id": loja, "numero": n,
                                "itens": [{**i, "cotacao_produto_id": m[i["cotacao_produto_id"]]} for i in ITENS]})
        return cid, pid
    c2, p2 = copia(2, L1)   # compra antiga, sem registro
    c3, p3 = copia(3, L1)   # registro que não confere com os pedidos atuais
    c4, p4 = copia(4, L2)   # outra loja
    # C1: congelada com valores próprios; os preços atuais foram triplicados depois da conclusão
    s.db["cotacao_economias"] = [
        registro(C1, "2026-12-18T15:00:00+00:00", [P1], custo_medio=300.00, economia=126.18, percentual=42.06),
        registro(c3, "2026-12-13T15:00:00+00:00", ["pedido-que-nao-existe"], economia=9999, custo_medio=10172.82),
        registro(c4, "2026-12-14T15:00:00+00:00", [p4], custo_medio=1173.82, economia=1000, percentual=85.19),
    ]
    ids1 = {cp["id"] for cp in s.db["cotacao_produtos"] if cp["cotacao_id"] == C1}
    for p in s.db["precos"]:
        if p["cotacao_produto_id"] in ids1: p["preco"] *= 3
    if falha_leitura: s.fail_tables.add("cotacao_economias")
    return s

async def abrir_insights(page):
    await page.goto("http://localhost:8080/historico", wait_until="domcontentloaded")
    await page.get_by_role("tab", name=re.compile("Insights")).click()
    card = page.get_by_test_id("economia-acumulada")
    await expect(card.get_by_test_id("economia-origem")).to_be_visible()
    return card

def variante(page):
    return f"{page.viewport_size['width']}"

async def insights_ok(s, page):
    card = await abrir_insights(page)
    t = (await card.inner_text()).replace("\u00a0", " ")
    # 126,18 (congelada) + 47,04 (antiga) + 47,04 (registro incompatível, recalculada) = 220,26 sobre 741,72
    assert "R$ 220,26" in t and "29,70% de economia" in t and "R$ 741,72" in t and "R$ 521,46" in t, t
    assert "3 cotações consideradas" in t, t
    await expect(card.get_by_test_id("economia-origem")).to_have_text("1 cotação com economia congelada na finalização · 2 calculadas na hora.")
    assert "9999" not in t and "1.000" not in t, t
    esc = await page.evaluate('document.documentElement.classList.contains("dark")')
    await card.screenshot(path=str(SHOTS / f"insights_{variante(page)}_{'escuro' if esc else 'claro'}.png"))

async def insights_falha(s, page):
    card = await abrir_insights(page)
    t = (await card.inner_text()).replace("\u00a0", " ")
    # sem leitura dos registros: tudo calculado na hora (488,76 + 47,04 + 47,04), nada apresentado como congelado
    assert "R$ 582,84" in t and "3 cotações consideradas" in t, t
    await expect(card.get_by_test_id("economia-origem")).to_have_text("0 cotações com economia congelada na finalização · 3 calculadas na hora.")
    await expect(card.get_by_text("Não foi possível calcular")).to_have_count(0)

async def insights_todas(s, page):
    card = await abrir_insights(page)
    await page.get_by_role("combobox").filter(has_text=re.compile("Loja|loja")).first.click()
    await page.get_by_role("option", name="Loja Simulada Norte").click()
    await expect(card.get_by_test_id("economia-origem")).to_have_text("1 cotação com economia congelada na finalização · 0 calculadas na hora.")
    t = (await card.inner_text()).replace("\u00a0", " ")
    assert "R$ 1.000,00" in t and "1 cotação considerada" in t and "220,26" not in t and "Loja Simulada Norte" in t, t

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(headless=True)
        for larg, alt, esc in ((1280, 1800, False), (1280, 1800, True), (411, 771, False), (411, 771, True), (320, 640, False)):
            await run(b, f"16 Insights: congeladas e calculadas, só a loja ativa ({larg}px {'escuro' if esc else 'claro'})", insights_ok, sim=sim_hist(), largura=larg, altura=alt, escuro=esc)
        await run(b, "17 Insights com falha na leitura dos registros: tudo calculado na hora", insights_falha, sim=sim_hist(True))
        await run(b, "18 Insights filtrados pela outra loja: só os registros dela", insights_todas, sim=sim_hist())
        await b.close()
asyncio.run(main())
