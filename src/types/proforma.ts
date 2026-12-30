export interface ClientProjectInfo {
  cliente: string;
  contacto: string;
  telefono: string;
  correo: string;
  telefonoCorreo?: string;
  ubicacion: string;
  proyecto: string;
  fecha: string;
  validez: string;
  moneda: string;
}

export type ProformaType =
  | 'mobiliario'
  | 'puertas'
  | 'griferia'
  | 'cielos_pisos'
  | 'accesorios_otros';

export type ProductMergeableColumn =
  | 'producto'
  | 'imagen'
  | 'acabado'
  | 'descripcion'
  | 'cantidad'
  | 'valor';

export type ProductImageLayout = 'horizontal' | 'vertical';

export type ProductCellMergedMap = Partial<Record<ProductMergeableColumn, boolean>>;

export interface ProductLineItem {
  id: string;
  producto: string;
  descripcion: string;
  cantidad: number;
  unidad: string;
  valor: number;
  valorUnitario?: number;
  imagen?: string;
  imagenes?: string[];
  imagenLayout?: ProductImageLayout;
  espacio?: string;
  acabado?: string;
  acabadoImagen?: string;
  cantidadUnlocked?: boolean;
  mergedWithPrev?: ProductCellMergedMap;
}

export type VisualReferenceSize = 'small' | 'medium' | 'large';
export type VisualReferenceSizePreset = 'P' | 'M' | 'G';
export type VisualReferenceFitMode = 'contain' | 'cover';

export interface VisualReferenceItem {
  id: string;
  slotIndex: number;
  imageDataUrl: string;
  name?: string;
  caption: string;
  size?: VisualReferenceSize;
  sizePreset?: VisualReferenceSizePreset;
  width?: number;
  height?: number;
  missingImage?: boolean;
  rotation?: number;
  customWidthPct?: number;
  customHeightPx?: number;
  fitMode?: VisualReferenceFitMode;
  cropZoom?: number;
  cropX?: number;
  cropY?: number;
}

export interface TableColumnWidths {
  productoPct?: number;
  imagenPct?: number;
  acabadoPct?: number;
  descripcionPct?: number;
  cantidadPct?: number;
  valorUnitarioPct?: number;
  valorPct?: number;
}

export interface SpecBlock {
  id: string;
  titulo: string;
  subtitulo: string;
  contenido: string;
}

export interface TerminoBlock {
  id: string;
  titulo: string;
  subtitulo: string;
  contenido: string;
  tipoCotizacion?: string;
}

export interface BankAccountInfo {
  entidadBancaria: string;
  nombre: string;
  cedulaJuridica: string;
  moneda: string;
  cuenta: string;
  cuentaIban: string;
}

export interface PaymentScheduleItem {
  id: string;
  concepto: string;
  porcentaje: number;
}

export interface CompanyInfo {
  nombreComercial: string;
  razonSocial: string;
  cedulaJuridica: string;
  telefono: string;
  correo: string;
  direccion: string;
  sitioWeb: string;
}

export interface SignatureInfo {
  representanteTitulo: string;
  representanteNombre: string;
  clienteTitulo: string;
  clienteNombre: string;
}

export type FooterLogoSizePreset = 'P' | 'M' | 'G';

export interface LogoAsset {
  id: string;
  name: string;
  dataUrl: string;
  width?: number;
  height?: number;
  presetId?: string;
  sizePreset?: FooterLogoSizePreset;
  customWidthPx?: number;
  customHeightPx?: number;
}

export type ProformaPipelineStage =
  | 'En proceso'
  | 'Cotizada'
  | 'Darle seguimiento'
  | 'Negociación'
  | 'Por ajustar'
  | 'Ganada'
  | 'Cerrada'
  | 'Version descartada';

export interface ProformaFollowUpNote {
  id: string;
  text: string;
  createdAt: string;
  stageAtCreation?: ProformaPipelineStage;
}

export type ReminderNotifyFrequency = 'day_before' | 'same_day' | 'never';

export interface ProformaFollowUpReminder {
  id: string;
  text: string;
  dueDate: string;
  dueTime?: string;
  createdAt: string;
  completed?: boolean;
  completedAt?: string;
  notifyFrequency?: ReminderNotifyFrequency;
  actionId?: string;
}

export type FollowUpActionStatus = 'pending' | 'in_progress' | 'done';

