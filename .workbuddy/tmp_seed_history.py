import json, subprocess, os
HERE = r"C:\Users\lenovo\daily-apk"
HISTORY = os.path.join(HERE, "generator", "history.json")
out = subprocess.run(["git", "-C", HERE, "log", "--format=%H", "--all", "--grep=^daily: "],
                     capture_output=True, text=True).stdout.split()
items = {}
for h in out:
    blob = subprocess.run(["git", "-C", HERE, "show", f"{h}:docs/data.json"],
                          capture_output=True, text=True).stdout
    try:
        d = json.loads(blob)
    except Exception:
        continue
    date = d.get("date")
    if not date:
        continue
    items[date] = {"date": date,
                   "psychology": (d.get("psychology") or {}).get("title", ""),
                   "mao": (d.get("mao") or {}).get("title", "")}
hist = sorted(items.values(), key=lambda x: x["date"])
with open(HISTORY, "w", encoding="utf-8") as f:
    json.dump(hist, f, ensure_ascii=False, indent=2)
for x in hist:
    print(x["date"], "|", x["psychology"], "|", x["mao"])
print("COUNT", len(hist))
