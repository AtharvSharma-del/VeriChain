const express = require("express");
const cors = require("cors");
const multer = require("multer");
const fetch = require("node-fetch");
const fs = require("fs");

const app = express();
app.use(cors());
app.use(express.json());

const upload = multer({ dest: "uploads/" });

const RD_BASE = "https://api.prd.realitydefender.xyz";

async function getPresignedUrl(fileName, apiKey) {
  const res = await fetch(`${RD_BASE}/api/files/aws-presigned`, {
    method: "POST",
    headers: {
      "X-API-KEY": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ fileName }),
  });
  if (res.status === 401) throw new Error("INVALID_KEY");
  if (!res.ok) throw new Error(`Presign failed: HTTP ${res.status}`);

  const data = await res.json();
  console.log("[VeriChain] Presigned response:", JSON.stringify(data));

  const inner = data?.response || data;
  const presignedUrl = inner.signedUrl || inner.url || inner.uploadUrl;

  if (!presignedUrl) throw new Error("No signedUrl in presign response: " + JSON.stringify(data));

  // Extract requestId from S3 URL path: .../org_XXXXX/UUID.ext
  let requestId = inner.requestId || inner.request_id || inner.id;
  if (!requestId) {
    try {
      const urlPath = new URL(presignedUrl).pathname;
      const parts = urlPath.split("/");
      const fileWithExt = parts[parts.length - 1];
      requestId = fileWithExt.replace(/\.[^.]+$/, "");
      console.log("[VeriChain] Extracted requestId from URL path:", requestId);
    } catch (e) {
      throw new Error("Could not extract requestId from presign response");
    }
  }

  return { presignedUrl, requestId };
}

async function uploadToS3(presignedUrl, fileBuffer, mimeType) {
  const res = await fetch(presignedUrl, {
    method: "PUT",
    headers: { "Content-Type": mimeType || "application/octet-stream" },
    body: fileBuffer,
  });
  if (!res.ok) throw new Error(`S3 upload failed: HTTP ${res.status}`);
  console.log("[VeriChain] ✅ File uploaded to S3 successfully");
}

async function pollForResult(requestId, apiKey) {
  const maxAttempts = 30;   // up to 60 seconds
  const delayMs = 2000;

  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((r) => setTimeout(r, delayMs));
    console.log(`[VeriChain] Polling attempt ${i + 1}/${maxAttempts}`);

    const res = await fetch(`${RD_BASE}/api/media/users/${requestId}`, {
      headers: {
        "X-API-KEY": apiKey,
        "Content-Type": "application/json",
      },
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Poll failed: HTTP ${res.status} — ${body}`);
    }

    const data = await res.json();
    const status = data?.resultsSummary?.status;
    const finalScore = data?.resultsSummary?.metadata?.finalScore;

    console.log(`[VeriChain] Status: ${status} | finalScore: ${finalScore}`);

    // ✅ Only resolve when we have a real final status AND finalScore is not null
    // Also accept NOT_APPLICABLE and UNABLE_TO_EVALUATE as terminal states
    const terminalStatuses = ["AUTHENTIC", "FAKE", "SUSPICIOUS", "NOT_APPLICABLE", "UNABLE_TO_EVALUATE"];

    if (terminalStatuses.includes(status)) {
      // For AUTHENTIC/FAKE/SUSPICIOUS, wait for finalScore too
      if (status === "AUTHENTIC" || status === "FAKE" || status === "SUSPICIOUS") {
        if (finalScore !== null && finalScore !== undefined) {
          console.log("[VeriChain] ✅ Got final result:", status, finalScore);
          return data;
        }
        // Status is terminal but score not ready yet — keep polling
        console.log("[VeriChain] Status terminal but finalScore null, waiting...");
        continue;
      }
      // NOT_APPLICABLE / UNABLE_TO_EVALUATE — return as-is
      console.log("[VeriChain] ✅ Terminal status:", status);
      return data;
    }
  }

  throw new Error("Timed out waiting for Reality Defender result (60s)");
}

app.post("/detect", upload.single("file"), async (req, res) => {
  console.log("🔥 REQUEST RECEIVED FROM FRONTEND");

  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });

    const apiKey = req.headers["x-rd-key"];
    if (!apiKey) return res.status(400).json({ error: "No Reality Defender API key provided" });

    const fileBuffer = fs.readFileSync(req.file.path);
    const mimeType = req.file.mimetype;
    const fileName = req.file.originalname;

    console.log("[VeriChain] Requesting presigned URL for:", fileName);
    const { presignedUrl, requestId } = await getPresignedUrl(fileName, apiKey);
    console.log("[VeriChain] Using requestId:", requestId);

    await uploadToS3(presignedUrl, fileBuffer, mimeType);

    const result = await pollForResult(requestId, apiKey);

    fs.unlinkSync(req.file.path);
    res.json({ result, requestId });

  } catch (err) {
    console.log("🚨 ERROR:", err.message);
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    if (err.message === "INVALID_KEY") {
      return res.status(401).json({ error: "Invalid Reality Defender API key" });
    }
    res.status(500).json({ error: err.message });
  }
});

app.listen(5000, () => {
  console.log("🚀 VeriChain Backend running on http://localhost:5000");
});