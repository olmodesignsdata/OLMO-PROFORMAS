import {
  CompanyInfo,
  ContractAccessoryItem,
  ContractAccessoryTemplateKind,
  ContractData,
  ContractFurnitureBlock,
  ContractPaymentTract,
  ContractWarrantyRow,
  ProformaData,
} from '../types/proforma';
import {
  computeProductCellMergeMap,
  computeProformaTotals,
  formatProformaNumberLabel,
} from '../utils/formatters';
import { DEFAULT_COMPANY_INFO, getTodayISO } from './defaults';

export const CONTRACT_UNIFIED_ACCESSORY_NAMES: string[] = [
  'Tiraderas',
  'Basurero',
  'Especiero',
  'Gavetas',
  'Lazy Susan',
  'Organizador de Platos',
  'Cubertero',
  'Iluminación Led',
  'Bisagras y rieles de cierre lento',
  'Alfombrillas',
  'Tubo colgador',
  'Repisas',
];

const SPANISH_MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createContractAccessoryRows(
  _kind?: ContractAccessoryTemplateKind
): ContractAccessoryItem[] {
  return CONTRACT_UNIFIED_ACCESSORY_NAMES.map((articulo, idx) => ({
    id: `acc-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
    articulo,
    incluye: 'Sí',
    cantidadReferencia: '',
    visible: false,
  }));
}

export function createEmptyContractFurnitureBlock(
  titulo = 'Producto 1'
): ContractFurnitureBlock {
  return {
    id: uid('mueble'),
    titulo,
    descripcion: '',
    incluirAccesorios: true,
    accesorios: createContractAccessoryRows(),
  };
}

export const DEFAULT_CONTRACT_PAYMENT_TRACTS: ContractPaymentTract[] = [
  {
    id: 'tracto-1',
    concepto: 'Primer tracto',
    porcentaje: 60,
    condicion: 'A la firma del presente contrato y formalización de orden',
  },
  {
    id: 'tracto-2',
    concepto: 'Segundo tracto',
    porcentaje: 30,
    condicion: 'Al iniciar la instalación en obra / llegada del mobiliario',
  },
  {
    id: 'tracto-3',
    concepto: 'Tercer tracto',
    porcentaje: 10,
    condicion: 'Al finalizar la instalación y entrega a satisfacción',
  },
];

export const DEFAULT_CONTRACT_WARRANTIES: ContractWarrantyRow[] = [
  {
    id: 'garantia-1',
    elemento: 'Estructura interna',
    periodo: '5 años',
  },
  {
    id: 'garantia-2',
    elemento: 'Puertas, frentes y acabados',
    periodo: '1 año',
  },
  {
    id: 'garantia-3',
    elemento: 'Herrajes',
    periodo: '1 año',
  },
];

export function createInitialContract(
  companyDefaults: CompanyInfo = DEFAULT_COMPANY_INFO,
  codigoContrato = 'CTO-001'
): ContractData {
  const now = new Date();
  const todayISO = getTodayISO();

  return {
    id: uid('cto'),
    codigoContrato,
    fechaEmision: todayISO,
    proyectoNombre: '',

    empresaTelefono: companyDefaults.telefono || DEFAULT_COMPANY_INFO.telefono,
    empresaCorreo: companyDefaults.correo || DEFAULT_COMPANY_INFO.correo,
    empresaDireccion:
      companyDefaults.direccion || DEFAULT_COMPANY_INFO.direccion,
    additionalLogos: [],

    // Cláusula Primera
    empresaRazonSocial: companyDefaults.razonSocial || 'G FIVE CO SRL',
    empresaCedulaJuridica: companyDefaults.cedulaJuridica || '3-102-911183',
    empresaNombreComercial: 'OLMO',
    representanteNombre: 'Erick Javier Quesada Delgado',
    representanteCedula: '1-1373-0042',
    representanteDomicilio: 'Santa Ana, San José, Costa Rica',
    clienteNombre: '',
    clienteIdentificacion: '',
    clienteDireccion: '',
    clausulaPrimeraObjeto:
      'Las partes acuerdan celebrar el presente Contrato de Diseño, Fabricación e Instalación de Mobiliario Arquitectónico a la medida, sujeto a las especificaciones técnicas, plazos, precio y condiciones que se detallan en las cláusulas siguientes.',

    // Cláusula Segunda
    clausulaSegundaIntro:
      'OLMO se compromete a diseñar, fabricar, suministrar e instalar el mobiliario detallado a continuación, conforme a los planos constructivos aprobados y a las especificaciones de materiales y accesorios indicadas en cada bloque:',
    muebles: [],

    // Cláusula Tercera
    clausulaTerceraDiseno:
      'El diseño definitivo del mobiliario será desarrollado por el equipo técnico de OLMO con base en los requerimientos acordados con EL CLIENTE, incluyendo distribución de módulos, alturas, acabados, herrajes y despieces técnicos.',
    clausulaTerceraDetallesObra:
      'EL CLIENTE deberá entregar el espacio con obra gris concluida, paredes repelladas y afinadas, pisos colocados, puntos eléctricos e hidráulicos debidamente ubicados y libres de obstrucciones antes del levantamiento final de medidas.',
    clausulaTerceraVisitasInmueble:
      'OLMO realizará las visitas técnicas de rectificación de medidas en sitio previa coordinación con EL CLIENTE o la dirección de obra. Si el espacio no se encuentra en condiciones aptas al momento de la visita programada, las visitas adicionales requeridas podrán coordinarse según disponibilidad.',
    clausulaTerceraAceptacionDiseno:
      'La orden de fabricación dará inicio únicamente cuando EL CLIENTE apruebe por escrito los planos constructivos definitivos, la selección final de materiales/acabados y haya realizado el primer tracto de pago establecido en este contrato.',
    clausulaTerceraModificaciones:
      'Cualquier solicitud de cambio en medidas, distribución, acabados, accesorios o configuración posterior a la aprobación formal de planos y orden de producción deberá gestionarse por escrito, quedando sujeta a revisión de costo adicional y extensión en el plazo de entrega.',
    clausulaTerceraDisponibilidadMateriales:
      'Los tableros, chapas, laminados y herrajes quedan sujetos a disponibilidad de inventario o importación al momento de emitir la orden firme de producción. En caso de desabastecimiento sobrevenido de fábrica, OLMO propondrá opciones equivalentes en calidad y estética para aprobación de EL CLIENTE.',

    // Cláusula Cuarta
    montoTotalUsd: 0,
    tractosPago: DEFAULT_CONTRACT_PAYMENT_TRACTS.map((t) => ({ ...t })),
    clausulaCuartaMonedaTipoCambio:
      'El precio pactado se establece en dólares moneda de curso legal de los Estados Unidos de América (USD). En caso de realizarse pagos en colones costarricenses (CRC), el monto se calculará aplicando el tipo de cambio de referencia de venta emitido por el Banco Central de Costa Rica (BCCR) vigente al día efectivo de acreditación del pago.',
    interesMoratorioPorcentaje: 3,
    horasGraciaMora: 48,
    clausulaCuartaInteresesMoratorios:
      'Todo atraso en la cancelación de cualquiera de los tractos pactados mayor a 48 horas hábiles desde su fecha exigible devengará un interés moratorio del 3% mensual sobre el saldo vencido, sin perjuicio de la facultad de OLMO de suspender fabricación o instalación hasta ponerse al día.',
    clausulaCuartaPoliticaNoReembolso:
      'Dado que el mobiliario se diseña y fabrica de forma personalizada y bajo medidas específicas del proyecto de EL CLIENTE, una vez recibidos los pagos y confirmada la orden de diseño o producción, los montos abonados no son reembolsables en caso de cancelación o desistimiento unilateral por parte de EL CLIENTE.',

    // Cláusula Quinta
    plazoFabricacion: '12 a 16 semanas',
    ubicacionEntrega: '',
    diasAntelacionAviso: 2,
    clausulaQuintaFuerzaMayor:
      'Los plazos estimados de fabricación y entrega no contemplan retrasos ocasionados por caso fortuito, fuerza mayor, demoras aduaneras o portuarias, huelgas, desabastecimiento global de materia prima o atrasos en la obra civil del inmueble imputables a terceros.',
    clausulaQuintaTransporteAcceso:
      'EL CLIENTE garantizará accesos adecuados, permisos de ingreso en condominio o edificio, horarios habilitados de carga/descarga, disponibilidad de ascensor de carga si aplica y espacio seguro para descarga y resguardo temporal de los módulos.',
    clausulaQuintaCondicionesSitioClima:
      'El inmueble deberá contar con energía eléctrica, iluminación, ventilación adecuada, ausencia de filtraciones o humedad excesiva y condiciones limpias de obra terminada durante las jornadas de entrega e instalación.',

    // Cláusula Sexta
    clausulaSextaAlteracionMuebles:
      'Cualquier perforación, corte, modificación, desensamble o intervención realizada sobre el mobiliario por personal ajeno a OLMO durante o después de la instalación anulará automáticamente la cobertura de garantía sobre las piezas afectadas.',
    clausulaSextaDuracionInstalacion:
      'El tiempo estimado de instalación se coordinará según la complejidad y volumen del mobiliario contratado, trabajándose en jornadas hábiles continuas siempre que el sitio permanezca libre de interferencias de otros contratistas.',
    clausulaSextaAccesoriosExclusiones:
      'Salvo indicación expresa en la Cláusula Segunda, el contrato no incluye sobres de piedra natural, cuarzo o porcelánico, salpicaderos, electrodomésticos, grifería, fregaderos, luminarias decorativas de techo, instalaciones eléctricas/hidráulicas ni reparaciones de obra civil.',
    clausulaSextaRevisionFinal:
      'Concluida la instalación, ambas partes o sus representantes autorizados realizarán una revisión conjunta para verificar acabados, funcionamiento de herrajes y ajuste de puertas y gavetas, dejando constancia de recepción conforme o lista puntual de observaciones menores a subsanar.',
    garantias: DEFAULT_CONTRACT_WARRANTIES.map((g) => ({ ...g })),

    // Cierre y Firmas
    lugarFirma: 'Santa Ana, San José, Costa Rica',
    diaFirma: String(now.getDate()),
    mesFirma: SPANISH_MONTHS[now.getMonth()] ?? 'enero',
    anioFirma: String(now.getFullYear()),
    updatedAt: now.toISOString(),
  };
}

export function inferFurnitureTemplateKind(
  title: string,
  description: string
): ContractAccessoryTemplateKind {
  const haystack = `${title} ${description}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (
    /\b(closet|cl[oó]set|walk[-\s]?in|vestidor|guardarropa|armario|ropero)\b/.test(
      haystack
    )
  ) {
    return 'closet';
  }
  return 'cocina';
}

export function mapProformaToContractData(
  source: ProformaData,
  current: ContractData
): ContractData {
  const totals = computeProformaTotals(source);
  const mergeMap = computeProductCellMergeMap(source.items);

  const groupedBlocks: ContractFurnitureBlock[] = [];

  source.items.forEach((item, idx) => {
    const rowMerge = mergeMap[idx];
    const isProdChild = Boolean(rowMerge?.producto.isMergedChild);
    const isDescChild = Boolean(rowMerge?.descripcion.isMergedChild);

    if (isProdChild && groupedBlocks.length > 0) {
      const prevBlock = groupedBlocks[groupedBlocks.length - 1];
      const extraDesc = !isDescChild ? item.descripcion.trim() : '';
      if (extraDesc) {
        prevBlock.descripcion = prevBlock.descripcion
          ? `${prevBlock.descripcion}\n${extraDesc}`
          : extraDesc;
      }
      return;
    }

    const title = item.producto.trim() || `Producto ${groupedBlocks.length + 1}`;
    const desc = !isDescChild ? item.descripcion.trim() : '';

    groupedBlocks.push({
      id: uid('mueble'),
      titulo: title,
      descripcion: desc,
      incluirAccesorios: true,
      accesorios: createContractAccessoryRows(),
    });
  });

  const proformaLabel = formatProformaNumberLabel(source);
  const clientName = source.clientProject.cliente.trim();
  const clientAddress = source.clientProject.ubicacion.trim();
  const projectName = source.clientProject.proyecto.trim();
  const roundedTotal = Math.round((Number(totals.total) || 0) * 100) / 100;

  return {
    ...current,
    importedFromProformaLabel: proformaLabel,
    importedFromProformaId: source.id,
    proyectoNombre: projectName || current.proyectoNombre,
    clienteNombre: clientName || current.clienteNombre,
    clienteDireccion: clientAddress || current.clienteDireccion,
    ubicacionEntrega: clientAddress || current.ubicacionEntrega,
    muebles: groupedBlocks,
    montoTotalUsd: roundedTotal,
    updatedAt: new Date().toISOString(),
  };
}

export function normalizeLoadedContractData(
  raw: Partial<ContractData>,
  companyDefaults: CompanyInfo = DEFAULT_COMPANY_INFO
): ContractData {
  const base = createInitialContract(
    companyDefaults,
    String(raw.codigoContrato || 'CTO-001').trim() || 'CTO-001'
  );

  const normalizedMuebles: ContractFurnitureBlock[] = Array.isArray(raw.muebles)
    ? raw.muebles.map((block, bIdx) => ({
        id:
          typeof block?.id === 'string' && block.id.trim()
            ? block.id
            : uid(`mueble-${bIdx}`),
        titulo: typeof block?.titulo === 'string' ? block.titulo : '',
        descripcion:
          typeof block?.descripcion === 'string' ? block.descripcion : '',
        incluirAccesorios: block?.incluirAccesorios !== false,
        accesorios: Array.isArray(block?.accesorios)
          ? block.accesorios.map((acc, aIdx) => ({
              id:
                typeof acc?.id === 'string' && acc.id.trim()
                  ? acc.id
                  : `acc-${Date.now()}-${bIdx}-${aIdx}`,
              articulo: typeof acc?.articulo === 'string' ? acc.articulo : '',
              incluye: acc?.incluye === 'No' ? 'No' : 'Sí',
              cantidadReferencia:
                typeof acc?.cantidadReferencia === 'string'
                  ? acc.cantidadReferencia
                  : '',
              visible: acc?.visible !== false,
            }))
          : createContractAccessoryRows(),
      }))
    : [];

  const normalizedTractos = Array.isArray(raw.tractosPago)
    ? raw.tractosPago.map((t, idx) => ({
        id:
          typeof t?.id === 'string' && t.id.trim()
            ? t.id
            : `tracto-${idx + 1}`,
        concepto: typeof t?.concepto === 'string' ? t.concepto : '',
        porcentaje: Number(t?.porcentaje) || 0,
        condicion: typeof t?.condicion === 'string' ? t.condicion : '',
      }))
    : base.tractosPago;

  const normalizedGarantias = Array.isArray(raw.garantias)
    ? raw.garantias.map((g, idx) => ({
        id:
          typeof g?.id === 'string' && g.id.trim()
            ? g.id
            : `garantia-${idx + 1}`,
        elemento: typeof g?.elemento === 'string' ? g.elemento : '',
        periodo: typeof g?.periodo === 'string' ? g.periodo : '',
      }))
    : base.garantias;

  return {
    ...base,
    ...raw,
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id
        : base.id,
    codigoContrato:
      typeof raw.codigoContrato === 'string' && raw.codigoContrato.trim()
        ? raw.codigoContrato.trim()
        : base.codigoContrato,
    fechaEmision:
      typeof raw.fechaEmision === 'string' && raw.fechaEmision.trim()
        ? raw.fechaEmision.trim()
        : base.fechaEmision,
    empresaRazonSocial:
      typeof raw.empresaRazonSocial === 'string' && raw.empresaRazonSocial.trim()
        ? raw.empresaRazonSocial
        : base.empresaRazonSocial,
    empresaCedulaJuridica:
      typeof raw.empresaCedulaJuridica === 'string' &&
      raw.empresaCedulaJuridica.trim()
        ? raw.empresaCedulaJuridica
        : base.empresaCedulaJuridica,
    empresaNombreComercial:
      typeof raw.empresaNombreComercial === 'string' &&
      raw.empresaNombreComercial.trim()
        ? raw.empresaNombreComercial
        : base.empresaNombreComercial,
    representanteNombre:
      typeof raw.representanteNombre === 'string' &&
      raw.representanteNombre.trim()
        ? raw.representanteNombre
        : base.representanteNombre,
    representanteCedula:
      typeof raw.representanteCedula === 'string' &&
      raw.representanteCedula.trim()
        ? raw.representanteCedula
        : base.representanteCedula,
    representanteDomicilio:
      typeof raw.representanteDomicilio === 'string' &&
      raw.representanteDomicilio.trim()
        ? raw.representanteDomicilio
        : base.representanteDomicilio,
    clausulaSegundaIntro: String(
      raw.clausulaSegundaIntro ?? base.clausulaSegundaIntro
    ).replace(/\bEL CONTRATISTA\b/g, 'OLMO'),
    clausulaCuartaInteresesMoratorios: String(
      raw.clausulaCuartaInteresesMoratorios ??
        base.clausulaCuartaInteresesMoratorios
    ).replace(/\bEL CONTRATISTA\b/g, 'OLMO'),
    muebles: normalizedMuebles,
    tractosPago: normalizedTractos,
    garantias: normalizedGarantias,
    additionalLogos: Array.isArray(raw.additionalLogos)
      ? raw.additionalLogos
      : [],
    montoTotalUsd: Number(raw.montoTotalUsd) || 0,
    interesMoratorioPorcentaje: Number(raw.interesMoratorioPorcentaje) || 3,
    horasGraciaMora: Number(raw.horasGraciaMora) || 48,
    diasAntelacionAviso: Number(raw.diasAntelacionAviso) || 2,
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
        ? raw.updatedAt
        : base.updatedAt,
  };
}

export function computeContractPaymentSummary(contract: ContractData): {
  rows: Array<ContractPaymentTract & { montoUsd: number }>;
  totalPorcentaje: number;
  totalUsd: number;
} {
  const totalBase = Number.isFinite(Number(contract.montoTotalUsd))
    ? Math.max(0, Number(contract.montoTotalUsd))
    : 0;
  const rows = (contract.tractosPago ?? []).map((t) => {
    const pct = Number.isFinite(Number(t.porcentaje))
      ? Math.max(0, Number(t.porcentaje))
      : 0;
    return {
      ...t,
      porcentaje: pct,
      montoUsd: Math.round(((totalBase * pct) / 100) * 100) / 100,
    };
  });
  const totalPorcentaje =
    Math.round(rows.reduce((sum, r) => sum + r.porcentaje, 0) * 100) / 100;
  const totalUsd =
    Math.round(rows.reduce((sum, r) => sum + r.montoUsd, 0) * 100) / 100;

  return { rows, totalPorcentaje, totalUsd };
}

export function formatUsdAmount(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}
