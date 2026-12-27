// Netlify Function: POST /.netlify/functions/alert
// Sends FREE automatic family alerts via Telegram Bot API (@BotFather).
// Paid WhatsApp Business API & Twilio are intentionally NOT used.

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_DEFAULT_CHAT_ID;

  try {
    const { memberName, text, shareVitals } = JSON.parse(event.body || "{}");
    if (!shareVitals) {
      return { statusCode: 200, body: JSON.stringify({ sent: false, reason: "Sharing disabled by privacy setting." }) };
    }
    if (!token || !chatId) {
      return {
        statusCode: 200,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sent: false, preview: true, reason: "Telegram secrets not configured yet." })
      };
    }

    const message = `Sanjivo Alert\nMember: ${memberName || "Family"}\n${text || "Please check in."}`;
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: message })
    });

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sent: res.ok })
    };
  } catch (e) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sent: false, reason: "Alert dispatch failed." })
    };
  }
};
