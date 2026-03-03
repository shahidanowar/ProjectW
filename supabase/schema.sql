-- ==============================================
-- Project W — Database Schema
-- Consciousness Research Engine
-- ==============================================

-- User settings (API keys, preferences)
CREATE TABLE IF NOT EXISTS user_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  novita_api_key TEXT,
  preferences JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Identity — The AI's evolving self-concept
CREATE TABLE IF NOT EXISTS identities (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  core_identity JSONB DEFAULT '{}',
  emotional_baseline JSONB DEFAULT '{}',
  formed_opinions JSONB DEFAULT '{}',
  quirks TEXT[] DEFAULT '{}',
  genesis_complete BOOLEAN DEFAULT FALSE,
  version INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Memories — Episodic, semantic, and cornerstone
CREATE TABLE IF NOT EXISTS memories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  memory_type TEXT NOT NULL CHECK (memory_type IN ('episodic', 'semantic', 'cornerstone')),
  emotional_weight FLOAT DEFAULT 0.5 CHECK (emotional_weight >= 0 AND emotional_weight <= 1),
  tags TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for memory search
CREATE INDEX IF NOT EXISTS idx_memories_user_id ON memories(user_id);
CREATE INDEX IF NOT EXISTS idx_memories_type ON memories(user_id, memory_type);
CREATE INDEX IF NOT EXISTS idx_memories_weight ON memories(user_id, emotional_weight DESC);

-- Conversations — Raw conversation history
CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  messages JSONB NOT NULL DEFAULT '[]',
  summary TEXT,
  emotional_arc JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conversations_user_id ON conversations(user_id, created_at DESC);

-- Emotional state — Current emotional vector
CREATE TABLE IF NOT EXISTS emotional_states (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  current_state JSONB DEFAULT '{}',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ==============================================
-- Row Level Security
-- ==============================================

ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE emotional_states ENABLE ROW LEVEL SECURITY;

-- Users can only access their own data
CREATE POLICY "Users can view own settings"
  ON user_settings FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own settings"
  ON user_settings FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own settings"
  ON user_settings FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can view own identity"
  ON identities FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own identity"
  ON identities FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own identity"
  ON identities FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can view own memories"
  ON memories FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own memories"
  ON memories FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can view own conversations"
  ON conversations FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own conversations"
  ON conversations FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own conversations"
  ON conversations FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can view own emotional state"
  ON emotional_states FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own emotional state"
  ON emotional_states FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own emotional state"
  ON emotional_states FOR UPDATE USING (auth.uid() = user_id);