export interface ProformaFollowUpAction {
  id: string;
  title: string;
  status: FollowUpActionStatus;
  dueDate?: string;
  responsible?: string;
  reminderId?: string;
  reminderDate?: string;
  reminderTime?: string;
  documentId?: string;
  documentName?: string;
  documentSource?: string;
  createdAt: string;
  completedAt?: string;
}

export interface DrivePdfRef {
  id: string;
  name: string;
  previewUrl: string;
  viewUrl?: string;
  note?: string;
}

export interface DriveFolderNode {
  id: string;
  name: string;
  folders: DriveFolderNode[];
  files: DrivePdfRef[];
  hasLoadedChildren?: boolean;
}

export interface OperationalDocSection {
  id: string;
  title: string;
  pdfs: DrivePdfRef[];
}

export interface ProformaFollowUpData {
  stage: ProformaPipelineStage;
  notes: ProformaFollowUpNote[];
  reminders: ProformaFollowUpReminder[];
  actions?: ProformaFollowUpAction[];
  groupId?: string;
  groupName?: string;
  proformaPdfs?: DrivePdfRef[];
  operationalSections?: OperationalDocSection[];
  isDefinitive?: boolean;
  updatedAt?: string;
}

export type TeamMemberRole = 'admin' | 'member';
export type TeamMemberStatus = 'activo' | 'pendiente' | 'inactivo';

export interface AuthUserSession {
  email: string;
  nombre: string;
  role: TeamMemberRole;
  status: TeamMemberStatus;
  token?: string;
}

export interface TeamMember {
  id: string;
  nombre: string;
  correo: string;
  role: TeamMemberRole;
  active: boolean;
  status?: TeamMemberStatus;
  passwordResetPending?: boolean;
  lastResetRequestedAt?: string;
  updatedAt: string;
}

export type ProformaAuditAction =
  | 'crear'
  | 'editar'
  | 'duplicar'
  | 'sobrescribir'
  | 'eliminar'
  | 'admin_usuario'
  | 'reset_password';

export interface ProformaActivityEntry {
  actor: string;
  action: Exclude<ProformaAuditAction, 'admin_usuario' | 'reset_password'>;
  at: string;
  detail?: string;
}

export interface ProformaTraceability {
  creadoPor?: string;
  trabajadoPor?: string;
  actualizadoEn?: string;
  participantes?: string[];
  historial?: ProformaActivityEntry[];
}

export interface BitacoraAuditEntry {
  id: string;
  action: ProformaAuditAction;
  actor: string;
  actorEmail?: string;
  targetType: 'proforma' | 'contrato' | 'proyecto' | 'usuario' | 'costo_modulacion';
  targetId: string;
  targetLabel: string;
  timestamp: string;
  detail?: string;
  syncedToBackend?: boolean;
}

export interface ProformaData {
  id: string;
  consecutivo: number;
  isDraft?: boolean;
  draftCode?: string;
  previousConsecutivo?: string;
  proformaType?: ProformaType;
  showProductImageColumn?: boolean;
  showAcabadoColumn?: boolean;
  showSpaceSubtotals?: boolean;
  tableColumnWidthsByType?: Partial<Record<ProformaType, TableColumnWidths>>;
  company: CompanyInfo;
  additionalLogos?: LogoAsset[];
  clientProject: ClientProjectInfo;
  items: ProductLineItem[];
  visualReferences?: VisualReferenceItem[];
  taxRate: number;
  terminosCondiciones: string;
  terminosBlocks?: TerminoBlock[];
  specBlocks: SpecBlock[];
  bankAccount: BankAccountInfo;
  paymentSchedule: PaymentScheduleItem[];
  signatures: SignatureInfo;
  notasFinales: string;
  seguimiento?: ProformaFollowUpData;
  trazabilidad?: ProformaTraceability;
  ultimoEditor?: string;
  ultimoEditorCorreo?: string;
  ultimaEdicion?: string;
  updatedAt: string;
}

export interface ComputedPaymentRow extends PaymentScheduleItem {
  monto: number;
}

export interface ComputedTotals {
  totalUnidades: number;
  unidadResumen: string;
  subtotal: number;
  impuesto: number;
  total: number;
  paymentRows: ComputedPaymentRow[];
  totalPorcentajePagos: number;
}

