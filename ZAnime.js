async function searchResults(keyword) {
    try {
        const encodedKeyword = encodeURIComponent(keyword);
        const searchUrl = `https://jet.animerco.org/?s=${encodedKeyword}`;

        const response = await fetchv2(searchUrl);
        const responseText = await response.text();

        const results = [];

        const itemRegex = /<div id="post-\d+" class="[^"]*media-block[^"]*"[\s\S]*?<a href="([^"]+)" class="image[^"]*"[\s\S]*?data-src="([^"]+)"[^>]*?title="([^"]+)"[\s\S]*?<div class="info">/g;

        let match;

        while ((match = itemRegex.exec(responseText)) !== null) {
            const href = match[1].trim();
            const image = match[2].trim();
            const title = decodeHTMLEntities(match[3].trim());

            results.push({
                title,
                href,
                image
            });
        }

        console.log(results);
        return JSON.stringify(results);

    } catch (error) {
        console.log('Fetch error in searchResults:', error);
        return JSON.stringify([
            { title: 'Error', image: '', href: '' }
        ]);
    }
}
  
async function extractDetails(url) {
    try {
        const response = await fetchv2(url);
        const responseText = await response.text();

        const details = [];

        if (url.includes('movies')) {
            const descriptionMatch = responseText.match(/<div class="content">\s*<p>(.*?)<\/p>\s*<\/div>/s);
            let description = descriptionMatch 
                ? decodeHTMLEntities(descriptionMatch[1].trim()) 
                : 'N/A';

            const airdateMatch = responseText.match(/<li>\s*بداية العرض:\s*<span>\s*<a [^>]*rel="tag"[^>]*>([^<]+)<\/a>/);
            let airdate = airdateMatch ? airdateMatch[1].trim() : 'Unknown';

            const genres = [];
            const aliasesMatch = responseText.match(/<div\s+class="genres">([\s\S]*?)<\/div>/);
            const inner = aliasesMatch ? aliasesMatch[1] : '';

            const anchorRe = /<a[^>]*>([^<]+)<\/a>/g;
            let m;
            while ((m = anchorRe.exec(inner)) !== null) {
                genres.push(decodeHTMLEntities(m[1].trim()));
            }

            details.push({
                description: description,
                aliases: genres.join(', '),
                airdate: `Released: ${airdate}`
            });

        } else if (url.includes('animes')) {
            const descriptionMatch = responseText.match(/<div class="content">\s*<p>(.*?)<\/p>\s*<\/div>/s);
            let description = descriptionMatch 
                ? decodeHTMLEntities(descriptionMatch[1].trim()) 
                : 'N/A';

            const airdateMatch = responseText.match(/<li>\s*بداية العرض:\s*<a [^>]*rel="tag"[^>]*>([^<]+)<\/a>/);
            let airdate = airdateMatch ? airdateMatch[1].trim() : 'Unknown';

            const genres = [];
            const aliasesMatch = responseText.match(/<div\s+class="genres">([\s\S]*?)<\/div>/);
            const inner = aliasesMatch ? aliasesMatch[1] : '';

            const anchorRe = /<a[^>]*>([^<]+)<\/a>/g;
            let m;
            while ((m = anchorRe.exec(inner)) !== null) {
                genres.push(decodeHTMLEntities(m[1].trim()));
            }

            details.push({
                description: description,
                aliases: genres.join(', '),
                airdate: `Aired: ${airdate}`
            });

        } else {
            throw new Error("URL does not match known anime or movie paths.");
        }

        return JSON.stringify(details);

    } catch (error) {
        console.log('Details error:', error);
        return JSON.stringify([{
            description: 'Error loading description',
            aliases: 'Aliases: Unknown',
            airdate: 'Aired: Unknown'
        }]);
    }
}

async function extractEpisodes(url) {
    try {
        const pageResponse = await fetchv2(url);
        const html = typeof pageResponse === 'object' ? await pageResponse.text() : await pageResponse;

        const episodes = [];

        if (url.includes('movies')) {
            episodes.push({ number: 1, href: url });
            return JSON.stringify(episodes);
        }

        const seasonUrlRegex = /<li\s+data-number='[^']*'>\s*<a\s+href='([^']+)'/g;
        const seasonUrls = [...html.matchAll(seasonUrlRegex)].map(match => match[1]);

        for (const seasonUrl of seasonUrls) {
            const seasonResponse = await fetchv2(seasonUrl);
            const seasonHtml = typeof seasonResponse === 'object' ? await seasonResponse.text() : await seasonResponse;

            const episodeRegex = /data-number='(\d+)'[\s\S]*?href='([^']+)'/g;
            for (const match of seasonHtml.matchAll(episodeRegex)) {
                episodes.push({
                    number: parseInt(match[1]),
                    href: match[2]
                });
            }
        }

        return JSON.stringify(episodes);
    } catch (error) {
        console.error("extractEpisodes failed:", error);
        return JSON.stringify([]);
    }
}



