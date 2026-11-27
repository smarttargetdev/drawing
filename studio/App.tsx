import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { 
  ProjectDocument, 
  SvgNode, 
  ToolType, 
  ViewMode, 
  PlatformPreset, 
  CanvasSettings, 
  AnimationTimeline, 
  Keyframe, 
  EasingType 
} from './types/editor';
import { PluginContext } from './types/plugin';
import { Header } from './components/Header';
import { LeftDock } from './components/LeftDock';
import { Canvas } from './components/Canvas';
import { RightDock } from './components/RightDock';
import { SvgHierarchyPanel } from './components/SvgHierarchyPanel';
import { XmlEditorPane } from './components/XmlEditorPane';
import { Timeline } from './components/Timeline';
import { AiAssistantModal } from './components/AiAssistantModal';
import { ExportModal } from './components/ExportModal';
import { PluginManagerModal } from './components/PluginManagerModal';
import { DocsModal, DocTab } from './components/DocsModal';
import { AboutModal } from './components/AboutModal';
import { OpenSvgUrlModal } from './components/OpenSvgUrlModal';
import { SettingsModal } from './components/SettingsModal';
import { SplashScreen } from './components/SplashScreen';
import { documentationData } from './docs/documentationData';
import { sampleCyberEmblem } from './utils/sampleDocuments';
import { SettingsScreenId, SystemSettings } from './types/settings';
import { loadSystemSettings, resetSystemSettings, saveSystemSettings } from './utils/settingsStorage';
import { nodesToSvgString, svgStringToNodes, generateId, downloadBlob } from './utils/svgParser';
import {
  findNodeById,
  findNodeLocation,
  cloneNodeDeep,
  moveNodeSiblingOrder,
  ungroupNodeInTree,
  updateNodeInTree,
  removeNodeFromTree,
  insertNodeInTree,
} from './utils/treeUtils';
import { HistoryManager } from './utils/history';
import { defaultPluginRegistry } from './plugins';
import { getAnimatedNodeAttributes } from './utils/animationEngine';
import {
  MousePointer,
  Hand,
  GitCommit,
  PenTool,
  Square,
  Circle,
  Type,
  Search,
  Copy,
  Trash2,
  Layers,
  GitBranch,
  Sliders,
  Film,
  Maximize2,
  X,
  Group,
  Ungroup,
} from 'lucide-react';

