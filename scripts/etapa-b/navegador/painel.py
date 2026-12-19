import asyncio, re
from pathlib import Path
from playwright.async_api import async_playwright, expect
from cenario import *
SHOTS = Path(__file__).parent / "screenshots"; SHOTS.mkdir(exist_ok=True)
expect.set_options(timeout=20_000)
URL = "http://localhost:8080/dashboard"
TITULO = lambda p: p.get_by_role("heading", name="Compra finalizada!")
ECO = lambda p: p.get_by_test_id("economia-conclusao")
fin = lambda s: [c for c in s.calls if c[0] == "RPC" and c[1] == "finalizar_cotacao"]
txt = lambda t: t.replace("\u00a0", " ")

async def run(b, nome, fn, **kw):
    s = kw.pop("sim"); ctx, page = await abrir(b, s, **kw)
    try:
        await fn(s, page); assert not page.erros, page.erros
        print(f"ok  {nome}")
    except Exception:
        print("FAILED", nome, page.url); print((await page.locator("body").aria_snapshot())[:2500])
        print("calls", [(m, a, c) for m, a, c in s.calls if m != "GET"]); await page.screenshot(path=str(SHOTS / "failure.png")); raise
    finally:
        await ctx.close()

async def auto_ok(s, page):
    await page.goto(URL, wait_until="domcontentloaded")
    await expect(TITULO(page)).to_be_visible()
    await expect(ECO(page)).to_contain_text("47,04"); await expect(ECO(page)).to_contain_text("21,30% de economia")
    await expect(page.get_by_test_id("economia-origem")).to_have_count(0)
    assert len(fin(s)) == 1 and fin(s)[0][2]["_marcar_pedidos_enviados"] is False and re.match(r"^Cotação \d\d/\d\d/\d{4}$", fin(s)[0][2]["_nome"]), fin(s)
    assert s.db["cotacoes"][0]["status"] == "finalizada" and len(s.db["cotacao_economias"]) == 1
    assert not [c for c in s.calls if c[0] in ("PATCH", "POST", "DELETE") and c[1] in ("cotacoes", "pedidos")], "gravação direta"
    # preços e produtos alterados depois da conclusão: o valor congelado não muda
    for p in s.db["precos"]: p["preco"] *= 3
    s.db["cotacao_produtos"][0]["nome"] = "Produto renomeado"
    await page.reload(wait_until="domcontentloaded")
    await expect(ECO(page)).to_contain_text("47,04"); await expect(page.get_by_test_id("economia-origem")).to_have_count(0)
    assert len(fin(s)) == 1, "finalização repetida após recarregar"
    await page.screenshot(path=str(SHOTS / f"conclusao_{page.viewport_size['width']}_{'escuro' if await page.evaluate('document.documentElement.classList.contains(\"dark\")') else 'claro'}.png"))

async def nova_apos_conclusao(s, page):
    await page.goto(URL, wait_until="domcontentloaded")
    await expect(TITULO(page)).to_be_visible()
    await page.get_by_role("button", name=re.compile("Nova cotação")).click()
    await page.get_by_text("Manter apenas os produtos", exact=True).click()
    await page.get_by_label("Sem prazo definido").check()
    await page.get_by_role("button", name="Iniciar nova cotação", exact=True).click()
    aviso = page.get_by_role("button", name="Entendi, continuar", exact=True)
    try:
        await aviso.click(timeout=3000)
    except Exception: pass
    await expect(page.get_by_text("Nova cotação criada!")).to_be_visible()
    assert len(fin(s)) == 1, fin(s)   # só a finalização automática; a compra já encerrada não é finalizada de novo
    assert len(s.db["cotacoes"]) == 2 and s.db["cotacoes"][0]["status"] == "finalizada" and s.db["cotacoes"][1]["status"] == "ativa"
    assert len([e for e in s.db["cotacao_economias"] if e["vigente"]]) == 1

async def auto_falha(s, page):
    await page.goto(URL, wait_until="domcontentloaded")
    await expect(page.get_by_text("Não foi possível finalizar a compra. Tente novamente.")).to_be_visible()
    await expect(TITULO(page)).to_have_count(0)
    assert s.db["cotacoes"][0]["status"] == "ativa" and not s.db["cotacao_economias"]
    assert len(fin(s)) <= 2, len(fin(s))

async def auto_sem_registro(s, page):
    await page.goto(URL, wait_until="domcontentloaded")
    await expect(TITULO(page)).to_be_visible()
    await expect(ECO(page)).to_contain_text("47,04")
    await expect(page.get_by_test_id("economia-origem")).to_have_text("Valor calculado na hora.")
    await page.screenshot(path=str(SHOTS / f"calculada_{page.viewport_size['width']}.png"))

async def repetida(s, page):
    await page.goto(URL, wait_until="domcontentloaded")
    await expect(TITULO(page)).to_be_visible()
    await expect(page.get_by_text("Não foi possível finalizar")).to_have_count(0)

async def antiga(s, page):
    await page.goto(URL, wait_until="domcontentloaded")
    await expect(TITULO(page)).to_be_visible()
    await expect(page.get_by_test_id("economia-origem")).to_have_text("Valor calculado na hora.")
    assert not fin(s) and not s.db["cotacao_economias"], "compra antiga não pode ser finalizada de novo nem receber registro"

