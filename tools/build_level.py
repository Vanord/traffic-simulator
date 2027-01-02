"""Turn raw map data into a level file the game can load.

usage: build_level.py RAW_DIR OUT.json TITLE left|right WEST SOUTH EAST NORTH
needs: pip install shapely networkx
"""
import json, math, os, sys
from collections import Counter, defaultdict
import networkx as nx
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.ops import substring, transform
from shapely.strtree import STRtree

raw, out, title, side = sys.argv[1:5]
W, S, E, N = map(float, sys.argv[5:9])
DRIVE = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street"]
MERGE_M = 20.0      # junction nodes closer than this along a road become one junction
SIGNAL_M = 45.0     # a signal this close to a junction controls that junction
# metres per degree at this latitude
kx = 111320 * math.cos(math.radians((S + N) / 2)); ky = 110574
cx, cy = (W + E) / 2, (S + N) / 2
proj = lambda x, y, z=None: ((x - cx) * kx, (cy - y) * ky)     # metres, y down
P = lambda g: transform(proj, g)
load = lambda n: json.load(open(f"{raw}/{n}.json"))
area = P(box(W, S, E, N))
rnd = lambda pts: [[round(x, 1), round(y, 1)] for x, y in pts]

# Overture rules can hold for a part of a street only, given as a share of its length.
def applies(rule, t):
    b = rule.get("between")
    return b is None or b[0] <= t <= b[1]

def access(seg, t):
    """(forward allowed, backward allowed) for an ordinary car."""
    f = b = True
    for r in seg["access_restrictions"] or []:
        w = r["when"] or {}
        if r["access_type"] != "denied" or not applies(r, t) or w.get("during") or w.get("using") or w.get("recognized") or w.get("vehicle"):
            continue
        if w.get("mode") and not {"motor_vehicle", "vehicle", "car"} & set(w["mode"]):
            continue
        if w.get("heading") != "backward": f = False
        if w.get("heading") != "forward": b = False
    return f, b

segs = [s for s in load("segment") if s["subtype"] == "road"]
drivable = [s for s in segs if s["class"] in DRIVE]
use = Counter(c["connector_id"] for s in drivable for c in s["connectors"])
G = nx.MultiGraph()       # edge attrs: line runs u -> v
decor = []

# src and dst keep the direction of the line, because networkx does not keep the order of an edge's ends.
def add_edge(u, v, line, **a):
    G.add_node(u); G.add_node(v)
    G.add_edge(u, v, line=line, src=u, dst=v, **a)

# Cut every street at its junctions and at the edge of the map. Where it leaves the map it gets a "gate".
nb = 0
for s in drivable:
    line = P(shape(s["geometry"]))
    cuts = [c for c in s["connectors"] if use[c["connector_id"]] > 1 or c["at"] in (0.0, 1.0)]
    for c0, c1 in zip(cuts, cuts[1:]):
        if c1["at"] - c0["at"] < 1e-9: continue
        piece = substring(line, c0["at"], c1["at"], normalized=True)
        mid = (c0["at"] + c1["at"]) / 2
        fwd, back = access(s, mid)
        clip = piece.intersection(area)
        parts = [g for g in getattr(clip, "geoms", [clip]) if g.geom_type == "LineString" and g.length > 1]
        for g in parts:
            ends = []
            for pt, orig, cid in ((g.coords[0], piece.coords[0], c0), (g.coords[-1], piece.coords[-1], c1)):
                if math.dist(pt, orig) < 0.05: ends.append(cid["connector_id"])
                else:
                    nb += 1; ends.append(f"gate{nb}")
            if not (fwd or back):
                decor.append(g); continue
            if not fwd:
                g = LineString(g.coords[::-1]); ends.reverse()
            level = next((r["value"] for r in s["level_rules"] or [] if applies(r, mid)), 0)
            sp = next((r["max_speed"] for r in s["speed_limits"] or [] if applies(r, mid) and r["max_speed"]), None)
            kmh = 32 if not sp else sp["value"] * (1.609 if sp["unit"] == "mph" else 1)
            name = next((r["value"] for r in (s["names"] or {}).get("rules") or [] if r["variant"] == "common" and not r["language"] and applies(r, mid)), None) or (s["names"] or {}).get("primary") or ""
            add_edge(*ends, g, cls=s["class"], oneway=fwd != back, level=max(-5, min(5, level)), kmh=round(kmh), name=name)
