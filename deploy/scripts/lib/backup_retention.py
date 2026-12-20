"""Plan retencji. Wyświetla wyłącznie UUID, niczego nie usuwa."""
import json
import re
import sys
from datetime import datetime, timezone, timedelta
from uuid import UUID

NAME = re.compile(r"(automatyczny-backup-nocny|scratch-full)_\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z_[0-9a-f]{8}")


def candidates(items, days, now):
    if not isinstance(items, list) or not 1 <= days <= 36500:
        raise ValueError
    groups, seen = {}, set()
    for item in items:
        ident = str(UUID(item["id"]))
        if ident != item["id"] or ident in seen:
            raise ValueError
        seen.add(ident)
        match = NAME.fullmatch(item["backup_key"])
        if not match or item.get("source_kind") != "scheduled" or item["is_default_template"] is not False:
            continue
        created = datetime.fromisoformat(item["created_at"].replace("Z", "+00:00"))
        if created.tzinfo is None or created > now or type(item["size_bytes"]) is not int or item["size_bytes"] < 1:
            raise ValueError
        groups.setdefault(match[1], []).append((created, ident))
    cutoff = now - timedelta(days=days)
    return [ident for rows in groups.values()
            for created, ident in sorted(rows, reverse=True)[3:] if created < cutoff]


if __name__ == "__main__":
    try:
        for ident in candidates(json.load(sys.stdin)["backups"], int(sys.argv[1]), datetime.now(timezone.utc)):
            print(ident)
    except (ValueError, KeyError, TypeError, AttributeError):
        sys.exit("Nieprawidłowy katalog lub retencja. Przerwano usuwanie.")
