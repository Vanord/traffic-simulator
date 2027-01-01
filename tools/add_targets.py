"""Add the places people drive to (shops, food, pubs, schools, hospitals) to a finished level.

usage: targets.py RAW_DIR LEVEL.json WEST SOUTH EAST NORTH      (RAW_DIR/place.json comes from fetch_map.py)
"""
import json, math, sys
raw, out = sys.argv[1:3]
W, S, E, N = map(float, sys.argv[3:7])
kx = 111320 * math.cos(math.radians((S + N) / 2)); ky = 110574; cx, cy = (W + E) / 2, (S + N) / 2
KIND = {"fast_food_restaurant": "fast", "food_court": "fast", "food_truck_stand": "fast", "casual_eatery": "fast",
        "restaurant": "eat", "cafe": "eat", "coffee_shop": "eat", "bar": "pub", "lounge": "pub", "brewery": "pub",
        "hospital": "hospital", "outpatient_care_facility": "hospital", "primary_care_or_general_clinic": "hospital",
        "elementary_school": "school", "high_school": "school", "middle_school": "school", "preschool": "school", "college_university": "school",
        "convenience_store": "shop", "department_store": "shop", "shopping_mall": "shop", "warehouse_club_store": "shop", "superstore": "shop",
        "food_and_beverage_store": "shop", "pharmacy_and_drug_store": "shop"}
level = json.load(open(out)); s = level["size"]; res = []; seen = set()
best = sorted((r for r in json.load(open(raw + "/place.json")) if (r.get("confidence") or 0) > .6), key=lambda r: -r["confidence"])
count = {}
for r in best:
    c = r.get("basic_category") or ""; k = KIND.get(c) or ("shop" if c.endswith("_store") or c == "shopping" else None); n = ((r.get("names") or {}).get("primary") or "").strip()
    if not k or not n or k == "hospital" and n.lower().startswith(("dr ", "dr. ", "mr ", "mrs ", "ms ")): continue
    x, y = r["geometry"]["coordinates"]; x = round((x - cx) * kx, 1); y = round((cy - y) * ky, 1)
    if not (s[0] < x < s[2] and s[1] < y < s[3]) or (k, n) in seen or count.get(k, 0) >= 300: continue
    seen.add((k, n)); count[k] = count.get(k, 0) + 1; res.append([k, x, y, n[:40]])
level["targets"] = res
json.dump(level, open(out, "w"), ensure_ascii=False, separators=(",", ":"))
print(out, count)
