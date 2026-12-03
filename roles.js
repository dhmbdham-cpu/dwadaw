const cfg = require('./tokens');
const store = require('./store');

let coownerRoleId = cfg.roles.coowner;

function managedIds() {
  return [
    cfg.roles.owner,
    coownerRoleId,
    cfg.roles.vice,
    cfg.roles.admin,
    cfg.roles.serverOwner,
    cfg.roles.trusted,
    cfg.roles.verified
  ].filter(Boolean);
}

function staffIds() {
  return [cfg.roles.owner, coownerRoleId, cfg.roles.vice, cfg.roles.admin].filter(Boolean);
}

async function ensureCoownerRole(guild) {
  if (coownerRoleId && guild.roles.cache.has(coownerRoleId)) return coownerRoleId;
  let role = guild.roles.cache.find(r => r.name === 'مالك');
  if (!role) {
    role = await guild.roles.create({
      name: 'مالك',
      color: 0xb91c1c,
      reason: 'رتبة مالك مطابقة للموقع'
    });
    const top = guild.roles.cache.get(cfg.roles.owner);
    if (top) {
      try { await role.setPosition(Math.max(top.position - 1, 1)); } catch (e) { /* hierarchy may block */ }
    }
    console.log('أنشأت رتبة مالك: ' + role.id);
  }
  coownerRoleId = role.id;
  return role.id;
}

function getCoownerId() {
  return coownerRoleId;
}

function desiredIds(p) {
  const out = [];
  if (p.banned) return out;
  if (p.is_owner) out.push(cfg.roles.owner);
  else if (p.rank === 'owner') out.push(coownerRoleId);
  else if (p.rank === 'vice') out.push(cfg.roles.vice);
  else if (p.rank === 'admin' || p.role === 'admin') out.push(cfg.roles.admin);

  if (p.server_owner) out.push(cfg.roles.serverOwner);
  if (p.trusted) out.push(cfg.roles.trusted);
  if (p.verified) out.push(cfg.roles.verified);
  return out.filter(Boolean);
}

function levelOf(member) {
  if (!member) return 0;
  const guild = member.guild || null;
  if (guild && member.id === guild.ownerId) return 5;

  const cached = member.roles && member.roles.cache ? member.roles.cache : null;
  const list = Array.isArray(member.roles) ? member.roles : null;
  const has = r => !!r && (cached ? cached.has(r) : list ? list.includes(r) : false);

  if (has(cfg.roles.owner)) return 4;
  if (has(coownerRoleId)) return 3;
  if (has(cfg.roles.vice)) return 2;
  if (has(cfg.roles.admin)) return 1;
  return 0;
}

async function applyProfile(member, profile, guild) {
  if (!member || member.user.bot) return [];
  if (member.id === guild.ownerId) return [];

  const managed = new Set(managedIds());
  const desired = new Set(desiredIds(profile));
  const have = [...member.roles.cache.keys()].filter(r => managed.has(r));
  const add = [...desired].filter(r => !member.roles.cache.has(r));
  const rem = have.filter(r => !desired.has(r));
  if (!add.length && !rem.length) return [];

  const me = guild.members.me;
  if (!me || member.roles.highest.position >= me.roles.highest.position) {
    return ['ما قدرت أعدل ' + member.user.username + ': رتبته أعلى من رتبة البوت'];
  }

  const nameOfRole = r => (guild.roles.cache.get(r) || { name: r }).name;
  try {
    if (add.length) await member.roles.add(add, 'مزامنة الرتب مع الموقع');
    if (rem.length) await member.roles.remove(rem, 'مزامنة الرتب مع الموقع');
  } catch (e) {
    return ['خطأ في تعديل رتب ' + member.user.username + ': ' + e.message];
  }

  const parts = [];
  if (add.length) parts.push('أضفت ' + add.map(nameOfRole).join('، '));
  if (rem.length) parts.push('سحبت ' + rem.map(nameOfRole).join('، '));
  return [(profile.nickname || profile.username || member.user.username) + ': ' + parts.join(' و')];
}

async function syncAll(guild) {
  await store.loadProfiles();
  const changes = [];
  let members;
  try {
    members = await guild.members.fetch();
  } catch (e) {
    members = guild.members.cache;
  }

  for (const p of store.profiles.values()) {
    if (!p.discord_id) continue;
    let m = members.get(p.discord_id);
    if (!m) {
      m = await guild.members.fetch(p.discord_id).catch(() => null);
    }
    if (!m) continue;
    try {
      changes.push(...(await applyProfile(m, p, guild)));
    } catch (e) {
      changes.push('خطأ مع ' + (p.username || p.id) + ': ' + e.message);
    }
  }
  return changes;
}

async function stripManaged(member, guild) {
  if (!member || member.user.bot) return;
  if (member.id === guild.ownerId) return;
  const managed = new Set(managedIds());
  const rem = [...member.roles.cache.keys()].filter(r => managed.has(r));
  if (!rem.length) return;
  const me = guild.members.me;
  if (!me || member.roles.highest.position >= me.roles.highest.position) return;
  await member.roles.remove(rem, 'فك ربط الحساب').catch(() => {});
}

module.exports = {
  ensureCoownerRole,
  getCoownerId,
  desiredIds,
  levelOf,
  applyProfile,
  syncAll,
  stripManaged,
  managedIds,
  staffIds
};
