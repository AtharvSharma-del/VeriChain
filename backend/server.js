const express = require("express");
const cors = require("cors");
const multer = require("multer");
const fs = require("fs");

console.log("🔥 NEW BACKEND FILE LOADED");

const app = express();
app.use(cors());

const upload = multer({ dest: "uploads/" });

const HF_TOKEN = "YOUR_TOKEN";

const MODEL_URL =
"https://api-inference.huggingface.co/models/nateraw/vit-base-beans";


app.post("/detect", upload.single("file"), async (req, res) => {

    console.log("🔥 REQUEST RECEIVED FROM FRONTEND");

    try {

        const fileBuffer = fs.readFileSync(req.file.path);

        console.log("🤖 Calling HuggingFace AI...");

        // ✅ UPDATED BLOCK
        const response = await fetch(MODEL_URL, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${HF_TOKEN}`
            },
            body: fileBuffer
        });

        const text = await response.text();

        console.log("RAW RESPONSE:", text);

        const result = JSON.parse(text);
        // ✅ END UPDATED BLOCK

        console.log("✅ AI RESULT:", result);

        let trustScore = 50;
        let status = "Unknown";

        if (Array.isArray(result) && result.length > 0) {

            const bestPrediction = result.reduce((prev, current) =>
                (prev.score > current.score) ? prev : current
            );

            const confidence = Math.round(bestPrediction.score * 100);

            if (bestPrediction.label.toLowerCase().includes("real")) {
                status = "Real Image";
                trustScore = confidence;
            } else {
                status = "Fake / AI Generated";
                trustScore = 100 - confidence;
            }
        }

        res.json({
            status: status,
            trustScore: trustScore
        });

    } catch (error) {

        console.log("🚨 ERROR:", error);

        res.json({
            status: "AI Error",
            trustScore: 0
        });
    }
});

app.listen(5000, () => {
    console.log("🚀 Backend running on port 5000");
});
