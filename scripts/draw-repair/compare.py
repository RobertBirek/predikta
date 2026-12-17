"""Porównanie publicznego wyciągu z archiwum MBNet i odpowiedziami LOTTO OpenAPI."""
import json
import re
import sys
from datetime import datetime
from pathlib import Path

root = Path(sys.argv[1])
archives = {}
for key in ("lotto", "lotto_plus", "ekstra_pensja", "ekstra_premia"):
    html = (root / key.replace("_", "-")).read_text()
    for num, day, month, balls in re.findall(
        r"<td>(\d+)</td> <td>\D+(\d\d)\.(\d\d)\.2026</td> <td>([0-9 +]+)</td>", html
    ):
        main, _, extra = balls.partition("+")
        archives[key, int(num)] = (f"2026-{month}-{day}", list(map(int, main.split())), list(map(int, extra.split())))


def validate(condition, identity):
    if not condition:
        raise ValueError(f"Niezgodność źródeł lub reguł gry dla {identity}")


def compare(row):
    key, number = identity = row["key"], row["id"]
    game = "".join(word.capitalize() for word in key.split("_"))
    prefix = ("Lotto" if game.startswith("Lotto") else "EkstraPensja") + str(number)
    date = datetime.fromisoformat(row["date"])
    items = json.loads((root / (prefix + ".json")).read_text())["items"]
    prizes = json.loads((root / (prefix + "-tiers.json")).read_text())
    matches = [r for group in items for r in group["results"] if r["gameType"] == game and r["drawSystemId"] == number]
    validate(matches and all(r == matches[0] for r in matches), identity)
    result = matches[0]
    [tier] = [p for p in prizes if p["gameType"] == game]
    for source in (result, tier):
        validate(source["drawSystemId"] == number and datetime.fromisoformat(source["drawDate"].replace("Z", "+00:00")) == date, identity)
    main, extra = sorted(result["resultsJson"]), sorted(result["specialResults"])
    validate((date.date().isoformat(), main, extra) == archives[identity], identity)
    lotto = game.startswith("Lotto")
    for balls, size, maximum in [(main, 6 if lotto else 5, 49 if lotto else 35), (extra, 0 if lotto else 1, 4)]:
        validate(len(balls) == len(set(balls)) == size and all(type(n) is int and 1 <= n <= maximum for n in balls), identity)
    tiers = {code: [p["prize"], p["prizeValue"]] for code, p in tier["prizes"].items()}
    validate(set(tiers) == set(map(str, range(1, 5 if lotto else 9))), identity)
    validate(all(type(w) is int and w >= 0 and a >= 0 for w, a in tiers.values()), identity)
    before = {k: row[k] for k in ("main", "special", "type", "tiers")}
    after = dict(main=main, special=extra, type=game, tiers=tiers)
    if before["type"] is None and sorted(before["main"]) == main and before["special"] == extra:
        after.update(main=before["main"], type=None)
    validate(before["tiers"].keys() <= tiers.keys(), identity)
    return dict(key=key, id=number, date=row["date"], before=before, after=after, result=result)


rows = [compare(row) for row in map(json.loads, (root / "baseline.ndjson").read_text().splitlines())]
validate(len(rows) == len({(r["key"], r["id"]) for r in rows}) == 620, "zakres")
for row in sorted(rows, key=lambda r: (r["key"], r["id"])):
    if row["before"] != row["after"]:
        print(json.dumps(row, sort_keys=True, separators=(",", ":"), allow_nan=False))
