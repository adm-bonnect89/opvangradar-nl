-- ============================================================================
-- OpvangRadar NL — Supabase / PostgreSQL Schema (P2 Architecture Preparation)
-- Owner: MoTech Solutions
-- Note: Zero live credentials, zero PII, €0 cost until explicitly provisioned.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- Utility trigger: keep updated_at synchronized
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. sources: Registry of verified official Dutch sources
-- ----------------------------------------------------------------------------
create table if not exists public.sources (
  id text primary key,
  name text not null,
  domain text not null,
  homepage_url text not null check (homepage_url like 'https://%'),
  endpoint_url text check (endpoint_url is null or endpoint_url like 'https://%'),
  connector_type text not null check (
    connector_type in (
      'koop_sru_2',
      'koop_bwb_sru_1_2',
      'tweedekamer_odata_v4',
      'rss',
      'manual_only'
    )
  ),
  tier smallint not null check (tier in (1, 2, 3)),
  mode text not null check (mode in ('automated', 'manual_only')),
  default_legal_status_code text not null check (
    default_legal_status_code in (
      'internet_consultation',
      'bill',
      'adopted_regulation',
      'scheduled_regulation',
      'active_regulation',
      'government_info',
      'sector_news'
    )
  ),
  enabled boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_sources_updated_at on public.sources;
create trigger trg_sources_updated_at
  before update on public.sources
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. articles: Unified Article contract (published & concept draft queue)
-- ----------------------------------------------------------------------------
create table if not exists public.articles (
  id text primary key,
  source_id text not null unique,
  source_registry_id text references public.sources(id) on delete set null,
  title text not null check (char_length(trim(title)) > 0),
  published_at date,
  effective_date date,
  effective_label text not null,
  legal_status_code text not null check (
    legal_status_code in (
      'internet_consultation',
      'bill',
      'adopted_regulation',
      'scheduled_regulation',
      'active_regulation',
      'government_info',
      'sector_news'
    )
  ),
  legal_status text not null check (
    legal_status in (
      'Internetconsultatie',
      'Wetsvoorstel',
      'Aangenomen regelgeving',
      'Vastgestelde regelgeving met toekomstige ingangsdatum',
      'Geldende regelgeving',
      'Overheidsinformatie',
      'Branchenieuws'
    )
  ),
  category text not null check (
    category in (
      'Ouders',
      'Medewerkers',
      'Wetsvoorstel',
      'Financiën',
      'Wetgeving',
      'Personeel',
      'Toezicht',
      'Veiligheid',
      'Kwaliteit'
    )
  ),
  targets text[] not null check (
    cardinality(targets) > 0
    and targets <@ array['BSO', 'KDV', 'Gastouders']::text[]
  ),
  is_major_change boolean not null default false,
  reading_time_minutes integer not null default 1 check (reading_time_minutes >= 1),
  what_changed text not null,
  summary text not null,
  action text not null,
  source_name text not null,
  source_domain text not null,
  source_url text not null check (source_url like 'https://%'),
  source_checked_at date not null,
  editorial_status text not null default 'concept' check (
    editorial_status in ('concept', 'published', 'rejected')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_articles_updated_at on public.articles;
create trigger trg_articles_updated_at
  before update on public.articles
  for each row execute function public.set_updated_at();

create index if not exists idx_articles_editorial_published
  on public.articles (editorial_status, published_at desc nulls last);

create index if not exists idx_articles_legal_status_code
  on public.articles (legal_status_code);

create index if not exists idx_articles_category
  on public.articles (category);

create index if not exists idx_articles_effective_date
  on public.articles (effective_date asc nulls last);

create index if not exists idx_articles_targets_gin
  on public.articles using gin (targets);

-- ----------------------------------------------------------------------------
-- 3. source_fetch_logs: Honest per-run source health & error status log
-- ----------------------------------------------------------------------------
create table if not exists public.source_fetch_logs (
  id uuid primary key default gen_random_uuid(),
  source_id text not null references public.sources(id) on delete cascade,
  mode text not null check (mode in ('automated', 'manual_only')),
  status text not null check (status in ('ok', 'error', 'degraded', 'manual_only')),
  checked_at timestamptz not null default now(),
  http_status integer,
  items_fetched integer not null default 0 check (items_fetched >= 0),
  items_queued_as_concept integer not null default 0 check (items_queued_as_concept >= 0),
  error_message text
);

create index if not exists idx_source_fetch_logs_source_checked
  on public.source_fetch_logs (source_id, checked_at desc);

-- ----------------------------------------------------------------------------
-- 4. editorial_reviews: Human-in-the-loop approval audit trail (no PII)
-- ----------------------------------------------------------------------------
create table if not exists public.editorial_reviews (
  id uuid primary key default gen_random_uuid(),
  article_id text not null references public.articles(id) on delete cascade,
  previous_status text not null check (
    previous_status in ('concept', 'published', 'rejected')
  ),
  new_status text not null check (
    new_status in ('concept', 'published', 'rejected')
  ),
  reviewer_role text not null default 'editor',
  review_notes text,
  reviewed_at timestamptz not null default now()
);

create index if not exists idx_editorial_reviews_article_time
  on public.editorial_reviews (article_id, reviewed_at desc);

-- ----------------------------------------------------------------------------
-- 5. action_templates: Domain-reusable practical Dutch action templates
-- ----------------------------------------------------------------------------
create table if not exists public.action_templates (
  id text primary key,
  domain_id text not null default 'kinderopvang-nl',
  category text not null check (
    category in (
      'Ouders',
      'Medewerkers',
      'Wetsvoorstel',
      'Financiën',
      'Wetgeving',
      'Personeel',
      'Toezicht',
      'Veiligheid',
      'Kwaliteit'
    )
  ),
  legal_status_code text check (
    legal_status_code is null
    or legal_status_code in (
      'internet_consultation',
      'bill',
      'adopted_regulation',
      'scheduled_regulation',
      'active_regulation',
      'government_info',
      'sector_news'
    )
  ),
  targets text[] not null default array['BSO', 'KDV', 'Gastouders']::text[] check (
    cardinality(targets) > 0
    and targets <@ array['BSO', 'KDV', 'Gastouders']::text[]
  ),
  template_text text not null check (char_length(trim(template_text)) > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_action_templates_updated_at on public.action_templates;
create trigger trg_action_templates_updated_at
  before update on public.action_templates
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Row Level Security (RLS)
-- ----------------------------------------------------------------------------
alter table public.sources enable row level security;
alter table public.articles enable row level security;
alter table public.source_fetch_logs enable row level security;
alter table public.editorial_reviews enable row level security;
alter table public.action_templates enable row level security;

-- Public read-only access to published articles only
drop policy if exists "Public can read published articles" on public.articles;
create policy "Public can read published articles"
  on public.articles
  for select
  to anon, authenticated
  using (editorial_status = 'published');

-- Authenticated editors can read all articles (including concept/rejected)
drop policy if exists "Editors can read all articles" on public.articles;
create policy "Editors can read all articles"
  on public.articles
  for select
  to authenticated
  using ((auth.jwt() ->> 'app_role') = 'editor');

-- Service role (server-side ingestion pipeline) has full control on articles
drop policy if exists "Service role manages articles" on public.articles;
create policy "Service role manages articles"
  on public.articles
  for all
  to service_role
  using (true)
  with check (true);

-- Authenticated editors can update editorial_status after human review
drop policy if exists "Editors can update article review status" on public.articles;
create policy "Editors can update article review status"
  on public.articles
  for update
  to authenticated
  using ((auth.jwt() ->> 'app_role') = 'editor')
  with check ((auth.jwt() ->> 'app_role') = 'editor');

-- Public transparency: read-only access to sources, fetch logs, and active action templates
drop policy if exists "Public can read sources" on public.sources;
create policy "Public can read sources"
  on public.sources
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Service role manages sources" on public.sources;
create policy "Service role manages sources"
  on public.sources
  for all
  to service_role
  using (true)
  with check (true);

drop policy if exists "Public can read source fetch logs" on public.source_fetch_logs;
create policy "Public can read source fetch logs"
  on public.source_fetch_logs
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Service role manages source fetch logs" on public.source_fetch_logs;
create policy "Service role manages source fetch logs"
  on public.source_fetch_logs
  for all
  to service_role
  using (true)
  with check (true);

-- Editorial reviews: restricted to authenticated editors & service_role
drop policy if exists "Editors can read editorial reviews" on public.editorial_reviews;
create policy "Editors can read editorial reviews"
  on public.editorial_reviews
  for select
  to authenticated
  using ((auth.jwt() ->> 'app_role') = 'editor');

drop policy if exists "Editors can insert editorial reviews" on public.editorial_reviews;
create policy "Editors can insert editorial reviews"
  on public.editorial_reviews
  for insert
  to authenticated
  with check ((auth.jwt() ->> 'app_role') = 'editor');

drop policy if exists "Service role manages editorial reviews" on public.editorial_reviews;
create policy "Service role manages editorial reviews"
  on public.editorial_reviews
  for all
  to service_role
  using (true)
  with check (true);

-- Action templates: public read active templates, service_role write
drop policy if exists "Public can read active action templates" on public.action_templates;
create policy "Public can read active action templates"
  on public.action_templates
  for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists "Service role manages action templates" on public.action_templates;
create policy "Service role manages action templates"
  on public.action_templates
  for all
  to service_role
  using (true)
  with check (true);

-- ----------------------------------------------------------------------------
-- 6. app_users: Admin-managed accounts for OpvangRadar NL backend
-- ----------------------------------------------------------------------------
create table if not exists public.app_users (
  id text primary key,
  name text not null,
  email text not null unique,
  role text not null check (role in ('admin', 'user')),
  password_hash text not null,
  created_at timestamptz not null default now()
);

alter table public.app_users enable row level security;

drop policy if exists "Service role manages app_users" on public.app_users;
create policy "Service role manages app_users"
  on public.app_users
  for all
  to service_role
  using (true)
  with check (true);
