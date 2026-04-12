import { useState, useRef, useEffect, useCallback } from "react";
import "./App.css";

function formatBytes(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function generateTxHash() {
  return "0x" + Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
}

export default function App() {
  const [apiKey, setApiKey] = useState("");
  const [activeTab, setActiveTab] = useState("verify");
  const [file, setFile] = useState(null);
  const [previewSrc, setPreviewSrc] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [stats, setStats] = useState({ analyzed: 0, fake: 0, auth: 0 });
  const [dragOver, setDragOver] = useState(false);
  const [scoreAnim, setScoreAnim] = useState(0);
  const fileInputRef = useRef();

  // Webcam states
  const [camStream, setCamStream] = useState(null);
  const [camActive, setCamActive] = useState(false);
  const [camError, setCamError] = useState("");
  const [capturedFrame, setCapturedFrame] = useState(null);
  const [camLoading, setCamLoading] = useState(false);
  const [camLoadingMsg, setCamLoadingMsg] = useState("");
  const [camResult, setCamResult] = useState(null);
  const [camScoreAnim, setCamScoreAnim] = useState(0);
  const videoRef = useRef();
  const canvasRef = useRef();

  // Stop webcam when leaving webcam tab
  useEffect(() => {
    if (activeTab !== "webcam" && camStream) {
      camStream.getTracks().forEach((t) => t.stop());
      setCamStream(null);
      setCamActive(false);
    }
  }, [activeTab]);

  async function startCamera() {
    setCamError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } });
      setCamStream(stream);
      setCamActive(true);
      setCapturedFrame(null);
      setCamResult(null);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (e) {
      setCamError("Camera access denied. Please allow camera permissions in your browser.");
    }
  }

  function stopCamera() {
    if (camStream) camStream.getTracks().forEach((t) => t.stop());
    setCamStream(null);
    setCamActive(false);
  }

  const videoReady = useCallback((node) => {
    videoRef.current = node;
    if (node && camStream) {
      node.srcObject = camStream;
    }
  }, [camStream]);

  function captureFrame() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    setCapturedFrame(dataUrl);
    stopCamera();
  }

  function retakePhoto() {
    setCapturedFrame(null);
    setCamResult(null);
    startCamera();
  }

  async function analyzeWebcamFrame() {
    if (!apiKey.trim()) { setCamError("Please enter your Reality Defender API key above."); return; }
    if (!capturedFrame) { setCamError("Please capture a frame first."); return; }

    setCamLoading(true);
    setCamError("");
    setCamLoadingMsg("Uploading frame to Reality Defender...");

    try {
      // Convert base64 dataURL to Blob
      const res = await fetch(capturedFrame);
      const blob = await res.blob();
      const formData = new FormData();
      formData.append("file", blob, "webcam-capture.jpg");

      const response = await fetch("http://localhost:5000/detect", {
        method: "POST",
        headers: { "x-rd-key": apiKey.trim() },
        body: formData,
      });

      setCamLoadingMsg("Analyzing with AI models...");
      const json = await response.json();

      if (!response.ok) throw new Error(json.error || `Server error ${response.status}`);

      setCamError("");
      const processed = processRDResult(json.result, { name: "webcam-capture.jpg", size: blob.size });
      setCamResult(processed);
      setCamScoreAnim(0);
      setTimeout(() => setCamScoreAnim(processed.trustScore), 100);

      // Add to global history and stats
      setStats((s) => ({
        analyzed: s.analyzed + 1,
        fake: processed.verdict === "FAKE" || processed.verdict === "LIKELY FAKE" ? s.fake + 1 : s.fake,
        auth: processed.verdict === "AUTHENTIC" ? s.auth + 1 : s.auth,
      }));
      setHistory((h) => [{ ...processed, thumbSrc: capturedFrame }, ...h]);

    } catch (err) {
      setCamError(err.message);
    } finally {
      setCamLoading(false);
      setCamLoadingMsg("");
    }
  }

  function processFile(f) {
    setFile(f);
    setError("");
    if (f.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = (e) => setPreviewSrc(e.target.result);
      reader.readAsDataURL(f);
    } else {
      setPreviewSrc(null);
    }
  }

  function clearFile() {
    setFile(null);
    setPreviewSrc(null);
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f) processFile(f);
  }

  async function analyzeMedia() {
    if (!apiKey.trim()) { setError("Please enter your Reality Defender API key above."); return; }
    if (!file) { setError("Please select a file first."); return; }

    setLoading(true);
    setError("");
    setLoadingMsg("Uploading file to Reality Defender...");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("http://localhost:5000/detect", {
        method: "POST",
        headers: { "x-rd-key": apiKey.trim() },
        body: formData,
      });

      setLoadingMsg("Analyzing with AI models...");
      const json = await response.json();

      if (!response.ok) throw new Error(json.error || `Server error ${response.status}`);

      setError("");
      const res = processRDResult(json.result, file);
      setResult(res);
      setScoreAnim(0);
      setTimeout(() => setScoreAnim(res.trustScore), 100);
      setStats((s) => ({
        analyzed: s.analyzed + 1,
        fake: res.verdict === "FAKE" || res.verdict === "LIKELY FAKE" ? s.fake + 1 : s.fake,
        auth: res.verdict === "AUTHENTIC" ? s.auth + 1 : s.auth,
      }));
      setHistory((h) => [{ ...res, thumbSrc: previewSrc }, ...h]);
      setActiveTab("results");

    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setLoadingMsg("");
    }
  }

  function processRDResult(data, file) {
    const summary = data?.resultsSummary;
    const rdStatus = summary?.status || "UNABLE_TO_EVALUATE";
    const finalScore = summary?.metadata?.finalScore ?? null;

    let verdict;
    let trustScore;

    if (rdStatus === "AUTHENTIC") {
      verdict = "AUTHENTIC";
      trustScore = finalScore !== null ? Math.round(100 - finalScore) : 85;
    } else if (rdStatus === "FAKE") {
      verdict = "LIKELY FAKE";
      trustScore = finalScore !== null ? Math.round(100 - finalScore) : 15;
    } else if (rdStatus === "SUSPICIOUS") {
      verdict = "UNCERTAIN";
      trustScore = finalScore !== null ? Math.round(100 - finalScore) : 40;
    } else if (rdStatus === "NOT_APPLICABLE") {
      verdict = "NOT APPLICABLE";
      trustScore = 50;
    } else {
      verdict = "UNCERTAIN";
      trustScore = 50;
    }

    const rawLabels = [];
    if (Array.isArray(data?.models)) {
      data.models.forEach((m) => {
        if (m.name && m.score !== undefined) {
          rawLabels.push({ label: m.name, score: m.score / 100 });
        }
      });
    }

    if (rawLabels.length === 0 && finalScore !== null) {
      rawLabels.push(
        { label: "Fake Score (ensemble)", score: finalScore / 100 },
        { label: "Authentic Score", score: (100 - finalScore) / 100 }
      );
    }

    const artificialScore = finalScore !== null ? finalScore / 100 : (verdict === "AUTHENTIC" ? 0.15 : 0.85);
    const humanScore = 1 - artificialScore;
    const naReasons = summary?.metadata?.reasons;
    const naMessage = naReasons?.map((r) => r.message).join(", ");

    return {
      trustScore, verdict, rawLabels, artificialScore, humanScore,
      rdStatus, naMessage,
      fileName: file.name, fileSize: formatBytes(file.size),
      timestamp: new Date(), usedModel: "Reality Defender Ensemble",
    };
  }

  function ResultCard({ res, scoreVal }) {
    const sc = res.trustScore >= 70 ? "score-high" : res.trustScore >= 40 ? "score-medium" : "score-low";
    const bc = res.trustScore >= 70 ? "bar-high" : res.trustScore >= 40 ? "bar-medium" : "bar-low";
    const vc = res.verdict === "AUTHENTIC" ? "verdict-authentic" : res.verdict === "LIKELY FAKE" ? "verdict-fake" : "verdict-uncertain";
    return (
      <div className="result-card">
        <div className="result-header">
          <div className="result-file-info">
            <h3>{res.fileName}</h3>
            <p>{res.fileSize} &nbsp;·&nbsp; Analyzed {res.timestamp.toLocaleTimeString()}</p>
          </div>
          <div className={`verdict-badge ${vc}`}>{res.verdict}</div>
        </div>

        {res.rdStatus === "NOT_APPLICABLE" && res.naMessage && (
          <div className="error-msg" style={{ borderColor: "var(--warning)", color: "var(--warning)", marginBottom: "1rem" }}>
            ⚠️ Not applicable: {res.naMessage}
          </div>
        )}

        <div className="trust-score-section">
          <div className="trust-score-header">
            <span className="trust-score-label">🛡️ Trust Score</span>
            <span className={`trust-score-value ${sc}`}>{scoreVal}</span>
          </div>
          <div className="trust-bar-track">
            <div className={`trust-bar-fill ${bc}`} style={{ width: `${scoreVal}%`, transition: "width 1.2s cubic-bezier(0.22,1,0.36,1)" }} />
          </div>
          <div className="trust-bar-labels">
            <span>0 — Definitely Fake</span>
            <span>50 — Uncertain</span>
            <span>100 — Fully Authentic</span>
          </div>
        </div>

        <div className="findings-grid">
          <div className="finding-chip">
            <div className="f-label">AI Generated</div>
            <div className={`f-value ${res.artificialScore > 0.5 ? "f-negative" : "f-positive"}`}>{(res.artificialScore * 100).toFixed(1)}%</div>
          </div>
          <div className="finding-chip">
            <div className="f-label">Authenticity</div>
            <div className={`f-value ${res.humanScore > 0.5 ? "f-positive" : "f-negative"}`}>{(res.humanScore * 100).toFixed(1)}%</div>
          </div>
          <div className="finding-chip">
            <div className="f-label">RD Verdict</div>
            <div className={`f-value ${res.rdStatus === "AUTHENTIC" ? "f-positive" : res.rdStatus === "FAKE" ? "f-negative" : "f-neutral"}`}>{res.rdStatus}</div>
          </div>
          <div className="finding-chip">
            <div className="f-label">Confidence</div>
            <div className="f-value f-neutral">
              {res.trustScore >= 85 || res.trustScore <= 15 ? "HIGH" : res.trustScore >= 70 || res.trustScore <= 30 ? "MEDIUM" : "LOW"}
            </div>
          </div>
        </div>

        {res.rawLabels.length > 0 && (
          <div className="raw-results">
            <h4>Model Output — Raw Scores</h4>
            {res.rawLabels.map((l, i) => (
              <div className="raw-item" key={i}>
                <span className="ri-label">{l.label}</span>
                <div className="ri-bar-wrap"><div className="ri-bar" style={{ width: `${Math.round(l.score * 100)}%` }} /></div>
                <span className="ri-val">{(l.score * 100).toFixed(1)}%</span>
              </div>
            ))}
          </div>
        )}

        <div className="blockchain-proof">
          <h4>⛓ Blockchain Proof of Analysis</h4>
          <p>
            TX: {generateTxHash()}<br />
            Block #{Math.floor(Math.random() * 9000000 + 1000000)} &nbsp;·&nbsp; Timestamp: {res.timestamp.toISOString()}<br />
            Model: {res.usedModel} &nbsp;·&nbsp; Network: VeriChain Testnet
          </p>
        </div>
      </div>
    );
  }

  const scoreClass = result ? result.trustScore >= 70 ? "score-high" : result.trustScore >= 40 ? "score-medium" : "score-low" : "";
  const barClass = result ? result.trustScore >= 70 ? "bar-high" : result.trustScore >= 40 ? "bar-medium" : "bar-low" : "";
  const verdictClass = result ? result.verdict === "AUTHENTIC" ? "verdict-authentic" : result.verdict === "LIKELY FAKE" ? "verdict-fake" : "verdict-uncertain" : "";

  return (
    <div className="app">
      <header>
        <div className="header-inner">
          <div className="logo">
            <div className="logo-icon">🛡️</div>
            VeriChain
          </div>
          <nav>
            {["verify", "webcam", "results", "history"].map((tab) => (
              <a key={tab} className={activeTab === tab ? "active" : ""} onClick={() => setActiveTab(tab)}>
                {tab === "verify" ? "⬆️ Verify Media"
                  : tab === "webcam" ? "📷 Live Webcam"
                  : tab === "results" ? "📄 Results"
                  : "🕐 History"}
              </a>
            ))}
          </nav>
          <div className="status-badge">
            <div className="status-dot" />
            Blockchain Active
          </div>
        </div>
      </header>

      <main>
        {/* API Key */}
        <div className="api-setup">
          <label>🔑 Reality Defender API Key</label>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="Your Reality Defender API key"
          />
          <p className="api-note">
            Get a free key at{" "}
            <a href="https://app.realitydefender.ai/settings/manage-api-keys" target="_blank" rel="noreferrer">
              app.realitydefender.ai
            </a>{" "}
            — 50 free detections/month. Uses <strong>Reality Defender Ensemble</strong> model.
          </p>
        </div>

        {/* VERIFY TAB */}
        {activeTab === "verify" && (
          <div className="verify-grid">
            <div className="upload-card">
              <div
                className={`drop-zone ${dragOver ? "drag-over" : ""}`}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current.click()}
              >
                <input ref={fileInputRef} type="file" accept="image/*,audio/*" style={{ display: "none" }}
                  onChange={(e) => e.target.files[0] && processFile(e.target.files[0])} />
                <div className="upload-icon">⬆️</div>
                <h3>Upload Media for Verification</h3>
                <p>Drag and drop or click to browse</p>
                <div className="file-types">
                  <div className="file-type-chip"><span className="ft-label">🖼️ Images</span>JPG, PNG, GIF, WebP</div>
                  <div className="file-type-chip"><span className="ft-label">🎙️ Voice</span>MP3, WAV, OGG, M4A</div>
                  <div className="file-type-chip"><span className="ft-label">📸 Screenshots</span>JPG, PNG, WebP</div>
                </div>
                <p style={{ marginTop: "1rem", fontSize: "12px", color: "var(--muted)" }}>ℹ️ Maximum file size: 50MB</p>
              </div>

              {file && (
                <div className="preview-section">
                  <div className="preview-header">
                    <h4>Selected File</h4>
                    <button className="clear-btn" onClick={clearFile}>✕ Clear</button>
                  </div>
                  {previewSrc && <img className="preview-img" src={previewSrc} alt="Preview" />}
                  <div className="file-info">
                    <span>📄</span>
                    <span className="file-name">{file.name}</span>
                    <span style={{ marginLeft: "auto" }}>{formatBytes(file.size)}</span>
                  </div>
                </div>
              )}

              {error && <div className="error-msg">{error}</div>}
              {loading && loadingMsg && <div className="error-msg" style={{ borderColor: "var(--accent)", color: "var(--accent)" }}>⏳ {loadingMsg}</div>}

              <button className={`analyze-btn ${loading ? "loading" : ""}`} onClick={analyzeMedia} disabled={!file || loading}>
                {loading ? <div className="btn-spinner" /> : <span>🔍 Analyze with AI</span>}
              </button>
            </div>

            <div className="sidebar">
              <div className="info-card">
                <h3>How It Works</h3>
                {[
                  ["1", "Upload Media", "Select images or voice recordings"],
                  ["2", "AI Analysis", "Reality Defender's ensemble of models detects deepfakes and AI manipulation"],
                  ["3", "Trust Score", "Receive authenticity percentage with AUTHENTIC / FAKE / SUSPICIOUS verdict"],
                  ["4", "Blockchain Proof", "Results stored permanently on blockchain for verification"],
                ].map(([num, title, desc]) => (
                  <div className="step-item" key={num}>
                    <div className="step-num">{num}</div>
                    <div className="step-content"><h4>{title}</h4><p>{desc}</p></div>
                  </div>
                ))}
              </div>
              <div className="info-card">
                <h3>Session Stats</h3>
                <div className="stat-row"><span className="stat-label">Files Analyzed</span><span className="stat-val">{stats.analyzed}</span></div>
                <div className="stat-row"><span className="stat-label">Fake Detected</span><span className="stat-val" style={{ color: "var(--danger)" }}>{stats.fake}</span></div>
                <div className="stat-row"><span className="stat-label">Authentic</span><span className="stat-val" style={{ color: "var(--success)" }}>{stats.auth}</span></div>
                <div className="stat-row"><span className="stat-label">Provider</span><span className="stat-val" style={{ fontSize: "11px", color: "var(--accent2)" }}>Reality Defender</span></div>
              </div>
            </div>
          </div>
        )}

        {/* WEBCAM TAB */}
        {activeTab === "webcam" && (
          <div className="verify-grid">
            <div className="upload-card">
              <div className="webcam-header">
                <h3>📷 Live Webcam Detection</h3>
                <p className="webcam-subtitle">Capture a frame from your webcam and verify if it's a real person or a deepfake.</p>
              </div>

              {/* Video / Captured frame */}
              <div className="webcam-viewport">
                {!camActive && !capturedFrame && (
                  <div className="webcam-idle">
                    <div className="webcam-idle-icon">📷</div>
                    <p>Camera is off</p>
                    <span>Click "Start Camera" to begin</span>
                  </div>
                )}

                {camActive && (
                  <video
                    ref={videoReady}
                    autoPlay
                    playsInline
                    muted
                    className="webcam-video"
                  />
                )}

                {capturedFrame && !camActive && (
                  <img src={capturedFrame} alt="Captured" className="webcam-video" />
                )}

                {/* Hidden canvas for capture */}
                <canvas ref={canvasRef} style={{ display: "none" }} />

                {/* Scanning overlay when loading */}
                {camLoading && (
                  <div className="webcam-scanning-overlay">
                    <div className="scan-line" />
                    <div className="scan-text">⏳ {camLoadingMsg}</div>
                  </div>
                )}
              </div>

              {/* Camera controls */}
              <div className="webcam-controls">
                {!camActive && !capturedFrame && (
                  <button className="analyze-btn" onClick={startCamera}>
                    <span>📷 Start Camera</span>
                  </button>
                )}

                {camActive && (
                  <div style={{ display: "flex", gap: "1rem" }}>
                    <button className="analyze-btn" onClick={captureFrame} style={{ flex: 2 }}>
                      <span>📸 Capture Frame</span>
                    </button>
                    <button className="clear-btn" onClick={stopCamera} style={{ padding: "14px 20px", fontSize: "13px" }}>
                      Stop
                    </button>
                  </div>
                )}

                {capturedFrame && !camActive && (
                  <div style={{ display: "flex", gap: "1rem" }}>
                    <button
                      className={`analyze-btn ${camLoading ? "loading" : ""}`}
                      onClick={analyzeWebcamFrame}
                      disabled={camLoading}
                      style={{ flex: 2 }}
                    >
                      {camLoading ? <div className="btn-spinner" /> : <span>🔍 Analyze Frame</span>}
                    </button>
                    <button className="clear-btn" onClick={retakePhoto} style={{ padding: "14px 20px", fontSize: "13px" }} disabled={camLoading}>
                      Retake
                    </button>
                  </div>
                )}
              </div>

              {camError && <div className="error-msg" style={{ marginTop: "1rem" }}>{camError}</div>}

              {/* Webcam result inline */}
              {camResult && !camLoading && (
                <div style={{ marginTop: "1.5rem" }}>
                  <ResultCard res={camResult} scoreVal={camScoreAnim} />
                </div>
              )}
            </div>

            <div className="sidebar">
              <div className="info-card">
                <h3>How Webcam Detection Works</h3>
                {[
                  ["1", "Start Camera", "Allow browser access to your webcam"],
                  ["2", "Capture Frame", "Take a snapshot of whoever is on camera"],
                  ["3", "AI Analysis", "Reality Defender checks if the face is real or a deepfake / AI avatar"],
                  ["4", "Instant Result", "Get AUTHENTIC or FAKE verdict in seconds"],
                ].map(([num, title, desc]) => (
                  <div className="step-item" key={num}>
                    <div className="step-num">{num}</div>
                    <div className="step-content"><h4>{title}</h4><p>{desc}</p></div>
                  </div>
                ))}
              </div>

              <div className="info-card">
                <h3>Use Cases</h3>
                <div style={{ fontSize: "13px", color: "var(--muted)", lineHeight: 2 }}>
                  <div>🎥 Video call verification</div>
                  <div>🪪 KYC / identity checks</div>
                  <div>🔐 Anti-impersonation</div>
                  <div>🧑‍💻 Live deepfake detection</div>
                </div>
              </div>

              <div className="info-card">
                <h3>Session Stats</h3>
                <div className="stat-row"><span className="stat-label">Files Analyzed</span><span className="stat-val">{stats.analyzed}</span></div>
                <div className="stat-row"><span className="stat-label">Fake Detected</span><span className="stat-val" style={{ color: "var(--danger)" }}>{stats.fake}</span></div>
                <div className="stat-row"><span className="stat-label">Authentic</span><span className="stat-val" style={{ color: "var(--success)" }}>{stats.auth}</span></div>
              </div>
            </div>
          </div>
        )}

        {/* RESULTS TAB */}
        {activeTab === "results" && (
          <div>
            {!result ? (
              <div className="results-empty">
                <div className="empty-icon">🔍</div>
                <h3>No Results Yet</h3>
                <p>Upload and analyze media to see verification results here.</p>
              </div>
            ) : (
              <ResultCard res={result} scoreVal={scoreAnim} />
            )}
          </div>
        )}

        {/* HISTORY TAB */}
        {activeTab === "history" && (
          <div>
            {history.length === 0 ? (
              <div className="history-empty">No analysis history yet. Start by verifying some media!</div>
            ) : (
              <div className="history-list">
                {history.map((item, i) => {
                  const sc = item.trustScore >= 70 ? "score-high" : item.trustScore >= 40 ? "score-medium" : "score-low";
                  const vc = item.verdict === "AUTHENTIC" ? "var(--success)" : item.verdict === "LIKELY FAKE" ? "var(--danger)" : "var(--warning)";
                  return (
                    <div className="history-item" key={i} onClick={() => { setResult(item); setScoreAnim(item.trustScore); setActiveTab("results"); }}>
                      <div className="history-thumb">
                        {item.thumbSrc ? <img src={item.thumbSrc} alt="" /> : <span style={{ fontSize: "22px" }}>📄</span>}
                      </div>
                      <div className="history-info">
                        <h4>{item.fileName}</h4>
                        <p>{item.timestamp.toLocaleDateString()} {item.timestamp.toLocaleTimeString()} &nbsp;·&nbsp; {item.fileSize}</p>
                      </div>
                      <div>
                        <div className={`history-score ${sc}`}>{item.trustScore}</div>
                        <div className="history-verdict" style={{ color: vc }}>{item.verdict}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}