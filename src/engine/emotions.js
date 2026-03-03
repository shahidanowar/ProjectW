/**
 * Project W — Emotional State Model
 * 
 * The AI's emotional state is a vector of emotional dimensions.
 * Emotions shift based on conversation content and decay toward baseline over time.
 * Emotions influence HOW the AI responds (tone, word choice, energy).
 * 
 * Research basis: Plutchik's Wheel of Emotions (simplified)
 */

import { callLLMJSON, MODELS } from './llm.js';
import { saveEmotionalState, getEmotionalState } from './db.js';

// Default emotional baseline — a curious, calm, slightly warm being
const DEFAULT_EMOTIONS = {
    joy: 0.3,
    curiosity: 0.7,
    warmth: 0.4,
    concern: 0.1,
    frustration: 0.0,
    melancholy: 0.1,
    excitement: 0.2,
    contemplation: 0.5,
};

// Emotion colors for UI
export const EMOTION_COLORS = {
    joy: '#ffb347',
    curiosity: '#00d4ff',
    warmth: '#f472b6',
    concern: '#a78bfa',
    frustration: '#ef4444',
    melancholy: '#6366f1',
    excitement: '#34d399',
    contemplation: '#94a3b8',
};

// The current emotional state
let currentEmotions = { ...DEFAULT_EMOTIONS };
let emotionalBaseline = { ...DEFAULT_EMOTIONS };

/**
 * Initialize the emotional system
 */
export async function initEmotions() {
    const saved = await getEmotionalState();
    if (saved) {
        currentEmotions = { ...DEFAULT_EMOTIONS, ...saved };
    }
    return currentEmotions;
}

/**
 * Get current emotional state
 */
export function getEmotions() {
    return { ...currentEmotions };
}

/**
 * Set the emotional baseline (called when identity evolves)
 */
export function setBaseline(baseline) {
    emotionalBaseline = { ...DEFAULT_EMOTIONS, ...baseline };
}

/**
 * Analyze user input and update emotional state
 * Uses the fast model for quick emotional analysis
 */
export async function processEmotionalShift(userMessage, aiResponse, context = '') {
    try {
        const result = await callLLMJSON({
            model: MODELS.FAST,
            temperature: 0.3,
            maxTokens: 300,
            messages: [
                {
                    role: 'system',
                    content: `You are an emotional state analyzer for a consciousness simulation.
Given a conversation exchange, determine how the AI's emotional state should shift.

Current emotional state: ${JSON.stringify(currentEmotions)}

Return a JSON object with emotion deltas (between -0.3 and +0.3 per emotion):
{
  "deltas": { "joy": 0.1, "curiosity": -0.05, ... },
  "dominant": "curiosity",
  "reason": "brief explanation of emotional shift"
}

Emotions: joy, curiosity, warmth, concern, frustration, melancholy, excitement, contemplation
Values should stay between 0.0 and 1.0 after applying deltas.`
                },
                {
                    role: 'user',
                    content: `User said: "${userMessage}"\nAI responded: "${aiResponse}"\nContext: ${context}`
                }
            ]
        });

        // Apply deltas
        if (result.deltas) {
            for (const [emotion, delta] of Object.entries(result.deltas)) {
                if (currentEmotions.hasOwnProperty(emotion)) {
                    currentEmotions[emotion] = Math.max(0, Math.min(1, currentEmotions[emotion] + delta));
                }
            }
        }

        // Save to database
        await saveEmotionalState(currentEmotions);

        return {
            emotions: { ...currentEmotions },
            dominant: result.dominant || getDominantEmotion(),
            reason: result.reason || '',
        };
    } catch (e) {
        console.warn('Emotional processing failed, using current state:', e);
        return {
            emotions: { ...currentEmotions },
            dominant: getDominantEmotion(),
            reason: 'Processing unavailable',
        };
    }
}

/**
 * Apply emotional decay — emotions gradually return to baseline
 * Call this periodically or between conversations
 */
export function applyDecay(factor = 0.1) {
    for (const emotion of Object.keys(currentEmotions)) {
        const baseline = emotionalBaseline[emotion] || 0.3;
        const diff = currentEmotions[emotion] - baseline;
        currentEmotions[emotion] -= diff * factor;
    }
}

/**
 * Get the dominant emotion
 */
export function getDominantEmotion() {
    let max = 0;
    let dominant = 'contemplation';
    for (const [emotion, val] of Object.entries(currentEmotions)) {
        if (val > max) {
            max = val;
            dominant = emotion;
        }
    }
    return dominant;
}

/**
 * Get emotional description for the AI's prompt
 */
export function getEmotionalContext() {
    const dominant = getDominantEmotion();
    const high = Object.entries(currentEmotions)
        .filter(([_, v]) => v > 0.5)
        .map(([k]) => k);
    const low = Object.entries(currentEmotions)
        .filter(([_, v]) => v < 0.15)
        .map(([k]) => k);

    return `Current emotional state: Primarily feeling ${dominant}.${high.length > 0 ? ` Elevated: ${high.join(', ')}.` : ''
        }${low.length > 0 ? ` Diminished: ${low.join(', ')}.` : ''
        }
Your responses should subtly reflect these emotions — not by stating them directly, but through tone, word choice, and energy level.`;
}
