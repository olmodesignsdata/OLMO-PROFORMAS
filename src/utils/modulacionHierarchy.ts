import {
  CategoriaModulo,
  CostoModuloRecord,
  DEFAULT_CATEGORIA_MODULO,
  HierarchyNode,
  ModulacionHierarchyConfig,
} from '../types/proforma';
import { DEFAULT_FACTOR_MODULACION, DEFAULT_LINEA_MODULACION, getDefaultVigencia } from './aranworldParser';

export const HIERARCHY_STORAGE_KEY = 'olmo_modulacion_hierarchy_v1';
export const HIERARCHY_CONFIG_ID = '__OLMO_HIERARCHY_V1__';
export const HIERARCHY_CONFIG_CODIGO = '__OLMO_HIERARCHY_V1__';

export const DEFAULT_HIERARCHY_NODES: HierarchyNode[] = [
  // Nivel 1: MOD. BAJOS 780mm
  { id: 'n1-bajos', label: 'MOD. BAJOS 780mm', level: 1, order: 0, categoriaBase: 'Módulos bajos' },
  { id: 'n2-bajos-puertas', label: 'MODULOS BAJOS PUERTAS', level: 2, parentId: 'n1-bajos', order: 0, categoriaBase: 'Módulos bajos' },
  { id: 'n3-bajos-1p', label: '1 PUERTA', level: 3, parentId: 'n2-bajos-puertas', order: 0, categoriaBase: 'Módulos bajos' },
  { id: 'n3-bajos-2p', label: '2 PUERTAS', level: 3, parentId: 'n2-bajos-puertas', order: 1, categoriaBase: 'Módulos bajos' },
  { id: 'n2-bajos-extraibles', label: 'MODULOS BAJOS EXTRAIBLES', level: 2, parentId: 'n1-bajos', order: 1, categoriaBase: 'Módulos bajos' },
  { id: 'n3-bajos-gavetas', label: 'GAVETAS', level: 3, parentId: 'n2-bajos-extraibles', order: 0, categoriaBase: 'Módulos bajos' },
  { id: 'n3-bajos-cajones-gavetas', label: 'CAJONES + GAVETAS', level: 3, parentId: 'n2-bajos-extraibles', order: 1, categoriaBase: 'Módulos bajos' },
  { id: 'n3-bajos-botellero', label: 'BOTELLERO / EXTRAIBLE', level: 3, parentId: 'n2-bajos-extraibles', order: 2, categoriaBase: 'Módulos bajos' },
  { id: 'n2-bajos-fregadero', label: 'MODULOS BAJOS FREGADERO', level: 2, parentId: 'n1-bajos', order: 2, categoriaBase: 'Módulos bajos' },
  { id: 'n2-bajos-esquineros', label: 'MODULOS BAJOS ESQUINEROS', level: 2, parentId: 'n1-bajos', order: 3, categoriaBase: 'Módulos bajos' },
  { id: 'n2-bajos-horno', label: 'MODULOS BAJOS HORNO / ELECTRODOMESTICOS', level: 2, parentId: 'n1-bajos', order: 4, categoriaBase: 'Módulos bajos' },

  // Nivel 1: MOD. AEREOS 780mm
  { id: 'n1-aereos', label: 'MOD. AEREOS 780mm', level: 1, order: 1, categoriaBase: 'Aéreos' },
  { id: 'n2-aereos-abatir', label: 'AEREO PUERTAS ABATIR', level: 2, parentId: 'n1-aereos', order: 0, categoriaBase: 'Aéreos' },
  { id: 'n3-aereos-1p', label: '1 PUERTA', level: 3, parentId: 'n2-aereos-abatir', order: 0, categoriaBase: 'Aéreos' },
  { id: 'n3-aereos-2p', label: '2 PUERTAS', level: 3, parentId: 'n2-aereos-abatir', order: 1, categoriaBase: 'Aéreos' },
  { id: 'n2-aereos-elevable', label: 'AEREO ELEVABLE / ABATIBLE', level: 2, parentId: 'n1-aereos', order: 1, categoriaBase: 'Aéreos' },
  { id: 'n2-aereos-esquinero', label: 'AEREO ESQUINERO', level: 2, parentId: 'n1-aereos', order: 2, categoriaBase: 'Aéreos' },
  { id: 'n2-aereos-campana', label: 'AEREO CAMPANA / EXTRACTOR', level: 2, parentId: 'n1-aereos', order: 3, categoriaBase: 'Aéreos' },

  // Nivel 1: MOD. COLUMNAS 2210mm
  { id: 'n1-columnas', label: 'MOD. COLUMNAS 2210mm', level: 1, order: 2, categoriaBase: 'Columnas' },
  { id: 'n2-columnas-hornos', label: 'TORRE HORNOS', level: 2, parentId: 'n1-columnas', order: 0, categoriaBase: 'Columnas' },
  { id: 'n2-columnas-despensa', label: 'COLUMNA DESPENSA', level: 2, parentId: 'n1-columnas', order: 1, categoriaBase: 'Columnas' },
  { id: 'n2-columnas-frigo', label: 'COLUMNA FRIGORIFICO', level: 2, parentId: 'n1-columnas', order: 2, categoriaBase: 'Columnas' },
  { id: 'n2-columnas-escobero', label: 'COLUMNA ESCOBERO', level: 2, parentId: 'n1-columnas', order: 3, categoriaBase: 'Columnas' },

  // Nivel 1: ACCESORIOS
  { id: 'n1-accesorios', label: 'ACCESORIOS', level: 1, order: 3, categoriaBase: 'Accesorios' },
  { id: 'n2-acc-zocalos', label: 'ZOCALOS Y REMATES', level: 2, parentId: 'n1-accesorios', order: 0, categoriaBase: 'Accesorios' },
  { id: 'n2-acc-herrajes', label: 'HERRAJES Y COMPLEMENTOS', level: 2, parentId: 'n1-accesorios', order: 1, categoriaBase: 'Accesorios' },

  // Nivel 1: OTROS
  { id: 'n1-otros', label: 'OTROS', level: 1, order: 4, categoriaBase: 'Otros' },
  { id: 'n2-otros-general', label: 'GENERAL', level: 2, parentId: 'n1-otros', order: 0, categoriaBase: 'Otros' },
];

