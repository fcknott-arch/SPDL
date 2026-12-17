"""Walk every season of the SPDL Sleeper league and write data/ledger.json:
  - every completed trade with asset ids (players and picks), in time order
  - what each traded pick turned into (the drafted player)
  - trade trees: for every side of every trade, what the incoming assets eventually became for that team
  - how each current rostered player got to his team (rookie draft, startup, trade, waivers, free agency)
  - waiver/free-agent activity per team and season
Run daily by GitHub Actions (the Sleeper API isn't reachable from the browser build step)."""
import json, sys, time, urllib.request, pathlib, datetime
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "data"
API = "https://api.sleeper.app/v1/"
UA = {"User-Agent": "Mozilla/5.0 (SPDL league hub; ledger build)"}


def get(path, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(API + path, headers=UA), timeout=60) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(1.5 * (i + 1))


static = json.loads((OUT / "static.json").read_text())
owner_idx = {o[0]: i for i, o in enumerate(static["owners"])}


def oidx(user_id):
    if user_id is None:
        return None
    if user_id not in owner_idx:
        owner_idx[user_id] = len(owner_idx)
    return owner_idx[user_id]


# ---- 1. walk the league chain back to the first Sleeper season
leagues = []
lid = static["league"]
while lid and lid != "0":
    lg = get(f"league/{lid}")
    leagues.append(lg)
    lid = lg.get("previous_league_id")
leagues.sort(key=lambda l: int(l["season"]))
print("seasons:", [l["season"] for l in leagues])

rid_owner = {}     # (season, roster_id) -> owner index
events = []        # (ts, order, kind, payload)
pick_player = {}   # "k:season:round:origOwner" -> player id
draft_rows = []    # [season, round, pick_no, orig_owner, drafted_by, player_id, type]
cur_rosters = {}
meta_names = {}

for lg in leagues:
    L, season = lg["league_id"], int(lg["season"])
    rosters = get(f"league/{L}/rosters")
    for r in rosters:
        rid_owner[(season, r["roster_id"])] = oidx(r.get("owner_id"))
    if lg is leagues[-1]:
        cur_rosters = {rid_owner[(season, r["roster_id"])]: r.get("players") or [] for r in rosters}
    # drafts belonging to this league (startup in the first season, rookie drafts after)
    for d in get(f"league/{L}/drafts") or []:
        if d.get("status") != "complete":
            continue
        picks = get(f"draft/{d['draft_id']}/picks") or []
        dseason = int(d.get("season") or season)
        rounds = int((d.get("settings") or {}).get("rounds") or 0)
        startup = rounds > 8
        teams = len(rosters)
        # skip mock/test drafts: every pick must come from a real roster and the board must be full
        if not picks or any((season, p.get("roster_id")) not in rid_owner for p in picks) or (not startup and len(picks) != rounds * teams):
            print("skipping draft", d["draft_id"], dseason, len(picks), "picks")
            continue
        # original owner of each draft column: draft_order (user -> slot) when present, otherwise the roster
        # that shows up most often in that column (teams usually keep at least one of their own picks)
        col_owner = {slot: oidx(uid) for uid, slot in (d.get("draft_order") or {}).items()}
        for k, v in (d.get("slot_to_roster_id") or {}).items():
            col_owner.setdefault(int(k), rid_owner.get((season, v)))
        cols = {}
        for p in picks:
            cols.setdefault(p.get("draft_slot"), []).append(rid_owner.get((season, p.get("roster_id"))))
        league_owners = set(rid_owner[(season, r["roster_id"])] for r in rosters)
        for slot, owners in sorted(cols.items(), key=lambda kv: kv[0]):
            if col_owner.get(slot) is None:
                missing = league_owners - set(v for v in col_owner.values() if v is not None)
                ranked = sorted(set(owners), key=lambda x: -owners.count(x))
                if len(missing) == 1:
                    col_owner[slot] = next(iter(missing))
                else:
                    col_owner[slot] = next((x for x in ranked if x in missing), next(iter(missing), ranked[0]))
        for p in picks:
            rnd, slot = p.get("round"), p.get("draft_slot")
            orig = col_owner.get(slot)
            by = oidx(p.get("picked_by")) if p.get("picked_by") else rid_owner.get((season, p.get("roster_id")))
            pid = p.get("player_id")
            if not pid:
                continue
            md = p.get("metadata") or {}
            if md.get("first_name"):
                meta_names[pid] = [f"{md.get('first_name','')} {md.get('last_name','')}".strip(), md.get("position")]
            if not startup:
                pick_player[f"k:{dseason}:{rnd}:{orig}"] = pid
            draft_rows.append([dseason, rnd, p.get("pick_no"), orig, by, pid, "startup" if startup else "rookie"])
            ts = int((d.get("last_picked") or d.get("start_time") or 0) / 1000) + (p.get("pick_no") or 0)
            events.append((ts, 0, "draft", {"o": by, "pid": pid, "season": dseason, "round": rnd, "pick": p.get("pick_no"), "startup": startup}))
    # transactions
    for wk in range(0, 19):
        try:
            txs = get(f"league/{L}/transactions/{wk}") or []
        except Exception:
            txs = []
        for t in txs:
            if t.get("status") != "complete":
                continue
            ts = round((t.get("status_updated") or t.get("created") or 0) / 1000)
            ro = lambda rid: rid_owner.get((season, rid))
            adds = {pid: ro(rid) for pid, rid in (t.get("adds") or {}).items()}
            drops = {pid: ro(rid) for pid, rid in (t.get("drops") or {}).items()}
            dp = []
            for d in t.get("draft_picks") or []:
                orig = rid_owner.get((int(d["season"]), d["roster_id"])) if (int(d["season"]), d["roster_id"]) in rid_owner else ro(d["roster_id"])
                dp.append({"id": f"k:{d['season']}:{d['round']}:{orig}", "to": ro(d["owner_id"]), "from": ro(d["previous_owner_id"])})
            events.append((ts, 1, t["type"], {"tid": t.get("transaction_id"), "season": season, "adds": adds, "drops": drops, "picks": dp, "rids": [ro(r) for r in t.get("roster_ids") or []]}))

