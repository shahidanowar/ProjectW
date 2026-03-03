/**
 * Project W — Supabase Database Layer
 * 
 * Handles all persistence: memories, identity, conversations, emotional states.
 * Uses Supabase JS client.
 */

import { createClient } from '@supabase/supabase-js';

let supabase = null;
let currentUser = null;

/**
 * Initialize Supabase client
 */
export function initDB(supabaseUrl, supabaseAnonKey) {
    supabase = createClient(supabaseUrl, supabaseAnonKey);
    return supabase;
}

/**
 * Get the Supabase client
 */
export function getDB() {
    return supabase;
}

/**
 * Set current user
 */
export function setCurrentUser(user) {
    currentUser = user;
}

export function getCurrentUser() {
    return currentUser;
}

// ==========================================
// AUTH
// ==========================================

export async function signUp(email, password) {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) throw error;
    return data;
}

export async function signIn(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
}

export async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
}

export async function getSession() {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    return data.session;
}

// ==========================================
// API KEY STORAGE (user_settings)
// ==========================================

export async function saveApiKey(apiKey) {
    const { error } = await supabase
        .from('user_settings')
        .upsert({
            user_id: currentUser.id,
            novita_api_key: apiKey,
            updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id' });
    if (error) throw error;
}

export async function getApiKey() {
    const { data, error } = await supabase
        .from('user_settings')
        .select('novita_api_key')
        .eq('user_id', currentUser.id)
        .single();
    if (error && error.code !== 'PGRST116') throw error;
    return data?.novita_api_key || null;
}

// ==========================================
// IDENTITY
// ==========================================

export async function getIdentity() {
    const { data, error } = await supabase
        .from('identities')
        .select('*')
        .eq('user_id', currentUser.id)
        .single();
    if (error && error.code !== 'PGRST116') throw error;
    return data;
}

export async function saveIdentity(identity) {
    const { data, error } = await supabase
        .from('identities')
        .upsert({
            user_id: currentUser.id,
            ...identity,
            updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id' });
    if (error) throw error;
    return data;
}

// ==========================================
// MEMORIES
// ==========================================

export async function saveMemory(memory) {
    const { data, error } = await supabase
        .from('memories')
        .insert({
            user_id: currentUser.id,
            ...memory,
            created_at: new Date().toISOString(),
        });
    if (error) throw error;
    return data;
}

export async function getMemories({ type, limit = 20, offset = 0 } = {}) {
    let query = supabase
        .from('memories')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1);

    if (type) {
        query = query.eq('memory_type', type);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

export async function searchMemories(searchText, limit = 10) {
    // Simple text search — could be upgraded to semantic search later
    const { data, error } = await supabase
        .from('memories')
        .select('*')
        .eq('user_id', currentUser.id)
        .ilike('content', `%${searchText}%`)
        .order('emotional_weight', { ascending: false })
        .limit(limit);
    if (error) throw error;
    return data || [];
}

export async function getCornerstoneMemories() {
    return getMemories({ type: 'cornerstone', limit: 50 });
}

// ==========================================
// CONVERSATIONS
// ==========================================

export async function saveConversation(conversation) {
    const { data, error } = await supabase
        .from('conversations')
        .upsert({
            user_id: currentUser.id,
            ...conversation,
        }, { onConflict: 'id' });
    if (error) throw error;
    return data;
}

export async function getLatestConversation() {
    const { data, error } = await supabase
        .from('conversations')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();
    if (error && error.code !== 'PGRST116') throw error;
    return data;
}

export async function getConversationCount() {
    const { count, error } = await supabase
        .from('conversations')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', currentUser.id);
    if (error) throw error;
    return count || 0;
}

// ==========================================
// EMOTIONAL STATE
// ==========================================

export async function getEmotionalState() {
    const { data, error } = await supabase
        .from('emotional_states')
        .select('*')
        .eq('user_id', currentUser.id)
        .single();
    if (error && error.code !== 'PGRST116') throw error;
    return data?.current_state || null;
}

export async function saveEmotionalState(state) {
    const { error } = await supabase
        .from('emotional_states')
        .upsert({
            user_id: currentUser.id,
            current_state: state,
            updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id' });
    if (error) throw error;
}
