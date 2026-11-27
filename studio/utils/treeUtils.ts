import { SvgElementType, SvgNode } from '../types/editor';
import { generateId } from './svgParser';

export interface NodeLocation {
  node: SvgNode;
  parent: SvgNode | null;
  index: number;
  siblings: SvgNode[];
}

export function findNodeById(nodes: SvgNode[], id: string): SvgNode | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    if (node.children && node.children.length > 0) {
      const found = findNodeById(node.children, id);
      if (found) return found;
    }
  }
  return null;
}

export function findNodeLocation(
  nodes: SvgNode[],
  id: string,
  parent: SvgNode | null = null
): NodeLocation | null {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.id === id) {
      return { node, parent, index: i, siblings: nodes };
    }
    if (node.children && node.children.length > 0) {
      const found = findNodeLocation(node.children, id, node);
      if (found) return found;
    }
  }
  return null;
}

export function isDescendant(ancestor: SvgNode, targetId: string): boolean {
  if (!ancestor.children) return false;
  for (const child of ancestor.children) {
    if (child.id === targetId || isDescendant(child, targetId)) {
      return true;
    }
  }
  return false;
}

export function cloneNodeDeep(node: SvgNode, offset = 0): SvgNode {
  const newId = generateId(node.type);
  const clonedAttrs = { ...node.attributes };
  if (offset !== 0) {
    if (clonedAttrs.x !== undefined) clonedAttrs.x += offset;
    if (clonedAttrs.y !== undefined) clonedAttrs.y += offset;
    if (clonedAttrs.cx !== undefined) clonedAttrs.cx += offset;
    if (clonedAttrs.cy !== undefined) clonedAttrs.cy += offset;
    if (clonedAttrs.x1 !== undefined) clonedAttrs.x1 += offset;
    if (clonedAttrs.y1 !== undefined) clonedAttrs.y1 += offset;
    if (clonedAttrs.x2 !== undefined) clonedAttrs.x2 += offset;
    if (clonedAttrs.y2 !== undefined) clonedAttrs.y2 += offset;
  }

  return {
    ...node,
    id: newId,
    name: `${node.name} Copy`,
    attributes: clonedAttrs,
    children: node.children ? node.children.map(c => cloneNodeDeep(c, offset)) : undefined,
  };
}

export function removeNodeFromTree(
  nodes: SvgNode[],
  id: string
): { tree: SvgNode[]; removed: SvgNode | null } {
  let removed: SvgNode | null = null;

  function recurse(list: SvgNode[]): SvgNode[] {
    const next: SvgNode[] = [];
    for (const node of list) {
      if (node.id === id) {
        removed = node;
        continue;
      }
      if (node.children) {
        const nextChildren = recurse(node.children);
        next.push({ ...node, children: nextChildren });
      } else {
        next.push(node);
      }
    }
    return next;
  }

  return { tree: recurse(nodes), removed };
}

export function insertNodeInTree(
  nodes: SvgNode[],
  parentId: string | null,
  index: number,
  newNode: SvgNode
): SvgNode[] {
  if (parentId === null) {
    const clampedIndex = Math.max(0, Math.min(nodes.length, index));
    const next = [...nodes];
    next.splice(clampedIndex, 0, newNode);
    return next;
  }

  return nodes.map(node => {
    if (node.id === parentId) {
      const children = [...(node.children || [])];
      const clampedIndex = Math.max(0, Math.min(children.length, index));
      children.splice(clampedIndex, 0, newNode);
      return { ...node, type: 'g', children };
    }
    if (node.children) {
      return { ...node, children: insertNodeInTree(node.children, parentId, index, newNode) };
    }
    return node;
  });
}

export function updateNodeInTree(
  nodes: SvgNode[],
  id: string,
  updater: (node: SvgNode) => SvgNode
): SvgNode[] {
  return nodes.map(node => {
    if (node.id === id) {
      return updater(node);
    }
    if (node.children) {
      return { ...node, children: updateNodeInTree(node.children, id, updater) };
    }
    return node;
  });
}

export function moveNodeInTree(
  nodes: SvgNode[],
  sourceId: string,
  targetId: string | null,
  position: 'before' | 'after' | 'inside'
): SvgNode[] {
  if (sourceId === targetId) return nodes;

  const sourceLoc = findNodeLocation(nodes, sourceId);
  if (!sourceLoc) return nodes;

  if (targetId !== null && isDescendant(sourceLoc.node, targetId)) {
    return nodes;
  }

  const { tree: withoutSource, removed } = removeNodeFromTree(nodes, sourceId);
  if (!removed) return nodes;

  if (targetId === null) {
    // Move to root
    if (position === 'before') {
      return [removed, ...withoutSource];
    }
    return [...withoutSource, removed];
  }

  if (position === 'inside') {
    const targetNode = findNodeById(withoutSource, targetId);
    if (!targetNode) return nodes;
    const childCount = targetNode.children?.length || 0;
    return insertNodeInTree(withoutSource, targetId, childCount, removed);
  }

  const targetLoc = findNodeLocation(withoutSource, targetId);
  if (!targetLoc) return nodes;

  const insertIndex = position === 'before' ? targetLoc.index : targetLoc.index + 1;
  return insertNodeInTree(
    withoutSource,
    targetLoc.parent ? targetLoc.parent.id : null,
    insertIndex,
    removed
  );
}