gate = lambda n: str(n).startswith("gate")

def join(a, b, n):
    """Join edges a and b at their shared node n; None if they are not one continuous road."""
    if a["oneway"] != b["oneway"] or a["cls"] != b["cls"] or a["level"] != b["level"]: return None
    def orient(e, into):
        if (e["dst"] == n) == into: return e["src"], e["dst"], list(e["line"].coords)
        return (None if e["oneway"] else (e["dst"], e["src"], list(e["line"].coords)[::-1]))
    for p, q in ((a, b), (b, a)):
        x, y = orient(p, True), orient(q, False)
        if x and y: return x[0], y[1], LineString(x[2] + y[2][1:])
    return None

# Join the pieces of a street at every point that is no junction.
def smooth():
    changed = True
    while changed:
        changed = False
        for n in list(G.nodes):
            es = list(G.edges(n, keys=True, data=True))
            if gate(n) or G.degree(n) != 2 or len(es) != 2: continue
            r = join(es[0][3], es[1][3], n)
            if not r or r[0] == r[1]: continue
            a = {k: v for k, v in es[0][3].items() if k not in ("line", "src", "dst")}
            a["name"] = a["name"] or es[1][3]["name"]
            G.remove_node(n); add_edge(r[0], r[1], r[2], **a); changed = True

def prune():
    """Keep only roads that lie on a way in -> way out; the rest is scenery."""
    D = nx.MultiDiGraph()
    for u, v, k, d in G.edges(keys=True, data=True):
        D.add_edge(d["src"], d["dst"])
        if not d["oneway"]: D.add_edge(d["dst"], d["src"])
    D.add_node("IN"); D.add_node("OUT")
    for n in list(D):
        if gate(n):
            if D.out_degree(n): D.add_edge("IN", n)
            if D.in_degree(n): D.add_edge(n, "OUT")
    ok = nx.descendants(D, "IN") & nx.ancestors(D, "OUT")
    again = False
    for u, v, k, d in list(G.edges(keys=True, data=True)):
        dead = any(G.degree(n) == 1 and not gate(n) for n in (u, v))
        if u not in ok or v not in ok or dead or u == v:
            decor.append(d["line"]); G.remove_edge(u, v, k); again = True
    G.remove_nodes_from([n for n in list(G) if G.degree(n) == 0])
    if again: prune()

prune(); smooth()
# contract short links between junctions into one junction
fill = []
pos = {}
for u, v, d in G.edges(data=True):
    pos[d["src"]] = d["line"].coords[0]; pos[d["dst"]] = d["line"].coords[-1]
# Union-find: every junction points to the one it was merged into.
uf = {n: n for n in G}
def find(n):
    while uf[n] != n: n = uf[n]
    return n
members = {n: [n] for n in G}
for u, v, k, d in sorted(G.edges(keys=True, data=True), key=lambda e: e[3]["line"].length):
    if d["line"].length >= MERGE_M or gate(u) or gate(v): continue
    a, b = find(u), find(v)
    if a == b: continue
    if max(math.dist(pos[p], pos[q]) for p in members[a] for q in members[b]) > 38: continue
    uf[a] = b; members[b] += members.pop(a)
H = nx.MultiGraph()
for u, v, k, d in G.edges(keys=True, data=True):
    a, b = find(d["src"]), find(d["dst"])
    if a == b and d["line"].length < 60:
        fill.append((d["line"], d["cls"], d["oneway"], d["level"])); continue
    H.add_node(a); H.add_node(b)
    H.add_edge(a, b, **{**d, "src": a, "dst": b})
centre = {b: tuple(sum(pos[m][i] for m in ms) / len(ms) for i in (0, 1)) for b, ms in members.items()}
spread = {b: max(math.dist(centre[b], pos[m]) for m in ms) for b, ms in members.items()}
G = H
prune(); smooth()

# Give every traffic light to the nearest junction along its street.
signals = set()
for r in load("infrastructure"):
    if r["class"] != "traffic_signals" or r["geometry"]["type"] != "Point": continue
    p = P(shape(r["geometry"]))
    best = None
    for u, v, d in G.edges(data=True):
        if d["line"].distance(p) > 4: continue
        at = d["line"].project(p)
        for n, dist in ((d["src"], at), (d["dst"], d["line"].length - at)):
            if G.degree(n) >= 3 and not gate(n) and dist < SIGNAL_M and (best is None or dist < best[0]): best = (dist, n)
    for l, *_ in fill:
        if l.distance(p) < 4:
            n = min(centre, key=lambda n: math.dist(centre[n], (p.x, p.y)))
            if n in G and G.degree(n) >= 3: best = (0, n)
    if best: signals.add(best[1])

