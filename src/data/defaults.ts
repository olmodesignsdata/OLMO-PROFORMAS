import {
  BankAccountInfo,
  CompanyInfo,
  LogoAsset,
  PaymentScheduleItem,
  ProductLineItem,
  ProformaData,
  ProformaType,
  SpecBlock,
  TerminoBlock,
} from '../types/proforma';

export const DEFAULT_OLMO_MAIN_LOGO_URL =
  'https://lh3.googleusercontent.com/d/1PlUDro7TJHTMOK5aUf031-8KxUNlrsbM';

export const DEFAULT_PROFORMAS_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbxV0ZS7mGZE-ZV_lqhkRDQXsJKzmAFvc3g8wtvE-VxUZP8UrS0G_JS_PNkU6ydwyzXT/exec';

export const DEFAULT_CLIENTS_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbw8Ws1QBeHUd0KnO81Ny2mgllT79Fc_H_zG4xUzFmXtjlQ3kIkAGjGkHYR0xLuI4MGWtg/exec';

export const DEFAULT_ARAN_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbzbjR0fhi7IZXLglPRBL2PBxuBleK7oGK9X3rHgAc8KiHQTZFkbsB5JRoLnY5vwpHWbyA/exec';

export const CONTRATOS_WEBAPP_URL =
  'https://script.google.com/macros/s/AKfycbzjerzJ2REjRticLkx5xBFSDCzMjeZzDNSO1liUamoFaffSc7bx2TN_RfM-16W1GeCV/exec';

export const DEFAULT_CONTRACTS_APPS_SCRIPT_URL = CONTRATOS_WEBAPP_URL;

export const CONTROL_PROYECTOS_WEBAPP_URL =
  'https://script.google.com/macros/s/AKfycbxWFa0_TGBzfSRSZrdAO_XQJSMvBKoErsj-Na3aehG1SWQ3P0CzHvWQPEX16du-4uy1AA/exec';

export const DEFAULT_PROFORMAS_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/18WAp3TD160gmYBA8L1q58Iw8-zb1V1gokJsTdnDWstQ/edit';
export const DEFAULT_CLIENTS_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1uoeux2P6FL7dAV_NRktj0V33WN043NpQJmetYDvvg3A/edit';
export const DEFAULT_SPECS_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1Sosw-nl5Nx_W2i1a-4TUmu97lxn2NrnFNnr6I1RQNqs/edit';
export const DEFAULT_CONTRACTS_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1ma4bd0UhRdwdy0KTVonxic__e-h39ocWOY0OJtvKV_8/edit?usp=sharing';
export const CONTROL_PROYECTOS_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1yYPMXTiQfxagy3pPpRXEozJSIlJtvCHvL1MnOof7U5s/edit?gid=0#gid=0';

export const COSTO_MODULACION_SHEET_ID =
  '19O40NwyzPcp6HMkh5B0A1Pw23AWb3tz-MIPpC5lLOI0';
export const COSTO_MODULACION_WEBAPP_URL =
  'https://script.google.com/macros/s/AKfycbz0H41FAm476REslcA1csIQA-txB-oLB2imYFd74F1FoMPWrM5GawI8gbK_YSJzEG7Y/exec';
export const COSTO_MODULACION_SHEET_URL =
  `https://docs.google.com/spreadsheets/d/${COSTO_MODULACION_SHEET_ID}/edit`;

export const DEFAULT_NOTAS_FINALES =
  'Para formalizar la orden de producción, sírvase remitir esta proforma firmada junto con el comprobante del primer pago al agente de ventas asigando';

export const DEFAULT_OLMO_MAIN_LOGO: LogoAsset = {
  id: 'default-olmo-bn',
  name: 'OLMO B.N.',
  dataUrl: DEFAULT_OLMO_MAIN_LOGO_URL,
  width: 320,
  height: 92,
};

export interface PresetFooterLogo {
  id: string;
  name: string;
  dataUrl: string;
}

