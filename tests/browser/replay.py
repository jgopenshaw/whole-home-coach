# Replays the writes the field app made (captured by the fake client) into a real Postgres with the
# migration applied, as the signed-in tech, under Row Level Security. Proves the rows fit the schema.
import json, sys, subprocess
writes = json.load(open(sys.argv[1]))
sub = sys.argv[2]
out = ["set role authenticated;", f"set request.jwt.sub = '{sub}';", "\\set ON_ERROR_STOP 1"]
for w in writes:
    t = w['table']; rows = w['rows']; opts = w.get('opts') or {}
    cols = []
    for r in rows:
        for k in r:
            if k not in cols: cols.append(k)
    js = json.dumps(rows).replace("'", "''")
    conf = opts.get('onConflict')
    ign = opts.get('ignoreDuplicates')
    c = ', '.join(cols)
    sql = f"insert into public.{t} ({c}) select {c} from jsonb_populate_recordset(null::public.{t}, '{js}'::jsonb)"
    if conf:
        if ign: sql += f" on conflict ({conf}) do nothing"
        else:
            upd = ', '.join(f"{k} = excluded.{k}" for k in cols if k not in conf.split(','))
            sql += f" on conflict ({conf}) do update set {upd}"
    out.append(sql + ";")
out.append("reset role;")
out.append("select t, n from (select 'interactions' t, count(*) n from interactions union all select 'consent', count(*) from consent_events union all select 'steps', count(*) from step_events union all select 'checklist', count(*) from checklist_results union all select 'options', count(*) from options union all select 'scores', count(*) from scores union all select 'syncs', count(*) from integration_syncs union all select 'events', count(*) from events) x;")
out.append("select status, outcome, location_state, (field_data->'process'->>'name') from interactions where client_ref <> 'v-1';")
out.append("select decision, method, parties, state, all_party_state from consent_events order by at;")
open('/tmp/replay.sql','w').write('\n'.join(out))
