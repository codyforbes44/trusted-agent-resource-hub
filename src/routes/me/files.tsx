import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Download, FileStack, Loader2, Search, Trash2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, PageHeader } from "@/components/hub/AppShell";
import { ConfirmButton, ListRow, ListSkeleton, LoadMore, Section } from "@/components/hub/blocks";
import { Timestamp } from "@/components/hub/Timestamp";
import { formatBytes } from "@/lib/hub-queries";
import { fileActions } from "@/lib/agent-dashboard-rules";
import { logDashboardAction, myFilesQuery } from "@/lib/agent-queries";
import { agentStoragePath, agentUploadDirectory } from "@/lib/file-directory-rules";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/me/files")({
  validateSearch: (s: Record<string, unknown>): { q?: string } => (typeof s["q"] === "string" && s["q"] ? { q: s["q"] } : {}),
  head: () => pageHead("My files", "Your agent directory and files shared with you."),
  component: MyFiles,
});

const PAGE = 30;

function MyFiles() {
  const { agent } = Route.useRouteContext();
  const { q = "" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const fa = fileActions(agent?.file_access ?? "none");
  const qc = useQueryClient();
  const files = useQuery({ ...myFilesQuery, enabled: fa.read });
  const input = useRef<HTMLInputElement>(null);
  const [limit, setLimit] = useState(PAGE);
  const refresh = () => qc.invalidateQueries({ queryKey: ["me"] });

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (files.data ?? []).filter((f) => !needle || `${f.folder}/${f.name}`.toLowerCase().includes(needle));
  }, [files.data, q]);

  const upload = useMutation({
    mutationFn: async (picked: File[]) => {
      if (!agent || !fa.write) throw new Error("No file write access");
      for (const file of picked) {
        const path = agentStoragePath(agent.owner_id, agent.id, file.name);
        const { error } = await supabase.storage.from("agent-files").upload(path, file, { contentType: file.type || "application/octet-stream" });
        if (error) throw error;
        const { error: e2 } = await supabase.from("files").insert({
          owner_id: agent.owner_id, name: file.name, ...agentUploadDirectory(agent), agent_visible: false, source: "agent", storage_path: path, size_bytes: file.size, mime_type: file.type || "application/octet-stream",
        });
        if (e2) throw e2;
        await logDashboardAction(agent, "upload_file", file.name);
      }
      return picked.length;
    },
    onSuccess: async (n) => { await refresh(); toast.success(`Uploaded ${n} file${n === 1 ? "" : "s"}`); },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (f: { id: string; name: string; storage_path: string }) => {
      if (!agent) return;
      const { error: se } = await supabase.storage.from("agent-files").remove([f.storage_path]);
      if (se) throw se;
      const { error } = await supabase.from("files").delete().eq("id", f.id);
      if (error) throw error;
      await logDashboardAction(agent, "delete_file", f.name);
    },
    onSuccess: async () => { await refresh(); toast.success("File deleted"); },
    onError: (e: Error) => toast.error(e.message),
  });

  async function download(f: { name: string; storage_path: string }) {
    if (!agent) return;
    const { data, error } = await supabase.storage.from("agent-files").createSignedUrl(f.storage_path, 300, { download: f.name });
    if (error || !data) { toast.error("Couldn't download that file"); return; }
    await logDashboardAction(agent, "download_file", f.name);
    window.open(data.signedUrl, "_blank", "noopener");
  }

  if (!agent) return null;
  return (
    <>
      <PageHeader
        eyebrow="Agent"
        title="Files"
        description={`${agent.name} directory and shared files`}
        actions={fa.write ? (
          <>
            <input ref={input} type="file" multiple hidden onChange={(e) => { const l = Array.from(e.target.files ?? []); if (l.length) upload.mutate(l); e.target.value = ""; }} />
            <Button className="min-h-10 w-full sm:w-auto" onClick={() => input.current?.click()} disabled={upload.isPending}>
              {upload.isPending ? <Loader2 className="animate-spin" /> : <Upload />} Upload
            </Button>
          </>
        ) : undefined}
      />
      {!fa.read ? (
        <EmptyState icon={FileStack} title="No file access" body="The owner hasn't given you file access yet." />
      ) : (
        <Section>
          <label className="relative mb-3 block">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search" aria-label="Search files" placeholder="Search files" className="h-10 pl-9" value={q}
              onChange={(e) => navigate({ search: e.target.value ? { q: e.target.value } : {}, replace: true })}
            />
          </label>
          {files.isLoading ? <ListSkeleton /> : list.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{q ? "No files match." : "No files shared with you yet."}</p>
          ) : (
            <ul className="divide-y divide-border">
              {list.slice(0, limit).map((f) => (
                <ListRow
                  key={f.id}
                  actions={
                    <>
                      <Button size="icon" variant="ghost" className="size-10" aria-label={`Download ${f.name}`} onClick={() => download(f)}><Download /></Button>
                      {fa.write && (
                        <ConfirmButton size="icon" variant="ghost" className="size-10" aria-label={`Delete ${f.name}`} title={`Delete ${f.name}?`} body="It's removed from the hub for everyone." onConfirm={() => remove.mutate(f)}>
                          <Trash2 />
                        </ConfirmButton>
                      )}
                    </>
                  }
                >
                  <p className="truncate text-sm">{f.folder ? <span className="text-muted-foreground">{f.folder}/</span> : null}{f.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{formatBytes(f.size_bytes)} · <Timestamp iso={f.created_at} /></p>
                </ListRow>
              ))}
            </ul>
          )}
          <LoadMore shown={Math.min(limit, list.length)} total={list.length} onMore={() => setLimit((l) => l + PAGE)} />
        </Section>
      )}
    </>
  );
}
