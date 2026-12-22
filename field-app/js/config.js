/* Field app settings.
   SUPABASE_URL + SUPABASE_ANON_KEY: the real database and sign-in (Supabase > Project Settings > API).
   Leave them empty to run the demo (sample data, nothing saved). The anon key is public by design:
   what each person may see is enforced by the database (Row Level Security). */
window.CONFIG = {
  APP_VERSION: '0.35.0',
  SUPABASE_URL: '', // e.g. 'https://abcdefghijkl.supabase.co'
  SUPABASE_ANON_KEY: '', // the "anon public" key
  API_BASE: '', // legacy mock switch (services.js); leave empty
  TECH_NAME: 'Dylan R.', // demo name; signed-in people get their own name from the team list
  CONSOLE_URL: '',
  POD_CODE: '', // none shared: in demo each device makes its own code (relay.js); signed-in people get their pod's code
};
