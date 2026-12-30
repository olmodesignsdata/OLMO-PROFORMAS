import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  GripVertical,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  CategoriaModulo,
  CATEGORIA_MODULO_OPTIONS,
  HierarchyNode,
  ModulacionHierarchyConfig,
} from '../types/proforma';
import {
  addHierarchyNodeWithId,
  deleteHierarchyNode,
  duplicateHierarchyNode,
  getChildNodes,
  getDefaultHierarchyConfig,
  getNivel1Options,
  getSubtreeHeight,
  isDescendantNode,
  moveHierarchyNode,
  moveNodeInHierarchy,
  renameHierarchyNode,
} from '../utils/modulacionHierarchy';

interface ModulacionHierarchyEditorModalProps {
  isOpen: boolean;
  config: ModulacionHierarchyConfig;
  isSaving: boolean;
  saveError: string | null;
  onClose: () => void;
  onSave: (nextConfig: ModulacionHierarchyConfig) => Promise<void>;
}

interface DropTargetState {
  targetId: string;
  mode: 'before' | 'after' | 'inside';
  newParentId?: string;
  newLevel: 1 | 2 | 3;
  insertIndex: number;
}

const INDENT_STEP_PX = 28;

function indentClassForLevel(level: 1 | 2 | 3): string {
  if (level === 2) return 'ml-7';
  if (level === 3) return 'ml-14';
  return 'ml-0';
}

function normalizeSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function ModulacionHierarchyEditorModal({
  isOpen,
  config,
  isSaving,
  saveError,
  onClose,
  onSave,
}: ModulacionHierarchyEditorModalProps) {
  const [draftNodes, setDraftNodes] = useState<HierarchyNode[]>(config.nodes);
  // Branches start COLLAPSED by default so long lists stay compact
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');
  const [duplicatePromptId, setDuplicatePromptId] = useState<string | null>(null);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);

  const [addingUnder, setAddingUnder] = useState<{
    level: 1 | 2 | 3;
    parentId?: string;
  } | null>(null);
  const [newNodeLabel, setNewNodeLabel] = useState('');
  const [newNodeCategoriaBase, setNewNodeCategoriaBase] =
    useState<CategoriaModulo>('Módulos bajos');

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTargetState | null>(null);

  const treeContainerRef = useRef<HTMLDivElement | null>(null);
  const inPlaceAddRowRef = useRef<HTMLDivElement | null>(null);
  const editInputRef = useRef<HTMLInputElement | null>(null);
  const nodeRowRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    if (!isOpen) return;
    setDraftNodes(config.nodes.map((n) => ({ ...n })));
    setExpandedIds({});
    setSearchQuery('');
    setEditingId(null);
    setEditingLabel('');
    setDuplicatePromptId(null);
    setAddingUnder(null);
    setNewNodeLabel('');
    setDraggingId(null);
    setDropTarget(null);
    setRecentlyAddedId(null);
  }, [isOpen, config]);

  // Keep newly opened inline add row visible WITHOUT jumping to the top
  useEffect(() => {
    if (!addingUnder) return;
    const id = window.requestAnimationFrame(() => {
      inPlaceAddRowRef.current?.scrollIntoView({
        block: 'nearest',
        behavior: 'smooth',
      });
    });
    return () => window.cancelAnimationFrame(id);
  }, [addingUnder]);

  // Focus and select text when inline edit starts (great for immediate rename after duplicate)
  useEffect(() => {
    if (!editingId) return;
    const id = window.requestAnimationFrame(() => {
      editInputRef.current?.focus();
      editInputRef.current?.select();
      nodeRowRefs.current
        .get(editingId)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    return () => window.cancelAnimationFrame(id);
  }, [editingId]);

  // Brief highlight pulse on newly added / duplicated node
  useEffect(() => {
    if (!recentlyAddedId) return;
    const timer = window.setTimeout(() => setRecentlyAddedId(null), 1600);
    return () => window.clearTimeout(timer);
  }, [recentlyAddedId]);

  const normalizedQuery = normalizeSearch(searchQuery);
  const isSearching = normalizedQuery.length > 0;

  const { visibleIds, autoExpandedIds } = useMemo(() => {
    if (!isSearching) {
      return {
        visibleIds: null as Set<string> | null,
        autoExpandedIds: new Set<string>(),
      };
    }
    const vis = new Set<string>();
    const expand = new Set<string>();
    const byId = new Map(draftNodes.map((n) => [n.id, n]));

    draftNodes.forEach((n) => {
      if (normalizeSearch(n.label).includes(normalizedQuery)) {
        vis.add(n.id);
        let curr: HierarchyNode | undefined = n;
        let guard = 0;
        while (curr?.parentId && guard < 10) {
          vis.add(curr.parentId);
          expand.add(curr.parentId);
          curr = byId.get(curr.parentId);
          guard += 1;
        }
      }
    });
    return { visibleIds: vis, autoExpandedIds: expand };
  }, [draftNodes, isSearching, normalizedQuery]);

  if (!isOpen) return null;

  const level1Nodes = getNivel1Options(draftNodes);

  const isNodeExpanded = (nodeId: string): boolean => {
    if (isSearching) return autoExpandedIds.has(nodeId);
    return Boolean(expandedIds[nodeId]);
  };

  const toggleExpand = (nodeId: string) => {
    setExpandedIds((prev) => ({ ...prev, [nodeId]: !prev[nodeId] }));
  };

  const handleCollapseAll = () => {
    setExpandedIds({});
  };

  const handleExpandAll = () => {
    const next: Record<string, boolean> = {};
    draftNodes.forEach((n) => {
      if (draftNodes.some((c) => c.parentId === n.id)) {
        next[n.id] = true;
      }
    });
    setExpandedIds(next);
  };

  const handleStartEdit = (node: HierarchyNode) => {
    setAddingUnder(null);
    setDuplicatePromptId(null);
    setEditingId(node.id);
    setEditingLabel(node.label);
  };

  const handleCommitEdit = () => {
    if (!editingId) return;
    if (editingLabel.trim()) {
      setDraftNodes((prev) => renameHierarchyNode(prev, editingId, editingLabel));
    }
    setEditingId(null);
    setEditingLabel('');
  };

  const handleOpenInPlaceAdd = (
    level: 1 | 2 | 3,
    parentId?: string
  ) => {
    setEditingId(null);
    setDuplicatePromptId(null);
    setNewNodeLabel('');
    if (level === 1) {
      setNewNodeCategoriaBase('Módulos bajos');
    } else if (parentId) {
      // Automatically expand the parent so the inline row appears right beneath it
      setExpandedIds((prev) => ({ ...prev, [parentId]: true }));
    }
    setAddingUnder({ level, parentId });
  };

  const handleCommitAdd = () => {
    if (!addingUnder || !newNodeLabel.trim()) return;
    const { nodes: nextNodes, createdId } = addHierarchyNodeWithId(draftNodes, {
      label: newNodeLabel.trim(),
      level: addingUnder.level,
      parentId: addingUnder.parentId,
      ...(addingUnder.level === 1 ? { categoriaBase: newNodeCategoriaBase } : {}),
    });
    setDraftNodes(nextNodes);
    if (addingUnder.parentId) {
      setExpandedIds((prev) => ({ ...prev, [addingUnder.parentId!]: true }));
    }
    setAddingUnder(null);
    setNewNodeLabel('');
    if (createdId) {
      setRecentlyAddedId(createdId);
      window.requestAnimationFrame(() => {
        nodeRowRefs.current
          .get(createdId)
          ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    }
  };

  const handleDuplicateClick = (node: HierarchyNode, hasChildren: boolean) => {
    setAddingUnder(null);
    setEditingId(null);
    if (hasChildren) {
      setDuplicatePromptId((prev) => (prev === node.id ? null : node.id));
      return;
    }
    const { nodes: nextNodes, createdId } = duplicateHierarchyNode(
      draftNodes,
      node.id,
      false
    );
    setDraftNodes(nextNodes);
    if (createdId) {
      setRecentlyAddedId(createdId);
      const created = nextNodes.find((n) => n.id === createdId);
      setEditingId(createdId);
      setEditingLabel(created?.label ?? `${node.label} (copia)`);
    }
  };

  const handleConfirmDuplicateBranch = (
    node: HierarchyNode,
    includeChildren: boolean
  ) => {
    setDuplicatePromptId(null);
    const { nodes: nextNodes, createdId } = duplicateHierarchyNode(
      draftNodes,
      node.id,
      includeChildren
    );
    setDraftNodes(nextNodes);
    if (createdId) {
      setRecentlyAddedId(createdId);
      if (includeChildren) {
        setExpandedIds((prev) => ({ ...prev, [createdId]: true }));
      }
      const created = nextNodes.find((n) => n.id === createdId);
      setEditingId(createdId);
      setEditingLabel(created?.label ?? `${node.label} (copia)`);
    }
  };

  const handleResetTemplate = () => {
    const def = getDefaultHierarchyConfig();
    setDraftNodes(def.nodes);
    setExpandedIds({});
    setEditingId(null);
    setAddingUnder(null);
    setDuplicatePromptId(null);
    setSearchQuery('');
  };

  const handleSaveClick = async () => {
    await onSave({
      version: (config.version || 1) + 1,
      updatedAt: new Date().toISOString(),
      nodes: draftNodes,
    });
  };

  // --- Drag & Drop helpers ---
  const findAncestorAtLevel = (
    node: HierarchyNode,
    targetLevel: 1 | 2 | 3
  ): HierarchyNode | undefined => {
    let curr: HierarchyNode | undefined = node;
    let guard = 0;
    while (curr && curr.level > targetLevel && guard < 10) {
      curr = draftNodes.find((n) => n.id === curr?.parentId);
      guard += 1;
    }
    return curr?.level === targetLevel ? curr : undefined;
  };

  const computeDropTarget = (
    e: DragEvent<HTMLDivElement>,
    targetNode: HierarchyNode,
    dragId: string
  ): DropTargetState | null => {
    if (dragId === targetNode.id) return null;
    if (isDescendantNode(draftNodes, dragId, targetNode.id)) return null;

    const dragHeight = getSubtreeHeight(draftNodes, dragId);
    const maxAllowedLevel = Math.max(1, 3 - dragHeight) as 1 | 2 | 3;

    const rect = e.currentTarget.getBoundingClientRect();
    const relY = (e.clientY - rect.top) / Math.max(rect.height, 1);

    // 1. Middle zone: drop directly INSIDE targetNode as its child
    if (relY >= 0.28 && relY <= 0.72) {
      const childLevel = (targetNode.level + 1) as 1 | 2 | 3;
      if (targetNode.level < 3 && childLevel <= maxAllowedLevel) {
        const currentChildren = getChildNodes(draftNodes, targetNode.id).filter(
          (c) => c.id !== dragId
        );
        return {
          targetId: targetNode.id,
          mode: 'inside',
          newParentId: targetNode.id,
          newLevel: childLevel,
          insertIndex: currentChildren.length,
        };
      }
    }

    // 2. Top / Bottom zone: reorder OR adjust hierarchy via horizontal drag offset
    const mode: 'before' | 'after' = relY < 0.5 ? 'before' : 'after';
    const containerRect = treeContainerRef.current?.getBoundingClientRect();
    const offsetX = containerRect ? e.clientX - containerRect.left : 0;

    // Infer desired level from horizontal pointer guide (0..26 => L1, 26..56 => L2, 56+ => L3)
    const rawLevelFromX: 1 | 2 | 3 =
      offsetX >= INDENT_STEP_PX * 2
        ? 3
        : offsetX >= INDENT_STEP_PX
          ? 2
          : 1;

    // Only change level horizontally if pointer clearly crosses into another indent lane
    let desiredLevel = targetNode.level;
    if (rawLevelFromX < targetNode.level) {
      desiredLevel = rawLevelFromX;
    } else if (
      rawLevelFromX > targetNode.level &&
      mode === 'after' &&
      rawLevelFromX <= maxAllowedLevel
    ) {
      desiredLevel = (targetNode.level + 1) as 1 | 2 | 3;
    }
    desiredLevel = Math.min(desiredLevel, maxAllowedLevel) as 1 | 2 | 3;

    // Case A: Nest right inside targetNode as its first child when dropping 'after' and dragging right
    if (
      mode === 'after' &&
      desiredLevel === targetNode.level + 1 &&
      targetNode.level < 3 &&
      desiredLevel <= maxAllowedLevel
    ) {
      return {
        targetId: targetNode.id,
        mode: 'after',
        newParentId: targetNode.id,
        newLevel: desiredLevel,
        insertIndex: 0,
      };
    }

    // Case B: Outdent (promote) to an ancestor's sibling group when dragging left
    if (desiredLevel < targetNode.level) {
      const ancestorAtTargetLevel = findAncestorAtLevel(
        targetNode,
        desiredLevel
      );
      if (ancestorAtTargetLevel) {
        const ancParentId =
          desiredLevel === 1 ? undefined : ancestorAtTargetLevel.parentId;
        const ancSiblings = draftNodes
          .filter(
            (n) =>
              n.id !== dragId &&
              (desiredLevel === 1
                ? n.level === 1
                : n.parentId === ancParentId)
          )
          .sort(
            (a, b) => a.order - b.order || a.label.localeCompare(b.label, 'es')
          );
        const ancIdx = ancSiblings.findIndex(
          (n) => n.id === ancestorAtTargetLevel.id
        );
        const insertIndex =
          ancIdx < 0
            ? ancSiblings.length
            : mode === 'before'
              ? ancIdx
              : ancIdx + 1;
        return {
          targetId: targetNode.id,
          mode,
          ...(ancParentId ? { newParentId: ancParentId } : {}),
          newLevel: desiredLevel,
          insertIndex,
        };
      }
    }

    // Case C: Standard sibling reorder relative to targetNode
    const sibLevel = Math.min(targetNode.level, maxAllowedLevel) as 1 | 2 | 3;
    const effectiveTarget =
      sibLevel === targetNode.level
        ? targetNode
        : findAncestorAtLevel(targetNode, sibLevel) ?? targetNode;
    const parentId = sibLevel === 1 ? undefined : effectiveTarget.parentId;
    const siblings = draftNodes
      .filter(
        (n) =>
          n.id !== dragId &&
          (sibLevel === 1 ? n.level === 1 : n.parentId === parentId)
      )
      .sort(
        (a, b) => a.order - b.order || a.label.localeCompare(b.label, 'es')
      );
    const tIdx = siblings.findIndex((n) => n.id === effectiveTarget.id);
    const insertIndex =
      tIdx < 0 ? siblings.length : mode === 'before' ? tIdx : tIdx + 1;

    return {
      targetId: targetNode.id,
      mode,
      ...(parentId ? { newParentId: parentId } : {}),
      newLevel: sibLevel,
      insertIndex,
    };
  };

  const handleDragStart = (
    e: DragEvent<HTMLDivElement>,
    node: HierarchyNode
  ) => {
    setDraggingId(node.id);
    setDropTarget(null);
    setDuplicatePromptId(null);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', node.id);
  };

  const handleDragOverRow = (
    e: DragEvent<HTMLDivElement>,
    targetNode: HierarchyNode
  ) => {
    const activeDrag = draggingId || e.dataTransfer.getData('text/plain');
    if (!activeDrag) return;
    const computed = computeDropTarget(e, targetNode, activeDrag);
    if (!computed) {
      setDropTarget(null);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    setDropTarget(computed);
  };

  const handleDropOnRow = (
    e: DragEvent<HTMLDivElement>,
    targetNode: HierarchyNode
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const activeDrag = draggingId || e.dataTransfer.getData('text/plain');
    if (!activeDrag) {
      setDraggingId(null);
      setDropTarget(null);
      return;
    }
    const finalTarget =
      dropTarget && dropTarget.targetId === targetNode.id
        ? dropTarget
        : computeDropTarget(e, targetNode, activeDrag);

    if (finalTarget) {
      setDraftNodes((prev) =>
        moveNodeInHierarchy(prev, {
          dragId: activeDrag,
          newParentId: finalTarget.newParentId,
          newLevel: finalTarget.newLevel,
          insertIndex: finalTarget.insertIndex,
        })
      );
      if (finalTarget.newParentId) {
        setExpandedIds((prev) => ({
          ...prev,
          [finalTarget.newParentId!]: true,
        }));
      }
      setRecentlyAddedId(activeDrag);
    }
    setDraggingId(null);
    setDropTarget(null);
  };

  const handleDragEnd = () => {
    setDraggingId(null);
    setDropTarget(null);
  };

  // --- Inline add row (always rendered directly in its final position) ---
  const renderInPlaceAddRow = (level: 1 | 2 | 3) => {
    const indentCls = indentClassForLevel(level);
    return (
      <div
        ref={inPlaceAddRowRef}
        className={`flex flex-col gap-2 rounded-lg border border-dashed border-emerald-400 bg-emerald-50/75 px-3 py-2 sm:flex-row sm:items-center dark:border-emerald-700 dark:bg-emerald-950/35 ${indentCls}`}
      >
        <input
          type="text"
          autoFocus
          value={newNodeLabel}
          onChange={(e) => setNewNodeLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleCommitAdd();
            if (e.key === 'Escape') {
              setAddingUnder(null);
              setNewNodeLabel('');
            }
          }}
          placeholder={
            level === 1
              ? 'Nombre del nuevo grupo principal...'
              : level === 2
                ? 'Nombre del nuevo subgrupo / familia...'
                : 'Nombre del subnivel o medida...'
          }
          className="min-w-0 flex-1 rounded-md border border-emerald-600/60 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-emerald-700 focus:outline-none dark:border-emerald-700 dark:bg-zinc-950 dark:text-zinc-100"
        />
        {level === 1 && (
          <select
            value={newNodeCategoriaBase}
            onChange={(e) =>
              setNewNodeCategoriaBase(e.target.value as CategoriaModulo)
            }
            aria-label="Categoría base para metros lineales"
            className="rounded-md border border-[#E5E7EB] bg-white px-2 py-1.5 text-xs font-medium text-slate-800 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          >
            {CATEGORIA_MODULO_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        )}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={!newNodeLabel.trim()}
            onClick={handleCommitAdd}
            title="Confirmar (Enter)"
            aria-label="Confirmar nuevo nodo"
            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Crear</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAddingUnder(null);
              setNewNodeLabel('');
            }}
            title="Cancelar (Esc)"
            aria-label="Cancelar nuevo nodo"
            className="rounded-md border border-[#E5E7EB] bg-white p-1.5 text-slate-500 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  };

  const renderNodeRow = (
    node: HierarchyNode,
    index: number,
    total: number,
    hasChildren: boolean
  ) => {
    const isEditing = editingId === node.id;
    const isDupPromptOpen = duplicatePromptId === node.id;
    const isExpanded = isNodeExpanded(node.id);
    const isDragging = draggingId === node.id;
    const isDropTarget = dropTarget?.targetId === node.id;
    const isDropInside = isDropTarget && dropTarget?.mode === 'inside';
    const isDropBefore = isDropTarget && dropTarget?.mode === 'before';
    const isDropAfter = isDropTarget && dropTarget?.mode === 'after';
    const isHighlighted = recentlyAddedId === node.id;

    const baseSurface =
      node.level === 1
        ? 'bg-[#F8FAFC] border-[#DCE1E8] dark:bg-zinc-800/75 dark:border-zinc-700'
        : node.level === 2
          ? 'border-l-2 border-l-emerald-500/75 bg-white border-[#E5E7EB] dark:bg-zinc-900 dark:border-zinc-700'
          : 'border-l-2 border-l-slate-300 bg-[#FAFAFA] border-[#E5E7EB] dark:bg-zinc-950/60 dark:border-zinc-800';

    const dropBarIndent = dropTarget ? indentClassForLevel(dropTarget.newLevel) : 'ml-0';
    const childCount = hasChildren ? getChildNodes(draftNodes, node.id).length : 0;

    return (
      <div key={node.id} className="relative">
        {/* Drop line indicator ABOVE row at exact target indent */}
        {isDropBefore && (
          <div
            aria-hidden="true"
            className={`pointer-events-none relative -top-0.5 mb-1 flex items-center ${dropBarIndent}`}
          >
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-600 ring-2 ring-emerald-200 dark:bg-emerald-400" />
            <span className="h-0.5 flex-1 rounded-full bg-emerald-600 dark:bg-emerald-400" />
          </div>
        )}

        <div
          ref={(el) => {
            if (el) nodeRowRefs.current.set(node.id, el);
            else nodeRowRefs.current.delete(node.id);
          }}
          draggable={!isEditing && !isDupPromptOpen}
          onDragStart={(e) => handleDragStart(e, node)}
          onDragOver={(e) => handleDragOverRow(e, node)}
          onDrop={(e) => handleDropOnRow(e, node)}
          onDragEnd={handleDragEnd}
          className={`group rounded-lg border px-2.5 py-2 transition-all ${indentClassForLevel(node.level)} ${baseSurface} ${
            isDragging ? 'opacity-40 ring-1 ring-dashed ring-slate-400' : ''
          } ${
            isDropInside
              ? 'border-emerald-600 bg-emerald-50/80 ring-2 ring-emerald-500/40 dark:border-emerald-400 dark:bg-emerald-950/40'
              : ''
          } ${
            isHighlighted && !isDropInside
              ? 'ring-2 ring-emerald-400/60 border-emerald-400'
              : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            {/* Left cluster: Drag handle + Collapse chevron + Label / Edit input */}
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <span
                title="Arrastra para reordenar o cambiar de nivel"
                className={`shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:text-zinc-500 dark:hover:bg-zinc-700 dark:hover:text-zinc-200 ${
                  isEditing ? 'opacity-25' : 'cursor-grab active:cursor-grabbing'
                }`}
              >
                <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
              </span>

              {hasChildren ? (
                <button
                  type="button"
                  onClick={() => toggleExpand(node.id)}
                  aria-expanded={isExpanded}
                  title={isExpanded ? 'Plegar rama' : 'Desplegar rama'}
                  aria-label={`${isExpanded ? 'Plegar' : 'Desplegar'} ${node.label}`}
                  className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-zinc-700 dark:hover:text-zinc-100 cursor-pointer"
                >
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              ) : (
                <span
                  aria-hidden="true"
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-300 dark:bg-zinc-600" />
                </span>
              )}

              <div className="min-w-0 flex-1">
                {isEditing ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={editInputRef}
                      type="text"
                      value={editingLabel}
                      onChange={(e) => setEditingLabel(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCommitEdit();
                        if (e.key === 'Escape') {
                          setEditingId(null);
                          setEditingLabel('');
                        }
                      }}
                      className="min-w-0 flex-1 rounded border border-emerald-600 bg-white px-2 py-1 text-xs font-medium text-slate-900 focus:outline-none dark:bg-zinc-950 dark:text-zinc-100"
                    />
                    <button
                      type="button"
                      onClick={handleCommitEdit}
                      title="Confirmar nombre (Enter)"
                      className="rounded p-1 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setEditingLabel('');
                      }}
                      title="Cancelar edición (Esc)"
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <div
                    onDoubleClick={() => handleStartEdit(node)}
                    className="flex flex-wrap items-center gap-2"
                  >
                    {hasChildren ? (
                      <button
                        type="button"
                        onClick={() => toggleExpand(node.id)}
                        className="truncate text-left cursor-pointer"
                      >
                        <span
                          className={
                            node.level === 1
                              ? 'text-[13px] font-bold text-slate-900 dark:text-zinc-100'
                              : node.level === 2
                                ? 'text-xs font-semibold text-slate-800 dark:text-zinc-200'
                                : 'text-xs font-medium text-slate-700 dark:text-zinc-300'
                          }
                        >
                          {node.label}
                        </span>
                      </button>
                    ) : (
                      <span
                        className={
                          node.level === 1
                            ? 'text-[13px] font-bold text-slate-900 dark:text-zinc-100'
                            : node.level === 2
                              ? 'text-xs font-semibold text-slate-800 dark:text-zinc-200'
                              : 'text-xs font-medium text-slate-700 dark:text-zinc-300'
                        }
                      >
                        {node.label}
                      </span>
                    )}
                    {hasChildren && (
                      <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-slate-600 dark:bg-zinc-700/80 dark:text-zinc-300">
                        {childCount}
                      </span>
                    )}
                    {node.level === 1 && node.categoriaBase && (
                      <span className="rounded bg-white/90 border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-zinc-700 dark:bg-zinc-900/70 dark:text-zinc-300">
                        {node.categoriaBase}
                      </span>
                    )}
                    {isDropInside && (
                      <span className="rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        Soltar dentro
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right action cluster */}
            {!isEditing && (
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() =>
                    setDraftNodes((prev) => moveHierarchyNode(prev, node.id, 'up'))
                  }
                  title="Subir orden"
                  aria-label={`Subir ${node.label}`}
                  className="rounded p-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-30 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={index === total - 1}
                  onClick={() =>
                    setDraftNodes((prev) => moveHierarchyNode(prev, node.id, 'down'))
                  }
                  title="Bajar orden"
                  aria-label={`Bajar ${node.label}`}
                  className="rounded p-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-30 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                {node.level < 3 && (
                  <button
                    type="button"
                    onClick={() =>
                      handleOpenInPlaceAdd((node.level + 1) as 2 | 3, node.id)
                    }
                    title={`Agregar subnivel dentro de ${node.label}`}
                    aria-label={`Agregar subnivel en ${node.label}`}
                    className="rounded p-1 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/50 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDuplicateClick(node, hasChildren)}
                  title={
                    hasChildren
                      ? 'Duplicar fila (solo o con subnodos)'
                      : 'Duplicar fila debajo'
                  }
                  aria-label={`Duplicar ${node.label}`}
                  className="rounded p-1 text-slate-500 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/50 dark:hover:text-blue-300 cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStartEdit(node)}
                  title="Renombrar (doble clic en el nombre)"
                  aria-label={`Renombrar ${node.label}`}
                  className="rounded p-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraftNodes((prev) => deleteHierarchyNode(prev, node.id))
                  }
                  title="Eliminar nivel y sus subniveles"
                  aria-label={`Eliminar ${node.label}`}
                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-300 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Inline duplicate choice when duplicating a branch with children */}
          {isDupPromptOpen && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50/80 px-2.5 py-1.5 text-[11px] dark:border-blue-800/70 dark:bg-blue-950/40">
              <span className="font-semibold text-blue-900 dark:text-blue-200">
                ¿Cómo quieres duplicar «{node.label}»?
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleConfirmDuplicateBranch(node, false)}
                  className="rounded bg-white border border-blue-300 px-2 py-1 font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-700 dark:bg-zinc-900 dark:text-blue-200 cursor-pointer"
                >
                  Solo este
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmDuplicateBranch(node, true)}
                  className="rounded bg-blue-700 px-2 py-1 font-semibold text-white hover:bg-blue-800 cursor-pointer"
                >
                  Con subnodos ({childCount})
                </button>
                <button
                  type="button"
                  onClick={() => setDuplicatePromptId(null)}
                  aria-label="Cancelar duplicado"
                  className="rounded p-1 text-slate-500 hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Drop line indicator BELOW row at exact target indent */}
        {isDropAfter && (
          <div
            aria-hidden="true"
            className={`pointer-events-none relative mt-1 flex items-center ${dropBarIndent}`}
          >
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-600 ring-2 ring-emerald-200 dark:bg-emerald-400" />
            <span className="h-0.5 flex-1 rounded-full bg-emerald-600 dark:bg-emerald-400" />
          </div>
        )}
      </div>
    );
  };

  const renderVisibleLevel1 = level1Nodes.filter(
    (n1) => !visibleIds || visibleIds.has(n1.id)
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hierarchy-editor-title"
      className="fixed inset-0 z-[140] flex items-center justify-center bg-zinc-900/50 p-3 backdrop-blur-[1px] sm:p-5 dark:bg-black/70"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] bg-[#F3F4F6] px-5 py-3.5 dark:border-zinc-800 dark:bg-zinc-900/80">
          <div>
            <h2
              id="hierarchy-editor-title"
              className="font-display text-base font-bold text-slate-900 dark:text-zinc-100"
            >
              Editar jerarquía de modulación
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              Arrastra filas desde el ícono lateral para reordenar o cambiar de nivel; usa <strong>+</strong> para crear debajo y <strong>Duplicar</strong> para clonar al instante.
            </p>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Cerrar editor de jerarquía"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sticky Toolbar: Search + Collapse/Expand All + Reset */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#E5E7EB] bg-white px-5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar rama, familia o medida..."
              aria-label="Buscar en jerarquía"
              className="w-full rounded-lg border border-[#E5E7EB] bg-[#F3F4F6] py-1.5 pl-8 pr-7 text-xs text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleCollapseAll}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
          >
            <ChevronsDownUp className="h-3.5 w-3.5" />
            <span>Plegar todo</span>
          </button>

          <button
            type="button"
            onClick={handleExpandAll}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
          >
            <ChevronsUpDown className="h-3.5 w-3.5" />
            <span>Expandir todo</span>
          </button>

          <button
            type="button"
            onClick={handleResetTemplate}
            title="Restablecer plantilla inicial"
            className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Plantilla</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-3.5">
          {saveError && (
            <div
              role="alert"
              className="mb-3 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
            >
              {saveError}
            </div>
          )}

          {draggingId && (
            <div className="mb-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-[11px] font-medium text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/35 dark:text-emerald-200">
              Suelta <strong>entre filas</strong> para reordenar · <strong>sobre una fila o a la derecha</strong> para anidar · <strong>a la izquierda</strong> para subir de nivel.
            </div>
          )}

          {/* Indented visual tree (SIN numeración visible) */}
          <div ref={treeContainerRef} className="space-y-2">
            {renderVisibleLevel1.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#E5E7EB] px-4 py-8 text-center text-xs text-slate-500 dark:border-zinc-700 dark:text-zinc-400">
                No hay ramas que coincidan con «{searchQuery}».
              </p>
            ) : (
              renderVisibleLevel1.map((n1, i1) => {
                const allL2 = getChildNodes(draftNodes, n1.id);
                const visibleL2 = allL2.filter(
                  (n2) => !visibleIds || visibleIds.has(n2.id)
                );
                const l1Expanded = isNodeExpanded(n1.id);
                const showL1Children =
                  l1Expanded ||
                  (addingUnder?.level === 2 && addingUnder.parentId === n1.id);

                return (
                  <div key={n1.id} className="space-y-1.5">
                    {renderNodeRow(
                      n1,
                      i1,
                      renderVisibleLevel1.length,
                      allL2.length > 0
                    )}

                    {showL1Children && (
                      <div className="space-y-1.5">
                        {visibleL2.map((n2, i2) => {
                          const allL3 = getChildNodes(draftNodes, n2.id);
                          const visibleL3 = allL3.filter(
                            (n3) => !visibleIds || visibleIds.has(n3.id)
                          );
                          const l2Expanded = isNodeExpanded(n2.id);
                          const showL2Children =
                            l2Expanded ||
                            (addingUnder?.level === 3 &&
                              addingUnder.parentId === n2.id);

                          return (
                            <div key={n2.id} className="space-y-1">
                              {renderNodeRow(
                                n2,
                                i2,
                                visibleL2.length,
                                allL3.length > 0
                              )}

                              {showL2Children && (
                                <div className="space-y-1">
                                  {visibleL3.map((n3, i3) =>
                                    renderNodeRow(
                                      n3,
                                      i3,
                                      visibleL3.length,
                                      false
                                    )
                                  )}
                                  {addingUnder?.level === 3 &&
                                    addingUnder.parentId === n2.id &&
                                    renderInPlaceAddRow(3)}
                                </div>
                              )}
                            </div>
                          );
                        })}
                        {addingUnder?.level === 2 &&
                          addingUnder.parentId === n1.id &&
                          renderInPlaceAddRow(2)}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* In-place Level 1 creator appears right at the bottom where the new root lands */}
            {addingUnder?.level === 1 && renderInPlaceAddRow(1)}

            <button
              type="button"
              onClick={() => handleOpenInPlaceAdd(1)}
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-emerald-300 bg-emerald-50/50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Agregar nivel principal</span>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] bg-[#F3F4F6] px-5 py-3 dark:border-zinc-800 dark:bg-zinc-900/80">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 tabular-nums">
            {draftNodes.length} nodos · Se sincroniza entre equipos al guardar
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveClick()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-emerald-950 cursor-pointer"
            >
              {isSaving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>{isSaving ? 'Guardando...' : 'Guardar jerarquía'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
