// Netlify Function: POST /.netlify/functions/alert
// Sends FREE automatic family alerts via Telegram Bot API (@BotFather).
// Paid WhatsApp Business API & Twilio are intentionally NOT used.
// Never returns TELEGRAM_BOT_TOKEN to the browser.

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  let chatId = (process.env.TELEGRAM_DEFAULT_CHAT_ID || "").trim();

  const json = (obj, code = 200) => ({
    statusCode: code,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    body: JSON.stringify(obj)
  });

  try {
    const { memberName, text, shareVitals, action } = JSON.parse(event.body || "{}");

    if (action !== "test" && !shareVitals) {
      return json({ sent: false, reason: "Sharing is turned off by this member's privacy setting." });
    }

    if (!token) {
      return json({
        sent: false,
        preview: true,
        reason: "TELEGRAM_BOT_TOKEN is not set in Netlify Environment Variables yet."
      });
    }

    let autoDetectedChatId = null;

    // If TELEGRAM_DEFAULT_CHAT_ID isn't configured yet, look it up safely on the server via getUpdates
    if (!chatId || action === "find_chat") {
      const updRes = await fetch(`https://api.telegram.org/bot${token}/getUpdates`);
      const updData = await updRes.json().catch(() => null);
      if (!updRes.ok || !updData || !updData.ok) {
        return json({
          sent: false,
          reason: (updData && updData.description) || `Telegram rejected token (HTTP ${updRes.status}). Check TELEGRAM_BOT_TOKEN in Netlify.`
        });
      }
      const results = Array.isArray(updData.result) ? updData.result : [];
      const latest = results.slice().reverse().find(u => u?.message?.chat?.id || u?.my_chat_member?.chat?.id);
      const foundId = latest?.message?.chat?.id || latest?.my_chat_member?.chat?.id;
      if (!foundId) {
        return json({
          sent: false,
          reason: "No messages found yet. Open your new bot in Telegram, tap Start, send 'Hi', then click Test Telegram again."
        });
      }
      autoDetectedChatId = String(foundId);
      if (!chatId) chatId = autoDetectedChatId;
      if (action === "find_chat") {
        return json({ sent: false, chatId: autoDetectedChatId, message: `Found Chat ID: ${autoDetectedChatId}` });
      }
    }

    const message = action === "test"
      ? `Sanjivo Test Alert\nYour Telegram bot is connected and working!`
      : `Sanjivo Alert\nMember: ${memberName || "Family"}\n${text || "Please check in."}`;

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: message })
    });
    const data = await res.json().catch(() => null);

    if (!res.ok || !data || !data.ok) {
      return json({
        sent: false,
        chatId: autoDetectedChatId || chatId,
        reason: (data && data.description) || `Telegram sendMessage failed (HTTP ${res.status}).`
      });
    }

    return json({
      sent: true,
      chatId: autoDetectedChatId || undefined,
      usedAutoChatId: !!autoDetectedChatId
    });
  } catch (e) {
    return json({ sent: false, reason: "Alert dispatch failed. Check Netlify function logs." });
  }
};
