import {
  ArrowLeft,
  BarChart2,
  BarChart3,
  ChevronDown,
  FilePlus2,
  Filter,
  FolderKanban,
  PieChart as PieChartIcon,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getProformaTypeMeta, PROFORMA_TYPE_OPTIONS } from '../data/defaults';
import {
  DocumentTranslationOptions,
  LogoAsset,
  ProformaFollowUpData,
  ProformaPipelineStage,
  ProformaType,
  SavedProformaRecord,
  SeguimientoFocusTarget,
  ThemeMode,
} from '../types/proforma';
import { DrivePdfCatalogResult } from '../utils/cloudSync';
import {
  computeProformaTotals,
  formatMoney,
  getCurrencyCode,
} from '../utils/formatters';
import { mergeProformaHistoryRecords } from './HistoryView';
import {
  getProformaFollowUpData,
  PIPELINE_STAGES,
} from './SeguimientoTable';
import { StatsCommercialTable } from './StatsCommercialTable';

type CurrencyCode = 'USD' | 'CRC';
type CurrencyFilterValue = 'ALL' | CurrencyCode;
type SalesMetricKey = 'won' | 'lost' | 'quoted';
type SalesChartMode = 'vertical' | 'horizontal' | 'pie';

interface DashboardViewProps {
  records: SavedProformaRecord[];
  remoteRecords: SavedProformaRecord[];
  themeMode: ThemeMode;
  mainLogo?: LogoAsset;
  translationOptions?: DocumentTranslationOptions;
  hasAppsScriptUrl: boolean;
  isSyncingSheet: boolean;
  savingFollowUpKey: string | null;
  onSyncFromSheet: () => void;
  onGoToIntegration: () => void;
  onUpdateFollowUp: (
    record: SavedProformaRecord,
    nextFollowUp: ProformaFollowUpData
  ) => Promise<void>;
  onUpdateFollowUpBatch?: (
    updates: Array<{
      record: SavedProformaRecord;
      nextFollowUp: ProformaFollowUpData;
    }>,
    toastMessage?: string
  ) => Promise<void>;
  onFetchDrivePdfs?: () => Promise<DrivePdfCatalogResult>;
  driveCatalog?: DrivePdfCatalogResult | null;
  isLoadingDriveCatalog?: boolean;
  driveCatalogError?: string | null;
  onRefreshDriveCatalog?: (forceRefresh?: boolean) => void;
  onLoadDriveSubfolder?: (
    folderId: string,
    tipo: 'proformas' | 'operativos',
    folderName?: string
  ) => Promise<void>;
  seguimientoFocusTarget?: SeguimientoFocusTarget | null;
  onConsumeSeguimientoFocus?: () => void;
  onOpenRecord?: (record: SavedProformaRecord) => void;
  onGoToHistory: () => void;
  hasActiveProforma?: boolean;
  onGoToEditor: () => void;
  onBackToHub?: () => void;
}

const MONTH_NAMES_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

const TYPE_CHART_COLORS: Record<ProformaType, string> = {
  mobiliario: '#8C5A32',
  puertas: '#2E6F5E',
  griferia: '#3B6E8C',
  cielos_pisos: '#A67C52',
  accesorios_otros: '#5C6B73',
};

const METRIC_META: Record<
  SalesMetricKey,
  {
    key: SalesMetricKey;
    label: string;
    shortLabel: string;
    color: string;
    grayscaleColor: string;
  }
> = {
  won: {
    key: 'won',
    label: 'Ventas ganadas',
    shortLabel: 'Ganadas',
    color: '#1F7A5A',
    grayscaleColor: '#27272A',
  },
  lost: {
    key: 'lost',
    label: 'Ventas perdidas',
    shortLabel: 'Perdidas',
    color: '#B4433C',
    grayscaleColor: '#71717A',
  },
  quoted: {
    key: 'quoted',
    label: 'Total cotizado',
    shortLabel: 'Cotizado',
    color: '#8C5A32',
    grayscaleColor: '#52525B',
  },
};

const METRIC_ORDER: SalesMetricKey[] = ['won', 'lost', 'quoted'];

function normalizeFilterText(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function extractIsoDateKey(rawDate: string, fallbackIso: string): string {
  const candidates = [String(rawDate ?? '').trim(), String(fallbackIso ?? '').trim()];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const isoPrefix = candidate.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoPrefix) {
      return isoPrefix[1];
    }
    const dmy = candidate.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    if (dmy) {
      const day = dmy[1].padStart(2, '0');
      const month = dmy[2].padStart(2, '0');
      const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
      return `${year}-${month}-${day}`;
    }
    const parsed = new Date(candidate);
    if (!Number.isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const d = String(parsed.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }
  return '';
}

function parseYearMonthKey(rawDate: string, fallbackIso: string): string {
  const candidates = [String(rawDate ?? '').trim(), String(fallbackIso ?? '').trim()];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const isoPrefix = candidate.match(/^(\d{4})-(\d{2})/);
    if (isoPrefix) {
      return `${isoPrefix[1]}-${isoPrefix[2]}`;
    }
    const dmy = candidate.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    if (dmy) {
      const month = dmy[2].padStart(2, '0');
      const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
      return `${year}-${month}`;
    }
    const parsed = new Date(candidate);
    if (!Number.isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      return `${y}-${m}`;
    }
  }
  return 'Sin fecha';
}

function formatMonthLabel(ym: string): string {
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym;
  const year = m[1];
  const monthIdx = Number(m[2]) - 1;
  const monthShort = MONTH_NAMES_SHORT_ES[monthIdx] ?? m[2];
  return `${monthShort} ${year}`;
}

