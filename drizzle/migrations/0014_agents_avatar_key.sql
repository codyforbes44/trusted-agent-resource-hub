ALTER TABLE public.agents ADD COLUMN IF NOT EXISTS avatar_key text;
UPDATE public.agents SET avatar_key = 'june' WHERE id = 'c2be20f4-036d-40d4-a33b-c08fc191d9b6';
UPDATE public.agents SET avatar_key = 'snow' WHERE id = 'd1b46c2f-ef1a-4d54-8c65-9dc66f6f5c5e';
UPDATE public.agents SET avatar_key = 'wren' WHERE id = 'dd9f248d-a3a3-4d69-bc80-8403fe3da531';
ALTER TABLE public.agents ADD CONSTRAINT agents_avatar_key_format CHECK (avatar_key IS NULL OR avatar_key ~ '^[a-z0-9-]{1,40}$');