// Servidorzinho do Cinelist: descobre em qual streaming de assinatura
// (flatrate) um filme/série está no Brasil.
//
// GET /api/streaming?title=<título>&year=<ano opcional>&original=<título original opcional>
// Responde { platform, platforms, matchedTitle, year } — platform null quando
// não há assinatura confirmada (só aluguel/compra/cinema, não lançado ou
// título não encontrado com confiança). Nunca inventa resultado.
//
// Fonte: GraphQL público do JustWatch (sem chave), país BR, idioma pt,
// ofertas WEB apenas FLATRATE.

const QUERY = `
query($f: TitleFilter, $c: Country!, $l: Language!) {
  popularTitles(country: $c, filter: $f, first: 8, sortBy: POPULAR) {
    edges {
      node {
        id
        objectType
        content(country: $c, language: $l) {
          title
          originalTitle
          originalReleaseYear
        }
        offers(country: $c, platform: WEB, filter: { monetizationTypes: [FLATRATE] }) {
          package { clearName technicalName }
        }
      }
    }
  }
}`;

function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^(o|a|os|as|um|uma|the)\s+/, '');
}

// Partes comparáveis de um título: inteiro, antes/depois de " - " e o que
// estiver entre parênteses. Ex.: "Divertida-Mente 2 (Inside Out 2)".
function titleParts(s) {
  const raw = String(s || '');
  const parts = [raw];
  raw.split(/\s[-–—]\s/).forEach((p) => parts.push(p));
  const paren = raw.match(/\(([^)]+)\)/g);
  if (paren) paren.forEach((p) => parts.push(p.replace(/[()]/g, '')));
  return parts.map(normalize).filter(Boolean);
}

function similarity(a, b) {
  const pa = titleParts(a);
  const pb = titleParts(b);
  let best = 0;
  for (const x of pa) {
    for (const y of pb) {
      if (x === y) return 1;
      const tx = new Set(x.split(' '));
      const ty = new Set(y.split(' '));
      let common = 0;
      tx.forEach((t) => { if (ty.has(t)) common += 1; });
      const score = common / Math.max(tx.size, ty.size);
      if (score > best) best = score;
    }
  }
  return best;
}

const PLATFORM_NAMES = {
  'disney plus': 'Disney+',
  'amazon prime video': 'Prime Video',
  'prime video': 'Prime Video',
  max: 'HBO Max',
  'hbo max': 'HBO Max',
  hbo: 'HBO Max',
  'paramount plus': 'Paramount+',
  'apple tv plus': 'Apple TV+',
  'apple tv': 'Apple TV+',
  'mgm plus': 'MGM+',
  'discovery plus': 'Discovery+',
  'star plus': 'Star+',
};

function normalizePlatform(clearName) {
  let name = String(clearName || '').trim();
  const isChannel = /\b(amazon|apple tv|roku) channel$/i.test(name);
  name = name
    .replace(/\s+(amazon|apple tv|roku) channel$/i, '')
    .replace(/\s+(standard\s+)?with ads$/i, '')
    .replace(/\s+basic with ads$/i, '')
    .trim();
  const mapped = PLATFORM_NAMES[name.toLowerCase()] || name;
  return { name: mapped, isChannel };
}

async function searchJustWatch(searchQuery) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch('https://apis.justwatch.com/graphql', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent':
          'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
        'app-version': '3.8.2',
      },
      body: JSON.stringify({
        query: QUERY,
        variables: { f: { searchQuery }, c: 'BR', l: 'pt' },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = await res.json();
    const edges = json && json.data && json.data.popularTitles
      ? json.data.popularTitles.edges
      : null;
    if (!Array.isArray(edges)) return null;
    return edges.map((e) => e.node).filter(Boolean);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function pickCandidate(nodes, title, original, year) {
  if (!nodes || !nodes.length) return null;
  const scored = nodes.map((node, index) => {
    const content = node.content || {};
    const sim = Math.max(
      similarity(title, content.title),
      similarity(title, content.originalTitle),
      original ? similarity(original, content.title) : 0,
      original ? similarity(original, content.originalTitle) : 0,
    );
    const yearMatch = year && content.originalReleaseYear === year;
    const yearMismatch = year && content.originalReleaseYear
      && Math.abs(content.originalReleaseYear - year) > 1;
    return { node, index, sim, yearMatch, yearMismatch };
  });

  // Título (ou original) bate de verdade: aceita o melhor, respeitando o ano.
  const strong = scored
    .filter((s) => s.sim >= 0.6 && !s.yearMismatch)
    .sort((a, b) => (b.sim - a.sim)
      || ((b.yearMatch ? 1 : 0) - (a.yearMatch ? 1 : 0))
      || (a.index - b.index));
  if (strong.length) return strong[0].node;

  // Título traduzido diferente do catálogo (ex.: "A Chegada" = "O Primeiro
  // Encontro"): só aceita o primeiro resultado se o ano confirmar.
  if (year && scored[0].yearMatch) return scored[0].node;

  return null;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }

  const title = String((req.query && req.query.title) || '').trim();
  const original = String((req.query && req.query.original) || '').trim();
  const yearRaw = parseInt((req.query && req.query.year) || '', 10);
  const year = Number.isInteger(yearRaw) && yearRaw >= 1900 && yearRaw <= 2100
    ? yearRaw
    : null;

  if (!title || title.length > 120 || original.length > 120) {
    res.status(400).json({ error: 'invalid_title' });
    return;
  }

  const empty = { platform: null, platforms: [], matchedTitle: null, year: null };

  let nodes = await searchJustWatch(title);
  let node = pickCandidate(nodes, title, original, year);
  if (!node && original && normalize(original) !== normalize(title)) {
    nodes = await searchJustWatch(original);
    node = pickCandidate(nodes, title, original, year);
  }

  res.setHeader(
    'Cache-Control',
    'public, s-maxage=86400, stale-while-revalidate=604800',
  );

  if (!node) {
    res.status(200).json(empty);
    return;
  }

  const content = node.content || {};
  const matchedYear = content.originalReleaseYear || null;
  const currentYear = new Date().getFullYear();

  // Ainda não lançou: sem tag de streaming, mesmo que a fonte já liste oferta.
  if (matchedYear && matchedYear > currentYear) {
    res.status(200).json({
      platform: null,
      platforms: [],
      matchedTitle: content.title ? content.title.trim() : null,
      year: matchedYear,
    });
    return;
  }

  const seen = new Set();
  const mains = [];
  const channels = [];
  for (const offer of node.offers || []) {
    const clearName = offer && offer.package && offer.package.clearName;
    if (!clearName) continue;
    const { name, isChannel } = normalizePlatform(clearName);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    (isChannel ? channels : mains).push(name);
  }
  const platforms = [...mains, ...channels];

  res.status(200).json({
    platform: platforms.length ? platforms[0] : null,
    platforms,
    matchedTitle: content.title ? content.title.trim() : null,
    year: matchedYear,
  });
};
