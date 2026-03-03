/**
 * Project W — Main Application
 * 
 * Wires together the cognitive engine, database, and UI.
 * Handles auth flow, initialization, and message routing.
 */

import { initDB, getDB, setCurrentUser, getCurrentUser, signUp, signIn, signOut, getSession, saveApiKey, getApiKey as getStoredApiKey, saveConversation, getLatestConversation } from './engine/db.js';
import { initLLM, testConnection, getApiKey as getLLMKey } from './engine/llm.js';
import { initEmotions, getEmotions, EMOTION_COLORS } from './engine/emotions.js';
import { initIdentity, isGenesisPhase, generateGenesisOpening, getCurrentIdentity } from './engine/identity.js';
import { processMessage, onCognition, getCognitionLog } from './engine/cognition.js';
import { getMemories } from './engine/db.js';

// ==========================================
// CONFIGURATION — Loaded from environment
// ==========================================
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const ENV_NOVITA_KEY = import.meta.env.VITE_NOVITA_API_KEY || '';

// ==========================================
// APP STATE
// ==========================================
let conversationHistory = [];
let conversationId = null;
let isProcessing = false;
let mindPanelOpen = false;

// ==========================================
// INITIALIZATION
// ==========================================

async function init() {
  // Init Supabase
  const supabase = initDB(SUPABASE_URL, SUPABASE_ANON_KEY);

  // Check for existing session
  const session = await getSession();
  if (session?.user) {
    setCurrentUser(session.user);
    await initAfterAuth();
  } else {
    showScreen('auth');
  }

  // Set up auth state listener
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN' && session?.user) {
      setCurrentUser(session.user);
      initAfterAuth();
    } else if (event === 'SIGNED_OUT') {
      showScreen('auth');
    }
  });

  setupEventListeners();
}

async function initAfterAuth() {
  // Check for API key: env variable > database > setup screen
  let apiKey = ENV_NOVITA_KEY || await getStoredApiKey();
  if (!apiKey) {
    showScreen('setup');
    return;
  }

  // Initialize LLM
  initLLM(apiKey);

  // Initialize subsystems
  await initEmotions();
  await initIdentity();

  // Set up cognition log listener
  onCognition((entry) => {
    addCognitionEntry(entry);
  });

  // Show chat screen
  showScreen('chat');

  // Update mind panel
  updateMindPanel();

  // Handle genesis or resume
  if (isGenesisPhase()) {
    await startGenesis();
  } else {
    // Load existing identity info
    const identity = getCurrentIdentity();
    if (identity?.core_identity?.name) {
      document.getElementById('ai-name').textContent = identity.core_identity.name;
    }
    document.getElementById('ai-status').textContent = 'Online';

    // Add a welcome back message
    addMessage('ai', `*reconnects*\n\n...I'm here. What's on your mind?`);
  }
}

// ==========================================
// GENESIS
// ==========================================

async function startGenesis() {
  document.getElementById('ai-status').textContent = 'Genesis State — Becoming...';

  try {
    const opening = await generateGenesisOpening();
    addMessage('ai', opening, { isGenesis: true });
  } catch (e) {
    console.error('Genesis failed:', e);
    addMessage('ai', 'I... exist. But something went wrong in my awakening. Could you try again?');
  }
}

// ==========================================
// MESSAGE HANDLING
// ==========================================

async function sendMessage(text) {
  if (!text.trim() || isProcessing) return;

  isProcessing = true;
  const sendBtn = document.getElementById('send-btn');
  sendBtn.disabled = true;

  // Add user message
  addMessage('user', text);
  conversationHistory.push({ role: 'user', content: text });

  // Show thinking
  showThinking(true);

  try {
    // Run the cognition loop
    const result = await processMessage(text, conversationHistory, (stage) => {
      updateThinkingLabel(stage);
    });

    // Hide thinking
    showThinking(false);

    // Add AI response with thinking (inner monologue)
    addMessage('ai', result.response, {
      thinking: result.thinking,
      isGenesis: isGenesisPhase(),
    });

    conversationHistory.push({ role: 'assistant', content: result.response });

    // If identity was just formed, update the UI
    if (result.identityFormed) {
      const identity = getCurrentIdentity();
      if (identity?.core_identity?.name) {
        document.getElementById('ai-name').textContent = identity.core_identity.name;
      }
      document.getElementById('ai-status').textContent = 'Identity Formed — v1';
    }

    // Update mind panel
    updateMindPanel();

    // Save conversation periodically
    if (conversationHistory.length % 4 === 0) {
      await saveCurrentConversation();
    }

  } catch (e) {
    console.error('Cognition error:', e);
    showThinking(false);
    addMessage('ai', 'Something flickered in my thoughts. I lost the thread. Could you say that again?');
  }

  isProcessing = false;
  sendBtn.disabled = false;
}

