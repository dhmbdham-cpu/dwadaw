const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ChannelType, PermissionFlagsBits, AttachmentBuilder, MessageFlags
} = require('discord.js');
const cfg = require('./tokens');
const roles = require('./roles');
const logs = require('./logs');

const FOOTER = 'D7-TICKETS';

function panelEmbed() {
  const e = new EmbedBuilder()
    .setColor(cfg.colors.red)
    .setTitle('تذاكر الدعم')
    .setDescription(
      'تبي مساعدة في الموقع أو السيرفر؟ افتح تذكرة واشرح طلبك.\n\n' +
      '1. اضغط زر «افتح تذكرة» تحت.\n' +
      '2. اكتب المشكلة أو الطلب بالتفصيل.\n' +
      '3. لا تفتح أكثر من تذكرة، التذاكر الزايدة تنقفل.'
    )
    .addFields(
      { name: 'الموقع', value: cfg.siteUrl, inline: true },
      { name: 'الاستجابة', value: 'غالبًا خلال ساعات', inline: true }
    )
    .setFooter({ text: FOOTER });
  return e;
}

function panelRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket:open')
      .setLabel('افتح تذكرة')
      .setStyle(ButtonStyle.Primary)
  );
}

function ticketRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket:claim').setLabel('استلام').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('ticket:close').setLabel('اغلاق').setStyle(ButtonStyle.Danger)
  );
}

function isTicket(channel) {
  return !!channel && !!channel.topic && channel.topic.startsWith('ticket:');
}

function openerOf(channel) {
  const parts = (channel && channel.topic ? channel.topic : '').split(':');
  return parts[1] || null;
}

function sanitize(name) {
  return String(name || 'عضو').replace(/[^\p{L}\p{N}\-_]/gu, '-').slice(0, 80) || 'عضو';
}

async function ensurePanel(guild) {
  const ch = guild.channels.cache.get(cfg.channels.ticketPanel)
    || await guild.channels.fetch(cfg.channels.ticketPanel).catch(() => null);
  if (!ch) {
    console.error('روم فتح تذكرة مو موجود: ' + cfg.channels.ticketPanel);
    return;
  }
  try {
    const msgs = await ch.messages.fetch({ limit: 30 });
    const has = msgs.some(m => m.author.id === guild.client.user.id && m.embeds.some(e => (e.footer && e.footer.text) === FOOTER));
    if (!has) {
      await ch.send({ embeds: [panelEmbed()], components: [panelRow()] });
      console.log('نزلت لوحة التذاكر في ' + ch.name);
    }
  } catch (e) {
    console.error('ما قدرت أتحقق من لوحة التذاكر: ' + e.message);
  }
}

async function findOpenTicket(guild, userId) {
  let chans = guild.channels.cache;
  const found = chans.find(c => isTicket(c) && openerOf(c) === userId);
  if (found) return found;
  if (!chans.some(c => isTicket(c))) {
    try {
      const all = await guild.channels.fetch();
      return all.find(c => isTicket(c) && openerOf(c) === userId) || null;
    } catch (e) {
      return null;
    }
  }
  return null;
}

async function openTicket(interaction) {
  const guild = interaction.guild;
  const existing = await findOpenTicket(guild, interaction.user.id);
  if (existing) {
    await interaction.reply({ content: 'عندك تذكرة مفتوحة: ' + existing.toString(), flags: MessageFlags.Ephemeral });
    return;
  }

  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: interaction.user.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles
      ]
    }
  ];
  for (const rid of roles.staffIds()) {
    overwrites.push({
      id: rid,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.ManageMessages
      ]
    });
  }

  const ch = await guild.channels.create({
    name: 'تذكرة-' + sanitize(interaction.user.username),
    type: ChannelType.GuildText,
    parent: interaction.channel.parentId || null,
    topic: 'ticket:' + interaction.user.id + ':-',
    permissionOverwrites: overwrites,
    reason: 'تذكرة جديدة من ' + interaction.user.tag
  });

  const e = new EmbedBuilder()
    .setColor(cfg.colors.red)
    .setTitle('تذكرة جديدة')
    .setDescription(
      interaction.user.toString() + ' حياك، اكتب طلبك بالتفصيل.\n' +
      'لو الموضوع له علاقة بالموقع اذكر اسم حسابك هناك.\n\n' +
      'الإدارة بتوصلك بأقرب وقت.'
    )
    .setFooter({ text: FOOTER })
    .setTimestamp();

  await ch.send({ content: interaction.user.toString(), embeds: [e], components: [ticketRow()] });
  await interaction.reply({ content: 'فتحت تذكريك: ' + ch.toString(), flags: MessageFlags.Ephemeral });

  await logs.discordLog(guild, 'تذكرة جديدة', ch.toString() + ' من ' + interaction.user.tag, [], cfg.colors.green);
}

async function claimTicket(interaction) {
  const ch = interaction.channel;
  if (!isTicket(ch)) {
    await interaction.reply({ content: 'هذا مو روم تذكرة.', flags: MessageFlags.Ephemeral });
    return;
  }
  if (roles.levelOf(interaction.member) < 1) {
    await interaction.reply({ content: 'ما عندك صلاحية.', flags: MessageFlags.Ephemeral });
    return;
  }
  const opener = openerOf(ch);
  try { await ch.setTopic('ticket:' + opener + ':' + interaction.user.id); } catch (e) { /* ignore */ }
  await ch.send({ content: interaction.user.toString() + ' استلم تذكرتك. ارسل وش تحتاج.' });
  await interaction.reply({ content: 'تم الاستلام.', flags: MessageFlags.Ephemeral });
  await logs.discordLog(interaction.guild, 'استلام تذكرة', ch.toString() + ' استلمها ' + interaction.user.tag, [], cfg.colors.gray);
}

