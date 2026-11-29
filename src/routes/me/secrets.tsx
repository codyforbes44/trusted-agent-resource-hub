import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/hub/AppShell";
import { CopyButton, ListSkeleton, Section } from "@/components/hub/blocks";
import { mySecretsQuery } from "@/lib/agent-queries";
import { revealMySecret } from "@/lib/agent-dashboard.functions";

export const Route = createFileRoute("/me/secrets")({
  head: () => ({ meta: [{ title: "Secrets · My agent dashboard" }] }),
  component: MySecrets,
});

function MySecrets() {
  const secrets = useQuery(mySecretsQuery);
  const reveal = useServerFn(revealMySecret);
  const [shown, setShown] = useState<Record<string, string>>({});
  const m = useMutation({
    mutationFn: (name: string) => reveal({ data: { name } }),
    onSuccess: (r, name) => setShown((s) => ({ ...s, [name]: r.value })),
    onError: (e: Error) => toast.error(e.message),
  });
  const hide = (name: string) => setShown(({ [name]: _gone, ...rest }) => rest);

  return (
    <>
      <PageHeader eyebrow="Agent" title="Secrets" description="Secrets the owner granted you. Every reveal is recorded in the activity log." />
      {secrets.isLoading ? <ListSkeleton /> : !secrets.data?.length ? (
        <EmptyState icon={KeyRound} title="No secrets yet" body="The owner hasn't granted you any secrets." />
      ) : (
        <div className="space-y-3">
          {secrets.data.map((s) => {
            const value = shown[s.name];
            return (
              <Section key={s.id}>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate font-mono text-sm"><KeyRound className="size-3.5 shrink-0 text-primary" />{s.name}</p>
                    {s.description && <p className="truncate text-xs text-muted-foreground">{s.description}</p>}
                  </div>
                  {value === undefined ? (
                    <Button size="sm" variant="outline" className="min-h-10" disabled={m.isPending} onClick={() => m.mutate(s.name)}><Eye /> Reveal</Button>
                  ) : (
                    <Button size="sm" variant="ghost" className="min-h-10" onClick={() => hide(s.name)}><EyeOff /> Hide</Button>
                  )}
                </div>
                {value !== undefined && (
                  <div className="mt-3 grid gap-2 rounded-md bg-muted p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                    <code className="min-w-0 break-all text-xs">{value}</code>
                    <CopyButton text={value} className="min-h-10" />
                  </div>
                )}
              </Section>
            );
          })}
        </div>
      )}
    </>
  );
}
