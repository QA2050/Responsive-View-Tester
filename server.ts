import express from "express";
import { createServer as createViteServer } from "vite";
import axios from "axios";

async function startServer() {
  const app = express();
  const PORT = 3000;

  // API Route to proxy screenshots
  app.get("/api/screenshot", async (req, res) => {
    const { url, width, height } = req.query;

    if (!url) {
      return res.status(400).json({ error: "URL is required" });
    }

    try {
      // Using Microlink API to get a real screenshot
      // We pass the viewport dimensions to match the device
      const screenshotUrl = `https://api.microlink.io?url=${encodeURIComponent(url as string)}&screenshot=true&meta=false&embed=screenshot.url&viewport.width=${width || 1280}&viewport.height=${height || 800}`;
      
      const response = await axios.get(screenshotUrl, {
        responseType: 'arraybuffer'
      });

      res.setHeader('Content-Type', 'image/png');
      res.send(response.data);
    } catch (error) {
      console.error("Screenshot proxy error:", error);
      res.status(500).json({ error: "Failed to capture screenshot" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static("dist"));
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
