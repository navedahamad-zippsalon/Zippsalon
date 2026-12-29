import { createClient } from "@supabase/supabase-js";

let _client;

const getSupabase = () => {
  if (_client) return _client;
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
    throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY must be set in your .env file");
  }
  _client = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return _client;
};

export default { get storage() { return getSupabase().storage; } };
