/* Leader console settings.
   SUPABASE_URL + SUPABASE_ANON_KEY: the same values as the field app (Supabase > Project Settings > API).
   Empty = demo with sample data. */
window.CONFIG = {
  APP_VERSION: '0.12.0',
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',
  API_BASE: '',        // legacy mock switch (services.js); leave empty
  FIELD_APP_URL: '',   // the field app's web address, if you also host the browser version
  POD_CODE: 'SFBD-H8SJ-Y37H' // demo live link code; signed-in leaders get their pod's own code
};
