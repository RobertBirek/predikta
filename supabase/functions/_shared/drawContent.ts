// Wspólna kontrola odpowiedzi w Edge i przed zapisem lub wyświetleniem przez API.
export function validDrawCommentary(value: unknown, limit = 5000): value is string {
  if (typeof value !== "string" || value.length > limit) return false;
  const text = value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{Cf}*_`]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || /https?:|www\.|<[^>]+>|\]\s*\(|\b(?:javascript|data):/.test(text)) return false;
  // Zachowaj neutralne zastrzeżenia, także w odpowiedzi z kilkoma zdaniami.
  const claims = text.replace(
    /\bnie (?:gwarantuj\p{L}*|zwiększ\p{L}*|podnos\p{L}*|zna\p{L}*|wygrywa\p{L}*|daj\p{L}* (?:większ\p{L}* szans\p{L}*|przewagi))/gu,
    "",
  );
  return ![
    /obstaw|wytypuj|pewniak|zagraj|postaw na|polecam (?:liczby|zestaw)|warto (?:zagrać|wybrać)/,
    /gwarant\p{L}*.{0,55}(?:wygran|sukces|trafieni|skuteczn)|(?:pewn[ayąe]|100%) (?:wygran|trafieni|sukces)/u,
    /(?:zwiększ|podnos|poprawi|większ|wyższ|lepsz).{0,30}(?:szans|prawdopodobieństw)|daje przewagę/,
    /\b(?:wygraj|pokonaj)\b|klucz do wygran|najlepsz\p{L}* sposób na (?:wygran|trafieni)/u,
    /wygrywa\p{L}* częściej|częściej wygrywa|\b(?:zna|przewiduje|przewidzi) (?:przyszłe )?(?:wyniki losowań|zwycięskie liczby)/u,
    /(?:guaranteed? win|bet on|increase your chances)/,
  ].some((rule) => rule.test(claims));
}
