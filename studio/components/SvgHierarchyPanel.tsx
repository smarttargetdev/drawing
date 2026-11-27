import React, { useState, useMemo } from 'react';
import {
  GitBranch,
  ChevronRight,
  ChevronDown,
  Plus,
  FolderPlus,
  FolderMinus,
  CornerLeftUp,
  ArrowUp,
  ArrowDown,
  Copy,
  Trash2,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Search,
  X,
  ChevronsDownUp,
  ChevronsUpDown,
  Code2,
  Check,
  GripVertical
} from 'lucide-react';
import { CanvasSettings, SvgElementAttributes, SvgElementType, SvgNode } from '../types/editor';
import {
  findNodeById,
  findNodeLocation,
  createDefaultNode,
  moveNodeInTree,
  insertNodeInTree,
  updateNodeInTree,
  outdentNodeInTree,
  cloneNodeDeep,
} from '../utils/treeUtils';
import { nodesToSvgString } from '../utils/svgParser';

interface SvgHierarchyPanelProps {
  nodes: SvgNode[];
  canvasSettings: CanvasSettings;
  selectedNodeIds: string[];
  onSelectNode: (id: string | null, multi?: boolean) => void;
  onSetNodes: (nodes: SvgNode[], actionDescription: string) => void;
  onUpdateNode: (id: string, updates: Partial<SvgNode>, actionDescription?: string) => void;
  onDeleteNode: (id: string) => void;
  onMoveNodeDepth: (id: string, direction: 'up' | 'down' | 'front' | 'back') => void;
  onGroupSelected: () => void;
  onUngroupSelected: () => void;
  onClose?: () => void;
}

const ELEMENT_PALETTE: { type: SvgElementType; label: string }[] = [
  { type: 'g', label: '<g> Group' },
  { type: 'path', label: '<path>' },
  { type: 'rect', label: '<rect>' },
  { type: 'circle', label: '<circle>' },
  { type: 'ellipse', label: '<ellipse>' },
  { type: 'polygon', label: '<polygon>' },
  { type: 'line', label: '<line>' },
  { type: 'text', label: '<text>' },
];

const TAG_COLORS: Record<SvgElementType, string> = {
  g: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  path: 'bg-pink-500/15 text-pink-300 border-pink-500/30',
  rect: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  circle: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  ellipse: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  polygon: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  line: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  text: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
};

const KNOWN_NUMERIC_ATTRS = new Set([
  'x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry',
  'x1', 'y1', 'x2', 'y2', 'strokeWidth', 'opacity', 'rotation',
  'scaleX', 'scaleY', 'fontSize',
]);

