"""Porównanie offline migawki historycznej, odpowiedzi OpenAPI i archiwów HTML."""
import csv
from datetime import datetime
import json
from pathlib import Path
import re
import sys
from zoneinfo import ZoneInfo

ZONE = ZoneInfo("Europe/Warsaw")
RULES = {"ekstra_premia": ("EkstraPremia", 5, 35, 4), "kaskada": ("Kaskada", 12, 24, 0),
         "lotto": ("Lotto", 6, 49, 0), "keno": ("Keno", 20, 70, 0), "mini_lotto": ("MiniLotto", 5, 42, 0)}


def numbers(main, special):
    return sorted(main), sorted(special)


def valid(draw, rule):
    main, extra = draw
    _, size, limit, bonus = rule
    return (len(main) == len(set(main)) == size and 1 <= min(main) <= max(main) <= limit
            and (not extra if not bonus else len(extra) == 1 and 1 <= extra[0] <= bonus))


def fmt(draw):
    main, extra = draw
    return " ".join(map(str, main)) + (" + " + " ".join(map(str, extra)) if extra else "")


def archive(root, key, ident, day):
    if key == "keno":
        url = f"https://www.multipasko.pl/wyniki-lotto/keno/{ident}"
        content = (root / f"k{ident}").read_text().split(f'lid={ident}"')[1].split('</tr>')[0]
        stamp, clock = re.search(r'class="wyn2">(\d\d\.\d\d\.\d{4})<br>.*?<span>(\d\d:\d\d)</span>', content).groups()
        main = [int(n) for n in re.findall(r"<li[^>]*>\s*(\d+)", content.split("</ul>")[0])]
        extra = []
    else:
        slug = key.replace("_", "-")
        url = f"https://www.mbnet.com.pl/archiwum/{slug}/{day.year}"
        content = (root / f"{slug}-{day.year}").read_text()
        [row] = re.findall(rf"<td>{ident}</td>\s*<td>[^<\d]*(\d\d\.\d\d\.\d{{4}})(?:\s+(\d\d:\d\d))?</td>\s*<td>([0-9 +]+)</td>", content)
        stamp, clock, digits = row
        a, _, b = digits.partition("+")
        main, extra = list(map(int, a.split())), list(map(int, b.split()))
    actual = datetime.strptime(stamp, "%d.%m.%Y").date()
    return numbers(main, extra), actual, clock, url


def mega(root, ident, local):
    path = root / f"m{ident}"
    if not path.exists():
        return "", ""
    text = path.read_text().split(f">{ident}. </li>")[1].split("</ul>")[0]
    stamp = re.search(r'date_in_list">(\d\d\.\d\d\.\d{4})', text)[1]
    clock = re.search(r'>\s*(\d\d:\d\d)</span>', text)[1]
    digits = re.findall(r'(?:numbers_in_list"[^>]*|pierwsza_liczba_w_nowym_wierszu")>\s*(\d+)\s*<', text)
    if local.strftime("%d.%m.%Y %H:%M") != f"{stamp} {clock}" or len(digits) != 20:
        raise ValueError(ident)
    return fmt(numbers(list(map(int, digits)), [])), f"https://megalotto.pl/wyniki/keno/losowanie-numer-{ident}"


def compare(root):
    api = {}
    for packet in map(json.loads, (root / "api.jsonl").read_text().splitlines()):
        key = packet["key"]
        if packet["status"] != 200:
            raise ValueError(key)
        for hit in packet["hits"]:
            if hit["gameType"] != RULES[key][0]:
                continue
            idx = (key, hit["drawSystemId"])
            if idx in api or hit["groupId"] != idx[1] or idx[1] not in packet["ids"]:
                raise ValueError(idx)
            api[idx] = hit
    for row in map(json.loads, (root / "history.jsonl").read_text().splitlines()):
        key, ident = row["key"], row["id"]
        hit = api.pop((key, ident))
        local = datetime.fromisoformat(row["date"]).astimezone(ZONE)
        operator = datetime.fromisoformat(hit["drawDate"].replace("Z", "+00:00")).astimezone(ZONE)
        stored = numbers(row["main"], row["special"])
        official = numbers(hit["resultsJson"], hit["specialResults"])
        public, day, clock, url = archive(root, key, ident, local.date())
        second, second_url = mega(root, ident, local) if key == "keno" else ("", "")
        if day != local.date() or day != operator.date():
            verdict = "rozbieżność dat"
        elif stored == official == public:
            verdict = "zgodne" if valid(public, RULES[key]) else "zgodne poza bieżącymi regułami"
        elif official == public and valid(public, RULES[key]):
            verdict = "dwa źródła za korektą"
        elif stored == official and valid(public, RULES[key]):
            if second:
                verdict = "dwa archiwa za korektą" if second == fmt(public) else "rozbieżność archiwów"
            else:
                verdict = "tylko archiwum za korektą"
        else:
            verdict = "do dalszej weryfikacji"
        yield dict(gra=key, losowanie=ident, baza_czas=local.isoformat(), api_czas=operator.isoformat(),
                   archiwum_data=str(day), archiwum_czas=clock, baza=fmt(stored), api=fmt(official),
                   archiwum=fmt(public), ocena=verdict, adres=url, drugie_archiwum=second, drugi_adres=second_url)
    if api:
        raise ValueError("Nadmiarowe rekordy API")


if __name__ == "__main__":
    records = list(compare(Path(sys.argv[1])))
    out = csv.DictWriter(sys.stdout, fieldnames=records[0].keys(), delimiter=";")
    out.writeheader()
    out.writerows(records)
