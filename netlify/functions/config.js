// Netlify Function: GET /.netlify/functions/config
// Exposes ONLY safe public Supabase values from Netlify Environment Variables.
// NEVER return GEMINI_API_KEY, TELEGRAM_BOT_TOKEN, or SUPABASE_SERVICE_ROLE_KEY here!

exports.handler = async function () {
  const supabaseUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || "").trim();
  const hasGemini = Boolean((process.env.GEMINI_API_KEY || "").trim());
  const hasTelegram = Boolean((process.env.TELEGRAM_BOT_TOKEN || "").trim());
  const hasTelegramChatId = Boolean((process.env.TELEGRAM_DEFAULT_CHAT_ID || "").trim());
  const geminiModel = (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();

  return {
    statusCode: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    },
    body: JSON.stringify({
      supabaseUrl,
      supabaseAnonKey,
      hasGemini,
      hasTelegram,
      hasTelegramChatId,
      geminiModel
    })
  };
};
