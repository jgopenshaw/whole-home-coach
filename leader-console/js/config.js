/* Leader console settings.
   SUPABASE_URL + SUPABASE_ANON_KEY: the same values as the field app (Supabase > Project Settings > API).
   Empty = demo with sample data. */
window.CONFIG = {
  APP_VERSION: '0.36.0',
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',
  API_BASE: '', // legacy mock switch (services.js); leave empty
  FIELD_APP_URL: '', // the field app's web address, if you also host the browser version
  POD_CODE: '', // none shared: in demo each device makes its own code (relay.js); signed-in leaders get their pod's code
};
