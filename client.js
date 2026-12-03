const { Client, GatewayIntentBits, Partials, Events, MessageFlags } = require('discord.js');
const cfg = require('./tokens');
const roles = require('./roles');
const logs = require('./logs');
const tickets = require('./tickets');
const welcome = require('./welcome');
const commands = require('./commands');
const { pollSiteEvents } = require('./sitefeed');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Message, Partials.Channel, Partials.GuildMember]
});

let guild = null;
let syncing = false;

async function resolveGuild() {
  if (cfg.guildId) return client.guilds.fetch(cfg.guildId);
  if (client.guilds.cache.size === 1) return client.guilds.cache.first();
  const ch = await client.channels.fetch(cfg.channels.welcome).catch(() => null);
  if (ch && ch.guild) return ch.guild;
  return client.guilds.cache.first() || null;
}

async function runSync(reason) {
  if (syncing || !guild) return [];
  syncing = true;
  try {
    const changes = await roles.syncAll(guild);
    if (changes.length) {
      const text = changes.slice(0, 12).join('\n') + (changes.length > 12 ? '\n... و' + (changes.length - 12) + ' غيرها' : '');
      await logs.discordLog(guild, 'مزامنة الرتب' + (reason ? ' (' + reason + ')' : ''), text, [], cfg.colors.gray);
    }
    return changes;
  } catch (e) {
    console.error('فشل المزامنة: ' + e.message);
    return [];
  } finally {
    syncing = false;
  }
}

client.once(Events.ClientReady, async c => {
  console.log('البوت شغال: ' + c.user.tag);
  try {
    guild = await resolveGuild();
    if (!guild) {
      console.error('ما لقيت السيرفر. حدد GUILD_ID في .env أو تأكد أن البوت داخل السيرفر.');
      return;
    }
    console.log('السيرفر: ' + guild.name);

    await guild.members.fetch().catch(() => {});
    await roles.ensureCoownerRole(guild);

    await guild.commands.set(commands.commands.map(x => x.toJSON()))
      .catch(e => console.error('تسجيل الأوامر: ' + e.message));

    await tickets.ensurePanel(guild);
    await runSync('بداية');

    setInterval(() => runSync('دوري'), cfg.syncSeconds * 1000);
    setInterval(() => pollSiteEvents(guild), cfg.sitePollSeconds * 1000);
    pollSiteEvents(guild);
  } catch (e) {
    console.error('خطأ في بداية التشغيل: ' + e.message);
  }
});

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      await commands.handle(interaction);
    } else if (interaction.isButton()) {
      await tickets.handleButton(interaction);
    }
  } catch (e) {
    console.error('خطأ أمر: ' + e.message);
    try {
      if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: 'صار خطأ: ' + e.message, flags: MessageFlags.Ephemeral });
      }
    } catch (err) { /* ignore */ }
  }
});

client.on(Events.GuildMemberAdd, member => {
  welcome.onJoin(member).catch(e => console.error('ترحيب: ' + e.message));
});

client.on(Events.GuildMemberRemove, member => {
  welcome.onLeave(member).catch(e => console.error('خروج: ' + e.message));
});

function text(s, n) {
  if (!s) return 'بدون نص';
  return s.length > n ? s.slice(0, n) + '...' : s;
}

client.on(Events.MessageDelete, message => {
  try {
    if (!message.guild) return;
    if (message.author && message.author.bot) return;
    if ([cfg.channels.siteLogs, cfg.channels.discordLogs].includes(message.channelId)) return;
    logs.discordLog(message.guild, 'حذف رسالة', 'في ' + message.channel.toString() + ' من ' + (message.author ? message.author.tag : 'غير معروف') + '\n' + text(message.content, 500), [], cfg.colors.red);
  } catch (e) { /* ignore */ }
});

client.on(Events.MessageUpdate, (oldMessage, newMessage) => {
  try {
    if (!newMessage.guild || !newMessage.author || newMessage.author.bot) return;
    if ([cfg.channels.siteLogs, cfg.channels.discordLogs].includes(newMessage.channelId)) return;
    if (oldMessage.partial) return;
    if (oldMessage.content === newMessage.content) return;
    logs.discordLog(
      newMessage.guild,
      'تعديل رسالة',
      'في ' + newMessage.channel.toString() + ' من ' + newMessage.author.tag,
      [
        { name: 'قبل', value: text(oldMessage.content, 400) },
        { name: 'بعد', value: text(newMessage.content, 400) }
      ],
      cfg.colors.amber
    );
  } catch (e) { /* ignore */ }
});

