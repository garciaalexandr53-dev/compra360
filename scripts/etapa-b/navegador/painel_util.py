import asyncio, re
from pathlib import Path
from cenario import *
SHOTS = Path(__file__).parent / "screenshots"
fin = lambda s: [c for c in s.calls if c[0] == "RPC" and c[1] == "finalizar_cotacao"]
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

