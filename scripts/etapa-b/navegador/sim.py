"""Backend totalmente simulado em memória: nenhuma chamada chega ao banco real."""
import base64, json, re, time, uuid
from datetime import datetime, timezone
from urllib.parse import urlparse, parse_qsl

REF = "gkokwhkpjfozhtgfcrhz"
UID = "00000000-0000-4000-8000-000000000001"

def now_iso():
    return datetime.now(timezone.utc).isoformat()

def fake_session():
    b = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")
    exp = int(time.time()) + 36000
    tok = f'{b({"alg":"HS256","typ":"JWT"})}.{b({"sub":UID,"role":"authenticated","aud":"authenticated","exp":exp,"email":"teste@simulado.local"})}.assinatura'
    user = {"id": UID, "aud": "authenticated", "role": "authenticated", "email": "teste@simulado.local", "app_metadata": {"provider": "email"}, "user_metadata": {"nome": "Teste"}, "created_at": "2026-01-01T00:00:00Z"}
    return {"access_token": tok, "token_type": "bearer", "expires_in": 36000, "expires_at": exp, "refresh_token": "simulado", "user": user}

class Sim:
    def __init__(self):
        self.db = {}
        self.rpc = {}
        self.calls = []       # (method, alvo, corpo)
        self.fail_tables = set()
        self.unknown = set()
        self.external = []
        self.gets = []

    def t(self, name):
        return self.db.setdefault(name, [])

    def _match(self, row, params):
        for k, v in params:
            if k in ("select", "order", "limit", "offset", "on_conflict", "columns") or k in ("or", "and"):
                continue
            neg = False
            if v.startswith("not."):
                neg = True; v = v[4:]
            op, _, val = v.partition(".")
            cur = row.get(k)
            if isinstance(cur, bool): cur = "true" if cur else "false"
            if op == "eq": ok = str(cur) == val if cur is not None else False
            elif op == "neq": ok = str(cur) != val
            elif op == "in": ok = str(cur) in [x.strip('"') for x in val.strip("()").split(",") if x]
            elif op == "is": ok = (cur is None) if val == "null" else (cur == val)
            elif op == "gt": ok = cur is not None and float(cur) > float(val)
            elif op == "gte": ok = cur is not None and (float(cur) >= float(val) if re.match(r"^-?[\d.]+$", val) else str(cur) >= val)
            elif op == "lt": ok = cur is not None and float(cur) < float(val)
            elif op == "lte": ok = cur is not None and (float(cur) <= float(val) if re.match(r"^-?[\d.]+$", val) else str(cur) <= val)
            else: ok = True
            if neg: ok = not ok
            if not ok: return False
        return True

    async def handle(self, route):
        req = route.request; u = urlparse(req.url); host = u.netloc
        if "localhost" in host or "127.0.0.1" in host:
            return await route.fallback()
        if REF not in host:
            if any(x in host for x in ("fonts.g", "gstatic")):
                return await route.fallback()
            self.external.append(req.url[:80]); return await route.abort()
        cors = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "content-range"}
        if req.method == "OPTIONS":
            return await route.fulfill(status=204, headers=cors)
        path = u.path; params = parse_qsl(u.query, keep_blank_values=True)
        body = None
        try: body = req.post_data_json
        except Exception: body = None
        def out(data, status=200, extra=None):
            h = {**cors, "content-type": "application/json", **(extra or {})}
            return route.fulfill(status=status, headers=h, body=json.dumps(data))
        if path.startswith("/auth/v1/user"):
            return await out(fake_session()["user"])
        if path.startswith("/auth/v1/"):
            return await out(fake_session())
        if path.startswith("/functions/v1/") or path.startswith("/storage/v1/"):
            self.calls.append((req.method, path, body)); return await out({})
        if path.startswith("/rest/v1/rpc/"):
            name = path.split("/rpc/")[1]
            self.calls.append(("RPC", name, body))
            h = self.rpc.get(name)
            if h is None:
                self.unknown.add("rpc " + name); return await out([])
            r = h(body or {})
            if isinstance(r, tuple): return await out(r[1], status=r[0])
            return await out(r)
        table = path.split("/rest/v1/")[1]
        if table in self.fail_tables:
            return await out({"message": "falha simulada", "code": "XX000"}, status=500)
        if table not in self.db: self.unknown.add(table)
        rows = self.t(table)
        accept = req.headers.get("accept", ""); prefer = req.headers.get("prefer", "")
        single = "vnd.pgrst.object" in accept
        if req.method in ("GET", "HEAD"):
            res = [r for r in rows if self._match(r, params)]
            self.gets.append((table, u.query[:160], len(res), accept[:30]))
            order = dict(params).get("order")
            if order:
                for part in reversed(order.split(",")):
                    bits = part.split("."); col = bits[0]; desc = "desc" in bits
                    nulls_first = "nullsfirst" in bits or (desc and "nullslast" not in bits)
                    nn = sorted([r for r in res if r.get(col) is not None], key=lambda r: r.get(col), reverse=desc)
                    nu = [r for r in res if r.get(col) is None]
                    res = nu + nn if nulls_first else nn + nu
            total = len(res)
            rng = req.headers.get("range")
            off = int(dict(params).get("offset", 0)); lim = dict(params).get("limit")
            if rng and "-" in rng:
                a, b = rng.split("-"); off = int(a); lim = int(b) - int(a) + 1
            res = res[off: off + int(lim)] if lim is not None else res[off:]
            extra = {"content-range": f"{off}-{off+len(res)-1}/{total}" if res else f"*/{total}"}
            if req.method == "HEAD":
                return await route.fulfill(status=200, headers={**cors, **extra})
            if single:
                if len(res) != 1:
                    return await out({"code": "PGRST116", "details": f"The result contains {len(res)} rows", "hint": None, "message": "JSON object requested, multiple (or no) rows returned"}, status=406)
                return await out(res[0], extra=extra)
            return await out(res, extra=extra)
        self.calls.append((req.method, table, body))
        changed = []
        if req.method == "POST":
            for r in (body if isinstance(body, list) else [body or {}]):
                n = {"id": str(uuid.uuid4()), "created_at": now_iso(), **r}
                if table == "cotacoes": n.setdefault("status", "ativa"); n.setdefault("finalizada_at", None); n.setdefault("reaberta_em", None)
                rows.append(n); changed.append(n)
        elif req.method == "PATCH":
            for r in rows:
                if self._match(r, params):
                    antes = dict(r); r.update(body or {}); changed.append(r)
                    if table == "cotacoes" and antes.get("status") == "finalizada" and r.get("status") != "finalizada":
                        for e in self.t("cotacao_economias"):   # disparo: reabertura retira de vigência
                            if e["cotacao_id"] == r["id"] and e["vigente"]:
                                e.update(vigente=False, substituida_em=now_iso(), motivo_substituicao="reabertura")
        elif req.method == "DELETE":
            keep = [r for r in rows if not self._match(r, params)]
            changed = [r for r in rows if self._match(r, params)]
            rows[:] = keep
        if "return=representation" in prefer:
            if single:
                return await out(changed[0] if changed else None, status=201 if req.method == "POST" else 200)
            return await out(changed, status=201 if req.method == "POST" else 200)
        return await route.fulfill(status=201 if req.method == "POST" else 204, headers=cors)
