'use strict';

const DEFAULT_USER_AGENT = 'NyraEngine/0.1 (+https://github.com/mancenilheira/nyra-engine)';
const DAY_MS = 86400000;
const ALLOWED_TOOLS = new Set(['weather', 'holidays', 'encyclopedia', 'books']);

function cleanText(value, max = 1000) {
    return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function exactKeys(args, allowed) {
    if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).some(key => !allowed.includes(key))) throw new Error('tool_invalid_arguments');
}
function requiredText(value, max = 200) {
    const text = cleanText(value, max + 1);
    if (typeof value !== 'string' || text.length < 2 || text.length > max || /^https?:\/\//i.test(text)) throw new Error('public_tool_invalid_text');
    return text;
}
function normalized(value) {
    return cleanText(value, 300).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
function strictDate(value) {
    if (value === undefined) return undefined;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('holidays_invalid_date');
    const date = new Date(`${value}T00:00:00.000Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error('holidays_invalid_date');
    return value;
}
function finite(value, min, max, code = 'public_tool_invalid_number') {
    if ((typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === '') throw new Error(code);
    const number = Number(value);
    if (!Number.isFinite(number) || number < min || number > max) throw new Error(code);
    return number;
}
function weatherCondition(code) {
    const descriptions = {
        0: 'céu limpo', 1: 'predominantemente limpo', 2: 'parcialmente nublado', 3: 'nublado',
        45: 'neblina', 48: 'neblina com geada', 51: 'garoa leve', 53: 'garoa', 55: 'garoa forte',
        61: 'chuva leve', 63: 'chuva', 65: 'chuva forte', 71: 'neve leve', 73: 'neve', 75: 'neve forte',
        80: 'pancadas leves', 81: 'pancadas de chuva', 82: 'pancadas fortes', 95: 'trovoadas', 96: 'trovoadas com granizo', 99: 'trovoadas fortes com granizo'
    };
    return descriptions[Number(code)] || 'condição variável';
}

function createPublicTools({ enabled = false, weatherEnabled = false, fetchImpl = globalThis.fetch, userAgent = DEFAULT_USER_AGENT,
    now = Date.now, timeoutMs = 8000, cacheEntries = 64, cacheBytes = 2 * 1024 * 1024, providerLimits = {} } = {}) {
    if (!enabled) return Object.freeze({});
    if (typeof fetchImpl !== 'function') throw new Error('public_tools_fetch_unavailable');
    if (!Number.isInteger(timeoutMs) || timeoutMs < 500 || timeoutMs > 20000) throw new Error('public_tools_invalid_timeout');
    const limits = { openmeteo: 160, brasilapi: 60, wikipedia: 80, internetarchive: 30, ...providerLimits };
    const states = new Map(), cache = new Map(), queues = new Map();
    let cachedBytes = 0;

    function stateFor(provider) {
        const day = new Date(now()).toISOString().slice(0, 10);
        let state = states.get(provider);
        if (!state || state.day !== day) {
            state = { day, used: 0, cooldownUntil: 0, lastRequestAt: 0 };
            states.set(provider, state);
        }
        return state;
    }
    function reserve(provider) {
        const state = stateFor(provider);
        if (now() < state.cooldownUntil) throw new Error(`${provider}_cooldown`);
        const limit = Number(limits[provider]);
        if (!Number.isInteger(limit) || limit < 1 || state.used >= limit) throw new Error(`${provider}_daily_budget`);
        state.used++;
        return state;
    }
    function getCache(key) {
        const entry = cache.get(key);
        if (!entry) return null;
        if (entry.expiresAt <= now()) { cache.delete(key); cachedBytes -= entry.bytes; return null; }
        cache.delete(key); cache.set(key, entry);
        return structuredClone(entry.value);
    }
    function setCache(key, value, ttlMs) {
        const serialized = JSON.stringify(value), bytes = Buffer.byteLength(serialized);
        if (bytes > cacheBytes / 2) return;
        if (cache.has(key)) { cachedBytes -= cache.get(key).bytes; cache.delete(key); }
        while (cache.size >= cacheEntries || cachedBytes + bytes > cacheBytes) {
            const oldest = cache.keys().next().value;
            if (oldest === undefined) break;
            cachedBytes -= cache.get(oldest).bytes; cache.delete(oldest);
        }
        cache.set(key, { value: structuredClone(value), expiresAt: now() + ttlMs, bytes }); cachedBytes += bytes;
    }
    function allowed(provider, url) {
        const checks = {
            openmeteo: u => (u.hostname === 'geocoding-api.open-meteo.com' && u.pathname === '/v1/search') || (u.hostname === 'api.open-meteo.com' && u.pathname === '/v1/forecast'),
            brasilapi: u => u.hostname === 'brasilapi.com.br' && /^\/api\/feriados\/v1\/\d{4}$/.test(u.pathname),
            wikipedia: u => /^(?:pt|en)\.wikipedia\.org$/.test(u.hostname) && u.pathname === '/w/api.php',
            internetarchive: u => u.hostname === 'archive.org' && u.pathname === '/advancedsearch.php'
        };
        return url.protocol === 'https:' && Boolean(checks[provider]?.(url));
    }
    function applyCooldown(provider, response) {
        if (![429, 503].includes(response.status)) return;
        const raw = response.headers?.get?.('retry-after');
        const seconds = /^\d+$/.test(raw || '') ? Number(raw) : raw ? Math.ceil((Date.parse(raw) - now()) / 1000) : 60;
        stateFor(provider).cooldownUntil = now() + Math.min(3600000, Math.max(5000, (Number.isFinite(seconds) ? seconds : 60) * 1000));
    }
    async function requestJSONNow(provider, url, signal) {
        if (!(url instanceof URL) || !allowed(provider, url)) throw new Error('public_tools_url_not_allowed');
        const state = reserve(provider);
        const minInterval = provider === 'internetarchive' ? 1000 : 0;
        const wait = Math.max(0, state.lastRequestAt + minInterval - now());
        if (wait) await new Promise((resolve, reject) => {
            const timer = setTimeout(resolve, Math.min(wait, 1200));
            signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new Error('public_tools_aborted')); }, { once: true });
        });
        state.lastRequestAt = now();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
        let response;
        try {
            response = await fetchImpl(url, { method: 'GET', redirect: 'error', signal: requestSignal, headers: { Accept: 'application/json', 'User-Agent': cleanText(userAgent, 240) || DEFAULT_USER_AGENT } });
        } catch (error) {
            throw new Error(error?.name === 'AbortError' || requestSignal.aborted ? 'public_tools_timeout' : `${provider}_network_error`);
        } finally { clearTimeout(timer); }
        applyCooldown(provider, response);
        if (!response.ok) throw new Error(`${provider}_http_${response.status}`);
        const contentType = response.headers?.get?.('content-type') || '';
        if (!/^application\/(?:json|[^;]+\+json)(?:;|$)/i.test(contentType)) throw new Error(`${provider}_invalid_content_type`);
        const length = Number(response.headers?.get?.('content-length'));
        if (Number.isFinite(length) && length > 262144) throw new Error(`${provider}_response_too_large`);
        const text = await response.text();
        if (Buffer.byteLength(text) > 262144) throw new Error(`${provider}_response_too_large`);
        try { return JSON.parse(text); } catch { throw new Error(`${provider}_invalid_json`); }
    }
    async function requestJSON(provider, url, signal) {
        const previous = queues.get(provider) || Promise.resolve();
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        const tail = previous.catch(() => {}).then(() => gate);
        queues.set(provider, tail);
        await previous.catch(() => {});
        if (signal?.aborted) { release(); throw new Error('public_tools_aborted'); }
        try { return await requestJSONNow(provider, url, signal); }
        finally { release(); if (queues.get(provider) === tail) queues.delete(provider); }
    }
    async function cached(key, ttlMs, operation) {
        const hit = getCache(key);
        if (hit) return { ...hit, cache: 'hit' };
        const value = await operation(); setCache(key, value, ttlMs);
        return { ...value, cache: 'miss' };
    }

    const tools = {};
    if (weatherEnabled) tools.weather = {
        effect: 'read',
        validate(args) {
            exactKeys(args, ['location', 'offsetDays']);
            const location = requiredText(args.location, 100), offsetDays = args.offsetDays ?? 0;
            if (!Number.isInteger(offsetDays) || offsetDays < 0 || offsetDays > 6) throw new Error('weather_offset_limit');
            return { location, offsetDays };
        },
        async execute(args, context) {
            const input = this.validate(args), key = `weather:${normalized(input.location)}:${input.offsetDays}`;
            return cached(key, 10 * 60000, async () => {
                const geocode = new URL('https://geocoding-api.open-meteo.com/v1/search');
                geocode.search = new URLSearchParams({ name: input.location, count: '5', language: 'pt', format: 'json' }).toString();
                const found = await requestJSON('openmeteo', geocode, context.signal), results = Array.isArray(found.results) ? found.results.slice(0, 5) : [];
                const first = normalized(input.location.split(',')[0]);
                const qualifier = normalized(input.location.split(',').slice(1).join(' '));
                let matches = results.filter(item => normalized(item.name) === first);
                if (qualifier) matches = matches.filter(item => normalized(`${item.admin1 || ''} ${item.country || ''} ${item.country_code || ''}`).includes(qualifier));
                if (!matches.length && results.length === 1) matches = results;
                if (matches.length !== 1) return {
                    tool: 'weather', needsClarification: true,
                    choices: results.slice(0, 4).map(item => cleanText([item.name, item.admin1, item.country].filter(Boolean).join(', '), 180)),
                    source: 'https://open-meteo.com/', retrievedAt: new Date(context.now()).toISOString(), untrusted: true
                };
                const place = matches[0], forecast = new URL('https://api.open-meteo.com/v1/forecast');
                forecast.search = new URLSearchParams({ latitude: String(finite(place.latitude, -90, 90)), longitude: String(finite(place.longitude, -180, 180)),
                    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max', forecast_days: '7', timezone: 'auto' }).toString();
                const data = await requestJSON('openmeteo', forecast, context.signal), daily = data.daily || {}, i = input.offsetDays;
                const date = cleanText(daily.time?.[i], 10);
                if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('openmeteo_incomplete_forecast');
                return { tool: 'weather', place: cleanText([place.name, place.admin1, place.country].filter(Boolean).join(', '), 180), date,
                    condition: weatherCondition(daily.weather_code?.[i]), minC: finite(daily.temperature_2m_min?.[i], -100, 70), maxC: finite(daily.temperature_2m_max?.[i], -100, 70),
                    precipitationProbability: finite(daily.precipitation_probability_max?.[i], 0, 100), maxWindKmh: finite(daily.wind_speed_10m_max?.[i], 0, 500),
                    source: 'https://open-meteo.com/', attribution: 'Dados meteorológicos: Open-Meteo', retrievedAt: new Date(context.now()).toISOString(), untrusted: true };
            });
        }
    };
    tools.holidays = {
        effect: 'read',
        validate(args) {
            exactKeys(args, ['year', 'date']);
            const year = Number(args.year), maxYear = new Date(now()).getUTCFullYear() + 5;
            if (!Number.isInteger(year) || year < 1900 || year > maxYear) throw new Error('holidays_year_limit');
            const date = strictDate(args.date);
            if (date && Number(date.slice(0, 4)) !== year) throw new Error('holidays_date_year_mismatch');
            return { year, ...(date ? { date } : {}) };
        },
        async execute(args, context) {
            const input = this.validate(args), key = `holidays:${input.year}`;
            const base = await cached(key, 12 * 3600000, async () => {
                const url = new URL(`https://brasilapi.com.br/api/feriados/v1/${input.year}`), data = await requestJSON('brasilapi', url, context.signal);
                if (!Array.isArray(data)) throw new Error('brasilapi_invalid_payload');
                return { tool: 'holidays', year: input.year, holidays: data.slice(0, 32).map(item => ({ date: cleanText(item.date, 10), name: cleanText(item.name, 180), type: cleanText(item.type, 60) })).filter(item => /^\d{4}-\d{2}-\d{2}$/.test(item.date)),
                    source: 'https://brasilapi.com.br/', scope: 'calendário geral/nacional retornado pela BrasilAPI',
                    limitation: 'Não comprova efeitos legais e não cobre, com garantia, feriados estaduais ou municipais; confirme em fonte oficial local.', retrievedAt: new Date(context.now()).toISOString(), untrusted: true };
            });
            return input.date ? { ...base, date: input.date, holidays: base.holidays.filter(item => item.date === input.date) } : base;
        }
    };
    tools.encyclopedia = {
        effect: 'read',
        validate(args) {
            exactKeys(args, ['query', 'language']);
            const language = args.language ?? 'pt';
            if (!['pt', 'en'].includes(language)) throw new Error('encyclopedia_language_limit');
            return { query: requiredText(args.query, 200), language };
        },
        async execute(args, context) {
            const input = this.validate(args), key = `wiki:${input.language}:${normalized(input.query)}`;
            return cached(key, 6 * 3600000, async () => {
                const url = new URL(`https://${input.language}.wikipedia.org/w/api.php`);
                url.search = new URLSearchParams({ action: 'query', generator: 'search', gsrsearch: input.query, gsrlimit: '3', prop: 'extracts|info', exintro: '1', explaintext: '1', exchars: '900', inprop: 'url', format: 'json', origin: '*' }).toString();
                const data = await requestJSON('wikipedia', url, context.signal), pages = Object.values(data.query?.pages || {}).slice(0, 3);
                return { tool: 'encyclopedia', query: input.query, language: input.language, results: pages.map(page => ({ title: cleanText(page.title, 180), excerpt: cleanText(page.extract, 900),
                    url: `https://${input.language}.wikipedia.org/wiki/${encodeURIComponent(String(page.title || '').replace(/ /g, '_'))}` })).filter(item => item.title),
                    source: `https://${input.language}.wikipedia.org/`, attribution: 'Conteúdo enciclopédico: Wikipédia', retrievedAt: new Date(context.now()).toISOString(), untrusted: true };
            });
        }
    };
    tools.books = {
        effect: 'read',
        validate(args) { exactKeys(args, ['query']); return { query: requiredText(args.query, 200) }; },
        async execute(args, context) {
            const input = this.validate(args), key = `books:${normalized(input.query)}`;
            return cached(key, 6 * 3600000, async () => {
                const phrase = input.query.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
                const url = new URL('https://archive.org/advancedsearch.php');
                url.search = new URLSearchParams({ q: `(title:("${phrase}") OR creator:("${phrase}")) AND mediatype:texts`, 'fl[]': 'identifier,title,creator,year', rows: '5', page: '1', output: 'json' }).toString();
                const data = await requestJSON('internetarchive', url, context.signal), docs = Array.isArray(data.response?.docs) ? data.response.docs.slice(0, 5) : [];
                return { tool: 'books', query: input.query, catalog: 'Internet Archive', results: docs.map(book => {
                    const creators = Array.isArray(book.creator) ? book.creator : book.creator ? [book.creator] : [];
                    const years = Array.isArray(book.year) ? book.year : book.year !== undefined ? [book.year] : [];
                    const identifier = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(book.identifier || '') ? book.identifier : '';
                    return { title: cleanText(book.title, 220), authors: creators.slice(0, 4).map(author => cleanText(author, 120)).filter(Boolean), year: cleanText(years[0], 20) || null,
                        url: identifier ? `https://archive.org/details/${encodeURIComponent(identifier)}` : 'https://archive.org/details/texts' };
                }).filter(item => item.title), source: 'https://archive.org/advancedsearch.php', attribution: 'Catálogo: Internet Archive',
                    limitation: 'O resultado é metadado de catálogo, não confirmação de edição, disponibilidade, domínio público ou direito de reutilização; confira a página do item.',
                    retrievedAt: new Date(context.now()).toISOString(), untrusted: true };
            });
        }
    };
    for (const name of Object.keys(tools)) if (!ALLOWED_TOOLS.has(name)) throw new Error('public_tools_internal_registry');
    Object.defineProperty(tools, 'status', { enumerable: false, value: () => ({ cacheEntries: cache.size, cachedBytes, providers: Object.fromEntries([...states].map(([name, state]) => [name, { ...state }])) }) });
    return Object.freeze(tools);
}

