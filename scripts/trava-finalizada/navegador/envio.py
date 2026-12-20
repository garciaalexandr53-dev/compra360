"""Envio do pedido em duas etapas, no aplicativo real com o backend simulado em memória.
Nenhuma chamada chega ao banco do projeto e o WhatsApp é substituído por um registro local.
Importa a simulação de scripts/etapa-b/navegador. Rodar com o servidor de desenvolvimento ligado."""
import asyncio, copy, json, sys
from pathlib import Path
from playwright.async_api import async_playwright, expect
RAIZ = Path('/dev-server/scripts')
sys.path.insert(0, str(RAIZ / 'etapa-b' / 'navegador'))
from cenario import *
B = 'http://localhost:8080'
SHOTS = Path('/tmp/browser/envio-duas-etapas/screenshots'); SHOTS.mkdir(parents=True, exist_ok=True)
ENC = 'Esta compra já foi finalizada. Reabra a cotação no Painel para alterar ou reenviar pedidos.'
BLOQ = 'O WhatsApp não abriu, por isso este envio não foi registrado. Permita a abertura de novas janelas e tente novamente.'

def preparar(pedido_status='rascunho', envio='pendente', finalizar_no_registro=False):
    s = base(pedido_status=pedido_status)
    for cf in s.db['cotacao_fornecedores']: cf['status_envio'] = envio
    def enviar(p):
        cot = s.db['cotacoes'][0]
        if finalizar_no_registro and not p['_preparar']: cot.update(status='finalizada', finalizada_at=now_iso())
        if cot['status'] != 'ativa': return {'gravado': False, 'motivo': 'cotacao_encerrada', 'status': cot['status']}
        ex = next((x for x in s.db['pedidos'] if x['fornecedor_id'] == p['_fornecedor_id']), None)
        if not ex:
            if p['_pedido_id']: return {'gravado': False, 'motivo': 'pedido_alterado', 'atual': None}
            ex = {'id': P2, 'numero': 2, 'created_at': '2026-01-01T10:00:00Z', 'versao': 1, 'status': 'rascunho', 'enviado_at': None,
                  'cotacao_id': C1, 'fornecedor_id': p['_fornecedor_id'], 'total': p['_total'], 'itens': p['_itens'], 'condicoes': p['_condicoes']}
            s.db['pedidos'].append(ex)
            if p['_preparar']: return {**ex, 'gravado': False, 'preparado': True}
        elif ex['id'] != p['_pedido_id'] or ex['status'] != p['_base_status'] or ex.get('enviado_at') != p['_base_enviado_at']:
            return {'gravado': False, 'motivo': 'pedido_alterado', 'atual': ex}
        if p['_preparar']:
            if ex['status'] == 'rascunho': ex.update(total=p['_total'], itens=p['_itens'], condicoes=p['_condicoes'])
            return {**ex, 'gravado': False, 'preparado': True}
        ex.update(total=p['_total'], itens=p['_itens'], condicoes=p['_condicoes'], status='enviado', enviado_at=now_iso(),
                  versao=(ex.get('versao') or 1) + (1 if p['_atualizado'] else 0))
        return {**ex, 'gravado': True, 'atualizado': p['_atualizado']}
    s.rpc['enviar_pedido'] = enviar
    def registrar(p):
        for cf in s.db['cotacao_fornecedores']:
            if cf['fornecedor_id'] == p['_fornecedor_id']: cf['status_envio'] = 'enviado'
        return 'envio-teste'
    s.rpc['registrar_envio_fornecedor'] = registrar
    return s

chamadas = lambda s, nome: [x[2] for x in s.calls if x[1] == nome]

async def contexto(b, s, w, dark, abre=True):
    c, p = await abrir(b, s, largura=w, altura=1800 if w == 1280 else 850, escuro=dark)
    await p.add_init_script('window.aberturas=[]; window.whatsappAbre=%s; window.open=(u)=>{ if(!window.whatsappAbre) return null; window.aberturas.push(u); return {closed:false} }' % ('true' if abre else 'false'))
    return c, p

async def fila(p):
    await p.goto(B + '/analise', wait_until='domcontentloaded')
    await p.get_by_role('button', name='Aplicar automaticamente', exact=True).click()
    await expect(p.get_by_test_id('botao-enviar-pedidos')).to_be_visible()
    await p.get_by_test_id('botao-enviar-pedidos').click()
    return p.get_by_role('dialog', name='Enviar pedidos', exact=True)

async def rodar(b, nome, fn, w, dark, **kw):
    abre = kw.pop('abre', True)
    s = preparar(**kw); c, p = await contexto(b, s, w, dark, abre)
    try:
        await fn(s, p)
        assert not p.erros, p.erros
        await p.screenshot(path=str(SHOTS / f'{nome}-{w}.png'))
        print('OK', nome, w, 'escuro' if dark else 'claro')
    except Exception:
        print(await p.locator('body').aria_snapshot()); print(s.calls[-12:]); raise
    finally: await c.close()