export const PRESET_FOOTER_LOGOS: PresetFooterLogo[] = [
  {
    id: 'preset-blanco',
    name: 'BLANCO',
    dataUrl: '/assets/aistudio/BLANCO_LOGO_918328b2.png',
  },
  {
    id: 'preset-duravit',
    name: 'DURAVIT',
    dataUrl: '/assets/aistudio/DURAVIT_LOGO_68069fa1.png',
  },
  {
    id: 'preset-exterpark',
    name: 'Exterpark',
    dataUrl: '/assets/aistudio/EXTERPARK_LOGO_9981ee1a.png',
  },
  {
    id: 'preset-konkretus',
    name: 'KONKRETUS',
    dataUrl: '/assets/aistudio/KONKRETUS_LOGO_2ca9b78e.png',
  },
  {
    id: 'preset-rubinet',
    name: 'The Rubinet',
    dataUrl: '/assets/aistudio/THE_RUBINET_LOGO_a18a3f24.png',
  },
  {
    id: 'preset-yvyra',
    name: 'YVYRA',
    dataUrl: '/assets/aistudio/YVYRA_LOGO_26cd207e.png',
  },
  {
    id: 'preset-aran-cucine',
    name: 'ARAN CUCINE',
    dataUrl: '/assets/aistudio/ARAN_COCINE_LOGO_264220ad.png',
  },
];

export const INITIAL_CONSECUTIVO = 2800;

export const PROFORMA_TYPE_OPTIONS: Array<{
  value: ProformaType;
  label: string;
  detailHeading: string;
}> = [
  {
    value: 'mobiliario',
    label: 'Mobiliario',
    detailHeading: 'DETALLE DE MOBILIARIO Y ALCANCE',
  },
  {
    value: 'puertas',
    label: 'Puertas',
    detailHeading: 'DETALLE DE PUERTAS Y ALCANCE',
  },
  {
    value: 'griferia',
    label: 'Grifería y Losa Sanitaria',
    detailHeading: 'DETALLE DE GRIFERÍA Y LOSA SANITARIA',
  },
  {
    value: 'cielos_pisos',
    label: 'Cielos o Pisos',
    detailHeading: 'DETALLE DE CIELOS / PISOS Y ALCANCE',
  },
  {
    value: 'accesorios_otros',
    label: 'Accesorios/Otros',
    detailHeading: 'DETALLE DE ACCESORIOS Y OTROS',
  },
];

export function getProformaTypeMeta(type?: ProformaType) {
  return (
    PROFORMA_TYPE_OPTIONS.find((opt) => opt.value === type) ??
    PROFORMA_TYPE_OPTIONS[0]
  );
}

export function getDefaultShowImageColumn(type?: ProformaType): boolean {
  return type === 'griferia' || type === 'cielos_pisos';
}

export function resolveShowProductImageColumn(
  data?: Pick<ProformaData, 'proformaType' | 'showProductImageColumn'> | null
): boolean {
  if (typeof data?.showProductImageColumn === 'boolean') {
    return data.showProductImageColumn;
  }
  return getDefaultShowImageColumn(data?.proformaType ?? 'mobiliario');
}

export const CURRENCY_OPTIONS = [
  'USD ($)',
  'CRC (₡)',
  'EUR (€)',
];

export const DEFAULT_COMPANY_INFO: CompanyInfo = {
  nombreComercial: 'Olmo',
  razonSocial: 'G FIVE CO SRL',
  cedulaJuridica: '3-102-911183',
  telefono: '6032-5000',
  correo: '',
  direccion: 'Santa Ana, San José. Costa Rica',
  sitioWeb: '',
};

