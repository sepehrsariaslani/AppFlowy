CREATE TABLE IF NOT EXISTS public.hambaft_commerce_order (
  order_id UUID PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES public.af_workspace(workspace_id) ON DELETE RESTRICT,
  owner_uid BIGINT NOT NULL REFERENCES public.af_user(uid) ON DELETE RESTRICT,
  plan TEXT NOT NULL CHECK (plan IN ('plus', 'business')),
  billing_period TEXT NOT NULL CHECK (billing_period IN ('monthly', 'yearly')),
  seat_count INTEGER NOT NULL CHECK (seat_count BETWEEN 1 AND 10000),
  amount_rial BIGINT NOT NULL CHECK (amount_rial > 0),
  currency TEXT NOT NULL DEFAULT 'IRR' CHECK (currency = 'IRR'),
  provider TEXT NOT NULL DEFAULT 'zarinpal' CHECK (provider = 'zarinpal'),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paid', 'cancelled', 'failed', 'needs_review')),
  authority TEXT UNIQUE,
  reference_id BIGINT UNIQUE,
  gateway_fee_rial BIGINT CHECK (gateway_fee_rial IS NULL OR gateway_fee_rial >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS hambaft_commerce_order_created_idx
  ON public.hambaft_commerce_order (created_at DESC, order_id DESC);
CREATE INDEX IF NOT EXISTS hambaft_commerce_order_workspace_idx
  ON public.hambaft_commerce_order (workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.hambaft_commerce_subscription (
  subscription_id UUID PRIMARY KEY,
  order_id UUID NOT NULL UNIQUE REFERENCES public.hambaft_commerce_order(order_id) ON DELETE RESTRICT,
  workspace_id UUID NOT NULL REFERENCES public.af_workspace(workspace_id) ON DELETE RESTRICT,
  owner_uid BIGINT NOT NULL REFERENCES public.af_user(uid) ON DELETE RESTRICT,
  plan TEXT NOT NULL CHECK (plan IN ('plus', 'business')),
  billing_period TEXT NOT NULL CHECK (billing_period IN ('monthly', 'yearly')),
  seat_count INTEGER NOT NULL CHECK (seat_count BETWEEN 1 AND 10000),
  status TEXT NOT NULL CHECK (status IN ('active', 'renewed', 'expired', 'cancelled', 'needs_review')),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL CHECK (ends_at > starts_at),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS hambaft_commerce_subscription_workspace_idx
  ON public.hambaft_commerce_subscription (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS hambaft_commerce_subscription_active_idx
  ON public.hambaft_commerce_subscription (ends_at DESC)
  WHERE status = 'active';

CREATE TABLE IF NOT EXISTS public.hambaft_commerce_expense (
  expense_id UUID PRIMARY KEY,
  category TEXT NOT NULL CHECK (length(category) BETWEEN 1 AND 80),
  description TEXT NOT NULL CHECK (length(description) BETWEEN 1 AND 1000),
  amount_rial BIGINT NOT NULL CHECK (amount_rial > 0),
  occurred_at TIMESTAMPTZ NOT NULL,
  created_by_uid BIGINT NOT NULL REFERENCES public.af_user(uid) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  voided_at TIMESTAMPTZ,
  voided_by_uid BIGINT REFERENCES public.af_user(uid) ON DELETE RESTRICT,
  void_reason TEXT,
  CHECK ((voided_at IS NULL) = (voided_by_uid IS NULL)),
  CHECK ((voided_at IS NULL) = (void_reason IS NULL))
);

CREATE INDEX IF NOT EXISTS hambaft_commerce_expense_occurred_idx
  ON public.hambaft_commerce_expense (occurred_at DESC, expense_id DESC);
