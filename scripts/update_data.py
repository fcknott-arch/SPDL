"""Refresh data/players.json (Sleeper) and data/ktc.json (KeepTradeCut superflex). Run daily by GitHub Actions."""
import html as htmllib, json, re, sys, time, urllib.request, datetime, pathlib
OUT = pathlib.Path(__file__).resolve().parent.parent / "data"
UA = {"User-Agent": "Mozilla/5.0 (SPDL league hub; daily refresh)"}
now = datetime.datetime.now(datetime.timezone.utc).isoformat()

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read().decode("utf-8")

def players():
    raw = json.loads(get("https://api.sleeper.app/v1/players/nfl"))
    out = {}
    for pid, p in raw.items():
        pos = p.get("position")
        if pos not in ("QB", "RB", "WR", "TE", "K", "DEF"):
            continue
        name = p.get("full_name") or f"{p.get('first_name','')} {p.get('last_name','')}".strip() or pid
        out[pid] = [name, pos, p.get("team"), p.get("age")]
    (OUT / "players.json").write_text(json.dumps({"gen": now, "players": out}, separators=(",", ":")))
    print("players:", len(out))

def ktc_pool():
    """KTC's full ranking list (players and rookie picks). Older rankings pages embedded it in
    <script id="ktc-players">; since Dec 2026 the page loads it from a feed that refuses scripts, so fall back to
    walking player pages: each one lists the players ranked just above and below it (with current values)."""
    page = get("https://keeptradecut.com/dynasty-rankings?page=0&filters=QB|WR|RB|TE|RDP&format=2")
    m = re.search(r'id=["\']ktc-players["\'][^>]*>(.*?)</script>', page, re.S)
    if m:
        return json.loads(htmllib.unescape(m.group(1).strip()) if m.group(1).lstrip().startswith("&") else m.group(1))
    return ktc_crawl(page)

def page_json(html, el):
    m = re.search(r'id=["\']' + el + r'["\'][^>]*>(.*?)</script>', html, re.S)
    if not m:
        return None
    raw = m.group(1)
    return json.loads(htmllib.unescape(raw) if raw.lstrip().startswith("&") else raw)

def ktc_crawl(seed_html, max_pages=420, target=530):
    known, visited, queue = {}, set(), []
    def add(p):
        sl = p.get("slug")
        if not sl:
            return
        if sl not in known:
            known[sl] = p
            queue.append(sl)
    # seeds: whatever the rankings page still embeds, last run's slugs, then KTC's sitemap
    for mm in re.finditer(r'"slug":"([a-z0-9-]+-\d+)"', seed_html or ""):
        queue.append(mm.group(1))
    try:
        prev = json.loads((OUT / "ktc.json").read_text())
        queue += list(prev.get("pickSlugs", {}).values())   # picks sit at the low end; start there so none are missed
        queue += [p[6] for p in prev.get("players", []) if len(p) > 6 and p[6]][:40]
    except Exception:
        pass
    queue += re.findall(r"players/([a-z0-9-]+-\d+)", get("https://keeptradecut.com/sitemap-dynasty.xml") or "")[:20]
    pages = 0
    while queue and pages < max_pages and len([p for p in known.values() if (p.get("superflexValues") or {}).get("value")]) < target:
        sl = queue.pop(0)
        if sl in visited:
            continue
        visited.add(sl)
        try:
            html = get("https://keeptradecut.com/dynasty-rankings/players/" + sl)
        except Exception:
            continue
        pages += 1
        for el in ("pd-superflex", "pd-oneqb"):
            d = page_json(html, el) or {}
            for k in ("adjacentOverallPlayers", "adjacentPositionalPlayers"):
                for p in d.get(k) or []:
                    add(p)
        time.sleep(0.3)
    arr = list(known.values())
    print(f"crawled {pages} KTC pages, {len(arr)} players/picks")
    return arr

def ktc():
    arr = ktc_pool()
    plist, picks, picks1, pick_slugs = [], {}, {}, {}
    for p in arr:
        v = (p.get("superflexValues") or {}).get("value") or p.get("value") or 0
        v1 = (p.get("oneQBValues") or {}).get("value") or 0
        if p.get("position") == "RDP":
            picks[p["playerName"]] = v
            picks1[p["playerName"]] = v1
            if p.get("slug"):
                pick_slugs[p["playerName"]] = p["slug"]
        else:
            # [name, pos, team, age, superflex value, 1QB value, KTC page slug]
            plist.append([p["playerName"], p.get("position"), p.get("team"), p.get("age"), v, v1, p.get("slug")])
    if len(plist) < 200:
        raise RuntimeError(f"Only {len(plist)} KTC players parsed; refusing to overwrite")
    (OUT / "ktc.json").write_text(json.dumps({"gen": now, "players": plist, "picks": picks, "picks1qb": picks1, "pickSlugs": pick_slugs}, separators=(",", ":")))
    print("ktc players:", len(plist), "picks:", len(picks))

if __name__ == "__main__":
    status = {"gen": now}
    for fn in (players, ktc):
        try:
            fn(); status[fn.__name__] = "ok"
            if fn is ktc:
                k = json.loads((OUT / "ktc.json").read_text()); status["ktc_count"] = [len(k["players"]), len(k["picks"])]; status["ktc_top"] = sorted(k["players"], key=lambda x: -x[4])[:3]
        except Exception as e:
            status[fn.__name__] = f"failed: {type(e).__name__}: {e}"[:1500]
            print(f"{fn.__name__} failed: {e}", file=sys.stderr)
    (OUT / "refresh_status.json").write_text(json.dumps(status, indent=1))
