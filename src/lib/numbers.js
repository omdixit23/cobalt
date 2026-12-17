// Numbers: more math, statistics, bits, units, money, geometry, vectors and matrices, and a safe calculator.
export function install({ module, BuiltinError, fromPlain }) {
  const fail = (message, hint) => { throw new BuiltinError(message, hint); };
  const nums = (items, name) => {
    if (!items.length) fail(`${name} needs a list with at least one number`);
    if (!items.every((x) => typeof x === 'number')) fail(`${name} needs a list of numbers`);
    return items;
  };
  const whole = (n, name, max = Infinity) => {
    if (!Number.isInteger(n) || n < 0 || n > max) fail(`${name} needs a whole number from 0 to ${max}`);
    return n;
  };
  const sorted = (items) => [...items].sort((a, b) => a - b);
  const sum = (items) => items.reduce((a, b) => a + b, 0);
  const mean = (items) => sum(items) / items.length;
  const percentile = (items, p) => {
    const s = sorted(items);
    const at = (Math.min(Math.max(p, 0), 100) / 100) * (s.length - 1);
    const low = Math.floor(at);
    return s[low] + (s[Math.ceil(at)] - s[low]) * (at - low);
  };
  const variance = (items, sample) => {
    const m = mean(items);
    const divisor = items.length - (sample ? 1 : 0);
    if (divisor <= 0) fail('needs at least 2 numbers for a sample');
    return sum(items.map((x) => (x - m) ** 2)) / divisor;
  };
  const erf = (x) => { // Abramowitz and Stegun 7.1.26
    const t = 1 / (1 + 0.3275911 * Math.abs(x));
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return x >= 0 ? y : -y;
  };
  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
  const isPrime = (n) => {
    if (!Number.isSafeInteger(n) || n < 2) return false;
    if (n > 1e14) fail("is_prime works up to 100 trillion");
    if (n < 4) return true;
    if (n % 2 === 0 || n % 3 === 0) return false;
    for (let i = 5; i * i <= n; i += 6) if (n % i === 0 || n % (i + 2) === 0) return false;
    return true;
  };
  const choose = (n, k) => {
    if (k < 0 || k > n) return 0;
    if (Math.min(k, n - k) > 5000) fail("that is too big to work out");
    let r = 1;
    for (let i = 1; i <= Math.min(k, n - k); i++) r = (r * (n - i + 1)) / i;
    return Math.round(r);
  };

  // ----- more math (added to `math`) -----
  const small = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const inWords = (n) => {
    if (n < 0) return `minus ${inWords(-n)}`;
    if (n < 20) return small[n];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? `-${small[n % 10]}` : '');
    if (n < 1000) return `${small[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${inWords(n % 100)}` : ''}`;
    for (const [size, name] of [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']]) {
      if (n >= size) return `${inWords(Math.floor(n / size))} ${name}${n % size ? ` ${n % size < 100 ? 'and ' : ''}${inWords(n % size)}` : ''}`;
    }
    return String(n);
  };
  const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  module('math', {
    E: Math.E, TAU: Math.PI * 2, PHI: (1 + Math.sqrt(5)) / 2, SQRT2: Math.SQRT2, INF: Infinity, NAN: NaN,
    gcd: [['number', 'number'], ([a, b]) => gcd(a, b)],
    lcm: [['number', 'number'], ([a, b]) => (a && b ? Math.abs(a * b) / gcd(a, b) : 0)],
    factorial: [['number'], ([n]) => { whole(n, 'factorial', 170); let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; }],
    fib: [['number'], ([n]) => { whole(n, 'fib', 1476); let [a, b] = [0, 1]; for (let i = 0; i < n; i++) [a, b] = [b, a + b]; return a; }],
    is_prime: [['number'], ([n]) => isPrime(n)],
    primes: [['number'], ([n]) => { whole(n, 'primes', 5e6); const out = []; const flags = new Uint8Array(n + 1); for (let i = 2; i <= n; i++) { if (!flags[i]) { out.push(i); for (let j = i * i; j <= n; j += i) flags[j] = 1; } } return out; }],
    next_prime: [['number'], ([n]) => { if (!(n < 1e14)) fail("next_prime works up to 100 trillion"); let x = Math.floor(n) + 1; while (!isPrime(x)) x++; return x; }],
    factors: [['number'], ([n]) => { whole(n, 'factors', 2 ** 53); const out = []; for (let p = 2; p * p <= n; p++) while (n % p === 0) { out.push(p); n /= p; } if (n > 1) out.push(n); return out; }],
    divisors: [['number'], ([n]) => { whole(n, 'divisors', 2 ** 40); const out = []; for (let i = 1; i * i <= n; i++) if (n % i === 0) { out.push(i); if (i * i !== n) out.push(n / i); } return sorted(out); }],
    comb: [['number', 'number'], ([n, k]) => choose(whole(n, 'comb'), k)],
    perm: [['number', 'number'], ([n, k]) => { if (k > 5000) fail("that is too big to work out"); let r = 1; for (let i = 0; i < k; i++) r *= n - i; return k > n ? 0 : r; }],
    log: [['number', 'number?'], ([x, base]) => (base === undefined ? Math.log(x) : Math.log(x) / Math.log(base))],
    log2: [['number'], ([x]) => Math.log2(x)],
    log10: [['number'], ([x]) => Math.log10(x)],
    exp: [['number'], ([x]) => Math.exp(x)],
    pow: [['number', 'number'], ([a, b]) => a ** b],
    cbrt: [['number'], ([x]) => Math.cbrt(x)],
    root: [['number', 'number'], ([x, n]) => (x < 0 && n % 2 ? -((-x) ** (1 / n)) : x ** (1 / n))],
    hypot: [['...'], (args) => Math.hypot(...nums(args, 'hypot'))],
    sign: [['number'], ([x]) => Math.sign(x)],
    trunc: [['number'], ([x]) => Math.trunc(x)],
    mod: [['number', 'number'], ([a, b]) => (b === 0 ? fail("can't divide by zero") : ((a % b) + b) % b)],
    divmod: [['number', 'number'], ([a, b]) => (b === 0 ? fail("can't divide by zero") : [Math.floor(a / b), ((a % b) + b) % b])],
    degrees: [['number'], ([x]) => (x * 180) / Math.PI],
    radians: [['number'], ([x]) => (x * Math.PI) / 180],
    asin: [['number'], ([x]) => Math.asin(x)], acos: [['number'], ([x]) => Math.acos(x)], atan: [['number'], ([x]) => Math.atan(x)],
    sinh: [['number'], ([x]) => Math.sinh(x)], cosh: [['number'], ([x]) => Math.cosh(x)], tanh: [['number'], ([x]) => Math.tanh(x)],
    lerp: [['number', 'number', 'number'], ([a, b, t]) => a + (b - a) * t],
    inv_lerp: [['number', 'number', 'number'], ([a, b, v]) => (a === b ? 0 : (v - a) / (b - a))],
    remap: [['number', 'number', 'number', 'number', 'number'], ([x, a, b, c, d]) => c + ((x - a) / (b - a)) * (d - c)],
    wrap: [['number', 'number', 'number'], ([x, lo, hi]) => lo + ((((x - lo) % (hi - lo)) + (hi - lo)) % (hi - lo))],
    smoothstep: [['number', 'number', 'number'], ([a, b, x]) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); }],
    round_to: [['number', 'number'], ([x, step]) => Math.round(x / step) * step],
    floor_to: [['number', 'number'], ([x, step]) => Math.floor(x / step) * step],
    ceil_to: [['number', 'number'], ([x, step]) => Math.ceil(x / step) * step],
    is_close: [['number', 'number', 'number?'], ([a, b, tol = 1e-9]) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b))],
    is_square: [['number'], ([n]) => n >= 0 && Number.isInteger(Math.sqrt(n))],
    isqrt: [['number'], ([n]) => Math.floor(Math.sqrt(whole(n, 'isqrt')))],
    triangular: [['number'], ([n]) => (n * (n + 1)) / 2],
    digits: [['number'], ([n]) => [...String(Math.abs(Math.trunc(n)))].map(Number)],
    digit_sum: [['number'], ([n]) => sum([...String(Math.abs(Math.trunc(n)))].map(Number))],
    collatz: [['number'], ([n]) => { whole(n, 'collatz', 2 ** 40); if (!n) fail('collatz needs a number above 0'); const out = [n]; while (n !== 1) { n = n % 2 ? 3 * n + 1 : n / 2; out.push(n); } return out; }],
    to_base: [['number', 'number'], ([n, base]) => (Number.isInteger(base) && base >= 2 && base <= 36 ? Math.trunc(n).toString(base) : fail('the base must be 2 to 36'))],
    from_base: [['text', 'number'], ([text, base]) => { const v = parseInt(text, base); return Number.isNaN(v) ? fail(`"${text}" isn't a base ${base} number`) : v; }],
    roman: [['number'], ([n]) => { if (!Number.isInteger(n) || n < 1 || n > 3999) fail('roman numerals go from 1 to 3999'); let out = ''; for (const [v, s] of ROMAN) while (n >= v) { out += s; n -= v; } return out; }],
    from_roman: [['text'], ([text]) => { let i = 0; let total = 0; const t = text.toUpperCase(); for (const [v, s] of ROMAN) while (t.startsWith(s, i)) { total += v; i += s.length; } return i === t.length && t ? total : fail(`"${text}" isn't a roman numeral`); }],
    ordinal: [['number'], ([n]) => { const t = n % 100; return `${n}${t >= 11 && t <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`; }],
    words: [['number'], ([n]) => (Number.isInteger(n) ? inWords(n) : fail('words needs a whole number'))],
    sum_of: [['list'], ([items]) => sum(nums(items, 'sum_of'))],
    product: [['list'], ([items]) => nums(items, 'product').reduce((a, b) => a * b, 1)],
  }, 'maths');

  // ----- statistics -----
  module('stats', {
    mean: [['list'], ([x]) => mean(nums(x, 'mean'))],
    median: [['list'], ([x]) => percentile(nums(x, 'median'), 50)],
    mode: [['list'], ([x]) => { const c = new Map(); let best = x[0]; for (const v of x) { c.set(v, (c.get(v) ?? 0) + 1); if (c.get(v) > c.get(best)) best = v; } return x.length ? best : fail('mode needs a non-empty list'); }],
    variance: [['list'], ([x]) => variance(nums(x, 'variance'), true)],
    pvariance: [['list'], ([x]) => variance(nums(x, 'pvariance'), false)],
    stdev: [['list'], ([x]) => Math.sqrt(variance(nums(x, 'stdev'), true))],
    pstdev: [['list'], ([x]) => Math.sqrt(variance(nums(x, 'pstdev'), false))],
    range: [['list'], ([x]) => Math.max(...nums(x, 'range')) - Math.min(...x)],
    percentile: [['list', 'number'], ([x, p]) => percentile(nums(x, 'percentile'), p)],
    quartiles: [['list'], ([x]) => [25, 50, 75].map((p) => percentile(nums(x, 'quartiles'), p))],
    iqr: [['list'], ([x]) => percentile(nums(x, 'iqr'), 75) - percentile(x, 25)],
    outliers: [['list'], ([x]) => { const q1 = percentile(nums(x, 'outliers'), 25); const q3 = percentile(x, 75); const k = 1.5 * (q3 - q1); return x.filter((v) => v < q1 - k || v > q3 + k); }],
    covariance: [['list', 'list'], ([a, b]) => { if (a.length !== b.length || a.length < 2) fail('needs two lists of the same length (2 or more)'); const [ma, mb] = [mean(nums(a, 'covariance')), mean(nums(b, 'covariance'))]; return sum(a.map((v, i) => (v - ma) * (b[i] - mb))) / (a.length - 1); }],
    correlation: [['list', 'list'], ([a, b]) => { if (a.length !== b.length || a.length < 2) fail('needs two lists of the same length (2 or more)'); const [ma, mb] = [mean(nums(a, 'correlation')), mean(nums(b, 'correlation'))]; const d = Math.sqrt(sum(a.map((v) => (v - ma) ** 2)) * sum(b.map((v) => (v - mb) ** 2))); return d === 0 ? 0 : sum(a.map((v, i) => (v - ma) * (b[i] - mb))) / d; }],
    linreg: [['list', 'list'], ([xs, ys]) => {
      if (xs.length !== ys.length || xs.length < 2) fail('needs two lists of the same length (2 or more)');
      const [mx, my] = [mean(nums(xs, 'linreg')), mean(nums(ys, 'linreg'))];
      const sxx = sum(xs.map((x) => (x - mx) ** 2));
      const slope = sxx === 0 ? 0 : sum(xs.map((x, i) => (x - mx) * (ys[i] - my))) / sxx;
      const intercept = my - slope * mx;
      const ssTot = sum(ys.map((y) => (y - my) ** 2));
      const r2 = ssTot === 0 ? 1 : 1 - sum(ys.map((y, i) => (y - (slope * xs[i] + intercept)) ** 2)) / ssTot;
      return new Map([['slope', slope], ['intercept', intercept], ['r2', r2]]);
    }],
    zscores: [['list'], ([x]) => { const m = mean(nums(x, 'zscores')); const s = Math.sqrt(variance(x, false)); return x.map((v) => (s === 0 ? 0 : (v - m) / s)); }],
    normalize: [['list'], ([x]) => { const lo = Math.min(...nums(x, 'normalize')); const hi = Math.max(...x); return x.map((v) => (hi === lo ? 0 : (v - lo) / (hi - lo))); }],
    cumsum: [['list'], ([x]) => { let t = 0; return nums(x, 'cumsum').map((v) => (t += v)); }],
    moving_average: [['list', 'number'], ([x, n]) => { whole(n, 'the window'); if (n < 1) fail('the window must be 1 or more'); return x.slice(n - 1).map((_, i) => mean(nums(x.slice(i, i + n), 'moving_average'))); }],
    histogram: [['list', 'number?'], ([x, bins = 10]) => {
      const lo = Math.min(...nums(x, 'histogram')); const hi = Math.max(...x); const width = (hi - lo) / bins || 1;
      const out = Array.from({ length: bins }, (_, i) => new Map([['from', lo + i * width], ['to', lo + (i + 1) * width], ['count', 0]]));
      for (const v of x) { const m = out[Math.min(Math.floor((v - lo) / width), bins - 1)]; m.set('count', m.get('count') + 1); }
      return out;
    }],
    frequency: [['list'], ([x]) => { const out = new Map(); for (const v of x) out.set(String(v), (out.get(String(v)) ?? 0) + 1); return out; }],
    skewness: [['list'], ([x]) => { const m = mean(nums(x, 'skewness')); const s = Math.sqrt(variance(x, false)); return s === 0 ? 0 : mean(x.map((v) => ((v - m) / s) ** 3)); }],
    weighted_mean: [['list', 'list'], ([x, w]) => { if (x.length !== w.length) fail('needs two lists of the same length'); const t = sum(nums(w, 'weighted_mean')); return t === 0 ? fail('the weights add up to 0') : sum(nums(x, 'weighted_mean').map((v, i) => v * w[i])) / t; }],
    geometric_mean: [['list'], ([x]) => Math.exp(mean(nums(x, 'geometric_mean').map((v) => (v > 0 ? Math.log(v) : fail('needs numbers above 0')))))],
    harmonic_mean: [['list'], ([x]) => x.length / sum(nums(x, 'harmonic_mean').map((v) => (v === 0 ? fail("can't use 0") : 1 / v)))],
    entropy: [['list'], ([x]) => { const c = new Map(); for (const v of x) c.set(String(v), (c.get(String(v)) ?? 0) + 1); return -sum([...c.values()].map((n) => (n / x.length) * Math.log2(n / x.length))); }],
    rank: [['list'], ([x]) => { const order = sorted(nums(x, 'rank')); return x.map((v) => order.indexOf(v) + 1); }],
    normal_pdf: [['number', 'number?', 'number?'], ([x, m = 0, s = 1]) => Math.exp(-0.5 * ((x - m) / s) ** 2) / (s * Math.sqrt(2 * Math.PI))],
    normal_cdf: [['number', 'number?', 'number?'], ([x, m = 0, s = 1]) => 0.5 * (1 + erf((x - m) / (s * Math.SQRT2)))],
    binomial: [['number', 'number', 'number'], ([n, k, p]) => choose(n, k) * p ** k * (1 - p) ** (n - k)],
    poisson: [['number', 'number'], ([k, lambda]) => { if (k > 5000) fail("k is too big (up to 5000)"); let f = 1; for (let i = 2; i <= k; i++) f *= i; return (Math.exp(-lambda) * lambda ** k) / f; }],
    describe: [['list'], ([x]) => {
      nums(x, 'describe');
      return fromPlain({ count: x.length, mean: mean(x), median: percentile(x, 50), min: Math.min(...x), max: Math.max(...x), stdev: x.length > 1 ? Math.sqrt(variance(x, true)) : 0, q1: percentile(x, 25), q3: percentile(x, 75), sum: sum(x) });
    }],
  }, 'statistics', 'stat');

  // ----- bits -----
  const bit = (n, name) => (Number.isInteger(n) && n >= -(2 ** 31) && n < 2 ** 32 ? n : fail(`${name} needs a whole number that fits in 32 bits`));
  module('bits', {
    and: [['number', 'number'], ([a, b]) => (bit(a, 'and') & bit(b, 'and')) >>> 0],
    or: [['number', 'number'], ([a, b]) => (bit(a, 'or') | bit(b, 'or')) >>> 0],
    xor: [['number', 'number'], ([a, b]) => (bit(a, 'xor') ^ bit(b, 'xor')) >>> 0],
    not: [['number'], ([a]) => ~bit(a, 'not') >>> 0],
    shl: [['number', 'number'], ([a, n]) => (bit(a, 'shl') << n) >>> 0],
    shr: [['number', 'number'], ([a, n]) => bit(a, 'shr') >>> n],
    popcount: [['number'], ([a]) => { let n = bit(a, 'popcount') >>> 0; let c = 0; while (n) { c += n & 1; n >>>= 1; } return c; }],
    bin: [['number', 'number?'], ([a, width = 0]) => (bit(a, 'bin') >>> 0).toString(2).padStart(width, '0')],
    hex: [['number', 'number?'], ([a, width = 0]) => (bit(a, 'hex') >>> 0).toString(16).padStart(width, '0')],
    oct: [['number'], ([a]) => (bit(a, 'oct') >>> 0).toString(8)],
    from_bin: [['text'], ([t]) => (/^[01]+$/.test(t) ? parseInt(t, 2) : fail(`"${t}" isn't binary (only 0 and 1)`))],
    from_hex: [['text'], ([t]) => (/^(0x)?[0-9a-f]+$/i.test(t) ? parseInt(t, 16) : fail(`"${t}" isn't hexadecimal`))],
    get: [['number', 'number'], ([a, i]) => (bit(a, 'get') >>> i) & 1],
    set: [['number', 'number'], ([a, i]) => (bit(a, 'set') | (1 << i)) >>> 0],
    clear: [['number', 'number'], ([a, i]) => (bit(a, 'clear') & ~(1 << i)) >>> 0],
    toggle: [['number', 'number'], ([a, i]) => (bit(a, 'toggle') ^ (1 << i)) >>> 0],
    is_power_of_two: [['number'], ([a]) => a > 0 && Number.isInteger(a) && (a & (a - 1)) === 0],
  }, 'bitwise');

  // ----- units -----
  // Each kind maps a unit to how many "base" units it is. Temperature is handled separately.
  const UNITS = {
    length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, um: 1e-6, nm: 1e-9, mi: 1609.344, yd: 0.9144, ft: 0.3048, in: 0.0254, nmi: 1852, ly: 9.4607304725808e15, au: 1.495978707e11 },
    mass: { kg: 1, g: 0.001, mg: 1e-6, t: 1000, lb: 0.45359237, oz: 0.028349523125, st: 6.35029318, ct: 0.0002 },
    volume: { l: 1, ml: 0.001, m3: 1000, gal: 3.785411784, qt: 0.946352946, pt: 0.473176473, cup: 0.2365882365, floz: 0.0295735295625, tbsp: 0.01478676478125, tsp: 0.00492892159375, galuk: 4.54609 },
    time: { s: 1, ms: 0.001, us: 1e-6, min: 60, h: 3600, day: 86400, week: 604800, month: 2629746, year: 31556952 },
    speed: { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704, kn: 0.514444, 'ft/s': 0.3048, mach: 340.29 },
    data: { b: 0.125, B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, PB: 1e15, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3, TiB: 1024 ** 4 },
    area: { m2: 1, km2: 1e6, cm2: 1e-4, ha: 1e4, acre: 4046.8564224, ft2: 0.09290304, in2: 0.00064516, mi2: 2589988.110336 },
    energy: { J: 1, kJ: 1000, cal: 4.184, kcal: 4184, Wh: 3600, kWh: 3.6e6, BTU: 1055.05585, eV: 1.602176634e-19 },
    pressure: { Pa: 1, kPa: 1000, bar: 1e5, atm: 101325, psi: 6894.757293168, mmHg: 133.322387415 },
    angle: { deg: 1, rad: 180 / Math.PI, grad: 0.9, turn: 360 },
    power: { W: 1, kW: 1000, MW: 1e6, hp: 745.69987158227 },
    force: { N: 1, kN: 1000, lbf: 4.4482216152605, kgf: 9.80665 },
  };
  const kindOf = (unit) => Object.keys(UNITS).find((k) => Object.hasOwn(UNITS[k], unit));
  const TEMPS = ['C', 'F', 'K'];
  const toKelvin = (v, u) => (u === 'C' ? v + 273.15 : u === 'F' ? ((v - 32) * 5) / 9 + 273.15 : v);
  const fromKelvin = (v, u) => (u === 'C' ? v - 273.15 : u === 'F' ? ((v - 273.15) * 9) / 5 + 32 : v);
  const clean = (n) => Number(n.toPrecision(12));
  const hms = (seconds) => {
    if (seconds < 1) return `${Math.round(seconds * 1000)}ms`;
    let s = Math.round(seconds);
    const parts = [];
    for (const [size, name] of [[86400, 'd'], [3600, 'h'], [60, 'm'], [1, 's']]) {
      if (s >= size) { parts.push(`${Math.floor(s / size)}${name}`); s %= size; }
    }
    return parts.join(' ') || '0s';
  };
  module('units', {
    convert: [['number', 'text', 'text'], ([v, from, to]) => {
      if (TEMPS.includes(from) && TEMPS.includes(to)) return clean(fromKelvin(toKelvin(v, from), to));
      const kind = kindOf(from);
      if (!kind) fail(`unknown unit "${from}"`, 'See units.list() for every unit');
      if (!Object.hasOwn(UNITS[kind], to)) fail(`can't convert ${from} (${kind}) to ${to}`, `${kind} units: ${Object.keys(UNITS[kind]).join(', ')}`);
      return clean((v * UNITS[kind][from]) / UNITS[kind][to]);
    }],
    list: [[], () => fromPlain({ ...Object.fromEntries(Object.entries(UNITS).map(([k, u]) => [k, Object.keys(u)])), temperature: TEMPS })],
    human_bytes: [['number', 'number?'], ([n, digits = 1]) => { const names = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']; let i = 0; while (Math.abs(n) >= 1000 && i < names.length - 1) { n /= 1000; i++; } return `${i ? n.toFixed(digits) : n} ${names[i]}`; }],
    human_time: [['number'], ([s]) => hms(s)],
    parse_duration: [['text'], ([t]) => {
      const scale = { ms: 0.001, s: 1, m: 60, min: 60, h: 3600, d: 86400, w: 604800 };
      let total = 0; let seen = false;
      for (const [, n, u] of t.matchAll(/(\d+(?:\.\d+)?)\s*(ms|min|s|m|h|d|w)/gi)) { total += Number(n) * scale[u.toLowerCase()]; seen = true; }
      return seen ? total : fail(`"${t}" isn't a duration`, 'Like: 1h30m or 45s or 2d');
    }],
  }, 'unit', 'convert');

  // ----- money -----
  const cents = (n) => Math.round(n * 100) / 100;
  module('money', {
    format: [['number', 'text?', 'text?'], ([n, currency = 'USD', locale = 'en-US']) => { try { return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(n); } catch { return fail(`"${currency}" isn't a currency code`, 'Like: USD, EUR, GBP, INR, JPY'); } }],
    parse: [['text'], ([t]) => { const v = Number(t.replace(/[^0-9.\-]/g, '')); return t.replace(/[^0-9.\-]/g, '') && !Number.isNaN(v) ? v : fail(`"${t}" has no amount in it`); }],
    round: [['number'], ([n]) => cents(n)],
    percent_of: [['number', 'number'], ([p, n]) => (p / 100) * n],
    percent_change: [['number', 'number'], ([from, to]) => (from === 0 ? fail("can't work out a change from 0") : ((to - from) / Math.abs(from)) * 100)],
    add_tax: [['number', 'number'], ([n, rate]) => cents(n * (1 + rate / 100))],
    discount: [['number', 'number'], ([n, percent]) => cents(n * (1 - percent / 100))],
    tip: [['number', 'number?'], ([bill, percent = 15]) => cents((bill * percent) / 100)],
    markup: [['number', 'number'], ([cost, percent]) => cents(cost * (1 + percent / 100))],
    margin: [['number', 'number'], ([cost, price]) => (price === 0 ? 0 : ((price - cost) / price) * 100)],
    split: [['number', 'number'], ([total, n]) => {
      if (!Number.isInteger(n) || n < 1) fail('needs a whole number of people (1 or more)');
      const all = Math.round(total * 100); const base = Math.floor(all / n); const extra = all - base * n;
      return Array.from({ length: n }, (_, i) => (base + (i < extra ? 1 : 0)) / 100);
    }],
    simple_interest: [['number', 'number', 'number'], ([p, rate, years]) => cents(p * (rate / 100) * years)],
    compound: [['number', 'number', 'number', 'number?'], ([p, rate, years, per = 1]) => cents(p * (1 + rate / 100 / per) ** (per * years))],
    future_value: [['number', 'number', 'number'], ([payment, rate, periods]) => cents(rate === 0 ? payment * periods : payment * (((1 + rate / 100) ** periods - 1) / (rate / 100)))],
    present_value: [['number', 'number', 'number'], ([future, rate, periods]) => cents(future / (1 + rate / 100) ** periods)],
    loan_payment: [['number', 'number', 'number'], ([p, rate, months]) => { const r = rate / 1200; return cents(r === 0 ? p / months : (p * r) / (1 - (1 + r) ** -months)); }],
    amortize: [['number', 'number', 'number'], ([p, rate, months]) => {
      if (!Number.isInteger(months) || months < 1 || months > 1200) fail("months must be a whole number from 1 to 1200");
      const r = rate / 1200; const pay = r === 0 ? p / months : (p * r) / (1 - (1 + r) ** -months);
      let balance = p; const rows = [];
      for (let m = 1; m <= months; m++) {
        const interest = balance * r; const principal = pay - interest; balance = Math.max(balance - principal, 0);
        rows.push(fromPlain({ month: m, payment: cents(pay), principal: cents(principal), interest: cents(interest), balance: cents(balance) }));
      }
      return rows;
    }],
    roi: [['number', 'number'], ([cost, gain]) => (cost === 0 ? fail("can't work out a return on 0") : ((gain - cost) / cost) * 100)],
    cagr: [['number', 'number', 'number'], ([start, end, years]) => ((end / start) ** (1 / years) - 1) * 100],
    break_even: [['number', 'number', 'number'], ([fixed, price, cost]) => (price <= cost ? fail('the price must be above the cost each') : Math.ceil(fixed / (price - cost)))],
  }, 'finance');

  // ----- geometry (points are [x, y] lists) -----
  const pt = (p, name = 'a point') => (Array.isArray(p) && p.length >= 2 && p.every((v) => typeof v === 'number') ? p : fail(`${name} should be a list like [x, y]`));
  const area = (poly) => Math.abs(sum(poly.map((p, i) => { const q = poly[(i + 1) % poly.length]; return p[0] * q[1] - q[0] * p[1]; }))) / 2;
  const cross2 = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  module('geometry', {
    distance: [['list', 'list'], ([a, b]) => Math.hypot(...pt(a).map((v, i) => v - pt(b)[i]))],
    midpoint: [['list', 'list'], ([a, b]) => pt(a).map((v, i) => (v + pt(b)[i]) / 2)],
    slope: [['list', 'list'], ([a, b]) => (pt(a)[0] === pt(b)[0] ? fail('a vertical line has no slope') : (b[1] - a[1]) / (b[0] - a[0]))],
    angle: [['list', 'list'], ([a, b]) => (Math.atan2(pt(b)[1] - pt(a)[1], b[0] - a[0]) * 180) / Math.PI],
    circle_area: [['number'], ([r]) => Math.PI * r * r],
    circle_circumference: [['number'], ([r]) => 2 * Math.PI * r],
    rect_area: [['number', 'number'], ([w, h]) => w * h],
    triangle_area: [['number', 'number', 'number'], ([a, b, c]) => { const s = (a + b + c) / 2; const v = s * (s - a) * (s - b) * (s - c); return v < 0 ? fail("those sides can't make a triangle") : Math.sqrt(v); }],
    polygon_area: [['list'], ([poly]) => (poly.length < 3 ? fail('a polygon needs 3 or more points') : area(poly.map((p) => pt(p))))],
    polygon_perimeter: [['list'], ([poly]) => sum(poly.map((p, i) => Math.hypot(pt(p)[0] - pt(poly[(i + 1) % poly.length])[0], p[1] - poly[(i + 1) % poly.length][1])))],
    centroid: [['list'], ([points]) => [mean(points.map((p) => pt(p)[0])), mean(points.map((p) => p[1]))]],
    bounding_box: [['list'], ([points]) => { const xs = points.map((p) => pt(p)[0]); const ys = points.map((p) => p[1]); return fromPlain({ x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }); }],
    point_in_polygon: [['list', 'list'], ([p, poly]) => { pt(p); let inside = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i]; const [xj, yj] = poly[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside; } return inside; }],
    rotate: [['list', 'number', 'list?'], ([p, deg, origin = [0, 0]]) => { pt(p); const r = (deg * Math.PI) / 180; const [dx, dy] = [p[0] - origin[0], p[1] - origin[1]]; return [origin[0] + dx * Math.cos(r) - dy * Math.sin(r), origin[1] + dx * Math.sin(r) + dy * Math.cos(r)].map(clean); }],
    translate: [['list', 'number', 'number'], ([p, dx, dy]) => [pt(p)[0] + dx, p[1] + dy]],
    scale: [['list', 'number', 'number?'], ([p, sx, sy = sx]) => [pt(p)[0] * sx, p[1] * sy]],
    to_polar: [['list'], ([p]) => [Math.hypot(...pt(p)), (Math.atan2(p[1], p[0]) * 180) / Math.PI]],
    from_polar: [['number', 'number'], ([r, deg]) => [clean(r * Math.cos((deg * Math.PI) / 180)), clean(r * Math.sin((deg * Math.PI) / 180))]],
    line_intersection: [['list', 'list', 'list', 'list'], ([a, b, c, d]) => { const den = (a[0] - b[0]) * (c[1] - d[1]) - (a[1] - b[1]) * (c[0] - d[0]); if (den === 0) return null; const t = ((a[0] - c[0]) * (c[1] - d[1]) - (a[1] - c[1]) * (c[0] - d[0])) / den; return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; }],
    convex_hull: [['list'], ([points]) => {
      const p = points.map((q) => pt(q)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      if (p.length < 3) return p;
      const half = (list) => { const h = []; for (const q of list) { while (h.length >= 2 && cross2(h.at(-2), h.at(-1), q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
      return [...half(p), ...half([...p].reverse())];
    }],
    sphere_volume: [['number'], ([r]) => (4 / 3) * Math.PI * r ** 3],
    cylinder_volume: [['number', 'number'], ([r, h]) => Math.PI * r * r * h],
    cone_volume: [['number', 'number'], ([r, h]) => (Math.PI * r * r * h) / 3],
    pythagoras: [['number', 'number'], ([a, b]) => Math.hypot(a, b)],
  }, 'geo');

  // ----- vectors -----
  const vec = (v, name = 'a vector') => (Array.isArray(v) && v.length && v.every((x) => typeof x === 'number') ? v : fail(`${name} should be a list of numbers`));
  const same = (a, b) => (vec(a).length === vec(b, 'the second vector').length ? true : fail('the two vectors must be the same length'));
  const norm = (v) => Math.hypot(...vec(v));
  module('vec', {
    add: [['list', 'list'], ([a, b]) => { same(a, b); return a.map((x, i) => x + b[i]); }],
    sub: [['list', 'list'], ([a, b]) => { same(a, b); return a.map((x, i) => x - b[i]); }],
    scale: [['list', 'number'], ([a, k]) => vec(a).map((x) => x * k)],
    dot: [['list', 'list'], ([a, b]) => { same(a, b); return sum(a.map((x, i) => x * b[i])); }],
    cross: [['list', 'list'], ([a, b]) => (vec(a).length === 3 && vec(b).length === 3 ? [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] : fail('cross needs two 3D vectors'))],
    norm: [['list'], ([a]) => norm(a)],
    normalize: [['list'], ([a]) => { const n = norm(a); return n === 0 ? fail("can't normalize a zero vector") : a.map((x) => x / n); }],
    distance: [['list', 'list'], ([a, b]) => { same(a, b); return Math.hypot(...a.map((x, i) => x - b[i])); }],
    angle: [['list', 'list'], ([a, b]) => { same(a, b); const d = norm(a) * norm(b); return d === 0 ? fail("a zero vector has no angle") : (Math.acos(Math.min(Math.max(sum(a.map((x, i) => x * b[i])) / d, -1), 1)) * 180) / Math.PI; }],
    lerp: [['list', 'list', 'number'], ([a, b, t]) => { same(a, b); return a.map((x, i) => x + (b[i] - x) * t); }],
    project: [['list', 'list'], ([a, b]) => { same(a, b); const d = sum(b.map((x) => x * x)); return d === 0 ? fail("can't project onto a zero vector") : b.map((x) => (x * sum(a.map((y, i) => y * b[i]))) / d); }],
  }, 'vector');

  // ----- matrices (lists of rows) -----
  const mat = (m, name = 'a matrix') => (Array.isArray(m) && m.length && m.every((r) => Array.isArray(r) && r.length === m[0].length && r.length && r.every((x) => typeof x === 'number')) ? m : fail(`${name} should be a list of equal-length rows of numbers`, 'Like: [[1, 2], [3, 4]]'));
  const det = (m) => {
    const n = m.length; const a = m.map((r) => [...r]); let d = 1;
    for (let i = 0; i < n; i++) {
      let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
      if (Math.abs(a[p][i]) < 1e-12) return 0;
      if (p !== i) { [a[p], a[i]] = [a[i], a[p]]; d = -d; }
      d *= a[i][i];
      for (let r = i + 1; r < n; r++) { const f = a[r][i] / a[i][i]; for (let c = i; c < n; c++) a[r][c] -= f * a[i][c]; }
    }
    return d;
  };
  const solve = (m, b) => { // Gauss-Jordan on [m | b]
    const n = m.length; const a = m.map((r, i) => [...r, ...b[i]]);
    for (let i = 0; i < n; i++) {
      let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
      if (Math.abs(a[p][i]) < 1e-12) fail("this matrix can't be inverted (its determinant is 0)");
      [a[p], a[i]] = [a[i], a[p]];
      const f = a[i][i]; for (let c = 0; c < a[i].length; c++) a[i][c] /= f;
      for (let r = 0; r < n; r++) if (r !== i) { const g = a[r][i]; for (let c = 0; c < a[r].length; c++) a[r][c] -= g * a[i][c]; }
    }
    return a.map((r) => r.slice(n).map(clean));
  };
  const square = (m) => (mat(m).length === m[0].length ? m : fail('this needs a square matrix (same rows and columns)'));
  const mul = (a, b) => (mat(a)[0].length !== mat(b, 'the second matrix').length ? fail(`can't multiply a ${a.length}x${a[0].length} matrix by a ${b.length}x${b[0].length} matrix`) : a.map((r) => b[0].map((_, c) => clean(sum(r.map((x, k) => x * b[k][c]))))));
  module('matrix', {
    new: [['number', 'number', 'number?'], ([r, c, fill = 0]) => Array.from({ length: whole(r, 'rows', 1000) }, () => Array(whole(c, 'columns', 1000)).fill(fill))],
    identity: [['number'], ([n]) => Array.from({ length: whole(n, 'size', 1000) }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)))],
    add: [['list', 'list'], ([a, b]) => (mat(a).length === mat(b).length && a[0].length === b[0].length ? a.map((r, i) => r.map((x, j) => x + b[i][j])) : fail('the matrices must be the same size'))],
    sub: [['list', 'list'], ([a, b]) => (mat(a).length === mat(b).length && a[0].length === b[0].length ? a.map((r, i) => r.map((x, j) => x - b[i][j])) : fail('the matrices must be the same size'))],
    scale: [['list', 'number'], ([a, k]) => mat(a).map((r) => r.map((x) => x * k))],
    mul: [['list', 'list'], ([a, b]) => mul(a, b)],
    transpose: [['list'], ([a]) => mat(a)[0].map((_, c) => a.map((r) => r[c]))],
    det: [['list'], ([a]) => clean(det(square(a)))],
    trace: [['list'], ([a]) => sum(square(a).map((r, i) => r[i]))],
    inverse: [['list'], ([a]) => solve(square(a), a.map((_, i) => a.map((__, j) => (i === j ? 1 : 0))))],
    solve: [['list', 'list'], ([a, b]) => { square(a); vec(b, 'the answers'); return solve(a, b.map((x) => [x])).map((r) => r[0]); }],
    pow: [['list', 'number'], ([a, n]) => { square(a); whole(n, 'the power', 1000); let r = a.map((row, i) => row.map((_, j) => (i === j ? 1 : 0))); for (let i = 0; i < n; i++) r = mul(r, a); return r; }],
    row: [['list', 'number'], ([a, i]) => mat(a)[i] ?? fail(`there is no row ${i}`)],
    col: [['list', 'number'], ([a, i]) => (i >= 0 && i < mat(a)[0].length ? a.map((r) => r[i]) : fail(`there is no column ${i}`))],
    flatten: [['list'], ([a]) => mat(a).flat()],
    to_text: [['list'], ([a]) => { const cells = mat(a).map((r) => r.map((x) => String(clean(x)))); const w = Math.max(...cells.flat().map((s) => s.length)); return cells.map((r) => r.map((s) => s.padStart(w)).join('  ')).join('\n'); }],
  }, 'matrices', 'numpy');

  // ----- a safe calculator: calc.eval("2 * (3 + 4)") -----
  const FUNCS = { sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, ln: Math.log, log: Math.log10, log2: Math.log2, exp: Math.exp, floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign, cbrt: Math.cbrt, min: Math.min, max: Math.max, pow: Math.pow, hypot: Math.hypot, fact: (n) => { if (!(n <= 1000)) fail("factorial works up to 1000"); let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; } };
  const evaluate = (source, vars) => {
    const tokens = source.match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[A-Za-z_][A-Za-z0-9_]*|[-+*/^%(),!]|\S/g) ?? [];
    let i = 0;
    const next = () => tokens[i++];
    const expect = (t) => (next() === t ? true : fail(`expected "${t}" in "${source}"`));
    const primary = () => {
      const t = next();
      if (t === undefined) return fail(`"${source}" ends too early`);
      if (/^[\d.]/.test(t)) return Number(t);
      if (t === '(') { const v = sum_(); expect(')'); return v; }
      if (t === '-') return -power();
      if (t === '+') return power();
      if (/^[A-Za-z_]/.test(t)) {
        if (tokens[i] === '(') {
          next(); const args = [];
          if (tokens[i] !== ')') do args.push(sum_()); while (tokens[i] === ',' && next());
          expect(')');
          return Object.hasOwn(FUNCS, t) ? FUNCS[t](...args) : fail(`unknown function "${t}"`);
        }
        if (t === 'pi') return Math.PI;
        if (t === 'e') return Math.E;
        if (vars?.has(t)) return vars.get(t);
        return fail(`unknown name "${t}"`, 'Pass values like: calc.eval("x * 2", {x: 5})');
      }
      return fail(`unexpected "${t}" in "${source}"`);
    };
    const postfix = () => { let v = primary(); while (tokens[i] === '!') { next(); v = FUNCS.fact(v); } return v; };
    const power = () => { const b = postfix(); if (tokens[i] === '^') { next(); return b ** power(); } return b; };
    const product = () => { let v = power(); while (['*', '/', '%'].includes(tokens[i])) { const op = next(); const r = power(); v = op === '*' ? v * r : op === '/' ? v / r : v % r; } return v; };
    const sum_ = () => { let v = product(); while (['+', '-'].includes(tokens[i])) { const op = next(); const r = product(); v = op === '+' ? v + r : v - r; } return v; };
    const result = sum_();
    if (i < tokens.length) fail(`unexpected "${tokens[i]}" in "${source}"`);
    return result;
  };
  module('calc', {
    eval: [['text', 'map?'], ([source, vars]) => evaluate(source, vars)],
    rpn: [['text'], ([source]) => {
      const stack = [];
      for (const t of source.trim().split(/\s+/)) {
        if (/^-?\d*\.?\d+$/.test(t)) stack.push(Number(t));
        else if (['+', '-', '*', '/', '^', '%'].includes(t)) {
          if (stack.length < 2) fail(`"${t}" needs two numbers before it`);
          const b = stack.pop(); const a = stack.pop();
          stack.push(t === '+' ? a + b : t === '-' ? a - b : t === '*' ? a * b : t === '/' ? a / b : t === '%' ? a % b : a ** b);
        } else fail(`unexpected "${t}"`);
      }
      return stack.length === 1 ? stack[0] : fail('the expression should leave exactly one number');
    }],
  }, 'calculator');
}
