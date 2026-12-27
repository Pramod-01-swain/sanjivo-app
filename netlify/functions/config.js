// Netlify Function: GET /.netlify/functions/config
// Exposes ONLY safe public Supabase values from Netlify Environment Variables.
// NEVER return GEMINI_API_KEY, TELEGRAM_BOT_TOKEN, or SUPABASE_SERVICE_ROLE_KEY here!

exports.handler = async function () {
  return {
    statusCode: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    },
    body: JSON.stringify({
      supabaseUrl: process.env.SUPABASE_URL || "",
      supabaseAnonKey: process.env.SUPABASE_ANON_KEY || ""
    })
  };
};
