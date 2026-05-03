# Southeastern Public Safety Group — Homepage

## Overview
Static HTML/CSS/JS prototype handed off from Claude Design. The primary page is `index.html` at the project root, which uses React + Babel via CDN and references local assets in `project/assets/` and `project/uploads/`.

## Project Structure
- `index.html` — main homepage (entry point)
- `project/` — design bundle: alternate HTML versions, assets, uploads, and `tweaks-panel.jsx`
- `chats/` — original Claude Design conversation transcripts
- `server.js` — minimal Node.js static file server (no dependencies)

## Running Locally
The "Start application" workflow runs `node server.js`, serving the project root on port 5000 (host `0.0.0.0`). Cache headers are disabled for development.

## Deployment
Configured as an autoscale deployment running `node server.js`.
