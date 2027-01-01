"""Download the OpenStreetMap-derived data for one rectangle (Overture Maps release).

usage: fetch_map.py OUT_DIR WEST SOUTH EAST NORTH [RELEASE]
needs: pip install pyarrow shapely
"""
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
import pyarrow.compute as pc, pyarrow.fs as fs, pyarrow.parquet as pq, shapely

out = sys.argv[1]
x0, y0, x1, y1 = map(float, sys.argv[2:6])
release = sys.argv[6] if len(sys.argv) > 6 else "2026-12-16.0"
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=os.environ.get("HTTPS_PROXY"))
LAYERS = {
    "segment": "theme=transportation/type=segment",
    "infrastructure": "theme=base/type=infrastructure",
    "water": "theme=base/type=water",
    "land_use": "theme=base/type=land_use",
    "building": "theme=buildings/type=building",
    "place": "theme=places/type=place",
}

def read_file(path):
    f = pq.ParquetFile(s3.open_input_file(path))
    md = f.metadata
    col = {md.schema.column(i).path: i for i in range(md.num_columns)}
    rows = []
    for g in range(md.num_row_groups):
        st = lambda k: md.row_group(g).column(col["bbox." + k]).statistics
        if not (st("xmin").min < x1 and st("xmax").max > x0 and st("ymin").min < y1 and st("ymax").max > y0):
            continue
        t = f.read_row_group(g)
        b = t["bbox"].combine_chunks()
        m = pc.and_(pc.and_(pc.less(b.field("xmin"), x1), pc.greater(b.field("xmax"), x0)),
                    pc.and_(pc.less(b.field("ymin"), y1), pc.greater(b.field("ymax"), y0)))
        rows += t.filter(m).to_pylist()
    return rows

os.makedirs(out, exist_ok=True)
for name, prefix in LAYERS.items():
    sel = fs.FileSelector(f"overturemaps-us-west-2/release/{release}/{prefix}")
    files = [i.path for i in s3.get_file_info(sel) if i.path.endswith(".parquet")]
    with ThreadPoolExecutor(8) as ex:
        rows = [r for part in ex.map(read_file, files) for r in part]
    for r in rows:
        r["geometry"] = json.loads(shapely.to_geojson(shapely.from_wkb(r["geometry"])))
    json.dump(rows, open(f"{out}/{name}.json", "w"), default=str)
    print(name, len(rows))
