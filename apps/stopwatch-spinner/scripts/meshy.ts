// Generates the spinner model with Meshy's text-to-3D API: a preview task
// (geometry), a refine task (PBR textures) and the GLB download. Generation
// is not deterministic: a new run gives another model, and the frames must be
// baked again from it (scripts/bake.py). model/spinner.glb came from the
// preview task 01a262d9-e143-76d2-a9da-f67d869dbe2e and the refine task
// 01a262da-8f0d-7582-9d6e-34d3563695a7 (2026-12-11), re-exported with
// `bake.py import`.
//
//   MESHY_API_KEY=... bun apps/stopwatch-spinner/scripts/meshy.ts <out.glb>
//   blender -b --factory-startup -P apps/stopwatch-spinner/scripts/bake.py -- import <out.glb>
//
// A run costs 30 Meshy credits (20 preview, 10 refine).
const API = "https://api.meshy.ai/openapi/v2/text-to-3d";

const PREVIEW = {
  mode: "preview",
  prompt:
    "a premium three-lobed fidget spinner toy, flat and perfectly symmetrical, glossy enamel body with smooth rounded edges, " +
    "a polished chrome steel ball bearing ring in the center and a chrome weight ring in each of the three lobes",
  art_style: "realistic",
  ai_model: "latest",
  topology: "triangle",
  target_polycount: 30000,
  symmetry_mode: "on",
  should_remesh: true,
};

const REFINE_TEXTURE =
  "anodized aluminum fidget spinner, glossy cobalt blue metallic body with smooth bevelled edges, " +
  "polished mirror chrome steel ball bearing with silver balls in the center, polished chrome rings lining the three lobe holes";

interface Task {
  id: string;
  status: "PENDING" | "IN_PROGRESS" | "SUCCEEDED" | "FAILED" | "CANCELED" | "EXPIRED";
  progress: number;
  task_error?: { message?: string } | null;
  model_urls?: { glb?: string };
}

const key = process.env.MESHY_API_KEY;
const out = process.argv[2];
if (!key || !out) throw new Error("usage: MESHY_API_KEY=... bun meshy.ts <out.glb>");
const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

async function start(body: object): Promise<string> {
  const response = await fetch(API, { method: "POST", headers, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`meshy: ${response.status} ${await response.text()}`);
  return ((await response.json()) as { result: string }).result;
}

async function finish(id: string): Promise<Task> {
  for (;;) {
    const response = await fetch(`${API}/${id}`, { headers });
    if (!response.ok) throw new Error(`meshy: ${response.status} ${await response.text()}`);
    const task = (await response.json()) as Task;
    console.log(`${id} ${task.status} ${task.progress}%`);
    if (task.status === "SUCCEEDED") return task;
    if (task.status !== "PENDING" && task.status !== "IN_PROGRESS") {
      throw new Error(`meshy: task ${id} ${task.status}: ${task.task_error?.message ?? ""}`);
    }
    await Bun.sleep(5000);
  }
}

const preview = await finish(await start(PREVIEW));
const refined = await finish(
  await start({ mode: "refine", preview_task_id: preview.id, enable_pbr: true, ai_model: "latest", texture_prompt: REFINE_TEXTURE }),
);
const url = refined.model_urls?.glb;
if (!url) throw new Error(`meshy: task ${refined.id} has no GLB`);
await Bun.write(out, await (await fetch(url)).arrayBuffer());
console.log(`${out}: preview ${preview.id}, refine ${refined.id}`);
