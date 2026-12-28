-- =====================================================================
-- Sanjivo — Complete 12-Table Supabase Schema (PostgreSQL)
-- Run ONCE inside Supabase Dashboard -> SQL Editor -> New Query -> Run
-- Storage: Create a PRIVATE bucket named "sanjivo-docs" for photos.
-- Auth: Set Site URL & Redirect URLs to your Netlify URL under
--       Authentication -> URL Configuration (needed for Google/Email login).
-- Note: source values use 'manual', 'csv_import', or 'device_ocr'.
-- =====================================================================

-- ---------------- MODULE 1: PERSONAL HEALTH MANAGER (5 TABLES) ----------------
create table if not exists family_members (
  member_id text primary key,
  family_id text not null default 'fam_01',
  name text not null,
  role text default 'Wellness',
  phone text,
  height_cm numeric,
  water_goal integer default 8,
  steps_goal integer default 6000,
  bp_high_sys integer default 140,
  bp_high_dia integer default 90,
  fasting_sugar_high integer default 126,
  post_meal_sugar_high integer default 180,
  share_vitals boolean default true,
  hide_mood_notes boolean default true,
  telegram_chat_id text,
  updated_at timestamptz default now()
);

create table if not exists daily_wellness (
  day_id text primary key,
  member_id text not null references family_members(member_id) on delete cascade,
  log_date date not null default current_date,
  water integer default 0,
  steps integer default 0,
  sleep_hrs numeric default 0,
  mood text,
  meal_note text,
  source text default 'manual' check (source in ('manual', 'csv_import', 'device_ocr')),
  updated_at timestamptz default now()
);

create table if not exists health_vitals (
  vital_id text primary key,
  member_id text not null references family_members(member_id) on delete cascade,
  type text not null check (type in ('bp', 'sugar', 'spo2', 'pulse', 'temp', 'weight')),
  val_1 numeric not null,
  val_2 numeric,
  context text,
  note text,
  zone text,
  source text default 'manual' check (source in ('manual', 'csv_import', 'device_ocr')),
  recorded_at timestamptz default now()
);

create table if not exists lab_reports (
  lab_id text primary key,
  member_id text not null references family_members(member_id) on delete cascade,
  test_name text not null,
  value text not null,
  unit text,
  test_date date,
  verified_by_user boolean default false,
  file_url text,
  created_at timestamptz default now()
);

create table if not exists screenings (
  scr_id text primary key,
  member_id text not null references family_members(member_id) on delete cascade,
  screening_type text not null,
  last_date date,
  next_due date,
  status text default 'ok' check (status in ('ok', 'due_soon', 'overdue'))
);

-- ---------------- MODULE 2: MULTI-RX MEDICINE REMINDER (3 TABLES) ----------------
create table if not exists prescriptions (
  rx_id text primary key,
  member_id text not null references family_members(member_id) on delete cascade,
  doctor_name text not null,
  specialty text not null,
  rx_date date,
  photo_url text,
  review_status text default 'draft' check (review_status in ('draft', 'confirmed'))
);

create table if not exists medicines (
  med_id text primary key,
  member_id text not null references family_members(member_id) on delete cascade,
  rx_id text references prescriptions(rx_id) on delete set null,
  name text not null,
  form_type text default 'Tablet',
  slot text not null check (slot in ('Morning', 'Afternoon', 'Night')),
  scheduled_time text,
  freq text,
  stock integer default 0,
  photo_url text,
  photo_verified boolean default false
);

create table if not exists dose_logs (
  dose_id text primary key,
  med_id text not null references medicines(med_id) on delete cascade,
  member_id text not null references family_members(member_id) on delete cascade,
  scheduled_time timestamptz default now(),
  status text not null check (status in ('pending', 'taken', 'snoozed', 'missed')),
  alert_sent boolean default false
);

-- ---------------- MODULE 3: REAL-LIFE PET CARE TRACKER (4 TABLES) ----------------
create table if not exists pets (
  pet_id text primary key,
  family_id text not null default 'fam_01',
  name text not null,
  pet_type text not null,
  breed text,
  age text,
  vet_name text,
  vet_phone text,
  photo_url text
);

create table if not exists pet_daily_tasks (
  task_id text primary key,
  pet_id text not null references pets(pet_id) on delete cascade,
  category text not null,
  title text not null,
  scheduled_time text,
  done boolean default false,
  done_by text,
  done_at text
);

create table if not exists vet_vaccines (
  vac_id text primary key,
  pet_id text not null references pets(pet_id) on delete cascade,
  title text not null,
  due_date date,
  status text default 'ok' check (status in ('ok', 'due_soon', 'overdue')),
  card_photo_url text
);

create table if not exists pet_supplies (
  sup_id text primary key,
  pet_id text not null references pets(pet_id) on delete cascade,
  item_name text not null,
  qty numeric default 0,
  unit text default 'pcs',
  low_threshold numeric default 2
);

-- ---------------- STARTER DEMO SEED ----------------
insert into family_members (member_id, family_id, name, role, phone, share_vitals, hide_mood_notes)
values
  ('m_dad', 'fam_01', 'Ramesh (Dad)', 'Parent • BP & Diabetes', '9820011223', true, false),
  ('m_mom', 'fam_01', 'Sunita (Mom)', 'Parent • BP & Thyroid', '9820011224', true, true),
  ('m_self', 'fam_01', 'Priya (Self)', 'Caregiver • Wellness', '9820011225', true, true)
on conflict (member_id) do nothing;

insert into pets (pet_id, family_id, name, pet_type, breed, age, vet_name, vet_phone)
values
  ('pt_tommy', 'fam_01', 'Tommy', 'Dog', 'Indie / Labrador Mix', '4 yrs', 'Dr. Joshi Pet Clinic', '9820011223'),
  ('pt_mithu', 'fam_01', 'Mithu', 'Cat', 'Domestic Shorthair', '2 yrs', 'Dr. Joshi Pet Clinic', '9820011223')
on conflict (pet_id) do nothing;

-- =====================================================================
-- PRODUCTION SECURITY (Enable once Supabase Auth is turned on in V2):
-- alter table family_members enable row level security;
-- create policy "family_access" on family_members
--   for all using (auth.uid() is not null);
-- (Repeat RLS policies scoped by family_id across all 12 tables.)
-- =====================================================================
