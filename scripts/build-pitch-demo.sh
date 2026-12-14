#!/usr/bin/env bash
# Builds the hosted pitch demo: both apps with sample data, nothing saved.
# Output: dist/pitch-demo/field-app and dist/pitch-demo/leader-console.
# The field app needs no change: with no backend settings it already runs on samples marked "Sample".
set -euo pipefail
cd "$(dirname "$0")/.."
out=dist/pitch-demo; rm -rf "$out"; mkdir -p "$out"
cp -r field-app "$out/field-app"
cp -r leader-console "$out/leader-console"
rm -rf "$out/field-app/README.md" "$out/leader-console/README.md" "$out/field-app/netlify.toml" "$out/field-app/android" "$out/field-app/ios" "$out/field-app/node_modules" "$out/leader-console/netlify.toml"
cp demo/console-demo.js "$out/leader-console/js/demo-pitch.js"
# load the sample-data stand-in right after the database library, before the backend link
sed -i 's#<script src="js/vendor/supabase.js"></script>#<script src="js/vendor/supabase.js"></script>\n<script src="js/demo-pitch.js"></script>#' "$out/leader-console/index.html"
# a short description for the hosted demo pages
sed -i '0,/<\/title>/s#</title>#</title>\n<meta name="claude:search" content="Leader console for Whole-Home Coach, shown with sample data. Pod leaders watch live in-home visits, answer techs with AI coach drafts, review visits with AI summaries and call reviews, and track a pilot scoreboard. A sales coaching dashboard.">#' "$out/leader-console/index.html"
sed -i '0,/<\/title>/s#</title>#</title>\n<meta name="claude:search" content="Field app for Whole-Home Coach in demo mode, made for iPads. A technician runs a guided in-home visit with consent, live coaching tips, a Home Health check, price book options and a follow-up summary. A sales coaching app.">#' "$out/field-app/index.html"
grep -q 'demo-pitch.js' "$out/leader-console/index.html"
echo "built $out"
