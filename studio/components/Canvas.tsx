import React, { useRef, useState, useEffect, useCallback, useLayoutEffect } from 'react';
import { 
  ZoomIn, 
  ZoomOut, 
  Maximize2, 
  RotateCcw, 
  Grid, 
  Magnet, 
  Hand,
  Ruler,
  Crosshair,
  ChevronDown,
  LocateFixed,
  Eye,
  Trash2,
  Lock,
  Unlock,
  X
} from 'lucide-react';
import { 
  SvgNode, 
  ToolType, 
  Point, 
  CanvasSettings, 
  ViewportTransform, 
  PathNodePoint,
  Guide
} from '../types/editor';
import { PluginTool, PluginContext } from '../types/plugin';
import { generateId } from '../utils/svgParser';
import { findNodeById, flattenSelectableNodes } from '../utils/treeUtils';

const MIN_SCALE = 0.05;
const MAX_SCALE = 32;
const ZOOM_PRESETS = [0.25, 0.5, 1, 1.5, 2, 4, 8];
const RULER_SIZE = 20;

interface BBox {
  minX: number;
  minY: number;
  width: number;
  height: number;
}

interface CanvasProps {
  settings: CanvasSettings;
  setSettings: React.Dispatch<React.SetStateAction<CanvasSettings>>;
  nodes: SvgNode[];
  selectedNodeIds: string[];
  activeTool: ToolType | string;
  onSetActiveTool?: (tool: ToolType | string) => void;
  pluginTools: PluginTool[];
  pluginContext: PluginContext;
  onSelectNode: (id: string | null, multi?: boolean) => void;
  onSelectNodes?: (ids: string[]) => void;
  onUpdateNode: (id: string, updates: Partial<SvgNode>, actionDescription?: string) => void;
  onBatchUpdateNodes?: (
    updatesList: { id: string; attributes: Partial<SvgNode['attributes']> }[],
    actionDescription?: string
  ) => void;
  onAddNode: (node: SvgNode, actionDescription?: string) => void;
  animatedAttributesMap?: Record<string, any>;
  onSampleColor?: (color: string) => void;
}

function clampScale(scale: number): number {
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale));
}

function getRulerStep(scale: number): { major: number; minor: number } {
  const targetPx = 80;
  const rawStep = targetPx / scale;
  const niceSteps = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000];
  const major = niceSteps.find(s => s >= rawStep) || 2000;
  const minor = major >= 50 ? major / 5 : major / 2;
  return { major, minor };
}

function getGeometricBBox(node: SvgNode): BBox {
  const attrs = node.attributes;
  if (node.type === 'rect') {
    return {
      minX: attrs.x || 0,
      minY: attrs.y || 0,
      width: attrs.width || 50,
      height: attrs.height || 50,
    };
  }
  if (node.type === 'circle') {
    const cx = attrs.cx || 0;
    const cy = attrs.cy || 0;
    const r = attrs.r || 50;
    return { minX: cx - r, minY: cy - r, width: r * 2, height: r * 2 };
  }
  if (node.type === 'ellipse') {
    const cx = attrs.cx || 0;
    const cy = attrs.cy || 0;
    const rx = attrs.rx || 50;
    const ry = attrs.ry || 30;
    return { minX: cx - rx, minY: cy - ry, width: rx * 2, height: ry * 2 };
  }
  if (node.type === 'line') {
    const x1 = attrs.x1 || 0;
    const y1 = attrs.y1 || 0;
    const x2 = attrs.x2 || 100;
    const y2 = attrs.y2 || 100;
    const minX = Math.min(x1, x2);
    const minY = Math.min(y1, y2);
    return {
      minX,
      minY,
      width: Math.max(4, Math.abs(x2 - x1)),
      height: Math.max(4, Math.abs(y2 - y1)),
    };
  }
  if (node.type === 'polygon' && attrs.points) {
    const pairs = attrs.points.trim().split(/[\s,]+/).map(Number).filter(n => !isNaN(n));
    if (pairs.length >= 2) {
      const xs = pairs.filter((_, i) => i % 2 === 0);
      const ys = pairs.filter((_, i) => i % 2 === 1);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      return {
        minX,
        minY,
        width: Math.max(6, Math.max(...xs) - minX),
        height: Math.max(6, Math.max(...ys) - minY),
      };
    }
  }
  if (node.type === 'text') {
    const fs = attrs.fontSize || 20;
    const len = attrs.textContent?.length || 5;
    const w = len * fs * 0.6;
    const anchor = attrs.textAnchor || 'start';
    const x = attrs.x || 0;
    const minX = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
    return { minX, minY: (attrs.y || 0) - fs, width: w, height: fs * 1.2 };
  }
  if (attrs.x !== undefined && attrs.width !== undefined) {
    return {
      minX: attrs.x,
      minY: attrs.y || 0,
      width: attrs.width,
      height: attrs.height || 100,
    };
  }
  if (attrs.d) {
    const nums = attrs.d.match(/-?\d+(\.\d+)?/g)?.map(Number) || [];
    if (nums.length >= 2) {
      const xs = nums.filter((_, i) => i % 2 === 0);
      const ys = nums.filter((_, i) => i % 2 === 1);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      return {
        minX,
        minY,
        width: Math.max(10, Math.max(...xs) - minX),
        height: Math.max(10, Math.max(...ys) - minY),
      };
    }
  }
  if (node.type === 'g' && node.children && node.children.length > 0) {
    const childBoxes = node.children.map(getGeometricBBox);
    const minX = Math.min(...childBoxes.map(b => b.minX));
    const minY = Math.min(...childBoxes.map(b => b.minY));
    const maxX = Math.max(...childBoxes.map(b => b.minX + b.width));
    const maxY = Math.max(...childBoxes.map(b => b.minY + b.height));
    return { minX, minY, width: Math.max(10, maxX - minX), height: Math.max(10, maxY - minY) };
  }
  return { minX: 0, minY: 0, width: 100, height: 100 };
}

