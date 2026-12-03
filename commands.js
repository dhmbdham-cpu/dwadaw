const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const cfg = require('./tokens');
const store = require('./store');
const roles = require('./roles');
const tickets = require('./tickets');
const logs = require('./logs');

const FIELDS = 'id,username,nickname,discord_id,rank,role,is_owner,verified,trusted,server_owner,banned,created_at';
const RANK_AR = { user: 'بدون رتبة إدارية', admin: 'أدمن', vice: 'نائب المالك', owner: 'مالك' };
const BADGES = [
  ['verified', 'موثق'],
  ['trusted', 'بائع معتمد'],
  ['server_owner', 'موثق مالك سيرفر']
];

function ok(i, content) {
  return i.reply({ content, flags: MessageFlags.Ephemeral });
}

function summary(p) {
  const badges = BADGES.filter(b => p[b[0]]).map(b => b[1]);
  return (
    'الحساب: ' + (p.nickname || p.username) + '\n' +
    'الرتبة: ' + (p.is_owner ? 'المالك' : RANK_AR[p.rank] || 'عضو') + '\n' +
    'الشارات: ' + (badges.length ? badges.join('، ') : 'بدون')
  );
}

async function refresh() {
  await store.loadProfiles();
}

async function targetMember(interaction) {
  const user = interaction.options.getUser('العضو');
  if (!user) return null;
  return interaction.guild.members.fetch(user.id).catch(() => null);
}

function canAct(interaction, target) {
  const actor = interaction.member;
  if (!target) return { ok: false, why: 'العضو مو بالسيرفر' };
  if (target.id === interaction.user.id) return { ok: false, why: 'ما تقدر تعدل نفسك' };
  if (target.id === interaction.guild.ownerId) return { ok: false, why: 'ما ينفع تعدل مالك السيرفر' };
  const al = roles.levelOf(actor);
  const tl = roles.levelOf(target);
  if (al === 5) return { ok: true, al, tl };
  if (tl >= al) return { ok: false, why: 'رتبته مساوية لك أو أعلى' };
  return { ok: true, al, tl };
}

async function changeProfile(interaction, p, patch, message) {
  const { error } = await store.sb.from('profiles').update(patch).eq('id', p.id);
  if (error) {
    await ok(interaction, 'ما قدرت أحدث الموقع: ' + error.message);
    return null;
  }
  await refresh();
  return store.getById(p.id) || null;
}

// ------------------------------------------------
// تعريف الأوامر
// ------------------------------------------------
const commands = [];
const handlers = {};

function def(builder, fn) {
  commands.push(builder);
  handlers[builder.name] = fn;
}

def(
  new SlashCommandBuilder()
    .setName('ربط')
    .setDescription('اربط حسابك بحسابك في موقع D7 King')
    .addStringOption(o => o.setName('الاسم').setDescription('اسم المستخدم في الموقع').setRequired(true).setMaxLength(24)),
  async i => {
    const uname = i.options.getString('الاسم').trim();
    const mine = store.getByDiscord(i.user.id);
    const { data, error } = await store.sb.from('profiles').select(FIELDS).ilike('username', uname).maybeSingle();
    if (error) return ok(i, 'مشكلة في القراءة: ' + error.message);
    if (!data) return ok(i, 'ما لقيت حساب بهذا الاسم في الموقع.');
    if (data.discord_id && data.discord_id !== i.user.id) return ok(i, 'هذا الحساب مربوط بحساب ديسكورد ثاني. كلم الإدارة.');
    if (mine && mine.id !== data.id) return ok(i, 'ديسكوردك مربوط بالموقع باسم ' + mine.username + '. افك الربط أول بأمر /فك.');

    const { error: upErr } = await store.sb.from('profiles').update({ discord_id: i.user.id }).eq('id', data.id);
    if (upErr) return ok(i, 'ما قدرت أتم الربط: ' + upErr.message);

    await refresh();
    const p = store.getById(data.id);
    await roles.applyProfile(i.member, p, i.guild);
    await ok(i, 'تم الربط.\n' + summary(p));
    return { log: i.user.tag + ' ربط حسابه بالموقع: ' + p.username };
  }
);