export function getDefaultHierarchyConfig(): ModulacionHierarchyConfig {
  return {
    version: 1,
    updatedAt: new Date(0).toISOString(),
    nodes: DEFAULT_HIERARCHY_NODES.map((n) => ({ ...n })),
  };
}

function normalizeLabelKey(label?: string): string {
  if (!label) return '';
  return label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function inferCategoriaFromNivel1(
  nivel1?: string,
  fallback: CategoriaModulo = DEFAULT_CATEGORIA_MODULO
): CategoriaModulo {
  const norm = normalizeLabelKey(nivel1);
  if (!norm) return fallback;
  if (norm.includes('BAJO')) return 'Módulos bajos';
  if (norm.includes('AEREO') || norm.includes('ALTO') || norm.includes('COLGANTE')) {
    return 'Aéreos';
  }
  if (norm.includes('COLUMNA') || norm.includes('TORRE')) return 'Columnas';
  if (norm.includes('ACCESORIO') || norm.includes('ZOCALO') || norm.includes('HERRAJE')) {
    return 'Accesorios';
  }
  if (norm.includes('OTRO')) return 'Otros';
  return fallback;
}

export function defaultNivel1ForCategoria(
  categoria: CategoriaModulo | undefined,
  nodes: HierarchyNode[]
): string {
  const targetCat = categoria || DEFAULT_CATEGORIA_MODULO;
  const level1Nodes = getNivel1Options(nodes);
  const byCat = level1Nodes.find(
    (n) => (n.categoriaBase ?? inferCategoriaFromNivel1(n.label)) === targetCat
  );
  if (byCat) return byCat.label;
  if (targetCat === 'Módulos bajos') return 'MOD. BAJOS 780mm';
  if (targetCat === 'Aéreos') return 'MOD. AEREOS 780mm';
  if (targetCat === 'Columnas') return 'MOD. COLUMNAS 2210mm';
  if (targetCat === 'Accesorios') return 'ACCESORIOS';
  return 'OTROS';
}

export function sanitizeHierarchyNodes(rawNodes: unknown): HierarchyNode[] {
  if (!Array.isArray(rawNodes)) return DEFAULT_HIERARCHY_NODES.map((n) => ({ ...n }));
  const cleaned: HierarchyNode[] = [];
  const seenIds = new Set<string>();
  rawNodes.forEach((item, idx) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `node-${idx}`;
    const label = typeof obj.label === 'string' ? obj.label.trim() : '';
    const levelRaw = Number(obj.level);
    const level: 1 | 2 | 3 = levelRaw === 2 ? 2 : levelRaw === 3 ? 3 : 1;
    if (!label || seenIds.has(id)) return;
    seenIds.add(id);
    const parentId =
      level === 1
        ? undefined
        : typeof obj.parentId === 'string' && obj.parentId.trim()
          ? obj.parentId.trim()
          : undefined;
    const order = Number.isFinite(Number(obj.order)) ? Number(obj.order) : idx;
    const catRaw = obj.categoriaBase;
    const categoriaBase: CategoriaModulo | undefined =
      catRaw === 'Módulos bajos' ||
      catRaw === 'Aéreos' ||
      catRaw === 'Columnas' ||
      catRaw === 'Accesorios' ||
      catRaw === 'Otros'
        ? catRaw
        : level === 1
          ? inferCategoriaFromNivel1(label)
          : undefined;
    cleaned.push({
      id,
      label,
      level,
      ...(parentId ? { parentId } : {}),
      order,
      ...(categoriaBase ? { categoriaBase } : {}),
    });
  });

  if (cleaned.length === 0) {
    return DEFAULT_HIERARCHY_NODES.map((n) => ({ ...n }));
  }

  // Filter out orphaned level 2/3 nodes whose parent doesn't exist
  const validIds = new Set(cleaned.map((n) => n.id));
  const withoutOrphans = cleaned.filter(
    (n) => n.level === 1 || (n.parentId && validIds.has(n.parentId))
  );

  return normalizeSiblingOrders(
    withoutOrphans.length > 0
      ? withoutOrphans
      : DEFAULT_HIERARCHY_NODES.map((n) => ({ ...n }))
  );
}