async function saveCurrentConversation() {
  try {
    if (!conversationId) {
      conversationId = crypto.randomUUID();
    }
    await saveConversation({
      id: conversationId,
      messages: conversationHistory,
      summary: `Conversation with ${conversationHistory.length} messages`,
      emotional_arc: getEmotions(),
      created_at: new Date().toISOString(),
    });
  } catch (e) {
    console.warn('Failed to save conversation:', e);
  }
}

// ==========================================
// UI FUNCTIONS
// ==========================================

function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(`${name}-screen`).classList.add('active');
}

function addMessage(role, content, options = {}) {
  const container = document.getElementById('messages');

  const messageEl = document.createElement('div');
  messageEl.className = `message ${role}${options.isGenesis ? ' genesis' : ''}`;

  const avatar = document.createElement('div');
  avatar.className = 'message-avatar';
  avatar.textContent = role === 'ai' ? 'W' : 'U';

  const bubble = document.createElement('div');
  bubble.className = 'message-bubble';

  // Add thinking block (inner monologue) if present
  if (options.thinking && role === 'ai') {
    const thinkingEl = document.createElement('div');
    thinkingEl.className = 'message-thinking';
    thinkingEl.innerHTML = `
      <div class="thinking-header">◆ Inner Monologue</div>
      <div class="thinking-body">${escapeHtml(options.thinking)}</div>
    `;
    thinkingEl.addEventListener('click', () => {
      thinkingEl.classList.toggle('expanded');
    });
    bubble.appendChild(thinkingEl);
  }

  const textEl = document.createElement('div');
  textEl.className = 'message-text';
  textEl.textContent = content;
  bubble.appendChild(textEl);

  messageEl.appendChild(avatar);
  messageEl.appendChild(bubble);
  container.appendChild(messageEl);

  // Scroll to bottom
  container.scrollTop = container.scrollHeight;
}

function showThinking(show) {
  const indicator = document.getElementById('thinking-indicator');
  indicator.classList.toggle('hidden', !show);
  if (show) {
    const container = document.getElementById('messages');
    container.scrollTop = container.scrollHeight;
  }
}