def(
  new SlashCommandBuilder().setName('فك').setDescription('فك ربط حسابك عن الموقع'),
  async i => {
    const mine = store.getByDiscord(i.user.id);
    if (!mine) return ok(i, 'حسابك مو مربوط أصلاً.');
    const { error } = await store.sb.from('profiles').update({ discord_id: null }).eq('id', mine.id);
    if (error) return ok(i, 'ما قدرت أفك الربط: ' + error.message);
    await refresh();
    await roles.stripManaged(i.member, i.guild);
    await ok(i, 'فكيت ربط حسابك (' + mine.username + ').');
    return { log: i.user.tag + ' فك ربط حسابه: ' + mine.username };
  }
);

def(
  new SlashCommandBuilder().setName('ملفي').setDescription('يعرض حسابك المرتبط بالموقع'),
  async i => {
    const p = store.getByDiscord(i.user.id);
    if (!p) return ok(i, 'ما ربطت حسابك بعد. استخدم /ربط واكتب اسمك بالموقع.');
    const e = new EmbedBuilder()
      .setColor(cfg.colors.red)
      .setTitle('ملفي في ' + cfg.brand)
      .setDescription(summary(p))
      .addFields({ name: 'البروفايل', value: cfg.siteUrl + '/profile.html?u=' + p.id })
      .setTimestamp();
    await i.reply({ embeds: [e], flags: MessageFlags.Ephemeral });
  }
);

def(
  new SlashCommandBuilder().setName('مساعدة').setDescription('قائمة الأوامر'),
  async i => {
    const e = new EmbedBuilder()
      .setColor(cfg.colors.red)
      .setTitle('أوامر ' + cfg.brand)
      .setDescription(
        '**للأعضاء**\n' +
        '/ربط اسم الموقع\n' +
        '/فك\n' +
        '/ملفي\n' +
        '/تذكرة تفتح تذكرة دعم\n\n' +
        '**للإدارة**\n' +
        '/رتبة عضو مالك أو نائب المالك أو أدمن أو بدون\n' +
        '/توثيق /بائع /سيرفر\n' +
        '/تنبيه /كتم /حظر /مسح\n' +
        '/تذكرة تنزل لوحة التذاكر\n' +
        '/استلام /اغلاق /اضف /ازالة\n' +
        '/تحديث يزامن الرتب من الموقع'
      )
      .setFooter({ text: cfg.siteUrl });
    await i.reply({ embeds: [e], flags: MessageFlags.Ephemeral });
  }
);

def(
  new SlashCommandBuilder()
    .setName('رتبة')
    .setDescription('تغيير رتبة عضو بالموقع والديسكورد')
    .addUserOption(o => o.setName('العضو').setDescription('العضو المطلوب').setRequired(true))
    .addStringOption(o =>
      o.setName('الرتبة')
        .setDescription('الرتبة الجديدة')
        .setRequired(true)
        .addChoices(
          { name: 'مالك', value: 'owner' },
          { name: 'نائب المالك', value: 'vice' },
          { name: 'أدمن', value: 'admin' },
          { name: 'بدون رتبة إدارية', value: 'user' }
        )
    ),
  async i => {
    if (roles.levelOf(i.member) < 1) return ok(i, 'ما عندك صلاحية.');
    const target = await targetMember(i);
    const chk = canAct(i, target);
    if (!chk.ok) return ok(i, chk.why);

    const p = store.getByDiscord(target.id);
    if (!p) return ok(i, 'العضو ما ربط حسابه بالموقع، خله يستخدم /ربط أول.');
    if (p.is_owner) return ok(i, 'هذا حساب مالك الموقع، ما يتعدل من البوت.');

    const key = i.options.getString('الرتبة');
    if ((key === 'owner' || key === 'vice') && chk.al < 4) return ok(i, 'هذي الرتبة يعطيها المالك فقط.');
    if ((key === 'admin' || key === 'user') && chk.al < 2) return ok(i, 'تحتاج رتبة نائب المالك أو أعلى.');

    const patch = key === 'user'
      ? { rank: 'user', role: 'user' }
      : { rank: key, role: 'admin' };

    const updated = await changeProfile(i, p, patch);
    if (!updated) return;
    await roles.applyProfile(target, updated, i.guild);
    await ok(i, 'تم. رتبة ' + updated.username + ' صارت ' + RANK_AR[updated.rank] + '.');
    return { log: i.user.tag + ' أعطى ' + updated.username + ' رتبة ' + RANK_AR[updated.rank] };
  }
);

