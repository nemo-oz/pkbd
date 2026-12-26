import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";

const app = express();
const PORT = 3000;
const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "seasons.json");

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Helper to read seasons
async function readSeasonsData(): Promise<Record<string, any>> {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      return {};
    }
    const content = await fs.promises.readFile(DATA_FILE, "utf-8");
    return JSON.parse(content || "{}");
  } catch (error) {
    console.error("Failed to read seasons file:", error);
    return {};
  }
}

// Helper to write seasons
async function writeSeasonsData(data: Record<string, any>): Promise<boolean> {
  try {
    await fs.promises.writeFile(DATA_FILE, JSON.stringify(data, null, 2), "utf-8");
    return true;
  } catch (error) {
    console.error("Failed to write seasons file:", error);
    return false;
  }
}

// Middleware for parsing JSON
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// --- API Endpoints ---

// Get all seasons
app.get("/api/seasons", async (req, res) => {
  try {
    const seasons = await readSeasonsData();
    res.json({ success: true, seasons });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Save/upload a full seasons list or merge specific seasons
app.post("/api/seasons", async (req, res) => {
  try {
    const { seasons } = req.body;
    if (!seasons || typeof seasons !== "object") {
      return res.status(400).json({ success: false, error: "Invalid data format: 'seasons' object required." });
    }

    const current = await readSeasonsData();
    const updated = { ...current, ...seasons };
    
    const saved = await writeSeasonsData(updated);
    if (saved) {
      res.json({ success: true, seasons: updated });
    } else {
      res.status(500).json({ success: false, error: "Failed to write data to disk." });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Delete a specific season
app.post("/api/seasons/delete", async (req, res) => {
  try {
    const { seasonId } = req.body;
    if (!seasonId) {
      return res.status(400).json({ success: false, error: "Missing 'seasonId'." });
    }

    const current = await readSeasonsData();
    if (current[seasonId]) {
      delete current[seasonId];
      await writeSeasonsData(current);
    }
    res.json({ success: true, seasons: current });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Clear all seasons on the server
app.post("/api/seasons/clear", async (req, res) => {
  try {
    const cleared = {};
    await writeSeasonsData(cleared);
    res.json({ success: true, seasons: cleared });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// --- Vite Middleware or Static Assets Serving ---
async function setupServer() {
  if (process.env.NODE_ENV !== "production") {
    console.log("Starting server in development mode...");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    console.log("Starting server in production mode...");
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server is running on http://localhost:${PORT}`);
  });
}

setupServer();
