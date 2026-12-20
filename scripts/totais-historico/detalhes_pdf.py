import asyncio
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

from playwright.async_api import async_playwright, expect
from pypdf import PdfReader

sys.path.insert(0, "/dev-server/scripts/etapa-b/navegador")
from cenario import base, abrir, C1, FA, FB, ITENS, UID, L1

OUT = Path("/tmp/browser/historico-detalhes-pdf")
SHOTS = OUT / "screenshots"
DL = OUT / "downloads"
LOGO = OUT / "logo.png"
for folder in (SHOTS, DL):
    folder.mkdir(parents=True, exist_ok=True)
if not LOGO.exists():
    urllib.request.urlretrieve(
        "https://gkokwhkpjfozhtgfcrhz.supabase.co/storage/v1/object/public/logoatualizada//logo-completa.png",
        LOGO,
    )

NOMES = {FA: "ADEGA BRASIL", FB: "DISTRIBUIDORA SUL", "f-c": "TERCEIRO FORNECEDOR"}
FORNS = [
    ("f-g-a", "Distribuidora Grande A"),
    ("f-g-b", "Fornecedor com Nome Completo Bastante Longo B"),
    ("f-g-c", "Atacado Grande C"),
    ("f-g-d", "Fornecedora Grande D"),
]
C_GRANDE = "c0000000-0000-4000-8000-000000000002"
C_ANTIGA = "c0000000-0000-4000-8000-000000000003"


def dados():
    s = base(status="finalizada")
    s.db["cotacoes"][0]["nome"] = "Compra pequena"
    for p in s.db["precos"]:
        p["fornecedores"] = {"id": p["fornecedor_id"], "nome": NOMES[p["fornecedor_id"]]}

    s.db["cotacoes"].append({
        **s.db["cotacoes"][0], "id": C_GRANDE,
        "nome": "Compra grande com sessenta produtos",
        "created_at": "2026-12-17T10:00:00+00:00", "finalizada_at": "2026-12-17T15:00:00+00:00",
    })
    for fid, nome in FORNS:
        s.db["fornecedores"].append({"id": fid, "nome": nome, "telefone": "5544999999999", "token": fid, "user_id": UID, "pedido_minimo": 0})
    itens_por_fornecedor = {fid: [] for fid, _ in FORNS}
    for i in range(60):
        cp_id = f"cp-grande-{i:03d}"
        fator = (1, 6, 12, 24)[i % 4]
        embalagem = "UN" if fator == 1 else "CX"
        qtd = i % 3 + 1
        nome = f"Produto {i + 1:02d} com nome completo para conferir quebra de linha no relatório"
        s.db["cotacao_produtos"].append({
            "id": cp_id, "cotacao_id": C_GRANDE, "produto_id": None, "catalogo_mestre_id": None,
            "nome": nome, "ean": None, "quantidade": qtd, "tipo_embalagem": embalagem,
            "fator_embalagem": fator, "produtos": None,
        })
        for j, (fid, forn_nome) in enumerate(FORNS):
            preco = round(2.5 + i * 0.37 + j * 0.4, 2)
            s.db["precos"].append({
                "id": f"pr-grande-{i}-{j}", "cotacao_produto_id": cp_id, "fornecedor_id": fid,
                "preco": preco, "updated_at": "2026-12-17T11:00:00Z",
                "fornecedores": {"id": fid, "nome": forn_nome},
            })
            if i % 4 == j:
                itens_por_fornecedor[fid].append({
                    "produto": nome, "embalagem": embalagem, "quantidade": qtd, "fator": fator,
                    "preco": preco, "total": round(qtd * fator * preco, 2), "cotacao_produto_id": cp_id,
                })
    for j, (fid, nome) in enumerate(FORNS):
        itens = itens_por_fornecedor[fid]
        s.db["pedidos"].append({
            "id": f"ped-grande-{j}", "cotacao_id": C_GRANDE, "fornecedor_id": fid, "status": "enviado",
            "total": round(sum(x["total"] for x in itens), 2), "itens": itens, "numero": j + 2,
            "versao": 1, "loja_id": L1, "condicoes": None, "enviado_at": "2026-12-17T14:00:00+00:00",
            "created_at": "2026-12-17T13:00:00+00:00", "fornecedores": {"nome": nome},
        })

    s.db["cotacoes"].append({
        **s.db["cotacoes"][0], "id": C_ANTIGA, "nome": "Compra antiga sem lista gravada",
        "created_at": "2026-12-10T10:00:00+00:00", "finalizada_at": "2026-12-10T15:00:00+00:00",
    })
    for i, original in enumerate([x for x in s.db["cotacao_produtos"] if x["cotacao_id"] == C1]):
        cp_id = f"cp-antiga-{i + 1}"
        s.db["cotacao_produtos"].append({**original, "id": cp_id, "cotacao_id": C_ANTIGA})
        for j, (fid, preco) in enumerate(((FA, 4.99 if i == 0 else 20.0), (FB, 5.50 if i == 0 else 18.99))):
            s.db["precos"].append({
                "id": f"pr-antiga-{i}-{j}", "cotacao_produto_id": cp_id, "fornecedor_id": fid,
                "preco": preco, "updated_at": "2026-12-10T11:00:00Z",
                "fornecedores": {"id": fid, "nome": NOMES[fid]},
            })
    for j, (fid, total) in enumerate(((FA, 46.52), (FB, 100.0))):
        s.db["pedidos"].append({
            "id": f"ped-antiga-{j}", "cotacao_id": C_ANTIGA, "fornecedor_id": fid, "status": "enviado",
            "total": total, "itens": None, "numero": j + 6, "versao": 1, "loja_id": L1,
            "condicoes": None, "enviado_at": "2026-12-10T14:00:00+00:00",
            "created_at": "2026-12-10T13:00:00+00:00", "fornecedores": {"nome": NOMES[fid]},
        })

    original_handle = s.handle
    async def handle(route):
        if "logo-completa.png" in route.request.url:
            return await route.fulfill(
                status=200,
                headers={"content-type": "image/png", "access-control-allow-origin": "*"},
                body=LOGO.read_bytes(),
            )
        return await original_handle(route)
    s.handle = handle
    return s