async function badgeCommand(name, field, label, extra) {
  def(
    new SlashCommandBuilder()
      .setName(name)
      .setDescription('تشغيل أو إيقاف شارة ' + label + ' للعضو')
      .addUserOption(o => o.setName('العضو').setDescription('العضو المطلوب').setRequired(true)),
    async i => {
      if (roles.levelOf(i.member) < 1) return ok(i, 'ما عندك صلاحية.');
      const target = await targetMember(i);
      const chk = canAct(i, target);
      if (!chk.ok) return ok(i, chk.why);
      const p = store.getByDiscord(target.id);
      if (!p) return ok(i, 'العضو ما ربط حسابه بالموقع، خله يستخدم /ربط أول.');
      if (p.is_owner) return ok(i, 'هذا حساب مالك الموقع، ما يتعدل من البوت.');

      const next = !p[field];
      const patch = { [field]: next };
      if (extra) Object.assign(patch, extra(next));

      const updated = await changeProfile(i, p, patch);
      if (!updated) return;
      await roles.applyProfile(target, updated, i.guild);
      await ok(i, 'تم. ' + label + ' لـ ' + updated.username + ': ' + (next ? 'مفعلة' : 'موقفة'));
      return { log: i.user.tag + ' ' + (next ? 'أعطى' : 'سحب') + ' شارة ' + label + ' لـ ' + updated.username };
    }
  );
}

badgeCommand('توثيق', 'verified', 'موثق', v => ({ verified_at: v ? new Date().toISOString() : null }));
badgeCommand('بائع', 'trusted', 'بائع معتمد');
badgeCommand('سيرفر', 'server_owner', 'موثق مالك سيرفر');

def(
  new SlashCommandBuilder()
    .setName('تنبيه')
    .setDescription('توجيه تنبيه لعضو')
    .addUserOption(o => o.setName('العضو').setDescription('العضو').setRequired(true))
    .addStringOption(o => o.setName('السبب').setDescription('سبب التنبيه').setRequired(true).setMaxLength(500)),
  async i => {
    if (roles.levelOf(i.member) < 1) return ok(i, 'ما عندك صلاحية.');
    const target = await targetMember(i);
    const chk = canAct(i, target);
    if (!chk.ok) return ok(i, chk.why);
    const reason = i.options.getString('السبب');
    await target.send({
      embeds: [
        new EmbedBuilder()
          .setColor(cfg.colors.amber)
          .setTitle('تنبيه من إدارة ' + cfg.brand)
          .setDescription(reason)
          .setTimestamp()
      ]
    }).catch(() => {});
    await ok(i, 'أرسلت تنبيه لـ ' + target.user.tag + '.');
    return { log: i.user.tag + ' نبّه ' + target.user.tag + ': ' + reason };
  }
);

def(
  new SlashCommandBuilder()
    .setName('كتم')
    .setDescription('كتم عضو لمدة محددة')
    .addUserOption(o => o.setName('العضو').setDescription('العضو').setRequired(true))
    .addIntegerOption(o =>
      o.setName('الدقائق')
        .setDescription('مدة الكتم بالدقائق')
        .setRequired(true)
        .addChoices(
          { name: '5 دقايق', value: 5 },
          { name: '10 دقايق', value: 10 },
          { name: '30 دقيقة', value: 30 },
          { name: 'ساعة', value: 60 },
          { name: '4 ساعات', value: 240 },
          { name: 'يوم', value: 1440 }
        )
    )
    .addStringOption(o => o.setName('السبب').setDescription('سبب الكتم').setMaxLength(500)),
  async i => {
    if (roles.levelOf(i.member) < 1) return ok(i, 'ما عندك صلاحية.');
    const target = await targetMember(i);
    const chk = canAct(i, target);
    if (!chk.ok) return ok(i, chk.why);
    const mins = i.options.getInteger('الدقائق');
    const reason = i.options.getString('السبب') || 'كتم إداري';
    try {
      await target.timeout(mins * 60 * 1000, reason);
    } catch (e) {
      return ok(i, 'ما قدرت أكتم: ' + e.message);
    }
    await ok(i, 'كتمت ' + target.user.tag + ' لمدة ' + mins + ' دقيقة.');
    return { log: i.user.tag + ' كتم ' + target.user.tag + ' ' + mins + ' دقيقة. السبب: ' + reason };
  }
);