export function normalizeSiblingOrders(nodes: HierarchyNode[]): HierarchyNode[] {
  const byParent = new Map<string, HierarchyNode[]>();
  nodes.forEach((n) => {
    const key = n.level === 1 ? '__ROOT__' : n.parentId ?? '__ROOT__';
    const list = byParent.get(key);
    if (list) list.push(n);
    else byParent.set(key, [n]);
  });

  const orderMap = new Map<string, number>();
  byParent.forEach((group) => {
    group
      .slice()
      .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, 'es'))
      .forEach((item, idx) => {
        orderMap.set(item.id, idx);
      });
  });

  return nodes.map((n) => ({ ...n, order: orderMap.get(n.id) ?? n.order }));
}

export function getNivel1Options(nodes: HierarchyNode[]): HierarchyNode[] {
  return nodes
    .filter((n) => n.level === 1)
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, 'es'));
}

export function getChildNodes(
  nodes: HierarchyNode[],
  parentId: string | undefined
): HierarchyNode[] {
  if (!parentId) return [];
  return nodes
    .filter((n) => n.parentId === parentId)
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, 'es'));
}

export function findNodeByLabel(
  nodes: HierarchyNode[],
  level: 1 | 2 | 3,
  label: string | undefined,
  parentId?: string
): HierarchyNode | undefined {
  const target = normalizeLabelKey(label);
  if (!target) return undefined;
  return nodes.find(
    (n) =>
      n.level === level &&
      (parentId === undefined || n.parentId === parentId) &&
      normalizeLabelKey(n.label) === target
  );
}

export function getNivel2Options(
  nodes: HierarchyNode[],
  nivel1Label: string | undefined
): HierarchyNode[] {
  const n1 = findNodeByLabel(nodes, 1, nivel1Label);
  if (!n1) return [];
  return getChildNodes(nodes, n1.id);
}

export function getNivel3Options(
  nodes: HierarchyNode[],
  nivel1Label: string | undefined,
  nivel2Label: string | undefined
): HierarchyNode[] {
  const n1 = findNodeByLabel(nodes, 1, nivel1Label);
  if (!n1) return [];
  const n2 = findNodeByLabel(nodes, 2, nivel2Label, n1.id);
  if (!n2) return [];
  return getChildNodes(nodes, n2.id);
}

