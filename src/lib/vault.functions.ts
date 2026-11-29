import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { encryptSecret, decryptSecret } from "./crypto.server";

const nameSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Use letters, numbers and underscores; start with a letter.");

export const createSecret = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ name: nameSchema, value: z.string().min(1).max(24000), description: z.string().max(500).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const ciphertext = await encryptSecret(data.value);
    const { data: row, error } = await context.supabase
      .from("secrets")
      .insert({ owner_id: context.userId, name: data.name, description: data.description ?? null, ciphertext })
      .select("id, name")
      .single();
    if (error) throw new Error(error.code === "23505" ? "A secret with that name already exists." : error.message);
    return row;
  });

export const updateSecretValue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), value: z.string().min(1).max(24000) }).parse(d))
  .handler(async ({ data, context }) => {
    const ciphertext = await encryptSecret(data.value);
    const { error } = await context.supabase
      .from("secrets")
      .update({ ciphertext, updated_at: new Date().toISOString() })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const revealSecret = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase.from("secrets").select("ciphertext").eq("id", data.id).single();
    if (error || !row) throw new Error("Secret not found.");
    return { value: await decryptSecret(row.ciphertext) };
  });
