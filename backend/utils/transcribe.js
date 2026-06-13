const fs = require("fs");
const path = require("path");
const axios = require("axios");
const FormData = require("form-data");

const ASSEMBLYAI_API_KEY = process.env.ASSEMBLYAI_API_KEY;
const BASE_URL = "https://api.assemblyai.com/v2";

/**
 * Transcribes audio using AssemblyAI.
 * Returns a formatted transcript string with word-level timestamps.
 *
 * @param {string} audioPath - Path to the mp3 file
 * @returns {string} - Full transcript text with timestamps
 */
async function transcribeAudio(audioPath) {
  if (!ASSEMBLYAI_API_KEY) {
    throw new Error("ASSEMBLYAI_API_KEY is not set.");
  }

  // Step 1: Upload audio file to AssemblyAI
  console.log("[AssemblyAI] Uploading audio...");
  const uploadUrl = await uploadAudio(audioPath);

  // Step 2: Submit for transcription
  console.log("[AssemblyAI] Submitting transcription job...");
  const transcriptId = await submitTranscription(uploadUrl);

  // Step 3: Poll until complete
  console.log("[AssemblyAI] Waiting for transcription...");
  const result = await pollTranscription(transcriptId);

  // Step 4: Format transcript with utterances/timestamps for Claude
  return formatTranscript(result);
}

async function uploadAudio(audioPath) {
  const fileStream = fs.createReadStream(audioPath);
  const response = await axios.post(`${BASE_URL}/upload`, fileStream, {
    headers: {
      authorization: ASSEMBLYAI_API_KEY,
      "content-type": "application/octet-stream",
    },
    maxBodyLength: Infinity,
  });
  return response.data.upload_url;
}

async function submitTranscription(audioUrl) {
  const response = await axios.post(
    `${BASE_URL}/transcript`,
    {
      audio_url: audioUrl,
      speaker_labels: false,
      punctuate: true,
      format_text: true,
    },
    {
      headers: {
        authorization: ASSEMBLYAI_API_KEY,
        "content-type": "application/json",
      },
    }
  );
  return response.data.id;
}

async function pollTranscription(transcriptId, maxAttempts = 120) {
  for (let i = 0; i < maxAttempts; i++) {
    await sleep(3000); // poll every 3 seconds

    const response = await axios.get(`${BASE_URL}/transcript/${transcriptId}`, {
      headers: { authorization: ASSEMBLYAI_API_KEY },
    });

    const { status, text, words, error } = response.data;

    if (status === "completed") {
      return response.data;
    }
    if (status === "error") {
      throw new Error(`AssemblyAI transcription error: ${error}`);
    }
    // status is "queued" or "processing" — keep polling
  }
  throw new Error("Transcription timed out after 6 minutes.");
}

/**
 * Formats transcript for Claude: plain text with word-level timestamps injected
 * at sentence-like boundaries so Claude can reason about timing.
 */
function formatTranscript(result) {
  const { text, words } = result;

  if (!words || words.length === 0) return text;

  // Build a version of the transcript with timestamp markers every ~10 words
  let formatted = "";
  words.forEach((word, index) => {
    if (index % 10 === 0) {
      const seconds = (word.start / 1000).toFixed(1);
      formatted += `[${seconds}s] `;
    }
    formatted += word.text + " ";
  });

  return formatted.trim();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = { transcribeAudio };