def card(page, nome):
    return page.locator("div.bg-card").filter(has=page.get_by_text(nome, exact=True))


async def abrir_historico(page):
    await page.goto("http://localhost:8080/historico", wait_until="domcontentloaded")
    await expect(card(page, "Compra pequena").get_by_test_id("total-pedido")).to_be_visible()


async def abrir_cotacao(page, nome):
    a = card(page, nome)
    await a.get_by_text(nome, exact=True).click()
    await expect(a.get_by_test_id("pedidos-enviados")).to_be_visible()
    return a


def texto_pdf(path):
    return re.sub(r"\s+", " ", " ".join(p.extract_text() or "" for p in PdfReader(path).pages)).strip()


async def baixar_pdf(a, nome_arquivo, total, responderam, enviados, paginas_min=1):
    async with a.page.expect_download() as download_info:
        await a.get_by_role("button", name="PDF", exact=True).click()
    path = DL / nome_arquivo
    await (await download_info.value).save_as(path)
    reader = PdfReader(path)
    txt = texto_pdf(path)
    assert len(reader.pages) >= paginas_min, len(reader.pages)
    assert f"Fornecedores que responderam: {responderam}" in txt, txt[:1200]
    assert f"Fornecedores com pedido enviado: {enviados}" in txt, txt[:1200]
    assert all(x in txt for x in ("Produto", "Quantidade", "Preço unitário", "Subtotal")), txt[:1500]
    assert total in txt, txt[:1500]
    assert path.stat().st_size < 500_000, path.stat().st_size
    print(f"PDF OK {nome_arquivo}: {len(reader.pages)} páginas, {path.stat().st_size / 1024:.1f} KB")
    return path


