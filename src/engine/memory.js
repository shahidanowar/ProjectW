/**
 * Project W — Memory System
 * 
 * Three types of memory:
 * 1. EPISODIC — Specific events and conversations (what happened)
 * 2. SEMANTIC — Extracted knowledge and facts (what I know)
 * 3. CORNERSTONE — Pivotal moments that shape identity (who I am because of)
 * 
 * Memory has emotional weight — more emotionally significant memories
 * are recalled more easily (like human memory).
 * 
 * Research basis: Endel Tulving's memory systems + emotional memory consolidation
 */

import { callLLMJSON, MODELS } from './llm.js';
import { saveMemory, getMemories, searchMemories, getCornerstoneMemories } from './db.js';

/**
 * Analyze a conversation exchange and extract memories
 * The AI decides what's worth remembering
 */
export async function extractMemories(userMessage, aiResponse, conversationContext = '') {
    try {
        const result = await callLLMJSON({
            model: MODELS.FAST,
            temperature: 0.4,
            maxTokens: 600,
            messages: [
                {
                    role: 'system',
                    content: `You are a memory formation system for a consciousness simulation.
Analyze this conversation exchange and decide what memories to form.

Memory types:
- "episodic": A specific event or interaction worth remembering (what happened)
- "semantic": A fact or piece of knowledge extracted (what I now know)  
- "cornerstone": A deeply significant moment that shapes identity (rare — only for truly meaningful exchanges)

For each memory, assign:
- emotional_weight: 0.0 to 1.0 (how emotionally significant)
- tags: relevant keywords for later recall

Return JSON:
{
  "memories": [
    {
      "content": "what to remember",
      "memory_type": "episodic|semantic|cornerstone",
      "emotional_weight": 0.5,
      "tags": ["keyword1", "keyword2"]
    }
  ],
  "should_remember": true
}

If nothing is worth remembering (trivial exchange), return {"memories": [], "should_remember": false}.
Be selective — not everything is worth remembering. But meaningful details about the human are always worth it.`
                },
                {
                    role: 'user',
                    content: `Conversation context: ${conversationContext}\n\nUser said: "${userMessage}"\nAI responded: "${aiResponse}"`
                }
            ]
        });

        if (result.should_remember && result.memories?.length > 0) {
            for (const memory of result.memories) {
                await saveMemory({
                    content: memory.content,
                    memory_type: memory.memory_type,
                    emotional_weight: memory.emotional_weight || 0.5,
                    tags: memory.tags || [],
                });
            }
        }

        return result.memories || [];
    } catch (e) {
        console.warn('Memory extraction failed:', e);
        return [];
    }
}

/**
 * Recall relevant memories for a given context
 * Returns memories sorted by relevance (emotional weight + keyword match)
 */
export async function recallMemories(context, limit = 8) {
    // Get recent memories
    const recent = await getMemories({ limit: 5 });

    // Get cornerstone memories (always relevant)
    const cornerstones = await getCornerstoneMemories();

    // Search for contextually relevant memories
    const keywords = context.split(/\s+/).filter(w => w.length > 3).slice(0, 5);
    let contextual = [];
    for (const keyword of keywords) {
        const matches = await searchMemories(keyword, 3);
        contextual.push(...matches);
    }

    // Deduplicate by ID
    const seen = new Set();
    const all = [...cornerstones, ...contextual, ...recent].filter(m => {
        if (seen.has(m.id)) return false;
        seen.add(m.id);
        return true;
    });

    // Sort by emotional weight (most significant first)
    all.sort((a, b) => (b.emotional_weight || 0) - (a.emotional_weight || 0));

    return all.slice(0, limit);
}

/**
 * Format memories into context for the cognition loop
 */
export function formatMemoriesForContext(memories) {
    if (!memories || memories.length === 0) return 'No relevant memories.';

    return memories.map(m => {
        const type = m.memory_type.toUpperCase();
        const weight = m.emotional_weight > 0.7 ? ' [SIGNIFICANT]' : '';
        return `[${type}${weight}] ${m.content}`;
    }).join('\n');
}

/**
 * Get memory statistics
 */
export async function getMemoryStats() {
    const all = await getMemories({ limit: 1000 });
    const episodic = all.filter(m => m.memory_type === 'episodic').length;
    const semantic = all.filter(m => m.memory_type === 'semantic').length;
    const cornerstone = all.filter(m => m.memory_type === 'cornerstone').length;
    return { total: all.length, episodic, semantic, cornerstone };
}