export interface SavedProformaRecord {
  id: string;
  consecutivo: number;
  isDraft?: boolean;
  draftCode?: string;
  savedAt: string;
  data: ProformaData;
  total: number;
  source?: 'local' | 'sheet' | 'both';
  rawDatosJson?: string;
  rawDatosCompletosJson?: string;
  ultimoEditor?: string;
  ultimoEditorCorreo?: string;
  ultimaEdicion?: string;
  syncedToSheet?: boolean;
  unsyncedLocal?: boolean;
  linesMissing?: boolean;
  linesWarning?: string;
  rawJsonTruncated?: boolean;
}

export interface AranSpecTemplate {
  id: string;
  titulo: string;
  subtitulo: string;
  contenido: string;
}

export interface TerminoTemplate {
  id: string;
  tipoCotizacion: string;
  titulo: string;
  contenido: string;
}

export interface SheetShortcutUrls {
  proformasSheetUrl: string;
  clientsSheetUrl: string;
  specsSheetUrl: string;
}

export type NotificationKind = 'warning' | 'error' | 'info' | 'reminder';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  dismissed?: boolean;
  source: 'system' | 'user';
  actionSection?: AppSection;
  actionLabel?: string;
  targetRecordKey?: string;
  targetProjectId?: string;
  targetTool?: 'contracts' | 'projects' | 'stats' | 'costo_modulacion';
  targetReminderId?: string;
  targetActionId?: string;
}

export type SeguimientoDetailTab =
  | 'notas'
  | 'acciones'
  | 'recordatorios'
  | 'pdfs';

export interface SeguimientoFocusTarget {
  token: number;
  recordKey: string;
  tab: SeguimientoDetailTab;
  actionId?: string;
  reminderId?: string;
}

export interface NotificationStateRecord {
  readIds: string[];
  dismissedIds: string[];
  reminders: AppNotification[];
}

export interface CloudSyncConfig {
  webhookUrl: string;
  autoSyncOnSave: boolean;
  secretToken: string;
  lastSyncedAt?: string;
  lastStatus?: 'ok' | 'error';
  lastMessage?: string;
  aranScriptUrl?: string;
  aranLastSyncedAt?: string;
  aranLastStatus?: 'ok' | 'error';
  aranLastMessage?: string;
}

export type ProductEntryMode = 'manual' | 'sheets';
export type SheetsImportStrategy = 'replace' | 'append';

export interface GoogleSheetsConfig {
  mode: ProductEntryMode;
  sheetUrl: string;
  sheetName: string;
  strategy: SheetsImportStrategy;
  lastImportedAt?: string;
}

export interface ProductTemplate {
  id: string;
  producto: string;
  descripcion: string;
  cantidad: number;
  unidad: string;
  valor: number;
  valorUnitario?: number;
  imagen?: string;
  imagenes?: string[];
  imagenLayout?: ProductImageLayout;
  createdAt: string;
}

export interface SavedClient {
  id: string;
  cliente: string;
  contacto: string;
  telefono: string;
  correo: string;
  ubicacion: string;
  createdAt: string;
  updatedAt: string;
}

export type ClientsImportStrategy = 'upsert' | 'replace';

export interface ClientsImportConfig {
  sheetUrl: string;
  sheetName: string;
  appsScriptUrl: string;
  autoSyncToSheet: boolean;
  strategy: ClientsImportStrategy;
  lastImportedAt?: string;
}

export type DocumentLanguage = 'es' | 'en';

export interface DocumentTranslationOptions {
  language: DocumentLanguage;
  forceEnglishAll: boolean;
}

export type AppSection =
  | 'auth'
  | 'editor'
  | 'preview'
  | 'clients'
  | 'history'
  | 'dashboard'
  | 'tools'
  | 'integration'
  | 'settings';
export type EditorTab =
  | 'cliente'
  | 'productos'
  | 'referencias'
  | 'terminos'
  | 'banco';
export type WorkspaceLayoutMode = 'split' | 'editor' | 'preview';
export type ThemeMode = 'light' | 'dark' | 'grayscale';
export type AutoRefreshMinutes = 5 | 10 | 30;

export type ContractAccessoryTemplateKind = 'cocina' | 'closet';

export interface ContractAccessoryItem {
  id: string;
  articulo: string;
  incluye: 'Sí' | 'No';
  cantidadReferencia: string;
  visible?: boolean;
}

export interface ContractFurnitureBlock {
  id: string;
  titulo: string;
  descripcion: string;
  incluirAccesorios?: boolean;
  accesorios: ContractAccessoryItem[];
}

export interface ContractPaymentTract {
  id: string;
  concepto: string;
  porcentaje: number;
  condicion: string;
}