# roads too short to hold a car next to the map edge: the junction itself becomes the way in/out
gates = {n for n in G if gate(n)}
for u, v, k, d in list(G.edges(keys=True, data=True)):
    if d["line"].length < 16 and u in gates and v in gates: G.remove_edge(u, v, k)
    elif d["line"].length < 16 and (u in gates) != (v in gates):
        g, n = (u, v) if u in gates else (v, u)
        fill.append((d["line"], d["cls"], d["oneway"], d["level"])); G.remove_edge(u, v, k)
        if G.degree(g) == 0: G.remove_node(g)
        if n not in gates: centre[n] = pos[g]; spread[n] = 0        # keep the way out at the map edge
        gates.add(n); signals.discard(n)
G.remove_nodes_from([n for n in list(G) if G.degree(n) == 0])
gates &= set(G)
signals &= set(G)

ids = {n: i for i, n in enumerate(G)}
nodes = [dict(x=round(centre.get(n, pos.get(n))[0], 1), y=round(centre.get(n, pos.get(n))[1], 1),
              r=round(spread.get(n, 0), 1), gate=n in gates, signal=n in signals) for n in ids]

# A guess from the class of the street: [forward, backward]. Real lane counts from OpenStreetMap replace it below.
def lanes(c, oneway):
    big = c in ("motorway", "trunk", "primary")
    return [2, 0] if oneway and big else [1, 0] if oneway else [2, 2] if big else [1, 1]

roads = [dict(a=ids[d["src"]], b=ids[d["dst"]], pts=rnd(d["line"].simplify(0.3).coords), cls=d["cls"], name=d["name"],
              lanes=lanes(d["cls"], d["oneway"]), kmh=d["kmh"], level=d["level"]) for _, _, d in G.edges(data=True)]

# Straight from OpenStreetMap, when tools/fetch_osm.py has been run: lane counts and bus lines
bus_lines = []
osm = load("osm")["elements"] if os.path.exists(f"{raw}/osm.json") else []
ways = {e["id"]: (P(LineString([(q["lon"], q["lat"]) for q in e["geometry"]])), e["tags"]) for e in osm if e["type"] == "way" and len(e["geometry"]) > 1}
stops_at = {e["id"]: Point(proj(e["lon"], e["lat"])) for e in osm if e["type"] == "node"}
shapes = [LineString(r["pts"]) for r in roads]

