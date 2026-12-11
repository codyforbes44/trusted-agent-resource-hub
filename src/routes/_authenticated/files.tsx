import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { LoadMore } from "@/components/hub/blocks";
import { toast } from "sonner";
import { useWebMCP } from "use-webmcp-tool";
import { Eye, FileStack, FileText, Folder, Image as ImageIcon, Loader2, MoreHorizontal, Pencil, Search, Share2, Trash2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { agentsQuery, filesQuery, formatBytes, type FileRow } from "@/lib/hub-queries";
import { agentStoragePath, agentUploadDirectory } from "@/lib/file-directory-rules";
import { FileSharingDialog } from "@/components/hub/FileSharingDialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { pageHead } from "@/lib/head";
import { runWebMCPTool } from "@/lib/webmcp-telemetry";
import { PageHeader, EmptyState } from "@/components/hub/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { mergeSearch } from "@/lib/search";
import { Badge } from "@/components/ui/badge";
import { fileSourceLabel } from "@/lib/instruction-rules";
import { logOwnerAction } from "@/lib/owner-activity";

export const Route = createFileRoute("/_authenticated/files")({
  validateSearch: (s: Record<string, unknown>): { q?: string; folder?: string; directory?: string } => {
    const out: { q?: string; folder?: string; directory?: string } = {};
    if (typeof s["q"] === "string") out.q = s["q"];
    if (typeof s["folder"] === "string") out.folder = s["folder"];
    if (typeof s["directory"] === "string") out.directory = s["directory"];
    return out;
  },
  head: () => pageHead("Files", "Upload and control which files your agents can read."),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(filesQuery), context.queryClient.ensureQueryData(agentsQuery)]),
  component: FilesPage,
});


