# Drawing Studio — Architectural Design Document

## 1. System Topology & Philosophy
Drawing Studio is an open-standard, cross-platform vector illustration and motion graphics environment engineered around a single unified TypeScript codebase. It eliminates the boundary between visual design tools and code-driven SVG manipulation by maintaining a deterministic, bidirectional Virtual SVG AST (Abstract Syntax Tree).

```mermaid
flowchart TB
  TopBar["Drawing Studio Top Bar<br/>Wordmark · File / Edit / Plugins / Help · Studio / Split / XML"]

  subgraph Workspace["Interactive Workspace"]
    direction LR
    LeftDock["Left Dock<br/>• Vector Tools (V, A, P, R, H, Z)<br/>• Plugin Tools<br/>• Document Layers"]
    Hierarchy["SVG Hierarchy Panel<br/>• Recursive DOM Tree<br/>• Drag &amp; Drop Reparenting<br/>• Node ID &amp; Attributes"]
    Canvas["Universal Canvas<br/>• Viewport Scale &amp; Pan<br/>• Interactive Rulers &amp; Snap Guides<br/>• Marquee Selection &amp; Bezier Edit"]
    XmlPane["XML Source Pane<br/>• Live DOMParser Validation<br/>• Bidirectional AST Sync"]
    RightDock["Right Dock<br/>• Alignment &amp; Bounds<br/>• Fill / Stroke / Text<br/>• Plugin Effects"]
  end

  Timeline["Motion Graphics Keyframe Timeline<br/>Play/Pause · Scrubbing · Keyframe Diamonds · Easing Curves"]

  TopBar --> Workspace
  Workspace --> Timeline
  Canvas <--> XmlPane
  Hierarchy <--> Canvas
```

---

## 2. Core Architectural Pillars

### A. The Virtual SVG AST Pipeline
Rather than directly querying or modifying mutable DOM nodes, Drawing Studio manages an immutable tree of SvgNode objects:
- **Serialization**: `nodesToSvgString(nodes, canvasSettings)` transforms the AST into clean, standard SVG markup.
- **Deserialization**: `svgStringToNodes(svgString)` uses a sandboxed DOMParser to extract elements, viewBox bounds, and styling into the AST.
- **Reconciliation**: When visual tools mutate elements, the AST updates instantly, emitting debounced snapshots to history and reflecting in the XML editor.

### B. Live Bidirectional XML Synchronization
The editor supports three simultaneous viewing modes:
1. **Studio Canvas (`canvas`)**: Visual direct manipulation maximizing artboard space.
2. **Split XML (`split`)**: Dual-pane workspace with live canvas on the left and interactive XML source code editor on the right.
3. **XML Source (`code`)**: Full-screen distraction-free code editor with line numbers and instant validation.

### C. Motion Graphics & Interpolation Engine
The animation subsystem operates independently from browser CSS animation during design time to provide true frame-by-frame scrub capability:
- **Timeline Engine**: Driven by `requestAnimationFrame`, interpolating values at timestamp $T$ against neighboring keyframes.
- **Property Tweening**: Handles continuous numbers (X, Y, Width, Height, Opacity, Rotation), hex colors (RGB linear color blending), and SVG path morphing.
- **Easing Math**: Supports mathematical curves including Linear, Ease-In ($t^2$), Ease-Out, Ease-In-Out, Spring bounce, and Cubic Bezier curves.
- **Standalone Export**: When exported with animation enabled, Drawing Studio compiles the keyframe tracks into standalone CSS `@keyframes` embedded directly within the SVG `<style>` tag for native browser playback without external JavaScript.

### D. Snapshot History & Undo/Redo Machine
- Encapsulated within `HistoryManager` (`studio/utils/history.ts`).
- Maintains an immutable stack of snapshots capturing node tree, selection IDs, action labels, and timestamps.
- Bounded depth (up to 60 snapshots) with automatic redo invalidation on new actions.
- Global keyboard integration (`Ctrl/Cmd+Z` and `Ctrl/Cmd+Y` / `Ctrl/Cmd+Shift+Z`).

### E. Extensible Plugin Architecture
Drawing Studio features a plugin system (`studio/plugins/index.ts`) allowing runtime injection of custom tools, appearance effects, platform exporters, and menu commands.

### F. Gemini 3.8 Flash Assistant Server Proxy
All AI generative capabilities communicate through an Express backend route (`/api/gemini/generate-vector` and `/api/gemini/optimize-svg`):
- Uses `@google/genai` TypeScript SDK with `gemini-3.8-flash` and `ThinkingLevel.HIGH`.
- Server-side key isolation keeping API keys strictly private.

---

## 3. Automated Build & Distribution Pipeline
On every production compilation (`npm run build`):
1. **Vite Compilation**: Compiles the React + TypeScript frontend into `/dist`.
2. **Version Incrementor**: Reads the active project release version (starting at `1.0.0-genesis`), parses semver tags, and increments the release counter.
3. **Distribution Packager**: Copies the compiled web application bundle, documentation artifacts (`Components.md`, `Architecture.md`, `Documentation.md`), and distribution manifest into `/distribution/{major.minor.release-codename}`.
