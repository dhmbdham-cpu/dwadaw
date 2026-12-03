const { EmbedBuilder } = require('discord.js');
const cfg = require('./tokens');
const store = require('./store');
const roles = require('./roles');
const logs = require('./logs');

async function onJoin(member) {
  const guild = member.guild;

  const e = new EmbedBuilder()
    .setColor(cfg.colors.red)
    .setTitle('حياك الله في ' + cfg.brand)
    .setDescription(
      member.toString() + ' نورت السيرفر.\n\n' +
      'الموقع: ' + cfg.siteUrl + '\n' +
      'سجل حسابك، اربطه بأمر /ربط، وبتاخذ رتبتك من الموقع على طول.'
    )
    .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
    .addFields(
      { name: 'أعضاء السيرفر', value: String(guild.memberCount), inline: true },
      { name: 'تبي مساعدة؟', value: 'افتح تذكرة من روم التذاكر', inline: true }
    )
    .setFooter({ text: cfg.brand })
    .setTimestamp();

  const ch = guild.channels.cache.get(cfg.channels.welcome);
  if (ch) {
    await ch.send({ content: member.toString(), embeds: [e] }).catch(() => {});
  }

  const p = store.getByDiscord(member.id);
  if (p) {
    try {
      await roles.applyProfile(member, p, guild);
    } catch (err) {
      console.error('ما قدرت أطبق رتب الترحيب: ' + err.message);
    }
  }

  await logs.discordLog(guild, 'عضو جديد', member.user.tag + ' دخل السيرفر', [], cfg.colors.green);
}

async function onLeave(member) {
  const had = member.roles.cache
    .filter(r => r.id !== member.guild.id)
    .map(r => r.name)
    .slice(0, 10)
    .join('، ');
  await logs.discordLog(
    member.guild,
    'عضو خرج',
    member.user.tag + ' خرج من السيرفر',
    had ? [{ name: 'كان معه', value: had }] : [],
    cfg.colors.gray
  );
}

module.exports = { onJoin, onLeave };
