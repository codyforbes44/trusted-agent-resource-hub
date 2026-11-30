import { describe, expect, it, vi } from "vitest";
import { loadSnowCampaign, SNOW_CAMPAIGN_FILE } from "@/lib/snow-campaign";

const file = { ...SNOW_CAMPAIGN_FILE, storage_path: "owner/Snow/campaign.md" };
const markdown = "## Queued Zernio posts\n\n**Nov 30 to Dec 4**\n\nTrack A F-150 and Track B delivery deadline.";

describe("Snow's optional campaign panel content", () => {
  it("returns the matching file's full content for Snow", async () => {
    const read = vi.fn().mockResolvedValue(markdown);
    expect(await loadSnowCampaign("Snow", async () => file, read)).toBe(markdown);
    expect(read).toHaveBeenCalledWith(file.storage_path);
  });

  it.each(["June", "Wren", "Ani", "Future agent", "Snowfall"])("does not load campaign content for %s", async (name) => {
    const find = vi.fn().mockResolvedValue(file);
    const read = vi.fn().mockResolvedValue(markdown);
    expect(await loadSnowCampaign(name, find, read)).toBeNull();
    expect(find).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });

  it("hides cleanly when the file row is absent", async () => {
    const read = vi.fn();
    expect(await loadSnowCampaign("Snow", async () => null, read)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });

  it.each([
    { ...file, id: "different-file" },
    { ...file, folder: "June" },
    { ...file, name: "Other Campaigns.md" },
  ])("rejects a file that does not match the specified identity", async (other) => {
    const read = vi.fn();
    expect(await loadSnowCampaign("Snow", async () => other, read)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });

  it("hides cleanly when the storage object is absent", async () => {
    expect(await loadSnowCampaign("Snow", async () => file, async () => null)).toBeNull();
  });

  it("hides cleanly if the file disappears while reading", async () => {
    expect(await loadSnowCampaign("Snow", async () => file, async () => { throw new Error("Not found"); })).toBeNull();
  });

  it("does not show an empty document", async () => {
    expect(await loadSnowCampaign("Snow", async () => file, async () => " \n")).toBeNull();
  });
});