-- Demo users
insert into users (id, wallet_address, username, role)
values
  ('00000000-0000-0000-0000-000000000001', 'DEV_ADMIN_WALLET', 'Admin', 'admin'),
  ('00000000-0000-0000-0000-000000000002', 'DEV_USER_WALLET_1', 'BuilderOne', 'user'),
  ('00000000-0000-0000-0000-000000000003', 'DEV_USER_WALLET_2', 'PredictorX', 'user')
on conflict do nothing;

insert into user_balances (user_id, balance)
values
  ('00000000-0000-0000-0000-000000000001', 10000),
  ('00000000-0000-0000-0000-000000000002', 5000),
  ('00000000-0000-0000-0000-000000000003', 5000)
on conflict (user_id) do nothing;

insert into markets (
  id,
  title,
  slug,
  description,
  market_type,
  resolution_source,
  resolution_rules,
  status,
  close_time,
  created_by,
  dispute_window_minutes
)
values
  (
    '10000000-0000-0000-0000-000000000001',
    'Will total submissions exceed 120?',
    'submissions-exceed-120',
    'Predict if total hackathon submissions cross 120 by demo deadline.',
    'binary',
    'Official event dashboard',
    'Resolved from final submission count posted by organizers.',
    'active',
    now() + interval '6 hour',
    '00000000-0000-0000-0000-000000000001',
    60
  ),
  (
    '10000000-0000-0000-0000-000000000002',
    'Which track will have the most submissions?',
    'top-track-submissions',
    'Pick the single track with the highest final submission count.',
    'multi',
    'Public track leaderboard',
    'Only one winning outcome based on highest count.',
    'active',
    now() + interval '8 hour',
    '00000000-0000-0000-0000-000000000001',
    60
  )
on conflict do nothing;

insert into market_outcomes (market_id, label, symbol, current_price, volume)
values
  ('10000000-0000-0000-0000-000000000001', 'Yes', 'YES', 0.62, 1800),
  ('10000000-0000-0000-0000-000000000001', 'No', 'NO', 0.38, 1100),
  ('10000000-0000-0000-0000-000000000002', 'AI/ML', 'AI', 0.35, 900),
  ('10000000-0000-0000-0000-000000000002', 'Fintech', 'FIN', 0.20, 700),
  ('10000000-0000-0000-0000-000000000002', 'Health', 'HEALTH', 0.15, 430),
  ('10000000-0000-0000-0000-000000000002', 'Social Impact', 'SOCIAL', 0.30, 810)
on conflict do nothing;
