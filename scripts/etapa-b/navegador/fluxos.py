import asyncio, re, copy
from pathlib import Path
from playwright.async_api import async_playwright, expect
from cenario import *
from painel_util import run, fin, SHOTS
B = "http://localhost:8080"
FALHA = "Não foi possível finalizar a compra. Tente novamente."
# gravação direta de finalização ou de marcação de envio, fora da operação única
diretas = lambda s: [c for c in s.calls if c[0] in ("PATCH", "DELETE") and (c[1] == "cotacoes" or (c[1] == "pedidos" and (c[2] or {}).get("status") != "rascunho"))]

def sim_analise(**kw):
    s = base(pedido_status="rascunho", **kw)
    s.db["pedidos"].append({**copy.deepcopy(s.db["pedidos"][0]), "id": P2, "fornecedor_id": FB, "numero": 2, "total": 50, "fornecedores": {"nome": "DISTRIBUIDORA SUL"}})
    return s

async def concluir(page):
    await page.goto(B + "/analise", wait_until="domcontentloaded")
    await page.get_by_role("button", name="Aplicar automaticamente").click()
    await page.get_by_test_id("botao-enviar-pedidos").click()
    await page.get_by_role("button", name=re.compile("^(Encerrar|Concluir compra)$")).click()

# Atenção: desde o envio em duas etapas (scripts/trava-finalizada) a conclusão não marca mais
# rascunhos como enviados; as expectativas de analise_ok sobre a marcação precisam ser revistas
# na validação final antes da publicação.
async def analise_ok(s, page):
    await concluir(page)
    await expect(page.get_by_role("heading", name="Compra finalizada!")).to_be_visible()
    assert page.url.endswith("/dashboard"), page.url
    f = fin(s); assert len(f) == 1 and f[0][2]["_marcar_pedidos_enviados"] is True, f
    assert not diretas(s), diretas(s)   # nada de finalizar e marcar em passos separados
    st = {p["id"]: p["status"] for p in s.db["pedidos"] if p["id"] in (P1, P2)}
    assert st == {P1: "enviado", P2: "rascunho"}, st   # só o pedido do fornecedor com envio registrado
    e = [x for x in s.db["cotacao_economias"] if x["vigente"]]
    assert len(e) == 1 and e[0]["pedidos_ids"] == [P1], e
    await expect(page.get_by_test_id("economia-conclusao")).to_contain_text("47,04")
    await expect(page.get_by_test_id("economia-origem")).to_have_count(0)
    await page.screenshot(path=str(SHOTS / f"analise_conclusao_{page.viewport_size['width']}.png"))

async def analise_falha(s, page):
    await concluir(page)
    await expect(page.get_by_text(FALHA)).to_be_visible()
    assert "/analise" in page.url, page.url
    assert s.db["cotacoes"][0]["status"] == "ativa" and all(p["status"] == "rascunho" for p in s.db["pedidos"]) and not diretas(s) and not s.db["cotacao_economias"]

async def analise_repetida(s, page):
    await concluir(page)
    await expect(page.get_by_role("heading", name=re.compile("."), level=1).filter(visible=True).first).to_be_visible()
    await expect(page.get_by_text(FALHA)).to_have_count(0)
    assert page.url.endswith("/dashboard"), page.url

async def nova_na_revisao(page):
    await page.goto(B + "/cotacao", wait_until="domcontentloaded")
    await page.get_by_role("button", name="Mais", exact=True).click()
    await page.get_by_role("menuitem", name="Nova cotação").click()
    await page.get_by_text("Manter apenas os produtos", exact=True).click()
    await page.get_by_label("Sem prazo definido").check()
    await page.get_by_role("button", name="Iniciar nova cotação", exact=True).click()
    try: await page.get_by_role("button", name="Entendi, continuar", exact=True).click(timeout=3000)
    except Exception: pass

async def revisao_ok(s, page):
    await nova_na_revisao(page)
    await expect(page.get_by_text(re.compile("Nova cotação iniciada"))).to_be_visible()
    f = fin(s); assert len(f) == 1 and f[0][2]["_marcar_pedidos_enviados"] is False, f
    assert [c["status"] for c in s.db["cotacoes"]] == ["finalizada", "ativa"] and not diretas(s)
    assert len([x for x in s.db["cotacao_economias"] if x["vigente"]]) == 1

async def revisao_falha(s, page):
    await nova_na_revisao(page)
    await expect(page.get_by_text(FALHA)).to_be_visible()
    assert [c["status"] for c in s.db["cotacoes"]] == ["ativa"], "nova cotação não pode nascer com a anterior ainda aberta"

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(headless=True)
        await run(b, "11 Concluir compra na Análise: marcação autorizada e finalização em uma operação (1280px)", analise_ok, sim=sim_analise())
        await run(b, "11 Concluir compra na Análise (411px escuro)", analise_ok, sim=sim_analise(), largura=411, altura=771, escuro=True)
        await run(b, "12 falha ao concluir na Análise: aviso, permanece na tela, nada gravado", analise_falha, sim=sim_analise(finalizar="falha"))
        s = sim_analise(); s.rpc["finalizar_cotacao"] = lambda body: {"finalizada": False, "status": "finalizada"}
        await run(b, "13 conclusão repetida na Análise: segue ao Painel sem erro", analise_repetida, sim=s)
        await run(b, "14 Nova cotação na Revisão: finaliza pela operação única e cria a nova", revisao_ok, sim=base())
        await run(b, "15 falha na Revisão: aviso e nenhuma cotação nova", revisao_falha, sim=base(finalizar="falha"))
        await b.close()
asyncio.run(main())
