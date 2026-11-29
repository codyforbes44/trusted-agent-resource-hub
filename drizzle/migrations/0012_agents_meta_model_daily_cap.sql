ALTER TABLE public.agents ALTER COLUMN allow_meta_model SET DEFAULT false;
ALTER TABLE public.agents ADD COLUMN meta_model_daily_cap integer NOT NULL DEFAULT 50;
ALTER TABLE public.agents ADD CONSTRAINT agents_meta_model_daily_cap_nonnegative CHECK (meta_model_daily_cap >= 0);
COMMENT ON COLUMN public.agents.meta_model_daily_cap IS 'Maximum ask_meta_model calls per agent per UTC calendar day; 0 disables calls.';