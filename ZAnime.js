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

            const serverName = decodeHTMLEntities(
                serverMatch[1].replace(/<[^>]*>/g, '')
            )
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

                // Direct embed URL
                if (embedUrl) {
                    console.log(`[${server}] Using direct embed URL`);
                } else {
                    // AJAX fallback
                    console.log(`[${server}] Trying old AJAX method`);

                    const body =
                        `action=player_ajax&post=${encodeURIComponent(item.post)}` +
                        `&nume=${encodeURIComponent(item.nume)}` +
                        `&type=${encodeURIComponent(item.type)}`;

                    let origin = 'https://jet.animerco.org';

                    try {
                        origin = new URL(url).origin;
                    } catch (e) {}

                    const headers = {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36',
                        'Origin': origin,
                        'Referer': url,
                        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                        'X-Requested-With': 'XMLHttpRequest'
                    };

                    const response = await fetchv2(
                        origin + "/wp-admin/admin-ajax.php",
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
                    // Original extractors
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

                    // Generic fallback for all providers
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


// Resolve relative URLs
function resolveVideoUrl(videoUrl, baseUrl) {
    if (!videoUrl) return '';

    videoUrl = decodeHTMLEntities(
        String(videoUrl)
    ).replace(/\\\//g, '/')
     .replace(/&amp;/g, '&')
     .trim();

    if (videoUrl.startsWith('//')) {
        return 'https:' + videoUrl;
    }

    try {
        return new URL(videoUrl, baseUrl).href;
    } catch (e) {
        return /^https?:\/\//i.test(videoUrl) ? videoUrl : '';
    }
}


// Extract video URLs from player HTML
function extractVideoCandidates(html, baseUrl) {
    const results = [];

    if (!html) return results;

    const patterns = [
        /sources\s*:\s*\[\s*\{\s*file\s*:\s*["']([^"']+)["']/gi,
        /sources\s*:\s*\[\s*["']([^"']+)["']/gi,
        /file\s*:\s*["']([^"']+)["']/gi,
        /src\s*:\s*["']([^"']+\.(?:mp4|m3u8|m4v)(?:\?[^"']*)?)["']/gi,
        /["']file["']\s*:\s*["']([^"']+)["']/gi,
        /["']src["']\s*:\s*["']([^"']+)["']/gi,
        /<source\b[^>]*src\s*=\s*["']([^"']+)["']/gi,
        /<video\b[^>]*src\s*=\s*["']([^"']+)["']/gi,
        /player\.src\(\s*\[\s*\{\s*src\s*:\s*["']([^"']+)["']/gi,
        /["'](https?:\\?\/\\?\/[^"' ]+\.(?:mp4|m3u8|m4v)(?:\?[^"' ]*)?)["']/gi,
        /https?:\\?\/\\?\/[^"'\\\s<>]+?\.(?:m3u8|mp4|m4v)(?:\?[^"'\\\s<>]*)?/gi
    ];

    for (const pattern of patterns) {
        let match;

        while ((match = pattern.exec(html)) !== null) {
            const raw = match[1] || match[0];

            const videoUrl = resolveVideoUrl(
                raw,
                baseUrl
            );

            if (
                videoUrl &&
                /\.(mp4|m3u8|m4v)(?:[?#]|$)/i.test(videoUrl) &&
                !results.includes(videoUrl)
            ) {
                results.push(videoUrl);
            }
        }
    }

    return results;
}


// Extract nested iframe
function extractIframeUrls(html, baseUrl) {
    const results = [];

    const patterns = [
        /<iframe\b[^>]*src\s*=\s*["']([^"']+)["']/gi,
        /<iframe\b[^>]*data-src\s*=\s*["']([^"']+)["']/gi,
        /["'](?:embed|iframe|url)["']\s*:\s*["'](https?:\/\/[^"']+)["']/gi
    ];

    for (const pattern of patterns) {
        let match;

        while ((match = pattern.exec(html)) !== null) {
            const iframeUrl = resolveVideoUrl(
                match[1],
                baseUrl
            );

            if (
                iframeUrl &&
                !results.includes(iframeUrl)
            ) {
                results.push(iframeUrl);
            }
        }
    }

    return results;
}


// Generic extractor
async function genericPlayerExtractor(embedUrl, server, depth = 0, visited = []) {
    const headers = {
        "Referer": embedUrl,
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36"
    };

    try {
        if (depth > 3 || visited.includes(embedUrl)) {
            return null;
        }

        visited.push(embedUrl);

        console.log(
            `[${server}] Extracting page, depth:`,
            depth
        );

        const response = await fetchv2(
            embedUrl,
            headers
        );

        const html = await response.text();

        // 1. Direct extraction
        let candidates = extractVideoCandidates(
            html,
            embedUrl
        );

        if (candidates.length > 0) {
            console.log(
                `[${server}] Found direct video URL:`,
                candidates[0]
            );

            return {
                url: candidates[0],
                headers: headers
            };
        }

        // 2. Packed JavaScript extraction
        const scripts = extractScriptTags(html);

        for (const script of scripts) {
            try {
                if (
                    script.includes('eval(function(p,a,c,k,e,d')
                ) {
                    const unpacked = unpack(script);

                    candidates = extractVideoCandidates(
                        unpacked,
                        embedUrl
                    );

                    if (candidates.length > 0) {
                        return {
                            url: candidates[0],
                            headers: headers
                        };
                    }
                }
            } catch (e) {
                console.log(
                    `[${server}] Packed script decode failed`
                );
            }
        }

        // 3. Search nested iframes
        const iframeUrls = extractIframeUrls(
            html,
            embedUrl
        );

        for (const iframeUrl of iframeUrls) {
            console.log(
                `[${server}] Found nested iframe:`,
                iframeUrl
            );

            const lowerUrl = iframeUrl.toLowerCase();

            let streamData = null;

            // Use original specialized extractors
            if (lowerUrl.includes('uqload')) {
                streamData = await uqloadExtractor(iframeUrl);

            } else if (
                lowerUrl.includes('streamwish') ||
                lowerUrl.includes('sfastwish')
            ) {
                streamData = await streamwishExtractor(iframeUrl);

            } else if (lowerUrl.includes('sibnet')) {
                streamData = await sibnetExtractor(iframeUrl);

            } else if (lowerUrl.includes('yourupload')) {
                streamData = await youruploadExtractor(iframeUrl);

            } else if (lowerUrl.includes('mp4upload')) {
                streamData = await mp4Extractor(iframeUrl);
            }

            if (streamData?.url) {
                return streamData;
            }

            // Recursive generic extraction
            streamData = await genericPlayerExtractor(
                iframeUrl,
                server,
                depth + 1,
                visited
            );

            if (streamData?.url) {
                return streamData;
            }
        }

        // 4. Search external JavaScript configuration
        const configPatterns = [
            /sources\s*=\s*(\[[\s\S]*?\]);/i,
            /playerInstance\.setup\s*\(\s*(\{[\s\S]*?\})\s*\)/i,
            /jwplayer\([^)]*\)\.setup\s*\(\s*(\{[\s\S]*?\})\s*\)/i
        ];

        for (const pattern of configPatterns) {
            const match = html.match(pattern);

            if (match?.[1]) {
                candidates = extractVideoCandidates(
                    match[1],
                    embedUrl
                );

                if (candidates.length > 0) {
                    return {
                        url: candidates[0],
                        headers: headers
                    };
                }
            }
        }

        // 5. Final URL scan
        candidates = extractVideoCandidates(
            html,
            embedUrl
        );

        if (candidates.length > 0) {
            return {
                url: candidates[0],
                headers: headers
            };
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

    try {
        const response = await fetchv2(
            embedUrl,
            headers
        );

        const htmlText = await response.text();

        const candidates = extractVideoCandidates(
            htmlText,
            embedUrl
        );

        const match = htmlText.match(
            /sources\s*:\s*\[\s*["']([^"']+\.mp4[^"']*)["']\s*\]/i
        );

        const videoSrc = match?.[1] ||
            candidates[0] ||
            '';

        return {
            url: resolveVideoUrl(videoSrc, embedUrl),
            headers: headers
        };

    } catch (error) {
        console.error("UQLoad extractor error:", error);
        return null;
    }
}


async function streamwishExtractor(embedUrl) {
    const headers = {
        "Referer": embedUrl,
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36"
    };

    try {
        const response = await fetchv2(
            embedUrl,
            headers
        );

        const html = await response.text();

        const obfuscatedScripts = extractScriptTags(html);

        for (const script of obfuscatedScripts) {
            try {
                if (script.includes('eval(function(p,a,c,k,e,d')) {
                    const unpackedScript = unpack(script);

                    const candidates = extractVideoCandidates(
                        unpackedScript,
                        embedUrl
                    );

                    if (candidates.length > 0) {
                        return {
                            url: candidates[0],
                            headers: headers
                        };
                    }
                }
            } catch (e) {}
        }

        const candidates = extractVideoCandidates(
            html,
            embedUrl
        );

        if (candidates.length > 0) {
            return {
                url: candidates[0],
                headers: headers
            };
        }

        throw new Error("No video URL found");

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
        const response = await fetchv2(
            embedUrl,
            headers
        );

        const html = await response.text();

        const patterns = [
            /player\.src\(\s*\[\s*\{\s*src\s*:\s*["']([^"']+)/i,
            /src\s*:\s*["']([^"']+\.(?:mp4|m3u8)[^"']*)["']/i,
            /["']file["']\s*:\s*["']([^"']+)["']/i
        ];

        let vidLink = '';

        for (const pattern of patterns) {
            const match = html.match(pattern);

            if (match?.[1]) {
                vidLink = match[1];
                break;
            }
        }

        if (!vidLink) {
            const candidates = extractVideoCandidates(
                html,
                embedUrl
            );

            vidLink = candidates[0] || '';
        }

        if (!vidLink) {
            throw new Error("video link not found");
        }

        vidLink = resolveVideoUrl(
            vidLink,
            embedUrl
        );

        console.log(
            "[SibNet] Final video URL:",
            vidLink
        );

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

    try {
        const response = await fetchv2(
            embedUrl,
            headers
        );

        const html = await response.text();

        const candidates = extractVideoCandidates(
            html,
            embedUrl
        );

        const match = html.match(
            /file\s*:\s*['"]([^'"]+\.mp4[^'"]*)['"]/i
        );

        const videoUrl = match?.[1] ||
            candidates[0] ||
            null;

        return {
            url: videoUrl ?
                resolveVideoUrl(videoUrl, embedUrl) : null,
            headers: headers
        };

    } catch (error) {
        console.error("YourUpload extractor error:", error);
        return null;
    }
}


async function mp4Extractor(url) {
    const headers = {
        "Referer": "https://mp4upload.com"
    };

    try {
        const response = await fetchv2(
            url,
            headers
        );

        const htmlText = await response.text();

        let streamUrl = extractMp4Script(
            htmlText
        );

        if (!streamUrl) {
            const candidates = extractVideoCandidates(
                htmlText,
                url
            );

            streamUrl = candidates[0] || '';
        }

        return {
            url: streamUrl ?
                resolveVideoUrl(streamUrl, url) : null,
            headers: headers
        };

    } catch (error) {
        console.error("MP4Upload extractor error:", error);
        return null;
    }
}


function extractMp4Script(htmlText) {
    const scripts = extractScriptTags(htmlText);

    for (const script of scripts) {
        if (!script.includes('player.src')) continue;

        const patterns = [
            /player\.src\(\s*\[\s*\{\s*src\s*:\s*["']([^"']+)["']/i,
            /src\s*:\s*["']([^"']+\.mp4[^"']*)["']/i,
            /file\s*:\s*["']([^"']+\.mp4[^"']*)["']/i
        ];

        for (const pattern of patterns) {
            const match = script.match(pattern);

            if (match?.[1]) {
                return match[1];
            }
        }
    }

    return '';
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