export const SvgHierarchyPanel: React.FC<SvgHierarchyPanelProps> = ({
  nodes,
  canvasSettings,
  selectedNodeIds,
  onSelectNode,
  onSetNodes,
  onUpdateNode,
  onDeleteNode,
  onMoveNodeDepth,
  onGroupSelected,
  onUngroupSelected,
  onClose,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [addMenuParentId, setAddMenuParentId] = useState<string | 'root' | null>(null);
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    targetId: string | 'root';
    position: 'before' | 'after' | 'inside';
  } | null>(null);

  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [editingNameVal, setEditingNameVal] = useState('');
  const [newAttrKey, setNewAttrKey] = useState('');
  const [newAttrValue, setNewAttrValue] = useState('');
  const [copiedXml, setCopiedXml] = useState(false);

  const primarySelectedId = selectedNodeIds[0] || null;
  const selectedNode = useMemo(
    () => (primarySelectedId ? findNodeById(nodes, primarySelectedId) : null),
    [nodes, primarySelectedId]
  );
  const selectedLocation = useMemo(
    () => (primarySelectedId ? findNodeLocation(nodes, primarySelectedId) : null),
    [nodes, primarySelectedId]
  );

  const collectGroupIds = (list: SvgNode[]): string[] => {
    const ids: string[] = [];
    for (const n of list) {
      if (n.type === 'g' || (n.children && n.children.length > 0)) {
        ids.push(n.id);
      }
      if (n.children) ids.push(...collectGroupIds(n.children));
    }
    return ids;
  };

  const toggleCollapse = (id: string) => {
    setCollapsedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExpandAll = () => setCollapsedIds(new Set());
  const handleCollapseAll = () => setCollapsedIds(new Set(collectGroupIds(nodes)));

  const nodeMatchesSearch = (node: SvgNode, q: string): boolean => {
    const lower = q.toLowerCase();
    if (
      node.name.toLowerCase().includes(lower) ||
      node.id.toLowerCase().includes(lower) ||
      node.type.toLowerCase().includes(lower)
    ) {
      return true;
    }
    if (node.children) {
      return node.children.some(child => nodeMatchesSearch(child, q));
    }
    return false;
  };

  const handleInsertChild = (parentId: string | 'root', type: SvgElementType) => {
    const newNode = createDefaultNode(type, nodes.length + 1);
    const targetParent = parentId === 'root' ? null : parentId;
    const targetIndex = targetParent
      ? findNodeById(nodes, targetParent)?.children?.length || 0
      : nodes.length;
    const nextTree = insertNodeInTree(nodes, targetParent, targetIndex, newNode);
    onSetNodes(nextTree, `Insert <${type}> in Hierarchy`);
    onSelectNode(newNode.id);
    if (targetParent) {
      setCollapsedIds(prev => {
        const next = new Set(prev);
        next.delete(targetParent);
        return next;
      });
    }
    setAddMenuParentId(null);
  };

  const handleDuplicateNode = (id: string) => {
    const loc = findNodeLocation(nodes, id);
    if (!loc) return;
    const cloned = cloneNodeDeep(loc.node, 16);
    const parentId = loc.parent ? loc.parent.id : null;
    const nextTree = insertNodeInTree(nodes, parentId, loc.index + 1, cloned);
    onSetNodes(nextTree, `Duplicate <${loc.node.type}>`);
    onSelectNode(cloned.id);
  };

  const handleOutdentSelected = () => {
    if (!primarySelectedId) return;
    const nextTree = outdentNodeInTree(nodes, primarySelectedId);
    if (nextTree !== nodes) {
      onSetNodes(nextTree, 'Promote Node to Parent Level');
    }
  };

  const handleRenameId = (oldId: string, newIdRaw: string) => {
    const cleanId = newIdRaw.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
    if (!cleanId || cleanId === oldId) return;
    if (findNodeById(nodes, cleanId)) return; // Prevent ID collisions
    const nextTree = updateNodeInTree(nodes, oldId, node => ({ ...node, id: cleanId }));
    onSetNodes(nextTree, `Rename Node ID to #${cleanId}`);
    onSelectNode(cleanId);
  };

  const handleAttrEdit = (key: string, rawVal: string) => {
    if (!selectedNode) return;
    const val = KNOWN_NUMERIC_ATTRS.has(key) && rawVal !== '' && !isNaN(Number(rawVal))
      ? Number(rawVal)
      : rawVal;
    onUpdateNode(selectedNode.id, { attributes: { [key]: val } }, `Edit ${key}`);
  };

  const handleRemoveAttr = (key: string) => {
    if (!selectedNode) return;
    const nextAttrs = { ...selectedNode.attributes } as Record<string, any>;
    delete nextAttrs[key];
    const nextTree = updateNodeInTree(nodes, selectedNode.id, n => ({
      ...n,
      attributes: nextAttrs as SvgElementAttributes,
    }));
    onSetNodes(nextTree, `Remove attribute ${key}`);
  };

  const handleAddAttribute = () => {
    if (!selectedNode || !newAttrKey.trim()) return;
    const key = newAttrKey.trim();
    const val = KNOWN_NUMERIC_ATTRS.has(key) && newAttrValue !== '' && !isNaN(Number(newAttrValue))
      ? Number(newAttrValue)
      : newAttrValue;
    onUpdateNode(selectedNode.id, { attributes: { [key]: val } }, `Add attribute ${key}`);
    setNewAttrKey('');
    setNewAttrValue('');
  };

  const handleCopyNodeXml = () => {
    if (!selectedNode) return;
    const snippet = nodesToSvgString([selectedNode], canvasSettings, { standalone: false });
    navigator.clipboard.writeText(snippet).catch(() => {});
    setCopiedXml(true);
    setTimeout(() => setCopiedXml(false), 1500);
  };

  const renderTreeNode = (node: SvgNode, depth: number): React.ReactNode => {
    if (searchQuery.trim() && !nodeMatchesSearch(node, searchQuery.trim())) {
      return null;
    }

    const isSelected = selectedNodeIds.includes(node.id);
    const isGroup = node.type === 'g' || (node.children !== undefined);
    const isCollapsed = collapsedIds.has(node.id) && !searchQuery.trim();
    const isDropBefore = dropTarget?.targetId === node.id && dropTarget.position === 'before';
    const isDropAfter = dropTarget?.targetId === node.id && dropTarget.position === 'after';
    const isDropInside = dropTarget?.targetId === node.id && dropTarget.position === 'inside';

    return (
      <div key={node.id} className="relative flex flex-col">
        {isDropBefore && (
          <div
            className="h-0.5 bg-cyan-400 rounded-full mx-2 pointer-events-none"
            style={{ marginLeft: `${depth * 14 + 12}px` }}
          />
        )}

        <div
          draggable
          onDragStart={(e) => {
            e.stopPropagation();
            setDraggedNodeId(node.id);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', node.id);
          }}
          onDragEnd={() => {
            setDraggedNodeId(null);
            setDropTarget(null);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!draggedNodeId || draggedNodeId === node.id) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const relY = e.clientY - rect.top;
            const ratio = relY / rect.height;
            let pos: 'before' | 'after' | 'inside' = 'after';
            if (isGroup && ratio > 0.25 && ratio < 0.75) {
              pos = 'inside';
            } else if (ratio <= 0.5) {
              pos = 'before';
            }
            setDropTarget({ targetId: node.id, position: pos });
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (draggedNodeId && dropTarget && draggedNodeId !== node.id) {
              const nextTree = moveNodeInTree(
                nodes,
                draggedNodeId,
                dropTarget.targetId === 'root' ? null : dropTarget.targetId,
                dropTarget.position
              );
              if (nextTree !== nodes) {
                onSetNodes(nextTree, 'Reparent / Reorder in Hierarchy');
                if (dropTarget.position === 'inside') {
                  setCollapsedIds(prev => {
                    const next = new Set(prev);
                    next.delete(node.id);
                    return next;
                  });
                }
              }
            }
            setDraggedNodeId(null);
            setDropTarget(null);
          }}
          onClick={(e) => onSelectNode(node.id, e.shiftKey || e.metaKey || e.ctrlKey)}
          className={`group relative flex items-center justify-between pr-2 py-1.5 md:py-1 text-xs cursor-pointer transition-colors border-l-2 ${
            isDropInside
              ? 'bg-indigo-500/25 border-cyan-400 ring-1 ring-inset ring-cyan-400/70'
              : isSelected
              ? 'bg-indigo-600/20 text-white border-indigo-400'
              : 'text-slate-300 hover:bg-slate-800/70 border-transparent'
          } ${draggedNodeId === node.id ? 'opacity-40' : ''}`}
          style={{ paddingLeft: `${depth * 14 + 8}px` }}
        >
          {/* Indentation Vertical Guide Lines */}
          {depth > 0 && (
            <div
              className="absolute top-0 bottom-0 border-l border-slate-800/80 pointer-events-none"
              style={{ left: `${depth * 14 - 2}px` }}
            />
          )}

          <div className="flex items-center gap-1 min-w-0 flex-1 mr-1">
            <GripVertical className="w-3 h-3 text-slate-600 opacity-0 group-hover:opacity-100 shrink-0 cursor-grab" />

            {isGroup ? (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleCollapse(node.id);
                }}
                className="p-0.5 text-slate-400 hover:text-white shrink-0"
              >
                {isCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            ) : (
              <span className="w-3.5 shrink-0" />
            )}

            <span className={`text-[9px] font-mono px-1 py-0.5 rounded border shrink-0 ${TAG_COLORS[node.type]}`}>
              &lt;{node.type}&gt;
            </span>

            {editingNameId === node.id ? (
              <input
                type="text"
                value={editingNameVal}
                autoFocus
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setEditingNameVal(e.target.value)}
                onBlur={() => {
                  if (editingNameVal.trim()) {
                    onUpdateNode(node.id, { name: editingNameVal.trim() }, 'Rename Node');
                  }
                  setEditingNameId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (editingNameVal.trim()) {
                      onUpdateNode(node.id, { name: editingNameVal.trim() }, 'Rename Node');
                    }
                    setEditingNameId(null);
                  } else if (e.key === 'Escape') {
                    setEditingNameId(null);
                  }
                }}
                className="bg-slate-950 text-white px-1 py-0.5 rounded border border-indigo-500 text-xs w-full focus:outline-none"
              />
            ) : (
              <div
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingNameId(node.id);
                  setEditingNameVal(node.name);
                }}
                className="flex items-center gap-1 min-w-0 flex-1"
                title={`#${node.id} — Double-click to rename`}
              >
                <span className="truncate font-medium">{node.name}</span>
                {isGroup && (
                  <span className="text-[9px] font-mono text-slate-500 shrink-0">
                    ({node.children?.length || 0})
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Per-node quick actions */}
          <div className="flex items-center gap-0.5 shrink-0">
            {isGroup && (
              <div className="relative">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setAddMenuParentId(addMenuParentId === node.id ? null : node.id);
                  }}
                  title="Insert child inside <g>"
                  className="p-0.5 rounded text-slate-400 hover:text-cyan-300 hover:bg-slate-700/60 opacity-85 md:opacity-0 md:group-hover:opacity-100"
                >
                  <Plus className="w-3 h-3" />
                </button>
                {addMenuParentId === node.id && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 top-full mt-1 w-32 bg-[#131B2E] border border-slate-700 rounded-lg shadow-2xl py-1 z-50"
                  >
                    {ELEMENT_PALETTE.map(item => (
                      <button
                        key={item.type}
                        onClick={() => handleInsertChild(node.id, item.type)}
                        className="w-full text-left px-2.5 py-1 text-[11px] font-mono text-slate-200 hover:bg-indigo-600/30 hover:text-white"
                      >
                        + {item.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              onClick={(e) => {
                e.stopPropagation();
                onUpdateNode(node.id, { isVisible: node.isVisible === false ? true : false }, 'Toggle Visibility');
              }}
              title={node.isVisible === false ? 'Show' : 'Hide'}
              className="p-0.5 text-slate-500 hover:text-white opacity-60 group-hover:opacity-100"
            >
              {node.isVisible === false ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onUpdateNode(node.id, { isLocked: !node.isLocked }, 'Toggle Lock');
              }}
              title={node.isLocked ? 'Unlock' : 'Lock'}
              className="p-0.5 text-slate-500 hover:text-white opacity-60 group-hover:opacity-100"
            >
              {node.isLocked ? <Lock className="w-3 h-3 text-amber-400" /> : <Unlock className="w-3 h-3" />}
            </button>
          </div>
        </div>

        {isDropAfter && (
          <div
            className="h-0.5 bg-cyan-400 rounded-full mx-2 pointer-events-none"
            style={{ marginLeft: `${depth * 14 + 12}px` }}
          />
        )}

        {isGroup && !isCollapsed && node.children && node.children.length > 0 && (
          <div className="flex flex-col">
            {node.children.map(child => renderTreeNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const editableAttributes = useMemo(() => {
    if (!selectedNode) return [];
    return Object.entries(selectedNode.attributes).filter(([, v]) => v !== undefined);
  }, [selectedNode]);

  return (
    <section className="w-full md:w-80 bg-[#0C121E] md:border-r border-[#1E293B] flex flex-col h-full shrink-0 select-none z-20">
      {/* Panel Header */}
      <div className="px-3 py-2 border-b border-[#1E293B] bg-[#0A0F1A] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
          <GitBranch className="w-3.5 h-3.5 text-cyan-400" />
          <span>SVG Hierarchy Editor</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={handleExpandAll}
            title="Expand All Groups"
            className="p-1 rounded text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <ChevronsUpDown className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleCollapseAll}
            title="Collapse All Groups"
            className="p-1 rounded text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <ChevronsDownUp className="w-3.5 h-3.5" />
          </button>
          {onClose && (
            <button
              onClick={onClose}
              title="Close Hierarchy Panel"
              className="p-1 rounded text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Structural Action Toolbar */}
      <div className="px-2 py-1.5 border-b border-[#1E293B] bg-[#0E1522] flex items-center justify-between gap-1">
        <div className="flex items-center gap-0.5 text-slate-400">
          <button
            onClick={onGroupSelected}
            disabled={selectedNodeIds.length < 2}
            title="Wrap Selected in <g> Group"
            className="p-1 rounded hover:bg-slate-800 hover:text-white disabled:opacity-30"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onUngroupSelected}
            disabled={!selectedNode || selectedNode.type !== 'g'}
            title="Ungroup <g> (Promote Children)"
            className="p-1 rounded hover:bg-slate-800 hover:text-white disabled:opacity-30"
          >
            <FolderMinus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleOutdentSelected}
            disabled={!selectedLocation || !selectedLocation.parent}
            title="Outdent / Promote Node up one level"
            className="p-1 rounded hover:bg-slate-800 hover:text-white disabled:opacity-30"
          >
            <CornerLeftUp className="w-3.5 h-3.5" />
          </button>
          <div className="h-3 w-[1px] bg-slate-800 mx-0.5" />
          <button
            onClick={() => primarySelectedId && onMoveNodeDepth(primarySelectedId, 'down')}
            disabled={!primarySelectedId}
            title="Move Earlier in Sibling Order"
            className="p-1 rounded hover:bg-slate-800 hover:text-white disabled:opacity-30"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => primarySelectedId && onMoveNodeDepth(primarySelectedId, 'up')}
            disabled={!primarySelectedId}
            title="Move Later in Sibling Order"
            className="p-1 rounded hover:bg-slate-800 hover:text-white disabled:opacity-30"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-0.5 text-slate-400">
          <button
            onClick={() => primarySelectedId && handleDuplicateNode(primarySelectedId)}
            disabled={!primarySelectedId}
            title="Duplicate Subtree"
            className="p-1 rounded hover:bg-slate-800 hover:text-white disabled:opacity-30"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => primarySelectedId && onDeleteNode(primarySelectedId)}
            disabled={!primarySelectedId}
            title="Delete Node"
            className="p-1 rounded hover:bg-red-500/20 hover:text-red-300 disabled:opacity-30"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Filter Input */}
      <div className="px-2 py-1.5 border-b border-[#1E293B]">
        <div className="flex items-center gap-1.5 bg-slate-900 px-2 py-1 rounded border border-slate-800 text-xs">
          <Search className="w-3 h-3 text-slate-500 shrink-0" />
          <input
            type="text"
            placeholder="Filter by tag, name, or #id..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="bg-transparent text-slate-200 placeholder-slate-500 focus:outline-none w-full text-xs"
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery('')} className="text-slate-500 hover:text-white">
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Recursive DOM Tree */}
      <div className="flex-1 overflow-y-auto py-1 min-h-[180px]">
        {/* Root <svg> Node */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (draggedNodeId) {
              setDropTarget({ targetId: 'root', position: 'inside' });
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (draggedNodeId) {
              const nextTree = moveNodeInTree(nodes, draggedNodeId, null, 'after');
              if (nextTree !== nodes) {
                onSetNodes(nextTree, 'Move Node to Root <svg>');
              }
            }
            setDraggedNodeId(null);
            setDropTarget(null);
          }}
          className={`relative flex items-center justify-between px-2 py-1.5 text-xs border-b border-slate-800/60 ${
            dropTarget?.targetId === 'root' ? 'bg-cyan-500/15 ring-1 ring-inset ring-cyan-400/60' : 'bg-[#0A0F1A]/60'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
              &lt;svg&gt;
            </span>
            <span className="text-[11px] font-mono text-slate-400 truncate">
              0 0 {canvasSettings.width} {canvasSettings.height}
            </span>
          </div>

          <div className="relative">
            <button
              onClick={() => setAddMenuParentId(addMenuParentId === 'root' ? null : 'root')}
              title="Add Element to Root <svg>"
              className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-600/25 hover:bg-indigo-600 text-indigo-200 hover:text-white text-[10px] font-medium transition-colors"
            >
              <Plus className="w-3 h-3" />
              <span>Add</span>
            </button>
            {addMenuParentId === 'root' && (
              <div className="absolute right-0 top-full mt-1 w-32 bg-[#131B2E] border border-slate-700 rounded-lg shadow-2xl py-1 z-50">
                {ELEMENT_PALETTE.map(item => (
                  <button
                    key={item.type}
                    onClick={() => handleInsertChild('root', item.type)}
                    className="w-full text-left px-2.5 py-1 text-[11px] font-mono text-slate-200 hover:bg-indigo-600/30 hover:text-white"
                  >
                    + {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {nodes.length === 0 ? (
          <div className="p-4 text-center text-[11px] text-slate-500">
            Empty &lt;svg&gt; root. Use "+ Add" to insert nodes or groups.
          </div>
        ) : (
          <div className="py-1">{nodes.map(node => renderTreeNode(node, 0))}</div>
        )}
      </div>

      {/* Selected Node Hierarchical DOM & Attribute Inspector */}
      <div className="border-t border-[#1E293B] bg-[#090E18] flex flex-col max-h-[44%] shrink-0">
        {selectedNode ? (
          <>
            <div className="px-3 py-2 border-b border-slate-800/80 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Code2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                <span className="text-[11px] font-semibold text-slate-200 truncate">
                  &lt;{selectedNode.type}&gt; Attributes
                </span>
              </div>
              <button
                onClick={handleCopyNodeXml}
                title="Copy Node XML Subtree"
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-300"
              >
                {copiedXml ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedXml ? 'Copied' : 'XML'}</span>
              </button>
            </div>

            <div className="p-2.5 overflow-y-auto flex flex-col gap-2 text-xs">
              {/* Node ID & Display Name */}
              <div className="grid grid-cols-2 gap-1.5 font-mono">
                <div className="flex flex-col gap-0.5">
                  <label className="text-[9px] uppercase text-slate-500">id</label>
                  <input
                    key={`id-${selectedNode.id}`}
                    type="text"
                    defaultValue={selectedNode.id}
                    onBlur={(e) => handleRenameId(selectedNode.id, e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                    className="bg-slate-900 border border-slate-800 rounded px-1.5 py-1 text-[11px] text-cyan-300 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="flex flex-col gap-0.5">
                  <label className="text-[9px] uppercase text-slate-500">label</label>
                  <input
                    type="text"
                    value={selectedNode.name}
                    onChange={(e) => onUpdateNode(selectedNode.id, { name: e.target.value }, 'Rename Node')}
                    className="bg-slate-900 border border-slate-800 rounded px-1.5 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Dynamic Attributes Table */}
              <div className="flex flex-col gap-1">
                {editableAttributes.map(([key, val]) => (
                  <div key={key} className="flex items-center gap-1 font-mono">
                    <span className="w-24 shrink-0 text-[10px] text-indigo-300 truncate" title={key}>
                      {key}
                    </span>
                    <input
                      type="text"
                      value={String(val)}
                      onChange={(e) => handleAttrEdit(key, e.target.value)}
                      className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded px-1.5 py-0.5 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      onClick={() => handleRemoveAttr(key)}
                      title={`Remove ${key}`}
                      className="p-0.5 text-slate-600 hover:text-red-400 shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Add Attribute Row */}
              <div className="flex items-center gap-1 pt-1 border-t border-slate-800/70 font-mono">
                <input
                  type="text"
                  placeholder="attr (e.g. transform)"
                  value={newAttrKey}
                  onChange={(e) => setNewAttrKey(e.target.value)}
                  className="w-24 shrink-0 bg-slate-900/70 border border-slate-800 rounded px-1.5 py-0.5 text-[10px] text-slate-200 placeholder-slate-600 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="value"
                  value={newAttrValue}
                  onChange={(e) => setNewAttrValue(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddAttribute()}
                  className="flex-1 min-w-0 bg-slate-900/70 border border-slate-800 rounded px-1.5 py-0.5 text-[10px] text-slate-200 placeholder-slate-600 focus:outline-none"
                />
                <button
                  onClick={handleAddAttribute}
                  disabled={!newAttrKey.trim()}
                  title="Add Attribute"
                  className="px-1.5 py-0.5 rounded bg-indigo-600/30 hover:bg-indigo-600 text-indigo-200 hover:text-white disabled:opacity-30 text-[10px]"
                >
                  +
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="p-3 text-[11px] text-slate-500 text-center">
            Select a node in the hierarchy tree to edit its ID, nesting, and SVG attributes. Drag nodes to reorder or drop inside &lt;g&gt; groups.
          </div>
        )}
      </div>
    </section>
  );
};
