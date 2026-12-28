// Netlify Function: POST /.netlify/functions/alert
// Sends FREE automatic family alerts via Telegram Bot API (@BotFather).
// Paid WhatsApp Business API & Twilio are intentionally NOT used.
// Never returns TELEGRAM_BOT_TOKEN to the browser.

function json(obj, code = 200) {
  return {
    statusCode: code,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    body: JSON.stringify(obj)
  };
}

function parseBody(event) {
  const raw = event.body || "{}";
  const decoded = event.isBase64Encoded ? Buffer.from(raw, "base64").toString("utf8") : raw;
  return JSON.parse(decoded);
}

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return json({ sent: false, reason: "Method not allowed" }, 405);
  }

  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  let chatId = (process.env.TELEGRAM_DEFAULT_CHAT_ID || "").trim();

  try {
    const { memberName, text, shareVitals, action } = parseBody(event);

    if (action !== "test" && action !== "find_chat" && !shareVitals) {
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
        const desc = (updData && updData.description) || `Telegram rejected token (HTTP ${updRes.status}).`;
        if (updRes.status === 409 || /webhook/i.test(desc)) {
          return json({
            sent: false,
            reason: "A Telegram webhook is active on this bot, so auto-detect can't read updates. Set TELEGRAM_DEFAULT_CHAT_ID in Netlify (or clear the webhook with /deleteWebhook)."
          });
        }
        return json({
          sent: false,
          reason: `${desc} Check TELEGRAM_BOT_TOKEN in Netlify.`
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
      const desc = (data && data.description) || `Telegram sendMessage failed (HTTP ${res.status}).`;
      const hint = /chat not found|bot was blocked|initiate conversation/i.test(desc)
        ? " Open your bot in Telegram, tap Start, send 'Hi', and verify TELEGRAM_DEFAULT_CHAT_ID."
        : "";
      return json({
        sent: false,
        chatId: autoDetectedChatId || chatId,
        reason: desc + hint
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