# Compare five points along each road with the OpenStreetMap ways there, and take the lane count found most often.
counted = 0
for r, line in zip(roads, shapes):
    votes = Counter()
    for t in (0.2, 0.35, 0.5, 0.65, 0.8):
        q = line.interpolate(t, normalized=True)
        d, tags = min(((g.distance(q), i) for i, (g, tags) in ways.items() if tags["highway"] in DRIVE), default=(99, None))
        if d < 2 and ways[tags][1].get("lanes", "").isdigit(): votes[int(ways[tags][1]["lanes"])] += 1
    if votes:
        n = votes.most_common(1)[0][0]; counted += 1
        r["lanes"] = [min(n, 4), 0] if r["lanes"][1] == 0 else [max(1, min(n // 2, 3))] * 2

# Direction of a line at s metres, as a unit vector.
def heading(line, s):
    a, b = line.interpolate(max(s - 2, 0)), line.interpolate(min(s + 2, line.length))
    d = math.hypot(b.x - a.x, b.y - a.y) or 1
    return (b.x - a.x) / d, (b.y - a.y) / d

def locate(p, h):
    """Nearest road direction at point p for a vehicle heading h: (distance, road, direction, metres along)."""
    best = None
    for i, (r, line) in enumerate(zip(roads, shapes)):
        d = line.distance(p)
        if d > 14 or best and d >= best[0]: continue
        at = line.project(p); g = heading(line, at); dot = g[0] * h[0] + g[1] * h[1]
        if abs(dot) < 0.7 or dot < 0 and r["lanes"][1] == 0: continue
        best = (d, i, 0 if dot > 0 else 1, at if dot > 0 else line.length - at)
    return best

ends = lambda x: (roads[x[0]]["a"], roads[x[0]]["b"])[::1 if x[1] == 0 else -1]
R = nx.DiGraph()        # one node per road direction
dirs = [(i, d) for i, r in enumerate(roads) for d in (0, 1) if r["lanes"][d]]
by_start = defaultdict(list)
for x in dirs: by_start[ends(x)[0]].append(x)
for x in dirs:
    if nodes[ends(x)[1]]["gate"]: continue
    for y in by_start[ends(x)[1]]:
        if y[0] != x[0]: R.add_edge(x, y, w=shapes[y[0]].length)

# Follow each bus line along the finished roads: sample its route, find the road at each point, then fill the gaps with the shortest way.
for rel in osm:
    if rel["type"] != "relation" or rel["tags"].get("ref", "N").startswith("N"): continue    # N: night buses
    chain = []          # runs of ways that follow on from each other, in travel order
    members = [ways[m["ref"]][0] for m in rel["members"] if m["type"] == "way" and m["ref"] in ways and not m["role"].startswith(("platform", "stop"))]
    for k, g in enumerate(members):
        c = list(g.coords)
        near = lambda p, q: math.dist(p, q) < 1
        if chain and near(chain[-1][-1], c[-1]): c.reverse()
        elif not (chain and near(chain[-1][-1], c[0])):
            nxt = members[k + 1].coords if k + 1 < len(members) else None
            if nxt and (near(c[0], nxt[0]) or near(c[0], nxt[-1])): c.reverse()
            chain.append(c); continue
        chain[-1] += c[1:]
    seen = []
    for c in chain:
        line = LineString(c); s = 3.0
        while s < line.length:
            at = line.interpolate(s)
            hit = locate(at, heading(line, s)) if area.contains(at) else None
            if hit and hit[0] < 7:
                if seen and seen[-1][0] == hit[1:3]: seen[-1][1] += 1
                else: seen.append([hit[1:3], 1])
            s += 5
    legs = []
    for x, n in seen:
        if n * 5 < min(12, shapes[x[0]].length * 0.4) or legs and legs[-1] == x: continue
        if not legs: legs = [x]; continue
        try: legs += nx.shortest_path(R, legs[-1], x, weight="w")[1:]
        except (nx.NetworkXNoPath, nx.NodeNotFound): pass
    # a line that starts or ends inside the map must still come in and go out by a road that leaves it
    inside = lambda i: not nodes[i]["gate"]
    if len(legs) < 2 or len(legs) != len(set(legs)) or inside(ends(legs[0])[0]) or inside(ends(legs[-1])[1]):
        print("skipped bus", rel["tags"].get("ref"), rel["tags"].get("to"), len(legs)); continue
    halts = []
    for m in rel["members"]:
        if m["type"] != "node" or not m["role"].startswith("stop") or m["ref"] not in stops_at: continue
        p = stops_at[m["ref"]]
        opts = [(shapes[x[0]].distance(p), k) for k, x in enumerate(legs)]
        d, k = min(opts)
        if d > 8: continue
        line = shapes[legs[k][0]]; at = line.project(p)
        halts.append([k, round(at if legs[k][1] == 0 else line.length - at, 1)])
    bus_lines.append(dict(ref=rel["tags"]["ref"], to=rel["tags"].get("to", ""), legs=[list(x) for x in legs], stops=sorted(halts)))
print(f"{counted} of {len(roads)} roads have a lane count, {len(bus_lines)} bus lines, {sum(len(b['stops']) for b in bus_lines)} stops")

# ---- Tidy: one standard look instead of every small kink in the survey ----
KINK_M = 3.5        # bends smaller than this are straightened out
CORNER_R = 18.0     # radius of the curve that replaces a real corner
PAVEMENT_M = 2.4    # clear strip beside every road
LANE_M = 3.2
at_node = lambda n: (nodes[n]["x"], nodes[n]["y"])
for r in roads: r["pts"] = [tuple(p) for p in r["pts"]]
length = lambda r: LineString(r["pts"]).length
for b in bus_lines:
    b["legs"] = [tuple(x) for x in b["legs"]]
    b["stops"] = [(b["legs"][k], m) for k, m in b["stops"]]

def rename(old, new, flip=False, offset=0.0, scale=1.0):
    """Point bus lines at the road that replaces another. Positions run in the direction of travel."""
    def place(x, m):
        if x[0] != old: return x, m
        L = old_len * scale; m *= scale
        ahead = m if x[1] == 0 else L - m            # measured along the old road
        if flip: ahead = L - ahead
        d = x[1] ^ flip
        return (new, d), (offset + ahead if d == 0 else new_len - offset - ahead)
    for b in bus_lines:
        b["stops"] = [place(*q) for q in b["stops"]]
        legs = []
        for x in b["legs"]:
            y = (new, x[1] ^ flip) if x[0] == old else x
            if not legs or legs[-1] != y: legs.append(y)
        b["legs"] = legs

# the two halves of one divided road leave the map at one place
gate_ids = [i for i, n in enumerate(nodes) if n["gate"]]
at_gate = lambda g: [r for r in roads if r and g in (r["a"], r["b"])]
for g in gate_ids:
    for h in gate_ids:
        A, B = at_gate(g), at_gate(h)
        if g >= h or len(A) != 1 or len(B) != 1 or math.dist(at_node(g), at_node(h)) > 24: continue
        if A[0]["lanes"][1] or B[0]["lanes"][1] or (A[0]["a"] == g) == (B[0]["a"] == h) or A[0]["level"] != B[0]["level"]: continue
        nodes[g]["x"], nodes[g]["y"] = [round((p + q) / 2, 1) for p, q in zip(at_node(g), at_node(h))]
        for r in B:
            for e in "ab":
                if r[e] == h: r[e] = g

def snap(r):
    """Run both ends straight into the middle of their junctions."""
    pts = list(r["pts"])
    for e in (0, 1):
        n = r["ab"[e]]; c = at_node(n)
        if e: pts.reverse()
        reach = max(nodes[n]["r"] + 6, 8) if not nodes[n]["gate"] else 3
        while len(pts) > 2 and math.dist(pts[0], c) < reach: pts.pop(0)
        if math.dist(pts[0], c) > 0.1:
            if len(pts) == 2 and math.dist(pts[0], c) < reach: pts[0] = c
            else: pts.insert(0, c)
        if e: pts.reverse()
    r["pts"] = pts

# Gives road i another line and moves the bus stops along with it.
def replace_line(i, pts):
    global old_len, new_len
    old_len = length(roads[i]); roads[i]["pts"] = pts; new_len = length(roads[i])
    rename(i, i, scale=new_len / old_len)

for i, r in enumerate(roads):
    keep = r["pts"]; snap(r); pts = r["pts"]; r["pts"] = keep
    replace_line(i, pts)

# a divided road becomes one road with lanes both ways
for i, r in enumerate(roads):
    for j, q in enumerate(roads):
        if not r or not q or i >= j or (r["a"], r["b"]) != (q["b"], q["a"]) or r["lanes"][1] or q["lanes"][1]: continue
        A, B = LineString(r["pts"]), LineString(q["pts"][::-1])
        if A.hausdorff_distance(B) > 20 or r["level"] != q["level"]: continue
        mid = [tuple((p + o) / 2 for p, o in zip(A.interpolate(t / 24, True).coords[0], B.interpolate(t / 24, True).coords[0])) for t in range(25)]
        replace_line(i, mid)
        old_len = B.length; rename(j, i, flip=True, scale=new_len / old_len)
        r["lanes"] = [r["lanes"][0], q["lanes"][0]]; r["name"] = r["name"] or q["name"]
        roads[j] = None

# with the islands gone, many junctions are no longer junctions
again = True
while again:
    again = False
    for n in range(len(nodes)):
        at = [i for i, r in enumerate(roads) if r and n in (r["a"], r["b"])]
        if nodes[n]["gate"] or len(at) != 2: continue
        i, j = at; r, q = roads[i], roads[j]
        if n == r["a"] == q["b"] : i, j, r, q = j, i, q, r
        turned = not (r["b"] == n and q["a"] == n)
        one_way = r["lanes"][1] == 0 or q["lanes"][1] == 0
        if turned and one_way or {r["a"], r["b"]} == {q["a"], q["b"]}: continue
        if r["level"] != q["level"] or sorted(r["lanes"]) != sorted(q["lanes"]): continue
        # turn both so that r runs into n and q runs out of it
        for k, x, want in ((i, r, "b"), (j, q, "a")):
            if x[want] != n:
                x["a"], x["b"] = x["b"], x["a"]; x["pts"] = x["pts"][::-1]; x["lanes"] = x["lanes"][::-1]
                old_len = new_len = length(x); rename(k, k, flip=True)
        if r["lanes"] != q["lanes"]: continue
        la, lb = length(r), length(q); new_len = la + lb
        old_len = la; rename(i, i)
        old_len = lb; rename(j, i, offset=la)
        r["pts"] = r["pts"] + q["pts"][1:]; r["b"] = q["b"]; r["name"] = r["name"] or q["name"]
        roads[j] = None; again = True

# Removes small bends and turns real corners into smooth curves. import.js does the same for imported maps.
def straighten(pts):
    pts = list(LineString(pts).simplify(KINK_M).coords)
    i = 1
    while i < len(pts) - 2:         # two bends close together are one bend
        if math.dist(pts[i], pts[i + 1]) < 14:
            pts[i:i + 2] = [((pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2)]
        else: i += 1
    out = [pts[0]]
    for a, b, c in zip(pts, pts[1:], pts[2:]):
        u, v = math.dist(a, b), math.dist(b, c)
        turn = abs(math.remainder(math.atan2(c[1] - b[1], c[0] - b[0]) - math.atan2(b[1] - a[1], b[0] - a[0]), math.tau))
        cut = min(CORNER_R * math.tan(min(turn, 2.8) / 2), u * 0.48, v * 0.48)
        p = [b[k] + (a[k] - b[k]) * cut / u for k in (0, 1)]; q = [b[k] + (c[k] - b[k]) * cut / v for k in (0, 1)]
        steps = max(1, min(8, round(turn / 0.15)))
        for t in (x / steps for x in range(steps + 1)):
            out.append(tuple((1 - t) ** 2 * p[k] + 2 * t * (1 - t) * b[k] + t * t * q[k] for k in (0, 1)))
    return out + [pts[-1]]

for i, r in enumerate(roads):
    if r: replace_line(i, straighten(r["pts"]))

# number everything again without the gaps
road_no = {i: k for k, i in enumerate(i for i, r in enumerate(roads) if r)}
used = sorted({r[e] for r in roads if r for e in "ab"})
node_no = {n: k for k, n in enumerate(used)}
roads = [r for r in roads if r]
for r in roads: r["a"], r["b"], r["pts"] = node_no[r["a"]], node_no[r["b"]], rnd(r["pts"])
nodes = [nodes[n] for n in used]
for i, n in enumerate(nodes):
    if sum(i in (r["a"], r["b"]) for r in roads) < 3: n["signal"] = False
for b in bus_lines:
    b["stops"] = sorted([b["legs"].index(x), round(m, 1)] for x, m in b["stops"])
    b["legs"] = [[road_no[i], d] for i, d in b["legs"]]

from shapely.ops import unary_union
# A direction that leads only into streets coming the other way has no way out: make that street one-way.
ends = lambda i, d: (roads[i]["a"], roads[i]["b"]) if d == 0 else (roads[i]["b"], roads[i]["a"])
runs = [(i, d) for i, r in enumerate(roads) for d in (0, 1) if r["lanes"][d]]
free = {x for x in runs if nodes[ends(*x)[1]]["gate"]}
while more := {x for x in runs if x not in free and any(y[0] != x[0] and ends(*y)[0] == ends(*x)[1] for y in free)}: free |= more
for i, d in set(runs) - free: roads[i]["lanes"][d] = 0

# The space that roads and pavements take. Buildings are cut back to its edge.
corridor = unary_union([LineString(r["pts"]).buffer(sum(r["lanes"]) * LANE_M / 2 + PAVEMENT_M, cap_style="flat") for r in roads]
                       + [Point(n["x"], n["y"]).buffer(LANE_M + PAVEMENT_M + 2) for n in nodes if not n["gate"]])

# Outlines from one of the raw files, cut to the map and simplified.
def polys(name, keep=lambda r: True, min_area=20, tol=0.4):
    res = []
    for r in load(name):
        g = shape(r["geometry"])
        if g.geom_type not in ("Polygon", "MultiPolygon") or not keep(r): continue
        g = P(g).buffer(0).intersection(area)
        for q in getattr(g, "geoms", [g]):
            if q.geom_type == "Polygon" and q.area > min_area:
                q = Polygon(q.exterior).simplify(tol)
                if q.geom_type == "Polygon" and q.is_valid: res.append(rnd(q.exterior.coords[:-1]))
    return res

GREEN = {"park", "garden", "grass", "cemetery", "churchyard", "recreation_ground", "village_green", "religious", "flowerbed", "grave_yard"}

# What each building is used for: the building's own tag, then the land it stands on, then the places inside it.
BY_TAG = {"residential": "home", "medical": "health", "education": "school", "religious": "civic", "civic": "civic",
          "entertainment": "civic", "transportation": "transport", "commercial": "office"}
BY_CLASS = {"retail": "shop", "supermarket": "shop", "hotel": "shop", "kiosk": "shop"}
BY_LAND = {"medical": "health", "education": "school", "residential": "home"}
BY_PLACE = {"food_and_drink": "shop", "shopping": "shop", "lodging": "shop", "health_care": "health", "education": "school",
            "services_and_business": "office", "cultural_and_historic": "civic", "community_and_government": "civic",
            "arts_and_entertainment": "civic", "travel_and_transportation": "transport"}
land = [(P(shape(r["geometry"])).buffer(0), r["class"], r["subtype"]) for r in load("land_use")
        if r["geometry"]["type"] in ("Polygon", "MultiPolygon")]
places = [r for r in load("place") if (r.get("confidence") or 0) > 0.6 and (r.get("taxonomy") or {}).get("hierarchy")]
pts = [P(shape(r["geometry"])) for r in places]
tree = STRtree(pts)

# r: the building's record. g: its outline.
def use_of(r, g):
    k = BY_CLASS.get(r["class"]) or BY_TAG.get(r["subtype"])
    if k: return k
    p = g.representative_point()
    on = [(c, s) for poly, c, s in land if poly.contains(p)]
    for c, s in on:
        if s in BY_LAND or c == "residential": return BY_LAND.get(s, "home")
    votes = Counter()
    for i in tree.query(g, predicate="contains"):
        h = places[i]["taxonomy"]["hierarchy"]
        votes["health" if "hospital" in h else BY_PLACE.get(h[0], "")] += 20 if "hospital" in h else 1
    votes.pop("", None)
    if votes: return votes.most_common(1)[0][0]
    for c, s in on:
        if c == "commercial": return "office"
        if c == "retail": return "shop"
    return "other"

buildings = []
for r in load("building"):
    if r["geometry"]["type"] not in ("Polygon", "MultiPolygon"): continue
    whole = P(shape(r["geometry"])).buffer(0)
    clip = whole.intersection(area).difference(corridor)
    for q in getattr(clip, "geoms", [clip]):
        if q.geom_type != "Polygon" or q.area < 30: continue
        t = Polygon(q.exterior).simplify(0.8)
        if t.geom_type == "Polygon" and t.is_valid: buildings.append(dict(use=use_of(r, whole), pts=rnd(t.exterior.coords[:-1])))

paths = [P(shape(s["geometry"])).intersection(area) for s in segs if s["class"] in ("pedestrian", "service")]
paths = [g for m in paths for g in getattr(m, "geoms", [m]) if g.geom_type == "LineString" and g.length > 3]
level = dict(
    format=1, title=title, drive_side=side, source="© OpenStreetMap contributors, Overture Maps Foundation (ODbL)",
    size=[round(v, 1) for v in area.bounds], nodes=nodes, roads=roads, bus_lines=bus_lines,
    side_streets=[rnd(l.simplify(2.0).coords) for l in decor], paths=[rnd(l.simplify(2.0).coords) for l in paths],
    buildings=buildings, water=polys("water", min_area=100), green=polys("land_use", lambda r: r["class"] in GREEN or r["subtype"] in GREEN))
json.dump(level, open(out, "w"), separators=(",", ":"), ensure_ascii=False)
L = [LineString(r["pts"]).length for r in roads]
print(f"{len(nodes)} nodes, {len(roads)} roads, {sum(L)/1000:.1f} km, {sum(n['signal'] for n in nodes)} signals, "
      f"{sum(n['gate'] for n in nodes)} gates, {sum(r['lanes'][1]==0 for r in roads)} one-way, shortest {sorted(L)[:6]}, "
      f"{len(level['buildings'])} buildings, {len(level['water'])} water, {len(level['green'])} green, {len(decor)} side streets")
print(Counter(b["use"] for b in buildings))
