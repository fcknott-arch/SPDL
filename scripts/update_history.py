"""Build data/ktc_hist.json: weekly KeepTradeCut value history (superflex and 1QB) for every player and
future pick that appears in an SPDL trade. Used to grade trades on each asset's average value
between the trade date and today. Run weekly by GitHub Actions."""
import html as htmllib, json, re, sys, time, datetime, pathlib, urllib.request, urllib.error

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "data"
UA = {"User-Agent": "Mozilla/5.0 (SPDL league hub; weekly history refresh)"}
BASE = "https://keeptradecut.com"

# Players whose KTC page uses a different name, or who are no longer in KTC's rankings or sitemaps.
MANUAL = {
    "Le'Veon Bell": "le-veon-bell-263", "T.Y. Hilton": "ty-hilton-300", "Emmanuel Sanders": "emmanuel-sanders-403",
    "Gabe Davis": "gabriel-davis-533", "William Fuller": "will-fuller-213", "Eric Ebron": "eric-ebron-387",
}

def get(path, tries=3):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(BASE + path, headers=UA), timeout=60) as r:
                return r.read().decode("utf-8")
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            time.sleep(3 * (k + 1))
        except Exception:
            time.sleep(3 * (k + 1))
    return None

def norm(s):
    s = re.sub(r"\b(jr|sr|ii|iii|iv|v)\b\.?", "", s.lower())
    return re.sub(r"[^a-z]", "", s)

def trade_names():
    d = json.loads((OUT / "static.json").read_text())
    names, picks = set(), set()
    # every player who has moved in any Sleeper trade (from the nightly ledger), not just the saved trade list
    try:
        L = json.loads((OUT / "ledger.json").read_text())
        for t in L["trades"]:
            for side in t[2]:
                for a in side[1]:
                    pid = L["pickPlayer"].get(a) if a.startswith("k:") else (a[2:] if a.startswith("p:") else None)
                    if pid and pid in L["names"]:
                        names.add(L["names"][pid][0])
    except Exception as e:
        print("ledger names skipped:", e)
    for t in d["trades"]:
        for s in t[3]:
            for it in (s[2] or "").split("; "):
                m = re.match(r"^\d{4} R\d → (.+) \([A-Z]+\)$", it) or re.match(r"^(?!\d{4} R)(.+) \([A-Z?]+\)$", it)
                if m:
                    names.add(m.group(1))
                    continue
                m = re.match(r"^(\d{4}) R(\d) \(", it)
                if m and 1 <= int(m.group(2)) <= 4:
                    picks.add(f"{m.group(1)} Mid {['1st', '2nd', '3rd', '4th'][int(m.group(2)) - 1]}")
    return sorted(names), sorted(picks)

def slug_index():
    idx = {}
    for sm in ("/sitemap-dynasty.xml", "/sitemap-fantasy.xml"):
        t = get(sm) or ""
        for s in re.findall(r"players/([a-z0-9-]+)", t):
            idx.setdefault(norm(re.sub(r"-\d+$", "", s)), s)
    pool = []
    if True:
        t = get("/dynasty-rankings?page=0&filters=QB|WR|RB|TE|RDP&format=2") or ""
        m = re.search(r'id=["\']ktc-players["\'][^>]*>(.*?)</script>', t, re.S)
        if m:
            raw = m.group(1)
            pool = json.loads(htmllib.unescape(raw) if raw.lstrip().startswith("&") else raw)
    try:  # slugs found by the daily refresh (it walks KTC player pages)
        for p in json.loads((OUT / "ktc.json").read_text()).get("players", []):
            if len(p) > 6 and p[6]:
                pool.append({"playerName": p[0], "slug": p[6]})
        for n, sl in json.loads((OUT / "ktc.json").read_text()).get("pickSlugs", {}).items():
            pool.append({"playerName": n, "slug": sl})
    except Exception as e:
        print("ktc.json slugs skipped:", e)
    print("player pool:", len(pool))
    if True:
        for p in pool:
            slug = p.get("slug")
            if not slug and p.get("playerID"):
                slug = re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", p["playerName"].lower())).strip("-") + "-" + str(p["playerID"])
            if slug:
                idx[norm(p["playerName"])] = slug
                idx["@" + p["playerName"]] = slug   # exact name: pick names like "2027 Mid 1st" collide once digits are stripped
    return idx

def weekly(series):
    """[{d:'yymmdd', v}] -> [[yymmdd, v], ...] keeping one point per 7 days plus the last point."""
    out, last = [], None
    for pt in series:
        d = datetime.datetime.strptime(pt["d"], "%y%m%d").date()
        if last is None or (d - last).days >= 7:
            out.append([int(pt["d"]), int(pt["v"])])
            last = d
    if series and (not out or out[-1][0] != int(series[-1]["d"])):
        out.append([int(series[-1]["d"]), int(series[-1]["v"])])
    return out

def history(slug):
    t = get("/dynasty-rankings/players/" + slug)
    if not t:
        return None
    res = {}
    for key, el in (("sf", "pd-superflex"), ("q", "pd-oneqb")):
        m = re.search(r'id=["\']' + el + r'["\'][^>]*>(.*?)</script>', t, re.S)
        if m:
            raw = m.group(1)
            data = json.loads(htmllib.unescape(raw) if raw.lstrip().startswith("&") else raw)
            res[key] = weekly(data.get("overallValue") or [])
    return res if res.get("sf") else None

def main():
    names, picks = trade_names()
    idx = slug_index()
    out = {"gen": datetime.datetime.now(datetime.timezone.utc).isoformat(), "players": {}, "picks": {}, "missing": []}
    for n in names + picks:
        slug = MANUAL.get(n) or idx.get("@" + n) or (None if re.match(r"^\d{4} ", n) else idx.get(norm(n)))
        h = history(slug) if slug else None
        if h:
            (out["picks"] if n in picks else out["players"])[n] = h
        else:
            out["missing"].append(n)
        time.sleep(0.5)
    status = {"gen": out["gen"], "names": len(names), "slugs_indexed": len(idx), "players": len(out["players"]),
              "picks": len(out["picks"]), "missing": out["missing"][:80]}
    (OUT / "ktc_hist_status.json").write_text(json.dumps(status, indent=1))
    if len(out["players"]) >= 200:
        (OUT / "ktc_hist.json").write_text(json.dumps(out, separators=(",", ":")))
    print("players", len(out["players"]), "picks", len(out["picks"]), "missing", len(out["missing"]), out["missing"])

if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        import traceback
        (OUT / "ktc_hist_status.json").write_text(json.dumps({"error": traceback.format_exc()[-2000:]}, indent=1))