export function normalizeCompanyDefaults(
  raw?: Partial<CompanyInfo> | null
): CompanyInfo {
  const resolveField = (
    rawVal: string | undefined,
    isLegacyFn: (trimmed: string) => boolean,
    defaultVal: string
  ): string => {
    if (rawVal === undefined || rawVal === null) return defaultVal;
    const trimmed = String(rawVal).trim();
    if (trimmed === '') return '';
    if (isLegacyFn(trimmed)) return defaultVal;
    return String(rawVal);
  };

  return {
    nombreComercial: resolveField(
      raw?.nombreComercial,
      (v) => v === 'OLMO',
      DEFAULT_COMPANY_INFO.nombreComercial
    ),
    razonSocial: resolveField(
      raw?.razonSocial,
      (v) => /^olmo\s+dise[nñ]o\s+y\s+mobiliario(\s+s\.?a\.?)?$/i.test(v),
      DEFAULT_COMPANY_INFO.razonSocial
    ),
    cedulaJuridica: resolveField(
      raw?.cedulaJuridica,
      (v) => v === '3-101-000000',
      DEFAULT_COMPANY_INFO.cedulaJuridica
    ),
    telefono: resolveField(
      raw?.telefono,
      (v) => v === '2222-0000' || v === '2200-0000',
      DEFAULT_COMPANY_INFO.telefono
    ),
    correo: resolveField(
      raw?.correo,
      (v) => /^proyectos@olmodiseno\.com$/i.test(v),
      DEFAULT_COMPANY_INFO.correo
    ),
    sitioWeb: resolveField(
      raw?.sitioWeb,
      (v) => /^(https?:\/\/)?(www\.)?olmodiseno\.com\/?$/i.test(v),
      DEFAULT_COMPANY_INFO.sitioWeb
    ),
    direccion: resolveField(
      raw?.direccion,
      (v) => /^escaz[uú],?\s*san\s+jos[eé],?\s*costa\s+rica$/i.test(v),
      DEFAULT_COMPANY_INFO.direccion
    ),
  };
}

export const DEFAULT_BANK_ACCOUNT: BankAccountInfo = {
  entidadBancaria: 'Banco Promerica',
  nombre: 'G FIVE CO SRL',
  cedulaJuridica: '3-102-911183',
  moneda: 'Dólares (USD)',
  cuenta: '#40000006739441',
  cuentaIban: 'CR25011610400067394410',
};

export const DEFAULT_PAYMENT_SCHEDULE: PaymentScheduleItem[] = [
  {
    id: 'pago-1',
    concepto: '1er Pago — Formalización y Orden de Producción',
    porcentaje: 60,
  },
  {
    id: 'pago-2',
    concepto: '2do Pago — Avance de Fabricación / Entrega en Sitio',
    porcentaje: 30,
  },
  {
    id: 'pago-3',
    concepto: '3er Pago — Finalización de Instalación y Recepción',
    porcentaje: 10,
  },
  {
    id: 'pago-4',
    concepto: '4to Pago — Adicional / Ajuste (Opcional)',
    porcentaje: 0,
  },
];

export const DEFAULT_TERMINOS_CONDICIONES = `1. VALIDEZ DE LA PROFORMA: La presente cotización tiene una validez de 15 días naturales a partir de su fecha de emisión. Transcurrido este plazo, precios, disponibilidad de materiales y plazos de entrega quedan sujetos a revisión.

2. FORMALIZACIÓN Y PLAZO DE ENTREGA: El proyecto inicia formalmente una vez recibido el primer pago según el desglose establecido, la aprobación escrita de planos constructivos finales y la confirmación de acabados en sitio. El plazo estimado de fabricación e instalación se coordina según cronograma de obra (mobiliario nacional: 6 a 8 semanas; mobiliario importado línea europea: 14 a 16 semanas tras aprobación final).

3. RECTIFICACIÓN DE MEDIDAS EN SITIO: Las medidas definitivas serán verificadas en obra por nuestro equipo técnico únicamente cuando el espacio cuente con paredes repelladas/pintadas, pisos instalados y puntos eléctricos/hidráulicos definidos. Cualquier cambio posterior en obra civil que altere dimensiones aprobadas podrá generar ajustes de costo y tiempo.

4. ACCESOS, RESGUARDO Y CONDICIONES DE INSTALACIÓN: El cliente garantizará el libre acceso al inmueble, disponibilidad de energía eléctrica, iluminación, elevador de carga (si aplica) y condiciones limpias, secas y libres de polvo de obra gris durante los días de montaje.

5. MODIFICACIONES Y EXTRAS: Cualquier variación en diseño, distribución interna, accesorios o acabados solicitada después de emitida la orden de producción deberá aprobarse mediante adenda y se cotizará por separado.

6. ALMACENAJE: Si el mobiliario está listo para entrega según fecha acordada y el sitio no reúne condiciones para instalar por causas ajenas a OLMO, se otorgarán 15 días de bodegaje sin costo; posteriormente aplicará un cargo mensual de almacenaje y seguro.

7. GARANTÍA: OLMO otorga garantía de 2 años por defectos de fabricación e instalación en condiciones normales de uso residencial, y traslada la garantía de fábrica en herrajes europeos. No cubre daños por humedad excesiva, filtraciones, golpes, uso indebido o intervención de terceros.`;

