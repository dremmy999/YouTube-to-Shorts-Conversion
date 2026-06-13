const { execFile } = require("child_process");
const path = require("path");
const fs = require("fs");
const util = require("util");

const execFileAsync = util.promisify(execFile);

/**
 * Downloads a YouTube video using yt-dlp.
 * Returns paths to the downloaded video and extracted audio.
 *
 * @param {string} url - YouTube URL
 * @param {string} workDir - Directory to save files in
 * @returns {{ videoPath: string, audioPath: string }}
 */
async function downloadVideo(url, workDir) {
  const videoPath = path.join(workDir, "video.mp4");
  const audioPath = path.join(workDir, "audio.mp3");

  // Download best video+audio merged into mp4
  await execFileAsync("yt-dlp", [
    "--format", "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best",
    "--merge-output-format", "mp4",
    "--output", videoPath,
    "--no-playlist",
    "--quiet",
    url,
  ]);

  if (!fs.existsSync(videoPath)) {
    throw new Error("Video download failed — file not found after yt-dlp run.");
  }

  // Extract audio as mp3 for transcription
  await execFileAsync("ffmpeg", [
    "-i", videoPath,
    "-q:a", "0",
    "-map", "a",
    "-y",
    audioPath,
  ]);

  if (!fs.existsSync(audioPath)) {
    throw new Error("Audio extraction failed.");
  }

  return { videoPath, audioPath };
}

module.exports = { downloadVideo };