client.on(Events.GuildMemberUpdate, (oldMember, newMember) => {
  try {
    const nameOfRole = id => (newMember.guild.roles.cache.get(id) || { name: id }).name;
    const added = newMember.roles.cache.filter(r => !oldMember.roles.cache.has(r.id)).map(nameOfRole);
    const removed = oldMember.roles.cache.filter(r => !newMember.roles.cache.has(r.id)).map(nameOfRole);
    if (added.length || removed.length) {
      const lines = [];
      if (added.length) lines.push('أخذ: ' + added.join('، '));
      if (removed.length) lines.push('سحب: ' + removed.join('، '));
      logs.discordLog(newMember.guild, 'تعديل رتب', newMember.user.tag + '\n' + lines.join('\n'), [], cfg.colors.gray);
    }
    if (oldMember.communicationDisabledUntilTimestamp !== newMember.communicationDisabledUntilTimestamp) {
      const until = newMember.communicationDisabledUntilTimestamp;
      logs.discordLog(newMember.guild, until ? 'كتم عضو' : 'فك كتم', newMember.user.tag + (until ? '\nلين ' + new Date(until).toISOString().slice(0, 16).replace('T', ' ') : ''), [], cfg.colors.amber);
    }
    if (oldMember.nickname !== newMember.nickname) {
      logs.discordLog(newMember.guild, 'تغيير اسم', newMember.user.tag + ': ' + (newMember.nickname || 'بدون اسم مستعار'), [], cfg.colors.gray);
    }
  } catch (e) { /* ignore */ }
});

client.on(Events.GuildBanAdd, ban => {
  logs.discordLog(ban.guild, 'حظر عضو', ban.user.tag + (ban.reason ? '\nالسبب: ' + ban.reason : ''), [], cfg.colors.red);
});

client.on(Events.GuildBanRemove, ban => {
  logs.discordLog(ban.guild, 'فك حظر', ban.user.tag, [], cfg.colors.green);
});

client.on(Events.ChannelCreate, ch => {
  if (!ch.guild) return;
  logs.discordLog(ch.guild, 'روم جديد', ch.name + ' (' + ch.type + ')', [], cfg.colors.green);
});

client.on(Events.ChannelDelete, ch => {
  if (!ch.guild) return;
  logs.discordLog(ch.guild, 'حذف روم', ch.name, [], cfg.colors.red);
});

client.on(Events.ChannelUpdate, (oldCh, newCh) => {
  if (!newCh.guild) return;
  const changed = [];
  if (oldCh.name !== newCh.name) changed.push('الاسم: ' + oldCh.name + ' إلى ' + newCh.name);
  if ((oldCh.topic || '') !== (newCh.topic || '')) changed.push('الوصف تغير');
  if (oldCh.parentId !== newCh.parentId) changed.push('القسم تغير');
  if (!changed.length) return;
  logs.discordLog(newCh.guild, 'تعديل روم', newCh.name + '\n' + changed.join('\n'), [], cfg.colors.amber);
});

client.on(Events.RoleCreate, role => {
  logs.discordLog(role.guild, 'رتبة جديدة', role.name, [], cfg.colors.green);
});

client.on(Events.RoleDelete, role => {
  logs.discordLog(role.guild, 'حذف رتبة', role.name, [], cfg.colors.red);
});

client.on(Events.RoleUpdate, (oldRole, newRole) => {
  const changed = [];
  if (oldRole.name !== newRole.name) changed.push('الاسم: ' + oldRole.name + ' إلى ' + newRole.name);
  if (oldRole.hexColor !== newRole.hexColor) changed.push('اللون تغير');
  if (!changed.length) return;
  logs.discordLog(newRole.guild, 'تعديل رتبة', newRole.name + '\n' + changed.join('\n'), [], cfg.colors.amber);
});

process.on('unhandledRejection', e => console.error('رفض غير معالج: ' + (e && e.message ? e.message : e)));

client.login(cfg.token).catch(e => {
  console.error('فشل تسجيل دخول البوت: ' + e.message);
  console.error('تأكد من التوكن ومن تفعيل Server Members و Message Content intents.');
});