async def incompat(s, page):
    await page.goto(URL, wait_until="domcontentloaded")
    await expect(TITULO(page)).to_be_visible()
    await expect(page.get_by_test_id("economia-origem")).to_have_text("Valor calculado na hora.")
    await expect(ECO(page)).not_to_contain_text("999")

async def leitura_falha(s, page):
    await page.goto(URL, wait_until="domcontentloaded")
    await expect(TITULO(page)).to_be_visible()
    await expect(ECO(page)).to_contain_text("47,04")
    await expect(page.get_by_test_id("economia-origem")).to_have_text("Valor calculado na hora.")

async def reabrir(s, page):
    await page.goto(URL, wait_until="domcontentloaded")
    await expect(TITULO(page)).to_be_visible()
    await expect(ECO(page)).to_contain_text("47,04")
    await page.get_by_role("button", name="Fechar compra finalizada").click()
    await page.get_by_role("button", name="Reabrir cotação para ajustes").click()
    await expect(page.get_by_text("Cotação reaberta com sucesso!")).to_be_visible()
    e = s.db["cotacao_economias"]
    assert len(e) == 1 and e[0]["vigente"] is False and e[0]["economia"] == 47.04, e   # histórico preservado, fora de vigência
    painel = page.get_by_test_id("economia-painel")
    await expect(painel).to_contain_text("488,76")       # cálculo atual, com os preços alterados durante o ajuste
    await expect(painel).to_contain_text("Economia dos pedidos enviados vs. média")
    await expect(page.get_by_test_id("economia-origem")).to_have_count(0)
    await expect(TITULO(page)).to_have_count(0)
    assert not fin(s), "reaberta sem novo envio não finaliza de novo"
    await page.screenshot(path=str(SHOTS / "reaberta_painel.png"))
    # novo envio depois da reabertura -> nova finalização -> novo registro, sem duplicar
    s.db["pedidos"][0]["enviado_at"] = now_iso()
    await page.reload(wait_until="domcontentloaded")
    await expect(TITULO(page)).to_be_visible()
    assert len(fin(s)) == 1
    vig = [x for x in s.db["cotacao_economias"] if x["vigente"]]
    assert len(s.db["cotacao_economias"]) == 2 and len(vig) == 1, s.db["cotacao_economias"]

async def trial(s, page):
    await page.goto(URL, wait_until="domcontentloaded")
    alvo = page.get_by_text(re.compile(r"economizou|Economia vs\. média cotada:")).filter(visible=True).first
    await expect(alvo).to_be_visible()
    corpo = txt(await page.locator("body").inner_text())
    assert "R$ 47,04" in corpo and "488,76" not in corpo, corpo[:600]
    await page.screenshot(path=str(SHOTS / "trial.png"))

def finalizada(reg=True, triplicar=False, **kw):
    s = base(status="finalizada", **kw)
    if reg: s.db["cotacao_economias"].append(registro(C1, "2026-12-18T15:00:00+00:00", [P1]))
    if triplicar:
        for p in s.db["precos"]: p["preco"] *= 3
    return s

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(headless=True)
        for larg, alt, esc in ((1280, 1800, False), (1280, 1800, True), (411, 771, False), (411, 771, True), (320, 640, False)):
            await run(b, f"1 finalização automática no Painel, congelada ({larg}px {'escuro' if esc else 'claro'})", auto_ok, sim=base(), largura=larg, altura=alt, escuro=esc)
        await run(b, "2 Nova cotação após a conclusão não finaliza de novo", nova_apos_conclusao, sim=base())
        await run(b, "3 falha na finalização: aviso e nenhuma comemoração", auto_falha, sim=base(finalizar="falha"))
        await run(b, "3b sessão sem permissão: aviso e nenhuma comemoração", auto_falha, sim=base(finalizar="sem-sessao"))
        await run(b, "4 finalizada sem registro de economia: calculada na hora", auto_sem_registro, sim=base(finalizar="sem-registro"), largura=411, altura=771)
        s = base(); s.rpc["finalizar_cotacao"] = lambda body: {"finalizada": False, "status": "finalizada"}
        await run(b, "5 tentativa repetida (já finalizada em outro aparelho): sem erro", repetida, sim=s)
        await run(b, "6 compra antiga sem registro: calculada na hora, sem gravação", antiga, sim=finalizada(reg=False))
        s = finalizada(); s.db["cotacao_economias"][0].update(economia=999, pedidos_ids=["outro"])
        await run(b, "7 registro incompatível com os pedidos: não é usado", incompat, sim=s)
        s = finalizada(); s.fail_tables.add("cotacao_economias")
        await run(b, "8 falha na leitura do registro: calculada na hora", leitura_falha, sim=s)
        await run(b, "9 reabertura preserva o histórico, usa cálculo atual e nova finalização gera novo registro", reabrir, sim=finalizada(triplicar=True))
        s = finalizada(triplicar=True, trial=True)
        from datetime import datetime, timezone, timedelta
        s.rpc["get_user_plan"] = lambda body: {**plano(True), "current_period_end": (datetime.now(timezone.utc) + timedelta(days=3, hours=12)).isoformat()}
        s.db["cotacoes"][0]  # compra finalizada com registro; preços atuais triplicados
        await run(b, "10 cartão do período de teste usa o valor congelado", trial, sim=s, largura=411, altura=771)
        await b.close()
asyncio.run(main())
