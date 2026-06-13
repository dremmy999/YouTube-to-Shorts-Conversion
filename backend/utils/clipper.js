const { execFile } = require("child_process");
const path = require("path");
const fs = require("fs");
const util = require("util");
const Anthropic = require("@anthropic-ai/sdk");

const execFileAsync = util.promisify(execFile);
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

/**
 * Uses Claude to analyze the transcript and pick the best clip moments.
 *
 * @param {string} transcript - Timestamped transcript text
 * @returns {Array<{ start_time: number, end_time: number, reason: string, title: string }>}
 */
async function getClipTimestamps(transcript) {
  const prompt = `You are a short-form video editor. Analyze this transcript from a YouTube video and identify the 3-5 most engaging moments suitable for vertical short-form clips (e.g., YouTube Shorts, TikTok, Instagram Reels).

Look for moments that are:
- Self-contained (make sense without context)
- High energy, surprising, emotional, or highly informative
- 30–90 seconds long (ideal for Shorts)
- Conversational hooks or strong conclusions

The transcript contains inline timestamps in the format [Xs] indicating the time (in seconds) at that point in the text.

TRANSCRIPT:
${transcript}

Return ONLY a valid JSON array. No markdown, no explanation, no preamble. Example format:
[
  {
    "start_time": 45.0,
    "end_time": 112.0,
    "title": "The surprising statistic",
    "reason": "Speaker drops a counterintuitive fact that hooks viewers immediately."
  }
]`;

  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 1024,
    messages: [{ role: "user", content: prompt }],
  });

  const raw = message.content[0].text.trim();

  // Strip any accidental markdown fences
  const clean = raw.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();

  let clips;
  try {
    clips = JSON.parse(clean);
  } catch (e) {
    throw new Error(`Claude returned invalid JSON: ${raw.slice(0, 200)}`);
  }

  if (!Array.isArray(clips) || clips.length === 0) {
    throw new Error("Claude returned no clip suggestions.");
  }

  // Validate and clamp values
  return clips.map((clip) => ({
    start_time: Math.max(0, parseFloat(clip.start_time)),
    end_time: parseFloat(clip.end_time),
    title: clip.title || "Clip",
    reason: clip.reason || "",
  }));
}

/**
 * Cuts vertical 9:16 clips from the source video using ffmpeg.
 *
 * @param {string} videoPath - Path to downloaded mp4
 * @param {Array} clipMoments - Array of { start_time, end_time, title, reason }
 * @param {string} workDir - Output directory
 * @param {string} jobId - Job identifier
 * @returns {Array<{ title, reason, url, duration }>}
 */
async function cutClips(videoPath, clipMoments, workDir, jobId) {
  const clips = [];

  for (let i = 0; i < clipMoments.length; i++) {
    const { start_time, end_time, title, reason } = clipMoments[i];
    const duration = end_time - start_time;

    if (duration <= 0) {
      console.warn(`Skipping clip ${i + 1}: invalid duration (${duration}s)`);
      continue;
    }

    const filename = `clip_${i + 1}.mp4`;
    const outputPath = path.join(workDir, filename);

    // ffmpeg: crop center to 9:16, scale to 1080x1920
    await execFileAsync("ffmpeg", [
      "-ss", String(start_time),
      "-i", videoPath,
      "-t", String(duration),
      // Crop to 9:16 from center, then scale
      "-vf", "crop=ih*9/16:ih,scale=1080:1920",
      "-c:v", "libx264",
      "-preset", "fast",
      "-crf", "23",
      "-c:a", "aac",
      "-b:a", "128k",
      "-movflags", "+faststart",
      "-y",
      outputPath,
    ]);

    if (fs.existsSync(outputPath)) {
      clips.push({
        title,
        reason,
        url: `/outputs/${jobId}/${filename}`,
        duration: Math.round(duration),
        startTime: start_time,
        endTime: end_time,
      });
    }
  }

  if (clips.length === 0) {
    throw new Error("ffmpeg failed to produce any clips.");
  }

  return clips;
}

module.exports = { getClipTimestamps, cutClips };
