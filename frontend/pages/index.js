import { useState, useEffect, useRef } from "react";
import Head from "next/head";
import styles from "../styles/Home.module.css";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000";

const STEPS = [
  { key: "downloading", label: "Downloading video", icon: "⬇" },
  { key: "transcribing", label: "Transcribing audio", icon: "🎙" },
  { key: "analyzing",   label: "Finding best moments", icon: "✦" },
  { key: "clipping",    label: "Cutting clips",        icon: "✂" },
];

export default function Home() {
  const [url, setUrl]           = useState("");
  const [jobId, setJobId]       = useState(null);
  const [job, setJob]           = useState(null);
  const [error, setError]       = useState(null);
  const [loading, setLoading]   = useState(false);
  const pollRef                 = useRef(null);

  // Poll job status
  useEffect(() => {
    if (!jobId) return;

    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/api/status/${jobId}`);
        const data = await res.json();
        setJob(data);
        if (data.status === "done" || data.status === "error") {
          clearInterval(pollRef.current);
          setLoading(false);
        }
      } catch (e) {
        setError("Lost connection to server.");
        clearInterval(pollRef.current);
        setLoading(false);
      }
    }, 2000);

    return () => clearInterval(pollRef.current);
  }, [jobId]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!url.trim()) return;
    setError(null);
    setJob(null);
    setJobId(null);
    setLoading(true);

    try {
      const res = await fetch(`${BACKEND_URL}/api/process`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Server error");
      setJobId(data.jobId);
    } catch (e) {
      setError(e.message);
      setLoading(false);
    }
  }

  function reset() {
    clearInterval(pollRef.current);
    setUrl("");
    setJobId(null);
    setJob(null);
    setError(null);
    setLoading(false);
  }

  const activeStepIndex = STEPS.findIndex((s) => s.key === job?.status);

  return (
    <>
      <Head>
        <title>Shorts Cutter — YouTube → Vertical Clips</title>
        <meta name="description" content="Paste a YouTube URL, get AI-selected short-form clips ready to post." />
        <link rel="icon" href="/favicon.ico" />
      </Head>

      <div className={styles.page}>
        {/* Header */}
        <header className={styles.header}>
          <div className={styles.logo}>
            <span className={styles.logoCut}>✂</span>
            <span>Shorts Cutter</span>
          </div>
          <p className={styles.tagline}>Paste a YouTube URL. Get vertical clips in minutes.</p>
        </header>

        <main className={styles.main}>
          {/* URL Form */}
          {!loading && !job && (
            <section className={styles.inputSection}>
              <form onSubmit={handleSubmit} className={styles.form}>
                <div className={styles.inputRow}>
                  <input
                    type="url"
                    className={styles.urlInput}
                    placeholder="https://youtube.com/watch?v=..."
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    disabled={loading}
                    autoFocus
                  />
                  <button type="submit" className={styles.submitBtn} disabled={loading || !url.trim()}>
                    Make Clips
                  </button>
                </div>
              </form>
              {error && <p className={styles.errorMsg}>⚠ {error}</p>}
              <div className={styles.howItWorks}>
                <span>Downloads</span>
                <span className={styles.arrow}>→</span>
                <span>Transcribes</span>
                <span className={styles.arrow}>→</span>
                <span>AI selects moments</span>
                <span className={styles.arrow}>→</span>
                <span>Cuts to 9:16</span>
              </div>
            </section>
          )}

          {/* Progress */}
          {(loading || (job && job.status !== "done" && job.status !== "error")) && (
            <section className={styles.progressSection}>
              <div className={styles.progressBar}>
                <div
                  className={styles.progressFill}
                  style={{ width: `${job?.progress || 5}%` }}
                />
              </div>
              <div className={styles.steps}>
                {STEPS.map((step, i) => {
                  const isActive  = step.key === job?.status;
                  const isDone    = activeStepIndex > i;
                  return (
                    <div
                      key={step.key}
                      className={`${styles.step} ${isActive ? styles.stepActive : ""} ${isDone ? styles.stepDone : ""}`}
                    >
                      <div className={styles.stepIcon}>
                        {isDone ? "✓" : step.icon}
                      </div>
                      <span>{step.label}</span>
                    </div>
                  );
                })}
              </div>
              <p className={styles.statusMsg}>{job?.message || "Starting pipeline..."}</p>
            </section>
          )}

          {/* Error state */}
          {job?.status === "error" && (
            <section className={styles.errorSection}>
              <p className={styles.bigError}>⚠ {job.message}</p>
              <button onClick={reset} className={styles.resetBtn}>Try Again</button>
            </section>
          )}

          {/* Results */}
          {job?.status === "done" && (
            <section className={styles.results}>
              <div className={styles.resultsHeader}>
                <h2>{job.clips.length} clips ready</h2>
                <button onClick={reset} className={styles.resetBtn}>New Video</button>
              </div>
              <div className={styles.clipsGrid}>
                {job.clips.map((clip, i) => (
                  <ClipCard key={i} clip={clip} index={i} backendUrl={BACKEND_URL} />
                ))}
              </div>
            </section>
          )}
        </main>

        <footer className={styles.footer}>
          <p>Powered by Claude · AssemblyAI · yt-dlp · ffmpeg</p>
        </footer>
      </div>
    </>
  );
}

function ClipCard({ clip, index, backendUrl }) {
  const [previewing, setPreviewing] = useState(false);

  return (
    <div className={styles.clipCard}>
      <div className={styles.clipNumber}>Clip {index + 1}</div>
      <h3 className={styles.clipTitle}>{clip.title}</h3>
      <p className={styles.clipReason}>{clip.reason}</p>
      <div className={styles.clipMeta}>
        <span>{clip.duration}s</span>
        <span>{formatTime(clip.startTime)} → {formatTime(clip.endTime)}</span>
      </div>

      {previewing && (
        <video
          className={styles.clipPreview}
          src={`${backendUrl}${clip.url}`}
          controls
          autoPlay
          playsInline
        />
      )}

      <div className={styles.clipActions}>
        <button
          className={styles.previewBtn}
          onClick={() => setPreviewing((p) => !p)}
        >
          {previewing ? "Hide Preview" : "Preview"}
        </button>
        <a
          className={styles.downloadBtn}
          href={`${backendUrl}${clip.url}`}
          download={`clip_${index + 1}.mp4`}
        >
          ↓ Download
        </a>
      </div>
    </div>
  );
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}