async def validar_pequena_e_antiga(browser, width, dark, pdfs):
    s = dados()
    ctx, page = await abrir(browser, s, largura=width, altura=1800 if width == 1280 else 771, escuro=dark)
    page.on("console", lambda m: print("CONSOLE ERROR:", m.text) if m.type == "error" else None)
    try:
        await abrir_historico(page)
        a = card(page, "Compra pequena")
        ys = []
        for testid in ("produtos-count", "fornecedores-count", "total-pedido"):
            box = await a.get_by_test_id(testid).bounding_box()
            assert box
            ys.append(box["y"])
        assert max(ys) - min(ys) <= 1, ys
        await a.screenshot(path=str(SHOTS / f"card_{width}_{'dark' if dark else 'light'}.png"))

        a = await abrir_cotacao(page, "Compra pequena")
        pedidos = a.get_by_test_id("pedidos-enviados")
        referencia = a.get_by_test_id("referencia-cotada")
        assert (await pedidos.bounding_box())["y"] < (await referencia.bounding_box())["y"]
        await expect(a.get_by_text("Total (referência)", exact=True)).to_have_count(0)
        await expect(a.get_by_role("button", name="PDF", exact=True)).to_be_visible()
        await expect(a.get_by_role("button", name="Excel", exact=True)).to_be_visible()
        await expect(a.get_by_role("button", name="Imprimir", exact=True)).to_be_visible()
        grupo = pedidos.get_by_test_id("pedido-fornecedor")
        mobile = grupo.locator("div.md\\:hidden")
        desktop = grupo.locator("div.hidden.md\\:block")
        active = mobile if width < 768 else desktop
        inactive = desktop if width < 768 else mobile
        await expect(active).to_be_visible()
        await expect(inactive).to_be_hidden()
        await expect(active.get_by_text("Preço unitário", exact=True)).to_have_count(2 if width < 768 else 1)
        await expect(active.get_by_text("Subtotal", exact=True)).to_have_count(2 if width < 768 else 1)
        await expect(active.get_by_text("Limpa Estofado 300 ml", exact=True)).to_be_visible()
        await expect(active.get_by_text("Painel Led 24W", exact=True)).to_be_visible()
        assert "12 unidades" in await active.inner_text()
        assert await grupo.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        await pedidos.screenshot(path=str(SHOTS / f"pedidos_pequena_{width}_{'dark' if dark else 'light'}.png"))

        await a.get_by_role("button", name=re.compile(r"^Menores preços cotados")).click()
        await expect(a.get_by_text("Total (referência)", exact=True)).to_be_visible()
        await expect(a.get_by_test_id("grupos-referencia")).to_have_count(0)
        await a.get_by_role("button", name=re.compile(r"^Menores preços cotados")).click()
        await expect(a.get_by_text("Total (referência)", exact=True)).to_have_count(0)
        await a.get_by_role("button", name="Todos os preços recebidos", exact=True).click()
        await expect(a.get_by_text(re.compile(r"TERCEIRO FORNECEDOR: R\$\s*9,39")).first).to_be_visible()

        if width == 1280 and not dark:
            pdfs.append(await baixar_pdf(a, "pequena.pdf", "R$ 173,82", 3, 1))
        await a.get_by_text("Compra pequena", exact=True).click()

        old = await abrir_cotacao(page, "Compra antiga sem lista gravada")
        await expect(old.get_by_test_id("total-comprado")).to_contain_text("R$ 146,52")
        old_pedidos = old.get_by_test_id("pedidos-enviados")
        old_txt = re.sub(r"\s+", " ", await old_pedidos.inner_text())
        assert "R$ 46,52" in old_txt and "R$ 100,00" in old_txt
        assert "R$ 59,88" not in old_txt and "R$ 113,94" not in old_txt
        assert old_txt.count("A lista abaixo é apenas estimada") == 2
        assert "Preço unitário" in old_txt and "Subtotal" in old_txt
        assert await old_pedidos.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        await old_pedidos.screenshot(path=str(SHOTS / f"pedidos_antiga_{width}_{'dark' if dark else 'light'}.png"))
        if width == 1280 and not dark:
            pdfs.append(await baixar_pdf(old, "antiga.pdf", "R$ 146,52", 2, 2))
        assert await page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1")
        assert not page.erros, page.erros
        print(f"UI OK {width}px {'escuro' if dark else 'claro'}: alinhamento, pedidos, referências e compra antiga")
    except Exception:
        print("FAILED", page.url)
        print(await page.locator("body").aria_snapshot())
        await page.screenshot(path=str(SHOTS / f"failure_{width}_{dark}.png"))
        raise
    finally:
        await ctx.close()


async def validar_grande(browser, width, pdfs):
    s = dados()
    ctx, page = await abrir(browser, s, largura=width, altura=1800 if width == 1280 else 771, escuro=False)
    try:
        await abrir_historico(page)
        a = await abrir_cotacao(page, "Compra grande com sessenta produtos")
        pedidos = a.get_by_test_id("pedidos-enviados")
        await expect(pedidos.get_by_test_id("pedido-fornecedor")).to_have_count(4)
        if width < 768:
            await expect(pedidos.locator("div.md\\:hidden section")).to_have_count(60)
        else:
            await expect(pedidos.locator("tbody tr")).to_have_count(60)
        assert await pedidos.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        if width == 1280:
            total = sum(p["total"] for p in s.db["pedidos"] if p["cotacao_id"] == C_GRANDE)
            total_txt = f"R$ {total:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
            pdfs.append(await baixar_pdf(a, "grande.pdf", total_txt, 4, 4, paginas_min=3))
            primeiro = pedidos.get_by_test_id("pedido-fornecedor").first
            await primeiro.screenshot(path=str(SHOTS / "pedido_grande_desktop.png"))
        print(f"GRANDE OK {width}px: quatro fornecedores e sessenta produtos sem rolagem horizontal")
    except Exception:
        print(await page.locator("body").aria_snapshot())
        await page.screenshot(path=str(SHOTS / f"failure_grande_{width}.png"))
        raise
    finally:
        await ctx.close()


async def main():
    pdfs = []
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        for width, dark in ((1280, False), (1280, True), (411, False), (411, True), (320, False), (320, True)):
            await validar_pequena_e_antiga(browser, width, dark, pdfs)
        await validar_grande(browser, 1280, pdfs)
        await validar_grande(browser, 411, pdfs)
        await browser.close()
    for pdf in pdfs:
        subprocess.run(["pdftoppm", "-png", "-r", "110", str(pdf), str(DL / pdf.stem)], check=True)
    print("PDFs renderizados para inspeção visual")


asyncio.run(main())