export const DEFAULT_TERMINO_BLOCKS: TerminoBlock[] = [
  {
    id: 'term-general',
    titulo: '',
    subtitulo: '',
    contenido: DEFAULT_TERMINOS_CONDICIONES,
    tipoCotizacion: 'General',
  },
];

export function joinTerminosBlocksToString(
  blocks?: TerminoBlock[] | null
): string {
  if (!Array.isArray(blocks) || blocks.length === 0) return '';
  return blocks
    .map((b) => {
      const head = [b.titulo?.trim(), b.subtitulo?.trim()]
        .filter(Boolean)
        .join(' — ');
      const body = String(b.contenido ?? '').trim();
      if (head && body) return `${head}\n${body}`;
      return head || body;
    })
    .filter(Boolean)
    .join('\n\n');
}

export function resolveTerminosBlocks(
  data?: Pick<ProformaData, 'terminosCondiciones' | 'terminosBlocks'> | null
): TerminoBlock[] {
  if (Array.isArray(data?.terminosBlocks)) {
    return data.terminosBlocks.map((b, idx) => ({
      id: typeof b?.id === 'string' && b.id.trim() ? b.id : `term-${idx + 1}`,
      titulo: String(b?.titulo ?? ''),
      subtitulo: String(b?.subtitulo ?? ''),
      contenido: String(b?.contenido ?? ''),
      ...(typeof b?.tipoCotizacion === 'string' && b.tipoCotizacion.trim()
        ? { tipoCotizacion: b.tipoCotizacion.trim() }
        : {}),
    }));
  }
  const raw = String(data?.terminosCondiciones ?? '');
  if (!raw.trim()) return [];
  return [
    {
      id: 'term-legacy-1',
      titulo: '',
      subtitulo: '',
      contenido: raw,
    },
  ];
}