export interface ContractWarrantyRow {
  id: string;
  elemento: string;
  periodo: string;
}

export interface ContractData {
  id: string;
  codigoContrato: string;
  fechaEmision: string;
  importedFromProformaLabel?: string;
  importedFromProformaId?: string;
  proyectoNombre: string;

  // Datos visuales de encabezado / pie institucional (opcionales, sincronizables desde estudio)
  empresaTelefono: string;
  empresaCorreo: string;
  empresaDireccion: string;
  additionalLogos?: LogoAsset[];

  // Cláusula Primera: Comparecencia
  empresaRazonSocial: string;
  empresaCedulaJuridica: string;
  empresaNombreComercial: string;
  representanteNombre: string;
  representanteCedula: string;
  representanteDomicilio: string;
  clienteNombre: string;
  clienteIdentificacion: string;
  clienteDireccion: string;
  clausulaPrimeraObjeto: string;

  // Cláusula Segunda: Especificaciones Técnicas del Mobiliario
  clausulaSegundaIntro: string;
  muebles: ContractFurnitureBlock[];

  // Cláusula Tercera: Diseño, aprobación y condiciones de obra
  clausulaTerceraDiseno: string;
  clausulaTerceraDetallesObra: string;
  clausulaTerceraVisitasInmueble: string;
  clausulaTerceraAceptacionDiseno: string;
  clausulaTerceraModificaciones: string;
  clausulaTerceraDisponibilidadMateriales: string;

  // Cláusula Cuarta: Precio, moneda y forma de pago
  montoTotalUsd: number;
  tractosPago: ContractPaymentTract[];
  clausulaCuartaMonedaTipoCambio: string;
  interesMoratorioPorcentaje: number;
  horasGraciaMora: number;
  clausulaCuartaInteresesMoratorios: string;
  clausulaCuartaPoliticaNoReembolso: string;

  // Cláusula Quinta: Plazos de fabricación, transporte y entrega
  plazoFabricacion: string;
  ubicacionEntrega: string;
  diasAntelacionAviso: number;
  clausulaQuintaFuerzaMayor: string;
  clausulaQuintaTransporteAcceso: string;
  clausulaQuintaCondicionesSitioClima: string;

  // Cláusula Sexta: Instalación, recepción y garantía
  clausulaSextaAlteracionMuebles: string;
  clausulaSextaDuracionInstalacion: string;
  clausulaSextaAccesoriosExclusiones: string;
  clausulaSextaRevisionFinal: string;
  garantias: ContractWarrantyRow[];

  // Cierre y Firmas
  lugarFirma: string;
  diaFirma: string;
  mesFirma: string;
  anioFirma: string;
  updatedAt: string;
}

export interface SavedContractRecord {
  id: string;
  codigoContrato: string;
  clienteNombre: string;
  proyectoNombre: string;
  montoTotalUsd: number;
  estado?: string;
  savedAt: string;
  data: ContractData;
}

export interface ContractsSyncConfig {
  appsScriptUrl: string;
  lastSyncedAt?: string;
}

export interface ProjectLinkedProformaRef {
  key: string;
  id: string;
  consecutivo: number;
  label: string;
  cliente: string;
  proyecto: string;
  moneda: string;
  total: number;
  fecha: string;
  proformaType?: ProformaType;
}

export type ProjectSaleStatus =
  | 'Sin asignar'
  | 'Venta ganada'
  | 'Venta perdida';

export type ProjectWeeklyStatus =
  | 'planned'
  | 'in_progress'
  | 'done'
  | 'delayed';

export type ProjectWeeklyStage =
  | 'Toma de medidas'
  | 'Producción de planos y contrato'
  | 'Revisión y firma por parte del cliente'
  | 'Producción órdenes Italia'
  | 'Revisión y/o aprobación de órdenes Italia'
  | 'Producción Italia'
  | 'Transporte'
  | 'Desalmacenaje'
  | 'Revisión producto'
  | 'Instalación';

export interface ProjectWeeklyBatch {
  batchId: string;
  year: number;
  etapa: ProjectWeeklyStage;
  semanaInicio: number; // 1..52
  semanaFin: number; // 1..52
  fechaInicio?: string; // YYYY-MM-DD
  fechaFin?: string; // YYYY-MM-DD
  fechaExacta?: string; // YYYY-MM-DD
  nota?: string;
  updatedAt?: string;
}

