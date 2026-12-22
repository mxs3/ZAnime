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

    try {
        console.log("Page URL received:", url);

        const res = await fetchv2(url);
        const html = await res.text();

        const servers = [
            'mp4upload',
            'yourupload',
            'streamwish',
            'sfastwish',
            'sibnet',
            'uqload',
            'videas',
            'megamax',
            'dailymotion',
            'ok',
            'michi',
            'mega',
            'vidmoly'
        ];

        const attributes = (tag) => {
            const attrs = {};
            const regex = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
            let match;

            while ((match = regex.exec(tag)) !== null) {
                attrs[match[1].toLowerCase()] =
                    match[2] !== undefined ? match[2] :
                    match[3] !== undefined ? match[3] :
                    match[4] || '';
            }

            return attrs;
        };

        const optionRegex = /<a\b[^>]*class\s*=\s*["'][^"']*\boption\b[^"']*["'][^>]*>[\s\S]*?<\/a>/gi;
        const optionTags = html.match(optionRegex) || [];

        const foundServers = [];

        for (const tag of optionTags) {
            const attrs = attributes(tag);

            const serverMatch = tag.match(
                /<span\b[^>]*class\s*=\s*["'][^"']*\bserver\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i
            );

            if (!serverMatch) continue;

            const serverName = serverMatch[1]
                .replace(/<[^>]*>/g, '')
                .trim()
                .toLowerCase()
                .replace(/\s+/g, ' ');

            const server = servers.find(name => {
                return new RegExp(
                    `(^|[^a-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`,
                    'i'
                ).test(serverName);
            });

            if (!server) {
                console.log("Unsupported server:", serverName);
                continue;
            }

            foundServers.push({
                server: server,
                title: serverName,
                type: attrs['data-type'] || '',
                post: attrs['data-post'] || '',
                nume: attrs['data-nume'] || '',
                nonce: attrs['data-nonce'] || '',
                embedUrl: decodeHTMLEntities(
                    attrs['data-embed-url'] || ''
                )
            });
        }

        console.log("Found servers:", foundServers.length);

        const processed = new Set();

        for (const item of foundServers) {
            const server = item.server;

            const uniqueKey = item.embedUrl ||
                `${server}_${item.post}_${item.nume}`;

            if (processed.has(uniqueKey)) continue;
            processed.add(uniqueKey);

            try {
                let embedUrl = item.embedUrl;

                // الطريقة الجديدة: استخدام data-embed-url مباشرة
                if (embedUrl) {
                    console.log(`[${server}] Using direct embed URL`);
                } else {
                    // الطريقة القديمة: AJAX كحل احتياطي
                    console.log(`[${server}] Trying old AJAX method`);

                    const body =
                        `action=player_ajax&post=${encodeURIComponent(item.post)}` +
                        `&nume=${encodeURIComponent(item.nume)}` +
                        `&type=${encodeURIComponent(item.type)}`;

                    const headers = {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36',
                        'Origin': 'https://jet.animerco.org',
                        'Referer': url,
                        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                        'X-Requested-With': 'XMLHttpRequest'
                    };

                    const response = await fetchv2(
                        "https://jet.animerco.org/wp-admin/admin-ajax.php",
                        headers,
                        'POST',
                        body
                    );

                    const json = await response.json();

                    if (json?.embed_url) {
                        embedUrl = decodeHTMLEntities(json.embed_url);
                    }
                }

                if (!embedUrl) {
                    console.log(`[${server}] No embed URL found`);
                    continue;
                }

                let streamData = null;

                try {
                    // المشغلات القديمة التي لها Extractor خاص
                    if (server === 'mp4upload') {
                        streamData = await mp4Extractor(embedUrl);

                    } else if (server === 'yourupload') {
                        streamData = await youruploadExtractor(embedUrl);

                    } else if (
                        server === 'streamwish' ||
                        server === 'sfastwish'
                    ) {
                        streamData = await streamwishExtractor(embedUrl);

                    } else if (server === 'sibnet') {
                        streamData = await sibnetExtractor(embedUrl);

                    } else if (server === 'uqload') {
                        streamData = await uqloadExtractor(embedUrl);
                    }

                    // المشغلات الجديدة أو التي لا يوجد لها Extractor خاص
                    if (!streamData?.url) {
                        streamData = await genericPlayerExtractor(
                            embedUrl,
                            server
                        );
                    }

                    if (streamData?.url) {
                        const alreadyAdded = multiStreams.streams.some(
                            stream => stream.streamUrl === streamData.url
                        );

                        if (!alreadyAdded) {
                            multiStreams.streams.push({
                                title: item.title,
                                streamUrl: streamData.url,
                                headers: streamData.headers || {
                                    Referer: embedUrl
                                },
                                subtitles: null
                            });

                            console.log(
                                `Successfully extracted ${server}:`,
                                streamData.url
                            );
                        }
                    } else {
                        console.log(
                            `[${server}] No playable stream extracted`
                        );
                    }

                } catch (extractorError) {
                    console.error(
                        `Extractor error for ${server}:`,
                        extractorError
                    );
                }

            } catch (error) {
                console.error(
                    `Error processing ${server}:`,
                    error
                );
            }
        }

        if (multiStreams.streams.length === 0) {
            console.error(
                "No valid streams were extracted from any provider"
            );

            return JSON.stringify({
                streams: [],
                subtitles: null
            });
        }

        console.log(
            `Extracted ${multiStreams.streams.length} streams`
        );

        return JSON.stringify(multiStreams);

    } catch (error) {
        console.error("Error in extractStreamUrl:", error);

        return JSON.stringify({
            streams: [],
            subtitles: null
        });
    }
}


// Extractor عام للمشغلات الجديدة
async function genericPlayerExtractor(embedUrl, server) {
    const headers = {
        "Referer": embedUrl,
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36"
    };

    try {
        const response = await fetchv2(embedUrl, headers);
        const html = await response.text();

        // البحث عن رابط فيديو مباشر
        const directPatterns = [
            /sources\s*:\s*\[\s*\{\s*file\s*:\s*["']([^"']+)["']/i,
            /file\s*:\s*["']([^"']+\.(?:mp4|m3u8)(?:\?[^"']*)?)["']/i,
            /src\s*:\s*["']([^"']+\.(?:mp4|m3u8)(?:\?[^"']*)?)["']/i,
            /["'](https?:\\?\/\\?\/[^"' ]+\.(?:mp4|m3u8)(?:\?[^"' ]*)?)["']/i,
            /<source[^>]+src\s*=\s*["']([^"']+)["']/i,
            /<video[^>]+src\s*=\s*["']([^"']+)["']/i
        ];

        for (const pattern of directPatterns) {
            const match = html.match(pattern);

            if (match?.[1]) {
                const videoUrl = decodeHTMLEntities(
                    match[1]
                ).replace(/\\\//g, '/');

                if (/^https?:\/\//i.test(videoUrl)) {
                    return {
                        url: videoUrl,
                        headers: headers
                    };
                }
            }
        }

        // البحث عن iframe داخل صفحة المشغل
        const iframeMatch = html.match(
            /<iframe\b[^>]*src\s*=\s*["']([^"']+)["']/i
        );

        if (iframeMatch?.[1]) {
            let iframeUrl = decodeHTMLEntities(iframeMatch[1]);

            if (iframeUrl.startsWith('//')) {
                iframeUrl = 'https:' + iframeUrl;
            }

            if (iframeUrl.startsWith('/')) {
                const hostMatch = embedUrl.match(
                    /^(https?:\/\/[^/]+)/
                );

                if (hostMatch) {
                    iframeUrl = hostMatch[1] + iframeUrl;
                }
            }

            if (/^https?:\/\//i.test(iframeUrl)) {
                console.log(
                    `[${server}] Found nested iframe:`,
                    iframeUrl
                );

                // استخدام Extractor المعروف حسب عنوان المشغل الداخلي
                const lowerUrl = iframeUrl.toLowerCase();

                if (lowerUrl.includes('uqload')) {
                    return await uqloadExtractor(iframeUrl);

                } else if (
                    lowerUrl.includes('streamwish') ||
                    lowerUrl.includes('sfastwish')
                ) {
                    return await streamwishExtractor(iframeUrl);

                } else if (lowerUrl.includes('sibnet')) {
                    return await sibnetExtractor(iframeUrl);

                } else if (lowerUrl.includes('yourupload')) {
                    return await youruploadExtractor(iframeUrl);

                } else if (lowerUrl.includes('mp4upload')) {
                    return await mp4Extractor(iframeUrl);
                }

                // محاولة استخراج الفيديو من صفحة iframe
                const iframeResponse = await fetchv2(
                    iframeUrl,
                    {
                        "Referer": embedUrl,
                        "User-Agent": headers["User-Agent"]
                    }
                );

                const iframeHtml = await iframeResponse.text();

                for (const pattern of directPatterns) {
                    const match = iframeHtml.match(pattern);

                    if (match?.[1]) {
                        const videoUrl = decodeHTMLEntities(
                            match[1]
                        ).replace(/\\\//g, '/');

                        if (/^https?:\/\//i.test(videoUrl)) {
                            return {
                                url: videoUrl,
                                headers: {
                                    "Referer": iframeUrl,
                                    "User-Agent": headers["User-Agent"]
                                }
                            };
                        }
                    }
                }
            }
        }

        // محاولة البحث عن روابط m3u8 و mp4 داخل الصفحة
        const allUrls = html.match(
            /https?:\\?\/\\?\/[^"'\\\s<>]+?\.(?:m3u8|mp4)(?:\?[^"'\\\s<>]*)?/gi
        ) || [];

        for (const rawUrl of allUrls) {
            const videoUrl = decodeHTMLEntities(
                rawUrl
            ).replace(/\\\//g, '/');

            if (/^https?:\/\//i.test(videoUrl)) {
                return {
                    url: videoUrl,
                    headers: headers
                };
            }
        }

        console.log(
            `[${server}] Generic extractor could not find video URL`
        );

        return null;

    } catch (error) {
        console.error(
            `[${server}] Generic extractor error:`,
            error
        );

        return null;
    }
}


async function uqloadExtractor(embedUrl) {
    const headers = {
        "Referer": embedUrl,
        "Origin": "https://uqload.net"
    };

    const response = await fetchv2(embedUrl, headers);
    const htmlText = await response.text();

    const match = htmlText.match(
        /sources:\s*\[\s*"([^"]+\.mp4)"\s*\]/
    );

    const videoSrc = match ? match[1] : '';

    return {
        url: videoSrc,
        headers: headers
    };
}


async function streamwishExtractor(embedUrl) {
    const headers = {
        "Referer": embedUrl,
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36"
    };

    try {
        const response = await fetchv2(embedUrl, headers);
        const html = await response.text();

        const obfuscatedScript = html.match(
            /<script[^>]*>\s*(eval\(function\(p,a,c,k,e,d.*?\)[\s\S]*?)<\/script>/
        );

        if (obfuscatedScript) {
            const unpackedScript = unpack(obfuscatedScript[1]);

            const m3u8Match = unpackedScript.match(
                /file\s*:\s*["']([^"']+\.m3u8[^"']*)["']/
            );

            if (m3u8Match) {
                return {
                    url: m3u8Match[1],
                    headers: headers
                };
            }
        }

        const directMatch = html.match(
            /sources:\s*\[\s*\{\s*file:\s*["']([^"']+\.m3u8[^"']*)["']/
        );

        if (directMatch) {
            return {
                url: directMatch[1],
                headers: headers
            };
        }

        throw new Error("No m3u8 URL found");

    } catch (error) {
        console.error("StreamWish extractor error:", error);
        return null;
    }
}


async function sibnetExtractor(embedUrl) {
    const headers = {
        "Referer": "https://video.sibnet.ru"
    };

    try {
        const response = await fetchv2(embedUrl, headers);
        const html = await response.text();

        const vidMatch = html.match(
            /player\.src\(\[\{\s*src:\s*["']([^"']+)/
        );

        if (!vidMatch || !vidMatch[1]) {
            throw new Error("video link not found");
        }

        let vidLink = vidMatch[1];

        if (vidLink.startsWith('//')) {
            vidLink = 'https:' + vidLink;
        } else if (vidLink.startsWith('/')) {
            vidLink = `https://video.sibnet.ru${vidLink}`;
        }

        console.log("[SibNet] Final video URL:", vidLink);

        return {
            url: vidLink,
            headers: headers
        };

    } catch (error) {
        console.error("SibNet extractor error:", error);
        return null;
    }
}


async function youruploadExtractor(embedUrl) {
    const headers = {
        "Referer": "https://www.yourupload.com/"
    };

    const response = await fetchv2(embedUrl, headers);
    const html = await response.text();

    const match = html.match(
        /file\s*:\s*['"]([^'"]+\.mp4[^'"]*)['"]/
    );

    return {
        url: match?.[1] || null,
        headers: headers
    };
}


async function mp4Extractor(url) {
    const headers = {
        "Referer": "https://mp4upload.com"
    };

    const response = await fetchv2(url, headers);
    const htmlText = await response.text();

    const streamUrl = extractMp4Script(htmlText);

    return {
        url: streamUrl,
        headers: headers
    };
}


function extractMp4Script(htmlText) {
    const scripts = extractScriptTags(htmlText);

    let scriptContent = scripts.find(
        script => script.includes('player.src')
    );

    return scriptContent
        ?.split(".src(")[1]
        ?.split(")")[0]
        ?.split("src:")[1]
        ?.split('"')[1] || '';
}


function extractScriptTags(html) {
    const scriptRegex = /<script[^>]*>([\s\S]*?)<\/script>/gi;
    const scripts = [];

    let match;

    while ((match = scriptRegex.exec(html)) !== null) {
        scripts.push(match[1]);
    }

    return scripts;
}


function decodeHTMLEntities(text) {
    text = String(text || '');

    text = text.replace(
        /&#(\d+);/g,
        (match, dec) => String.fromCharCode(dec)
    );

    text = text.replace(
        /&#x([0-9a-f]+);/gi,
        (match, hex) => String.fromCharCode(parseInt(hex, 16))
    );

    const entities = {
        '&quot;': '"',
        '&amp;': '&',
        '&apos;': "'",
        '&#039;': "'",
        '&lt;': '<',
        '&gt;': '>'
    };

    for (const entity in entities) {
        text = text.replace(
            new RegExp(
                entity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
                'g'
            ),
            entities[entity]
        );
    }

    return text;
}


class Unbaser {
    constructor(base) {
        this.ALPHABET = {
            62: "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",
            95: "' !\"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~'",
        };

        this.dictionary = {};
        this.base = base;

        if (36 < base && base < 62) {
            this.ALPHABET[base] = this.ALPHABET[base] ||
                this.ALPHABET[62].substr(0, base);
        }

        if (2 <= base && base <= 36) {
            this.unbase = (value) => parseInt(value, base);
        } else {
            try {
                [...this.ALPHABET[base]].forEach(
                    (cipher, index) => {
                        this.dictionary[cipher] = index;
                    }
                );
            } catch (er) {
                throw Error("Unsupported base encoding.");
            }

            this.unbase = this._dictunbaser;
        }
    }

    _dictunbaser(value) {
        let ret = 0;

        [...value].reverse().forEach((cipher, index) => {
            ret = ret +
                ((Math.pow(this.base, index)) *
                this.dictionary[cipher]);
        });

        return ret;
    }
}


function detect(source) {
    return source.replace(" ", "").startsWith(
        "eval(function(p,a,c,k,e,"
    );
}


function unpack(source) {
    let {
        payload,
        symtab,
        radix,
        count
    } = _filterargs(source);

    if (count != symtab.length) {
        throw Error("Malformed p.a.c.k.e.r. symtab.");
    }

    let unbase;

    try {
        unbase = new Unbaser(radix);
    } catch (e) {
        throw Error("Unknown p.a.c.k.e.r. encoding.");
    }

    function lookup(match) {
        const word = match;
        let word2;

        if (radix == 1) {
            word2 = symtab[parseInt(word)];
        } else {
            word2 = symtab[unbase.unbase(word)];
        }

        return word2 || word;
    }

    source = payload.replace(/\b\w+\b/g, lookup);

    return _replacestrings(source);


    function _filterargs(source) {
        const juicers = [
            /}\('(.*)', *(\d+|\[\]), *(\d+), *'(.*)'\.split\('\|'\), *(\d+), *(.*)\)\)/,
            /}\('(.*)', *(\d+|\[\]), *(\d+), *'(.*)'\.split\('\|'\)/
        ];

        for (const juicer of juicers) {
            const args = juicer.exec(source);

            if (args) {
                let a = args;

                if (a[2] == "[]") {
                }

                try {
                    return {
                        payload: a[1],
                        symtab: a[4].split("|"),
                        radix: parseInt(a[2]),
                        count: parseInt(a[3])
                    };
                } catch (ValueError) {
                    throw Error("Corrupted p.a.c.k.e.r. data.");
                }
            }
        }

        throw Error(
            "Could not make sense of p.a.c.k.e.r data (unexpected code structure)"
        );
    }


    function _replacestrings(source) {
        return source;
    }
}