export function resolveModuleHierarchyPath(
  m: Pick<CostoModuloRecord, 'categoriaModulo' | 'nivel1' | 'nivel2' | 'nivel3'>,
  nodes: HierarchyNode[]
): {
  nivel1: string;
  nivel2?: string;
  nivel3?: string;
  categoriaBase: CategoriaModulo;
} {
  const rawN1 = m.nivel1?.trim();
  const n1Node = rawN1 ? findNodeByLabel(nodes, 1, rawN1) : undefined;
  const nivel1 = n1Node
    ? n1Node.label
    : rawN1 || defaultNivel1ForCategoria(m.categoriaModulo, nodes);

  const categoriaBase =
    n1Node?.categoriaBase ??
    inferCategoriaFromNivel1(nivel1, m.categoriaModulo || DEFAULT_CATEGORIA_MODULO);

  const rawN2 = m.nivel2?.trim();
  const n2Node =
    rawN2 && n1Node ? findNodeByLabel(nodes, 2, rawN2, n1Node.id) : undefined;
  const nivel2 = n2Node ? n2Node.label : rawN2 || undefined;

  const rawN3 = m.nivel3?.trim();
  const n3Node =
    rawN3 && n2Node ? findNodeByLabel(nodes, 3, rawN3, n2Node.id) : undefined;
  const nivel3 = n3Node ? n3Node.label : rawN3 || undefined;

  return {
    nivel1,
    ...(nivel2 ? { nivel2 } : {}),
    ...(nivel3 ? { nivel3 } : {}),
    categoriaBase,
  };
}

export function getNodeOrderIndex(
  nodes: HierarchyNode[],
  level: 1 | 2 | 3,
  label: string,
  parentLabel?: string
): number {
  if (level === 1) {
    const found = findNodeByLabel(nodes, 1, label);
    return found ? found.order : 10_000;
  }
  if (level === 2) {
    const n1 = parentLabel ? findNodeByLabel(nodes, 1, parentLabel) : undefined;
    const found = findNodeByLabel(nodes, 2, label, n1?.id);
    return found ? found.order : 10_000;
  }
  const found = findNodeByLabel(nodes, 3, label);
  return found ? found.order : 10_000;
}

export function moveHierarchyNode(
  nodes: HierarchyNode[],
  nodeId: string,
  direction: 'up' | 'down'
): HierarchyNode[] {
  const target = nodes.find((n) => n.id === nodeId);
  if (!target) return nodes;
  const siblings = nodes
    .filter((n) =>
      target.level === 1 ? n.level === 1 : n.parentId === target.parentId
    )
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, 'es'));

  const idx = siblings.findIndex((n) => n.id === nodeId);
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return nodes;

  const swapped = siblings.slice();
  const temp = swapped[idx];
  swapped[idx] = swapped[swapIdx];
  swapped[swapIdx] = temp;

  const newOrder = new Map<string, number>();
  swapped.forEach((n, i) => newOrder.set(n.id, i));

  return nodes.map((n) =>
    newOrder.has(n.id) ? { ...n, order: newOrder.get(n.id)! } : n
  );
}

export function addHierarchyNodeWithId(
  nodes: HierarchyNode[],
  params: {
    label: string;
    level: 1 | 2 | 3;
    parentId?: string;
    categoriaBase?: CategoriaModulo;
  }
): { nodes: HierarchyNode[]; createdId: string | null } {
  const cleanLabel = params.label.trim();
  if (!cleanLabel) return { nodes, createdId: null };
  const siblings = nodes.filter((n) =>
    params.level === 1 ? n.level === 1 : n.parentId === params.parentId
  );
  const slug = normalizeLabelKey(cleanLabel)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);
  const id = `n${params.level}-${slug || 'nodo'}-${Date.now().toString(36).slice(-4)}-${Math.random().toString(36).slice(2, 5)}`;
  const parentNode = params.parentId
    ? nodes.find((n) => n.id === params.parentId)
    : undefined;
  const categoriaBase =
    params.categoriaBase ??
    parentNode?.categoriaBase ??
    (params.level === 1 ? inferCategoriaFromNivel1(cleanLabel) : undefined);

  const nextNode: HierarchyNode = {
    id,
    label: cleanLabel,
    level: params.level,
    ...(params.level > 1 && params.parentId ? { parentId: params.parentId } : {}),
    order: siblings.length,
    ...(categoriaBase ? { categoriaBase } : {}),
  };

  return {
    nodes: normalizeSiblingOrders([...nodes, nextNode]),
    createdId: id,
  };
}

