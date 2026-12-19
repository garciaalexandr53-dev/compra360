import json, random, uuid, unicodedata, sys
random.seed(int(sys.argv[1]) if len(sys.argv) > 1 else 7)
N = int(sys.argv[2]) if len(sys.argv) > 2 else 600
USER = "aaaaaaaa-0000-4000-8000-000000000001"
BASES = ["Arroz Tipo 1 5kg", "Feijão Carioca 1kg", "Açúcar Cristal", "Café Torrado 500g", "Óleo de Soja", "Pão Francês", "Limpa Estofado 300 ml", "Painel Led 24W", "Maçã Gala", "Água Sanitária 2L"]
def variar(n):
    r = random.random()
    if r < .15: n = n.upper()
    elif r < .3: n = n.lower()
    if random.random() < .2: n = n.replace(" ", "  ")
    if random.random() < .1: n = n.replace(" ", "\u00a0", 1)
    if random.random() < .1: n = " " + n + "\t"
    if random.random() < .2: n = unicodedata.normalize("NFD", n)
    return n
def preco():
    r = random.random()
    if r < .08: return None
    if r < .14: return 0
    if r < .17: return -1.5
    if r < .75: return round(random.uniform(0.5, 60), 2)
    return round(random.uniform(0.5, 60), 4)
def num(v):
    r = random.random()
    if r < .1: return str(v)
    if r < .13: return None
    if r < .15: return "abc"
    if r < .17: return ""
    if r < .19: return f" {v} "
    return v
def q(s): return "null" if s is None else "'" + str(s).replace("'", "''") + "'"
out = []
for n in range(N):
    cot = str(uuid.uuid4()); loja = str(uuid.uuid4())
    out.append(f"insert into cotacoes (id, nome, status, created_by, loja_id, finalizada_at) values ('{cot}', 'Fuzz {n}', 'finalizada', '{USER}', '{loja}', now());")
    forns = [str(uuid.uuid4()) for _ in range(6)]
    cps = []
    for _ in range(random.randint(1, 8)):
        base = random.choice(BASES); cp = str(uuid.uuid4()); prod = "null"
        nome = variar(base)
        if random.random() < .4:
            pid = str(uuid.uuid4()); prod = f"'{pid}'"
            cad = variar(random.choice(BASES) if random.random() < .3 else base)
            out.append(f"insert into produtos (id, nome, user_id) values ('{pid}', {q(cad)}, '{USER}');")
        out.append(f"insert into cotacao_produtos (id, cotacao_id, produto_id, nome, quantidade, fator_embalagem) values ('{cp}', '{cot}', {prod}, {q(nome)}, {random.randint(1,20)}, {random.choice([1,1,6,12])});")
        cps.append((cp, base))
        for f in random.sample(forns, random.randint(0, 5)):
            p = preco()
            out.append(f"insert into precos (cotacao_produto_id, fornecedor_id, preco) values ('{cp}', '{f}', {'null' if p is None else p});")
    for f in random.sample(forns, random.randint(1, 4)):
        for rep in range(2 if random.random() < .15 else 1):
            status = random.choice(["enviado", "enviado", "recebido", "confirmado", "rascunho"])
            r = random.random()
            if r < .1: itens = None
            elif r < .18: itens = []
            elif r < .2: itens = {"x": 1}
            else:
                itens = []
                for _ in range(random.randint(1, 6)):
                    cp, base = random.choice(cps)
                    qt = random.choice([1, 2, 3, 5, 10, 0, 2.5, 7]); ft = random.choice([1, 1, 6, 12, 0])
                    pu = round(random.uniform(0.5, 60), 2)
                    it = {"produto": variar(base) if random.random() < .9 else "Item inexistente", "quantidade": num(qt), "fator": num(ft), "preco": pu, "total": num(round(pu * qt * (ft or 1), 2))}
                    if random.random() < .08: del it["fator"]
                    if random.random() < .1: it["cotacao_produto_id"] = random.choice([cp, str(uuid.uuid4()), ""])
                    itens.append(it)
            env = random.choice(["now()", "now() - interval '1 day'", "null", "'2026-01-01T10:00:00.123456Z'", "'2026-01-01T10:00:00.123999Z'"])
            out.append(f"insert into pedidos (cotacao_id, fornecedor_id, status, total, created_by, enviado_at, itens) values ('{cot}', '{f}', '{status}', {round(random.uniform(10, 900), 2)}, '{USER}', {env}, {'null' if itens is None else q(json.dumps(itens, ensure_ascii=False)) + '::jsonb'});")
print("begin;\nalter table cotacoes disable trigger user; alter table pedidos disable trigger user;\n" + "\n".join(out) + "\nalter table cotacoes enable trigger user; alter table pedidos enable trigger user;\ncommit;")