async def sucesso(s, p):
    d = await fila(p)
    await d.get_by_role('button', name='Enviar', exact=True).click()
    await expect(d.get_by_text('1 de 1 pedido enviado', exact=True)).to_be_visible()
    env = chamadas(s, 'enviar_pedido')
    assert [e['_preparar'] for e in env] == [True, False], env
    assert len(chamadas(s, 'registrar_envio_fornecedor')) == 1 and len(await p.evaluate('window.aberturas')) == 1
    ped = [x for x in s.db['pedidos'] if x['fornecedor_id'] == env[0]['_fornecedor_id']]
    assert len(ped) == 1 and ped[0]['status'] == 'enviado', ped

async def bloqueado_e_nova_tentativa(s, p):
    d = await fila(p)
    await d.get_by_role('button', name='Enviar', exact=True).click()
    await expect(p.get_by_text(BLOQ, exact=True)).to_be_visible()
    await expect(d.get_by_text('0 de 1 pedido enviado', exact=True)).to_be_visible()
    env = chamadas(s, 'enviar_pedido')
    assert env and all(e['_preparar'] for e in env), env
    assert not chamadas(s, 'registrar_envio_fornecedor')
    f = env[0]['_fornecedor_id']
    ped = [x for x in s.db['pedidos'] if x['fornecedor_id'] == f]
    assert len(ped) == 1 and ped[0]['status'] == 'rascunho' and not ped[0].get('enviado_at'), ped
    numero = ped[0]['numero']
    await p.screenshot(path=str(SHOTS / f'bloqueado-aviso-{p.viewport_size["width"]}.png'))
    # nova tentativa, agora com a janela liberada
    await p.evaluate('window.whatsappAbre = true')
    await d.get_by_role('button', name='Enviar', exact=True).click()
    await expect(d.get_by_text('1 de 1 pedido enviado', exact=True)).to_be_visible()
    ped = [x for x in s.db['pedidos'] if x['fornecedor_id'] == f]
    assert len(ped) == 1 and ped[0]['status'] == 'enviado' and ped[0]['numero'] == numero, ped
    assert len(chamadas(s, 'registrar_envio_fornecedor')) == 1 and len(await p.evaluate('window.aberturas')) == 1

async def reenvio_bloqueado(s, p):
    antes = copy.deepcopy(s.db['pedidos'])
    d = await fila(p)
    await d.get_by_role('button', name='Reenviar', exact=True).click()
    await expect(p.get_by_text(BLOQ, exact=True)).to_be_visible()
    assert s.db['pedidos'] == antes, 'o pedido anterior mudou'
    assert not chamadas(s, 'enviar_pedido') and not chamadas(s, 'registrar_envio_fornecedor')

async def finalizada_antes_do_registro(s, p):
    d = await fila(p)
    await d.get_by_role('button', name='Enviar', exact=True).click()
    await expect(p.get_by_text(ENC, exact=True)).to_be_visible()
    await expect(d).to_have_count(0)
    assert not chamadas(s, 'registrar_envio_fornecedor')
    assert all(x['status'] == 'rascunho' for x in s.db['pedidos']), s.db['pedidos']

async def conclusao_nao_promove(s, p):
    # Rascunho de tentativa não concluída, com envio anterior registrado para o fornecedor.
    d = await fila(p)
    await d.get_by_role('button', name='Concluir compra', exact=True).click()
    await expect(p).to_have_url(B + '/dashboard')
    fin = chamadas(s, 'finalizar_cotacao')
    assert len(fin) == 1 and fin[0]['_marcar_pedidos_enviados'] is False, fin
    assert s.db['cotacoes'][0]['status'] == 'finalizada'
    assert all(x['status'] == 'rascunho' for x in s.db['pedidos']), s.db['pedidos']
    assert not [e for e in s.db['cotacao_economias'] if e['vigente']]

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(headless=True)
        for w, dark in [(411, True), (1280, False)]:
            await rodar(b, 'sucesso', sucesso, w, dark)
            await rodar(b, 'bloqueado-e-nova-tentativa', bloqueado_e_nova_tentativa, w, dark, abre=False)
            await rodar(b, 'reenvio-bloqueado', reenvio_bloqueado, w, dark, abre=False, pedido_status='enviado', envio='enviado')
            await rodar(b, 'finalizada-antes-do-registro', finalizada_antes_do_registro, w, dark, finalizar_no_registro=True)
        await rodar(b, 'conclusao-nao-promove', conclusao_nao_promove, 411, True, envio='enviado')
        await b.close()
if __name__ == "__main__":
    asyncio.run(main())