export const Canvas: React.FC<CanvasProps> = ({
  settings,
  setSettings,
  nodes,
  selectedNodeIds,
  activeTool,
  onSetActiveTool,
  pluginTools,
  pluginContext,
  onSelectNode,
  onSelectNodes,
  onUpdateNode,
  onBatchUpdateNodes,
  onAddNode,
  animatedAttributesMap = {},
  onSampleColor,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  // Viewport transformation state (scale & translation)
  const [viewport, setViewport] = useState<ViewportTransform>({
    scale: 1,
    translation: { x: 40, y: 40 },
  });
  const viewportRef = useRef<ViewportTransform>(viewport);
  viewportRef.current = viewport;

  const hasInitializedViewportRef = useRef(false);

  const [isPanning, setIsPanning] = useState(false);
  const panOriginRef = useRef<{ clientX: number; clientY: number; tx: number; ty: number } | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [altPressed, setAltPressed] = useState(false);
  const [isZoomMenuOpen, setIsZoomMenuOpen] = useState(false);

  // Live cursor artboard coordinates for HUD & Rulers
  const [cursorArtboardPos, setCursorArtboardPos] = useState<Point | null>(null);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });

  // Multi-touch pinch/pan tracking
  const activeTouchesRef = useRef<Map<number, Point>>(new Map());
  const pinchStateRef = useRef<{
    distance: number;
    midpoint: Point;
  } | null>(null);

  // Zoom marquee state (when dragging with Zoom tool)
  const [zoomMarquee, setZoomMarquee] = useState<{
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
  } | null>(null);

  // Drag-to-select marquee state (when dragging in Select tool)
  const [selectionMarquee, setSelectionMarquee] = useState<{
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
    additive: boolean;
    initialSelectedIds: string[];
  } | null>(null);

  // Interactive Guide Drag State (creating from ruler or repositioning existing guide)
  const [guideDrag, setGuideDrag] = useState<{
    mode: 'create' | 'move';
    guideId?: string;
    orientation: 'horizontal' | 'vertical';
    position: number;
    isInsideCanvas: boolean;
  } | null>(null);
  const [hoveredGuideId, setHoveredGuideId] = useState<string | null>(null);
  const [activeSnapGuideIds, setActiveSnapGuideIds] = useState<string[]>([]);

  // Interactive drawing state
  const [drawingState, setDrawingState] = useState<{
    isDrawing: boolean;
    startPoint: Point;
    currentPoint: Point;
    tempId?: string;
  }>({
    isDrawing: false,
    startPoint: { x: 0, y: 0 },
    currentPoint: { x: 0, y: 0 },
  });

  // Pen Tool active path points
  const [penPoints, setPenPoints] = useState<Point[]>([]);

  // Node editing state for bezier curves
  const [editingPathNodes, setEditingPathNodes] = useState<PathNodePoint[]>([]);
  const [draggingNodeIndex, setDraggingNodeIndex] = useState<{ index: number; handleType: 'anchor' | 'in' | 'out' } | null>(null);

  // Transform Gizmo drag state (single or multi-element move)
  const [transformDrag, setTransformDrag] = useState<{
    active: boolean;
    handle: string; // 'move' | 'tl' | 'tr' | 'bl' | 'br' | 'rotate' | 'multi-move'
    startPoint: Point;
    initialAttrs: Record<string, any>;
    initialBBox?: BBox;
    multiInitialAttrs?: Record<string, { type: SvgNode['type']; attrs: Record<string, any> }>;
  } | null>(null);

  const guides = settings.guides || [];
  const showGuides = settings.showGuides !== false;
  const snapToGuides = settings.snapToGuides !== false;

  // Accurate bounding box calculation (prefers live SVG DOM getBBox when mounted)
  const getNodeBoundingBox = useCallback((node: SvgNode): BBox => {
    if (svgRef.current) {
      const domEl = svgRef.current.querySelector(`[id="${CSS.escape(node.id)}"]`) as SVGGraphicsElement | null;
      if (domEl && typeof domEl.getBBox === 'function') {
        try {
          const b = domEl.getBBox();
          if (b.width > 0 || b.height > 0) {
            return { minX: b.x, minY: b.y, width: Math.max(2, b.width), height: Math.max(2, b.height) };
          }
        } catch {
          // Fallback to geometric bounds
        }
      }
    }
    return getGeometricBBox(node);
  }, []);

  // Snap a single point to active guides and/or grid
  const snapPoint = useCallback((rawPt: Point): { point: Point; snappedIds: string[] } => {
    let x = rawPt.x;
    let y = rawPt.y;
    const snappedIds: string[] = [];

    if (snapToGuides && showGuides && guides.length > 0) {
      const threshold = 8 / viewportRef.current.scale;
      let bestDx = threshold;
      let bestXGuide: Guide | null = null;
      let bestDy = threshold;
      let bestYGuide: Guide | null = null;

      for (const g of guides) {
        if (g.orientation === 'vertical') {
          const dist = Math.abs(x - g.position);
          if (dist < bestDx) {
            bestDx = dist;
            bestXGuide = g;
          }
        } else {
          const dist = Math.abs(y - g.position);
          if (dist < bestDy) {
            bestDy = dist;
            bestYGuide = g;
          }
        }
      }

      if (bestXGuide) {
        x = bestXGuide.position;
        snappedIds.push(bestXGuide.id);
      }
      if (bestYGuide) {
        y = bestYGuide.position;
        snappedIds.push(bestYGuide.id);
      }
    }

    if (settings.snapToGrid && settings.gridSize > 0) {
      if (!snappedIds.some(id => guides.find(g => g.id === id)?.orientation === 'vertical')) {
        x = Math.round(x / settings.gridSize) * settings.gridSize;
      }
      if (!snappedIds.some(id => guides.find(g => g.id === id)?.orientation === 'horizontal')) {
        y = Math.round(y / settings.gridSize) * settings.gridSize;
      }
    }

    return {
      point: { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 },
      snappedIds,
    };
  }, [snapToGuides, showGuides, guides, settings.snapToGrid, settings.gridSize]);

  // Snap a bounding box's left/center/right and top/center/bottom edges to guides
  const snapBoxDeltaToGuides = useCallback((
    baseBox: BBox,
    rawDx: number,
    rawDy: number
  ): { dx: number; dy: number; snappedIds: string[] } => {
    if (!snapToGuides || !showGuides || guides.length === 0) {
      return { dx: rawDx, dy: rawDy, snappedIds: [] };
    }

    const threshold = 8 / viewportRef.current.scale;
    const xCandidates = [
      baseBox.minX + rawDx,
      baseBox.minX + baseBox.width / 2 + rawDx,
      baseBox.minX + baseBox.width + rawDx,
    ];
    const yCandidates = [
      baseBox.minY + rawDy,
      baseBox.minY + baseBox.height / 2 + rawDy,
      baseBox.minY + baseBox.height + rawDy,
    ];

    let bestDxAdjust: number | null = null;
    let bestDxDist = threshold;
    let bestXGuideId: string | null = null;

    let bestDyAdjust: number | null = null;
    let bestDyDist = threshold;
    let bestYGuideId: string | null = null;

    for (const g of guides) {
      if (g.orientation === 'vertical') {
        for (const edgeX of xCandidates) {
          const dist = Math.abs(g.position - edgeX);
          if (dist < bestDxDist) {
            bestDxDist = dist;
            bestDxAdjust = g.position - edgeX;
            bestXGuideId = g.id;
          }
        }
      } else {
        for (const edgeY of yCandidates) {
          const dist = Math.abs(g.position - edgeY);
          if (dist < bestDyDist) {
            bestDyDist = dist;
            bestDyAdjust = g.position - edgeY;
            bestYGuideId = g.id;
          }
        }
      }
    }

    const snappedIds: string[] = [];
    if (bestXGuideId) snappedIds.push(bestXGuideId);
    if (bestYGuideId) snappedIds.push(bestYGuideId);

    return {
      dx: bestDxAdjust !== null ? rawDx + bestDxAdjust : rawDx,
      dy: bestDyAdjust !== null ? rawDy + bestDyAdjust : rawDy,
      snappedIds,
    };
  }, [snapToGuides, showGuides, guides]);

  // Zoom anchored at a specific container-local coordinate (anchorX, anchorY)
  const zoomAtPoint = useCallback((targetScale: number, anchorX: number, anchorY: number) => {
    setViewport(prev => {
      const nextScale = clampScale(targetScale);
      const worldX = (anchorX - prev.translation.x) / prev.scale;
      const worldY = (anchorY - prev.translation.y) / prev.scale;
      return {
        scale: nextScale,
        translation: {
          x: anchorX - worldX * nextScale,
          y: anchorY - worldY * nextScale,
        },
      };
    });
  }, []);

  // Zoom around the visual center of the canvas container
  const zoomAroundCenter = useCallback((value: number, isMultiplier = true) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const rulerOffset = settings.showRulers ? RULER_SIZE : 0;
    const centerX = rulerOffset + (rect.width - rulerOffset) / 2;
    const centerY = rulerOffset + (rect.height - rulerOffset) / 2;
    const nextScale = isMultiplier ? viewportRef.current.scale * value : value;
    zoomAtPoint(nextScale, centerX, centerY);
  }, [settings.showRulers, zoomAtPoint]);

  // Center & Fit artboard in viewport
  const handleFitToScreen = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const rulerOffset = settings.showRulers ? RULER_SIZE : 0;
    const margin = 56;
    const availWidth = Math.max(40, rect.width - rulerOffset - margin * 2);
    const availHeight = Math.max(40, rect.height - rulerOffset - margin * 2);
    const zoomW = availWidth / settings.width;
    const zoomH = availHeight / settings.height;
    const fitScale = Math.max(0.1, Math.min(2, Math.min(zoomW, zoomH)));

    setViewport({
      scale: fitScale,
      translation: {
        x: rulerOffset + (rect.width - rulerOffset - settings.width * fitScale) / 2,
        y: rulerOffset + (rect.height - rulerOffset - settings.height * fitScale) / 2,
      },
    });
  }, [settings.width, settings.height, settings.showRulers]);

  // Reset to 100% scale and center artboard
  const handleResetZoom = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const rulerOffset = settings.showRulers ? RULER_SIZE : 0;
    setViewport({
      scale: 1,
      translation: {
        x: rulerOffset + (rect.width - rulerOffset - settings.width) / 2,
        y: rulerOffset + (rect.height - rulerOffset - settings.height) / 2,
      },
    });
  }, [settings.width, settings.height, settings.showRulers]);

  // Center current view on artboard without changing zoom
  const handleCenterArtboard = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const rulerOffset = settings.showRulers ? RULER_SIZE : 0;
    setViewport(prev => ({
      ...prev,
      translation: {
        x: rulerOffset + (rect.width - rulerOffset - settings.width * prev.scale) / 2,
        y: rulerOffset + (rect.height - rulerOffset - settings.height * prev.scale) / 2,
      },
    }));
  }, [settings.width, settings.height, settings.showRulers]);

  // Measure container & auto-fit artboard once on initial mount
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSizeAndInit = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setContainerSize({ width: rect.width, height: rect.height });
        if (!hasInitializedViewportRef.current) {
          hasInitializedViewportRef.current = true;
          handleFitToScreen();
        }
      }
    };

    updateSizeAndInit();
    const observer = new ResizeObserver(updateSizeAndInit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [handleFitToScreen]);

  // Native non-passive wheel listener for smooth focal-point zoom & pan
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();

      if (e.ctrlKey || e.metaKey || e.altKey) {
        const clampedDelta = Math.max(-120, Math.min(120, e.deltaY));
        const sensitivity = e.ctrlKey ? 0.006 : 0.003;
        const zoomFactor = Math.exp(-clampedDelta * sensitivity);
        const anchorX = e.clientX - rect.left;
        const anchorY = e.clientY - rect.top;
        zoomAtPoint(viewportRef.current.scale * zoomFactor, anchorX, anchorY);
      } else {
        const panDx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
        const panDy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
        setViewport(prev => ({
          ...prev,
          translation: {
            x: prev.translation.x - panDx,
            y: prev.translation.y - panDy,
          },
        }));
      }
    };

    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [zoomAtPoint]);

  // Keyboard modifiers & viewport zoom shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if (isInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
      }
      if (e.key === 'Alt') {
        setAltPressed(true);
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        zoomAroundCenter(1.25, true);
      } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        zoomAroundCenter(1 / 1.25, true);
      } else if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        handleResetZoom();
      } else if (((e.ctrlKey || e.metaKey) && e.key === '1') || (e.shiftKey && e.key === '!')) {
        e.preventDefault();
        handleFitToScreen();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
        setIsPanning(false);
        panOriginRef.current = null;
      }
      if (e.key === 'Alt') {
        setAltPressed(false);
      }
    };

    const handleBlur = () => {
      setSpacePressed(false);
      setAltPressed(false);
      setIsPanning(false);
      panOriginRef.current = null;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [zoomAroundCenter, handleResetZoom, handleFitToScreen]);

  // Close zoom preset menu on outside click
  useEffect(() => {
    if (!isZoomMenuOpen) return;
    const close = () => setIsZoomMenuOpen(false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [isZoomMenuOpen]);

  // Convert client pointer coordinates to SVG artboard coordinates
  const screenToCanvas = useCallback((clientX: number, clientY: number, applySnap = false): Point => {
    if (!containerRef.current) return { x: 0, y: 0 };
    const rect = containerRef.current.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const vp = viewportRef.current;

    const rawPt = {
      x: (localX - vp.translation.x) / vp.scale,
      y: (localY - vp.translation.y) / vp.scale,
    };

    if (applySnap) {
      const snapped = snapPoint(rawPt);
      setActiveSnapGuideIds(snapped.snappedIds);
      return snapped.point;
    }

    return { x: Math.round(rawPt.x * 10) / 10, y: Math.round(rawPt.y * 10) / 10 };
  }, [snapPoint]);

  const getCanvasPoint = useCallback((e: React.PointerEvent | PointerEvent, applySnap = true): Point => {
    return screenToCanvas(e.clientX, e.clientY, applySnap);
  }, [screenToCanvas]);

  // Sync node editor points when a path is selected in 'node' tool (supports nested paths too!)
  useEffect(() => {
    if (activeTool === 'node' && selectedNodeIds.length === 1) {
      const selected = findNodeById(nodes, selectedNodeIds[0]);
      if (selected && selected.type === 'path' && selected.attributes.d) {
        const d = selected.attributes.d;
        const points: PathNodePoint[] = [];
        const commands = d.match(/([MLCQZ])\s*([^MLCQZ]*)/gi) || [];

        commands.forEach((cmdStr, idx) => {
          const type = cmdStr[0].toUpperCase() as any;
          const coords = cmdStr.substring(1).trim().split(/[\s,]+/).map(Number).filter(n => !isNaN(n));
          if (type === 'M' || type === 'L') {
            if (coords.length >= 2) {
              points.push({
                id: `node_${idx}`,
                x: coords[0],
                y: coords[1],
                type: 'corner',
                command: type,
              });
            }
          } else if (type === 'C') {
            if (coords.length >= 6) {
              points.push({
                id: `node_${idx}`,
                handleIn: { x: coords[0], y: coords[1] },
                handleOut: { x: coords[2], y: coords[3] },
                x: coords[4],
                y: coords[5],
                type: 'smooth',
                command: type,
              });
            }
          }
        });

        setEditingPathNodes(points);
      } else {
        setEditingPathNodes([]);
      }
    } else {
      setEditingPathNodes([]);
    }
  }, [activeTool, selectedNodeIds, nodes]);

  // Guide manipulation helpers
  const handleDeleteGuide = useCallback((guideId: string) => {
    setSettings(prev => ({
      ...prev,
      guides: (prev.guides || []).filter(g => g.id !== guideId),
    }));
  }, [setSettings]);

  const handleToggleGuideLock = useCallback((guideId: string) => {
    setSettings(prev => ({
      ...prev,
      guides: (prev.guides || []).map(g => g.id === guideId ? { ...g, locked: !g.locked } : g),
    }));
  }, [setSettings]);

  const handleClearGuides = useCallback(() => {
    setSettings(prev => ({ ...prev, guides: [] }));
  }, [setSettings]);

  // Start dragging a new guide from Horizontal or Vertical Ruler
  const startCreateGuideFromRuler = (orientation: 'horizontal' | 'vertical', e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!containerRef.current) return;
    containerRef.current.setPointerCapture(e.pointerId);
    const pt = screenToCanvas(e.clientX, e.clientY, false);
    const rect = containerRef.current.getBoundingClientRect();
    const isInside = orientation === 'horizontal'
      ? e.clientY - rect.top >= RULER_SIZE
      : e.clientX - rect.left >= RULER_SIZE;

    setGuideDrag({
      mode: 'create',
      orientation,
      position: Math.round(orientation === 'horizontal' ? pt.y : pt.x),
      isInsideCanvas: isInside,
    });
  };

  // Start repositioning an existing guide
  const startMoveExistingGuide = (guide: Guide, e: React.PointerEvent) => {
    if (guide.locked) return;
    e.preventDefault();
    e.stopPropagation();
    if (!containerRef.current) return;
    containerRef.current.setPointerCapture(e.pointerId);
    setGuideDrag({
      mode: 'move',
      guideId: guide.id,
      orientation: guide.orientation,
      position: guide.position,
      isInsideCanvas: true,
    });
  };

  // Pointer Down on Canvas
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Handle multi-touch pinch tracking
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size === 2 && containerRef.current) {
        const pts = Array.from(activeTouchesRef.current.values());
        const rect = containerRef.current.getBoundingClientRect();
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
        const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
        pinchStateRef.current = { distance: Math.max(1, dist), midpoint: { x: midX, y: midY } };
        setIsPanning(false);
        setSelectionMarquee(null);
        setDrawingState({ isDrawing: false, startPoint: { x: 0, y: 0 }, currentPoint: { x: 0, y: 0 } });
        return;
      }
    }

    // Middle-click, Space+Drag, or Pan/Hand tool starts panning
    if (e.button === 1 || (e.button === 0 && (spacePressed || activeTool === 'pan'))) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsPanning(true);
      panOriginRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        tx: viewportRef.current.translation.x,
        ty: viewportRef.current.translation.y,
      };
      return;
    }

    if (e.button !== 0) return;

    // Zoom tool: click to zoom or drag zoom marquee
    if (activeTool === 'zoom' && containerRef.current) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const rect = containerRef.current.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;
      setZoomMarquee({
        startX: localX,
        startY: localY,
        currentX: localX,
        currentY: localY,
      });
      return;
    }

    const pt = getCanvasPoint(e);

    // Check if active tool is a plugin tool
    const pluginTool = pluginTools.find(t => t.id === activeTool);
    if (pluginTool && pluginTool.onPointerDown) {
      pluginTool.onPointerDown(pt, pluginContext);
      return;
    }

    // Pen tool point insertion
    if (activeTool === 'pen') {
      const updatedPoints = [...penPoints, pt];
      setPenPoints(updatedPoints);

      if (penPoints.length > 2) {
        const first = penPoints[0];
        const dist = Math.hypot(pt.x - first.x, pt.y - first.y);
        if (dist < 12 / viewportRef.current.scale) {
          let d = `M ${first.x} ${first.y}`;
          for (let i = 1; i < penPoints.length; i++) {
            d += ` L ${penPoints[i].x} ${penPoints[i].y}`;
          }
          d += ' Z';

          const newPath: SvgNode = {
            id: generateId('path'),
            type: 'path',
            name: `Path ${nodes.length + 1}`,
            attributes: {
              d,
              fill: 'none',
              stroke: '#6366F1',
              strokeWidth: 2,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
            },
            isVisible: true,
            isLocked: false,
          };
          onAddNode(newPath, 'Draw Path');
          setPenPoints([]);
          return;
        }
      }
      return;
    }

    // Text tool: click to place text
    if (activeTool === 'text') {
      const textNode: SvgNode = {
        id: generateId('text'),
        type: 'text',
        name: `Text ${nodes.length + 1}`,
        attributes: {
          x: pt.x,
          y: pt.y,
          textContent: 'Editable Vector Text',
          fontSize: 24,
          fontFamily: 'Plus Jakarta Sans',
          fill: '#F8FAFC',
        },
        isVisible: true,
        isLocked: false,
      };
      onAddNode(textNode, 'Insert Text');
      onSelectNode(textNode.id);
      return;
    }

    // Shape tools: start drag drawing
    if (['rect', 'circle', 'polygon', 'star', 'line'].includes(activeTool)) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrawingState({
        isDrawing: true,
        startPoint: pt,
        currentPoint: pt,
      });
      return;
    }

    // Select mode: Start drag-to-select marquee on empty canvas
    if (activeTool === 'select' && !transformDrag && containerRef.current) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const rect = containerRef.current.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;
      setSelectionMarquee({
        startX: localX,
        startY: localY,
        currentX: localX,
        currentY: localY,
        additive: e.shiftKey || e.metaKey || e.ctrlKey,
        initialSelectedIds: selectedNodeIds,
      });
    }
  };

  // Pointer Move on Canvas
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rawPt = screenToCanvas(e.clientX, e.clientY, false);
    setCursorArtboardPos({ x: Math.round(rawPt.x), y: Math.round(rawPt.y) });

    // Active Guide Dragging (Create from Ruler or Move Existing)
    if (guideDrag && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const rulerLimit = settings.showRulers ? RULER_SIZE : 0;
      const isInside = guideDrag.orientation === 'horizontal'
        ? e.clientY - rect.top >= rulerLimit
        : e.clientX - rect.left >= rulerLimit;

      let pos = guideDrag.orientation === 'horizontal' ? rawPt.y : rawPt.x;
      if (settings.snapToGrid && settings.gridSize > 0) {
        pos = Math.round(pos / settings.gridSize) * settings.gridSize;
      } else {
        pos = Math.round(pos);
      }

      setGuideDrag(prev => prev ? { ...prev, position: pos, isInsideCanvas: isInside } : null);
      if (guideDrag.mode === 'move' && guideDrag.guideId) {
        setSettings(prev => ({
          ...prev,
          guides: (prev.guides || []).map(g =>
            g.id === guideDrag.guideId ? { ...g, position: pos } : g
          ),
        }));
      }
      return;
    }

    // Handle 2-finger touch pinch & pan
    if (e.pointerType === 'touch' && activeTouchesRef.current.has(e.pointerId)) {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size === 2 && pinchStateRef.current && containerRef.current) {
        const pts = Array.from(activeTouchesRef.current.values());
        const rect = containerRef.current.getBoundingClientRect();
        const dist = Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
        const midY = (pts[0].y + pts[1].y) / 2 - rect.top;

        const prevPinch = pinchStateRef.current;
        const scaleRatio = dist / prevPinch.distance;
        const dx = midX - prevPinch.midpoint.x;
        const dy = midY - prevPinch.midpoint.y;

        setViewport(prev => {
          const nextScale = clampScale(prev.scale * scaleRatio);
          const worldX = (prevPinch.midpoint.x - prev.translation.x) / prev.scale;
          const worldY = (prevPinch.midpoint.y - prev.translation.y) / prev.scale;
          return {
            scale: nextScale,
            translation: {
              x: midX - worldX * nextScale + dx,
              y: midY - worldY * nextScale + dy,
            },
          };
        });

        pinchStateRef.current = { distance: dist, midpoint: { x: midX, y: midY } };
        return;
      }
    }

    // Active viewport panning
    if (isPanning && panOriginRef.current) {
      const dx = e.clientX - panOriginRef.current.clientX;
      const dy = e.clientY - panOriginRef.current.clientY;
      const origin = panOriginRef.current;
      setViewport(prev => ({
        ...prev,
        translation: {
          x: origin.tx + dx,
          y: origin.ty + dy,
        },
      }));
      return;
    }

    // Active drag-to-select marquee
    if (selectionMarquee && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const currentX = e.clientX - rect.left;
      const currentY = e.clientY - rect.top;
      setSelectionMarquee(prev => prev ? { ...prev, currentX, currentY } : null);

      const boxW = Math.abs(currentX - selectionMarquee.startX);
      const boxH = Math.abs(currentY - selectionMarquee.startY);
      if (boxW > 4 || boxH > 4) {
        const vp = viewportRef.current;
        const mMinX = (Math.min(selectionMarquee.startX, currentX) - vp.translation.x) / vp.scale;
        const mMaxX = (Math.max(selectionMarquee.startX, currentX) - vp.translation.x) / vp.scale;
        const mMinY = (Math.min(selectionMarquee.startY, currentY) - vp.translation.y) / vp.scale;
        const mMaxY = (Math.max(selectionMarquee.startY, currentY) - vp.translation.y) / vp.scale;

        const selectable = flattenSelectableNodes(nodes);
        const hits: string[] = [];
        for (const node of selectable) {
          const b = getNodeBoundingBox(node);
          const bMaxX = b.minX + b.width;
          const bMaxY = b.minY + b.height;
          const intersects = b.minX <= mMaxX && bMaxX >= mMinX && b.minY <= mMaxY && bMaxY >= mMinY;
          if (intersects) {
            hits.push(node.id);
          }
        }

        const nextSelected = selectionMarquee.additive
          ? Array.from(new Set([...selectionMarquee.initialSelectedIds, ...hits]))
          : hits;

        if (onSelectNodes) {
          onSelectNodes(nextSelected);
        } else if (nextSelected.length > 0) {
          onSelectNode(nextSelected[0]);
        } else {
          onSelectNode(null);
        }
      }
      return;
    }

    // Active zoom marquee drag
    if (zoomMarquee && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setZoomMarquee(prev => prev ? {
        ...prev,
        currentX: e.clientX - rect.left,
        currentY: e.clientY - rect.top,
      } : null);
      return;
    }

    // Multi-element group move
    if (transformDrag && transformDrag.active && transformDrag.handle === 'multi-move' && transformDrag.multiInitialAttrs) {
      const pt = screenToCanvas(e.clientX, e.clientY, false);
      const rawDx = pt.x - transformDrag.startPoint.x;
      const rawDy = pt.y - transformDrag.startPoint.y;

      const snapped = transformDrag.initialBBox
        ? snapBoxDeltaToGuides(transformDrag.initialBBox, rawDx, rawDy)
        : { dx: rawDx, dy: rawDy, snappedIds: [] };
      setActiveSnapGuideIds(snapped.snappedIds);

      const batchUpdates = Object.entries(transformDrag.multiInitialAttrs).map(([id, entry]) => {
        const init = entry.attrs;
        const updates: Record<string, any> = {};
        if (entry.type === 'circle' || entry.type === 'ellipse') {
          updates.cx = Math.round((init.cx || 0) + snapped.dx);
          updates.cy = Math.round((init.cy || 0) + snapped.dy);
        } else if (entry.type === 'line') {
          updates.x1 = Math.round((init.x1 || 0) + snapped.dx);
          updates.y1 = Math.round((init.y1 || 0) + snapped.dy);
          updates.x2 = Math.round((init.x2 || 0) + snapped.dx);
          updates.y2 = Math.round((init.y2 || 0) + snapped.dy);
        } else if (entry.type === 'path' || entry.type === 'polygon' || entry.type === 'g') {
          updates.transform = `translate(${Math.round(snapped.dx)}, ${Math.round(snapped.dy)})`;
        } else {
          updates.x = Math.round((init.x || 0) + snapped.dx);
          updates.y = Math.round((init.y || 0) + snapped.dy);
        }
        return { id, attributes: updates };
      });

      if (onBatchUpdateNodes) {
        onBatchUpdateNodes(batchUpdates, `Move ${batchUpdates.length} Elements`);
      } else {
        batchUpdates.forEach(u => onUpdateNode(u.id, { attributes: u.attributes }, 'Move Elements'));
      }
      return;
    }

    // Single-element Transform Gizmo Resizing / Moving
    if (transformDrag && transformDrag.active && selectedNodeIds.length === 1) {
      const selectedId = selectedNodeIds[0];
      const selected = findNodeById(nodes, selectedId);
      if (!selected) return;

      const pt = getCanvasPoint(e, transformDrag.handle !== 'move');
      const unSnappedPt = screenToCanvas(e.clientX, e.clientY, false);
      const initial = transformDrag.initialAttrs;

      if (transformDrag.handle === 'move') {
        const rawDx = unSnappedPt.x - transformDrag.startPoint.x;
        const rawDy = unSnappedPt.y - transformDrag.startPoint.y;
        const snapped = transformDrag.initialBBox
          ? snapBoxDeltaToGuides(transformDrag.initialBBox, rawDx, rawDy)
          : { dx: rawDx, dy: rawDy, snappedIds: [] };
        setActiveSnapGuideIds(snapped.snappedIds);

        const updates: any = {};
        if (selected.type === 'circle' || selected.type === 'ellipse') {
          updates.cx = Math.round((initial.cx || 0) + snapped.dx);
          updates.cy = Math.round((initial.cy || 0) + snapped.dy);
        } else if (selected.type === 'line') {
          updates.x1 = Math.round((initial.x1 || 0) + snapped.dx);
          updates.y1 = Math.round((initial.y1 || 0) + snapped.dy);
          updates.x2 = Math.round((initial.x2 || 0) + snapped.dx);
          updates.y2 = Math.round((initial.y2 || 0) + snapped.dy);
        } else if (selected.type === 'path' || selected.type === 'polygon' || selected.type === 'g') {
          updates.transform = `translate(${Math.round(snapped.dx)}, ${Math.round(snapped.dy)})`;
        } else {
          updates.x = Math.round((initial.x || 0) + snapped.dx);
          updates.y = Math.round((initial.y || 0) + snapped.dy);
        }
        onUpdateNode(selectedId, { attributes: updates }, 'Move Element');
      } else if (['br', 'tr', 'bl', 'tl'].includes(transformDrag.handle)) {
        const dx = pt.x - transformDrag.startPoint.x;
        const dy = pt.y - transformDrag.startPoint.y;
        const newWidth = Math.max(10, (initial.width || 50) + (transformDrag.handle.includes('r') ? dx : -dx));
        const newHeight = Math.max(10, (initial.height || 50) + (transformDrag.handle.includes('b') ? dy : -dy));
        onUpdateNode(selectedId, { attributes: { width: Math.round(newWidth), height: Math.round(newHeight) } }, 'Resize Element');
      } else if (transformDrag.handle === 'rotate') {
        const cx = (initial.x || initial.cx || 0) + (initial.width ? initial.width / 2 : 0);
        const cy = (initial.y || initial.cy || 0) + (initial.height ? initial.height / 2 : 0);
        const angle = Math.round((Math.atan2(pt.y - cy, pt.x - cx) * 180) / Math.PI);
        onUpdateNode(selectedId, { attributes: { rotation: angle } }, 'Rotate Element');
      }
      return;
    }

    const pt = getCanvasPoint(e, true);

    // Handle Bezier Node dragging (with guide snap!)
    if (draggingNodeIndex !== null && selectedNodeIds.length === 1) {
      const { index, handleType } = draggingNodeIndex;
      const updatedNodes = [...editingPathNodes];
      if (handleType === 'anchor') {
        updatedNodes[index].x = pt.x;
        updatedNodes[index].y = pt.y;
      } else if (handleType === 'in') {
        updatedNodes[index].handleIn = pt;
      } else if (handleType === 'out') {
        updatedNodes[index].handleOut = pt;
      }

      setEditingPathNodes(updatedNodes);

      let d = '';
      updatedNodes.forEach((node, i) => {
        if (i === 0) {
          d += `M ${node.x} ${node.y}`;
        } else if (node.handleIn && node.handleOut) {
          d += ` C ${node.handleIn.x} ${node.handleIn.y} ${node.handleOut.x} ${node.handleOut.y} ${node.x} ${node.y}`;
        } else {
          d += ` L ${node.x} ${node.y}`;
        }
      });
      d += ' Z';
      onUpdateNode(selectedNodeIds[0], { attributes: { d } }, 'Edit Path Bezier Node');
      return;
    }

    if (drawingState.isDrawing) {
      setDrawingState(prev => ({ ...prev, currentPoint: pt }));
    }
  };

  // Pointer Up on Canvas
  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    setActiveSnapGuideIds([]);

    if (e.pointerType === 'touch') {
      activeTouchesRef.current.delete(e.pointerId);
      if (activeTouchesRef.current.size < 2) {
        pinchStateRef.current = null;
      }
    }

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    // Complete Guide creation or move/delete
    if (guideDrag) {
      if (guideDrag.mode === 'create' && guideDrag.isInsideCanvas) {
        const newGuide: Guide = {
          id: generateId('guide'),
          orientation: guideDrag.orientation,
          position: guideDrag.position,
          locked: false,
        };
        setSettings(prev => ({
          ...prev,
          showGuides: true,
          guides: [...(prev.guides || []), newGuide],
        }));
      } else if (guideDrag.mode === 'move' && !guideDrag.isInsideCanvas && guideDrag.guideId) {
        handleDeleteGuide(guideDrag.guideId);
      }
      setGuideDrag(null);
      return;
    }

    if (isPanning) {
      setIsPanning(false);
      panOriginRef.current = null;
      return;
    }

    // Finish drag-to-select marquee
    if (selectionMarquee) {
      const boxW = Math.abs(selectionMarquee.currentX - selectionMarquee.startX);
      const boxH = Math.abs(selectionMarquee.currentY - selectionMarquee.startY);
      if (boxW <= 4 && boxH <= 4 && !selectionMarquee.additive) {
        // Simple click on empty canvas -> clear selection
        if (onSelectNodes) onSelectNodes([]);
        else onSelectNode(null);
      }
      setSelectionMarquee(null);
      return;
    }

    // Complete Zoom tool click or marquee zoom
    if (zoomMarquee && containerRef.current) {
      const boxW = Math.abs(zoomMarquee.currentX - zoomMarquee.startX);
      const boxH = Math.abs(zoomMarquee.currentY - zoomMarquee.startY);
      const rect = containerRef.current.getBoundingClientRect();

      if (boxW < 8 && boxH < 8) {
        const zoomOut = e.altKey || e.shiftKey;
        const factor = zoomOut ? 1 / 1.45 : 1.45;
        zoomAtPoint(viewportRef.current.scale * factor, zoomMarquee.startX, zoomMarquee.startY);
      } else {
        const minLocalX = Math.min(zoomMarquee.startX, zoomMarquee.currentX);
        const minLocalY = Math.min(zoomMarquee.startY, zoomMarquee.currentY);
        const vp = viewportRef.current;
        const worldX = (minLocalX - vp.translation.x) / vp.scale;
        const worldY = (minLocalY - vp.translation.y) / vp.scale;
        const worldW = boxW / vp.scale;
        const worldH = boxH / vp.scale;

        const rulerOffset = settings.showRulers ? RULER_SIZE : 0;
        const availW = Math.max(40, rect.width - rulerOffset);
        const availH = Math.max(40, rect.height - rulerOffset);
        const targetScale = clampScale(Math.min(availW / worldW, availH / worldH) * 0.9);

        setViewport({
          scale: targetScale,
          translation: {
            x: rulerOffset + (availW - worldW * targetScale) / 2 - worldX * targetScale,
            y: rulerOffset + (availH - worldH * targetScale) / 2 - worldY * targetScale,
          },
        });
      }

      setZoomMarquee(null);
      return;
    }

    if (transformDrag) {
      setTransformDrag(null);
      return;
    }

    if (draggingNodeIndex !== null) {
      setDraggingNodeIndex(null);
      return;
    }

    if (drawingState.isDrawing) {
      const { startPoint, currentPoint } = drawingState;
      const width = Math.abs(currentPoint.x - startPoint.x);
      const height = Math.abs(currentPoint.y - startPoint.y);
      const x = Math.min(startPoint.x, currentPoint.x);
      const y = Math.min(startPoint.y, currentPoint.y);

      if (width > 5 || height > 5) {
        let newNode: SvgNode | null = null;

        if (activeTool === 'rect') {
          newNode = {
            id: generateId('rect'),
            type: 'rect',
            name: `Rectangle ${nodes.length + 1}`,
            attributes: {
              x,
              y,
              width,
              height,
              rx: 4,
              ry: 4,
              fill: '#6366F1',
              stroke: 'none',
              strokeWidth: 1,
            },
            isVisible: true,
            isLocked: false,
          };
        } else if (activeTool === 'circle') {
          const r = Math.round(Math.max(width, height) / 2);
          newNode = {
            id: generateId('circle'),
            type: 'circle',
            name: `Circle ${nodes.length + 1}`,
            attributes: {
              cx: x + r,
              cy: y + r,
              r,
              fill: '#06B6D4',
              stroke: 'none',
              strokeWidth: 1,
            },
            isVisible: true,
            isLocked: false,
          };
        } else if (activeTool === 'polygon') {
          const cx = x + width / 2;
          const cy = y + height / 2;
          const r = Math.max(width, height) / 2;
          const pointsArr: string[] = [];
          for (let i = 0; i < 6; i++) {
            const angle = (i * Math.PI) / 3;
            const px = cx + r * Math.cos(angle);
            const py = cy + r * Math.sin(angle);
            pointsArr.push(`${px.toFixed(1)},${py.toFixed(1)}`);
          }
          newNode = {
            id: generateId('polygon'),
            type: 'polygon',
            name: `Polygon ${nodes.length + 1}`,
            attributes: {
              points: pointsArr.join(' '),
              fill: '#8B5CF6',
              stroke: '#A78BFA',
              strokeWidth: 2,
            },
            isVisible: true,
            isLocked: false,
          };
        } else if (activeTool === 'star') {
          const cx = x + width / 2;
          const cy = y + height / 2;
          const outerR = Math.max(width, height) / 2;
          const innerR = outerR * 0.45;
          const pointsArr: string[] = [];
          for (let i = 0; i < 10; i++) {
            const r = i % 2 === 0 ? outerR : innerR;
            const angle = (i * Math.PI) / 5 - Math.PI / 2;
            const px = cx + r * Math.cos(angle);
            const py = cy + r * Math.sin(angle);
            pointsArr.push(`${px.toFixed(1)},${py.toFixed(1)}`);
          }
          newNode = {
            id: generateId('star'),
            type: 'polygon',
            name: `Star ${nodes.length + 1}`,
            attributes: {
              points: pointsArr.join(' '),
              fill: '#F59E0B',
              stroke: '#FBBF24',
              strokeWidth: 2,
            },
            isVisible: true,
            isLocked: false,
          };
        } else if (activeTool === 'line') {
          newNode = {
            id: generateId('line'),
            type: 'line',
            name: `Line ${nodes.length + 1}`,
            attributes: {
              x1: startPoint.x,
              y1: startPoint.y,
              x2: currentPoint.x,
              y2: currentPoint.y,
              stroke: '#38BDF8',
              strokeWidth: 3,
              strokeLinecap: 'round',
            },
            isVisible: true,
            isLocked: false,
          };
        }

        if (newNode) {
          onAddNode(newNode, `Create ${newNode.name}`);
          onSelectNode(newNode.id);
        }
      }

      setDrawingState({
        isDrawing: false,
        startPoint: { x: 0, y: 0 },
        currentPoint: { x: 0, y: 0 },
      });
    }
  };

  // Render SVG Element recursively with animated attributes overlay
  const renderSvgElement = (node: SvgNode): React.ReactElement | null => {
    if (node.isVisible === false) return null;

    const attrs = {
      ...node.attributes,
      ...(animatedAttributesMap[node.id] || {}),
    };

    const isNavigationMode = spacePressed || activeTool === 'pan' || activeTool === 'zoom';

    const commonProps = {
      id: node.id,
      fill: attrs.fill || 'none',
      stroke: attrs.stroke || 'none',
      strokeWidth: attrs.strokeWidth !== undefined ? attrs.strokeWidth : 1,
      strokeDasharray: attrs.strokeDasharray,
      strokeLinecap: attrs.strokeLinecap,
      strokeLinejoin: attrs.strokeLinejoin,
      opacity: attrs.opacity !== undefined ? attrs.opacity : 1,
      transform: attrs.transform,
      filter: attrs.filter,
      className: `transition-opacity ${
        isNavigationMode
          ? 'pointer-events-none'
          : node.isLocked
          ? 'pointer-events-none'
          : 'cursor-pointer'
      }`,
      onPointerDown: (e: React.PointerEvent) => {
        if (isNavigationMode || node.isLocked) return;
        // Let Shift+drag in select mode start marquee, otherwise stop propagation on click
        if (activeTool === 'select' && !e.shiftKey) {
          e.stopPropagation();
        }
      },
      onClick: (e: React.MouseEvent) => {
        if (isNavigationMode) return;
        e.stopPropagation();
        if (activeTool === 'eyedropper') {
          const color = attrs.fill !== 'none' ? attrs.fill : attrs.stroke;
          if (color && onSampleColor) onSampleColor(color);
          return;
        }
        if (activeTool === 'select' || activeTool === 'node') {
          onSelectNode(node.id, e.shiftKey || e.metaKey || e.ctrlKey);
        }
      },
    };

    switch (node.type) {
      case 'rect':
        return (
          <rect
            key={node.id}
            {...commonProps}
            x={attrs.x || 0}
            y={attrs.y || 0}
            width={attrs.width || 100}
            height={attrs.height || 100}
            rx={attrs.rx || 0}
            ry={attrs.ry || 0}
          />
        );
      case 'circle':
        return (
          <circle
            key={node.id}
            {...commonProps}
            cx={attrs.cx || 0}
            cy={attrs.cy || 0}
            r={attrs.r || 50}
          />
        );
      case 'ellipse':
        return (
          <ellipse
            key={node.id}
            {...commonProps}
            cx={attrs.cx || 0}
            cy={attrs.cy || 0}
            rx={attrs.rx || 50}
            ry={attrs.ry || 30}
          />
        );
      case 'line':
        return (
          <line
            key={node.id}
            {...commonProps}
            x1={attrs.x1 || 0}
            y1={attrs.y1 || 0}
            x2={attrs.x2 || 100}
            y2={attrs.y2 || 100}
          />
        );
      case 'polygon':
        return (
          <polygon
            key={node.id}
            {...commonProps}
            points={attrs.points || ''}
          />
        );
      case 'path':
        return (
          <path
            key={node.id}
            {...commonProps}
            d={attrs.d || ''}
          />
        );
      case 'text':
        return (
          <text
            key={node.id}
            {...commonProps}
            x={attrs.x || 0}
            y={attrs.y || 0}
            fontSize={attrs.fontSize || 16}
            fontFamily={attrs.fontFamily || 'sans-serif'}
            fontWeight={attrs.fontWeight || 'normal'}
            textAnchor={attrs.textAnchor || 'start'}
          >
            {attrs.textContent || ''}
          </text>
        );
      case 'g':
        return (
          <g key={node.id} {...commonProps}>
            {(node.children || []).map(child => renderSvgElement(child))}
          </g>
        );
      default:
        return null;
    }
  };

  // Single or Multi-selection Bounding Boxes (supports nested nodes via findNodeById)
  const selectedNodesList = selectedNodeIds
    .map(id => findNodeById(nodes, id))
    .filter((n): n is SvgNode => Boolean(n && !n.isLocked));

  const selectedNode = selectedNodesList.length === 1 ? selectedNodesList[0] : null;
  const bbox = selectedNode ? getNodeBoundingBox(selectedNode) : null;

  const multiBBox: BBox | null = selectedNodesList.length > 1 ? (() => {
    const boxes = selectedNodesList.map(getNodeBoundingBox);
    const minX = Math.min(...boxes.map(b => b.minX));
    const minY = Math.min(...boxes.map(b => b.minY));
    const maxX = Math.max(...boxes.map(b => b.minX + b.width));
    const maxY = Math.max(...boxes.map(b => b.minY + b.height));
    return { minX, minY, width: Math.max(10, maxX - minX), height: Math.max(10, maxY - minY) };
  })() : null;

  // Zoom directly to the selected element(s)
  const handleZoomToSelection = useCallback(() => {
    const targetBox = bbox || multiBBox;
    if (!targetBox || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const rulerOffset = settings.showRulers ? RULER_SIZE : 0;
    const padding = 80;
    const availW = Math.max(40, rect.width - rulerOffset - padding * 2);
    const availH = Math.max(40, rect.height - rulerOffset - padding * 2);
    const targetScale = clampScale(Math.min(availW / targetBox.width, availH / targetBox.height));

    setViewport({
      scale: targetScale,
      translation: {
        x: rulerOffset + (rect.width - rulerOffset - targetBox.width * targetScale) / 2 - targetBox.minX * targetScale,
        y: rulerOffset + (rect.height - rulerOffset - targetBox.height * targetScale) / 2 - targetBox.minY * targetScale,
      },
    });
  }, [bbox, multiBBox, settings.showRulers]);

  // Interactive Rulers (drag from ruler edges to drop horizontal/vertical guides onto the canvas)
  const renderRulers = () => {
    if (!settings.showRulers || containerSize.width === 0 || containerSize.height === 0) return null;
    const { major, minor } = getRulerStep(viewport.scale);

    const startWorldX = Math.floor((-viewport.translation.x) / viewport.scale / minor) * minor;
    const endWorldX = Math.ceil((containerSize.width - viewport.translation.x) / viewport.scale / minor) * minor;
    const hTicks: { world: number; screen: number; isMajor: boolean }[] = [];
    for (let x = startWorldX; x <= endWorldX; x += minor) {
      const screen = x * viewport.scale + viewport.translation.x;
      if (screen >= RULER_SIZE && screen <= containerSize.width) {
        hTicks.push({ world: Math.round(x), screen, isMajor: Math.abs(x % major) < 0.01 });
      }
    }

    const startWorldY = Math.floor((-viewport.translation.y) / viewport.scale / minor) * minor;
    const endWorldY = Math.ceil((containerSize.height - viewport.translation.y) / viewport.scale / minor) * minor;
    const vTicks: { world: number; screen: number; isMajor: boolean }[] = [];
    for (let y = startWorldY; y <= endWorldY; y += minor) {
      const screen = y * viewport.scale + viewport.translation.y;
      if (screen >= RULER_SIZE && screen <= containerSize.height) {
        vTicks.push({ world: Math.round(y), screen, isMajor: Math.abs(y % major) < 0.01 });
      }
    }

    const artboardLeft = Math.max(RULER_SIZE, viewport.translation.x);
    const artboardRight = Math.min(containerSize.width, viewport.translation.x + settings.width * viewport.scale);
    const artboardTop = Math.max(RULER_SIZE, viewport.translation.y);
    const artboardBottom = Math.min(containerSize.height, viewport.translation.y + settings.height * viewport.scale);

    return (
      <>
        {/* Top-left Ruler Corner */}
        <div
          className="absolute top-0 left-0 z-30 bg-[#0B111C] border-r border-b border-slate-800 flex items-center justify-center text-[8px] font-mono text-slate-500 pointer-events-none"
          style={{ width: RULER_SIZE, height: RULER_SIZE }}
        >
          px
        </div>

        {/* Interactive Horizontal Ruler (drag down to drop Horizontal Guide) */}
        <div
          onPointerDown={(e) => startCreateGuideFromRuler('horizontal', e)}
          title="Drag down to add a Horizontal Guide"
          className="absolute top-0 left-0 right-0 z-25 bg-[#0B111C]/95 hover:bg-[#11192B] border-b border-slate-800 pointer-events-auto overflow-hidden cursor-row-resize transition-colors"
          style={{ height: RULER_SIZE, paddingLeft: RULER_SIZE }}
        >
          {artboardRight > artboardLeft && (
            <div
              className="absolute top-0 bottom-0 bg-indigo-500/10 border-x border-indigo-500/30 pointer-events-none"
              style={{ left: artboardLeft, width: artboardRight - artboardLeft }}
            />
          )}
          {hTicks.map((t, idx) => (
            <div
              key={idx}
              className="absolute bottom-0 border-l border-slate-700 pointer-events-none"
              style={{ left: t.screen, height: t.isMajor ? 10 : 4 }}
            >
              {t.isMajor && (
                <span className="absolute -top-2.5 left-1 text-[9px] font-mono text-slate-400 select-none">
                  {t.world}
                </span>
              )}
            </div>
          ))}
          {cursorArtboardPos && (
            <div
              className="absolute top-0 bottom-0 w-[1px] bg-cyan-400/80 pointer-events-none"
              style={{ left: cursorArtboardPos.x * viewport.scale + viewport.translation.x }}
            />
          )}
        </div>

        {/* Interactive Vertical Ruler (drag right to drop Vertical Guide) */}
        <div
          onPointerDown={(e) => startCreateGuideFromRuler('vertical', e)}
          title="Drag right to add a Vertical Guide"
          className="absolute top-0 left-0 bottom-0 z-25 bg-[#0B111C]/95 hover:bg-[#11192B] border-r border-slate-800 pointer-events-auto overflow-hidden cursor-col-resize transition-colors"
          style={{ width: RULER_SIZE, paddingTop: RULER_SIZE }}
        >
          {artboardBottom > artboardTop && (
            <div
              className="absolute left-0 right-0 bg-indigo-500/10 border-y border-indigo-500/30 pointer-events-none"
              style={{ top: artboardTop, height: artboardBottom - artboardTop }}
            />
          )}
          {vTicks.map((t, idx) => (
            <div
              key={idx}
              className="absolute right-0 border-t border-slate-700 pointer-events-none"
              style={{ top: t.screen, width: t.isMajor ? 10 : 4 }}
            >
              {t.isMajor && (
                <span
                  className="absolute left-0.5 top-0.5 text-[9px] font-mono text-slate-400 select-none origin-top-left -rotate-90 translate-y-4"
                >
                  {t.world}
                </span>
              )}
            </div>
          ))}
          {cursorArtboardPos && (
            <div
              className="absolute left-0 right-0 h-[1px] bg-cyan-400/80 pointer-events-none"
              style={{ top: cursorArtboardPos.y * viewport.scale + viewport.translation.y }}
            />
          )}
        </div>
      </>
    );
  };

  // Render interactive Guides overlay
  const renderGuides = () => {
    if (!showGuides && !guideDrag) return null;

    const previewGuide = guideDrag && guideDrag.mode === 'create' ? guideDrag : null;

    return (
      <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
        {showGuides && guides.map(guide => {
          const isSnapped = activeSnapGuideIds.includes(guide.id);
          const isHovered = hoveredGuideId === guide.id;
          const isHorizontal = guide.orientation === 'horizontal';
          const screenPos = isHorizontal
            ? guide.position * viewport.scale + viewport.translation.y
            : guide.position * viewport.scale + viewport.translation.x;

          return (
            <div
              key={guide.id}
              onMouseEnter={() => setHoveredGuideId(guide.id)}
              onMouseLeave={() => setHoveredGuideId(prev => prev === guide.id ? null : prev)}
              onPointerDown={(e) => startMoveExistingGuide(guide, e)}
              className={`absolute pointer-events-auto group ${
                isHorizontal
                  ? `left-0 right-0 h-[9px] -translate-y-[4px] ${guide.locked ? 'cursor-default' : 'cursor-row-resize'}`
                  : `top-0 bottom-0 w-[9px] -translate-x-[4px] ${guide.locked ? 'cursor-default' : 'cursor-col-resize'}`
              }`}
              style={isHorizontal ? { top: screenPos } : { left: screenPos }}
            >
              {/* Crisp 1px Guide Line */}
              <div
                className={`absolute transition-colors ${
                  isHorizontal ? 'left-0 right-0 top-[4px] h-[1px]' : 'top-0 bottom-0 left-[4px] w-[1px]'
                } ${
                  isSnapped
                    ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.9)]'
                    : isHovered
                    ? 'bg-cyan-300'
                    : guide.locked
                    ? 'bg-amber-400/60'
                    : 'bg-cyan-400/75'
                }`}
              />

              {/* Hover Guide Coordinate Pill */}
              {isHovered && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`absolute z-30 flex items-center gap-1 bg-[#0E1522]/95 border border-cyan-500/40 rounded px-1.5 py-0.5 text-[10px] font-mono text-cyan-200 shadow-lg whitespace-nowrap ${
                    isHorizontal ? 'left-8 -top-5' : 'top-8 left-2'
                  }`}
                >
                  <span>{isHorizontal ? 'Y' : 'X'}: {Math.round(guide.position)}</span>
                  <button
                    onClick={() => handleToggleGuideLock(guide.id)}
                    title={guide.locked ? 'Unlock Guide' : 'Lock Guide'}
                    className="p-0.5 hover:text-white text-slate-400"
                  >
                    {guide.locked ? <Lock className="w-2.5 h-2.5 text-amber-400" /> : <Unlock className="w-2.5 h-2.5" />}
                  </button>
                  <button
                    onClick={() => handleDeleteGuide(guide.id)}
                    title="Delete Guide"
                    className="p-0.5 hover:text-rose-400 text-slate-400"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {/* Drag-from-Ruler Live Guide Preview */}
        {previewGuide && (
          <div
            className={`absolute ${
              previewGuide.orientation === 'horizontal'
                ? 'left-0 right-0 border-t border-dashed border-cyan-300'
                : 'top-0 bottom-0 border-l border-dashed border-cyan-300'
            }`}
            style={
              previewGuide.orientation === 'horizontal'
                ? { top: previewGuide.position * viewport.scale + viewport.translation.y }
                : { left: previewGuide.position * viewport.scale + viewport.translation.x }
            }
          >
            <span className="inline-block m-2 px-1.5 py-0.5 rounded bg-cyan-950/90 border border-cyan-500/50 text-[10px] font-mono text-cyan-200 shadow">
              {previewGuide.isInsideCanvas
                ? `${previewGuide.orientation === 'horizontal' ? 'Y' : 'X'}: ${previewGuide.position}px`
                : 'Drop on canvas to add guide'}
            </span>
          </div>
        )}
      </div>
    );
  };

  // Compute cursor class based on active navigation/drawing mode
  const cursorClass = guideDrag
    ? guideDrag.orientation === 'horizontal'
      ? 'cursor-row-resize'
      : 'cursor-col-resize'
    : isPanning
    ? 'cursor-grabbing'
    : spacePressed || activeTool === 'pan'
    ? 'cursor-grab'
    : activeTool === 'zoom'
    ? altPressed
      ? 'cursor-zoom-out'
      : 'cursor-zoom-in'
    : ['pen', 'rect', 'circle', 'polygon', 'star', 'line'].includes(activeTool)
    ? 'cursor-crosshair'
    : '';

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => setCursorArtboardPos(null)}
      className={`relative flex-1 h-full w-full bg-[#070B12] overflow-hidden select-none outline-none touch-none ${cursorClass}`}
    >
      {/* Dynamic Interactive Rulers */}
      {renderRulers()}

      {/* Snap Guides Overlay */}
      {renderGuides()}

      {/* Floating Viewport Navigation & Snapping Toolbar */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute top-6 right-2 md:top-7 md:right-3 z-30 flex flex-wrap items-center justify-end gap-0.5 md:gap-1 max-w-[calc(100%-2.25rem)] bg-[#0E1522]/90 backdrop-blur border border-slate-800 p-1 rounded-lg text-slate-300 text-xs shadow-xl"
      >
        {onSetActiveTool && (
          <>
            <button
              onClick={() => onSetActiveTool(activeTool === 'pan' ? 'select' : 'pan')}
              title="Hand / Pan Tool (H or Space+Drag)"
              className={`p-1.5 rounded transition-colors ${
                activeTool === 'pan' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Hand className="w-3.5 h-3.5" />
            </button>
            <div className="h-3 w-[1px] bg-slate-800 mx-0.5" />
          </>
        )}

        <button
          onClick={() => zoomAroundCenter(1 / 1.25, true)}
          title="Zoom Out (Ctrl+-)"
          className="p-1.5 rounded hover:bg-slate-800 hover:text-white"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>

        {/* Zoom Percentage & Presets Dropdown */}
        <div className="relative">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIsZoomMenuOpen(prev => !prev);
            }}
            title="Zoom Presets"
            className="flex items-center gap-0.5 font-mono text-[11px] px-1.5 py-1 rounded hover:bg-slate-800 tabular-nums text-indigo-400"
          >
            <span>{Math.round(viewport.scale * 100)}%</span>
            <ChevronDown className="w-3 h-3 text-slate-500" />
          </button>

          {isZoomMenuOpen && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute right-0 mt-1.5 w-40 bg-[#0E1522] border border-slate-700 rounded-lg shadow-2xl py-1 z-40 text-xs text-slate-200"
            >
              {ZOOM_PRESETS.map(preset => (
                <button
                  key={preset}
                  onClick={() => {
                    zoomAroundCenter(preset, false);
                    setIsZoomMenuOpen(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 hover:bg-slate-800 flex items-center justify-between font-mono ${
                    Math.abs(viewport.scale - preset) < 0.02 ? 'text-indigo-400 bg-indigo-500/10' : ''
                  }`}
                >
                  <span>{Math.round(preset * 100)}%</span>
                  {preset === 1 && <span className="text-[10px] text-slate-500">Ctrl+0</span>}
                </button>
              ))}
              <div className="my-1 border-t border-slate-800" />
              <button
                onClick={() => {
                  handleFitToScreen();
                  setIsZoomMenuOpen(false);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-slate-800 flex items-center justify-between"
              >
                <span>Fit Artboard</span>
                <span className="text-[10px] font-mono text-slate-500">Ctrl+1</span>
              </button>
              <button
                onClick={() => {
                  handleZoomToSelection();
                  setIsZoomMenuOpen(false);
                }}
                disabled={!bbox && !multiBBox}
                className="w-full text-left px-3 py-1.5 hover:bg-slate-800 disabled:opacity-40 flex items-center justify-between"
              >
                <span>Zoom to Selection</span>
              </button>
              <button
                onClick={() => {
                  handleCenterArtboard();
                  setIsZoomMenuOpen(false);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-slate-800 flex items-center justify-between"
              >
                <span>Center Artboard</span>
              </button>
            </div>
          )}
        </div>

        <button
          onClick={() => zoomAroundCenter(1.25, true)}
          title="Zoom In (Ctrl++)"
          className="p-1.5 rounded hover:bg-slate-800 hover:text-white"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleResetZoom}
          title="Reset to 100% (Ctrl+0)"
          className="hidden sm:inline-flex p-1.5 rounded hover:bg-slate-800 hover:text-white"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleFitToScreen}
          title="Fit Canvas to Viewport (Ctrl+1)"
          className="p-1.5 rounded hover:bg-slate-800 hover:text-white"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleCenterArtboard}
          title="Center Artboard"
          className="hidden sm:inline-flex p-1.5 rounded hover:bg-slate-800 hover:text-white"
        >
          <Crosshair className="w-3.5 h-3.5" />
        </button>
        <div className="h-3 w-[1px] bg-slate-800 mx-0.5" />
        <button
          onClick={() => setSettings(prev => ({ ...prev, showGrid: !prev.showGrid }))}
          title="Toggle Grid"
          className={`p-1.5 rounded ${settings.showGrid ? 'bg-indigo-600/30 text-indigo-300' : 'hover:bg-slate-800'}`}
        >
          <Grid className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => setSettings(prev => ({ ...prev, snapToGrid: !prev.snapToGrid }))}
          title="Toggle Snap to Grid"
          className={`p-1.5 rounded ${settings.snapToGrid ? 'bg-indigo-600/30 text-indigo-300' : 'hover:bg-slate-800'}`}
        >
          <Magnet className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => setSettings(prev => ({ ...prev, showRulers: !prev.showRulers }))}
          title="Toggle Interactive Rulers (Drag from Rulers to Drop Guides)"
          className={`p-1.5 rounded ${settings.showRulers ? 'bg-indigo-600/30 text-indigo-300' : 'hover:bg-slate-800'}`}
        >
          <Ruler className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => setSettings(prev => ({ ...prev, snapToGuides: prev.snapToGuides === false ? true : false }))}
          title="Toggle Snap to Guides"
          className={`p-1.5 rounded ${snapToGuides ? 'bg-cyan-600/30 text-cyan-300' : 'hover:bg-slate-800'}`}
        >
          <LocateFixed className="w-3.5 h-3.5" />
        </button>
        {guides.length > 0 && (
          <>
            <button
              onClick={() => setSettings(prev => ({ ...prev, showGuides: prev.showGuides === false ? true : false }))}
              title={showGuides ? 'Hide Guides' : 'Show Guides'}
              className={`p-1.5 rounded ${showGuides ? 'bg-cyan-600/20 text-cyan-300' : 'hover:bg-slate-800 text-slate-500'}`}
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleClearGuides}
              title={`Clear All Guides (${guides.length})`}
              className="p-1.5 rounded hover:bg-red-500/20 hover:text-red-300 text-slate-400"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>

      {/* Bottom-Left Viewport Coordinates & Transform HUD */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-2 left-6 sm:bottom-3 sm:left-7 z-20 flex items-center gap-2 sm:gap-3 bg-[#0E1522]/85 backdrop-blur border border-slate-800/90 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-md text-[10px] font-mono text-slate-400 shadow-lg pointer-events-auto max-w-[calc(100%-2.25rem)]"
      >
        <span className="text-slate-300 tabular-nums whitespace-nowrap">
          {cursorArtboardPos ? `X: ${cursorArtboardPos.x}  Y: ${cursorArtboardPos.y}` : 'X: —  Y: —'}
        </span>
        <span className="hidden sm:inline-block h-2.5 w-[1px] bg-slate-800" />
        <span className="hidden sm:inline tabular-nums whitespace-nowrap">
          Pan: {Math.round(viewport.translation.x)}, {Math.round(viewport.translation.y)}
        </span>
        <span className="h-2.5 w-[1px] bg-slate-800" />
        <span className="text-indigo-400 tabular-nums whitespace-nowrap">
          {(viewport.scale * 100).toFixed(0)}%
        </span>
        {guides.length > 0 && (
          <>
            <span className="h-2.5 w-[1px] bg-slate-800" />
            <span className="text-cyan-400 tabular-nums whitespace-nowrap">
              Guides: {guides.length}
            </span>
          </>
        )}
        <span className="hidden xl:inline text-slate-500">
          · Drag Rulers for Guides · Drag Canvas to Marquee Select
        </span>
      </div>

      {/* Main Pan/Zoom Matrix Container */}
      <div
        style={{
          transform: `translate3d(${viewport.translation.x}px, ${viewport.translation.y}px, 0) scale(${viewport.scale})`,
          transformOrigin: '0 0',
          position: 'absolute',
          top: 0,
          left: 0,
          willChange: 'transform',
        }}
      >
        {/* Crisp Artboard Header Label (inverse-scaled) */}
        <div
          className="absolute left-0 text-[11px] font-mono text-slate-400 whitespace-nowrap pointer-events-none select-none flex items-center gap-2"
          style={{
            bottom: '100%',
            marginBottom: `${6 / viewport.scale}px`,
            transform: `scale(${1 / viewport.scale})`,
            transformOrigin: '0 100%',
          }}
        >
          <span className="text-slate-300 font-medium">Artboard</span>
          <span className="text-slate-500">{settings.width} × {settings.height}px</span>
        </div>

        {/* Canvas Board Surface */}
        <div
          className={`relative shadow-2xl transition-shadow ${
            settings.showGrid ? 'canvas-grid-dots' : ''
          }`}
          style={{
            width: settings.width,
            height: settings.height,
            backgroundColor: settings.background || '#0B0F17',
            backgroundSize: settings.showGrid ? `${settings.gridSize}px ${settings.gridSize}px` : undefined,
            boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(255, 255, 255, 0.08)',
          }}
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${settings.width} ${settings.height}`}
            width={settings.width}
            height={settings.height}
            className="overflow-visible"
          >
            {/* Render all Document SvgNodes */}
            {nodes.map(node => renderSvgElement(node))}

            {/* In-Progress Pen Tool Drawing Path */}
            {activeTool === 'pen' && penPoints.length > 0 && (
              <g className="pointer-events-none">
                <path
                  d={`M ${penPoints.map(p => `${p.x} ${p.y}`).join(' L ')}`}
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth={2 / viewport.scale}
                  strokeDasharray={`${4 / viewport.scale} ${4 / viewport.scale}`}
                />
                {penPoints.map((pt, i) => (
                  <circle
                    key={i}
                    cx={pt.x}
                    cy={pt.y}
                    r={(i === 0 ? 5 : 4) / viewport.scale}
                    fill={i === 0 ? '#38BDF8' : '#ffffff'}
                    stroke="#0284C7"
                    strokeWidth={1.5 / viewport.scale}
                  />
                ))}
              </g>
            )}

            {/* In-Progress Shape Drawing Preview */}
            {drawingState.isDrawing && (
              <g className="pointer-events-none opacity-80">
                {activeTool === 'rect' && (
                  <rect
                    x={Math.min(drawingState.startPoint.x, drawingState.currentPoint.x)}
                    y={Math.min(drawingState.startPoint.y, drawingState.currentPoint.y)}
                    width={Math.abs(drawingState.currentPoint.x - drawingState.startPoint.x)}
                    height={Math.abs(drawingState.currentPoint.y - drawingState.startPoint.y)}
                    fill="rgba(99, 102, 241, 0.2)"
                    stroke="#6366F1"
                    strokeWidth={2 / viewport.scale}
                    strokeDasharray={`${4 / viewport.scale} ${4 / viewport.scale}`}
                  />
                )}
                {activeTool === 'circle' && (
                  <ellipse
                    cx={(drawingState.startPoint.x + drawingState.currentPoint.x) / 2}
                    cy={(drawingState.startPoint.y + drawingState.currentPoint.y) / 2}
                    rx={Math.abs(drawingState.currentPoint.x - drawingState.startPoint.x) / 2}
                    ry={Math.abs(drawingState.currentPoint.y - drawingState.startPoint.y) / 2}
                    fill="rgba(6, 182, 212, 0.2)"
                    stroke="#06B6D4"
                    strokeWidth={2 / viewport.scale}
                    strokeDasharray={`${4 / viewport.scale} ${4 / viewport.scale}`}
                  />
                )}
                {activeTool === 'line' && (
                  <line
                    x1={drawingState.startPoint.x}
                    y1={drawingState.startPoint.y}
                    x2={drawingState.currentPoint.x}
                    y2={drawingState.currentPoint.y}
                    stroke="#38BDF8"
                    strokeWidth={2 / viewport.scale}
                    strokeDasharray={`${4 / viewport.scale} ${4 / viewport.scale}`}
                  />
                )}
              </g>
            )}

            {/* Single Selection Transform Bounding Box Gizmo */}
            {activeTool === 'select' && bbox && selectedNode && (
              <g className="selection-gizmo pointer-events-auto">
                <rect
                  x={bbox.minX}
                  y={bbox.minY}
                  width={bbox.width}
                  height={bbox.height}
                  fill="none"
                  stroke="#6366F1"
                  strokeWidth={1.5 / viewport.scale}
                  strokeDasharray={`${4 / viewport.scale} ${4 / viewport.scale}`}
                  className="cursor-move"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const pt = screenToCanvas(e.clientX, e.clientY, false);
                    setTransformDrag({
                      active: true,
                      handle: 'move',
                      startPoint: pt,
                      initialAttrs: { ...selectedNode.attributes },
                      initialBBox: bbox,
                    });
                  }}
                />

                {['tl', 'tr', 'br', 'bl'].map((corner) => {
                  const cx = corner.includes('r') ? bbox.minX + bbox.width : bbox.minX;
                  const cy = corner.includes('b') ? bbox.minY + bbox.height : bbox.minY;
                  const size = 8 / viewport.scale;
                  return (
                    <rect
                      key={corner}
                      x={cx - size / 2}
                      y={cy - size / 2}
                      width={size}
                      height={size}
                      fill="#FFFFFF"
                      stroke="#6366F1"
                      strokeWidth={1.5 / viewport.scale}
                      className="cursor-nwse-resize hover:scale-125 transition-transform"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const pt = getCanvasPoint(e);
                        setTransformDrag({
                          active: true,
                          handle: corner,
                          startPoint: pt,
                          initialAttrs: { ...selectedNode.attributes },
                          initialBBox: bbox,
                        });
                      }}
                    />
                  );
                })}

                <g>
                  <line
                    x1={bbox.minX + bbox.width / 2}
                    y1={bbox.minY}
                    x2={bbox.minX + bbox.width / 2}
                    y2={bbox.minY - 20 / viewport.scale}
                    stroke="#6366F1"
                    strokeWidth={1.2 / viewport.scale}
                  />
                  <circle
                    cx={bbox.minX + bbox.width / 2}
                    cy={bbox.minY - 20 / viewport.scale}
                    r={5 / viewport.scale}
                    fill="#38BDF8"
                    stroke="#FFFFFF"
                    strokeWidth={1.2 / viewport.scale}
                    className="cursor-alias hover:scale-125 transition-transform"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const pt = getCanvasPoint(e);
                      setTransformDrag({
                        active: true,
                        handle: 'rotate',
                        startPoint: pt,
                        initialAttrs: { ...selectedNode.attributes },
                        initialBBox: bbox,
                      });
                    }}
                  />
                </g>
              </g>
            )}

            {/* Multi-Selection Combined Bounding Box & Individual Highlights */}
            {activeTool === 'select' && multiBBox && (
              <g className="multi-selection-gizmo pointer-events-auto">
                {selectedNodesList.map(n => {
                  const nb = getNodeBoundingBox(n);
                  return (
                    <rect
                      key={`sel-${n.id}`}
                      x={nb.minX}
                      y={nb.minY}
                      width={nb.width}
                      height={nb.height}
                      fill="rgba(99, 102, 241, 0.06)"
                      stroke="#818CF8"
                      strokeWidth={1 / viewport.scale}
                      className="pointer-events-none"
                    />
                  );
                })}
                <rect
                  x={multiBBox.minX}
                  y={multiBBox.minY}
                  width={multiBBox.width}
                  height={multiBBox.height}
                  fill="rgba(99, 102, 241, 0.05)"
                  stroke="#6366F1"
                  strokeWidth={1.5 / viewport.scale}
                  strokeDasharray={`${5 / viewport.scale} ${3 / viewport.scale}`}
                  className="cursor-move"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const pt = screenToCanvas(e.clientX, e.clientY, false);
                    const multiMap: Record<string, { type: SvgNode['type']; attrs: Record<string, any> }> = {};
                    selectedNodesList.forEach(n => {
                      multiMap[n.id] = { type: n.type, attrs: { ...n.attributes } };
                    });
                    setTransformDrag({
                      active: true,
                      handle: 'multi-move',
                      startPoint: pt,
                      initialAttrs: {},
                      initialBBox: multiBBox,
                      multiInitialAttrs: multiMap,
                    });
                  }}
                />
                {['tl', 'tr', 'br', 'bl'].map((corner) => {
                  const cx = corner.includes('r') ? multiBBox.minX + multiBBox.width : multiBBox.minX;
                  const cy = corner.includes('b') ? multiBBox.minY + multiBBox.height : multiBBox.minY;
                  const size = 7 / viewport.scale;
                  return (
                    <rect
                      key={corner}
                      x={cx - size / 2}
                      y={cy - size / 2}
                      width={size}
                      height={size}
                      fill="#6366F1"
                      stroke="#FFFFFF"
                      strokeWidth={1.2 / viewport.scale}
                      className="pointer-events-none"
                    />
                  );
                })}
              </g>
            )}

            {/* Direct Node & Bezier Tangent Handles */}
            {activeTool === 'node' && editingPathNodes.length > 0 && (
              <g className="node-gizmo pointer-events-auto">
                {editingPathNodes.map((pNode, idx) => (
                  <g key={pNode.id}>
                    {pNode.handleIn && (
                      <>
                        <line
                          x1={pNode.x}
                          y1={pNode.y}
                          x2={pNode.handleIn.x}
                          y2={pNode.handleIn.y}
                          stroke="#06B6D4"
                          strokeWidth={1 / viewport.scale}
                          strokeDasharray={`${2 / viewport.scale} ${2 / viewport.scale}`}
                        />
                        <circle
                          cx={pNode.handleIn.x}
                          cy={pNode.handleIn.y}
                          r={4 / viewport.scale}
                          fill="#06B6D4"
                          stroke="#FFFFFF"
                          strokeWidth={1 / viewport.scale}
                          className="cursor-crosshair"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setDraggingNodeIndex({ index: idx, handleType: 'in' });
                          }}
                        />
                      </>
                    )}

                    {pNode.handleOut && (
                      <>
                        <line
                          x1={pNode.x}
                          y1={pNode.y}
                          x2={pNode.handleOut.x}
                          y2={pNode.handleOut.y}
                          stroke="#06B6D4"
                          strokeWidth={1 / viewport.scale}
                          strokeDasharray={`${2 / viewport.scale} ${2 / viewport.scale}`}
                        />
                        <circle
                          cx={pNode.handleOut.x}
                          cy={pNode.handleOut.y}
                          r={4 / viewport.scale}
                          fill="#06B6D4"
                          stroke="#FFFFFF"
                          strokeWidth={1 / viewport.scale}
                          className="cursor-crosshair"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setDraggingNodeIndex({ index: idx, handleType: 'out' });
                          }}
                        />
                      </>
                    )}

                    <circle
                      cx={pNode.x}
                      cy={pNode.y}
                      r={5 / viewport.scale}
                      fill="#6366F1"
                      stroke="#FFFFFF"
                      strokeWidth={1.5 / viewport.scale}
                      className="cursor-move hover:scale-125 transition-transform"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setDraggingNodeIndex({ index: idx, handleType: 'anchor' });
                      }}
                    />
                  </g>
                ))}
              </g>
            )}
          </svg>
        </div>
      </div>

      {/* Drag-to-Select Marquee Box Overlay */}
      {selectionMarquee && (
        <div
          className="absolute border border-indigo-400 bg-indigo-500/15 pointer-events-none z-30"
          style={{
            left: Math.min(selectionMarquee.startX, selectionMarquee.currentX),
            top: Math.min(selectionMarquee.startY, selectionMarquee.currentY),
            width: Math.abs(selectionMarquee.currentX - selectionMarquee.startX),
            height: Math.abs(selectionMarquee.currentY - selectionMarquee.startY),
          }}
        />
      )}

      {/* Screen-Space Zoom Marquee Overlay */}
      {zoomMarquee && (
        <div
          className="absolute border border-cyan-400 bg-cyan-500/15 pointer-events-none z-30"
          style={{
            left: Math.min(zoomMarquee.startX, zoomMarquee.currentX),
            top: Math.min(zoomMarquee.startY, zoomMarquee.currentY),
            width: Math.abs(zoomMarquee.currentX - zoomMarquee.startX),
            height: Math.abs(zoomMarquee.currentY - zoomMarquee.startY),
          }}
        />
      )}
    </div>
  );
};
