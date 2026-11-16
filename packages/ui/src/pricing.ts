/// Format a provider-reported per-token price (an exact decimal
/// string, as the backend returns it verbatim) as dollars per
/// million tokens, using string arithmetic only — never floats,
/// so the displayed figure cannot drift from the reported one.
///
/// Returns null for anything that is not a plain non-negative
/// decimal, mirroring the backend's strict price parsing:
/// unknown pricing stays unknown in the UI too. The result is
/// rounded to cents for display (half-up, on the exact digits).

export function formatPricePerMillion(raw: string): string | null {
  if (!raw || raw.length > 32) return null;
  let seenDigit = false;
  let seenDot = false;
  for (const char of raw) {
    if (char >= '0' && char <= '9') seenDigit = true;
    else if (char === '.' && !seenDot) seenDot = true;
    else return null;
  }
  if (!seenDigit) return null;
  const [intPart, fracPart = ''] = raw.split('.');
  // Digits with the decimal point shifted 6 places right
  // (per-token -> per-million-tokens). Leading zeros stay until
  // the whole part is sliced, so the shift stays aligned.
  const digits = `${intPart}${fracPart}`;
  const point = intPart.length + 6;
  const padded = digits.padEnd(point + 3, '0');
  const whole = padded.slice(0, point) || '0';
  const centsRaw = padded.slice(point, point + 3);
  // Round half-up on the third decimal digit.
  let cents = Number(centsRaw.slice(0, 2));
  let wholeDigits = whole.replace(/^0+(?=\d)/, '');
  if (centsRaw[2] && centsRaw[2] >= '5') {
    cents += 1;
    if (cents === 100) {
      cents = 0;
      wholeDigits = addOne(wholeDigits);
    }
  }
  const grouped = wholeDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `$${grouped}.${String(cents).padStart(2, '0')}`;
}

function addOne(digits: string): string {
  const chars = digits.split('');
  let i = chars.length - 1;
  while (i >= 0 && chars[i] === '9') {
    chars[i] = '0';
    i--;
  }
  if (i < 0) return `1${chars.join('')}`;
  chars[i] = String(Number(chars[i]) + 1);
  return chars.join('');
}

/// One pricing label for a listed model: "Free", a per-million
/// input/output pair, or "Pricing unknown".
export function pricingLabel(model: {
  promptPrice?: string | null;
  completionPrice?: string | null;
  pricingKnown: boolean;
  isFree: boolean;
}): string {
  if (model.isFree) return 'Free';
  if (!model.pricingKnown) return 'Pricing unknown';
  const input = model.promptPrice ? formatPricePerMillion(model.promptPrice) : null;
  const output = model.completionPrice ? formatPricePerMillion(model.completionPrice) : null;
  if (input && output) return `${input} input / ${output} output per million tokens`;
  return 'Pricing unknown';
}
