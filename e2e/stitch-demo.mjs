#!/usr/bin/env node
// Cuts the organizer and attendee recordings into one demo video, following the
// timeline.json that demo.spec.ts writes. Chain waits marked in the timeline play faster.
//
// Usage: node stitch-demo.mjs [results-dir] [output.mp4]
//   results-dir defaults to ./test-results (searched for timeline.json)
//   output defaults to ./demo/hackodds-demo.mp4
// Needs ffmpeg on PATH.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const resultsDir = resolve(process.argv[2] ?? "test-results");
const output = resolve(process.argv[3] ?? "demo/hackodds-demo.mp4");

function findTimeline(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      const found = findTimeline(path);
      if (found) return found;
    } else if (name === "timeline.json") {
      return path;
    }
  }
  return null;
}

const timelinePath = existsSync(join(resultsDir, "timeline.json")) ? join(resultsDir, "timeline.json") : findTimeline(resultsDir);
if (!timelinePath) {
  console.error(`No timeline.json under ${resultsDir}. Run the test first.`);
  process.exit(1);
}
const baseDir = dirname(timelinePath);
const timeline = JSON.parse(readFileSync(timelinePath, "utf8"));
const segments = timeline.segments ?? [];
if (segments.length === 0) {
  console.error("The timeline has no segments.");
  process.exit(1);
}

const work = join(dirname(output), ".stitch-tmp");
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });

const parts = [];
segments.forEach((segment, i) => {
  const file = timeline.videos?.[segment.video];
  if (!file) return;
  const input = join(baseDir, file);
  if (!existsSync(input)) {
    console.warn(`Skipping segment ${i}: ${input} is missing.`);
    return;
  }
  const duration = segment.end - segment.start;
  if (duration < 0.2) return;
  const part = join(work, `part-${String(i).padStart(3, "0")}.mp4`);
  const speed = segment.speed > 0 ? segment.speed : 1;
  execFileSync(
    "ffmpeg",
    [
      "-hide_banner", "-loglevel", "error", "-y",
      "-ss", segment.start.toFixed(3),
      "-t", duration.toFixed(3),
      "-i", input,
      "-vf", `setpts=PTS/${speed},fps=30,scale=1280:800:force_original_aspect_ratio=decrease,pad=1280:800:(ow-iw)/2:(oh-ih)/2`,
      "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
      part,
    ],
    { stdio: "inherit" },
  );
  parts.push(part);
});

if (parts.length === 0) {
  console.error("No segments could be cut.");
  process.exit(1);
}

const list = join(work, "parts.txt");
writeFileSync(list, parts.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n") + "\n");
mkdirSync(dirname(output), { recursive: true });
execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", output], {
  stdio: "inherit",
});
rmSync(work, { recursive: true, force: true });

const seconds = segments.reduce((sum, s) => sum + (s.end - s.start) / (s.speed > 0 ? s.speed : 1), 0);
console.log(`Wrote ${output} (${parts.length} cuts, about ${Math.round(seconds)} s).`);