function FilesPage() {
  const { data: files } = useSuspenseQuery(filesQuery);
  const { data: agents } = useSuspenseQuery(agentsQuery);
  const { q, folder, directory } = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [uploadFolder, setUploadFolder] = useState("");
  const [uploadAgentId, setUploadAgentId] = useState("unassigned");
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ file: FileRow; url: string; text?: string } | null>(null);
  const [renaming, setRenaming] = useState<FileRow | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleting, setDeleting] = useState<FileRow | null>(null);
  const [limit, setLimit] = useState(50);

  const folders = useMemo(() => Array.from(new Set(files.map((f) => f.folder).filter(Boolean))).sort(), [files]);
  const visible = files.filter(
    (f) => (directory === undefined || (directory === "unassigned" ? f.agent_id === null : f.agent_id === directory)) && (folder === undefined || f.folder === folder) && (!q || f.name.toLowerCase().includes(q.toLowerCase())),
  );

  const refresh = () => qc.invalidateQueries({ queryKey: ["files"] });

  const upload = useMutation({
    mutationFn: async (list: File[]) => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const targetAgent = agents.find((a) => a.id === uploadAgentId);
      for (const file of list) {
        const path = targetAgent ? agentStoragePath(u.user.id, targetAgent.id, file.name) : `${u.user.id}/${crypto.randomUUID()}-${file.name}`;
        const { error } = await supabase.storage.from("agent-files").upload(path, file, { contentType: file.type || "application/octet-stream" });
        if (error) throw error;
        const { error: e2 } = await supabase.from("files").insert({
          owner_id: u.user.id,
          name: file.name,
          ...(targetAgent ? agentUploadDirectory(targetAgent, uploadFolder || undefined) : { agent_id: null, folder: uploadFolder.trim() }),
          storage_path: path,
          size_bytes: file.size,
          mime_type: file.type || "application/octet-stream",
          // Manual owner uploads stay visible; machine-created files do not.
          agent_visible: true,
          source: "manual",
        });
        if (e2) throw e2;
      }
      return list.length;
    },
    onSuccess: async (n) => {
      await refresh();
      toast.success(`Uploaded ${n} file${n === 1 ? "" : "s"}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const update = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: { name?: string; agent_visible?: boolean } }) => {
      const { error } = await supabase.from("files").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
      if (patch.agent_visible !== undefined) {
        const file = files.find((f) => f.id === id);
        await logOwnerAction(
          patch.agent_visible ? "file made agent-visible" : "file hidden from agents",
          file?.name ?? id,
          file ? `source: ${fileSourceLabel(file.source)}` : undefined,
        );
      }
    },
    onSettled: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (f: FileRow) => {
      await supabase.storage.from("agent-files").remove([f.storage_path]);
      const { error } = await supabase.from("files").delete().eq("id", f.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await refresh();
      toast.success("File deleted");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function openPreview(f: FileRow) {
    const { data, error } = await supabase.storage.from("agent-files").createSignedUrl(f.storage_path, 300);
    if (error || !data) {
      toast.error("Could not open preview");
      return;
    }
    let text: string | undefined;
    if (f.mime_type.startsWith("text/") || /json|xml|yaml|csv|markdown/.test(f.mime_type)) {
      text = await fetch(data.signedUrl).then((r) => r.text()).then((t) => t.slice(0, 50_000));
    }
    setPreview({ file: f, url: data.signedUrl, ...(text !== undefined ? { text } : {}) });
  }

  function setFilter(next: { q?: string | undefined; folder?: string | undefined }) {
    if (next.folder !== undefined && next.folder !== "" && !folders.includes(next.folder)) {
      throw new Error(`Unknown folder; expected one of: ${folders.join(", ") || "(none)"}`);
    }
    return navigate({ to: ".", search: (prev) => mergeSearch(prev, next) });
  }

  useWebMCP({
    name: "list_visible_files",
    description: "List the files currently shown on the Files screen, respecting the active search and folder filter.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: () =>
      runWebMCPTool("list_visible_files", () =>
        visible.length === 0
          ? "No files shown."
          : visible.map((f) => `${f.id}: ${f.folder ? f.folder + "/" : ""}${f.name} (${formatBytes(f.size_bytes)}, directory: ${f.agents?.name ?? "Owner / unassigned"})`).join("\n"),
      ),
  });

  useWebMCP({
    name: "filter_files",
    description: "Change which files are shown: a name search and/or a folder. Pass empty strings to clear.",
    inputSchema: {
      type: "object",
      properties: {
        search: { type: "string", description: "Name search text; empty string clears it." },
        folder: { type: "string", description: "Folder name to show; empty string shows all folders." },
      },
      additionalProperties: false,
    },
    execute: (args: { search?: string; folder?: string }) =>
      runWebMCPTool("filter_files", async () => {
        if (args.search !== undefined && typeof args.search !== "string") throw new Error("search must be a string.");
        if (args.folder !== undefined && typeof args.folder !== "string") throw new Error("folder must be a string.");
        const next: { q?: string | undefined; folder?: string | undefined } = {};
        if (args.search !== undefined) next.q = args.search || undefined;
        if (args.folder !== undefined) next.folder = args.folder || undefined;
        await setFilter(next);
        return "Filter updated.";
      }),
  });

  return (
    <>
      <PageHeader
        eyebrow="Resources"
        title="Files"
        description="Agent directories and owner files"
        actions={
          <Button className="min-h-10 w-full sm:w-auto" onClick={() => inputRef.current?.click()} disabled={upload.isPending}>
            {upload.isPending ? <Loader2 className="animate-spin" /> : <Upload />} Upload
          </Button>
        }
      />
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          const list = Array.from(e.target.files ?? []);
          if (list.length) upload.mutate(list);
          e.target.value = "";
        }}
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const list = Array.from(e.dataTransfer.files);
          if (list.length) upload.mutate(list);
        }}
        className={cn(
          "mb-6 grid grid-cols-1 items-center gap-3 rounded-lg border border-dashed p-3 transition-colors md:grid-cols-[minmax(0,1fr)_200px_200px] md:p-5",
          drag ? "border-primary bg-primary/5" : "bg-card/40",
        )}
      >
        <div className="hidden items-center gap-3 text-sm text-muted-foreground md:flex">
          <Upload className="size-5 shrink-0" />
          <span>Drop files here to upload{uploadFolder.trim() ? <> into <span className="font-mono text-foreground">{uploadFolder.trim()}</span></> : null}.</span>
        </div>
        <Select value={uploadAgentId} onValueChange={setUploadAgentId}>
          <SelectTrigger className="h-10" aria-label="Upload directory"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="unassigned">Owner / unassigned</SelectItem>
            {agents.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Input aria-label="Upload into folder" className="h-10" placeholder="Subfolder (optional)" value={uploadFolder} onChange={(e) => setUploadFolder(e.target.value)} />
      </div>

      <div className="mb-4">
        <Select value={directory ?? "all"} onValueChange={(value) => navigate({ to: ".", search: (prev) => mergeSearch(prev, { directory: value === "all" ? undefined : value }), replace: true })}>
          <SelectTrigger aria-label="Filter by agent directory" className="h-10 sm:w-64"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All directories</SelectItem>
            <SelectItem value="unassigned">Owner / unassigned</SelectItem>
            {agents.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="mb-4 space-y-2 sm:flex sm:items-center sm:gap-2 sm:space-y-0">
        <div className="relative w-full shrink-0 sm:w-64">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search files"
            className="h-10 pl-8"
            placeholder="Search files"
            value={q ?? ""}
            onChange={(e) => navigate({ to: ".", search: (prev) => mergeSearch(prev, { q: e.target.value || undefined }), replace: true })}
          />
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
        <FolderChip active={folder === undefined} onClick={() => setFilter({ folder: undefined })}>All</FolderChip>
        {folders.map((f) => (
          <FolderChip key={f} active={folder === f} onClick={() => setFilter({ folder: f })}>
            <Folder className="size-3" /> {f}
          </FolderChip>
        ))}
        </div>
      </div>

      {files.length === 0 ? (
        <EmptyState icon={FileStack} title="No files yet" body="Upload documents, data or images that your agents should be able to read." action={<Button size="sm" onClick={() => inputRef.current?.click()}><Upload /> Upload a file</Button>} />
      ) : visible.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">No files match this filter.</p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {visible.slice(0, limit).map((f) => (
            <li key={f.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-2 px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3">
              {f.mime_type.startsWith("image/") ? <ImageIcon className="size-4 text-muted-foreground" /> : <FileText className="size-4 text-muted-foreground" />}
              <button className="min-h-10 min-w-0 text-left" onClick={() => openPreview(f)}>
                <p className="truncate text-sm hover:text-primary">{f.name}</p>
                <p className="truncate font-mono text-[11px] text-muted-foreground">
                  {f.folder ? `${f.folder}/ · ` : ""}{formatBytes(f.size_bytes)} · {f.mime_type}
                </p>
                <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                  <Badge variant="outline" className="shrink-0 px-1.5 py-0 font-mono text-[10px] font-normal">{fileSourceLabel(f.source)}</Badge>
                  <span className="truncate">{f.agents?.name ?? "Owner / unassigned"}{f.agent_id ? " directory" : ""}</span>
                </p>
              </button>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className={cn("w-16 text-right font-mono text-[10px]", !f.agent_id && f.agent_visible && "text-primary")}>{f.agent_id ? "Private" : f.agent_visible ? "Shared all" : "Owner only"}</span>
                <Switch
                  checked={f.agent_visible}
                  disabled={f.agent_id !== null}
                  onCheckedChange={(v) => update.mutate({ id: f.id, patch: { agent_visible: v } })}
                  aria-label={`Share unassigned file ${f.name} with all agents`}
                />
              </label>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="size-10" aria-label={`Actions for ${f.name}`}><MoreHorizontal /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => openPreview(f)}><Eye /> Preview</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setSharingId(f.id)}><Share2 /> Share with agents</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => { setRenaming(f); setRenameValue(f.name); }}><Pencil /> Rename</DropdownMenuItem>
                  <DropdownMenuItem className="text-destructive" onSelect={() => setDeleting(f)}><Trash2 /> Delete</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
      )}
      {visible.length > 0 && <LoadMore shown={Math.min(limit, visible.length)} total={visible.length} onMore={() => setLimit((l) => l + 50)} />}

      <FileSharingDialog file={files.find((f) => f.id === sharingId) ?? null} agents={agents} onClose={() => setSharingId(null)} />
      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader><DialogTitle className="truncate">{preview?.file.name}</DialogTitle></DialogHeader>
          {preview && (
            preview.file.mime_type.startsWith("image/") ? (
              <img src={preview.url} alt={preview.file.name} className="max-h-[70vh] w-full rounded object-contain" />
            ) : preview.file.mime_type === "application/pdf" ? (
              <iframe src={preview.url} title={preview.file.name} className="h-[70vh] w-full rounded border" />
            ) : preview.text !== undefined ? (
              <pre className="max-h-[70vh] overflow-auto rounded bg-background p-4 font-mono text-xs">{preview.text}</pre>
            ) : (
              <p className="text-sm text-muted-foreground">No preview for this file type. <a className="text-primary underline" href={preview.url} target="_blank" rel="noreferrer">Download</a></p>
            )
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!renaming} onOpenChange={(o) => !o && setRenaming(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Rename file</DialogTitle></DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!renaming || !renameValue.trim()) return;
              update.mutate({ id: renaming.id, patch: { name: renameValue.trim() } }, { onSuccess: () => setRenaming(null) });
            }}
            className="space-y-4"
          >
            <Input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} autoFocus />
            <Button type="submit" disabled={update.isPending}>Save</Button>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>The file is removed for good, and agents will no longer be able to read it.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleting && remove.mutate(deleting)}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function FolderChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 font-mono text-xs transition-colors",
        active ? "border-primary/50 bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
