-- Development seed for prod-v2. Only off-chain metadata: balances, prices and trades
-- come from the chain through the indexer, so nothing here pretends to be on-chain state.
-- The markets stay 'pending' (hidden) until an organizer creates them on devnet with the
-- same slug; the indexer then links them by slug_hash. Replace the organizer wallet.

insert into events (slug, name, description, organizer_wallet, starts_at, ends_at, invite_code)
values (
  'demo-hackathon',
  'Demo Hackathon',
  'Sample event for local development.',
  'REPLACE_WITH_ORGANIZER_WALLET',
  now(),
  now() + interval '36 hours',
  'demo-' || encode(gen_random_bytes(6), 'hex')
)
on conflict (slug) do nothing;

insert into markets (slug, slug_hash, event_id, question, description, rules, resolution_source, outcome_labels, status)
select
  m.slug,
  encode(digest(m.slug, 'sha256'), 'hex'),
  e.id,
  m.question,
  m.description,
  m.rules,
  m.source,
  m.labels,
  'pending'
from events e
cross join (values
  ('demo-submissions-300', 'Will submissions pass 300?', 'Total project submissions at the deadline.',
   'Resolves Yes if the official submission count at the deadline is above 300, otherwise No.',
   'Submission count announced by the organizers at closing', array['Yes', 'No']),
  ('demo-top-track', 'Which track gets the most submissions?', 'Track with the highest final submission count.',
   'Resolves to the track with the most submissions at the deadline. Ties resolve to the track listed first.',
   'Organizer track tally announced at closing', array['AI', 'Fintech', 'Health', 'Social Impact'])
) as m(slug, question, description, rules, source, labels)
where e.slug = 'demo-hackathon'
on conflict (slug) do nothing;