export const DEFAULT_SPEC_BLOCKS: SpecBlock[] = [
  {
    id: 'spec-general',
    titulo: 'Mobiliario General — Fabricación Arquitectónica Nacional',
    subtitulo: 'Estructuras, tableros, cantos y herrajes',
    contenido: `• Cascos y estructuras interiores: Tablero aglomerado melamínico hidrófugo (resistente a la humedad) de 18 mm de espesor, alta densidad, con respaldo de 6 mm ranurado y fijado estructuralmente.
• Frentes y puertas: Tablero MDF o MDP laminado / termolaminado / enchapado según selección del proyecto, con enchapado de cantos en PVC de 1.0 mm a 2.0 mm adherido mediante termo-fusión PUR para sellado perimetral contra humedad.
• Herrajes y sistemas de movimiento: Bisagras de cazoleta 110° con cierre suave integrado y regulación tridimensional; correderas telescópicas ocultas de extracción total con amortiguación (capacidad 30–40 kg según módulo), marca Blum, Häfele o equivalente europeo.
• Zócalos y nivelación: Patas regulables de PVC de alta resistencia con zócalo desmontable en aluminio anodizado o PVC con sello inferior guarda-polvo.`,
  },
  {
    id: 'spec-aran',
    titulo: 'Línea Europea — Sistema Modular Tipo Aran Cucine',
    subtitulo: 'Acabados importados, frentes técnicos y accesorios',
    contenido: `• Módulos importados de fábrica italiana bajo estándares de calidad ISO 9001 y certificación ecológica E1 de bajas emisiones.
• Frentes disponibles en acabados lacado mate/brillante, PET anti-huella, laminado Fenix NTM o chapa de madera natural tratada, con tiradores integrados tipo gola en aluminio anodizado o apertura push-to-open.
• Cajoneras metálicas de pared delgada con laterales en acabado antracita/titanio, organizadores modulares internos y alfombrillas antideslizantes.
• Integración preparada para iluminación LED lineal empotrada (3000K cálido) con perfil difusor en aluminio y encendido por sensor o interruptor (fuentes y luminarias incluidas únicamente cuando se especifique en el ítem).`,
  },
  {
    id: 'spec-tecnicas',
    titulo: 'Secciones Técnicas, Previas de Obra y Exclusiones',
    subtitulo: 'Alcance de suministros y responsabilidades en sitio',
    contenido: `• Exclusiones generales (salvo indicación expresa en la descripción del ítem): Sobres de cuarzo, granito, mármol o porcelánico; salpicaderos de piedra; electrodomésticos, campanas, fregaderos, grifería, trituradores y accesorios decorativos.
• Previas e instalaciones: Toda acometida eléctrica (110V/220V), iluminación de techo, tubería de agua potable, desagües, ductos de extracción y nivelación de pisos/paredes a plomo deben ser ejecutados por el contratista de obra civil antes de la instalación del mobiliario.
• Sellado sanitario y acabados finales: Incluye ajuste fino de puertas/cajones, colocación de tiradores suministrados y limpieza básica del mobiliario instalado.`,
  },
];

export function createEmptyProductLine(
  proformaType: ProformaType = 'mobiliario'
): ProductLineItem {
  return {
    id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    producto: '',
    descripcion: '',
    cantidad: 1,
    unidad: proformaType === 'cielos_pisos' ? 'm²' : 'und(s)',
    valor: 0,
    valorUnitario: 0,
    imagen: '',
  };
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createInitialProforma(consecutivo: number, isBlank = false): ProformaData {
  const today = getTodayISO();
  return {
    id: `prof-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    consecutivo,
    proformaType: 'mobiliario',
    showProductImageColumn: false,
    company: { ...DEFAULT_COMPANY_INFO },
    additionalLogos: [],
    clientProject: {
      cliente: isBlank ? '' : '',
      contacto: '',
      telefono: '',
      correo: '',
      ubicacion: '',
      proyecto: '',
      fecha: today,
      validez: '15 Días',
      moneda: 'USD ($)',
    },
    items: [createEmptyProductLine('mobiliario')],
    visualReferences: [],
    taxRate: 13,
    terminosCondiciones: DEFAULT_TERMINOS_CONDICIONES,
    terminosBlocks: DEFAULT_TERMINO_BLOCKS.map((b) => ({ ...b })),
    specBlocks: DEFAULT_SPEC_BLOCKS.map((b) => ({ ...b })),
    bankAccount: { ...DEFAULT_BANK_ACCOUNT },
    paymentSchedule: DEFAULT_PAYMENT_SCHEDULE.map((p) => ({ ...p })),
    signatures: {
      representanteTitulo: 'FIRMA REPRESENTANTE OLMO',
      representanteNombre: 'Dirección Comercial · OLMO Diseño & Mobiliario',
      clienteTitulo: 'FIRMA CLIENTE',
      clienteNombre: '',
    },
    notasFinales: DEFAULT_NOTAS_FINALES,
    seguimiento: {
      stage: 'En proceso',
      notes: [],
      reminders: [],
      isDefinitive: true,
      updatedAt: new Date().toISOString(),
    },
    updatedAt: new Date().toISOString(),
  };
}
