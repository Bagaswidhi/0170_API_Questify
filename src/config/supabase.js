const { createClient } = require('@supabase/supabase-js');

const MODUL_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'moduls';

let supabaseClient = null;

const getSupabaseClient = () => {
  if (supabaseClient) return supabaseClient;

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseServiceRoleKey) {
    const err = new Error(
      'Konfigurasi SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum diatur di environment.'
    );
    err.statusCode = 500;
    throw err;
  }

  supabaseClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return supabaseClient;
};

module.exports = {
  getSupabaseClient,
  MODUL_BUCKET,
};