const { EmbedBuilder } = require('discord.js');
const cfg = require('./tokens');
const store = require('./store');

const RANK = { user: 'عضو', admin: 'أدمن', vice: 'نائب المالك', owner: 'مالك' };
const KIND = { sell: 'للبيع', trade: 'بدل', both: 'بيع أو بدل' };
const REASON = { scam: 'نصب', harass: 'إساءة', fake: 'حساب مزيف', other: 'أخرى' };
const RSTAT = { open: 'مفتوح', reviewing: 'قيد المراجعة', resolved: 'تم الحل', rejected: 'مرفوض' };

function money(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString('en-US') : String(v || '');
}

function person(id) {
  return id ? store.nameOf(id) : 'مستخدم';
}

function base(title, color, desc) {
  const e = new EmbedBuilder().setColor(color).setTitle(title).setTimestamp();
  if (desc) e.setDescription(desc);
  return e;
}

async function sendTo(guild, channelId, embed) {
  if (!channelId) return;
  try {
    const ch = guild.channels.cache.get(channelId) || (await guild.channels.fetch(channelId));
    if (ch) await ch.send({ embeds: [embed] });
  } catch (e) {
    console.error('ما قدرت أرسل لوق: ' + e.message);
  }
}

function discordLog(guild, title, desc, fields, color) {
  const e = base(title, color || cfg.colors.gray, desc);
  if (fields && fields.length) e.addFields(fields.slice(0, 24));
  return sendTo(guild, cfg.channels.discordLogs, e);
}

function siteLog(guild, embed) {
  return sendTo(guild, cfg.channels.siteLogs, embed);
}

function diffProfile(o, n) {
  const lines = [];
  if (o.rank !== n.rank) {
    lines.push('الرتبة: ' + (RANK[o.rank] || 'عضو') + ' إلى ' + (RANK[n.rank] || 'عضو'));
  } else if (o.role !== n.role) {
    lines.push('الصلاحية: ' + (n.role === 'admin' ? 'أدمن' : 'عادي'));
  }
  if (o.is_owner !== n.is_owner) lines.push('مالك الموقع: ' + (n.is_owner ? 'نعم' : 'لا'));
  if (o.verified !== n.verified) lines.push('موثق: ' + (n.verified ? 'نعم' : 'لا'));
  if (o.trusted !== n.trusted) lines.push('بائع معتمد: ' + (n.trusted ? 'نعم' : 'لا'));
  if (o.server_owner !== n.server_owner) lines.push('موثق مالك سيرفر: ' + (n.server_owner ? 'نعم' : 'لا'));
  if (o.banned !== n.banned) {
    lines.push('حظر الحساب: ' + (n.banned ? 'نعم' + (n.ban_reason ? ' (' + n.ban_reason + ')' : '') : 'لا'));
  }
  if (o.discord_id !== n.discord_id) lines.push(n.discord_id ? 'ربط حساب ديسكورد' : 'فك ربط ديسكورد');
  return lines;
}

function diffAd(o, n) {
  const lines = [];
  if (o.status !== n.status) {
    const st = { active: 'معروض', sold: 'مباع', hidden: 'مخفي' };
    lines.push('الحالة: ' + (st[n.status] || n.status));
  }
  if (o.title !== n.title) lines.push('العنوان: ' + n.title);
  if (o.price !== n.price) lines.push('السعر: ' + (n.price == null ? 'بدون' : money(n.price)));
  if (o.car !== n.car) lines.push('السيارة: ' + (n.car || 'بدون'));
  if (o.kind !== n.kind) lines.push('النوع: ' + (KIND[n.kind] || n.kind));
  return lines;
}