export function addHierarchyNode(
  nodes: HierarchyNode[],
  params: {
    label: string;
    level: 1 | 2 | 3;
    parentId?: string;
    categoriaBase?: CategoriaModulo;
  }
): HierarchyNode[] {
  return addHierarchyNodeWithId(nodes, params).nodes;
}

export function renameHierarchyNode(
  nodes: HierarchyNode[],
  nodeId: string,
  newLabel: string
): HierarchyNode[] {
  const clean = newLabel.trim();
  if (!clean) return nodes;
  return nodes.map((n) => (n.id === nodeId ? { ...n, label: clean } : n));
}

export function deleteHierarchyNode(
  nodes: HierarchyNode[],
  nodeId: string
): HierarchyNode[] {
  const toRemove = new Set<string>([nodeId]);
  let added = true;
  while (added) {
    added = false;
    nodes.forEach((n) => {
      if (n.parentId && toRemove.has(n.parentId) && !toRemove.has(n.id)) {
        toRemove.add(n.id);
        added = true;
      }
    });
  }
  return normalizeSiblingOrders(nodes.filter((n) => !toRemove.has(n.id)));
}

function makeUniqueCloneId(level: 1 | 2 | 3, label: string, salt: number): string {
  const slug = normalizeLabelKey(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 16);
  return `n${level}-${slug || 'copia'}-${Date.now().toString(36).slice(-4)}-${salt.toString(36)}`;
}

export function duplicateHierarchyNode(
  nodes: HierarchyNode[],
  nodeId: string,
  includeChildren: boolean
): { nodes: HierarchyNode[]; createdId: string | null } {
  const source = nodes.find((n) => n.id === nodeId);
  if (!source) return { nodes, createdId: null };

  const siblings = nodes
    .filter((n) =>
      source.level === 1 ? n.level === 1 : n.parentId === source.parentId
    )
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, 'es'));

  const sourceIdx = siblings.findIndex((n) => n.id === nodeId);
  const insertOrder = sourceIdx >= 0 ? sourceIdx + 1 : siblings.length;

  let salt = 1;
  const clones: HierarchyNode[] = [];
  const rootCloneId = makeUniqueCloneId(source.level, source.label, salt++);
  clones.push({
    ...source,
    id: rootCloneId,
    label: `${source.label} (copia)`,
    order: insertOrder,
  });

  if (includeChildren) {
    const cloneSubtree = (oldParentId: string, newParentId: string) => {
      const children = getChildNodes(nodes, oldParentId);
      children.forEach((child, idx) => {
        const newChildId = makeUniqueCloneId(child.level, child.label, salt++);
        clones.push({
          ...child,
          id: newChildId,
          parentId: newParentId,
          order: idx,
        });
        cloneSubtree(child.id, newChildId);
      });
    };
    cloneSubtree(source.id, rootCloneId);
  }

  // Shift siblings at or after insertOrder by +1 so the clone lands directly underneath
  const shiftIds = new Map<string, number>();
  siblings.forEach((sib, idx) => {
    shiftIds.set(sib.id, idx >= insertOrder ? idx + 1 : idx);
  });

  const updated = nodes.map((n) =>
    shiftIds.has(n.id) ? { ...n, order: shiftIds.get(n.id)! } : n
  );

  return {
    nodes: normalizeSiblingOrders([...updated, ...clones]),
    createdId: rootCloneId,
  };
}

export function getSubtreeHeight(
  nodes: HierarchyNode[],
  nodeId: string
): 0 | 1 | 2 {
  const children = nodes.filter((n) => n.parentId === nodeId);
  if (children.length === 0) return 0;
  let maxChild = 0;
  children.forEach((c) => {
    const h = getSubtreeHeight(nodes, c.id);
    if (h > maxChild) maxChild = h;
  });
  return Math.min(2, 1 + maxChild) as 0 | 1 | 2;
}