function renderPublicResult(tool, result) {
    if (tool === 'weather') {
        if (result.needsClarification) return result.choices?.length ? `Encontrei mais de um lugar com esse nome: ${result.choices.join('; ')}. Qual deles?` : 'Não encontrei esse lugar. Qual cidade, estado e país você quer consultar?';
        return `Em ${result.place}, para ${result.date}: ${result.condition}, mínima de ${result.minC} °C, máxima de ${result.maxC} °C, até ${result.precipitationProbability}% de chance de chuva e vento de até ${result.maxWindKmh} km/h. É uma previsão, não uma certeza. Fonte: Open-Meteo.`;
    }
    if (tool === 'holidays') {
        const list = (result.holidays || []).map(item => `${item.date}: ${item.name}`).join('; ');
        const opening = result.date ? (list ? `A BrasilAPI lista para ${result.date}: ${list}.` : `A BrasilAPI não listou feriado geral/nacional em ${result.date}.`) : (list ? `Calendário geral/nacional de ${result.year}: ${list}.` : `A BrasilAPI não devolveu datas para ${result.year}.`);
        return `${opening} Isso não comprova efeitos legais nem descarta feriado estadual ou municipal; confirme na fonte oficial local.`;
    }
    if (tool === 'encyclopedia') {
        const list = (result.results || []).map(item => `${item.title}: ${item.excerpt}${item.url ? ` — ${item.url}` : ''}`).join('\n\n');
        return list ? `Encontrei estes pontos na Wikipédia; trate como ponto de partida, não como fonte única:\n${list}` : 'Não encontrei um verbete claro para essa busca na Wikipédia.';
    }
    if (tool === 'books') {
        const list = (result.results || []).map(item => `${item.title}${item.authors?.length ? ` — ${item.authors.join(', ')}` : ''}${item.year ? ` (${item.year})` : ''}${item.url ? ` — ${item.url}` : ''}`).join('\n');
        return list ? `Achei estes registros no Internet Archive:\n${list}\n\nSão metadados de catálogo; confira edição, disponibilidade e direitos na página de cada item.` : 'Não encontrei esse livro no recorte consultado do Internet Archive. Isso não significa que a obra não exista.';
    }
    return '';
}

function renderPublicError(tool, error) {
    const messages = {
        weather: 'A fonte de clima não respondeu de um jeito confiável agora. Não vou inventar a previsão.',
        holidays: 'O calendário público não respondeu de um jeito confiável agora. Não vou afirmar que é ou não é feriado.',
        encyclopedia: 'A Wikipédia não respondeu agora. Posso tentar outra busca depois.',
        books: 'O catálogo do Internet Archive não respondeu agora. Posso tentar outra busca depois.'
    };
    if (!ALLOWED_TOOLS.has(tool)) return '';
    const suffix = /_daily_budget$/.test(error || '') ? ' O limite local de proteção foi atingido.' : /_cooldown$/.test(error || '') ? ' A fonte pediu uma pausa antes de novas tentativas.' : '';
    return `${messages[tool]}${suffix}`;
}

module.exports = { createPublicTools, renderPublicResult, renderPublicError, cleanText, DEFAULT_USER_AGENT };