// يرجع null إذا الحدث ما يستاهل ينشر
function formatSiteEvent(ev) {
  const n = ev.new_row || {};
  const o = ev.old_row || {};
  const t = ev.table_name;

  if (t === 'profiles') {
    if (ev.action === 'INSERT') {
      const e = base('حساب جديد بالموقع', cfg.colors.green, n.nickname || n.username || '');
      if (ev.actor && ev.actor !== n.id) {
        e.addFields({ name: 'بواسطة', value: person(ev.actor), inline: true });
      }
      return e;
    }
    if (ev.action === 'DELETE') {
      return base('حذف حساب من الموقع', cfg.colors.red, o.nickname || o.username || '');
    }
    const lines = diffProfile(o, n);
    if (!lines.length) return null;
    const e = base('تعديل حساب: ' + (n.nickname || n.username || ''), cfg.colors.amber, lines.join('\n'));
    if (ev.actor && ev.actor !== n.id) {
      e.addFields({ name: 'بواسطة', value: person(ev.actor), inline: true });
    }
    return e;
  }

  if (t === 'ads') {
    if (ev.action === 'INSERT') {
      const e = base('إعلان جديد بالموقع', cfg.colors.green, '**' + (n.title || '') + '**');
      e.addFields(
        { name: 'النوع', value: KIND[n.kind] || 'للبيع', inline: true },
        { name: 'السيارة', value: n.car || 'بدون', inline: true },
        { name: 'السعر', value: n.price == null ? 'بدون' : money(n.price), inline: true },
        { name: 'الناشر', value: person(n.user_id), inline: true }
      );
      return e;
    }
    if (ev.action === 'DELETE') {
      return base('حذف إعلان', cfg.colors.red, '**' + (o.title || '') + '** للسائل: ' + person(o.user_id));
    }
    const lines = diffAd(o, n);
    if (!lines.length) return null;
    const e = base('تعديل إعلان: ' + (n.title || ''), cfg.colors.amber, lines.join('\n'));
    e.addFields({ name: 'صاحب الإعلان', value: person(n.user_id), inline: true });
    return e;
  }

  if (t === 'reports') {
    if (ev.action === 'INSERT') {
      return base(
        'بلاغ جديد',
        cfg.colors.amber,
        '**' + person(n.reporter_id) + '** بلّغ عن **' + person(n.reported_id) + '**\nالسبب: ' + (REASON[n.reason] || n.reason) + '\n' + (n.details || '').slice(0, 500)
      );
    }
    if (ev.action === 'UPDATE' && o.status !== n.status) {
      return base('تحديث بلاغ', cfg.colors.gray, 'الحالة: ' + (RSTAT[n.status] || n.status) + (n.admin_note ? '\nملاحظة: ' + n.admin_note : ''));
    }
    return null;
  }

  if (t === 'verified_servers') {
    if (ev.action === 'INSERT') {
      const e = base('سيرفر موثق جديد', cfg.colors.green, '**' + (n.name || '') + '**');
      e.addFields(
        { name: 'الكود', value: n.code || '', inline: true },
        { name: 'المالك', value: person(n.owner), inline: true }
      );
      return e;
    }
    if (ev.action === 'DELETE') {
      return base('حذف سيرفر موثق', cfg.colors.red, '**' + (o.name || '') + '**');
    }
    if (o.active !== n.active) {
      return base('تعديل سيرفر موثق', cfg.colors.amber, '**' + (n.name || '') + '**\n' + (n.active ? 'رجع للعرض' : 'انخفى من الركن'));
    }
    return null;
  }

  if (t === 'banned_ips') {
    if (ev.action === 'INSERT') {
      return base('حظر IP', cfg.colors.red, '**' + (n.ip || '') + '**\nالسبب: ' + (n.reason || 'بدون'));
    }
    return base('رفع حظر IP', cfg.colors.green, '**' + (o.ip || '') + '**');
  }

  if (t === 'garage') {
    if (ev.action === 'INSERT') {
      return base('أضاف سيارة للكراج', cfg.colors.gray, '**' + person(n.user_id) + '**: ' + (n.vehicle || ''));
    }
    return base('حذف سيارة من الكراج', cfg.colors.gray, '**' + person(o.user_id) + '**: ' + (o.vehicle || ''));
  }

  if (t === 'wants') {
    if (ev.action === 'INSERT') {
      return base('أضاف سيارة مطلوبة', cfg.colors.gray, '**' + person(n.user_id) + '**: ' + (n.vehicle || ''));
    }
    return base('حذف سيارة مطلوبة', cfg.colors.gray, '**' + person(o.user_id) + '**: ' + (o.vehicle || ''));
  }

  if (t === 'site_updates') {
    if (ev.action === 'INSERT') {
      return base('نشر تحديث بالموقع v' + (n.version || ''), cfg.colors.green, n.title || '');
    }
    if (ev.action === 'DELETE') {
      return base('حذف تحديث من الموقع', cfg.colors.red, 'v' + (o.version || '') + ' ' + (o.title || ''));
    }
    if (o.published !== n.published) {
      return base('تعديل نشر تحديث', cfg.colors.amber, 'v' + (n.version || '') + ' ' + (n.published ? 'منشور' : 'مخفي'));
    }
    return null;
  }

  return null;
}

module.exports = { discordLog, siteLog, formatSiteEvent, base, person, money };