export default function App() {
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(() => loadSystemSettings());
  // Document state initialized with the rich Cyber Emblem sample
  const [doc, setDoc] = useState<ProjectDocument>(sampleCyberEmblem);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>(['central_energy_orb']);
  const [activeTool, setActiveTool] = useState<ToolType | string>('select');
  const [viewMode, setViewMode] = useState<ViewMode>('canvas');
  const [platform, setPlatform] = useState<PlatformPreset>(() => loadSystemSettings().defaultPlatform);
  const [isHierarchyOpen, setIsHierarchyOpen] = useState<boolean>(true);
  const [mobilePanel, setMobilePanel] = useState<'none' | 'tools' | 'hierarchy' | 'inspector' | 'timeline'>('none');
  const [splashMode, setSplashMode] = useState<'startup' | 'manual' | null>(() =>
    loadSystemSettings().showSplashOnStartup ? 'startup' : null
  );

  // Modals state
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isPluginModalOpen, setIsPluginModalOpen] = useState(false);
  const [isDocsModalOpen, setIsDocsModalOpen] = useState(false);
  const [activeDocTab, setActiveDocTab] = useState<DocTab>('documentation');
  const [isAboutModalOpen, setIsAboutModalOpen] = useState(false);
  const [isOpenUrlModalOpen, setIsOpenUrlModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [settingsScreen, setSettingsScreen] = useState<SettingsScreenId>('ai');

  // Toast notification state
  const [toast, setToast] = useState<{ message: string; type: 'info' | 'success' | 'warning' | 'error' } | null>(null);

  // Undo / Redo History Manager
  const historyRef = useRef<HistoryManager>(
    new HistoryManager(sampleCyberEmblem.rootNodes, ['central_energy_orb'], loadSystemSettings().historyMaxDepth)
  );
  const [, setHistoryTick] = useState(0); // Trigger re-render on history push/undo/redo

  const notify = useCallback((message: string, type: 'info' | 'success' | 'warning' | 'error' = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  // Sync XML representation
  const currentSvgString = useMemo(() => {
    return nodesToSvgString(doc.rootNodes, doc.canvas, { standalone: systemSettings.svgExportStandalone });
  }, [doc.rootNodes, doc.canvas, systemSettings.svgExportStandalone]);

  // Compute animated attributes map for active keyframes
  const animatedAttributesMap = useMemo(() => {
    if (doc.animation.keyframes.length === 0) return {};
    const map: Record<string, any> = {};
    for (const node of doc.rootNodes) {
      map[node.id] = getAnimatedNodeAttributes(node, doc.animation.currentTimeMs, doc.animation.keyframes);
    }
    return map;
  }, [doc.rootNodes, doc.animation.currentTimeMs, doc.animation.keyframes]);

  // State modification helpers with history capture
  const updateNodes = useCallback((newNodes: SvgNode[], actionDesc = 'Edit Document', forceSnapshot = false) => {
    setDoc(prev => ({
      ...prev,
      rootNodes: newNodes,
      updatedAt: new Date().toISOString(),
    }));
    historyRef.current.push(newNodes, selectedNodeIds, actionDesc, forceSnapshot);
    setHistoryTick(t => t + 1);
  }, [selectedNodeIds]);

  const handleUpdateNode = useCallback((id: string, updates: Partial<SvgNode>, actionDesc = 'Update Node') => {
    function recursiveUpdate(nodes: SvgNode[]): SvgNode[] {
      return nodes.map(node => {
        if (node.id === id) {
          const mergedAttrs = updates.attributes ? { ...node.attributes, ...updates.attributes } : node.attributes;
          return {
            ...node,
            ...updates,
            attributes: mergedAttrs,
          };
        }
        if (node.children) {
          return {
            ...node,
            children: recursiveUpdate(node.children),
          };
        }
        return node;
      });
    }

    const updated = recursiveUpdate(doc.rootNodes);
    updateNodes(updated, actionDesc);
  }, [doc.rootNodes, updateNodes]);

  const handleAddNode = useCallback((newNode: SvgNode, actionDesc = 'Add Element') => {
    const updated = [...doc.rootNodes, newNode];
    updateNodes(updated, actionDesc, true);
    setSelectedNodeIds([newNode.id]);
  }, [doc.rootNodes, updateNodes]);

  const handleDeleteNode = useCallback((id: string) => {
    function recursiveDelete(nodes: SvgNode[]): SvgNode[] {
      return nodes
        .filter(n => n.id !== id)
        .map(n => n.children ? { ...n, children: recursiveDelete(n.children) } : n);
    }
    const updated = recursiveDelete(doc.rootNodes);
    updateNodes(updated, 'Delete Layer', true);
    setSelectedNodeIds(prev => prev.filter(selectedId => selectedId !== id));
  }, [doc.rootNodes, updateNodes]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedNodeIds.length === 0) return;
    function recursiveDeleteSelected(nodes: SvgNode[]): SvgNode[] {
      return nodes
        .filter(n => !selectedNodeIds.includes(n.id))
        .map(n => n.children ? { ...n, children: recursiveDeleteSelected(n.children) } : n);
    }
    const updated = recursiveDeleteSelected(doc.rootNodes);
    updateNodes(updated, `Delete ${selectedNodeIds.length} Elements`, true);
    setSelectedNodeIds([]);
  }, [doc.rootNodes, selectedNodeIds, updateNodes]);

  const handleBatchUpdateNodes = useCallback((
    updatesList: { id: string; attributes: Partial<SvgNode['attributes']> }[],
    actionDesc = 'Batch Update'
  ) => {
    let nextTree = doc.rootNodes;
    for (const item of updatesList) {
      nextTree = updateNodeInTree(nextTree, item.id, node => ({
        ...node,
        attributes: { ...node.attributes, ...item.attributes },
      }));
    }
    updateNodes(nextTree, actionDesc);
  }, [doc.rootNodes, updateNodes]);

  const handleDuplicateSelected = useCallback(() => {
    if (selectedNodeIds.length === 0) return;
    let nextTree = doc.rootNodes;
    const newIds: string[] = [];

    for (const id of selectedNodeIds) {
      const loc = findNodeLocation(nextTree, id);
      if (!loc) continue;
      const cloned = cloneNodeDeep(loc.node, 20);
      nextTree = insertNodeInTree(nextTree, loc.parent ? loc.parent.id : null, loc.index + 1, cloned);
      newIds.push(cloned.id);
    }

    if (newIds.length > 0) {
      updateNodes(nextTree, 'Duplicate Selected', true);
      setSelectedNodeIds(newIds);
    }
  }, [doc.rootNodes, selectedNodeIds, updateNodes]);

  // Undo & Redo Handlers
  const handleUndo = useCallback(() => {
    const previous = historyRef.current.undo();
    if (previous) {
      setDoc(prev => ({
        ...prev,
        rootNodes: previous.nodes,
      }));
      setSelectedNodeIds(previous.selectedNodeIds);
      setHistoryTick(t => t + 1);
      notify(`Undo: ${previous.action}`, 'info');
    }
  }, [notify]);

  const handleRedo = useCallback(() => {
    const next = historyRef.current.redo();
    if (next) {
      setDoc(prev => ({
        ...prev,
        rootNodes: next.nodes,
      }));
      setSelectedNodeIds(next.selectedNodeIds);
      setHistoryTick(t => t + 1);
      notify(`Redo: ${next.action}`, 'info');
    }
  }, [notify]);

  // Layer Reordering (works recursively within current parent)
  const handleMoveNodeDepth = useCallback((id: string, direction: 'up' | 'down' | 'front' | 'back') => {
    const newNodes = moveNodeSiblingOrder(doc.rootNodes, id, direction);
    if (newNodes !== doc.rootNodes) {
      updateNodes(newNodes, `Reorder Layer ${direction}`);
    }
  }, [doc.rootNodes, updateNodes]);

  // Grouping (supports nested nodes too)
  const handleGroupSelected = useCallback(() => {
    if (selectedNodeIds.length < 2) return;
    const selectedNodes: SvgNode[] = [];
    let workingTree = doc.rootNodes;
    let firstParentId: string | null = null;
    let firstIndex = workingTree.length;

    selectedNodeIds.forEach((id, idx) => {
      const loc = findNodeLocation(workingTree, id);
      if (loc) {
        if (idx === 0) {
          firstParentId = loc.parent ? loc.parent.id : null;
          firstIndex = loc.index;
        }
        const res = removeNodeFromTree(workingTree, id);
        if (res.removed) {
          selectedNodes.push(res.removed);
          workingTree = res.tree;
        }
      }
    });

    if (selectedNodes.length < 2) return;

    const groupNode: SvgNode = {
      id: generateId('group'),
      type: 'g',
      name: `Group (${selectedNodes.length})`,
      attributes: {},
      children: selectedNodes,
      isVisible: true,
      isLocked: false,
    };

    const updated = insertNodeInTree(workingTree, firstParentId, firstIndex, groupNode);
    updateNodes(updated, 'Group Elements', true);
    setSelectedNodeIds([groupNode.id]);
  }, [doc.rootNodes, selectedNodeIds, updateNodes]);

  const handleUngroupSelected = useCallback(() => {
    if (selectedNodeIds.length === 0) return;
    const primaryId = selectedNodeIds[0];
    const { tree, childIds } = ungroupNodeInTree(doc.rootNodes, primaryId);
    if (childIds.length === 0 && tree === doc.rootNodes) return;

    updateNodes(tree, 'Ungroup Elements', true);
    setSelectedNodeIds(childIds);
  }, [doc.rootNodes, selectedNodeIds, updateNodes]);

  // Alignment
  const handleAlign = useCallback((alignment: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom') => {
    if (selectedNodeIds.length === 0) return;
    const primaryId = selectedNodeIds[0];
    const primaryNode = findNodeById(doc.rootNodes, primaryId);
    if (!primaryNode) return;

    const cW = doc.canvas.width;
    const cH = doc.canvas.height;
    const attrs = primaryNode.attributes;
    const w = attrs.width || (attrs.r ? attrs.r * 2 : 100);
    const h = attrs.height || (attrs.r ? attrs.r * 2 : 100);

    let updates: any = {};
    if (alignment === 'left') updates.x = 20;
    if (alignment === 'center') updates.x = Math.round((cW - w) / 2);
    if (alignment === 'right') updates.x = Math.round(cW - w - 20);
    if (alignment === 'top') updates.y = 20;
    if (alignment === 'middle') updates.y = Math.round((cH - h) / 2);
    if (alignment === 'bottom') updates.y = Math.round(cH - h - 20);

    if (primaryNode.type === 'circle') {
      if (updates.x !== undefined) updates.cx = updates.x + (attrs.r || 50);
      if (updates.y !== undefined) updates.cy = updates.y + (attrs.r || 50);
      delete updates.x;
      delete updates.y;
    }

    handleUpdateNode(primaryId, { attributes: updates }, `Align ${alignment}`);
  }, [selectedNodeIds, doc.rootNodes, doc.canvas, handleUpdateNode]);

  // Keyframing helpers
  const handleAddKeyframe = useCallback((elementId: string, property: Keyframe['property'], value: any, easing: EasingType = systemSettings.defaultEasing) => {
    const newKf: Keyframe = {
      id: generateId('kf'),
      elementId,
      property,
      timeMs: doc.animation.currentTimeMs,
      value,
      easing,
    };

    setDoc(prev => {
      // Overwrite if keyframe exists at exactly same timestamp and property
      const filtered = prev.animation.keyframes.filter(k => !(k.elementId === elementId && k.property === property && Math.abs(k.timeMs - prev.animation.currentTimeMs) < 30));
      return {
        ...prev,
        animation: {
          ...prev.animation,
          keyframes: [...filtered, newKf],
        },
      };
    });
    notify(`Keyframe added for ${property}`, 'success');
  }, [doc.animation.currentTimeMs, notify]);

  const handleRemoveKeyframe = useCallback((keyframeId: string) => {
    setDoc(prev => ({
      ...prev,
      animation: {
        ...prev.animation,
        keyframes: prev.animation.keyframes.filter(k => k.id !== keyframeId),
      },
    }));
  }, []);

  const handleUpdateKeyframeTime = useCallback((keyframeId: string, newTimeMs: number) => {
    setDoc(prev => ({
      ...prev,
      animation: {
        ...prev.animation,
        keyframes: prev.animation.keyframes.map(k => k.id === keyframeId ? { ...k, timeMs: Math.max(0, Math.min(prev.animation.durationMs, newTimeMs)) } : k),
      },
    }));
  }, []);

  // Save / Load / Sample
  const handleNewDocument = () => {
    const blankDoc: ProjectDocument = {
      id: generateId('doc'),
      title: 'Untitled Vector Artwork',
      version: '1.0.0',
      canvas: {
        width: systemSettings.defaultCanvasWidth,
        height: systemSettings.defaultCanvasHeight,
        background: systemSettings.defaultCanvasBackground,
        showGrid: systemSettings.defaultShowGrid,
        snapToGrid: systemSettings.defaultSnapToGrid,
        gridSize: systemSettings.defaultGridSize,
        showRulers: systemSettings.defaultShowRulers,
        showGuides: systemSettings.defaultShowGuides,
        snapToGuides: systemSettings.defaultSnapToGuides,
      },
      rootNodes: [],
      animation: {
        durationMs: systemSettings.defaultDurationMs,
        currentTimeMs: 0,
        fps: systemSettings.defaultFps,
        isPlaying: false,
        isLooping: systemSettings.defaultLooping,
        keyframes: [],
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setDoc(blankDoc);
    setSelectedNodeIds([]);
    historyRef.current.clear([], []);
    setHistoryTick(t => t + 1);
    notify('Created new blank document', 'info');
  };

  const handleLoadSvgFromString = useCallback((svgText: string, title = 'Imported SVG') => {
    try {
      const { nodes, canvasSettings } = svgStringToNodes(svgText);
      setDoc(prev => ({
        ...prev,
        title,
        canvas: { ...prev.canvas, ...(canvasSettings || {}) },
        rootNodes: nodes,
      }));
      setSelectedNodeIds(nodes.length > 0 ? [nodes[0].id] : []);
      historyRef.current.clear(nodes, nodes.length > 0 ? [nodes[0].id] : []);
      setHistoryTick(t => t + 1);
      notify(`Loaded SVG: ${title} (${nodes.length} top-level elements)`, 'success');
    } catch (err: any) {
      notify(`Failed to parse SVG: ${err.message}`, 'error');
    }
  }, [notify]);

  const handleOpenSvgFile = async (file: File) => {
    try {
      const text = await file.text();
      if (file.name.toLowerCase().endsWith('.vector')) {
        const parsedDoc = JSON.parse(text) as ProjectDocument;
        if (!parsedDoc || !Array.isArray(parsedDoc.rootNodes)) {
          throw new Error('Invalid .vector project file');
        }
        setDoc(parsedDoc);
        const firstId = parsedDoc.rootNodes[0]?.id;
        setSelectedNodeIds(firstId ? [firstId] : []);
        historyRef.current.clear(parsedDoc.rootNodes, firstId ? [firstId] : []);
        setHistoryTick(t => t + 1);
        notify(`Opened project: ${file.name}`, 'success');
        return;
      }

      handleLoadSvgFromString(text, file.name.replace(/\.[^/.]+$/, ''));
    } catch (err: any) {
      notify(`Failed to open file: ${err.message}`, 'error');
    }
  };

  const handleSaveProject = () => {
    const jsonStr = JSON.stringify(doc, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    downloadBlob(blob, `${doc.title.toLowerCase().replace(/\s+/g, '_')}.vector`);
    notify('Saved project (.vector)', 'success');
  };

  const handleLoadSample = (sample: ProjectDocument) => {
    setDoc(sample);
    setSelectedNodeIds(sample.rootNodes.length > 0 ? [sample.rootNodes[0].id] : []);
    historyRef.current.clear(sample.rootNodes, sample.rootNodes.length > 0 ? [sample.rootNodes[0].id] : []);
    setHistoryTick(t => t + 1);
    notify(`Loaded sample: ${sample.title}`, 'info');
  };

  // Keyboard Shortcuts
  useEffect(() => {
    let spaceDown = false;
    let spaceDownAt = 0;
    let spaceUsedForPan = false;

    const handlePointerDownDuringSpace = () => {
      if (spaceDown) {
        spaceUsedForPan = true;
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if (isInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        setIsSettingsModalOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'g' || e.key === 'G')) {
        e.preventDefault();
        handleUngroupSelected();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'g' || e.key === 'G')) {
        e.preventDefault();
        handleGroupSelected();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelected();
      } else if (!e.ctrlKey && !e.metaKey && (e.key === 'v' || e.key === 'V')) {
        setActiveTool('select');
      } else if (!e.ctrlKey && !e.metaKey && (e.key === 'a' || e.key === 'A')) {
        setActiveTool('node');
      } else if (!e.ctrlKey && !e.metaKey && (e.key === 'p' || e.key === 'P')) {
        setActiveTool('pen');
      } else if (!e.ctrlKey && !e.metaKey && (e.key === 'h' || e.key === 'H')) {
        setActiveTool('pan');
      } else if (!e.ctrlKey && !e.metaKey && (e.key === 'z' || e.key === 'Z')) {
        setActiveTool('zoom');
      } else if (!e.ctrlKey && !e.metaKey && (e.key === 'r' || e.key === 'R')) {
        setActiveTool('rect');
      } else if (!e.ctrlKey && !e.metaKey && (e.key === 'o' || e.key === 'O')) {
        setActiveTool('circle');
      } else if (!e.ctrlKey && !e.metaKey && (e.key === 't' || e.key === 'T')) {
        setActiveTool('text');
      } else if (!e.ctrlKey && !e.metaKey && (e.key === 'i' || e.key === 'I')) {
        setActiveTool('eyedropper');
      } else if (e.key === ' ') {
        e.preventDefault();
        if (!e.repeat && !spaceDown) {
          spaceDown = true;
          spaceDownAt = Date.now();
          spaceUsedForPan = false;
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') {
        const wasQuickTap = spaceDown && !spaceUsedForPan && Date.now() - spaceDownAt < 350;
        spaceDown = false;
        spaceUsedForPan = false;
        if (wasQuickTap) {
          setDoc(prev => ({
            ...prev,
            animation: { ...prev.animation, isPlaying: !prev.animation.isPlaying },
          }));
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('pointerdown', handlePointerDownDuringSpace, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('pointerdown', handlePointerDownDuringSpace, true);
    };
  }, [handleUndo, handleRedo, handleDuplicateSelected, handleDeleteSelected, handleGroupSelected, handleUngroupSelected]);

  // Plugin Context creation
  const pluginContext: PluginContext = useMemo(() => ({
    document: doc,
    selectedNodeIds,
    setNodes: (newNodes, actionDesc) => updateNodes(newNodes, actionDesc, true),
    updateNode: (id, updates, actionDesc) => handleUpdateNode(id, updates, actionDesc),
    addNode: (node, actionDesc) => handleAddNode(node, actionDesc),
    deleteSelectedNodes: handleDeleteSelected,
    canvas: doc.canvas,
    notify,
  }), [doc, selectedNodeIds, updateNodes, handleUpdateNode, handleAddNode, handleDeleteSelected, notify]);

  const activePluginTools = defaultPluginRegistry.getActiveTools();
  const activePluginEffects = defaultPluginRegistry.getActiveEffects();
  const activePluginExporters = defaultPluginRegistry.getActiveExporters();

  const selectedNode = selectedNodeIds.length === 1 ? findNodeById(doc.rootNodes, selectedNodeIds[0]) : null;

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#070B12] text-slate-100 font-sans">
      {/* Startup / Manual Splash Screen */}
      {splashMode !== null && (
        <SplashScreen
          appName="Drawing Studio"
          version={documentationData.version}
          autoDismiss={splashMode === 'startup'}
          onComplete={() => setSplashMode(null)}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div className={`fixed bottom-16 right-6 z-50 px-4 py-2 rounded-xl text-xs font-medium shadow-2xl flex items-center gap-2 border animate-in fade-in slide-in-from-bottom-2 ${
          toast.type === 'success' ? 'bg-emerald-950/90 text-emerald-300 border-emerald-800' :
          toast.type === 'error' ? 'bg-red-950/90 text-red-300 border-red-800' :
          toast.type === 'warning' ? 'bg-amber-950/90 text-amber-300 border-amber-800' :
          'bg-slate-900/90 text-indigo-300 border-indigo-800/80'
        }`}>
          <span>{toast.message}</span>
        </div>
      )}

      {/* Main Studio Top Header */}
      <Header
        document={doc}
        viewMode={viewMode}
        setViewMode={setViewMode}
        platform={platform}
        setPlatform={setPlatform}
        canUndo={historyRef.current.canUndo()}
        canRedo={historyRef.current.canRedo()}
        undoAction={historyRef.current.getUndoAction()}
        redoAction={historyRef.current.getRedoAction()}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onNewDocument={handleNewDocument}
        onOpenSvgFile={handleOpenSvgFile}
        onOpenSvgUrlModal={() => setIsOpenUrlModalOpen(true)}
        onSaveProject={handleSaveProject}
        onLoadSample={handleLoadSample}
        isHierarchyOpen={isHierarchyOpen}
        onToggleHierarchy={() => setIsHierarchyOpen(prev => !prev)}
        onOpenExportModal={() => setIsExportModalOpen(true)}
        onOpenAiModal={() => setIsAiModalOpen(true)}
        onOpenPluginModal={() => setIsPluginModalOpen(true)}
        onOpenHelpDoc={(tab) => {
          setActiveDocTab(tab);
          setIsDocsModalOpen(true);
        }}
        onOpenAbout={() => setIsAboutModalOpen(true)}
        onOpenSettings={() => {
          setSettingsScreen('ai');
          setIsSettingsModalOpen(true);
        }}
        onLogoClick={() => setSplashMode('manual')}
        onDeleteSelected={handleDeleteSelected}
        onDuplicateSelected={handleDuplicateSelected}
      />

      {/* Main Workspace Body */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Dock: Tools & Document Layer Tree (Desktop inline, Hidden in full XML mode) */}
        {viewMode !== 'code' && (
          <div className="hidden md:flex h-full shrink-0">
            <LeftDock
              activeTool={activeTool}
              setActiveTool={setActiveTool}
              pluginTools={activePluginTools}
              nodes={doc.rootNodes}
              selectedNodeIds={selectedNodeIds}
              onSelectNode={(id, multi) => {
                if (id === null) {
                  setSelectedNodeIds([]);
                } else if (multi) {
                  setSelectedNodeIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
                } else {
                  setSelectedNodeIds([id]);
                }
              }}
              onToggleVisibility={(id) => {
                const node = findNodeById(doc.rootNodes, id);
                if (node) handleUpdateNode(id, { isVisible: node.isVisible === false ? true : false }, 'Toggle Layer Visibility');
              }}
              onToggleLock={(id) => {
                const node = findNodeById(doc.rootNodes, id);
                if (node) handleUpdateNode(id, { isLocked: !node.isLocked }, 'Toggle Layer Lock');
              }}
              onRenameNode={(id, newName) => handleUpdateNode(id, { name: newName }, 'Rename Layer')}
              onDeleteNode={handleDeleteNode}
              onMoveNodeDepth={handleMoveNodeDepth}
              onGroupSelected={handleGroupSelected}
              onUngroupSelected={handleUngroupSelected}
              isHierarchyOpen={isHierarchyOpen}
              onToggleHierarchy={() => setIsHierarchyOpen(prev => !prev)}
            />
          </div>
        )}

        {/* Dedicated SVG Hierarchical Editor Panel (Desktop inline) */}
        {viewMode !== 'code' && isHierarchyOpen && (
          <div className="hidden md:flex h-full shrink-0">
            <SvgHierarchyPanel
              nodes={doc.rootNodes}
              canvasSettings={doc.canvas}
              selectedNodeIds={selectedNodeIds}
              onSelectNode={(id, multi) => {
                if (id === null) {
                  setSelectedNodeIds([]);
                } else if (multi) {
                  setSelectedNodeIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
                } else {
                  setSelectedNodeIds([id]);
                }
              }}
              onSetNodes={(newNodes, actionDesc) => updateNodes(newNodes, actionDesc, true)}
              onUpdateNode={handleUpdateNode}
              onDeleteNode={handleDeleteNode}
              onMoveNodeDepth={handleMoveNodeDepth}
              onGroupSelected={handleGroupSelected}
              onUngroupSelected={handleUngroupSelected}
              onClose={() => setIsHierarchyOpen(false)}
            />
          </div>
        )}

        {/* Center: Canvas Viewport */}
        {viewMode !== 'code' && (
          <Canvas
            settings={doc.canvas}
            setSettings={(newSettings) => setDoc(prev => ({ ...prev, canvas: typeof newSettings === 'function' ? newSettings(prev.canvas) : newSettings }))}
            nodes={doc.rootNodes}
            selectedNodeIds={selectedNodeIds}
            activeTool={activeTool}
            onSetActiveTool={setActiveTool}
            pluginTools={activePluginTools}
            pluginContext={pluginContext}
            onSelectNode={(id, multi) => {
              if (id === null) {
                setSelectedNodeIds([]);
              } else if (multi) {
                setSelectedNodeIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
              } else {
                setSelectedNodeIds([id]);
              }
            }}
            onSelectNodes={(ids) => setSelectedNodeIds(ids)}
            onUpdateNode={handleUpdateNode}
            onBatchUpdateNodes={handleBatchUpdateNodes}
            onAddNode={handleAddNode}
            animatedAttributesMap={animatedAttributesMap}
            onSampleColor={(sampledColor) => {
              if (selectedNodeIds.length > 0) {
                handleUpdateNode(selectedNodeIds[0], { attributes: { fill: sampledColor } }, 'Sample Fill Color');
                notify(`Sampled color: ${sampledColor}`, 'success');
              }
            }}
          />
        )}

        {/* Split View / XML Code Editor */}
        {(viewMode === 'split' || viewMode === 'code') && (
          <div className={`${viewMode === 'code' ? 'w-full' : 'w-full md:w-1/2'} h-full flex flex-col`}>
            <XmlEditorPane
              currentSvgString={currentSvgString}
              onApplyXmlChanges={(newNodes, newCanvasSettings) => {
                setDoc(prev => ({
                  ...prev,
                  rootNodes: newNodes,
                  canvas: { ...prev.canvas, ...(newCanvasSettings || {}) },
                }));
                historyRef.current.push(newNodes, selectedNodeIds, 'Apply XML Source Edit', true);
                setHistoryTick(t => t + 1);
                notify('Applied XML source changes to canvas', 'success');
              }}
            />
          </div>
        )}

        {/* Right Dock: Properties Inspector & Plugin Effects (Desktop inline, Hidden in full XML mode) */}
        {viewMode !== 'code' && (
          <div className="hidden md:flex h-full shrink-0">
            <RightDock
              selectedNode={selectedNode}
              onUpdateSelected={(updates, actionDesc) => {
                if (selectedNodeIds.length > 0) {
                  handleUpdateNode(selectedNodeIds[0], { attributes: updates }, actionDesc);
                }
              }}
              canvasSettings={doc.canvas}
              setCanvasSettings={(newSettings) => setDoc(prev => ({ ...prev, canvas: typeof newSettings === 'function' ? newSettings(prev.canvas) : newSettings }))}
              pluginEffects={activePluginEffects}
              pluginContext={pluginContext}
              onAlign={handleAlign}
            />
          </div>
        )}

        {/* Mobile Slide-Up Drawer (< md) */}
        {viewMode !== 'code' && mobilePanel !== 'none' && (
          <div className="md:hidden absolute inset-0 z-40 flex flex-col justify-end bg-black/55 backdrop-blur-[1px]">
            <div
              className="flex-1"
              onClick={() => setMobilePanel('none')}
            />
            <div className="w-full max-h-[72vh] bg-[#0E1522] border-t border-slate-700/80 rounded-t-2xl shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 duration-150">
              {/* Drawer Header */}
              <div className="h-10 px-4 bg-[#131B2E] border-b border-slate-800 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  {mobilePanel === 'tools' && <Layers className="w-3.5 h-3.5 text-indigo-400" />}
                  {mobilePanel === 'hierarchy' && <GitBranch className="w-3.5 h-3.5 text-cyan-400" />}
                  {mobilePanel === 'inspector' && <Sliders className="w-3.5 h-3.5 text-indigo-400" />}
                  {mobilePanel === 'timeline' && <Film className="w-3.5 h-3.5 text-amber-400" />}
                  <span>
                    {mobilePanel === 'tools' && 'Vector Tools & Layers'}
                    {mobilePanel === 'hierarchy' && 'SVG DOM Hierarchy'}
                    {mobilePanel === 'inspector' && 'Properties & Effects'}
                    {mobilePanel === 'timeline' && 'Motion Keyframe Timeline'}
                  </span>
                </div>
                <button
                  onClick={() => setMobilePanel('none')}
                  className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-medium flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Done</span>
                </button>
              </div>

              {/* Drawer Content */}
              <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
                {mobilePanel === 'tools' && (
                  <LeftDock
                    activeTool={activeTool}
                    setActiveTool={(tool) => {
                      setActiveTool(tool);
                      setMobilePanel('none');
                    }}
                    pluginTools={activePluginTools}
                    nodes={doc.rootNodes}
                    selectedNodeIds={selectedNodeIds}
                    onSelectNode={(id, multi) => {
                      if (id === null) {
                        setSelectedNodeIds([]);
                      } else if (multi) {
                        setSelectedNodeIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
                      } else {
                        setSelectedNodeIds([id]);
                      }
                    }}
                    onToggleVisibility={(id) => {
                      const node = findNodeById(doc.rootNodes, id);
                      if (node) handleUpdateNode(id, { isVisible: node.isVisible === false ? true : false }, 'Toggle Layer Visibility');
                    }}
                    onToggleLock={(id) => {
                      const node = findNodeById(doc.rootNodes, id);
                      if (node) handleUpdateNode(id, { isLocked: !node.isLocked }, 'Toggle Layer Lock');
                    }}
                    onRenameNode={(id, newName) => handleUpdateNode(id, { name: newName }, 'Rename Layer')}
                    onDeleteNode={handleDeleteNode}
                    onMoveNodeDepth={handleMoveNodeDepth}
                    onGroupSelected={handleGroupSelected}
                    onUngroupSelected={handleUngroupSelected}
                    isHierarchyOpen={false}
                    onToggleHierarchy={() => setMobilePanel('hierarchy')}
                  />
                )}

                {mobilePanel === 'hierarchy' && (
                  <SvgHierarchyPanel
                    nodes={doc.rootNodes}
                    canvasSettings={doc.canvas}
                    selectedNodeIds={selectedNodeIds}
                    onSelectNode={(id, multi) => {
                      if (id === null) {
                        setSelectedNodeIds([]);
                      } else if (multi) {
                        setSelectedNodeIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
                      } else {
                        setSelectedNodeIds([id]);
                      }
                    }}
                    onSetNodes={(newNodes, actionDesc) => updateNodes(newNodes, actionDesc, true)}
                    onUpdateNode={handleUpdateNode}
                    onDeleteNode={handleDeleteNode}
                    onMoveNodeDepth={handleMoveNodeDepth}
                    onGroupSelected={handleGroupSelected}
                    onUngroupSelected={handleUngroupSelected}
                    onClose={() => setMobilePanel('none')}
                  />
                )}

                {mobilePanel === 'inspector' && (
                  <RightDock
                    selectedNode={selectedNode}
                    onUpdateSelected={(updates, actionDesc) => {
                      if (selectedNodeIds.length > 0) {
                        handleUpdateNode(selectedNodeIds[0], { attributes: updates }, actionDesc);
                      }
                    }}
                    canvasSettings={doc.canvas}
                    setCanvasSettings={(newSettings) => setDoc(prev => ({ ...prev, canvas: typeof newSettings === 'function' ? newSettings(prev.canvas) : newSettings }))}
                    pluginEffects={activePluginEffects}
                    pluginContext={pluginContext}
                    onAlign={handleAlign}
                  />
                )}

                {mobilePanel === 'timeline' && (
                  <Timeline
                    timeline={doc.animation}
                    setTimeline={(newTimeline) => setDoc(prev => ({ ...prev, animation: typeof newTimeline === 'function' ? newTimeline(prev.animation) : newTimeline }))}
                    nodes={doc.rootNodes}
                    selectedNodeIds={selectedNodeIds}
                    onAddKeyframe={handleAddKeyframe}
                    onRemoveKeyframe={handleRemoveKeyframe}
                    onUpdateKeyframeTime={handleUpdateKeyframeTime}
                  />
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mobile Touch Quick-Tool Bar (< md) */}
      {viewMode !== 'code' && (
        <div className="md:hidden h-11 bg-[#0B101B] border-t border-[#1E293B] px-2 flex items-center gap-1.5 overflow-x-auto shrink-0 select-none z-30">
          {[
            { id: 'select', label: 'Select', icon: MousePointer },
            { id: 'pan', label: 'Pan', icon: Hand },
            { id: 'node', label: 'Nodes', icon: GitCommit },
            { id: 'pen', label: 'Pen', icon: PenTool },
            { id: 'rect', label: 'Rect', icon: Square },
            { id: 'circle', label: 'Circle', icon: Circle },
            { id: 'text', label: 'Text', icon: Type },
            { id: 'zoom', label: 'Zoom', icon: Search },
          ].map(tool => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                onClick={() => {
                  setActiveTool(tool.id);
                  setMobilePanel('none');
                }}
                className={`h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium shrink-0 transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-900/90 text-slate-300 border border-slate-800 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tool.label}</span>
              </button>
            );
          })}

          {selectedNodeIds.length >= 2 && (
            <button
              onClick={handleGroupSelected}
              className="h-8 px-2.5 rounded-lg bg-cyan-600/20 border border-cyan-500/40 text-cyan-300 flex items-center gap-1 text-[11px] font-medium shrink-0"
            >
              <Group className="w-3.5 h-3.5" />
              <span>Group</span>
            </button>
          )}

          {selectedNode?.type === 'g' && (
            <button
              onClick={handleUngroupSelected}
              className="h-8 px-2.5 rounded-lg bg-cyan-600/20 border border-cyan-500/40 text-cyan-300 flex items-center gap-1 text-[11px] font-medium shrink-0"
            >
              <Ungroup className="w-3.5 h-3.5" />
              <span>Ungroup</span>
            </button>
          )}

          {selectedNodeIds.length > 0 && (
            <>
              <button
                onClick={handleDuplicateSelected}
                title="Duplicate Selected"
                className="h-8 px-2.5 rounded-lg bg-slate-900/90 border border-slate-800 text-slate-300 flex items-center gap-1 text-[11px] shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleDeleteSelected}
                title="Delete Selected"
                className="h-8 px-2.5 rounded-lg bg-red-950/50 border border-red-900/60 text-red-300 flex items-center gap-1 text-[11px] shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      )}

      {/* Mobile Bottom Studio Navigation Bar (< md) */}
      <nav className="md:hidden h-12 bg-[#0E1522] border-t border-[#1E293B] grid grid-cols-5 shrink-0 select-none z-30">
        {[
          { id: 'none' as const, label: 'Canvas', icon: Maximize2 },
          { id: 'tools' as const, label: 'Tools', icon: Layers },
          { id: 'hierarchy' as const, label: 'Hierarchy', icon: GitBranch },
          { id: 'inspector' as const, label: 'Inspector', icon: Sliders },
          { id: 'timeline' as const, label: 'Timeline', icon: Film },
        ].map(tab => {
          const Icon = tab.icon;
          const isActive = viewMode !== 'code' && mobilePanel === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                if (viewMode === 'code') {
                  setViewMode('canvas');
                }
                if (tab.id === 'none') {
                  setMobilePanel('none');
                } else {
                  setMobilePanel(prev => (prev === tab.id ? 'none' : tab.id));
                }
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                isActive ? 'text-indigo-400 bg-indigo-500/10' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.id === 'inspector' && selectedNodeIds.length > 0 && (
                <span className="absolute top-1.5 right-4 w-1.5 h-1.5 rounded-full bg-cyan-400" />
              )}
              {tab.id === 'hierarchy' && doc.rootNodes.length > 0 && isActive && (
                <span className="sr-only">Active</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom: Motion Graphics Keyframe Timeline (Desktop inline) */}
      <div className="hidden md:block shrink-0">
        <Timeline
          timeline={doc.animation}
          setTimeline={(newTimeline) => setDoc(prev => ({ ...prev, animation: typeof newTimeline === 'function' ? newTimeline(prev.animation) : newTimeline }))}
          nodes={doc.rootNodes}
          selectedNodeIds={selectedNodeIds}
          onAddKeyframe={handleAddKeyframe}
          onRemoveKeyframe={handleRemoveKeyframe}
          onUpdateKeyframeTime={handleUpdateKeyframeTime}
        />
      </div>

      {/* Modals */}
      <AiAssistantModal
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
        currentSvgString={currentSvgString}
        canvasSettings={doc.canvas}
        systemSettings={systemSettings}
        onOpenAiSettings={() => {
          setSettingsScreen('ai');
          setIsSettingsModalOpen(true);
        }}
        onInsertGeneratedNodes={(newNodes, actionDesc) => {
          updateNodes([...doc.rootNodes, ...newNodes], actionDesc, true);
          notify(`Inserted ${newNodes.length} AI generated vector elements`, 'success');
        }}
      />

      <ExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        document={doc}
        pluginExporters={activePluginExporters}
      />

      <PluginManagerModal
        isOpen={isPluginModalOpen}
        onClose={() => setIsPluginModalOpen(false)}
        plugins={defaultPluginRegistry.getAllPlugins()}
        onTogglePlugin={(pluginId) => {
          defaultPluginRegistry.togglePlugin(pluginId);
          setHistoryTick(t => t + 1);
          notify('Plugin state updated', 'info');
        }}
      />

      <DocsModal
        isOpen={isDocsModalOpen}
        onClose={() => setIsDocsModalOpen(false)}
        initialTab={activeDocTab}
      />

      <AboutModal
        isOpen={isAboutModalOpen}
        onClose={() => setIsAboutModalOpen(false)}
        onLogoClick={() => setSplashMode('manual')}
        onOpenDocs={(tab) => {
          setActiveDocTab(tab);
          setIsDocsModalOpen(true);
        }}
      />

      <OpenSvgUrlModal
        isOpen={isOpenUrlModalOpen}
        onClose={() => setIsOpenUrlModalOpen(false)}
        onLoadedSvg={(svgText, title) => handleLoadSvgFromString(svgText, title)}
      />

      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        initialScreen={settingsScreen}
        settings={systemSettings}
        onSaveSettings={(next) => {
          const saved = saveSystemSettings(next);
          setSystemSettings(saved);
          historyRef.current.setMaxDepth(saved.historyMaxDepth);
          setPlatform(saved.defaultPlatform);
          notify('System configuration saved', 'success');
        }}
        onApplyCanvasToDocument={(next) => {
          setDoc((prev) => ({
            ...prev,
            canvas: {
              ...prev.canvas,
              width: next.defaultCanvasWidth,
              height: next.defaultCanvasHeight,
              background: next.defaultCanvasBackground,
              showGrid: next.defaultShowGrid,
              snapToGrid: next.defaultSnapToGrid,
              gridSize: next.defaultGridSize,
              showRulers: next.defaultShowRulers,
              showGuides: next.defaultShowGuides,
              snapToGuides: next.defaultSnapToGuides,
            },
          }));
          notify('Applied canvas parameters to active document', 'success');
        }}
        onResetDefaults={() => {
          const defaults = resetSystemSettings();
          setSystemSettings(defaults);
          historyRef.current.setMaxDepth(defaults.historyMaxDepth);
          notify('Restored factory system defaults', 'info');
          return defaults;
        }}
      />
    </div>
  );
}
