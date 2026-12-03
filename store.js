const { createClient } = require('@supabase/supabase-js');
const cfg = require('./tokens');

const sb = createClient(cfg.supabaseUrl, cfg.supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});

const profiles = new Map();
let byDiscord = new Map();

const FIELDS = 'id,username,nickname,discord_id,rank,role,is_owner,verified,trusted,server_owner,banned,created_at';

async function loadProfiles() {
  const { data, error } = await sb.from('profiles').select(FIELDS).limit(10000);
  if (error) throw new Error('فشل تحميل الحسابات: ' + error.message);
  profiles.clear();
  byDiscord = new Map();
  for (const p of data || []) {
    profiles.set(p.id, p);
    if (p.discord_id) byDiscord.set(p.discord_id, p);
  }
}

function getById(id) {
  return profiles.get(id) || null;
}

function getByDiscord(discordId) {
  return byDiscord.get(String(discordId)) || null;
}

function nameOf(id) {
  const p = profiles.get(id);
  if (!p) return 'مستخدم';
  return p.nickname || p.username || 'مستخدم';
}

module.exports = { sb, loadProfiles, getById, getByDiscord, nameOf, profiles };
