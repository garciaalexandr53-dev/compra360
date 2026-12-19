import asyncio, re, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'etapa-b' / 'navegador'))
from cenario import base, abrir, C1, R1, FA, FB
from playwright.async_api import async_playwright, expect
OUT=Path('/tmp/browser/historico-abas')
OUT.mkdir(parents=True, exist_ok=True)

def dados():
    s=base(status='finalizada')
    s.db['cotacoes'][0]['nome']='Compra simulada'
    for cp in s.db['cotacao_produtos']:
        cp['cotacoes']={'nome':'Compra simulada','created_at':s.db['cotacoes'][0]['created_at'],'status':'finalizada'}
    for p in s.db['precos']:
        p['fornecedores']={'nome': 'ADEGA BRASIL' if p['fornecedor_id']==FA else 'DISTRIBUIDORA SUL' if p['fornecedor_id']==FB else 'TERCEIRO'}
    # Segunda cotação com preços maiores: seu menor também deve ser mantido.
    cp={**s.db['cotacao_produtos'][0], 'id':'cp-segundo','cotacao_id':'cot-segunda','quantidade':2,
        'cotacoes':{'nome':'Compra anterior','created_at':'2026-12-17T10:00:00Z','status':'finalizada'}}
    s.db['cotacao_produtos'].append(cp)
    for n in range(30):
        s.db['precos'].append({'id':f'preco-extra-{n}','cotacao_produto_id':'cp-segundo','fornecedor_id':f'f-extra-{n}',
            'preco':10 if n<2 else 10+n, 'fornecedores':{'nome':f'Fornecedor {n:02}'}})
    return s

async def check(browser,width,dark):
    s=dados(); ctx,page=await abrir(browser,s,largura=width,altura=1800 if width==1280 else 771,escuro=dark)
    page.on('console',lambda m: print('CONSOLE:',m.text) if m.type=='error' else None)
    try:
        await page.goto('http://localhost:8080/historico',wait_until='domcontentloaded')
        await expect(page.get_by_test_id('total-pedido')).to_have_text(re.compile(r'R\$\s173,82'))
        await expect(page.get_by_text('Total em pedidos',exact=True)).to_be_visible()
        await page.get_by_role('button',name='Ações da cotação Compra simulada',exact=True).click()
        await expect(page.get_by_role('menuitem',name='Remover cotação',exact=True)).to_be_visible()
        await expect(page.get_by_role('alertdialog')).to_have_count(0)
        await page.get_by_role('menuitem',name='Remover cotação',exact=True).click()
        dlg=page.get_by_role('alertdialog')
        await expect(dlg.get_by_role('heading',name='Remover "Compra simulada"?',exact=True)).to_be_visible()
        await dlg.get_by_role('button',name='Cancelar',exact=True).click()
        await expect(dlg).to_have_count(0)
        await page.keyboard.press('Escape')
        await expect(page.get_by_text('SALVAR / COMPARTILHAR',exact=True)).to_have_count(0)
        await page.screenshot(path=str(OUT/f'cotacoes_{width}_{dark}.png'))
        await page.get_by_role('tab',name='Buscar Item',exact=True).click()
        await page.get_by_placeholder('Buscar produto (ex: Detergente)...').fill('Limpa')
        group=page.get_by_role('button',name=re.compile(r'^Limpa Estofado 300 ml'))
        await expect(group).to_contain_text('33 registro(s)')
        await group.click()
        await expect(group).to_have_attribute('aria-expanded','true')
        panel=page.get_by_role('tabpanel',name='Buscar Item',exact=True)
        active=panel.locator('div.md\\:hidden' if width<768 else 'div.hidden.md\\:block')
        await expect(active.get_by_text('Preço unitário',exact=True)).to_have_count(25 if width<768 else 1)
        await expect(active.get_by_text('Total cotado',exact=True)).to_have_count(25 if width<768 else 1)
        await expect(active.get_by_text(re.compile(r'^R\$\s59,88$'))).to_be_visible()
        await expect(active.get_by_text(re.compile(r'Fator: 12 unidades por embalagem'))).to_have_count(25)
        await expect(page.get_by_text('Mostrando 25 de 33',exact=True)).to_be_visible()
        await page.get_by_role('button',name='Carregar mais (8)',exact=True).click()
        await expect(active.get_by_text('Fornecedor 29',exact=True)).to_be_visible()
        await page.get_by_role('button',name='Menores por cotação',exact=True).click()
        await expect(group).to_contain_text('3 registro(s)')
        await expect(active.get_by_text('Menor da cotação',exact=True)).to_have_count(3)
        await expect(active.get_by_text('Fornecedor 00',exact=True)).to_be_visible()
        await expect(active.get_by_text('Fornecedor 01',exact=True)).to_be_visible()
        await expect(active.get_by_text('Fornecedor 29',exact=True)).to_have_count(0)
        await expect(active.get_by_text(re.compile(r'^R\$\s240,00$'))).to_have_count(2)
        await page.screenshot(path=str(OUT/f'itens_{width}_{dark}.png'))
        await group.click(); await expect(group).to_have_attribute('aria-expanded','false')
        await group.click(); await expect(active.get_by_text('Menor da cotação',exact=True)).to_have_count(3)
        await page.get_by_role('button',name='Todos os preços',exact=True).click()
        await expect(group).to_contain_text('33 registro(s)')
        await expect(active.get_by_text('Fornecedor 29',exact=True)).to_be_visible()
        assert await page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1')
        writes=[c for c in s.calls if c[0] in ('POST','PATCH','DELETE') and not c[1].startswith('/functions/')]
        assert not writes,writes
        assert not page.erros,page.erros
        print(f'OK {width}px {"escuro" if dark else "claro"}: menu, cancelamento, preços, fatores, empates, paginação e expansão')
    except Exception:
        print(await page.locator('body').aria_snapshot()); await page.screenshot(path=str(OUT/'failure.png')); raise
    finally: await ctx.close()

async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(headless=True)
        for w in (1280,411,320):
            for d in (False,True): await check(b,w,d)
        await b.close()
asyncio.run(main())
