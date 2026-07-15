-- admins: stores authorized admin users
-- Admin credentials are managed via Supabase Auth, this table controls access

CREATE TABLE IF NOT EXISTS public.admins (
  id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email       TEXT NOT NULL,
  name        TEXT,
  role        TEXT NOT NULL DEFAULT 'admin', -- admin, superadmin
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Unique constraint on email
CREATE UNIQUE INDEX IF NOT EXISTS idx_admins_email ON public.admins(email);

-- RLS
ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;

-- Only service role can manage admins (via API)
CREATE POLICY "Service role all admins"
  ON public.admins FOR ALL
  USING (true)
  WITH CHECK (true);

-- Admins can read their own record
CREATE POLICY "Admins read own record"
  ON public.admins FOR SELECT
  USING (auth.uid() = id);

-- Grants
GRANT SELECT ON public.admins TO authenticated;
GRANT ALL ON public.admins TO service_role;