# pick original owners for future seasons use the current league's roster mapping
last_season = int(leagues[-1]["season"])
events.sort(key=lambda e: (e[0], e[1]))
seen_tx = set()

# ---- 2. replay events to get trades, ownership and acquisition history
holder = {}      # asset -> owner
acq = {}         # (asset, owner) -> how they got it
trades = []      # [ts, season, [[owner, got[], gave[]], ...]]
moves = {}       # owner -> season -> {"waiver":n,"free_agent":n}
for ts, _, kind, p in events:
    if kind == "draft":
        a = "p:" + p["pid"]
        holder[a] = p["o"]
        acq[(a, p["o"])] = ["startup" if p["startup"] else "draft", ts, p["season"], p["round"], p["pick"]]
        continue
    if p["tid"] in seen_tx:
        continue
    seen_tx.add(p["tid"])
    if kind == "trade":
        sides = {o: {"got": [], "gave": []} for o in p["rids"] if o is not None}
        for pid, o in p["adds"].items():
            if o is None:
                continue
            frm = p["drops"].get(pid)
            sides.setdefault(o, {"got": [], "gave": []})["got"].append("p:" + pid)
            if frm is not None:
                sides.setdefault(frm, {"got": [], "gave": []})["gave"].append("p:" + pid)
        for d in p["picks"]:
            if d["to"] is not None:
                sides.setdefault(d["to"], {"got": [], "gave": []})["got"].append(d["id"])
            if d["from"] is not None:
                sides.setdefault(d["from"], {"got": [], "gave": []})["gave"].append(d["id"])
        if len(sides) < 2:
            continue
        trades.append([ts, p["season"], [[o, s["got"], s["gave"]] for o, s in sides.items()]])
        for o, s in sides.items():
            for a in s["got"]:
                frm = [x for x, y in sides.items() if a in y["gave"]]
                holder[a] = o
                acq[(a, o)] = ["trade", ts, p["season"], frm[0] if frm else None]
        continue
    # waivers / free agents / commissioner moves
    for pid, o in p["drops"].items():
        a = "p:" + pid
        if holder.get(a) == o:
            holder.pop(a, None)
    for pid, o in p["adds"].items():
        if o is None:
            continue
        a = "p:" + pid
        holder[a] = o
        k = "waiver" if kind == "waiver" else ("free_agent" if kind == "free_agent" else "commish")
        acq[(a, o)] = [k, ts, p["season"]]
        mv = moves.setdefault(str(o), {}).setdefault(str(p["season"]), {"waiver": 0, "free_agent": 0, "commish": 0})
        mv[k] += 1

