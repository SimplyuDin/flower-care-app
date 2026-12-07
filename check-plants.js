const FIREBASE_URL = 'https://home-garden-dedec-default-rtdb.firebaseio.com';
const APP_URL = 'https://flower-care-app-drab.vercel.app/';
const BOT_TOKEN = process.env.BOT_TOKEN;
const CHAT_IDS = [process.env.CHAT_ID, process.env.CHAT_ID_2].filter(Boolean);

// сколько дней осталось до события (положительное — ещё есть время, отрицательное — просрочено)
function daysUntil(dateStr, freqDays) {
  const dueAt = new Date(dateStr).getTime() + freqDays * 86400000;
  return (dueAt - Date.now()) / 86400000;
}

// сообщаем только в узком окне: от "завтра" до "вчера было пора" — не каждый день подряд
function describeIfRelevant(remainingDays, icon, action, name) {
  if (remainingDays > 1 || remainingDays <= -1) return null;
  if (remainingDays > 0) return `${icon} Завтра: ${action} «${name}»`;
  return `${icon} Сегодня: ${action} «${name}»`;
}

// GitHub иногда не может на 1-2 попытки достучаться до api.telegram.org — пробуем несколько раз
async function fetchWithRetry(url, options, attempts = 3) {
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fetch(url, options);
    } catch (err) {
      if (i === attempts) throw err;
      console.log(`Попытка ${i} не удалась (${err.message}), повтор через 3 сек...`);
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }
}

async function main() {
  const res = await fetchWithRetry(`${FIREBASE_URL}/plants.json`);
  const plants = (await res.json()) || [];

  const messages = [];
  for (const p of plants) {
    if (p.notifyEnabled === false) continue;

    const water = describeIfRelevant(daysUntil(p.lastWatered, p.waterFreq), '💧', 'полить', p.name);
    if (water) messages.push(water);

    const fertilize = describeIfRelevant(daysUntil(p.lastFertilized, p.fertilizeFreq), '🌿', 'подкормить', p.name);
    if (fertilize) messages.push(fertilize);
  }

  if (messages.length === 0) {
    console.log('Ничего актуального, сообщение не отправляем.');
    return;
  }

  const text = `🌱 Home Garden\n\n${messages.join('\n')}`;

  for (const chatId of CHAT_IDS) {
    await fetchWithRetry(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        reply_markup: {
          inline_keyboard: [[{ text: '🌱 Открыть Home Garden', url: APP_URL }]],
        },
      }),
    });
  }

  console.log('Отправлено получателям:', CHAT_IDS.length, text);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
