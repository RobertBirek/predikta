function tokenizeVersion(value: string): Array<number | string> {
  return value
    .trim()
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((chunk) => {
      const asNumber = Number(chunk);
      return Number.isFinite(asNumber) && chunk === String(asNumber) ? asNumber : chunk.toLowerCase();
    });
}

function compareTokens(a: Array<number | string>, b: Array<number | string>): number {
  const max = Math.max(a.length, b.length);
  for (let index = 0; index < max; index += 1) {
    const left = a[index];
    const right = b[index];

    if (left === undefined && right === undefined) {
      return 0;
    }
    if (left === undefined) {
      return -1;
    }
    if (right === undefined) {
      return 1;
    }

    if (left === right) {
      continue;
    }

    if (typeof left === "number" && typeof right === "number") {
      return left > right ? 1 : -1;
    }

    const leftText = String(left);
    const rightText = String(right);
    if (leftText > rightText) {
      return 1;
    }
    if (leftText < rightText) {
      return -1;
    }
  }

  return 0;
}

export function isVersionAtLeast(current: string | null, minimum: string | null): boolean {
  if (!minimum) {
    return true;
  }
  if (!current) {
    return false;
  }

  const currentTokens = tokenizeVersion(current);
  const minimumTokens = tokenizeVersion(minimum);

  return compareTokens(currentTokens, minimumTokens) >= 0;
}