export function moveNodeSiblingOrder(
  nodes: SvgNode[],
  id: string,
  direction: 'up' | 'down' | 'front' | 'back'
): SvgNode[] {
  const loc = findNodeLocation(nodes, id);
  if (!loc) return nodes;

  const reorder = (list: SvgNode[]): SvgNode[] => {
    const idx = list.findIndex(n => n.id === id);
    if (idx === -1) return list;
    const next = [...list];
    const [moved] = next.splice(idx, 1);

    if (direction === 'up' && idx < next.length) {
      next.splice(idx + 1, 0, moved);
    } else if (direction === 'down' && idx > 0) {
      next.splice(idx - 1, 0, moved);
    } else if (direction === 'front') {
      next.push(moved);
    } else if (direction === 'back') {
      next.unshift(moved);
    } else {
      return list;
    }
    return next;
  };

  if (loc.parent === null) {
    return reorder(nodes);
  }

  return updateNodeInTree(nodes, loc.parent.id, parent => ({
    ...parent,
    children: reorder(parent.children || []),
  }));
}

export function outdentNodeInTree(nodes: SvgNode[], id: string): SvgNode[] {
  const loc = findNodeLocation(nodes, id);
  if (!loc || !loc.parent) return nodes; // Already at root

  const parentLoc = findNodeLocation(nodes, loc.parent.id);
  if (!parentLoc) return nodes;

  const { tree: withoutNode, removed } = removeNodeFromTree(nodes, id);
  if (!removed) return nodes;

  const grandParentId = parentLoc.parent ? parentLoc.parent.id : null;
  return insertNodeInTree(withoutNode, grandParentId, parentLoc.index + 1, removed);
}

export function ungroupNodeInTree(
  nodes: SvgNode[],
  groupId: string
): { tree: SvgNode[]; childIds: string[] } {
  const loc = findNodeLocation(nodes, groupId);
  if (!loc || loc.node.type !== 'g' || !loc.node.children) {
    return { tree: nodes, childIds: [] };
  }

  const children = loc.node.children;
  const childIds = children.map(c => c.id);

  const replaceGroup = (list: SvgNode[]): SvgNode[] => {
    const idx = list.findIndex(n => n.id === groupId);
    if (idx === -1) return list;
    const next = [...list];
    next.splice(idx, 1, ...children);
    return next;
  };

  if (loc.parent === null) {
    return { tree: replaceGroup(nodes), childIds };
  }

  return {
    tree: updateNodeInTree(nodes, loc.parent.id, parent => ({
      ...parent,
      children: replaceGroup(parent.children || []),
    })),
    childIds,
  };
}

export function flattenSelectableNodes(nodes: SvgNode[]): SvgNode[] {
  const result: SvgNode[] = [];
  for (const node of nodes) {
    if (node.isVisible === false || node.isLocked) continue;
    if (node.type === 'g' && node.children && node.children.length > 0) {
      result.push(...flattenSelectableNodes(node.children));
    } else {
      result.push(node);
    }
  }
  return result;
}

export function createDefaultNode(type: SvgElementType, indexOffset = 1): SvgNode {
  const id = generateId(type);
  switch (type) {
    case 'g':
      return {
        id,
        type: 'g',
        name: `Group ${indexOffset}`,
        attributes: { opacity: 1 },
        children: [],
        isVisible: true,
        isLocked: false,
      };
    case 'rect':
      return {
        id,
        type: 'rect',
        name: `Rect ${indexOffset}`,
        attributes: { x: 120, y: 120, width: 120, height: 80, rx: 6, ry: 6, fill: '#6366F1', stroke: 'none', strokeWidth: 1 },
        isVisible: true,
        isLocked: false,
      };
    case 'circle':
      return {
        id,
        type: 'circle',
        name: `Circle ${indexOffset}`,
        attributes: { cx: 240, cy: 200, r: 45, fill: '#06B6D4', stroke: 'none', strokeWidth: 1 },
        isVisible: true,
        isLocked: false,
      };
    case 'ellipse':
      return {
        id,
        type: 'ellipse',
        name: `Ellipse ${indexOffset}`,
        attributes: { cx: 260, cy: 220, rx: 65, ry: 35, fill: '#8B5CF6', stroke: 'none', strokeWidth: 1 },
        isVisible: true,
        isLocked: false,
      };
    case 'line':
      return {
        id,
        type: 'line',
        name: `Line ${indexOffset}`,
        attributes: { x1: 100, y1: 100, x2: 260, y2: 180, stroke: '#38BDF8', strokeWidth: 3, strokeLinecap: 'round' },
        isVisible: true,
        isLocked: false,
      };
    case 'polygon':
      return {
        id,
        type: 'polygon',
        name: `Polygon ${indexOffset}`,
        attributes: { points: '200,100 250,140 230,200 170,200 150,140', fill: '#F59E0B', stroke: '#FBBF24', strokeWidth: 2 },
        isVisible: true,
        isLocked: false,
      };
    case 'text':
      return {
        id,
        type: 'text',
        name: `Text ${indexOffset}`,
        attributes: { x: 180, y: 180, textContent: 'Vector Node', fontSize: 20, fontFamily: 'Plus Jakarta Sans', fill: '#F8FAFC' },
        isVisible: true,
        isLocked: false,
      };
    case 'path':
    default:
      return {
        id,
        type: 'path',
        name: `Path ${indexOffset}`,
        attributes: { d: 'M 140 200 C 180 120 260 120 300 200', fill: 'none', stroke: '#EC4899', strokeWidth: 3, strokeLinecap: 'round' },
        isVisible: true,
        isLocked: false,
      };
  }
}