function transcriptFile(messages, channel) {
  const lines = messages
    .sort((a, b) => a.createdTimestamp - b.createdTimestamp)
    .map(m => {
      const time = new Date(m.createdTimestamp).toISOString().slice(0, 16).replace('T', ' ');
      const body = (m.content || '').replace(/\n/g, ' ');
      const files = m.attachments.size ? ' [ملفات: ' + [...m.attachments.values()].map(a => a.url).join(' , ') + ']' : '';
      return '[' + time + '] ' + (m.author ? m.author.tag : '?') + ': ' + body + files;
    });
  const text = 'تذكرة ' + (channel.name || '') + '\n\n' + lines.join('\n');
  return new AttachmentBuilder(Buffer.from(text, 'utf8'), { name: 'transcript-' + channel.id + '.txt' });
}

async function closeTicket(interaction) {
  const ch = interaction.channel;
  if (!isTicket(ch)) {
    await interaction.reply({ content: 'هذا مو روم تذكرة.', flags: MessageFlags.Ephemeral });
    return;
  }
  const opener = openerOf(ch);
  const level = roles.levelOf(interaction.member);
  if (interaction.user.id !== opener && level < 1) {
    await interaction.reply({ content: 'ما عندك صلاحية تقفل التذكرة.', flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.reply({ content: 'جاري اغلاق التذكرة وحفظ السجل...' });

  let attach = null;
  try {
    const msgs = await ch.messages.fetch({ limit: 500 });
    attach = transcriptFile([...msgs.values()], ch);
  } catch (e) {
    console.error('ما قدرت أجهز السجل: ' + e.message);
  }

  const e = new EmbedBuilder()
    .setColor(cfg.colors.red)
    .setTitle('اغلقت تذكرة')
    .setDescription(ch.toString() + '\nفتحها: <@' + opener + '>\nاقفلها: ' + interaction.user.tag)
    .setTimestamp();

  try {
    const logCh = interaction.guild.channels.cache.get(cfg.channels.discordLogs);
    if (logCh) {
      const payload = { embeds: [e] };
      if (attach) payload.files = [attach];
      await logCh.send(payload);
    }
  } catch (err) {
    console.error('ما قدرت أرسل سجل التذكرة: ' + err.message);
  }

  setTimeout(() => {
    ch.delete('اقفال تذكرة').catch(() => {});
  }, 1500);
}

async function addToTicket(interaction, member) {
  const ch = interaction.channel;
  if (!isTicket(ch)) {
    await interaction.reply({ content: 'هذا مو روم تذكرة.', flags: MessageFlags.Ephemeral });
    return { error: 'مو تذكرة' };
  }
  const opener = openerOf(ch);
  const level = roles.levelOf(interaction.member);
  if (interaction.user.id !== opener && level < 1) {
    await interaction.reply({ content: 'ما عندك صلاحية.', flags: MessageFlags.Ephemeral });
    return { error: 'بدون صلاحية' };
  }
  await ch.permissionOverwrites.edit(member.id, {
    ViewChannel: true,
    SendMessages: true,
    ReadMessageHistory: true,
    AttachFiles: true
  }, { reason: 'إضافة عضو للتذكرة' });
  await interaction.reply({ content: 'أضفت ' + member.toString() + ' للتذكرة.', flags: MessageFlags.Ephemeral });
  return { log: 'أضاف ' + member.user.tag + ' لتذكرة ' + ch.name };
}

async function removeFromTicket(interaction, member) {
  const ch = interaction.channel;
  if (!isTicket(ch)) {
    await interaction.reply({ content: 'هذا مو روم تذكرة.', flags: MessageFlags.Ephemeral });
    return { error: 'مو تذكرة' };
  }
  const opener = openerOf(ch);
  const level = roles.levelOf(interaction.member);
  if (interaction.user.id !== opener && level < 1) {
    await interaction.reply({ content: 'ما عندك صلاحية.', flags: MessageFlags.Ephemeral });
    return { error: 'بدون صلاحية' };
  }
  await ch.permissionOverwrites.delete(member.id).catch(() => {});
  await interaction.reply({ content: 'سحبت ' + member.toString() + ' من التذكرة.', flags: MessageFlags.Ephemeral });
  return { log: 'سحب ' + member.user.tag + ' من تذكرة ' + ch.name };
}

async function handleButton(interaction) {
  const [scope, action] = interaction.customId.split(':');
  if (scope !== 'ticket') return false;
  if (action === 'open') { await openTicket(interaction); return true; }
  if (action === 'claim') { await claimTicket(interaction); return true; }
  if (action === 'close') { await closeTicket(interaction); return true; }
  return false;
}

async function postPanel(interaction) {
  if (roles.levelOf(interaction.member) < 1) {
    await interaction.reply({ content: 'ما عندك صلاحية.', flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.channel.send({ embeds: [panelEmbed()], components: [panelRow()] });
  await interaction.reply({ content: 'نزلت اللوحة هنا.', flags: MessageFlags.Ephemeral });
}

module.exports = {
  ensurePanel,
  handleButton,
  postPanel,
  openTicket,
  claimTicket,
  closeTicket,
  addToTicket,
  removeFromTicket,
  isTicket
};
