import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { AgentRow, FileRow } from "@/lib/hub-queries";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function FileSharingDialog({ file, agents, onClose }: { file: FileRow | null; agents: AgentRow[]; onClose: () => void }) {
  const qc = useQueryClient();
  const share = useMutation({
    mutationFn: async ({ agentId, allowed }: { agentId: string; allowed: boolean }) => {
      if (!file) return;
      if (allowed) {
        const { data: user } = await supabase.auth.getUser();
        if (!user.user) throw new Error("Not signed in");
        const { error } = await supabase.from("file_agent_shares").insert({ file_id: file.id, agent_id: agentId, owner_id: user.user.id });
        if (error) throw error;
      } else {
        const { error } = await supabase.from("file_agent_shares").delete().eq("file_id", file.id).eq("agent_id", agentId);
        if (error) throw error;
      }
    },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["files"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={!!file} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share {file?.name}</DialogTitle>
          <DialogDescription>{file?.agents?.name ?? "Owner / unassigned"} directory · existing file access limits still apply.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          {agents.map((agent) => {
            const own = file?.agent_id === agent.id;
            const globallyShared = file?.agent_id === null && file.agent_visible;
            const checked = own || globallyShared || !!file?.file_agent_shares.some((s) => s.agent_id === agent.id);
            return (
              <label key={agent.id} className="flex min-h-12 items-center gap-3 rounded px-2 text-sm">
                <Checkbox checked={checked} disabled={own || globallyShared || agent.revoked || share.isPending} onCheckedChange={(value) => share.mutate({ agentId: agent.id, allowed: value === true })} aria-label={`Share with ${agent.name}`} />
                <span className="min-w-0 flex-1 truncate">{agent.name}</span>
                <span className="text-xs text-muted-foreground">{own ? "Own directory" : globallyShared ? "Shared with all" : agent.revoked ? "Revoked" : agent.file_access === "none" ? "No file access" : ""}</span>
              </label>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}