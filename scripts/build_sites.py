"""Keep the entrance review allowlist in sync with the public shelter directory."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    sites = {}
    for p in json.loads((ROOT/"frontend/src/shelters.json").read_text())["places"]:
        sites[p["id"]] = {**{k:p[k] for k in ("city","state","lat","lng")},
                          "name":p["name"] or p["address"]}
    (ROOT/"backend/config/sites.json").write_text(json.dumps(sites,ensure_ascii=False,indent=2)+"\n")


if __name__ == "__main__":
    main()
