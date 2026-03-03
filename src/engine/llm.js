/**
 * Project W — Novita AI LLM Integration Layer
 * 
 * Handles all communication with the Novita AI API.
 * Uses OpenAI-compatible API format.
 * 
 * Models:
 * - Primary Brain: meta-llama/llama-4-maverick-17b-128e-instruct-fp8
 * - Fast Auxiliary: meta-llama/llama-3.1-8b-instruct
 */

const NOVITA_API_URL = 'https://api.novita.ai/v3/openai/chat/completions';

// Model configuration
export const MODELS = {
    PRIMARY: 'meta-llama/llama-4-maverick-17b-128e-instruct-fp8',
    FAST: 'meta-llama/llama-3.1-8b-instruct',
};

let apiKey = null;

/**
 * Initialize the LLM layer with an API key
 */
export function initLLM(key) {
    apiKey = key;
}

/**
 * Get current API key
 */
export function getApiKey() {
    return apiKey;
}

/**
 * Call the Novita AI API with structured messages
 * 
 * @param {Object} options
 * @param {Array} options.messages - Array of {role, content} messages
 * @param {string} options.model - Which model to use (MODELS.PRIMARY or MODELS.FAST)
 * @param {number} options.temperature - Temperature for generation (0-1)
 * @param {number} options.maxTokens - Max tokens to generate
 * @param {boolean} options.jsonMode - Whether to request JSON output
 * @returns {Promise<string>} The generated text
 */
export async function callLLM({
    messages,
    model = MODELS.PRIMARY,
    temperature = 0.8,
    maxTokens = 2048,
    jsonMode = false,
}) {
    if (!apiKey) {
        throw new Error('LLM not initialized — no API key set');
    }

    const body = {
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
        stream: false,
    };

    if (jsonMode) {
        body.response_format = { type: 'json_object' };
    }

    const response = await fetch(NOVITA_API_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
    });

    if (!response.ok) {
        const error = await response.text();
        throw new Error(`LLM API error (${response.status}): ${error}`);
    }

    const data = await response.json();

    if (!data.choices || data.choices.length === 0) {
        throw new Error('LLM returned no choices');
    }

    return data.choices[0].message.content;
}

/**
 * Call the LLM and parse the response as JSON
 */
export async function callLLMJSON(options) {
    const result = await callLLM({ ...options, jsonMode: true });
    try {
        return JSON.parse(result);
    } catch (e) {
        // Try to extract JSON from the response
        const jsonMatch = result.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            return JSON.parse(jsonMatch[0]);
        }
        throw new Error(`Failed to parse LLM JSON response: ${result.substring(0, 200)}`);
    }
}

/**
 * Test the API key by making a minimal call
 */
export async function testConnection() {
    try {
        const result = await callLLM({
            messages: [{ role: 'user', content: 'Reply with just the word "connected".' }],
            model: MODELS.FAST,
            maxTokens: 10,
            temperature: 0,
        });
        return result.toLowerCase().includes('connected');
    } catch (e) {
        console.error('Connection test failed:', e);
        return false;
    }
}