# ---- 3. roster origins for current rosters
origins = {}
for o, pids in cur_rosters.items():
    out = []
    for pid in pids:
        a = "p:" + pid
        out.append([pid] + (acq.get((a, o)) or ["original"]))
    origins[str(o)] = out

# ---- 4. trade trees
# For every side of every trade: follow each incoming asset forward while the same team keeps flipping it.
# A pick that gets used becomes the drafted player. Leaves are assets the team still holds, or "gone" (cut/unknown).
trade_by_gave = {}   # (owner, asset) -> list of (ts, trade index)
for i, (ts, season, sides) in enumerate(trades):
    for o, got, gave in sides:
        for a in gave:
            trade_by_gave.setdefault((o, a), []).append((ts, i))
held_now = {}
for o, pids in cur_rosters.items():
    for pid in pids:
        held_now["p:" + pid] = o


def resolve(a):
    """A pick that has been used turns into its player."""
    return "p:" + pick_player[a] if a.startswith("k:") and a in pick_player else a


def follow(o, a, after_ts, depth, seen, leaves, chain):
    """Collect the end state of asset a for team o: assets still held ("h") or lost ("g"), plus the trades in between."""
    a2 = resolve(a)
    nxt = None
    for cand in (a, a2):
        for ts, i in trade_by_gave.get((o, cand), []):
            if ts > after_ts and (nxt is None or ts < nxt[0]):
                nxt = (ts, i)
    if nxt and depth < 12 and nxt[1] not in seen:
        ts, i = nxt
        chain.add(ts)
        got = next(s[1] for s in trades[i][2] if s[0] == o)
        for g in got:
            follow(o, g, ts, depth + 1, seen | {i}, leaves, chain)
        return
    held = held_now.get(a2) == o or (a2.startswith("k:") and holder.get(a2) == o)
    leaves[a2] = "h" if held else "g"


trees = []   # [ts, owner, chain_ts[], held[], gone[]]  (only sides whose assets were flipped at least once)
for i, (ts, season, sides) in enumerate(trades):
    for o, got, gave in sides:
        leaves, chain = {}, set()
        for g in got:
            follow(o, g, ts, 1, {i}, leaves, chain)
        if chain:
            trees.append([ts, o, sorted(chain), [a for a, v in leaves.items() if v == "h"], [a for a, v in leaves.items() if v == "g"]])

# ---- 5. write
players = json.loads((OUT / "players.json").read_text())["players"]
need = set()
for t in trades:
    for s in t[2]:
        need.update(x[2:] for x in s[1] + s[2] if x.startswith("p:"))
need.update(pick_player.values())
for t in trees:
    need.update(x[2:] for x in t[3] + t[4] if x.startswith("p:"))
need.update(r[5] for r in draft_rows)
for pids in cur_rosters.values():
    need.update(pids)
names = {pid: (players[pid][:2] if pid in players else meta_names.get(pid)) for pid in need}
names = {k: v for k, v in names.items() if v}
missing = [pid for pid in need if pid not in names]
out = {
    "gen": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    "seasons": [int(l["season"]) for l in leagues],
    "owners": {uid: i for uid, i in owner_idx.items()},
    "trades": trades,
    "pickPlayer": pick_player,
    "drafts": draft_rows,
    "trees": trees,
    "origins": origins,
    "moves": moves,
    "names": names,
}
(OUT / "ledger.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
print("trades", len(trades), "trees", len(trees), "draft rows", len(draft_rows), "picks->players", len(pick_player), "missing names", len(missing))
