-- Pilot company: one company, two pods, the two pod leaders and their people.
-- Fill in the names and emails, then run once in the Supabase SQL editor (Dashboard > SQL).
-- Each person then signs in on the app with their email and the 6-digit code; the app links them
-- to the row below automatically. More people can be added later from the leader console.
do $$
declare t uuid; pod1 uuid; pod2 uuid;
begin
  insert into public.tenants (name, slug, states, plan)
  values ('PILOT COMPANY NAME', 'pilot', array['AZ'], 'pilot')          -- states the company works in (two letters)
  returning id into t;

  insert into public.teams (tenant_id, name, tracks) values (t, 'Pod 1', '{tech,sales}') returning id into pod1;
  insert into public.teams (tenant_id, name, tracks) values (t, 'Pod 2', '{tech,sales}') returning id into pod2;

  insert into public.members (tenant_id, team_id, email, full_name, role) values
    (t, null, 'garrett@EXAMPLE.com',  'Garrett Openshaw', 'admin'),
    (t, pod1, 'leader1@EXAMPLE.com',  'POD LEADER 1',     'lead'),
    (t, pod2, 'leader2@EXAMPLE.com',  'POD LEADER 2',     'lead'),
    -- pod 1 people (role: tech for technicians, sales for sales consultants)
    (t, pod1, 'person1@EXAMPLE.com',  'PERSON 1',         'tech'),
    -- pod 2 people
    (t, pod2, 'person2@EXAMPLE.com',  'PERSON 2',         'tech');
end $$;
