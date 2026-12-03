const cfg = require('./tokens');
const store = require('./store');
const logs = require('./logs');

let running = false;
let lastCleanup = 0;

async function pollSiteEvents(guild) {
  if (running) return;
  running = true;
  try {
    const { data, error } = await store.sb
      .from('site_events')
      .select('id,created_at,table_name,action,actor,row_pk,old_row,new_row')
      .eq('processed', false)
      .order('id', { ascending: true })
      .limit(20);

    if (error) {
      if (error.code === '42P01') {
        running = false;
        console.error('جدول site_events مو موجود. شغل update-13-bot.sql في سوبابيز.');
        return;
      }
      throw error;
    }
    if (!data || !data.length) return;

    const channel = guild.channels.cache.get(cfg.channels.siteLogs)
      || await guild.channels.fetch(cfg.channels.siteLogs).catch(() => null);

    if (!channel) return;

    const done = [];
    for (const ev of data) {
      let embed = null;
      try { embed = logs.formatSiteEvent(ev); } catch (e) { console.error('خطأ تنسيق حدث: ' + e.message); }
      if (embed) {
        try { await channel.send({ embeds: [embed] }); } catch (e) { console.error('ما قدرت أنشر حدث: ' + e.message); }
      }
      done.push(ev.id);
    }

    if (done.length) {
      await store.sb.from('site_events').update({ processed: true }).in('id', done);
    }

    const now = Date.now();
    if (now - lastCleanup > 24 * 3600 * 1000) {
      lastCleanup = now;
      const cut = new Date(now - 30 * 24 * 3600 * 1000).toISOString();
      await store.sb.from('site_events').delete().eq('processed', true).lt('created_at', cut);
    }
  } catch (e) {
    console.error('مشكلة في قراءة أحداث الموقع: ' + e.message);
  } finally {
    running = false;
  }
}

module.exports = { pollSiteEvents };
