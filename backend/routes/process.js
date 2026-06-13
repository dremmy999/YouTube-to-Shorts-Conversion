const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const { downloadVideo } = require("../utils/downloader");
const { transcribeAudio } = require("../utils/transcribe");
const { getClipTimestamps, cutClips } = require("../utils/clipper");

// In-memory job store (use Redis in production)
const jobs = {};

/**
 * POST /api/process
 * Kicks off the full pipeline: download → transcribe → AI → clip
 */
router.post("/process", async (req, res) => {
  const { url } = req.body;

  if (!url || !isValidYouTubeUrl(url)) {
    return res.status(400).json({ error: "Invalid or missing YouTube URL." });
  }

  const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  jobs[jobId] = { status: "queued", progress: 0, message: "Starting...", clips: [] };

  // Respond immediately with jobId
  res.json({ jobId });

  // Run pipeline async
  runPipeline(jobId, url);
});

/**
 * GET /api/status/:jobId
 * Poll this to check job progress
 */
router.get("/status/:jobId", (req, res) => {
  const job = jobs[req.params.jobId];
  if (!job) return res.status(404).json({ error: "Job not found." });
  res.json(job);
});

// ─── Pipeline ────────────────────────────────────────────────────────────────

async function runPipeline(jobId, url) {
  const workDir = path.join(__dirname, "../outputs", jobId);
  fs.mkdirSync(workDir, { recursive: true });

  try {
    // Step 1: Download
    updateJob(jobId, { status: "downloading", progress: 10, message: "Downloading video..." });
    const { videoPath, audioPath } = await downloadVideo(url, workDir);

    // Step 2: Transcribe
    updateJob(jobId, { status: "transcribing", progress: 30, message: "Transcribing audio..." });
    const transcript = await transcribeAudio(audioPath);

    // Step 3: Claude picks moments
    updateJob(jobId, { status: "analyzing", progress: 60, message: "Finding the best moments..." });
    const clipMoments = await getClipTimestamps(transcript);

    // Step 4: Cut clips
    updateJob(jobId, { status: "clipping", progress: 80, message: `Cutting ${clipMoments.length} clips...` });
    const clips = await cutClips(videoPath, clipMoments, workDir, jobId);

    updateJob(jobId, {
      status: "done",
      progress: 100,
      message: "Your clips are ready!",
      clips,
    });
  } catch (err) {
    console.error(`[${jobId}] Pipeline error:`, err.message);
    updateJob(jobId, {
      status: "error",
      progress: 0,
      message: err.message || "Something went wrong.",
    });
  }
}

function updateJob(jobId, updates) {
  jobs[jobId] = { ...jobs[jobId], ...updates };
  console.log(`[${jobId}] ${updates.status}: ${updates.message}`);
}

function isValidYouTubeUrl(url) {
  return /^(https?:\/\/)?(www\.)?(youtube\.com\/(watch\?v=|shorts\/)|youtu\.be\/)[\w-]+/.test(url);
}

module.exports = router;
