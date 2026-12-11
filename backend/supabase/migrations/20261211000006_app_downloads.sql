-- Whole-Home Coach: where techs download the Android app (pilot readiness, 2026-12-11)
-- The pilot app is installed directly (no Play Store). The Android build workflow uploads each signed build
-- here with a small latest.json ({version, code, url, at}); the app checks it and offers the update.
-- Public on purpose: the APK holds only the public anon key (access is decided by sign-in and Row Level
-- Security), and techs must download it on their phones without a GitHub account.
-- Only an APK and JSON may be stored here, up to 150 MB; only the service role (the build workflow) can upload.
-- https://<project>.supabase.co/storage/v1/object/public/app/whole-home-coach-field.apk
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('app', 'app', true, 157286400, array['application/vnd.android.package-archive', 'application/json'])
    on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;
