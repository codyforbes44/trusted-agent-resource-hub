ALTER TABLE public.hub_api_keys ADD COLUMN agent_id uuid REFERENCES public.agents(id) ON DELETE SET NULL;
CREATE INDEX hub_api_keys_agent_id_idx ON public.hub_api_keys(agent_id);
UPDATE public.hub_api_keys SET agent_id = 'dd9f248d-a3a3-4d69-bc80-8403fe3da531' WHERE name = 'Wren';