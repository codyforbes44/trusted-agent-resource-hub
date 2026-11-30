export const SNOW_CAMPAIGN_FILE = {
  id: "ea61e222-63ac-4ee8-8824-ff638f572983",
  folder: "Snow",
  name: "Woody Ford Campaigns.md",
} as const;

type CampaignFile = { id: string; folder: string; name: string; storage_path: string };

export function isSnowAgent(agentName: string) {
  return agentName.trim().toLowerCase() === "snow";
}

/** Optional owner-only profile content; no agent grants are consulted or changed. */
export async function loadSnowCampaign(
  agentName: string,
  findFile: () => Promise<CampaignFile | null>,
  readFile: (storagePath: string) => Promise<string | null>,
): Promise<string | null> {
  if (!isSnowAgent(agentName)) return null;
  try {
    const file = await findFile();
    if (!file || file.id !== SNOW_CAMPAIGN_FILE.id || file.folder !== SNOW_CAMPAIGN_FILE.folder || file.name !== SNOW_CAMPAIGN_FILE.name) return null;
    const content = await readFile(file.storage_path);
    return content?.trim() ? content : null;
  } catch {
    // A removed row/object must not turn the entire agent profile into an error.
    return null;
  }
}