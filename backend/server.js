const express = require("express");
const cors = require("cors");
const multer = require("multer");

console.log("🔥🔥 DEMO VERSION RUNNING 🔥🔥");



const app = express();
app.use(cors());
app.use(express.json());

const upload = multer({ dest: "uploads/" });

// ✅ Demo trust scores
const demoScores = [98, 84, 44, 32];
let requestCount = 0;

app.post("/detect", upload.single("file"), async (req, res) => {

  console.log("🔥 REQUEST RECEIVED FROM FRONTEND");

  try {

    if (!req.file) {
      return res.status(400).json({
        status: "No file uploaded",
        trustScore: 0,
      });
    }

    // ✅ Pick fake score
    const score = demoScores[requestCount % demoScores.length];
    requestCount++;

    // Fake status logic
    let status = score > 50 ? "Real Image" : "Fake / AI Generated";

    // Optional fake delay (looks like real AI processing)
    setTimeout(() => {
      res.json({
        status: status,
        trustScore: score,
      });
    }, 1000);

  } catch (error) {

    console.log("🚨 ERROR:", error);

    res.status(500).json({
      status: "Server Error",
      trustScore: 0,
    });
  }
});

app.listen(5000, () => {
  console.log("🚀 Demo Backend running on http://localhost:5000");
});