export function isDescendantNode(
  nodes: HierarchyNode[],
  ancestorId: string,
  possibleDescendantId: string
): boolean {
  if (ancestorId === possibleDescendantId) return true;
  let curr = nodes.find((n) => n.id === possibleDescendantId);
  let guard = 0;
  while (curr?.parentId && guard < 10) {
    if (curr.parentId === ancestorId) return true;
    curr = nodes.find((n) => n.id === curr?.parentId);
    guard += 1;
  }
  return false;
}

export function getRootCategoriaForParent(
  nodes: HierarchyNode[],
  parentId: string | undefined,
  fallbackLabel: string
): CategoriaModulo {
  if (!parentId) return inferCategoriaFromNivel1(fallbackLabel);
  let curr = nodes.find((n) => n.id === parentId);
  let guard = 0;
  while (curr?.parentId && guard < 10) {
    curr = nodes.find((n) => n.id === curr?.parentId);
    guard += 1;
  }
  return curr?.categoriaBase ?? inferCategoriaFromNivel1(curr?.label || fallbackLabel);
}

export function moveNodeInHierarchy(
  nodes: HierarchyNode[],
  params: {
    dragId: string;
    newParentId?: string;
    newLevel: 1 | 2 | 3;
    insertIndex: number;
  }
): HierarchyNode[] {
  const { dragId, newLevel, insertIndex } = params;
  const newParentId = newLevel === 1 ? undefined : params.newParentId;

  const dragNode = nodes.find((n) => n.id === dragId);
  if (!dragNode) return nodes;
  if (newLevel > 1 && !newParentId) return nodes;
  if (newParentId && isDescendantNode(nodes, dragId, newParentId)) return nodes;

  const subtreeHeight = getSubtreeHeight(nodes, dragId);
  if (newLevel + subtreeHeight > 3) return nodes;

  const levelDelta = newLevel - dragNode.level;

  // Collect all descendant IDs of dragId
  const descIds = new Set<string>();
  let added = true;
  while (added) {
    added = false;
    nodes.forEach((n) => {
      if (
        (n.parentId === dragId || (n.parentId && descIds.has(n.parentId))) &&
        !descIds.has(n.id)
      ) {
        descIds.add(n.id);
        added = true;
      }
    });
  }

  const nextCatBase = getRootCategoriaForParent(
    nodes,
    newParentId,
    dragNode.label
  );

  // Target siblings excluding dragged node itself
  const targetSiblings = nodes
    .filter(
      (n) =>
        n.id !== dragId &&
        (newLevel === 1 ? n.level === 1 : n.parentId === newParentId)
    )
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, 'es'));

  const clampedIdx = Math.max(0, Math.min(insertIndex, targetSiblings.length));
  const reorderedIds = [
    ...targetSiblings.slice(0, clampedIdx).map((n) => n.id),
    dragId,
    ...targetSiblings.slice(clampedIdx).map((n) => n.id),
  ];
  const orderOverride = new Map<string, number>();
  reorderedIds.forEach((id, idx) => orderOverride.set(id, idx));

  const updated = nodes.map((n) => {
    if (n.id === dragId) {
      const moved: HierarchyNode = {
        ...n,
        level: newLevel,
        order: orderOverride.get(n.id) ?? 0,
        categoriaBase: nextCatBase,
      };
      if (newParentId) moved.parentId = newParentId;
      else delete moved.parentId;
      return moved;
    }
    if (descIds.has(n.id)) {
      const shiftedLevel = Math.max(
        1,
        Math.min(3, n.level + levelDelta)
      ) as 1 | 2 | 3;
      return {
        ...n,
        level: shiftedLevel,
        categoriaBase: nextCatBase,
      };
    }
    if (orderOverride.has(n.id)) {
      return { ...n, order: orderOverride.get(n.id)! };
    }
    return n;
  });

  return normalizeSiblingOrders(updated);
}

export function loadLocalHierarchy(): ModulacionHierarchyConfig {
  try {
    const raw = localStorage.getItem(HIERARCHY_STORAGE_KEY);
    if (!raw) return getDefaultHierarchyConfig();
    const parsed = JSON.parse(raw) as Partial<ModulacionHierarchyConfig>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.nodes)) {
      return getDefaultHierarchyConfig();
    }
    return {
      version: Number(parsed.version) || 1,
      updatedAt:
        typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim()
          ? parsed.updatedAt
          : new Date(0).toISOString(),
      nodes: sanitizeHierarchyNodes(parsed.nodes),
    };
  } catch {
    return getDefaultHierarchyConfig();
  }
}

