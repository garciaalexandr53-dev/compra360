import asyncio, copy, re, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "etapa-b" / "navegador"))
from playwright.async_api import async_playwright, expect
from cenario import *
from painel_util import run, SHOTS

def dados():
    s=base(status='finalizada')
    s.db['cotacao_produtos']=[]; s.db['precos']=[]; s.db['pedidos']=[]; s.db['fornecedores']=[]; s.db['cotacao_fornecedores']=[]
    c2={**s.db['cotacoes'][0], 'id':'cot-2','created_at':'2026-12-17T10:00:00Z','finalizada_at':'2026-12-17T15:00:00Z'}
    s.db['cotacoes'].append(c2)
    for i in range(1,8):
        f={'id':f'f-{i}', 'nome':f'Fornecedor {i} Distribuição', 'user_id':UID}
        s.db['fornecedores'].append(f)
        s.db['cotacao_fornecedores'].append({'id':f'cf-{i}','cotacao_id':C1,'fornecedor_id':f['id'],'status_envio':'enviado','fornecedores':f})
        s.db['pedidos'].append({'id':f'pedido-{i}','cotacao_id':C1,'fornecedor_id':f['id'],'status':'enviado','total':800-i*100,'itens':None,'loja_id':L1,'numero':i,'versao':1,'enviado_at':'2026-12-18T14:00:00Z','created_at':'2026-12-18T13:00:00Z','fornecedores':f})
    for j,c in enumerate(s.db['cotacoes']):
        for i in range(1,9 if j==0 else 8):
            cid=f'cp-{j}-{i}'; name=f'Produto {i} embalagem comparável' if i<8 else 'Produto com amostra única'
            s.db['cotacao_produtos'].append({'id':cid,'cotacao_id':c['id'],'nome':name,'produto_id':None,'produtos':None,'quantidade':1,'tipo_embalagem':'UN','fator_embalagem':1})
            s.db['precos'].append({'id':f'pr-{j}-{i}','cotacao_produto_id':cid,'fornecedor_id':f'f-{min(i,7)}','preco':10*(1+i*.1*j),'fornecedores':s.db['fornecedores'][min(i,7)-1]})
    return s

async def check(s,page):
    await page.goto('http://localhost:8080/historico',wait_until='domcontentloaded')
    await page.get_by_role('tab',name=re.compile('Insights')).click()
    await expect(page.get_by_test_id('kpi-total-periodo')).to_have_text(re.compile(r'R\$\s*2\.800,00'))
    await expect(page.get_by_test_id('kpi-ticket-medio')).to_have_text(re.compile(r'R\$\s*2\.800,00'))
    economia=page.get_by_test_id('economia-acumulada')
    await expect(page.get_by_test_id('economia-origem')).to_be_visible()
    original=await economia.inner_text()
    rk=page.locator('div.bg-card').filter(has=page.get_by_role('heading',name='Ranking de fornecedores',exact=True))
    for i in range(1,6): await expect(rk.get_by_text(f'Fornecedor {i} Distribuição',exact=True).filter(visible=True)).to_be_visible()
    await expect(rk.get_by_text('Fornecedor 6 Distribuição',exact=True)).to_have_count(0)
    await page.get_by_role('button',name='Ver mais fornecedores (2)',exact=True).click()
    await expect(rk.get_by_text('Fornecedor 7 Distribuição',exact=True).filter(visible=True)).to_be_visible()
    await page.get_by_role('button',name='Recolher fornecedores',exact=True).click()
    await expect(rk.get_by_text('Fornecedor 6 Distribuição',exact=True)).to_have_count(0)
    var=page.get_by_role('region',name='Variação de preços por produto',exact=True)
    visible=var.get_by_test_id('variacao-produto').filter(visible=True)
    await expect(visible).to_have_count(5)
    names=[await x.inner_text() for x in await visible.all()]
    assert [x.split('\n')[0] for x in names]==[f'Produto {i} embalagem comparável' for i in (7,6,5,4,3)],names
    await page.get_by_role('button',name='Ver mais produtos (2)',exact=True).click()
    await expect(visible).to_have_count(7)
    await page.get_by_role('button',name='Recolher produtos',exact=True).click()
    await expect(visible).to_have_count(5)
    single=page.get_by_role('button',name='Produtos sem comparativo de preços (1)',exact=True)
    await expect(single).to_have_attribute('aria-expanded','false')
    await single.click()
    await expect(var.get_by_text('Produto com amostra única',exact=True).filter(visible=True)).to_be_visible()
    await expect(single).to_have_attribute('aria-expanded','true')
    await var.screenshot(path=str(SHOTS/f'produtos_{page.viewport_size["width"]}_{await page.evaluate("document.documentElement.classList.contains(\"dark\")")}.png'))
    await single.click()
    await expect(visible).to_have_count(5)
    assert await economia.inner_text()==original
    assert not [x for x in s.calls if x[0] in ('PATCH','PUT','DELETE') or (x[0]=='RPC' and x[1]=='finalizar_cotacao')],s.calls
    assert await page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1')
    await rk.screenshot(path=str(SHOTS/f'ranking_{page.viewport_size["width"]}_{await page.evaluate("document.documentElement.classList.contains(\"dark\")")}.png'))
    await page.get_by_test_id('insights-indicadores').screenshot(path=str(SHOTS/f'grade_{page.viewport_size["width"]}_{await page.evaluate("document.documentElement.classList.contains(\"dark\")")}.png'))
    await page.get_by_role('tab',name='Por Cotação',exact=True).click()
    await expect(page.get_by_role('tab',name='Por Cotação',exact=True)).to_have_attribute('aria-selected','true')

async def listas_curtas(s,page):
    await page.goto('http://localhost:8080/historico',wait_until='domcontentloaded')
    await page.get_by_role('tab',name=re.compile('Insights')).click()
    await expect(page.get_by_test_id('kpi-total-periodo')).to_have_text(re.compile(r'R\$\s*700,00'))
    await expect(page.get_by_role('button',name=re.compile('Ver mais fornecedores'))).to_have_count(0)
    await expect(page.get_by_role('button',name=re.compile('Ver mais produtos'))).to_have_count(0)
    var=page.get_by_role('region',name='Variação de preços por produto',exact=True)
    await expect(var.get_by_text('Sem dados suficientes para comparação.',exact=True)).to_be_visible()
    await page.get_by_role('button',name='Produtos sem comparativo de preços (1)',exact=True).click()
    await expect(var.get_by_text('Produto com amostra única',exact=True).filter(visible=True)).to_be_visible()

async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(headless=True)
        for w,h in ((1280,1800),(411,839),(320,740)):
            for dark in (False,True): await run(b,f'Insights {w}px {dark}',check,sim=dados(),largura=w,altura=h,escuro=dark)
        for w,h in ((1280,1800),(320,740)):
            s=dados(); s.db['pedidos']=s.db['pedidos'][:1]
            s.db['cotacao_produtos']=[x for x in s.db['cotacao_produtos'] if x['nome']=='Produto com amostra única']
            ids={x['id'] for x in s.db['cotacao_produtos']}; s.db['precos']=[x for x in s.db['precos'] if x['cotacao_produto_id'] in ids]
            await run(b,f'Listas curtas e apenas uma amostra {w}px',listas_curtas,sim=s,largura=w,altura=h)
        await b.close()
asyncio.run(main())
