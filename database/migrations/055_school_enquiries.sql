-- School and debate-club enquiries (additive).
--
-- The /schools page lets a teacher, debate coach or club organiser ask about
-- using Daily Debate with a group. Enquiries are not tied to an account: the
-- form is open to signed-out visitors, and the row holds only what the person
-- typed (name, role, school or club, email, optional group size and message).
-- Read by the admin analytics page; never used for marketing.

create table if not exists school_enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  role text not null check (role in ('teacher', 'coach', 'club-organiser', 'student', 'other')),
  organisation text not null check (length(organisation) between 1 and 160),
  email text not null check (length(email) between 3 and 254 and position('@' in email) > 1),
  group_size text check (group_size is null or length(group_size) <= 60),
  message text check (message is null or length(message) <= 2000),
  created_at timestamptz not null default now()
);
create index if not exists school_enquiries_created_idx on school_enquiries(created_at desc);
