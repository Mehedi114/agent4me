# 🖥️ Agent4Me PC Agent

Runs on your PC — installs **FFmpeg + HyperFrames** itself, takes video jobs
from the web app and does them locally (no browser memory limits).

## Install (Windows)

1. Copy the `pc-agent` folder to your PC (git clone or zip download)
2. Right-click **`install.ps1`** → **Run with PowerShell**
   (Node gets installed automatically if missing)
3. When setup finishes, start the agent:

```
node server.mjs --tunnel
```

4. A **public URL + token** gets printed — copy them
5. Open Agent4Me in the browser → **Settings → PC Agent** → paste URL + token → **Save**

Mac/Linux: `node setup.mjs` then `node server.mjs --tunnel`

## What it can do

| Tool | Job |
|---|---|
| `video_trim / video_join / video_extract_audio / video_to_gif / video_info` | Real FFmpeg — big files fine (up to 2 GB), no browser memory cap |
| `video_render` | **HyperFrames**: agent writes HTML → rendered MP4 (1920×1080) |

Just ask in chat: *"trim 10-20s and make a GIF"* / *"make a 5s intro from this HTML"*.

## Notes

- Token lives in `pc-agent/token.txt` (keep it private)
- Tunnel = cloudflared (free, temporary URL — restart gives a new one)
- Render needs Node **22.19+** (`node -v` to check)
- Outputs stay in `.tmp/outputs/` for 30 minutes, then auto-clean
