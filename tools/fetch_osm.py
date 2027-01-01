"""Download what the Overture data lacks straight from OpenStreetMap: bus lines, bus stops and lane counts.

usage: fetch_osm.py OUT_DIR WEST SOUTH EAST NORTH
"""
import json, os, sys, urllib.parse, urllib.request

out = sys.argv[1]
w, s, e, n = map(float, sys.argv[2:6])
box = f"({s},{w},{n},{e})"
query = f"""[out:json][timeout:50];
way[highway]{box}; out tags geom;
rel[type=route][route=bus]{box}->.lines; .lines out body;
node(r.lines){box}; out skel;"""
os.makedirs(out, exist_ok=True)
for host in ("overpass-api.de", "overpass.kumi.systems"):
    try:
        req = urllib.request.Request(f"https://{host}/api/interpreter", urllib.parse.urlencode({"data": query}).encode(),
                                     {"User-Agent": "traffic-simulator-level-builder"})
        data = json.load(urllib.request.urlopen(req, timeout=55))
        json.dump(data, open(f"{out}/osm.json", "w"))
        print(host, len(data["elements"]), "elements")
        break
    except Exception as err:
        print(host, "failed:", err)
else:
    sys.exit("no server answered, try again later")