export function saveLocalHierarchy(config: ModulacionHierarchyConfig): void {
  try {
    localStorage.setItem(HIERARCHY_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota issues
  }
}

export function isHierarchyConfigRawRow(raw: Record<string, unknown>): boolean {
  const candidates = [
    raw.idModulo,
    raw.Id_Modulo,
    raw.ID_Modulo,
    raw.id_modulo,
    raw.codigo,
    raw.Codigo,
    raw.CODIGO,
  ];
  return candidates.some(
    (v) => typeof v === 'string' && v.trim() === HIERARCHY_CONFIG_ID
  );
}

export function extractHierarchyConfigFromRawRow(
  raw: Record<string, unknown>
): ModulacionHierarchyConfig | null {
  try {
    const moduloJsonRaw =
      raw.Modulo_JSON ?? raw.moduloJson ?? raw.modulo_json ?? raw.modulo;
    const parseObj = (val: unknown): Record<string, unknown> | null => {
      if (!val) return null;
      if (typeof val === 'object' && !Array.isArray(val)) {
        return val as Record<string, unknown>;
      }
      if (typeof val === 'string' && val.trim()) {
        const parsed = JSON.parse(val) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      }
      return null;
    };

    const moduloObj = parseObj(moduloJsonRaw);
    const directConfig = parseObj(
      moduloObj?.hierarchyConfig ?? raw.hierarchyConfig
    );
    if (directConfig && Array.isArray(directConfig.nodes)) {
      return {
        version: Number(directConfig.version) || 1,
        updatedAt:
          typeof directConfig.updatedAt === 'string'
            ? directConfig.updatedAt
            : new Date().toISOString(),
        nodes: sanitizeHierarchyNodes(directConfig.nodes),
      };
    }

    // Fallback: persisted verbatim inside Componentes_JSON
    const compsRaw =
      raw.Componentes_JSON ??
      raw.componentesJson ??
      raw.componentes_json ??
      raw.componentes ??
      moduloObj?.componentes;
    const compsArr =
      typeof compsRaw === 'string' && compsRaw.trim()
        ? (JSON.parse(compsRaw) as unknown)
        : compsRaw;
    if (Array.isArray(compsArr) && compsArr.length > 0) {
      const first = compsArr[0] as Record<string, unknown>;
      if (first && typeof first.descripcion === 'string') {
        const cfgObj = parseObj(first.descripcion);
        if (cfgObj && Array.isArray(cfgObj.nodes)) {
          return {
            version: Number(cfgObj.version) || 1,
            updatedAt:
              typeof cfgObj.updatedAt === 'string'
                ? cfgObj.updatedAt
                : new Date().toISOString(),
            nodes: sanitizeHierarchyNodes(cfgObj.nodes),
          };
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function createHierarchyConfigRecord(
  config: ModulacionHierarchyConfig,
  targetLinea?: string
): CostoModuloRecord {
  const linea = targetLinea?.trim() || DEFAULT_LINEA_MODULACION;
  const serialized = JSON.stringify({
    version: config.version || 1,
    updatedAt: config.updatedAt || new Date().toISOString(),
    nodes: normalizeSiblingOrders(config.nodes),
  });
  return {
    idModulo: HIERARCHY_CONFIG_ID,
    linea,
    categoriaModulo: 'Otros',
    codigo: HIERARCHY_CONFIG_CODIGO,
    descripcion: '__OLMO_HIERARCHY_CONFIG__',
    vigencia: getDefaultVigencia(),
    factor: DEFAULT_FACTOR_MODULACION,
    importeNeto: 0,
    precioVenta: 0,
    pesoTotalKg: 0,
    volumenTotalM3: 0,
    bultosTotal: 0,
    componentes: [
      {
        id: HIERARCHY_CONFIG_ID,
        codigo: '__CFG__',
        descripcion: serialized,
        cantidad: 1,
        pesoKg: 0,
        volumenM3: 0,
        bultos: 0,
      },
    ],
    fechaCreacion: config.updatedAt || new Date().toISOString(),
  };
}
