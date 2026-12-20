import asyncio, re, copy, json
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright, expect
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'etapa-b' / 'navegador'))
from cenario import *
B='http://localhost:8080'
SHOTS=Path('/tmp/browser/protecao/screenshots')
SHOTS.mkdir(parents=True,exist_ok=True)
ENC='Esta compra já foi finalizada. Reabra a cotação no Painel para alterar ou reenviar pedidos.'

def preparar(modo='ok'):
    s=base(pedido_status='rascunho')
    for cf in s.db['cotacao_fornecedores']: cf['status_envio']='pendente'
    s.modo_envio=modo
    def enviar(p):
        if s.modo_envio=='falha': return (400, {'message':'Falha simulada ao salvar o pedido','code':'XX000'})
        if s.modo_envio=='encerrada': return {'gravado':False,'motivo':'cotacao_encerrada','status':'finalizada'}
        ex=next((x for x in s.db['pedidos'] if x['fornecedor_id']==p['_fornecedor_id']),None)
        if not ex:
            ex={'id':P2,'numero':2,'created_at':'2026-01-01T10:00:00Z','versao':1}
            s.db['pedidos'].append(ex)
        ex.update(total=p['_total'],itens=p['_itens'],condicoes=p['_condicoes'],status='enviado',enviado_at=now_iso(),cotacao_id=C1,fornecedor_id=p['_fornecedor_id'])
        return {**ex,'gravado':True,'atualizado':p['_atualizado']}
    s.rpc['enviar_pedido']=enviar
    def registrar(p):
        for cf in s.db['cotacao_fornecedores']:
            if cf['fornecedor_id']==p['_fornecedor_id']: cf['status_envio']='enviado'
        return 'envio-teste'
    s.rpc['registrar_envio_fornecedor']=registrar
    return s

async def contexto(b,s,w,dark=False):
    c,p=await abrir(b,s,largura=w,altura=1800 if w==1280 else 850,escuro=dark)
    await p.add_init_script('window.aberturas=[]; window.open=(u)=>{window.aberturas.push(u);return {closed:false}}')
    return c,p

async def fila(p):
    await p.goto(B+'/analise',wait_until='domcontentloaded')
    await p.get_by_role('button',name='Aplicar automaticamente',exact=True).click()
    await expect(p.get_by_test_id('botao-enviar-pedidos')).to_be_visible()
    await p.get_by_test_id('botao-enviar-pedidos').click()
    return p.get_by_role('dialog',name='Enviar pedidos',exact=True)

async def caso(b,modo,w,dark=False):
    s=preparar(modo);c,p=await contexto(b,s,w,dark)
    try:
        d=await fila(p)
        await d.get_by_role('button',name='Enviar',exact=True).click()
        if modo=='ok':
            await expect(d.get_by_text('1 de 1 pedido enviado',exact=True)).to_be_visible()
            assert len([x for x in s.calls if x[1]=='registrar_envio_fornecedor'])==1
            assert len(await p.evaluate('window.aberturas'))==1
        elif modo=='falha':
            await expect(p.get_by_text('Falha simulada ao salvar o pedido',exact=True)).to_be_visible()
            await expect(d.get_by_text('0 de 1 pedido enviado',exact=True)).to_be_visible()
            assert not [x for x in s.calls if x[1]=='registrar_envio_fornecedor']
            assert not await p.evaluate('window.aberturas')
        else:
            await expect(p.get_by_text(ENC,exact=True)).to_be_visible()
            await expect(d).to_have_count(0)
            assert not [x for x in s.calls if x[1]=='registrar_envio_fornecedor']
            assert not await p.evaluate('window.aberturas')
        assert not p.erros,p.erros
        await p.screenshot(path=str(SHOTS/f'{modo}-{w}-{dark}.png'))
        print('OK fila',modo,w,dark)
    except Exception:
        print(await p.locator('body').aria_snapshot()); print(s.calls[-10:]); raise
    finally: await c.close()

async def segundo_aparelho(b,w):
    s=preparar();c,p=await contexto(b,s,w)
    try:
        await fila(p)
        s.db['cotacoes'][0].update(status='finalizada',finalizada_at=now_iso())
        await p.evaluate('window.dispatchEvent(new Event("focus"))')
        await expect(p.get_by_text(ENC,exact=True)).to_be_visible()
        await expect(p.get_by_role('dialog',name='Enviar pedidos',exact=True)).to_have_count(0)
        assert not [x for x in s.calls if x[1]=='enviar_pedido']
        print('OK segundo aparelho/foco',w)
    except Exception:
        print(await p.locator('body').aria_snapshot());raise
    finally: await c.close()

