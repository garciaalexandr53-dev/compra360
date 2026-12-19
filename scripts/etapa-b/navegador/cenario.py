import json
from sim import Sim, UID, REF, fake_session, now_iso

L1, L2 = "10000000-0000-4000-8000-000000000001", "10000000-0000-4000-8000-000000000002"
C1 = "c0000000-0000-4000-8000-000000000001"
FA, FB = "f0000000-0000-4000-8000-00000000000a", "f0000000-0000-4000-8000-00000000000b"
R1, R2 = "a0000000-0000-4000-8000-000000000001", "a0000000-0000-4000-8000-000000000002"
P1, P2 = "b0000000-0000-4000-8000-000000000001", "b0000000-0000-4000-8000-000000000002"
ITENS = [{"produto": "Limpa Estofado 300 ml", "embalagem": "CX", "quantidade": 1, "fator": 12, "preco": 4.99, "total": 59.88, "cotacao_produto_id": R1},
         {"produto": "Painel Led 24W", "embalagem": "UN", "quantidade": 6, "fator": 1, "preco": 18.99, "total": 113.94, "cotacao_produto_id": R2}]

def plano(trial=False):
    return {"plan_name": "business", "display_name": "Business", "max_lojas": -1, "max_produtos": -1, "max_fornecedores": -1, "max_cotacoes_simultaneas": -1,
            "features": [], "status": "trialing" if trial else "active", "is_trial": trial, "current_period_end": "2027-01-10T00:00:00Z" if trial else None}

def registro(cot_id, finalizada_at, pedidos_ids, total_enviado=173.82, **extra):
    return {"id": "e-" + cot_id, "cotacao_id": cot_id, "finalizada_at": finalizada_at, "origem": "finalizacao", "metodologia_versao": 1, "situacao": "economia", "cobertura": "completa",
            "custo_medio": 220.86, "total_comparado": 173.82, "economia": 47.04, "percentual": 21.30, "total_enviado": total_enviado,
            "itens_comparados": 2, "itens_sem_media": 0, "pedidos_ids": pedidos_ids, "vigente": True, "user_id": UID, **extra}