async function extractStreamUrl(url) {
    const multiStreams = {
        streams: [],
        subtitles: null
    };

    const headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36'
    };

    const serverNames = [
        'vidmoly',
        'uqload',
        'yourupload',
        'mp4upload',
        'streamwish',
        'sfastwish',
        'sibnet',
        'megamax',
        'ok',
        'michi',
        'mega'
    ];

    function decodeHTML(text) {
        return String(text || '')
            .replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"')
            .replace(/&#0*39;/g, "'")
            .replace(/&#(\d+);/g, (_, n) =>
                String.fromCharCode(Number(n)))
            .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
                String.fromCharCode(parseInt(n, 16)));
    }

    function absoluteUrl(value, base) {
        if (!value) return null;

        value = decodeHTML(value)
            .replace(/\\\//g, '/')
            .replace(/\\u0026/g, '&')
            .replace(/\\x26/g, '&')
            .replace(/^['"]|['"]$/g, '');

        if (/^(blob:|data:|javascript:)/i.test(value))
            return null;

        try {
            return new URL(value, base).href;
        } catch (_) {
            return null;
        }
    }

    function getVideoUrl(html, base) {
        if (!html) return null;

        const patterns = [
            /sources\s*:\s*\[\s*\{[^}]*?file\s*:\s*["']([^"']+)["']/i,
            /file\s*:\s*["']([^"']+\.(?:mp4|m3u8)(?:\?[^"']*)?)["']/i,
            /["'](?:src|file|url|source)["']\s*:\s*["']([^"']+\.(?:mp4|m3u8)(?:\?[^"']*)?)["']/i,
            /(?:src|file)\s*=\s*["']([^"']+\.(?:mp4|m3u8)(?:\?[^"']*)?)["']/i,
            /https?:\\?\/\\?\/[^"'\\\s<>]+?\.(?:mp4|m3u8)(?:\?[^"'\\\s<>]*)?/i,
            /["'](\/[^"']+\.(?:mp4|m3u8)(?:\?[^"']*)?)["']/i
        ];

        for (const pattern of patterns) {
            const match = html.match(pattern);

            if (match && match[1]) {
                const result = absoluteUrl(match[1], base);

                if (result) return result;
            }
        }

        return null;
    }

    function getIframe(html, base) {
        const patterns = [
            /<iframe[^>]+src\s*=\s*["']([^"']+)["']/i,
            /<iframe[^>]+data-src\s*=\s*["']([^"']+)["']/i,
            /player\.src\s*\(\s*["']([^"']+)["']/i
        ];

        for (const pattern of patterns) {
            const match = html.match(pattern);

            if (match && match[1]) {
                return absoluteUrl(match[1], base);
            }
        }

        return null;
    }

    async function getPage(pageUrl, referer) {
        const requestHeaders = {
            ...headers,
            Referer: referer || pageUrl
        };

        const response = await fetchv2(pageUrl, requestHeaders);

        if (!response || response.status >= 400)
            throw new Error('HTTP request failed');

        return await response.text();
    }

    async function genericExtractor(embedUrl, server) {
        let currentUrl = embedUrl;
        let html = '';

        for (let depth = 0; depth < 4; depth++) {
            html = await getPage(currentUrl, embedUrl);

            const videoUrl = getVideoUrl(html, currentUrl);

            if (videoUrl) {
                console.log(`[${server}] Video URL found`);
                return {
                    url: videoUrl,
                    headers: {
                        ...headers,
                        Referer: currentUrl
                    }
                };
            }

            const iframe = getIframe(html, currentUrl);

            if (!iframe || iframe === currentUrl)
                break;

            console.log(`[${server}] Found nested iframe`);

            currentUrl = iframe;
        }

        console.log(`[${server}] No direct video URL found`);

        return null;
    }

    async function uqloadExtractor(embedUrl) {
        const requestHeaders = {
            ...headers,
            Referer: embedUrl,
            Origin: new URL(embedUrl).origin
        };

        const html = await getPage(embedUrl, embedUrl);

        let videoUrl = getVideoUrl(html, embedUrl);

        if (!videoUrl) {
            videoUrl = await genericExtractor(embedUrl, 'uqload')
                .then(result => result?.url || null);
        }

        return {
            url: videoUrl,
            headers: requestHeaders
        };
    }

    async function streamwishExtractor(embedUrl) {
        const html = await getPage(embedUrl, embedUrl);

        let videoUrl = getVideoUrl(html, embedUrl);

        if (!videoUrl) {
            const scripts = extractScriptTags(html);

            for (const script of scripts) {
                if (!script.includes('eval(function'))
                    continue;

                try {
                    const unpacked = unpack(script);
                    videoUrl = getVideoUrl(unpacked, embedUrl);

                    if (videoUrl) break;
                } catch (_) {}
            }
        }

        if (!videoUrl) {
            const fallback = await genericExtractor(
                embedUrl, 'streamwish'
            );
            videoUrl = fallback?.url || null;
        }

        return {
            url: videoUrl,
            headers: {
                ...headers,
                Referer: embedUrl
            }
        };
    }

    async function sibnetExtractor(embedUrl) {
        const html = await getPage(embedUrl, embedUrl);

        let match = html.match(
            /player\.src\s*\(\s*\[\s*\{\s*src\s*:\s*["']([^"']+)/i
        );

        if (!match) {
            match = html.match(
                /(?:src|file)\s*:\s*["']([^"']+\.mp4[^"']*)["']/i
            );
        }

        if (!match) {
            return await genericExtractor(embedUrl, 'sibnet');
        }

        return {
            url: absoluteUrl(
                match[1],
                'https://video.sibnet.ru'
            ),
            headers: {
                ...headers,
                Referer: 'https://video.sibnet.ru/'
            }
        };
    }

    async function youruploadExtractor(embedUrl) {
        const html = await getPage(embedUrl, embedUrl);

        let videoUrl = getVideoUrl(html, embedUrl);

        if (!videoUrl) {
            const fallback = await genericExtractor(
                embedUrl, 'yourupload'
            );
            videoUrl = fallback?.url || null;
        }

        return {
            url: videoUrl,
            headers: {
                ...headers,
                Referer: embedUrl
            }
        };
    }

    async function mp4Extractor(embedUrl) {
        const html = await getPage(embedUrl, embedUrl);

        let videoUrl = extractMp4Script(html);

        if (!videoUrl)
            videoUrl = getVideoUrl(html, embedUrl);

        if (!videoUrl) {
            const fallback = await genericExtractor(
                embedUrl, 'mp4upload'
            );
            videoUrl = fallback?.url || null;
        }

        return {
            url: absoluteUrl(videoUrl, embedUrl),
            headers: {
                ...headers,
                Referer: embedUrl
            }
        };
    }

    async function vidmolyExtractor(embedUrl) {
        return await genericExtractor(embedUrl, 'vidmoly');
    }

    async function newServerExtractor(embedUrl, server) {
        console.log(`[${server}] Starting generic extraction`);

        return await genericExtractor(embedUrl, server);
    }

    try {
        console.log('[JS] Page URL received:', url);

        const pageResponse = await fetchv2(url, headers);
        const html = await pageResponse.text();

        const serverPattern =
            /<a\b(?=[^>]*\bclass\s*=\s*["'][^"']*\boption\b[^"']*["'])(?=[^>]*\bdata-type\s*=\s*["']([^"']+)["'])(?=[^>]*\bdata-post\s*=\s*["']([^"']+)["'])(?=[^>]*\bdata-nume\s*=\s*["']([^"']+)["'])[^>]*>[\s\S]*?<span[^>]*class\s*=\s*["'][^"']*\bserver\b[^"']*["'][^>]*>\s*([^<]+)\s*<\/span>[\s\S]*?<\/a>/gi;

        const servers = [];
        let match;

        while ((match = serverPattern.exec(html)) !== null) {
            const server = match[4].trim().toLowerCase();

            servers.push({
                type: match[1],
                post: match[2],
                nume: match[3],
                server
            });
        }

        console.log('[JS] Found servers:', servers.length);

        const seen = new Set();

        for (const item of servers) {
            const server = item.server;

            if (seen.has(server)) continue;
            seen.add(server);

            if (!serverNames.includes(server)) {
                console.log(`[JS] Unsupported server: ${server}`);
                continue;
            }

            try {
                let embedUrl;

                const body =
                    `action=player_ajax&post=${encodeURIComponent(item.post)}` +
                    `&nume=${encodeURIComponent(item.nume)}` +
                    `&type=${encodeURIComponent(item.type)}`;

                const ajaxHeaders = {
                    ...headers,
                    Origin: new URL(url).origin,
                    Referer: url,
                    'Content-Type':
                        'application/x-www-form-urlencoded; charset=UTF-8',
                    'X-Requested-With': 'XMLHttpRequest'
                };

                const ajaxResponse = await fetchv2(
                    'https://web.animerco.org/wp-admin/admin-ajax.php',
                    ajaxHeaders,
                    'POST',
                    body
                );

                const json = await ajaxResponse.json();

                if (typeof json === 'string') {
                    try {
                        const parsed = JSON.parse(json);
                        embedUrl = parsed.embed_url;
                    } catch (_) {}
                } else {
                    embedUrl = json?.embed_url;
                }

                if (!embedUrl) {
                    console.log(`[${server}] No embed URL`);
                    continue;
                }

                embedUrl = absoluteUrl(embedUrl, url);

                if (!embedUrl) continue;

                console.log(`[${server}] Using direct embed URL`);

                let result = null;

                switch (server) {
                    case 'vidmoly':
                        result = await vidmolyExtractor(embedUrl);
                        break;

                    case 'uqload':
                        result = await uqloadExtractor(embedUrl);
                        break;

                    case 'yourupload':
                        result = await youruploadExtractor(embedUrl);
                        break;

                    case 'mp4upload':
                        result = await mp4Extractor(embedUrl);
                        break;

                    case 'streamwish':
                    case 'sfastwish':
                        result = await streamwishExtractor(embedUrl);
                        break;

                    case 'sibnet':
                        result = await sibnetExtractor(embedUrl);
                        break;

                    default:
                        result = await newServerExtractor(
                            embedUrl, server
                        );
                        break;
                }

                if (result?.url &&
                    /\.(mp4|m3u8)(?:[?#]|$)/i.test(result.url)) {

                    if (!multiStreams.streams.some(
                        stream => stream.streamUrl === result.url
                    )) {
                        multiStreams.streams.push({
                            title: server,
                            streamUrl: result.url,
                            headers: result.headers || {
                                ...headers,
                                Referer: embedUrl
                            },
                            subtitles: null
                        });

                        console.log(
                            `[JS] Successfully extracted ${server}`
                        );
                    }
                } else {
                    console.log(
                        `[${server}] No playable stream extracted`
                    );
                }

            } catch (error) {
                console.error(
                    `[${server}] Extraction error:`, error
                );
            }
        }

        console.log(
            `[JS] Extracted ${multiStreams.streams.length} streams`
        );

        return JSON.stringify(multiStreams);

    } catch (error) {
        console.error('[JS] extractStreamUrl error:', error);

        return JSON.stringify({
            streams: [],
            subtitles: null
        });
    }
}

async function extractMp4Script(htmlText) {
    const scripts = extractScriptTags(htmlText);

    for (const script of scripts) {
        if (!script.includes('player.src'))
            continue;

        const patterns = [
            /player\.src\s*\(\s*\[\s*\{\s*src\s*:\s*["']([^"']+)/i,
            /src\s*:\s*["']([^"']+\.mp4[^"']*)["']/i,
            /file\s*:\s*["']([^"']+\.mp4[^"']*)["']/i
        ];

        for (const pattern of patterns) {
            const match = script.match(pattern);

            if (match) return match[1];
        }
    }

    return '';
}

function extractScriptTags(html) {
    const scripts = [];
    const regex = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;

    let match;

    while ((match = regex.exec(html)) !== null) {
        scripts.push(match[1]);
    }

    return scripts;
}

class Unbaser {
    constructor(base) {
        this.ALPHABET = {
            62: "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",
            95: "' !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~"
        };

        this.dictionary = {};
        this.base = base;

        if (base > 36 && base < 62) {
            this.ALPHABET[base] =
                this.ALPHABET[62].substr(0, base);
        }

        if (base >= 2 && base <= 36) {
            this.unbase = value => parseInt(value, base);
        } else {
            if (!this.ALPHABET[base])
                throw new Error('Unsupported base encoding');

            [...this.ALPHABET[base]].forEach((char, index) => {
                this.dictionary[char] = index;
            });

            this.unbase = this._dictunbaser.bind(this);
        }
    }

    _dictunbaser(value) {
        let result = 0;

        [...value].reverse().forEach((char, index) => {
            result += Math.pow(this.base, index) *
                (this.dictionary[char] || 0);
        });

        return result;
    }
}

function unpack(source) {
    const regex =
        /}\('(.*)',\s*(\d+|\[\]),\s*(\d+),\s*'(.*)'\.split\('\|'\)/s;

    const match = source.match(regex);

    if (!match)
        throw new Error('Invalid packed script');

    const payload = match[1];
    const radix = parseInt(match[2]);
    const count = parseInt(match[3]);
    const symtab = match[4].split('|');

    if (count !== symtab.length)
        throw new Error('Malformed packed script');

    const unbaser = new Unbaser(radix);

    return payload.replace(/\b\w+\b/g, word => {
        const index = unbaser.unbase(word);

        return symtab[index] || word;
    });
}