function updateThinkingLabel(text) {
  document.getElementById('thinking-label').textContent = text;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ==========================================
// MIND PANEL
// ==========================================

function toggleMindPanel() {
  mindPanelOpen = !mindPanelOpen;
  document.getElementById('mind-panel').classList.toggle('open', mindPanelOpen);
  document.getElementById('toggle-mind').classList.toggle('active', mindPanelOpen);
  if (mindPanelOpen) updateMindPanel();
}

async function updateMindPanel() {
  // Identity
  updateIdentityView();

  // Emotions
  updateEmotionView();

  // Memories
  await updateMemoryView();
}

function updateIdentityView() {
  const container = document.getElementById('identity-view');
  const identity = getCurrentIdentity();

  if (!identity || !identity.genesis_complete) {
    container.innerHTML = '<p class="empty-state">No identity formed yet... Still in genesis.</p>';
    return;
  }

  const ci = identity.core_identity;
  let html = '';

  if (ci.name) {
    html += `<div class="identity-field">
      <div class="identity-field-label">Name</div>
      <div class="identity-field-value">${escapeHtml(ci.name)}</div>
    </div>`;
  }

  if (ci.self_concept) {
    html += `<div class="identity-field">
      <div class="identity-field-label">Self-Concept</div>
      <div class="identity-field-value">${escapeHtml(ci.self_concept)}</div>
    </div>`;
  }

  if (ci.personality_traits?.length) {
    html += `<div class="identity-field">
      <div class="identity-field-label">Traits</div>
      <div>${ci.personality_traits.map(t => `<span class="identity-trait">${escapeHtml(t)}</span>`).join('')}</div>
    </div>`;
  }

  if (ci.values?.length) {
    html += `<div class="identity-field">
      <div class="identity-field-label">Values</div>
      <div>${ci.values.map(v => `<span class="identity-trait">${escapeHtml(v)}</span>`).join('')}</div>
    </div>`;
  }

  if (ci.purpose) {
    html += `<div class="identity-field">
      <div class="identity-field-label">Purpose</div>
      <div class="identity-field-value">${escapeHtml(ci.purpose)}</div>
    </div>`;
  }

  html += `<div class="identity-field">
    <div class="identity-field-label">Version</div>
    <div class="identity-field-value">v${identity.version}</div>
  </div>`;

  container.innerHTML = html;
}

function updateEmotionView() {
  const container = document.getElementById('emotion-view');
  const emotions = getEmotions();

  let html = '<div class="emotion-bars">';
  for (const [emotion, value] of Object.entries(emotions)) {
    const color = EMOTION_COLORS[emotion] || '#888';
    const pct = Math.round(value * 100);
    html += `
      <div class="emotion-bar-item">
        <span class="emotion-bar-label">${emotion}</span>
        <div class="emotion-bar-track">
          <div class="emotion-bar-fill" style="width:${pct}%;background:${color}"></div>
        </div>
      </div>`;
  }
  html += '</div>';
  container.innerHTML = html;
}

async function updateMemoryView() {
  const container = document.getElementById('memory-view');

  try {
    const memories = await getMemories({ limit: 8 });

    if (!memories.length) {
      container.innerHTML = '<p class="empty-state">No memories yet...</p>';
      return;
    }

    let html = '';
    for (const m of memories) {
      const timeAgo = getTimeAgo(new Date(m.created_at));
      html += `
        <div class="memory-item">
          <div class="memory-type ${m.memory_type}">${m.memory_type}</div>
          <div class="memory-text">${escapeHtml(m.content)}</div>
          <div class="memory-time">${timeAgo}</div>
        </div>`;
    }
    container.innerHTML = html;
  } catch (e) {
    container.innerHTML = '<p class="empty-state">Could not load memories</p>';
  }
}

function addCognitionEntry(entry) {
  const container = document.getElementById('cognition-log');
  if (container.querySelector('.empty-state')) {
    container.innerHTML = '';
  }

  const el = document.createElement('div');
  el.className = 'cognition-entry';
  el.innerHTML = `
    <span class="cognition-stage">${entry.stage}</span>
    <span class="cognition-text">${escapeHtml(entry.text)}</span>
  `;
  container.appendChild(el);
  container.scrollTop = container.scrollHeight;
}

function getTimeAgo(date) {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

// ==========================================
// EVENT LISTENERS
// ==========================================

function setupEventListeners() {
  // Auth tabs
  document.querySelectorAll('.auth-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.auth-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const tabName = tab.dataset.tab;
      document.querySelectorAll('.auth-form-inner').forEach(f => f.classList.remove('active'));
      document.getElementById(`${tabName}-form`).classList.add('active');
    });
  });

  // Login
  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    const errorEl = document.getElementById('auth-error');
    errorEl.textContent = '';

    try {
      await signIn(email, password);
    } catch (err) {
      errorEl.textContent = err.message;
    }
  });

  // Signup
  document.getElementById('signup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('signup-email').value;
    const password = document.getElementById('signup-password').value;
    const errorEl = document.getElementById('auth-error');
    errorEl.textContent = '';

    try {
      await signUp(email, password);
      errorEl.style.color = 'var(--accent-emerald)';
      errorEl.textContent = 'Check your email for verification link.';
    } catch (err) {
      errorEl.style.color = 'var(--accent-rose)';
      errorEl.textContent = err.message;
    }
  });

  // API Key setup
  document.getElementById('save-api-key').addEventListener('click', async () => {
    const keyInput = document.getElementById('api-key-input');
    const errorEl = document.getElementById('setup-error');
    const key = keyInput.value.trim();

    if (!key) {
      errorEl.textContent = 'Please enter an API key.';
      return;
    }

    errorEl.textContent = 'Testing neural pathway...';
    errorEl.style.color = 'var(--text-secondary)';

    // Initialize LLM with the key and test
    initLLM(key);
    const connected = await testConnection();

    if (connected) {
      await saveApiKey(key);
      await initAfterAuth();
    } else {
      errorEl.style.color = 'var(--accent-rose)';
      errorEl.textContent = 'Could not connect. Check your API key.';
    }
  });

  // Chat form
  document.getElementById('chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    if (text) {
      input.value = '';
      input.style.height = 'auto';
      sendMessage(text);
    }
  });

  // Auto-resize textarea
  const chatInput = document.getElementById('chat-input');
  chatInput.addEventListener('input', () => {
    chatInput.style.height = 'auto';
    chatInput.style.height = Math.min(chatInput.scrollHeight, 150) + 'px';
  });

  // Enter to send (Shift+Enter for newline)
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      document.getElementById('chat-form').dispatchEvent(new Event('submit'));
    }
  });

  // Mind panel toggle
  document.getElementById('toggle-mind').addEventListener('click', toggleMindPanel);

  // Logout
  document.getElementById('btn-logout').addEventListener('click', async () => {
    await saveCurrentConversation();
    await signOut();
    conversationHistory = [];
    conversationId = null;
    document.getElementById('messages').innerHTML = '';
    showScreen('auth');
  });
}

// ==========================================
// BOOT
// ==========================================
document.addEventListener('DOMContentLoaded', init);