async def matriz(b,w):
    s=preparar();c,p=await contexto(b,s,w)
    try:
        await p.goto(B+'/cotacao',wait_until='domcontentloaded')
        campo=p.get_by_role('textbox',name='Preço de Limpa Estofado 300 ml — ADEGA BRASIL',exact=True)
        await expect(campo).to_be_visible()
        s.db['cotacoes'][0]['status']='finalizada'
        await campo.fill('6,00')
        await campo.press('Tab')
        await expect(p.get_by_text(ENC,exact=True)).to_be_visible()
        assert not [x for x in s.calls if x[0]=='PATCH' and x[1]=='precos'],s.calls
        assert not p.erros,p.erros
        print('OK matriz rejeita alteração em aba antiga',w)
    except Exception:
        print(await p.locator('body').aria_snapshot());raise
    finally: await c.close()

async def cancelado(b,w):
    s=preparar();s.db['pedidos'][0].update(status='recebido',itens=[{'produto':'Outro item','total':173.82}],enviado_at=now_iso())
    c,p=await contexto(b,s,w)
    p.on('dialog',lambda d:d.dismiss())
    try:
        d=await fila(p)
        await d.get_by_role('button',name='Enviar',exact=True).click()
        await expect(d.get_by_role('button',name='Enviar',exact=True)).to_be_enabled()
        assert not [x for x in s.calls if x[1] in ('enviar_pedido','registrar_envio_fornecedor')]
        assert not await p.evaluate('window.aberturas')
        print('OK reenvio de conferido cancelado',w)
    except Exception:
        print(await p.locator('body').aria_snapshot());raise
    finally: await c.close()

async def fornecedor(b,w,race=False):
    s=preparar();s.rpc['get_supplier_info']=lambda _: [{'id':FA,'nome':'ADEGA BRASIL'}]
    s.rpc['get_cotacao_status_for_supplier']=lambda _: [{'cotacao_id':C1,'status':s.db['cotacoes'][0]['status'],'loja_nome':'Loja Simulada Centro','prazo_resposta':None}]
    s.rpc['get_supplier_cotacao_produtos']=lambda _: [{'id':R1,'produto_nome':'Limpa Estofado 300 ml','quantidade':1,'fator_embalagem':12,'produto_embalagem':'CX'}]
    s.rpc['get_supplier_existing_prices']=lambda _: []
    s.rpc['get_supplier_onboarding_state']=lambda _: []
    s.rpc['marcar_cotacao_visualizada']=lambda _: True
    original=s.handle
    async def handler(route):
        if '/functions/v1/submit-precos' in route.request.url:
            s.calls.append(('FUNCTION','submit-precos',{}))
            return await route.fulfill(status=409,headers={'access-control-allow-origin':'*','content-type':'application/json'},body=json.dumps({'error':'Esta cotação já foi finalizada e não está mais aceitando preços.','code':'C360F'}))
        await original(route)
    s.handle=handler
    c,p=await contexto(b,s,w)
    try:
        await p.goto(B+'/fornecedor/tok-a',wait_until='domcontentloaded')
        await expect(p.get_by_role('button',name='❌ Sem itens',exact=True)).to_be_visible()
        if not race: s.db['cotacoes'][0]['status']='finalizada'
        await p.get_by_role('button',name='❌ Sem itens',exact=True).click()
        await expect(p.get_by_role('heading',name='Cotação encerrada',exact=True)).to_be_visible()
        assert len([x for x in s.calls if x[1]=='submit-precos'])==int(race)
        assert not p.erros,p.erros
        await p.screenshot(path=str(SHOTS/f'fornecedor-{w}-{race}.png'))
        print('OK fornecedor',w,'race',race)
    except Exception:
        print(await p.locator('body').aria_snapshot());raise
    finally:await c.close()

async def exclusao(b):
    s=base(status='finalizada');c,p=await contexto(b,s,411)
    try:
        await p.goto(B+'/historico',wait_until='domcontentloaded')
        await p.get_by_role('button',name='Ações da cotação Cotação simulada',exact=True).click()
        await p.get_by_role('menuitem',name='Remover cotação',exact=True).click()
        d=p.get_by_role('alertdialog')
        await expect(d.get_by_role('heading',name='Remover "Cotação simulada"?',exact=True)).to_be_visible()
        await d.get_by_role('button',name='Remover',exact=True).click()
        await expect(p.get_by_text('Cotação removida!',exact=True)).to_be_visible()
        deletes=[x for x in s.calls if x[0]=='DELETE']
        assert len(deletes)==1 and deletes[0][1]=='cotacoes',deletes
        print('OK exclusão do Histórico em uma operação com confirmação')
    except Exception:
        print(await p.locator('body').aria_snapshot());raise
    finally: await c.close()

async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(headless=True)
        for w,d in [(1280,False),(411,True)]:
            for m in ['ok','falha','encerrada']: await caso(b,m,w,d)
            await segundo_aparelho(b,w)
            await matriz(b,w)
            await cancelado(b,w)
            await fornecedor(b,w)
            await fornecedor(b,w,True)
        await exclusao(b)
        await b.close()
asyncio.run(main())