def(
  new SlashCommandBuilder()
    .setName('حظر')
    .setDescription('حظر عضو من السيرفر')
    .addUserOption(o => o.setName('العضو').setDescription('العضو').setRequired(true))
    .addStringOption(o => o.setName('السبب').setDescription('سبب الحظر').setRequired(true).setMaxLength(500)),
  async i => {
    if (roles.levelOf(i.member) < 3) return ok(i, 'الحظر لنائب المالك أو أعلى.');
    const user = i.options.getUser('العضو');
    if (user.id === i.user.id) return ok(i, 'ما تقدر تحظر نفسك.');
    if (user.id === i.guild.ownerId) return ok(i, 'ما ينفع تحظر مالك السيرفر.');
    const target = await i.guild.members.fetch(user.id).catch(() => null);
    if (target) {
      const chk = canAct(i, target);
      if (!chk.ok) return ok(i, chk.why);
    }
    const reason = i.options.getString('السبب');
    try {
      await i.guild.members.ban(user.id, { reason });
    } catch (e) {
      return ok(i, 'ما قدرت أحظر: ' + e.message);
    }
    await ok(i, 'حظرت ' + user.tag + '.');
    return { log: i.user.tag + ' حظر ' + user.tag + '. السبب: ' + reason };
  }
);

def(
  new SlashCommandBuilder()
    .setName('مسح')
    .setDescription('مسح رسائل من الروم')
    .addIntegerOption(o => o.setName('العدد').setDescription('من 1 إلى 100').setRequired(true).setMinValue(1).setMaxValue(100)),
  async i => {
    if (roles.levelOf(i.member) < 1) return ok(i, 'ما عندك صلاحية.');
    const n = i.options.getInteger('العدد');
    try {
      const del = await i.channel.bulkDelete(n, true);
      await ok(i, 'مسحت ' + del.size + ' رسالة.');
      return { log: i.user.tag + ' مسح ' + del.size + ' رسالة في #' + i.channel.name };
    } catch (e) {
      return ok(i, 'ما قدرت أمسح: ' + e.message);
    }
  }
);

def(
  new SlashCommandBuilder().setName('تذكرة').setDescription('تنزيل لوحة التذاكر بهذا الروم'),
  async i => {
    await tickets.postPanel(i);
  }
);

def(
  new SlashCommandBuilder().setName('استلام').setDescription('استلام التذكرة الحالية'),
  async i => {
    await tickets.claimTicket(i);
  }
);

def(
  new SlashCommandBuilder().setName('اغلاق').setDescription('اغلاق التذكرة الحالية'),
  async i => {
    await tickets.closeTicket(i);
  }
);

def(
  new SlashCommandBuilder()
    .setName('اضف')
    .setDescription('إضافة عضو للتذكرة')
    .addUserOption(o => o.setName('العضو').setDescription('العضو').setRequired(true)),
  async i => {
    const m = await targetMember(i);
    if (!m) return ok(i, 'العضو مو بالسيرفر.');
    const r = await tickets.addToTicket(i, m);
    return r && r.log ? { log: i.user.tag + ' ' + r.log } : undefined;
  }
);

def(
  new SlashCommandBuilder()
    .setName('ازالة')
    .setDescription('إزالة عضو من التذكرة')
    .addUserOption(o => o.setName('العضو').setDescription('العضو').setRequired(true)),
  async i => {
    const m = await targetMember(i);
    if (!m) return ok(i, 'العضو مو بالسيرفر.');
    const r = await tickets.removeFromTicket(i, m);
    return r && r.log ? { log: i.user.tag + ' ' + r.log } : undefined;
  }
);

def(
  new SlashCommandBuilder().setName('تحديث').setDescription('مزامنة الرتب والشارات من الموقع'),
  async i => {
    if (roles.levelOf(i.member) < 1) return ok(i, 'ما عندك صلاحية.');
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const changes = await roles.syncAll(i.guild);
    const text = changes.length
      ? changes.slice(0, 15).join('\n') + (changes.length > 15 ? '\n... و' + (changes.length - 15) + ' غيرها' : '')
      : 'كل الرتب مطابقة للموقع.';
    await i.editReply(text + '\n\nعدد التعديلات: ' + changes.length);
    return { log: i.user.tag + ' شغل مزامنة الرتب، التعديلات: ' + changes.length };
  }
);

async function handle(interaction) {
  const fn = handlers[interaction.commandName];
  if (!fn) return;
  if (!interaction.guild) {
    await ok(interaction, 'الأوامر تشتغل داخل السيرفر فقط.');
    return;
  }
  const result = await fn(interaction);
  if (result && result.log) {
    await logs.discordLog(
      interaction.guild,
      'أمر /' + interaction.commandName,
      result.log,
      [{ name: 'المنفذ', value: interaction.user.tag, inline: true }],
      cfg.colors.gray
    );
  }
}

module.exports = { commands, handle, handlers };
