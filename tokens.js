// لا تحط التوكن أو أي مفتاح هنا أبدا. هذا الملف يقرأ من .env أو متغيرات البيئة في الاستضافة.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

function id(name, fallback) {
  const v = process.env[name];
  if (!v) return fallback || null;
  const clean = String(v).replace(/[^0-9]/g, '');
  return clean || fallback || null;
}

module.exports = {
  token: process.env.DISCORD_TOKEN || '',
  clientId: process.env.CLIENT_ID || '',
  supabaseUrl: process.env.SUPABASE_URL || 'https://nqzhuadusfqwlrvgniqn.supabase.co',
  supabaseKey: process.env.SUPABASE_SERVICE_KEY || '',
  siteUrl: process.env.SITE_URL || 'https://d7kw.netlify.app',
  guildId: id('GUILD_ID'),

  roles: {
    owner: id('ROLE_OWNER') || '1577924342774366268',
    coowner: id('ROLE_COOWNER'),
    vice: id('ROLE_VICE') || '1577925438120919080',
    admin: id('ROLE_ADMIN') || '1577925592353869885',
    serverOwner: id('ROLE_SERVER_OWNER') || '1577925800336826408',
    trusted: id('ROLE_TRUSTED') || '1577925915554611212',
    verified: id('ROLE_VERIFIED') || '1577925979576205412'
  },

  channels: {
    ticketRules: id('CH_TICKET_RULES') || '1577927564134055957',
    ticketPanel: id('CH_TICKET_PANEL') || '1577927651253817474',
    welcome: id('CH_WELCOME') || '1577923346668986368',
    siteLogs: id('CH_SITE_LOGS') || '1577927466427613184',
    discordLogs: id('CH_DISCORD_LOGS') || '1577927449600196699'
  },

  syncSeconds: Math.max(30, Number(process.env.SYNC_SECONDS || 120)),
  sitePollSeconds: Math.max(5, Number(process.env.SITE_POLL_SECONDS || 10)),

  colors: {
    red: 0xb91c1c,
    green: 0x1f8a4c,
    gray: 0x2b2b2b,
    amber: 0xb7791f
  },

  brand: 'D7 KING'
};