export interface ProjectWeeklyEntry {
  weekKey: string; // e.g. "2027-S01"
  year: number;
  weekNumber: number;
  status: ProjectWeeklyStatus;
  stage?: ProjectWeeklyStage;
  batchId?: string;
  fechaExacta?: string;
  progressPct?: number;
  note?: string;
  updatedAt?: string;
}

export interface ProjectFollowUpData {
  stage: ProformaPipelineStage;
  estadoVenta: ProjectSaleStatus;
  color?: string;
  notes: ProformaFollowUpNote[];
  reminders: ProformaFollowUpReminder[];
  actions: ProformaFollowUpAction[];
  proformaPdfs: DrivePdfRef[];
  operationalSections: OperationalDocSection[];
  lotesSemanales: ProjectWeeklyBatch[];
  weeklyEntries: Record<string, ProjectWeeklyEntry>;
  linkedProformas: ProjectLinkedProformaRef[];
  updatedAt?: string;
}

export interface ProjectRecord {
  idProyecto: string;
  nombre: string;
  ubicacion: string;
  proformasVinculadas: ProjectLinkedProformaRef[];
  seguimiento: ProjectFollowUpData;
  updatedAt: string;
}

export interface ProjectsSyncConfig {
  appsScriptUrl: string;
  lastSyncedAt?: string;
}

export type ProjectDetailTab =
  | 'semanas'
  | 'acciones'
  | 'recordatorios'
  | 'proformas'
  | 'pdfs'
  | 'notas';

export interface ProjectFocusTarget {
  token: number;
  projectId: string;
  tab: ProjectDetailTab;
  actionId?: string;
  reminderId?: string;
  batchId?: string;
}

export interface ToolsNavigationTarget {
  token: number;
  tool: 'hub' | 'contracts' | 'projects' | 'stats' | 'costo_modulacion' | 'otros';
  projectFocus?: ProjectFocusTarget;
}

export interface ModuloComponente {
  id: string;
  codigo: string;
  descripcion: string;
  dimensiones?: string;
  cantidad: number;
  pesoKg: number;
  volumenM3: number;
  bultos: number;
  importeNeto?: number;
}

export const CATEGORIA_MODULO_OPTIONS = [
  'Módulos bajos',
  'Aéreos',
  'Columnas',
  'Accesorios',
  'Otros',
] as const;

export type CategoriaModulo = (typeof CATEGORIA_MODULO_OPTIONS)[number];

export const DEFAULT_CATEGORIA_MODULO: CategoriaModulo = 'Módulos bajos';

export interface HierarchyNode {
  id: string;
  label: string;
  level: 1 | 2 | 3;
  parentId?: string;
  order: number;
  categoriaBase?: CategoriaModulo;
}

export interface ModulacionHierarchyConfig {
  version: number;
  updatedAt: string;
  nodes: HierarchyNode[];
}

export type ModuloIconId =
  | 'bajo_1_puerta'
  | 'bajo_2_puertas'
  | 'bajo_2_gavetas'
  | 'bajo_3_gavetas'
  | 'filler';

export interface CostoModuloRecord {
  idModulo: string;
  linea: string;
  categoriaModulo?: CategoriaModulo;
  nivel1?: string;
  nivel2?: string;
  nivel3?: string;
  codigo: string;
  dimensiones?: string;
  descripcion: string;
  catalogo?: string;
  pedido?: string;
  codClienteListino?: string;
  fechaDocumento?: string;
  operatoreEmail?: string;
  vigencia: string;
  factor: number;
  importeNeto: number;
  precioVenta: number;
  pesoTotalKg: number;
  volumenTotalM3: number;
  bultosTotal: number;
  imagenUrl?: string;
  iconoModulo?: ModuloIconId;
  familiaId?: string;
  familiaNombre?: string;
  familiaImagenUrl?: string;
  familiaIcono?: ModuloIconId;
  usarImagenPropia?: boolean;
  componentes: ModuloComponente[];
  fechaCreacion?: string;
  actorEmail?: string;
  actualizadoEn?: string;
  rawJson?: string;
}

export interface CostoModulacionSendProformaItem {
  codigo: string;
  descripcion: string;
  linea: string;
  vigencia: string;
  cantidad: number;
  importeNetoUnit: number;
  factor: number;
  precioUnitario: number;
  pesoTotalKg: number;
  volumenTotalM3: number;
  bultosTotal: number;
  imagenUrl?: string;
  componentesResumen: string;
}

