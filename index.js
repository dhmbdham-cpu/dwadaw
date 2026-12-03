const cfg = require('./tokens');

const missing = [];
if (!cfg.token) missing.push('DISCORD_TOKEN');
if (!cfg.supabaseKey) missing.push('SUPABASE_SERVICE_KEY');

if (missing.length) {
  console.error('ناقص إعدادات في .env: ' + missing.join(' و '));
  console.error('افتح ملف .env واملأ التوكن ومفتاح السيرفس رول، بعدين شغل البوت.');
  process.exit(1);
}

require('./client');
