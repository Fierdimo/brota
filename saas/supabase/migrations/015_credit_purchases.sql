-- credit_purchases: tracks additional token/credit purchases
-- These are one-time purchases that add to the subscription's credit limit
-- They reset when the subscription renews (monthly)

CREATE TABLE IF NOT EXISTS public.credit_purchases (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  subscription_id       UUID REFERENCES public.subscriptions(id) ON DELETE CASCADE NOT NULL,
  credits_added         INTEGER NOT NULL,
  amount_paid_cents     INTEGER NOT NULL,
  stripe_session_id     TEXT,
  stripe_payment_intent_id TEXT,
  status                TEXT NOT NULL DEFAULT 'pending', -- pending, completed, failed, refunded
  created_at            TIMESTAMPTZ DEFAULT NOW(),
  updated_at            TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_credit_purchases_user ON public.credit_purchases(user_id);
CREATE INDEX IF NOT EXISTS idx_credit_purchases_sub ON public.credit_purchases(subscription_id);
CREATE INDEX IF NOT EXISTS idx_credit_purchases_status ON public.credit_purchases(status);

-- RLS
ALTER TABLE public.credit_purchases ENABLE ROW LEVEL SECURITY;

-- Users can read their own purchases
CREATE POLICY "Users read own credit_purchases"
  ON public.credit_purchases FOR SELECT
  USING (auth.uid() = user_id);

-- Service role can do everything
CREATE POLICY "Service role all credit_purchases"
  ON public.credit_purchases FOR ALL
  USING (true)
  WITH CHECK (true);

-- Grants
GRANT SELECT ON public.credit_purchases TO authenticated;
GRANT ALL ON public.credit_purchases TO service_role;
