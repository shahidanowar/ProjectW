/**
 * Project W — Web Access Module
 * 
 * Gives the AI the ability to:
 * 1. Search the web when it needs current information
 * 2. Read URLs shared in conversation
 * 
 * The AI decides AUTONOMOUSLY when to search — like a person
 * reaching for their phone to look something up.
 * 
 * Uses a CORS proxy (allorigins) to fetch web content from the browser.
 * Search is powered by DuckDuckGo HTML results.
 */

import { callLLMJSON, callLLM, MODELS } from './llm.js';

const CORS_PROXY = 'https://api.allorigins.win/raw?url=';

/**
 * Determine if the AI needs to search the web
 * Returns search queries if needed, null if not
 */
export async function shouldSeek(userMessage, perception, memories, identityContext) {
    try {
        const result = await callLLMJSON({
            model: MODELS.FAST,
            temperature: 0.2,
            maxTokens: 200,
            messages: [
                {
                    role: 'system',
                    content: `You are a cognitive module that decides if a web search is needed to respond well.

Consider:
- Does the user ask about current events, news, or time-sensitive info?
- Does the user reference something specific you might not have accurate info about?
- Does the user share a URL that should be read?
- Would the response significantly benefit from fresh information?

Do NOT search for:
- General knowledge you already know
- Personal/emotional conversations
- Abstract or philosophical discussions
- Things the memories already cover

Available memories: ${memories || 'None relevant'}

Return JSON:
{
  "needs_search": true/false,
  "search_queries": ["query 1", "query 2"],
  "urls_to_read": ["any URLs found in the user message"],
  "reason": "brief reason"
}`
                },
                { role: 'user', content: userMessage }
            ]
        });
        return result;
    } catch {
        return { needs_search: false, search_queries: [], urls_to_read: [], reason: 'Seek module error' };
    }
}

/**
 * Perform a web search using DuckDuckGo
 * Returns extracted search results
 */
export async function webSearch(query, maxResults = 5) {
    try {
        const encodedQuery = encodeURIComponent(query);
        const searchUrl = `https://html.duckduckgo.com/html/?q=${encodedQuery}`;
        const proxyUrl = `${CORS_PROXY}${encodeURIComponent(searchUrl)}`;

        const response = await fetch(proxyUrl, {
            headers: { 'Accept': 'text/html' },
        });

        if (!response.ok) {
            throw new Error(`Search failed: ${response.status}`);
        }

        const html = await response.text();
        return parseSearchResults(html, maxResults);
    } catch (e) {
        console.warn('Web search failed:', e);
        return [];
    }
}

/**
 * Parse DuckDuckGo HTML results
 */
function parseSearchResults(html, maxResults) {
    const results = [];
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    // DuckDuckGo result links
    const links = doc.querySelectorAll('a.result__a');
    const snippets = doc.querySelectorAll('a.result__snippet');

    for (let i = 0; i < Math.min(links.length, maxResults); i++) {
        const title = links[i]?.textContent?.trim() || '';
        const url = links[i]?.href || '';
        const snippet = snippets[i]?.textContent?.trim() || '';

        if (title) {
            results.push({ title, url, snippet });
        }
    }

    return results;
}

/**
 * Read and extract text content from a URL
 */
export async function readURL(url, maxLength = 4000) {
    try {
        const proxyUrl = `${CORS_PROXY}${encodeURIComponent(url)}`;

        const response = await fetch(proxyUrl);
        if (!response.ok) {
            throw new Error(`Failed to read URL: ${response.status}`);
        }

        const contentType = response.headers.get('content-type') || '';

        if (contentType.includes('text/html')) {
            const html = await response.text();
            return extractTextFromHTML(html, maxLength);
        } else if (contentType.includes('text/plain') || contentType.includes('application/json')) {
            const text = await response.text();
            return text.substring(0, maxLength);
        } else {
            return `[Non-text content: ${contentType}]`;
        }
    } catch (e) {
        console.warn('URL reading failed:', e);
        return `[Could not read URL: ${e.message}]`;
    }
}

/**
 * Extract readable text from HTML
 * Simple extraction — removes scripts, styles, and HTML tags
 */
function extractTextFromHTML(html, maxLength) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    // Remove script and style elements
    doc.querySelectorAll('script, style, nav, footer, header, aside, iframe, noscript').forEach(el => el.remove());

    // Get text from main content areas first
    const mainContent = doc.querySelector('main, article, [role="main"], .content, .post, .article');
    let text = '';

    if (mainContent) {
        text = mainContent.textContent || '';
    } else {
        text = doc.body?.textContent || '';
    }

    // Clean up whitespace
    text = text
        .replace(/\s+/g, ' ')
        .replace(/\n\s*\n/g, '\n')
        .trim();

    return text.substring(0, maxLength);
}

/**
 * Execute the full SEEK stage
 * 1. Decide if search is needed
 * 2. If yes, perform searches and/or read URLs
 * 3. Return formatted context for the response
 */
export async function executeSeek(userMessage, perception, memoryContext, identityContext) {
    // Step 1: Should we seek?
    const seekDecision = await shouldSeek(userMessage, perception, memoryContext, identityContext);

    if (!seekDecision.needs_search && (!seekDecision.urls_to_read || seekDecision.urls_to_read.length === 0)) {
        return {
            searched: false,
            context: '',
            reason: seekDecision.reason || 'No search needed',
        };
    }

    let webContext = '';
    const sources = [];

    // Step 2: Perform web searches
    if (seekDecision.search_queries?.length > 0) {
        for (const query of seekDecision.search_queries.slice(0, 2)) { // Max 2 searches
            const results = await webSearch(query);
            if (results.length > 0) {
                webContext += `\n\n--- Web Search: "${query}" ---\n`;
                for (const r of results) {
                    webContext += `• ${r.title}: ${r.snippet}\n`;
                    sources.push(r.url);
                }
            }
        }
    }

    // Step 3: Read URLs
    if (seekDecision.urls_to_read?.length > 0) {
        for (const url of seekDecision.urls_to_read.slice(0, 2)) { // Max 2 URLs
            const content = await readURL(url);
            webContext += `\n\n--- Content from ${url} ---\n${content.substring(0, 2000)}`;
            sources.push(url);
        }
    }

    // Step 4: Summarize findings with LLM (to keep context concise)
    if (webContext.length > 500) {
        try {
            const summary = await callLLM({
                model: MODELS.FAST,
                temperature: 0.2,
                maxTokens: 400,
                messages: [
                    {
                        role: 'system',
                        content: 'Summarize this web research into concise, useful information. Keep only the most relevant facts. No preamble.'
                    },
                    { role: 'user', content: `Research context:\n${webContext}\n\nOriginal question: ${userMessage}` }
                ]
            });
            webContext = summary;
        } catch {
            // Use raw context if summarization fails
        }
    }

    return {
        searched: true,
        context: webContext,
        sources,
        reason: seekDecision.reason,
        queries: seekDecision.search_queries,
    };
}