export function DashboardView({
  records,
  remoteRecords,
  themeMode,
  mainLogo: _mainLogo,
  translationOptions: _translationOptions,
  hasAppsScriptUrl,
  isSyncingSheet,
  savingFollowUpKey,
  onSyncFromSheet,
  onGoToIntegration,
  onUpdateFollowUp,
  onUpdateFollowUpBatch: _onUpdateFollowUpBatch,
  onFetchDrivePdfs: _onFetchDrivePdfs,
  driveCatalog: _driveCatalog,
  isLoadingDriveCatalog: _isLoadingDriveCatalog,
  driveCatalogError: _driveCatalogError,
  onRefreshDriveCatalog: _onRefreshDriveCatalog,
  onLoadDriveSubfolder: _onLoadDriveSubfolder,
  seguimientoFocusTarget: _seguimientoFocusTarget,
  onConsumeSeguimientoFocus: _onConsumeSeguimientoFocus,
  onGoToHistory,
  hasActiveProforma = false,
  onGoToEditor,
  onBackToHub,
}: DashboardViewProps) {
  const cardSurface =
    'rounded-xl border border-[#E3E1DA] bg-white shadow-[0_1px_3px_rgba(24,24,27,0.04)] dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-none';
  const controlInputClass =
    'w-full rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none focus:ring-2 focus:ring-[#8C5A32]/15 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-amber-500';

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedMonth, setSelectedMonth] = useState('');
  const [selectedClients, setSelectedClients] = useState<string[]>([]);
  const [isClientMenuOpen, setIsClientMenuOpen] = useState(false);
  const [clientMenuSearch, setClientMenuSearch] = useState('');
  const clientMenuRef = useRef<HTMLDivElement | null>(null);
  const [selectedProject, setSelectedProject] = useState('');
  const [selectedType, setSelectedType] = useState<'' | ProformaType>('');
  const [selectedStage, setSelectedStage] = useState<'' | ProformaPipelineStage>('');
  const [currencyFilter, setCurrencyFilter] =
    useState<CurrencyFilterValue>('ALL');
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>('USD');

  const [activeMetrics, setActiveMetrics] = useState<SalesMetricKey[]>([
    'won',
    'lost',
    'quoted',
  ]);
  const [chartMode, setChartMode] = useState<SalesChartMode>('vertical');

  useEffect(() => {
    if (!isClientMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        clientMenuRef.current &&
        !clientMenuRef.current.contains(event.target as Node)
      ) {
        setIsClientMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isClientMenuOpen]);

  const combined = useMemo(
    () => mergeProformaHistoryRecords(records, remoteRecords),
    [records, remoteRecords]
  );

  // Excluir versiones marcadas como NO definitivas de todos los totales y gráficos
  const { definitiveRecords, excludedNonDefinitiveCount } = useMemo(() => {
    const definitive: SavedProformaRecord[] = [];
    let excluded = 0;
    for (const rec of combined) {
      if (rec.data.seguimiento?.isDefinitive === false) {
        excluded += 1;
      } else {
        definitive.push(rec);
      }
    }
    return {
      definitiveRecords: definitive,
      excludedNonDefinitiveCount: excluded,
    };
  }, [combined]);

  const enriched = useMemo(() => {
    return definitiveRecords.map((rec) => {
      const totals = computeProformaTotals(rec.data);
      const totalValue = totals.total > 0 ? totals.total : rec.total;
      const rawCode = getCurrencyCode(rec.data.clientProject.moneda);
      const currency: CurrencyCode = rawCode === 'CRC' ? 'CRC' : 'USD';
      const type: ProformaType = rec.data.proformaType ?? 'mobiliario';
      const follow = getProformaFollowUpData(rec);
      const monthKey = parseYearMonthKey(
        rec.data.clientProject.fecha,
        rec.savedAt
      );
      const isoDate = extractIsoDateKey(
        rec.data.clientProject.fecha,
        rec.savedAt
      );
      const clientLabel = rec.data.clientProject.cliente.trim();
      const projectLabel = rec.data.clientProject.proyecto.trim();
      return {
        record: rec,
        totalValue,
        currency,
        type,
        stage: follow.stage,
        monthKey,
        isoDate,
        clientLabel,
        normalizedClient: normalizeFilterText(clientLabel),
        projectLabel,
        normalizedProject: normalizeFilterText(projectLabel),
      };
    });
  }, [definitiveRecords]);

  const availableCurrencies = useMemo<CurrencyCode[]>(() => {
    const counts: Record<CurrencyCode, number> = { USD: 0, CRC: 0 };
    enriched.forEach((e) => {
      counts[e.currency] += 1;
    });
    const list: CurrencyCode[] = [];
    if (counts.USD > 0) list.push('USD');
    if (counts.CRC > 0) list.push('CRC');
    return list.length > 0 ? list : ['USD'];
  }, [enriched]);

  const uniqueMonths = useMemo<Array<{ value: string; label: string }>>(() => {
    const set = new Set<string>();
    enriched.forEach((e) => {
      if (e.monthKey && e.monthKey !== 'Sin fecha') {
        set.add(e.monthKey);
      }
    });
    return Array.from(set)
      .sort((a, b) => b.localeCompare(a))
      .map((ym) => ({ value: ym, label: formatMonthLabel(ym) }));
  }, [enriched]);

  const uniqueClients = useMemo<Array<{ value: string; label: string }>>(() => {
    const map = new Map<string, string>();
    enriched.forEach((e) => {
      if (e.normalizedClient && e.clientLabel && !map.has(e.normalizedClient)) {
        map.set(e.normalizedClient, e.clientLabel);
      }
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es'));
  }, [enriched]);

  const filteredMenuClients = useMemo(() => {
    const q = normalizeFilterText(clientMenuSearch);
    if (!q) return uniqueClients;
    return uniqueClients.filter((c) => normalizeFilterText(c.label).includes(q));
  }, [uniqueClients, clientMenuSearch]);

  const uniqueProjects = useMemo<Array<{ value: string; label: string }>>(() => {
    const map = new Map<string, string>();
    enriched.forEach((e) => {
      if (
        e.normalizedProject &&
        e.projectLabel &&
        !map.has(e.normalizedProject)
      ) {
        map.set(e.normalizedProject, e.projectLabel);
      }
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es'));
  }, [enriched]);

  const hasActiveFilters = Boolean(
    dateFrom ||
      dateTo ||
      selectedMonth ||
      selectedClients.length > 0 ||
      selectedProject ||
      selectedType ||
      selectedStage ||
      currencyFilter !== 'ALL'
  );

  const handleClearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setSelectedMonth('');
    setSelectedClients([]);
    setClientMenuSearch('');
    setSelectedProject('');
    setSelectedType('');
    setSelectedStage('');
    setCurrencyFilter('ALL');
  };

  const toggleClientSelection = (clientKey: string) => {
    setSelectedClients((prev) =>
      prev.includes(clientKey)
        ? prev.filter((item) => item !== clientKey)
        : [...prev, clientKey]
    );
  };

  const toggleMetricSelection = (metric: SalesMetricKey) => {
    setActiveMetrics((prev) => {
      if (prev.includes(metric)) {
        if (prev.length === 1) return prev;
        return prev.filter((m) => m !== metric);
      }
      return METRIC_ORDER.filter((m) => m === metric || prev.includes(m));
    });
  };

  const filteredEntries = useMemo(() => {
    return enriched.filter((entry) => {
      if (selectedMonth && entry.monthKey !== selectedMonth) {
        return false;
      }
      if (dateFrom && (!entry.isoDate || entry.isoDate < dateFrom)) {
        return false;
      }
      if (dateTo && (!entry.isoDate || entry.isoDate > dateTo)) {
        return false;
      }
      if (
        selectedClients.length > 0 &&
        !selectedClients.includes(entry.normalizedClient)
      ) {
        return false;
      }
      if (selectedProject && entry.normalizedProject !== selectedProject) {
        return false;
      }
      if (selectedType && entry.type !== selectedType) {
        return false;
      }
      if (selectedStage && entry.stage !== selectedStage) {
        return false;
      }
      if (currencyFilter !== 'ALL' && entry.currency !== currencyFilter) {
        return false;
      }
      return true;
    });
  }, [
    enriched,
    selectedMonth,
    dateFrom,
    dateTo,
    selectedClients,
    selectedProject,
    selectedType,
    selectedStage,
    currencyFilter,
  ]);

  const filteredCurrencies = useMemo<CurrencyCode[]>(() => {
    const counts: Record<CurrencyCode, number> = { USD: 0, CRC: 0 };
    filteredEntries.forEach((e) => {
      counts[e.currency] += 1;
    });
    const list: CurrencyCode[] = [];
    if (counts.USD > 0) list.push('USD');
    if (counts.CRC > 0) list.push('CRC');
    return list.length > 0 ? list : availableCurrencies;
  }, [filteredEntries, availableCurrencies]);

  const activeCurrency: CurrencyCode =
    currencyFilter !== 'ALL'
      ? currencyFilter
      : filteredCurrencies.includes(selectedCurrency)
        ? selectedCurrency
        : filteredCurrencies[0];

  const currencyEntries = useMemo(
    () => filteredEntries.filter((e) => e.currency === activeCurrency),
    [filteredEntries, activeCurrency]
  );

  const monthlySalesData = useMemo(() => {
    const byMonth = new Map<
      string,
      {
        monthKey: string;
        label: string;
        won: number;
        wonCount: number;
        lost: number;
        lostCount: number;
        quoted: number;
        quotedCount: number;
      }
    >();

    currencyEntries.forEach((entry) => {
      let bucket = byMonth.get(entry.monthKey);
      if (!bucket) {
        bucket = {
          monthKey: entry.monthKey,
          label: formatMonthLabel(entry.monthKey),
          won: 0,
          wonCount: 0,
          lost: 0,
          lostCount: 0,
          quoted: 0,
          quotedCount: 0,
        };
        byMonth.set(entry.monthKey, bucket);
      }

      bucket.quoted += entry.totalValue;
      bucket.quotedCount += 1;

      if (entry.stage === 'Ganada') {
        bucket.won += entry.totalValue;
        bucket.wonCount += 1;
      } else if (
        entry.stage === 'Cerrada' ||
        entry.stage === 'Version descartada'
      ) {
        bucket.lost += entry.totalValue;
        bucket.lostCount += 1;
      }
    });

    return Array.from(byMonth.values())
      .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
      .map((item) => ({
        ...item,
        won: Number(item.won.toFixed(2)),
        lost: Number(item.lost.toFixed(2)),
        quoted: Number(item.quoted.toFixed(2)),
      }));
  }, [currencyEntries]);

  const kpis = useMemo(() => {
    let quotedTotal = 0;
    let wonTotal = 0;
    let wonCount = 0;
    let lostTotal = 0;
    let lostCount = 0;

    currencyEntries.forEach((entry) => {
      quotedTotal += entry.totalValue;
      if (entry.stage === 'Ganada') {
        wonTotal += entry.totalValue;
        wonCount += 1;
      } else if (
        entry.stage === 'Cerrada' ||
        entry.stage === 'Version descartada'
      ) {
        lostTotal += entry.totalValue;
        lostCount += 1;
      }
    });

    const avgTicket =
      currencyEntries.length > 0 ? quotedTotal / currencyEntries.length : 0;

    return {
      totalQuotes: filteredEntries.length,
      currencyQuotes: currencyEntries.length,
      quotedTotal,
      wonTotal,
      wonCount,
      lostTotal,
      lostCount,
      avgTicket,
    };
  }, [filteredEntries.length, currencyEntries]);

  const isDark = themeMode === 'dark';
  const isGrayscale = themeMode === 'grayscale';
  const axisTickColor = isDark ? '#A1A1AA' : '#52525B';
  const gridStroke = isDark ? '#27272A' : '#ECEAE3';

  const getMetricColor = (metric: SalesMetricKey) =>
    isGrayscale ? METRIC_META[metric].grayscaleColor : METRIC_META[metric].color;

  const pieDistributionData = useMemo(() => {
    if (activeMetrics.length > 1) {
      return activeMetrics
        .map((m) => {
          const val =
            m === 'won'
              ? kpis.wonTotal
              : m === 'lost'
                ? kpis.lostTotal
                : kpis.quotedTotal;
          const cnt =
            m === 'won'
              ? kpis.wonCount
              : m === 'lost'
                ? kpis.lostCount
                : kpis.currencyQuotes;
          return {
            name: METRIC_META[m].label,
            value: Number(val.toFixed(2)),
            count: cnt,
            color: getMetricColor(m),
          };
        })
        .filter((d) => d.value > 0);
    }

    const singleMetric = activeMetrics[0] ?? 'quoted';
    const byType = new Map<
      ProformaType,
      { name: string; value: number; count: number; color: string }
    >();
    PROFORMA_TYPE_OPTIONS.forEach((opt) => {
      byType.set(opt.value, {
        name: opt.label,
        value: 0,
        count: 0,
        color: isGrayscale ? '#52525B' : TYPE_CHART_COLORS[opt.value],
      });
    });

    currencyEntries.forEach((entry) => {
      const matches =
        singleMetric === 'quoted' ||
        (singleMetric === 'won' && entry.stage === 'Ganada') ||
        (singleMetric === 'lost' &&
          (entry.stage === 'Cerrada' || entry.stage === 'Version descartada'));
      if (!matches) return;
      const bucket = byType.get(entry.type);
      if (bucket) {
        bucket.value += entry.totalValue;
        bucket.count += 1;
      }
    });

    return Array.from(byType.values())
      .filter((d) => d.value > 0)
      .map((d) => ({ ...d, value: Number(d.value.toFixed(2)) }));
  }, [activeMetrics, kpis, currencyEntries, isGrayscale]);

  const typeFrequencyData = useMemo(() => {
    const counts = new Map<
      ProformaType,
      { type: ProformaType; label: string; count: number; totalAmount: number }
    >();
    PROFORMA_TYPE_OPTIONS.forEach((opt) => {
      counts.set(opt.value, {
        type: opt.value,
        label: opt.label,
        count: 0,
        totalAmount: 0,
      });
    });

    filteredEntries.forEach((entry) => {
      const bucket = counts.get(entry.type);
      if (bucket) {
        bucket.count += 1;
        if (entry.currency === activeCurrency) {
          bucket.totalAmount += entry.totalValue;
        }
      }
    });

    return Array.from(counts.values());
  }, [filteredEntries, activeCurrency]);

  const dynamicChartTitle = useMemo(() => {
    const metricLabel =
      activeMetrics.length === 3
        ? 'Ganadas, Perdidas y Total Cotizado'
        : activeMetrics.map((m) => METRIC_META[m].label).join(' + ');

    const filterParts: string[] = [];
    if (selectedClients.length === 1) {
      const label = uniqueClients.find((c) => c.value === selectedClients[0])?.label;
      if (label) filterParts.push(label);
    } else if (selectedClients.length > 1) {
      filterParts.push(`${selectedClients.length} clientes`);
    }
    if (selectedProject) {
      const label = uniqueProjects.find((p) => p.value === selectedProject)?.label;
      if (label) filterParts.push(`Proyecto: ${label}`);
    }
    if (selectedType) {
      filterParts.push(getProformaTypeMeta(selectedType).label);
    }
    if (selectedStage) {
      filterParts.push(selectedStage);
    }
    if (selectedMonth) {
      filterParts.push(formatMonthLabel(selectedMonth));
    } else if (dateFrom || dateTo) {
      filterParts.push(
        `${dateFrom || 'Inicio'} a ${dateTo || 'Hoy'}`
      );
    }

    const filterSuffix =
      filterParts.length > 0 ? ` — ${filterParts.join(' · ')}` : ' Mensuales';

    return `${metricLabel}${filterSuffix} (${activeCurrency})`;
  }, [
    activeMetrics,
    selectedClients,
    uniqueClients,
    selectedProject,
    uniqueProjects,
    selectedType,
    selectedStage,
    selectedMonth,
    dateFrom,
    dateTo,
    activeCurrency,
  ]);

  const selectedClientsSummaryLabel = useMemo(() => {
    if (selectedClients.length === 0) {
      return `Todos (${uniqueClients.length})`;
    }
    if (selectedClients.length === 1) {
      return (
        uniqueClients.find((c) => c.value === selectedClients[0])?.label ??
        '1 seleccionado'
      );
    }
    return `${selectedClients.length} seleccionados`;
  }, [selectedClients, uniqueClients]);

  const axisMoneyFormatter = (val: number) =>
    val >= 1000
      ? `${activeCurrency === 'CRC' ? '₡' : '$'}${(val / 1000).toFixed(0)}k`
      : `${activeCurrency === 'CRC' ? '₡' : '$'}${val}`;

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          {onBackToHub && (
            <button
              type="button"
              onClick={onBackToHub}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Volver a Inicio</span>
            </button>
          )}
          <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Estadísticas y Control de Proformas
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Indicadores comerciales, tablero Kanban del embudo de proformas, versiones definitivas y filtros combinados.
          </p>
        </div>

        {currencyFilter === 'ALL' && filteredCurrencies.length > 1 && (
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Cambiar moneda de métricas de ventas"
              className="inline-flex items-center rounded-md border border-[#DCDAD3] bg-[#FAF9F6] p-0.5 dark:border-zinc-700 dark:bg-zinc-800"
            >
              {filteredCurrencies.map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => setSelectedCurrency(cur)}
                  className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    activeCurrency === cur
                      ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-700 dark:text-zinc-100'
                      : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  {cur === 'CRC' ? 'Colones (₡)' : 'Dólares ($)'}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {enriched.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#DCDAD3] bg-white px-6 py-14 text-center dark:border-zinc-700 dark:bg-zinc-900">
          <BarChart3
            className="mx-auto h-8 w-8 text-[#8C5A32] dark:text-[#C68B59]"
            aria-hidden="true"
          />
          <p className="mt-3 font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {excludedNonDefinitiveCount > 0
              ? 'Todas las proformas cargadas están marcadas como No definitivas'
              : 'Sin datos en el historial para graficar'}
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
            {excludedNonDefinitiveCount > 0
              ? 'Activa «Versión definitiva» en la tabla inferior para incluir las cotizaciones válidas en los totales.'
              : 'Guarda cotizaciones o sincroniza desde la hoja PROFORMAS para visualizar métricas y seguimiento.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onGoToHistory}
              className="rounded-md border border-[#DCDAD3] bg-white px-4 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
            >
              Ir a PROFORMAS
            </button>
            {hasActiveProforma && (
              <button
                type="button"
                onClick={onGoToEditor}
                className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 cursor-pointer"
              >
                <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ir al Editor</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Filtros interactivos combinables */}
          <section
            aria-label="Filtros de Seguimiento"
            className={`p-4 ${cardSurface}`}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                <Filter
                  className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#C68B59]"
                  aria-hidden="true"
                />
                <span>Filtros</span>
                <span className="font-mono text-[11px] font-normal text-zinc-500 tabular-nums dark:text-zinc-400">
                  · Mostrando {filteredEntries.length} de {enriched.length} definitiva(s)
                  {excludedNonDefinitiveCount > 0
                    ? ` (${excludedNonDefinitiveCount} no definitiva${excludedNonDefinitiveCount === 1 ? '' : 's'} excluida${excludedNonDefinitiveCount === 1 ? '' : 's'})`
                    : ''}
                </span>
              </div>

              <button
                type="button"
                onClick={handleClearFilters}
                disabled={!hasActiveFilters}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Limpiar filtros</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
              {/* Rango de fechas */}
              <div className="grid grid-cols-2 gap-2 sm:col-span-2 lg:col-span-3">
                <div>
                  <label
                    htmlFor="dashboard-date-from"
                    className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400"
                  >
                    Fecha desde
                  </label>
                  <input
                    id="dashboard-date-from"
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className={controlInputClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="dashboard-date-to"
                    className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400"
                  >
                    Fecha hasta
                  </label>
                  <input
                    id="dashboard-date-to"
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className={controlInputClass}
                  />
                </div>
              </div>

              {/* Mes */}
              <div className="lg:col-span-1">
                <label
                  htmlFor="dashboard-month-filter"
                  className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400"
                >
                  Mes
                </label>
                <select
                  id="dashboard-month-filter"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className={controlInputClass}
                >
                  <option value="">Todos ({uniqueMonths.length})</option>
                  {uniqueMonths.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Clientes (Multi-selección) */}
              <div ref={clientMenuRef} className="relative lg:col-span-2">
                <span className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                  Clientes (multi)
                </span>
                <button
                  type="button"
                  onClick={() => setIsClientMenuOpen((prev) => !prev)}
                  aria-expanded={isClientMenuOpen}
                  className={`${controlInputClass} flex items-center justify-between gap-1 text-left cursor-pointer`}
                >
                  <span className="truncate">{selectedClientsSummaryLabel}</span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-65" />
                </button>

                {isClientMenuOpen && (
                  <div className="absolute left-0 top-full z-[85] mt-1 w-64 rounded-lg border border-[#DCDAD3] bg-white p-2 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={clientMenuSearch}
                        onChange={(e) => setClientMenuSearch(e.target.value)}
                        placeholder="Filtrar cliente..."
                        className="w-full rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                      {selectedClients.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedClients([])}
                          className="shrink-0 text-[11px] font-semibold text-[#8C5A32] hover:underline dark:text-[#D59B69] cursor-pointer"
                        >
                          Todos
                        </button>
                      )}
                    </div>
                    <div className="max-h-52 overflow-y-auto space-y-0.5 pr-1">
                      {filteredMenuClients.length === 0 ? (
                        <p className="py-2 text-center text-[11px] text-zinc-400">
                          Sin coincidencias
                        </p>
                      ) : (
                        filteredMenuClients.map((c) => {
                          const checked = selectedClients.includes(c.value);
                          return (
                            <label
                              key={c.value}
                              className="flex items-center gap-2 rounded px-2 py-1 text-xs text-zinc-800 hover:bg-[#FAF9F6] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleClientSelection(c.value)}
                                className="h-3.5 w-3.5 rounded border-zinc-300 text-[#8C5A32] focus:ring-[#8C5A32]"
                              />
                              <span className="truncate">{c.label}</span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Proyecto */}
              <div className="lg:col-span-2">
                <label
                  htmlFor="dashboard-project-filter"
                  className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400"
                >
                  Proyecto
                </label>
                <select
                  id="dashboard-project-filter"
                  value={selectedProject}
                  onChange={(e) => setSelectedProject(e.target.value)}
                  className={controlInputClass}
                >
                  <option value="">Todos ({uniqueProjects.length})</option>
                  {uniqueProjects.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Tipo de Cotización */}
              <div className="lg:col-span-2">
                <label
                  htmlFor="dashboard-type-filter"
                  className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400"
                >
                  Tipo de Cotización
                </label>
                <select
                  id="dashboard-type-filter"
                  value={selectedType}
                  onChange={(e) =>
                    setSelectedType(e.target.value as '' | ProformaType)
                  }
                  className={controlInputClass}
                >
                  <option value="">Todos los tipos</option>
                  {PROFORMA_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Estado comercial */}
              <div
                className={
                  availableCurrencies.length > 1
                    ? 'lg:col-span-1'
                    : 'lg:col-span-2'
                }
              >
                <label
                  htmlFor="dashboard-stage-filter"
                  className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400"
                >
                  Estado
                </label>
                <select
                  id="dashboard-stage-filter"
                  value={selectedStage}
                  onChange={(e) =>
                    setSelectedStage(e.target.value as '' | ProformaPipelineStage)
                  }
                  className={controlInputClass}
                >
                  <option value="">Todos</option>
                  {PIPELINE_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              {/* Moneda (si aplica) */}
              {availableCurrencies.length > 1 && (
                <div className="lg:col-span-1">
                  <label
                    htmlFor="dashboard-currency-filter"
                    className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400"
                  >
                    Moneda
                  </label>
                  <select
                    id="dashboard-currency-filter"
                    value={currencyFilter}
                    onChange={(e) =>
                      setCurrencyFilter(e.target.value as CurrencyFilterValue)
                    }
                    className={controlInputClass}
                  >
                    <option value="ALL">Todas</option>
                    {availableCurrencies.map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </section>

          {filteredEntries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#DCDAD3] bg-white px-6 py-12 text-center dark:border-zinc-700 dark:bg-zinc-900">
              <Filter
                className="mx-auto h-7 w-7 text-[#8C5A32] dark:text-[#C68B59]"
                aria-hidden="true"
              />
              <p className="mt-3 font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
                No hay registros para el filtro seleccionado
              </p>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
                Ninguna cotización definitiva coincide con la combinación actual de
                fecha, mes, cliente, proyecto, tipo, estado o moneda.
              </p>
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Limpiar filtros</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* KPIs resumen de versiones definitivas */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className={`p-4 ${cardSurface}`}>
                  <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Proformas Definitivas {hasActiveFilters ? '(Filtradas)' : ''}
                  </span>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-zinc-900 tabular-nums dark:text-zinc-100">
                    {kpis.totalQuotes}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {kpis.currencyQuotes} en {activeCurrency} · Prom.{' '}
                    {formatMoney(kpis.avgTicket, activeCurrency)}
                  </p>
                </div>

                <div className={`p-4 ${cardSurface}`}>
                  <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Total Cotizado ({activeCurrency})
                  </span>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-[#8C5A32] tabular-nums dark:text-[#D59B69]">
                    {formatMoney(kpis.quotedTotal, activeCurrency)}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {kpis.currencyQuotes} cotización(es) definitiva(s)
                  </p>
                </div>

                <div className={`p-4 ${cardSurface}`}>
                  <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Ventas Ganadas ({activeCurrency})
                  </span>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                    {formatMoney(kpis.wonTotal, activeCurrency)}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {kpis.wonCount} ganada(s)
                    {kpis.quotedTotal > 0
                      ? ` · ${((kpis.wonTotal / kpis.quotedTotal) * 100).toFixed(1)}% del cotizado`
                      : ''}
                  </p>
                </div>

                <div className={`p-4 ${cardSurface}`}>
                  <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Ventas Perdidas ({activeCurrency})
                  </span>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-rose-700 tabular-nums dark:text-rose-400">
                    {formatMoney(kpis.lostTotal, activeCurrency)}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {kpis.lostCount} cerrada(s) / descartada(s)
                  </p>
                </div>
              </div>

              {/* Gráficos Recharts */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* (a) Gráfico configurable de métricas */}
                <section
                  aria-label={dynamicChartTitle}
                  className={`p-5 lg:col-span-7 ${cardSurface}`}
                >
                  <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <TrendingUp
                        className="h-4 w-4 shrink-0 text-[#8C5A32] dark:text-[#C68B59]"
                        aria-hidden="true"
                      />
                      <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {dynamicChartTitle}
                      </h2>
                    </div>
                    <span className="font-mono text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
                      {monthlySalesData.length} mes(es)
                    </span>
                  </div>

                  {/* Controles de series combinables y tipo de gráfico */}
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#F0EFEA] pb-3 dark:border-zinc-800">
                    <div
                      role="group"
                      aria-label="Métricas visibles en el gráfico"
                      className="flex flex-wrap items-center gap-1.5"
                    >
                      {METRIC_ORDER.map((metricKey) => {
                        const meta = METRIC_META[metricKey];
                        const isActive = activeMetrics.includes(metricKey);
                        const color = getMetricColor(metricKey);
                        return (
                          <button
                            key={metricKey}
                            type="button"
                            onClick={() => toggleMetricSelection(metricKey)}
                            aria-pressed={isActive}
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                              isActive
                                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                                : 'border-[#DCDAD3] bg-white text-zinc-600 hover:bg-[#FAF9F6] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
                            }`}
                          >
                            <span
                              className="h-2 w-2 rounded-xs shrink-0"
                              style={{ backgroundColor: color }}
                              aria-hidden="true"
                            />
                            <span>{meta.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div
                      role="group"
                      aria-label="Tipo de gráfico"
                      className="inline-flex items-center rounded-md border border-[#DCDAD3] bg-[#FAF9F6] p-0.5 dark:border-zinc-700 dark:bg-zinc-800"
                    >
                      <button
                        type="button"
                        onClick={() => setChartMode('vertical')}
                        aria-pressed={chartMode === 'vertical'}
                        title="Barras verticales"
                        className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                          chartMode === 'vertical'
                            ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-700 dark:text-zinc-100'
                            : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                        }`}
                      >
                        <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="hidden sm:inline">Vertical</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartMode('horizontal')}
                        aria-pressed={chartMode === 'horizontal'}
                        title="Barras horizontales"
                        className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                          chartMode === 'horizontal'
                            ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-700 dark:text-zinc-100'
                            : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                        }`}
                      >
                        <BarChart2
                          className="h-3.5 w-3.5 rotate-90"
                          aria-hidden="true"
                        />
                        <span className="hidden sm:inline">Horizontal</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartMode('pie')}
                        aria-pressed={chartMode === 'pie'}
                        title="Gráfico circular estadístico"
                        className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                          chartMode === 'pie'
                            ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-700 dark:text-zinc-100'
                            : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                        }`}
                      >
                        <PieChartIcon
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        <span className="hidden sm:inline">Circular</span>
                      </button>
                    </div>
                  </div>

                  <div className="h-72 w-full">
                    {chartMode === 'pie' ? (
                      pieDistributionData.length === 0 ? (
                        <div className="flex h-full items-center justify-center text-xs text-zinc-500 dark:text-zinc-400">
                          Sin montos mayores a cero para las métricas seleccionadas.
                        </div>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={pieDistributionData}
                              dataKey="value"
                              nameKey="name"
                              cx="50%"
                              cy="50%"
                              innerRadius={52}
                              outerRadius={92}
                              paddingAngle={2}
                            >
                              {pieDistributionData.map((entry) => (
                                <Cell key={entry.name} fill={entry.color} />
                              ))}
                            </Pie>
                            <Tooltip
                              contentStyle={{
                                backgroundColor: isDark ? '#18181B' : '#FFFFFF',
                                borderColor: isDark ? '#3F3F46' : '#E3E1DA',
                                borderRadius: '8px',
                                fontSize: '12px',
                                color: isDark ? '#F4F4F5' : '#18181B',
                              }}
                              formatter={(
                                value: unknown,
                                name: unknown,
                                item
                              ) => {
                                const num = Number(value ?? 0);
                                const cnt = item?.payload?.count ?? 0;
                                return [
                                  `${formatMoney(num, activeCurrency)} (${cnt} proforma${cnt === 1 ? '' : 's'})`,
                                  String(name ?? ''),
                                ];
                              }}
                            />
                            <Legend
                              wrapperStyle={{
                                fontSize: '11px',
                                color: axisTickColor,
                              }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      )
                    ) : chartMode === 'horizontal' ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={monthlySalesData}
                          layout="vertical"
                          margin={{ top: 4, right: 18, left: 10, bottom: 4 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke={gridStroke}
                            horizontal={false}
                          />
                          <XAxis
                            type="number"
                            tick={{ fill: axisTickColor, fontSize: 11 }}
                            axisLine={{ stroke: gridStroke }}
                            tickLine={false}
                            tickFormatter={axisMoneyFormatter}
                          />
                          <YAxis
                            type="category"
                            dataKey="label"
                            width={74}
                            tick={{ fill: axisTickColor, fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            cursor={{
                              fill: isDark
                                ? 'rgba(255,255,255,0.04)'
                                : 'rgba(140,90,50,0.06)',
                            }}
                            contentStyle={{
                              backgroundColor: isDark ? '#18181B' : '#FFFFFF',
                              borderColor: isDark ? '#3F3F46' : '#E3E1DA',
                              borderRadius: '8px',
                              fontSize: '12px',
                              color: isDark ? '#F4F4F5' : '#18181B',
                            }}
                            formatter={(
                              value: unknown,
                              name: unknown
                            ) => [
                              formatMoney(Number(value ?? 0), activeCurrency),
                              String(name ?? ''),
                            ]}
                          />
                          {activeMetrics.length > 1 && (
                            <Legend
                              wrapperStyle={{
                                fontSize: '11px',
                                color: axisTickColor,
                              }}
                            />
                          )}
                          {activeMetrics.map((metricKey) => (
                            <Bar
                              key={metricKey}
                              dataKey={metricKey}
                              name={METRIC_META[metricKey].label}
                              fill={getMetricColor(metricKey)}
                              radius={[0, 5, 5, 0]}
                              maxBarSize={24}
                            />
                          ))}
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={monthlySalesData}
                          margin={{ top: 8, right: 12, left: 4, bottom: 8 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke={gridStroke}
                            vertical={false}
                          />
                          <XAxis
                            dataKey="label"
                            tick={{ fill: axisTickColor, fontSize: 11 }}
                            axisLine={{ stroke: gridStroke }}
                            tickLine={false}
                          />
                          <YAxis
                            tick={{ fill: axisTickColor, fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                            width={72}
                            tickFormatter={axisMoneyFormatter}
                          />
                          <Tooltip
                            cursor={{
                              fill: isDark
                                ? 'rgba(255,255,255,0.04)'
                                : 'rgba(140,90,50,0.06)',
                            }}
                            contentStyle={{
                              backgroundColor: isDark ? '#18181B' : '#FFFFFF',
                              borderColor: isDark ? '#3F3F46' : '#E3E1DA',
                              borderRadius: '8px',
                              fontSize: '12px',
                              color: isDark ? '#F4F4F5' : '#18181B',
                            }}
                            formatter={(
                              value: unknown,
                              name: unknown
                            ) => [
                              formatMoney(Number(value ?? 0), activeCurrency),
                              String(name ?? ''),
                            ]}
                          />
                          {activeMetrics.length > 1 && (
                            <Legend
                              wrapperStyle={{
                                fontSize: '11px',
                                color: axisTickColor,
                              }}
                            />
                          )}
                          {activeMetrics.map((metricKey) => (
                            <Bar
                              key={metricKey}
                              dataKey={metricKey}
                              name={METRIC_META[metricKey].label}
                              fill={getMetricColor(metricKey)}
                              radius={[5, 5, 0, 0]}
                              maxBarSize={42}
                            />
                          ))}
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </section>

                {/* (b) Frecuencia de proformas por tipo de cotización */}
                <section
                  aria-label="Frecuencia de proformas por tipo de cotización"
                  className={`p-5 lg:col-span-5 ${cardSurface}`}
                >
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FolderKanban
                        className="h-4 w-4 text-[#8C5A32] dark:text-[#C68B59]"
                        aria-hidden="true"
                      />
                      <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        Frecuencia por Tipo de Cotización
                      </h2>
                    </div>
                    <span className="font-mono text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
                      {kpis.totalQuotes} total
                    </span>
                  </div>

                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={typeFrequencyData}
                        layout="vertical"
                        margin={{ top: 4, right: 18, left: 4, bottom: 4 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke={gridStroke}
                          horizontal={false}
                        />
                        <XAxis
                          type="number"
                          allowDecimals={false}
                          tick={{ fill: axisTickColor, fontSize: 11 }}
                          axisLine={{ stroke: gridStroke }}
                          tickLine={false}
                        />
                        <YAxis
                          type="category"
                          dataKey="label"
                          width={142}
                          tick={{ fill: axisTickColor, fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{
                            fill: isDark
                              ? 'rgba(255,255,255,0.04)'
                              : 'rgba(140,90,50,0.06)',
                          }}
                          contentStyle={{
                            backgroundColor: isDark ? '#18181B' : '#FFFFFF',
                            borderColor: isDark ? '#3F3F46' : '#E3E1DA',
                            borderRadius: '8px',
                            fontSize: '12px',
                            color: isDark ? '#F4F4F5' : '#18181B',
                          }}
                          formatter={(value: unknown) => [
                            `${Number(value ?? 0)} proforma(s)`,
                            'Frecuencia',
                          ]}
                        />
                        <Bar
                          dataKey="count"
                          radius={[0, 6, 6, 0]}
                          maxBarSize={24}
                        >
                          {typeFrequencyData.map((entry) => (
                            <Cell
                              key={entry.type}
                              fill={
                                isGrayscale
                                  ? '#52525B'
                                  : TYPE_CHART_COLORS[entry.type]
                              }
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="mt-3 divide-y divide-[#F0EFEA] border-t border-[#F0EFEA] text-xs dark:divide-zinc-800 dark:border-zinc-800">
                    {typeFrequencyData.map((row) => (
                      <div
                        key={row.type}
                        className="flex items-center justify-between py-2"
                      >
                        <span className="flex items-center gap-2 font-medium text-zinc-700 dark:text-zinc-300">
                          <span
                            className="h-2.5 w-2.5 rounded-xs shrink-0"
                            style={{
                              backgroundColor: isGrayscale
                                ? '#52525B'
                                : TYPE_CHART_COLORS[row.type],
                            }}
                            aria-hidden="true"
                          />
                          <span>{row.label}</span>
                        </span>
                        <span className="font-mono font-semibold text-zinc-900 tabular-nums dark:text-zinc-100">
                          {row.count}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </>
          )}
        </>
      )}

      {/* Tabla simplificada de estatus comercial y definitiva */}
      <StatsCommercialTable
        remoteRecords={remoteRecords}
        localRecords={records}
        hasAppsScriptUrl={hasAppsScriptUrl}
        isSyncingSheet={isSyncingSheet}
        savingRecordKey={savingFollowUpKey}
        onSyncFromSheet={onSyncFromSheet}
        onGoToIntegration={onGoToIntegration}
        onUpdateFollowUp={onUpdateFollowUp}
      />
    </div>
  );
}