def base(status="ativa", pedido_status="enviado", trial=False, finalizar="ok"):
    s = Sim()
    fim = "2026-12-18T15:00:00+00:00" if status == "finalizada" else None
    s.db["lojas"] = [{"id": L1, "nome": "Loja Simulada Centro", "ativo": True, "user_id": UID, "cidade": "Cianorte", "uf": "PR", "created_at": "2026-01-01T00:00:00Z"}]
    s.db["profiles"] = [{"user_id": UID, "nome": "Teste Simulado", "whatsapp": "5544999990000"}]
    s.db["user_roles"] = []
    s.db["fornecedores"] = [{"id": FA, "nome": "ADEGA BRASIL", "telefone": "5544999990001", "token": "tok-a", "user_id": UID, "pedido_minimo": 0},
                            {"id": FB, "nome": "DISTRIBUIDORA SUL", "telefone": "5544999990002", "token": "tok-b", "user_id": UID, "pedido_minimo": 0}]
    s.db["fornecedor_lojas"] = [{"id": "fl1", "fornecedor_id": FA, "loja_id": L1}, {"id": "fl2", "fornecedor_id": FB, "loja_id": L1}]
    s.db["cotacoes"] = [{"id": C1, "nome": "Cotação simulada", "status": status, "loja_id": L1, "created_by": UID, "created_at": "2026-12-18T10:00:00+00:00", "finalizada_at": fim, "prazo_resposta": None, "reaberta_em": None}]
    s.db["cotacao_fornecedores"] = [{"id": "cf1", "cotacao_id": C1, "fornecedor_id": FA, "status_envio": "enviado", "visualizado_em": None, "fornecedores": s.db["fornecedores"][0]},
                                    {"id": "cf2", "cotacao_id": C1, "fornecedor_id": FB, "status_envio": "pendente", "visualizado_em": None, "fornecedores": s.db["fornecedores"][1]}]
    s.db["cotacao_produtos"] = [
        {"id": R1, "cotacao_id": C1, "produto_id": None, "catalogo_mestre_id": None, "nome": "Limpa Estofado 300 ml", "ean": None, "quantidade": 1, "tipo_embalagem": "CX", "fator_embalagem": 12, "produtos": None},
        {"id": R2, "cotacao_id": C1, "produto_id": None, "catalogo_mestre_id": None, "nome": "Painel Led 24W", "ean": None, "quantidade": 6, "tipo_embalagem": "UN", "fator_embalagem": 1, "produtos": None}]
    pr = [(R1, FA, 4.99), (R1, FB, 9.39), (R1, "f-c", 9.39), (R2, FA, 18.99), (R2, FB, 21.45), (R2, "f-c", 22.45)]
    s.db["precos"] = [{"id": f"pr{i}", "cotacao_produto_id": c, "fornecedor_id": f, "preco": v, "updated_at": "2026-12-18T11:00:00Z"} for i, (c, f, v) in enumerate(pr)]
    s.db["pedidos"] = [{"id": P1, "cotacao_id": C1, "fornecedor_id": FA, "status": pedido_status, "total": 173.82, "itens": ITENS, "numero": 1, "versao": 1, "loja_id": L1, "condicoes": None,
                        "enviado_at": "2026-12-18T14:00:00+00:00" if pedido_status != "rascunho" else None, "created_at": "2026-12-18T13:00:00+00:00", "fornecedores": {"nome": "ADEGA BRASIL"}}]
    s.db["cotacao_economias"] = []
    for t in ("itens_faltantes", "categorias", "produtos", "conferencias", "historico_envios", "catalogo_mestre", "formatos_planilha"):
        s.db[t] = []
    s.rpc["get_user_plan"] = lambda b: plano(trial)
    s.rpc["has_role"] = lambda b: False
    s.rpc["is_admin"] = lambda b: False
    s.modo = finalizar
    def finalizar_rpc(b):
        cot = next((c for c in s.db["cotacoes"] if c["id"] == b.get("_cotacao_id")), None)
        if s.modo == "falha": return (400, {"message": "A cotação não pôde ser finalizada", "code": "P0001"})
        if s.modo == "sem-sessao": return (403, {"message": "Sessão não autenticada", "code": "42501"})
        if not cot: return (400, {"message": "Cotação não encontrada", "code": "P0001"})
        if cot["status"] != "ativa": return {"finalizada": False, "status": cot["status"]}
        agora = now_iso(); marcados = 0
        if b.get("_marcar_pedidos_enviados"):
            enviados = {cf["fornecedor_id"] for cf in s.db["cotacao_fornecedores"] if cf["cotacao_id"] == cot["id"] and cf["status_envio"] == "enviado"}
            for p in s.db["pedidos"]:
                if p["cotacao_id"] == cot["id"] and p["status"] == "rascunho" and p["fornecedor_id"] in enviados:
                    p.update(status="enviado", enviado_at=agora); marcados += 1
        cot.update(status="finalizada", finalizada_at=agora, nome=b.get("_nome") or cot["nome"])
        gravou = False
        if s.modo != "sem-registro":
            ids = [p["id"] for p in s.db["pedidos"] if p["cotacao_id"] == cot["id"] and p["status"] in ("enviado", "confirmado", "recebido")]
            if ids:
                for e in s.db["cotacao_economias"]:
                    if e["cotacao_id"] == cot["id"] and e["vigente"]: e.update(vigente=False)
                tot = sum(p["total"] for p in s.db["pedidos"] if p["id"] in ids)
                s.db["cotacao_economias"].append(registro(cot["id"], agora, ids, round(tot, 2))); gravou = True
        return {"finalizada": True, "finalizada_at": agora, "pedidos_marcados": marcados, "economia_registrada": gravou}
    s.rpc["finalizar_cotacao"] = finalizar_rpc
    return s

def storage_state(escuro=False):
    return {"cookies": [], "origins": [{"origin": "http://localhost:8080", "localStorage": [
        {"name": f"sb-{REF}-auth-token", "value": json.dumps(fake_session())},
        {"name": "compra360-theme", "value": "dark" if escuro else "light"},
        {"name": "onboarding_completed", "value": "true"}]}]}

async def abrir(browser, sim, largura=1280, altura=1800, escuro=False):
    ctx = await browser.new_context(viewport={"width": largura, "height": altura}, storage_state=storage_state(escuro), service_workers="block")
    await ctx.route("**/*", sim.handle)
    try: await ctx.route_web_socket("**/*", lambda ws: ws.close())
    except Exception as e: print("ws:", e)
    page = await ctx.new_page()
    page.erros = []
    page.on("pageerror", lambda e: page.erros.append(str(e)))
    return ctx, page
