import {
  DEFAULT_NOTAS_FINALES,
  DEFAULT_PAYMENT_SCHEDULE,
  DEFAULT_SPEC_BLOCKS,
  DEFAULT_TERMINOS_CONDICIONES,
  getDefaultShowImageColumn,
  getProformaTypeMeta,
} from '../data/defaults';
import {
  ComputedTotals,
  DocumentTranslationOptions,
  ProformaData,
  ProformaType,
} from '../types/proforma';

export const DEFAULT_DOCUMENT_TRANSLATION_OPTIONS: DocumentTranslationOptions = {
  language: 'es',
  forceEnglishAll: false,
};

export function isEnglishDocument(
  options?: DocumentTranslationOptions
): boolean {
  return Boolean(options && (options.language === 'en' || options.forceEnglishAll));
}

export interface PreviewDocLabels {
  isEnglish: boolean;
  proformaBadge: string;
  numberPrefix: string;
  issueDateLabel: string;
  validityLabel: string;
  currencyLabel: string;
  clientSectionTitle: string;
  clientLabel: string;
  projectLabel: string;
  contactLabel: string;
  phoneEmailLabel: string;
  locationLabel: string;
  detailHeading: string;
  columnHeaders: string[];
  emptyItemsNotice: string;
  summaryTotalUnitsPrefix: string;
  subtotalLabel: string;
  taxLabelPrefix: string;
  totalLabel: string;
  visualRefsBadge: string;
  visualRefsSubtitle: string;
  imagesCountLabel: string;
  visualRefsSectionTitle: string;
  visualRefsIntroPrefix: string;
  visualRefsIntroProject: string;
  visualRefsIntroClient: string;
  referenceFallbackPrefix: string;
  termsBadge: string;
  termsSubtitle: string;
  termsSectionTitle: string;
  specsSectionTitle: string;
  bankBadge: string;
  bankSubtitle: string;
  bankSectionTitle: string;
  bankEntityLabel: string;
  bankHolderLabel: string;
  bankIdLabel: string;
  bankCurrencyLabel: string;
  bankAccountLabel: string;
  bankIbanLabel: string;
  paymentSectionTitle: string;
  paymentConceptHeader: string;
  paymentAmountHeader: string;
  paymentTotalRow: string;
  formalizationTitle: string;
  clientSignatureFallback: string;
  repSignatureFallback: string;
  signatureSubLabel: string;
  footerLegalIdLabel: string;
  footerPhoneLabel: string;
  pageLabel: string;
  ofLabel: string;
  thumbProforma: string;
  thumbVisualRefs: string;
  thumbTermsSpecs: string;
  thumbBankSignatures: string;
  noDataDash: string;
  pdfFilePrefix: string;
}

const ENGLISH_DETAIL_HEADINGS: Record<ProformaType, string> = {
  mobiliario: 'FURNITURE & SCOPE DETAILS',
  puertas: 'DOORS & SCOPE DETAILS',
  griferia: 'FAUCETS & SANITARYWARE DETAILS',
  cielos_pisos: 'CEILINGS / FLOORING & SCOPE DETAILS',
  accesorios_otros: 'ACCESSORIES & OTHER ITEMS DETAILS',
};

function buildColumnHeaders(
  proformaType: ProformaType,
  en: boolean,
  showImageColumn: boolean,
  showAcabadoColumn = false
): string[] {
  const firstCol = (() => {
    if (proformaType === 'griferia') return en ? 'PRODUCT CODE' : 'CÓDIGO PRODUCTO';
    if (proformaType === 'cielos_pisos') return en ? 'SPACE' : 'ESPACIO';
    return en ? 'PRODUCT' : 'PRODUCTO';
  })();

  const descCol = (() => {
    if (proformaType === 'cielos_pisos') return en ? 'FINISH' : 'ACABADO';
    return en ? 'DESCRIPTION' : 'DESCRIPCIÓN';
  })();

  const qtyCol = en ? 'QTY' : 'CANTIDAD';
  const valCol = en ? 'VALUE' : 'VALOR';

  const cols: string[] = [firstCol];
  if (showImageColumn) cols.push(en ? 'IMAGE' : 'IMAGEN');
  if (showAcabadoColumn) cols.push(en ? 'FINISH' : 'ACABADO');
  cols.push(descCol, qtyCol, valCol);
  return cols;
}

export function getPreviewDocLabels(
  proformaType: ProformaType = 'mobiliario',
  options?: DocumentTranslationOptions,
  showImageColumn?: boolean,
  showAcabadoColumn?: boolean
): PreviewDocLabels {
  const en = isEnglishDocument(options);
  const includeImage =
    typeof showImageColumn === 'boolean'
      ? showImageColumn
      : getDefaultShowImageColumn(proformaType);
  const includeAcabado = showAcabadoColumn === true;
  if (!en) {
    const typeMeta = getProformaTypeMeta(proformaType);
    return {
      isEnglish: false,
      proformaBadge: 'PROFORMA',
      numberPrefix: 'Nº',
      issueDateLabel: 'FECHA DE EMISIÓN',
      validityLabel: 'VALIDEZ',
      currencyLabel: 'MONEDA',
      clientSectionTitle: 'DATOS DEL CLIENTE Y PROYECTO',
      clientLabel: 'Cliente',
      projectLabel: 'Proyecto',
      contactLabel: 'Contacto',
      phoneEmailLabel: 'Teléfono / Correo',
      locationLabel: 'Ubicación',
      detailHeading: typeMeta.detailHeading,
      columnHeaders: buildColumnHeaders(proformaType, false, includeImage, includeAcabado),
      emptyItemsNotice: 'Aún no hay ítems registrados en esta cotización.',
      summaryTotalUnitsPrefix:
        proformaType === 'cielos_pisos'
          ? 'Área total'
          : proformaType === 'puertas'
            ? 'Total puertas'
            : 'Total ítems',
      subtotalLabel: 'Subtotal',
      taxLabelPrefix: 'IVA',
      totalLabel: 'TOTAL',
      visualRefsBadge: 'REFERENCIAS VISUALES Y ALCANCE GRÁFICO',
      visualRefsSubtitle: 'Soporte visual de materiales y diseño',
      imagesCountLabel: 'Imágenes',
      visualRefsSectionTitle: 'REFERENCIAS VISUALES',
      visualRefsIntroPrefix: 'Imágenes de referencia gráfica adjuntas para',
      visualRefsIntroProject: 'el proyecto',
      visualRefsIntroClient: 'la cotización de',
      referenceFallbackPrefix: 'Referencia',
      termsBadge: 'TÉRMINOS, CONDICIONES Y ESPECIFICACIONES',
      termsSubtitle: 'Alcance técnico y condiciones comerciales',
      termsSectionTitle: 'TÉRMINOS Y CONDICIONES',
      specsSectionTitle: 'ESPECIFICACIONES TÉCNICAS Y ALCANCE',
      bankBadge: 'DESGLOSE DE PAGOS, CUENTA BANCARIA Y FORMALIZACIÓN',
      bankSubtitle: 'Información financiera y aceptación de proforma',
      bankSectionTitle: 'DATOS BANCARIOS PARA TRANSFERENCIA',
      bankEntityLabel: 'Entidad Bancaria',
      bankHolderLabel: 'A nombre de',
      bankIdLabel: 'Cédula Jurídica',
      bankCurrencyLabel: 'Moneda',
      bankAccountLabel: 'Cuenta',
      bankIbanLabel: 'Cuenta IBAN',
      paymentSectionTitle: 'DESGLOSE DE PAGOS',
      paymentConceptHeader: 'CONCEPTO / HITO',
      paymentAmountHeader: 'MONTO',
      paymentTotalRow: 'TOTAL PROGRAMADO',
      formalizationTitle: 'NOTA DE FORMALIZACIÓN',
      clientSignatureFallback: 'FIRMA CLIENTE',
      repSignatureFallback: 'FIRMA REPRESENTANTE OLMO',
      signatureSubLabel: 'Nombre y Firma',
      footerLegalIdLabel: 'Céd. Jur.',
      footerPhoneLabel: 'Tel.',
      pageLabel: 'Página',
      ofLabel: 'de',
      thumbProforma: 'Proforma',
      thumbVisualRefs: 'Ref. Visuales',
      thumbTermsSpecs: 'Términos y Espec.',
      thumbBankSignatures: 'Pagos y Firmas',
      noDataDash: '—',
      pdfFilePrefix: 'Proforma',
    };
  }

  return {
    isEnglish: true,
    proformaBadge: 'PROFORMA QUOTATION',
    numberPrefix: 'No.',
    issueDateLabel: 'ISSUE DATE',
    validityLabel: 'VALIDITY',
    currencyLabel: 'CURRENCY',
    clientSectionTitle: 'CLIENT & PROJECT DETAILS',
    clientLabel: 'Client',
    projectLabel: 'Project',
    contactLabel: 'Contact',
    phoneEmailLabel: 'Phone / Email',
    locationLabel: 'Location',
    detailHeading: ENGLISH_DETAIL_HEADINGS[proformaType] ?? ENGLISH_DETAIL_HEADINGS.mobiliario,
    columnHeaders: buildColumnHeaders(proformaType, true, includeImage, includeAcabado),
    emptyItemsNotice: 'No items registered in this quotation yet.',
    summaryTotalUnitsPrefix:
      proformaType === 'cielos_pisos'
        ? 'Total area'
        : proformaType === 'puertas'
          ? 'Total doors'
          : 'Total items',
    subtotalLabel: 'Subtotal',
    taxLabelPrefix: 'VAT',
    totalLabel: 'TOTAL',
    visualRefsBadge: 'VISUAL REFERENCES & GRAPHIC SCOPE',
    visualRefsSubtitle: 'Visual material and design reference support',
    imagesCountLabel: 'Images',
    visualRefsSectionTitle: 'VISUAL REFERENCES',
    visualRefsIntroPrefix: 'Attached graphic reference images for',
    visualRefsIntroProject: 'project',
    visualRefsIntroClient: 'client quotation',
    referenceFallbackPrefix: 'Reference',
    termsBadge: 'TERMS, CONDITIONS & SPECIFICATIONS',
    termsSubtitle: 'Technical scope and commercial conditions',
    termsSectionTitle: 'TERMS AND CONDITIONS',
    specsSectionTitle: 'TECHNICAL SPECIFICATIONS & SCOPE',
    bankBadge: 'PAYMENT SCHEDULE, BANK DETAILS & FORMALIZATION',
    bankSubtitle: 'Financial information and quotation acceptance',
    bankSectionTitle: 'BANK DETAILS FOR WIRE TRANSFERS',
    bankEntityLabel: 'Bank Entity',
    bankHolderLabel: 'Account Holder',
    bankIdLabel: 'Corporate ID',
    bankCurrencyLabel: 'Currency',
    bankAccountLabel: 'Account Number',
    bankIbanLabel: 'IBAN Account',
    paymentSectionTitle: 'PAYMENT SCHEDULE',
    paymentConceptHeader: 'CONCEPT / MILESTONE',
    paymentAmountHeader: 'AMOUNT',
    paymentTotalRow: 'TOTAL SCHEDULED',
    formalizationTitle: 'FORMALIZATION NOTE',
    clientSignatureFallback: 'CLIENT SIGNATURE',
    repSignatureFallback: 'OLMO REPRESENTATIVE SIGNATURE',
    signatureSubLabel: 'Name & Signature',
    footerLegalIdLabel: 'Tax ID',
    footerPhoneLabel: 'Tel.',
    pageLabel: 'Page',
    ofLabel: 'of',
    thumbProforma: 'Quotation',
    thumbVisualRefs: 'Visual Refs',
    thumbTermsSpecs: 'Terms & Specs',
    thumbBankSignatures: 'Payments & Sign.',
    noDataDash: '—',
    pdfFilePrefix: 'Proforma_EN',
  };
}

const DEFAULT_TERMINOS_EN = `1. QUOTATION VALIDITY: This quotation is valid for 15 calendar days from its issue date. After this period, prices, material availability, and delivery lead times are subject to review.

2. FORMALIZATION AND DELIVERY LEAD TIME: The project formally begins upon receipt of the first payment according to the established schedule, written approval of final construction drawings, and on-site finish confirmation. Estimated manufacturing and installation lead time is coordinated according to the construction schedule (local cabinetry: 6 to 8 weeks; European imported line: 14 to 16 weeks after final approval).

3. ON-SITE MEASUREMENT VERIFICATION: Final dimensions will be verified on site by our technical team only once walls are plastered/painted, flooring is installed, and electrical/plumbing points are defined. Any subsequent civil-work changes altering approved dimensions may result in cost and schedule adjustments.

4. ACCESS, PROTECTION & INSTALLATION CONDITIONS: The client shall ensure unobstructed site access, electrical power, adequate lighting, freight elevator access (if applicable), and clean, dry, dust-free conditions during installation days.

5. MODIFICATIONS AND EXTRAS: Any changes in design, internal layout, accessories, or finishes requested after the production order is issued must be approved via addendum and quoted separately.

6. STORAGE: If cabinetry is ready for delivery on the agreed date and the site is not ready for installation due to reasons beyond OLMO's control, 15 days of complimentary storage will be provided; thereafter, a monthly storage and insurance fee will apply.

7. WARRANTY: OLMO provides a 2-year warranty against manufacturing and installation defects under normal residential use, and transfers the manufacturer warranty on European hardware. This does not cover damage caused by excessive moisture, water leaks, impacts, misuse, or third-party intervention.`;

const DEFAULT_SPEC_BLOCKS_EN: Record<
  string,
  { titulo: string; subtitulo: string; contenido: string }
> = {
  [DEFAULT_SPEC_BLOCKS[0].titulo]: {
    titulo: 'General Cabinetry — Local Architectural Manufacturing',
    subtitulo: 'Carcasses, boards, edge banding, and hardware',
    contenido: `• Carcasses and interior structures: 18 mm moisture-resistant melamine particleboard, high density, with 6 mm grooved and structurally secured back panels.
• Fronts and doors: Laminated / thermofoil / veneered MDF or MDP board per project selection, with 1.0 mm to 2.0 mm PVC edge banding applied using PUR hot-melt sealing for perimeter moisture protection.
• Hardware and motion systems: 110° concealed cup hinges with integrated soft-close and three-way adjustment; full-extension concealed telescopic drawer runners with soft-close damping (30–40 kg capacity per module), Blum, Häfele, or European equivalent.
• Toe-kicks and leveling: Heavy-duty adjustable PVC legs with removable anodized aluminum or PVC toe-kick featuring a bottom dust-seal gasket.`,
  },
  [DEFAULT_SPEC_BLOCKS[1].titulo]: {
    titulo: 'European Line — Aran Cucine Modular System',
    subtitulo: 'Imported finishes, technical fronts, and accessories',
    contenido: `• Modules imported from Italian factory under ISO 9001 quality standards and E1 low-emission ecological certification.
• Fronts available in matte/gloss lacquer, anti-fingerprint PET, Fenix NTM laminate, or treated natural wood veneer, with integrated anodized aluminum Gola channel profiles or push-to-open mechanisms.
• Slim-wall metal drawer systems with anthracite/titanium side finishes, internal modular organizers, and non-slip mats.
• Pre-configured integration for recessed linear LED lighting (3000K warm) with aluminum diffuser profile and sensor or switch control (power supplies and fixtures included only when specified in the item).`,
  },
  [DEFAULT_SPEC_BLOCKS[2].titulo]: {
    titulo: 'Technical Sections, Site Pre-Requirements & Exclusions',
    subtitulo: 'Supply scope and on-site responsibilities',
    contenido: `• General exclusions (unless expressly indicated in the item description): Quartz, granite, marble, or porcelain countertops; stone backsplashes; appliances, range hoods, sinks, faucets, garbage disposals, and decorative accessories.
• Site pre-requirements and utilities: All electrical wiring (110V/220V), ceiling lighting, potable water supply lines, drains, exhaust ducts, and plumb/level floor and wall preparation must be completed by the civil contractor prior to furniture installation.
• Sanitary sealing and final finishes: Includes fine alignment of doors/drawers, installation of supplied handles/pulls, and basic cleaning of installed cabinetry.`,
  },
};

const DEFAULT_NOTAS_FINALES_EN =
  'To formalize the production order, please submit this signed proforma quotation along with the first payment receipt to your assigned sales representative.';

const DEFAULT_PAYMENT_EN: Record<string, string> = {
  [DEFAULT_PAYMENT_SCHEDULE[0].concepto]: '1st Payment — Formalization & Production Order',
  [DEFAULT_PAYMENT_SCHEDULE[1].concepto]: '2nd Payment — Manufacturing Progress / Site Delivery',
  [DEFAULT_PAYMENT_SCHEDULE[2].concepto]: '3rd Payment — Installation Completion & Sign-Off',
  [DEFAULT_PAYMENT_SCHEDULE[3].concepto]: '4th Payment — Additional / Adjustment (Optional)',
};

// Unicode-safe boundaries so Spanish accented letters (á, é, í, ó, ú, ü, ñ)
// are properly treated as word characters unlike JS `\b`.
const WB_START = '(?<![A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9])';
const WB_END = '(?![A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9])';

function buildBoundaryRegex(patternSource: string): RegExp {
  return new RegExp(`${WB_START}(?:${patternSource})${WB_END}`, 'gi');
}

function stripDiacritics(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function stripAccentsKeepN(input: string): string {
  return input
    .replace(/[áàäâ]/gi, (m) => (m === m.toUpperCase() ? 'A' : 'a'))
    .replace(/[éèëê]/gi, (m) => (m === m.toUpperCase() ? 'E' : 'e'))
    .replace(/[íìïî]/gi, (m) => (m === m.toUpperCase() ? 'I' : 'i'))
    .replace(/[óòöô]/gi, (m) => (m === m.toUpperCase() ? 'O' : 'o'))
    .replace(/[úùüû]/gi, (m) => (m === m.toUpperCase() ? 'U' : 'u'));
}

function preserveCase(source: string, target: string): string {
  if (!source) return target;
  const trimmedSource = source.trim();
  const hasUpper = /[A-ZÁÉÍÓÚÜÑ]/.test(trimmedSource);
  const hasLower = /[a-záéíóúüñ]/.test(trimmedSource);
  if (hasUpper && !hasLower) {
    return target.toUpperCase();
  }
  const firstLetterMatch = trimmedSource.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/);
  if (firstLetterMatch) {
    if (/[A-ZÁÉÍÓÚÜÑ]/.test(firstLetterMatch[0])) {
      return target.charAt(0).toUpperCase() + target.slice(1);
    }
    // Source starts lowercase: lowercase target's first letter unless it starts with a proper noun / acronym
    if (
      !/^(?:[A-Z]{2,}|Blum|Gola|OLMO|Aran|Cucine|Fenix|Häfele|European|Italian|Costa|San|Santa|US\b)/.test(
        target
      )
    ) {
      return target.charAt(0).toLowerCase() + target.slice(1);
    }
  }
  return target;
}

type PhraseRule = {
  regex: RegExp;
  replace: string | ((match: string, ...groups: string[]) => string);
};

function makePhraseRule(
  patternSource: string,
  replacement: string | ((match: string, ...groups: string[]) => string)
): PhraseRule {
  return {
    regex: buildBoundaryRegex(patternSource),
    replace: replacement,
  };
}

// Ordered from longest / most specific phrases down to shorter phrases.
// Accented letters accept both accented and unaccented user spelling.
const EXACT_PHRASE_RULES: PhraseRule[] = [
  makePhraseRule('Dirección Comercial\\s*·\\s*OLMO Diseño\\s*&\\s*Mobiliario', 'Commercial Management · OLMO Design & Furniture'),
  makePhraseRule('FIRMA REPRESENTANTE OLMO', 'OLMO REPRESENTATIVE SIGNATURE'),
  makePhraseRule('FIRMA CLIENTE', 'CLIENT SIGNATURE'),
  makePhraseRule('D[oó]lares\\s*\\(USD\\)', 'US Dollars (USD)'),
  makePhraseRule('Colones\\s*\\(CRC\\)', 'Costa Rican Colones (CRC)'),
  makePhraseRule('Euros\\s*\\(EUR\\)', 'Euros (EUR)'),
  makePhraseRule('Santa Ana,\\s*San Jos[eé]\\.\\s*Costa Rica', 'Santa Ana, San José. Costa Rica'),

  // Payment schedule & durations
  makePhraseRule('(\\d+)\\s*d[ií]as\\s*naturales', (m, n) => preserveCase(m, `${n} calendar days`)),
  makePhraseRule('(\\d+)\\s*d[ií]as\\s*h[aá]biles', (m, n) => preserveCase(m, `${n} business days`)),
  makePhraseRule('(\\d+)\\s*d[ií]as', (m, n) => preserveCase(m, `${n} days`)),
  makePhraseRule('(\\d+)\\s*semanas', (m, n) => preserveCase(m, `${n} weeks`)),
  makePhraseRule('(\\d+)\\s*meses', (m, n) => preserveCase(m, `${n} months`)),
  makePhraseRule('(\\d+)\\s*a[ñn]os?', (m, n) => preserveCase(m, Number(n) === 1 ? `${n} year` : `${n} years`)),
  makePhraseRule('1er Pago', '1st Payment'),
  makePhraseRule('2do Pago', '2nd Payment'),
  makePhraseRule('3er Pago', '3rd Payment'),
  makePhraseRule('4to Pago', '4th Payment'),
  makePhraseRule('Formalizaci[oó]n y Orden de Producci[oó]n', 'Formalization & Production Order'),
  makePhraseRule('Avance de Fabricaci[oó]n', 'Manufacturing Progress'),
  makePhraseRule('Entrega en Sitio', 'Site Delivery'),
  makePhraseRule('Finalizaci[oó]n de Instalaci[oó]n y Recepci[oó]n', 'Installation Completion & Sign-Off'),
  makePhraseRule('Adicional\\s*\\/\\s*Ajuste\\s*\\(Opcional\\)', 'Additional / Adjustment (Optional)'),

  // Complex carpentry, cabinetry, doors, plumbing & site phrases
  makePhraseRule('Mueble aéreo y bajo de cocina', 'Upper and base kitchen cabinetry'),
  makePhraseRule('Muebles a[eé]reos y bajos', 'Upper and base cabinets'),
  makePhraseRule('Mueble de cocina integral', 'Complete kitchen cabinetry'),
  makePhraseRule('Mueble integral de cocina', 'Complete kitchen cabinetry'),
  makePhraseRule('Mueble de cocina con isla', 'Kitchen cabinetry with island'),
  makePhraseRule('Mueble de cocina en [LU]', (m) => preserveCase(m, `${m.trim().slice(-1).toUpperCase()}-shaped kitchen cabinetry`)),
  makePhraseRule('Muebles de cocina', 'Kitchen cabinetry'),
  makePhraseRule('Mueble de cocina', 'Kitchen cabinetry'),
  makePhraseRule('Cocina integral', 'Complete kitchen'),
  makePhraseRule('Cocina principal', 'Main kitchen'),
  makePhraseRule('Cocina secundaria', 'Secondary kitchen'),
  makePhraseRule('Cocina de servicio', 'Service kitchen'),
  makePhraseRule('Isla central de cocina', 'Central kitchen island'),
  makePhraseRule('Isla de cocina', 'Kitchen island'),
  makePhraseRule('Pen[ií]nsula de cocina', 'Kitchen peninsula'),
  makePhraseRule('Muebles de ba[ñn]o', 'Bathroom vanities'),
  makePhraseRule('Mueble de ba[ñn]o principal', 'Master bathroom vanity'),
  makePhraseRule('Mueble de ba[ñn]o secundario', 'Secondary bathroom vanity'),
  makePhraseRule('Mueble de ba[ñn]o de visitas', 'Powder room vanity'),
  makePhraseRule('Mueble de ba[ñn]o flotante', 'Floating bathroom vanity'),
  makePhraseRule('Mueble de ba[ñn]o', 'Bathroom vanity'),
  makePhraseRule('Mueble flotante de ba[ñn]o', 'Floating bathroom vanity'),
  makePhraseRule('Mueble bajo lavatorio', 'Under-sink vanity cabinet'),
  makePhraseRule('Mueble de lavander[ií]a', 'Laundry cabinetry'),
  makePhraseRule('Mueble para cuarto de pilas', 'Laundry room cabinetry'),
  makePhraseRule('Mueble de cuarto de pilas', 'Laundry room cabinetry'),
  makePhraseRule('Mueble de TV y entretenimiento', 'TV & entertainment center'),
  makePhraseRule('Mueble de entretenimiento', 'Entertainment center'),
  makePhraseRule('Mueble de TV', 'TV console unit'),
  makePhraseRule('Centro de entretenimiento', 'Entertainment center'),
  makePhraseRule('Mueble de bar', 'Bar cabinet'),
  makePhraseRule('Mueble de caf[eé]', 'Coffee bar cabinet'),
  makePhraseRule('Estaci[oó]n de caf[eé]', 'Coffee station'),
  makePhraseRule('Mueble de oficina', 'Office cabinetry'),
  makePhraseRule('Mueble de estudio', 'Study cabinetry'),
  makePhraseRule('Mueble de recepci[oó]n', 'Reception desk'),
  makePhraseRule('Mueble de bodega', 'Storage room cabinetry'),
  makePhraseRule('Mueble de terraza', 'Terrace cabinetry'),
  makePhraseRule('Mueble de BBQ', 'BBQ cabinetry'),
  makePhraseRule('Mueble para parrilla', 'Grill cabinetry'),
  makePhraseRule('Mueble para vinos', 'Wine rack cabinet'),
  makePhraseRule('Mueble zapatera', 'Shoe storage cabinet'),
  makePhraseRule('Mueble recibidor', 'Entryway console cabinet'),
  makePhraseRule('Mueble auxiliar', 'Auxiliary cabinet'),
  makePhraseRule('Mueble a[eé]reo', 'Upper cabinet'),
  makePhraseRule('Muebles a[eé]reos', 'Upper cabinets'),
  makePhraseRule('Mueble bajo', 'Base cabinet'),
  makePhraseRule('Muebles bajos', 'Base cabinets'),
  makePhraseRule('M[oó]dulo alto', 'Upper cabinet module'),
  makePhraseRule('M[oó]dulos altos', 'Upper cabinet modules'),
  makePhraseRule('M[oó]dulo bajo', 'Base cabinet module'),
  makePhraseRule('M[oó]dulos bajos', 'Base cabinet modules'),
  makePhraseRule('M[oó]dulo esquinero', 'Corner cabinet module'),
  makePhraseRule('Torre de hornos y microondas', 'Oven and microwave tower cabinet'),
  makePhraseRule('Torre de hornos', 'Oven tower cabinet'),
  makePhraseRule('Torre de lavado', 'Laundry tower cabinet'),
  makePhraseRule('Torre despensera', 'Pantry tower cabinet'),
  makePhraseRule('Despensa extra[ií]ble', 'Pull-out pantry'),
  makePhraseRule('Alacena extra[ií]ble', 'Pull-out pantry'),
  makePhraseRule('Esquinero m[aá]gico', 'Magic corner pull-out'),
  makePhraseRule('Caj[oó]n basurero extra[ií]ble', 'Pull-out trash bin drawer'),
  makePhraseRule('Basurero extra[ií]ble', 'Pull-out waste bin'),
  makePhraseRule('Condimentero extra[ií]ble', 'Pull-out spice rack'),
  makePhraseRule('Especiero extra[ií]ble', 'Pull-out spice rack'),

  // Closets & dressing rooms
  makePhraseRule('Walk-in closet principal', 'Master walk-in closet'),
  makePhraseRule('Walk-in closet secundario', 'Secondary walk-in closet'),
  makePhraseRule('Walk-in Closet', 'Walk-in Closet'),
  makePhraseRule('Closet principal', 'Master closet'),
  makePhraseRule('Closet secundario', 'Secondary closet'),
  makePhraseRule('Closet de blancos', 'Linen closet'),
  makePhraseRule('Closet de visitas', 'Guest closet'),
  makePhraseRule('Closet de servicio', 'Service closet'),
  makePhraseRule('Cl[oó]set de habitaci[oó]n principal', 'Master bedroom closet'),
  makePhraseRule('Closet de habitaci[oó]n', 'Bedroom closet'),
  makePhraseRule('Closet lineal', 'Reach-in closet'),
  makePhraseRule('Isla de closet', 'Closet island'),
  makePhraseRule('Tubos cromados para colgar', 'Chrome hanging rods'),
  makePhraseRule('Tubos para colgar ropa', 'Clothing hanging rods'),
  makePhraseRule('Tubos para colgar', 'Hanging rods'),
  makePhraseRule('Tubo para colgar', 'Hanging rod'),
  makePhraseRule('Para ropa larga', 'For long garments'),
  makePhraseRule('Para ropa corta', 'For short garments'),
  makePhraseRule('Ropa larga', 'Long garments'),
  makePhraseRule('Ropa corta', 'Short garments'),
  makePhraseRule('Pantalonero extra[ií]ble', 'Pull-out trouser rack'),
  makePhraseRule('Corbatero extra[ií]ble', 'Pull-out tie rack'),
  makePhraseRule('Joyer[oó] extra[ií]ble', 'Pull-out jewelry organizer'),
  makePhraseRule('Organizador de cubiertos', 'Cutlery organizer'),
  makePhraseRule('Divisor de cubiertos', 'Cutlery divider'),
  makePhraseRule('Cubiertero', 'Cutlery tray'),
  makePhraseRule('Pantalonero', 'Trouser rack'),
  makePhraseRule('Zapatera inclinada', 'Angled shoe rack'),
  makePhraseRule('Zapatera extra[ií]ble', 'Pull-out shoe rack'),
  makePhraseRule('Zapatera', 'Shoe rack'),
  makePhraseRule('Maletero superior', 'Upper luggage shelf'),
  makePhraseRule('Maletero', 'Luggage shelf'),

  // Doors & door hardware
  makePhraseRule('Puerta s[oó]lida de dormitorio principal', 'Solid-core master bedroom door'),
  makePhraseRule('Puerta s[oó]lida de dormitorio', 'Solid-core bedroom door'),
  makePhraseRule('Puerta s[oó]lida de habitaci[oó]n principal', 'Solid-core master bedroom door'),
  makePhraseRule('Puerta s[oó]lida de habitaci[oó]n', 'Solid-core bedroom door'),
  makePhraseRule('Puerta s[oó]lida de ba[ñn]o principal', 'Solid-core master bathroom door'),
  makePhraseRule('Puerta s[oó]lida de ba[ñn]o', 'Solid-core bathroom door'),
  makePhraseRule('Puerta s[oó]lida principal', 'Solid-core main entry door'),
  makePhraseRule('Puerta principal de acceso', 'Main entry door'),
  makePhraseRule('Puerta principal', 'Main entry door'),
  makePhraseRule('Puerta de acceso principal', 'Main access door'),
  makePhraseRule('Puerta de acceso', 'Access door'),
  makePhraseRule('Puerta de entrada', 'Entry door'),
  makePhraseRule('Puerta de dormitorio principal', 'Master bedroom door'),
  makePhraseRule('Puerta de dormitorio secundario', 'Secondary bedroom door'),
  makePhraseRule('Puerta de dormitorio', 'Bedroom door'),
  makePhraseRule('Puerta de habitaci[oó]n principal', 'Master bedroom door'),
  makePhraseRule('Puerta de habitaci[oó]n', 'Bedroom door'),
  makePhraseRule('Puerta de ba[ñn]o principal', 'Master bathroom door'),
  makePhraseRule('Puerta de ba[ñn]o de visitas', 'Powder room door'),
  makePhraseRule('Puerta de ba[ñn]o', 'Bathroom door'),
  makePhraseRule('Puerta de lavander[ií]a', 'Laundry room door'),
  makePhraseRule('Puerta de cuarto de pilas', 'Laundry room door'),
  makePhraseRule('Puerta de bodega', 'Storage room door'),
  makePhraseRule('Puerta de servicio', 'Service door'),
  makePhraseRule('Puerta de oficina', 'Office door'),
  makePhraseRule('Puerta de cl[oó]set', 'Closet door'),
  makePhraseRule('Puerta de paso', 'Interior passage door'),
  makePhraseRule('Puerta corta fuego', 'Fire-rated door'),
  makePhraseRule('Puerta cortafuego', 'Fire-rated door'),
  makePhraseRule('Puerta s[oó]lida', 'Solid-core door'),
  makePhraseRule('Puerta semis[oó]lida', 'Semi-solid core door'),
  makePhraseRule('Puerta de tambor', 'Hollow-core flush door'),
  makePhraseRule('Puerta corrediza oculta', 'Pocket sliding door'),
  makePhraseRule('Puerta corrediza', 'Sliding door'),
  makePhraseRule('Puerta batiente', 'Swing door'),
  makePhraseRule('Puerta abatible', 'Hinged door'),
  makePhraseRule('Puerta pivotante', 'Pivot door'),
  makePhraseRule('Puerta plegable', 'Folding door'),
  makePhraseRule('Puerta doble hoja', 'Double-leaf door'),
  makePhraseRule('Puerta de doble hoja', 'Double-leaf door'),
  makePhraseRule('Puertas abatibles', 'Hinged doors'),
  makePhraseRule('Puertas corredizas', 'Sliding doors'),
  makePhraseRule('Puertas batientes', 'Swing doors'),
  makePhraseRule('Puertas con vitrina', 'Glass-front display doors'),
  makePhraseRule('Hoja s[oó]lida', 'Solid door leaf'),
  makePhraseRule('Marco telesc[oó]pico', 'Telescopic door frame'),
  makePhraseRule('Marco y jambas', 'Frame and jambs'),
  makePhraseRule('Marco completo', 'Complete door frame'),
  makePhraseRule('Jambas de madera', 'Wood jambs'),
  makePhraseRule('Tope magn[eé]tico', 'Magnetic door stop'),
  makePhraseRule('Tope de piso', 'Floor-mounted door stop'),
  makePhraseRule('Tope de pared', 'Wall-mounted door stop'),
  makePhraseRule('Cerradura de paso', 'Passage lockset'),
  makePhraseRule('Cerradura de privacidad', 'Privacy lockset'),
  makePhraseRule('Cerradura principal', 'Entry lockset'),
  makePhraseRule('Cerradura inteligente', 'Smart lock'),
  makePhraseRule('Cerradura con llave', 'Keyed lockset'),
  makePhraseRule('Llave maestra', 'Master key'),
  makePhraseRule('Con llave', 'With key'),
  makePhraseRule('Cierrapuertas hidr[aá]ulico', 'Hydraulic door closer'),
  makePhraseRule('Ojo m[aá]gico', 'Door viewer / peephole'),
  makePhraseRule('Sellador ac[uú]stico', 'Acoustic door seal'),
  makePhraseRule('Guillotina ac[uú]stica', 'Drop-down acoustic door sweep'),

  // Office & commercial furniture phrases
  makePhraseRule('Estaciones de trabajo', 'Workstations'),
  makePhraseRule('Estaci[oó]n de trabajo', 'Workstation'),
  makePhraseRule('Puestos de trabajo', 'Workstations'),
  makePhraseRule('Puesto de trabajo', 'Workstation'),
  makePhraseRule('Superficie de trabajo', 'Work surface'),
  makePhraseRule('Escritorio ejecutivo', 'Executive desk'),
  makePhraseRule('Escritorio operativo', 'Workstation desk'),
  makePhraseRule('Escritorio gerencial', 'Managerial desk'),
  makePhraseRule('Mesa de juntas', 'Conference table'),
  makePhraseRule('Mesa de reuniones', 'Meeting table'),
  makePhraseRule('Mesa de conferencias', 'Conference table'),
  makePhraseRule('Mesa de trabajo', 'Work table'),
  makePhraseRule('Mesa de centro', 'Coffee table'),
  makePhraseRule('Mesa de comedor', 'Dining table'),
  makePhraseRule('Mesa de noche', 'Nightstand'),
  makePhraseRule('Mesa auxiliar', 'Side table'),
  makePhraseRule('Archiveros m[oó]viles', 'Mobile file cabinets'),
  makePhraseRule('Archivero m[oó]vil', 'Mobile file cabinet'),
  makePhraseRule('Archivadores m[oó]viles', 'Mobile file cabinets'),
  makePhraseRule('Archivador m[oó]vil', 'Mobile file cabinet'),
  makePhraseRule('Pedestal m[oó]vil', 'Mobile pedestal'),
  makePhraseRule('Gaveta de archivo', 'File drawer'),
  makePhraseRule('Gaveta archivo', 'File drawer'),
  makePhraseRule('Gaveta papelera', 'Utility drawer'),
  makePhraseRule('Gavetas con llave', 'Lockable drawers'),
  makePhraseRule('Gaveta con llave', 'Lockable drawer'),
  makePhraseRule('Pasacables met[aá]licos', 'Metal cable grommets'),
  makePhraseRule('Pasacables met[aá]lico', 'Metal cable grommet'),
  makePhraseRule('Pasacables pl[aá]sticos', 'Plastic cable grommets'),
  makePhraseRule('Pasacables pl[aá]stico', 'Plastic cable grommet'),
  makePhraseRule('Bandeja portacables', 'Cable management tray'),
  makePhraseRule('Bandeja para teclado', 'Keyboard tray'),
  makePhraseRule('Paneles divisores', 'Divider panels'),
  makePhraseRule('Panel divisor', 'Divider panel'),
  makePhraseRule('Divisores en melamina', 'Melamine dividers'),
  makePhraseRule('Divisores en vidrio', 'Glass dividers'),
  makePhraseRule('Pintura electrost[aá]tica', 'Powder-coated finish'),
  makePhraseRule('Pintura en polvo', 'Powder coating'),
  makePhraseRule('Base met[aá]lica', 'Metal base'),
  makePhraseRule('Estructura met[aá]lica', 'Metal frame'),
  makePhraseRule('Patas met[aá]licas', 'Metal legs'),
  makePhraseRule('Niveladores de piso', 'Floor levelers'),
  makePhraseRule('Ruedas giratorias', 'Swivel casters'),
  makePhraseRule('Archivo muerto', 'Archive storage'),
  makePhraseRule('Comedor de empleados', 'Employee dining area'),

  // Faucets & Sanitaryware
  makePhraseRule('Grifer[ií]a y losa sanitaria', 'Faucets and sanitaryware'),
  makePhraseRule('Grifer[ií]a de cocina extra[ií]ble', 'Pull-out kitchen faucet'),
  makePhraseRule('Grifer[ií]a de cocina', 'Kitchen faucet'),
  makePhraseRule('Grifer[ií]a de lavatorio alta', 'High-spout vessel sink faucet'),
  makePhraseRule('Grifer[ií]a de lavatorio', 'Bathroom sink faucet'),
  makePhraseRule('Grifer[ií]a de ba[ñn]o', 'Bathroom faucet'),
  makePhraseRule('Grifer[ií]a de ducha', 'Shower faucet set'),
  makePhraseRule('Grifer[ií]a empotrada', 'Concealed wall-mounted faucet'),
  makePhraseRule('Mezcladora monomando para cocina', 'Single-handle kitchen mixer'),
  makePhraseRule('Mezcladora monomando para lavatorio', 'Single-handle basin mixer'),
  makePhraseRule('Mezcladora monomando', 'Single-handle mixer'),
  makePhraseRule('Llave de chorro', 'Single cold-water faucet'),
  makePhraseRule('Llave angular', 'Angle stop valve'),
  makePhraseRule('Losa sanitaria', 'Sanitaryware'),
  makePhraseRule('Inodoro de una pieza', 'One-piece toilet'),
  makePhraseRule('Inodoro de dos piezas', 'Two-piece toilet'),
  makePhraseRule('Inodoro suspendido', 'Wall-hung toilet'),
  makePhraseRule('Inodoro elongado', 'Elongated toilet'),
  makePhraseRule('Asiento de cierre suave', 'Soft-close toilet seat'),
  makePhraseRule('Doble descarga', 'Dual-flush'),
  makePhraseRule('Lavatorio bajo sobre', 'Undermount bathroom sink'),
  makePhraseRule('Lavatorio de sobreponer', 'Vessel bathroom sink'),
  makePhraseRule('Lavatorio de empotrar', 'Drop-in bathroom sink'),
  makePhraseRule('Lavatorio de pedestal', 'Pedestal sink'),
  makePhraseRule('Lavamanos bajo sobre', 'Undermount bathroom sink'),
  makePhraseRule('Lavamanos de sobreponer', 'Vessel bathroom sink'),
  makePhraseRule('Fregadero bajo sobre', 'Undermount kitchen sink'),
  makePhraseRule('Fregadero de sobreponer', 'Top-mount kitchen sink'),
  makePhraseRule('Fregadero doble tina', 'Double-bowl kitchen sink'),
  makePhraseRule('Fregadero de una tina', 'Single-bowl kitchen sink'),
  makePhraseRule('Tina sencilla', 'Single bowl'),
  makePhraseRule('Doble tina', 'Double bowl'),
  makePhraseRule('Cabeza de ducha tipo lluvia', 'Rain showerhead'),
  makePhraseRule('Ducha tipo lluvia', 'Rain shower'),
  makePhraseRule('Ducha de mano', 'Hand shower'),
  makePhraseRule('Brazo de ducha', 'Shower arm'),
  makePhraseRule('Cuerpo empotrado', 'Concealed rough-in valve'),
  makePhraseRule('Desag[üu]e autom[aá]tico', 'Pop-up drain'),
  makePhraseRule('Desag[üu]e push', 'Push-button drain'),
  makePhraseRule('Sif[oó]n cromado', 'Chrome bottle P-trap'),
  makePhraseRule('Canasta y sif[oó]n', 'Strainer basket and P-trap'),
  makePhraseRule('Juego de accesorios de ba[ñn]o', 'Bathroom accessories set'),
  makePhraseRule('Toallero de barra', 'Towel bar'),
  makePhraseRule('Toallero de aro', 'Towel ring'),
  makePhraseRule('Portarrollo', 'Toilet paper holder'),
  makePhraseRule('Dispensador de jab[oó]n', 'Soap dispenser'),
  makePhraseRule('Gancho para bata', 'Robe hook'),

  // Ceilings & Flooring
  makePhraseRule('Cielo raso suspendido', 'Suspended ceiling system'),
  makePhraseRule('Cielo raso en tablilla', 'Slatted ceiling system'),
  makePhraseRule('Cielo raso de gypsum', 'Gypsum drywall ceiling'),
  makePhraseRule('Cielo raso acústico', 'Acoustic ceiling system'),
  makePhraseRule('Cielo raso', 'Ceiling system'),
  makePhraseRule('Piso vin[ií]lico SPC', 'SPC vinyl flooring'),
  makePhraseRule('Piso vin[ií]lico', 'Vinyl flooring'),
  makePhraseRule('Piso laminado', 'Laminate flooring'),
  makePhraseRule('Piso porcelanato', 'Porcelain tile flooring'),
  makePhraseRule('Piso de porcelanato', 'Porcelain tile flooring'),
  makePhraseRule('Piso de madera de ingenier[ií]a', 'Engineered wood flooring'),
  makePhraseRule('Piso de madera s[oó]lida', 'Solid hardwood flooring'),
  makePhraseRule('Piso de madera', 'Wood flooring'),
  makePhraseRule('Piso flotante', 'Floating flooring'),
  makePhraseRule('Rodapi[eé] en PVC', 'PVC baseboard'),
  makePhraseRule('Rodapi[eé] de madera', 'Wood baseboard'),
  makePhraseRule('Rodapi[eé] hidrófugo', 'Moisture-resistant baseboard'),
  makePhraseRule('Manta ac[uú]stica', 'Acoustic underlayment'),
  makePhraseRule('Perfil de transici[oó]n', 'Transition strip profile'),
  makePhraseRule('Perfil reductor', 'Reducer transition profile'),
  makePhraseRule('Nariz de grada', 'Stair nosing profile'),
  makePhraseRule('Revestimiento de pared', 'Wall cladding'),
  makePhraseRule('Panel acústico', 'Acoustic slat wall panel'),
  makePhraseRule('Tablilla WPC', 'WPC wall/ceiling slat'),

  // Materials, Finishes & Hardware
  makePhraseRule('Melamina hidr[oó]fuga de alta densidad', 'High-density moisture-resistant melamine'),
  makePhraseRule('Melamina hidr[oó]fuga', 'Moisture-resistant melamine'),
  makePhraseRule('Melamina est[aá]ndar', 'Standard melamine'),
  makePhraseRule('MDF hidr[oó]fugo', 'Moisture-resistant MDF'),
  makePhraseRule('MDF lacado mate', 'Matte lacquered MDF'),
  makePhraseRule('MDF lacado brillante', 'Gloss lacquered MDF'),
  makePhraseRule('MDF enchapado', 'Veneered MDF'),
  makePhraseRule('MDF termoforrado', 'Thermofoil MDF'),
  makePhraseRule('Aglomerado hidr[oó]fugo', 'Moisture-resistant particleboard'),
  makePhraseRule('Madera s[oó]lida', 'Solid wood'),
  makePhraseRule('Madera natural', 'Natural wood'),
  makePhraseRule('Enchape de madera natural', 'Natural wood veneer'),
  makePhraseRule('Enchape natural', 'Natural wood veneer'),
  makePhraseRule('Enchapado en madera', 'Wood-veneered'),
  makePhraseRule('Tapacanto de PVC', 'PVC edge banding'),
  makePhraseRule('Tapacanto PVC', 'PVC edge banding'),
  makePhraseRule('Sellado con cola PUR', 'PUR hot-melt edge sealing'),
  makePhraseRule('Sobre de cuarzo', 'Quartz countertop'),
  makePhraseRule('Sobre en cuarzo', 'Quartz countertop'),
  makePhraseRule('Sobre de granito', 'Granite countertop'),
  makePhraseRule('Sobre en granito', 'Granite countertop'),
  makePhraseRule('Sobre de m[aá]rmol', 'Marble countertop'),
  makePhraseRule('Sobre en porcelanato', 'Porcelain slab countertop'),
  makePhraseRule('Sobre de porcelanato', 'Porcelain slab countertop'),
  makePhraseRule('Sobre de piedra sinterizada', 'Sintered stone countertop'),
  makePhraseRule('Sobre de acero inoxidable', 'Stainless steel countertop'),
  makePhraseRule('Sobre de madera', 'Butcher-block wood countertop'),
  makePhraseRule('Salpicadero de cuarzo', 'Quartz backsplash'),
  makePhraseRule('Salpicadero en cuarzo', 'Quartz backsplash'),
  makePhraseRule('Salpicadero de porcelanato', 'Porcelain backsplash'),
  makePhraseRule('Salpicadero en vidrio', 'Glass backsplash'),
  makePhraseRule('Salpicadero en mismo material', 'Matching-material backsplash'),
  makePhraseRule('Espejo con iluminaci[oó]n LED', 'LED backlit mirror'),
  makePhraseRule('Espejo con luz LED', 'LED backlit mirror'),
  makePhraseRule('Espejo biselado', 'Beveled mirror'),
  makePhraseRule('Espejo flotante', 'Floating mirror'),
  makePhraseRule('Iluminaci[oó]n LED c[aá]lida', 'Warm LED lighting'),
  makePhraseRule('Iluminaci[oó]n LED neutra', 'Neutral LED lighting'),
  makePhraseRule('Iluminaci[oó]n LED fr[ií]a', 'Cool LED lighting'),
  makePhraseRule('Iluminaci[oó]n LED', 'LED lighting'),
  makePhraseRule('Luz LED c[aá]lida', 'Warm LED light'),
  makePhraseRule('Tira LED', 'LED strip light'),
  makePhraseRule('Perfil de aluminio con difusor', 'Aluminum LED channel with diffuser'),
  makePhraseRule('Perfil gola en aluminio negro', 'Black aluminum Gola channel profile'),
  makePhraseRule('Perfil gola en aluminio', 'Aluminum Gola channel profile'),
  makePhraseRule('Perfil gola', 'Gola channel profile'),
  makePhraseRule('Aluminio negro', 'Black aluminum'),
  makePhraseRule('Tiradores ocultos', 'Concealed pulls'),
  makePhraseRule('Tiradores integrados', 'Integrated pulls'),
  makePhraseRule('Sin tiradores', 'Handleless'),
  makePhraseRule('Apertura push-to-open', 'Push-to-open mechanism'),
  makePhraseRule('Sistema push to open', 'Push-to-open system'),
  makePhraseRule('Correderas telesc[oó]picas ocultas de extracci[oó]n total', 'Full-extension concealed telescopic drawer slides'),
  makePhraseRule('Correderas telesc[oó]picas ocultas', 'Concealed telescopic drawer slides'),
  makePhraseRule('Correderas telesc[oó]picas de extracci[oó]n total', 'Full-extension telescopic drawer slides'),
  makePhraseRule('Correderas telesc[oó]picas', 'Telescopic drawer slides'),
  makePhraseRule('Correderas ocultas', 'Concealed undermount slides'),
  makePhraseRule('De extracci[oó]n total', 'Full-extension'),
  makePhraseRule('Extracci[oó]n total', 'Full-extension'),
  makePhraseRule('De cierre suave', 'Soft-close'),
  makePhraseRule('Cierre suave', 'Soft-close'),
  makePhraseRule('Con amortiguaci[oó]n', 'Soft-close damped'),
  makePhraseRule('Bisagras de cazoleta', 'Concealed cup hinges'),
  makePhraseRule('Bisagras bidimensionales', '2-way adjustable hinges'),
  makePhraseRule('Bisagras tridimensionales', '3-way adjustable hinges'),
  makePhraseRule('Herrajes europeos', 'European hardware'),
  makePhraseRule('Herrajes marca Blum', 'Blum hardware'),
  makePhraseRule('Herrajes Blum', 'Blum hardware'),
  makePhraseRule('Patas regulables', 'Adjustable leveling legs'),
  makePhraseRule('Z[oó]calo en PVC', 'PVC toe-kick'),
  makePhraseRule('Z[oó]calo de PVC', 'PVC toe-kick'),
  makePhraseRule('Z[oó]calo en aluminio', 'Anodized aluminum toe-kick'),
  makePhraseRule('Z[oó]calo de aluminio', 'Anodized aluminum toe-kick'),
  makePhraseRule('Z[oó]calo con empaque guardapolvo', 'Toe-kick with bottom dust seal'),
  makePhraseRule('Acero inoxidable cepillado', 'Brushed stainless steel'),
  makePhraseRule('Acero inoxidable', 'Stainless steel'),
  makePhraseRule('Aluminio anodizado negro', 'Black anodized aluminum'),
  makePhraseRule('Aluminio anodizado', 'Anodized aluminum'),
  makePhraseRule('Vidrio temperado claro', 'Clear tempered glass'),
  makePhraseRule('Vidrio temperado ahumado', 'Smoked tempered glass'),
  makePhraseRule('Vidrio temperado bronce', 'Bronze tempered glass'),
  makePhraseRule('Vidrio temperado esmerilado', 'Frosted tempered glass'),
  makePhraseRule('Vidrio temperado', 'Tempered glass'),
  makePhraseRule('Vidrio laminado', 'Laminated glass'),
  makePhraseRule('Acabado mate antihuella', 'Anti-fingerprint matte finish'),
  makePhraseRule('Acabado mate', 'Matte finish'),
  makePhraseRule('Acabado semi-mate', 'Semi-matte finish'),
  makePhraseRule('Acabado satinado', 'Satin finish'),
  makePhraseRule('Acabado brillante', 'Gloss finish'),
  makePhraseRule('Acabado alto brillo', 'High-gloss finish'),
  makePhraseRule('Acabado texturizado', 'Textured finish'),
  makePhraseRule('Roble natural', 'Natural oak'),
  makePhraseRule('Roble claro', 'Light oak'),
  makePhraseRule('Roble oscuro', 'Dark oak'),
  makePhraseRule('Nogal natural', 'Natural walnut'),
  makePhraseRule('Gris antracita', 'Anthracite gray'),
  makePhraseRule('Blanco mate', 'Matte white'),
  makePhraseRule('Negro mate', 'Matte black'),
  makePhraseRule('Cromo brillante', 'Polished chrome'),
  makePhraseRule('N[ií]quel cepillado', 'Brushed nickel'),
  makePhraseRule('Oro cepillado', 'Brushed gold'),
  makePhraseRule('Bronce aceitado', 'Oil-rubbed bronze'),

  // Areas, rooms & architectural zones
  makePhraseRule('[ÁA]rea principal', 'Main area'),
  makePhraseRule('[ÁA]rea social', 'Social area'),
  makePhraseRule('[ÁA]rea de cocina', 'Kitchen area'),
  makePhraseRule('[ÁA]rea de comedor', 'Dining area'),
  makePhraseRule('[ÁA]rea de lavado', 'Laundry area'),
  makePhraseRule('[ÁA]rea de lavander[ií]a', 'Laundry area'),
  makePhraseRule('[ÁA]rea de ba[ñn]o principal', 'Master bathroom area'),
  makePhraseRule('[ÁA]rea de ba[ñn]o secundario', 'Secondary bathroom area'),
  makePhraseRule('[ÁA]rea de ba[ñn]o', 'Bathroom area'),
  makePhraseRule('[ÁA]rea de servicio', 'Service area'),
  makePhraseRule('[ÁA]rea de trabajo', 'Work area'),
  makePhraseRule('[ÁA]rea de estar', 'Living area'),
  makePhraseRule('[ÁA]rea de ducha', 'Shower area'),
  makePhraseRule('[ÁA]rea de terraza', 'Terrace area'),
  makePhraseRule('[ÁA]rea de BBQ', 'BBQ area'),
  makePhraseRule('[ÁA]rea com[uú]n', 'Common area'),
  makePhraseRule('[ÁA]reas comunes', 'Common areas'),
  makePhraseRule('Zona h[uú]meda', 'Wet zone'),
  makePhraseRule('Zona seca', 'Dry zone'),
  makePhraseRule('Zona social', 'Social zone'),
  makePhraseRule('Zona de lavado', 'Laundry zone'),
  makePhraseRule('Habitaci[oó]n principal', 'Master bedroom'),
  makePhraseRule('Habitaci[oó]n secundaria', 'Secondary bedroom'),
  makePhraseRule('Habitaci[oó]n de hu[eé]spedes', 'Guest bedroom'),
  makePhraseRule('Habitaci[oó]n de servicio', 'Service bedroom'),
  makePhraseRule('Dormitorio principal', 'Master bedroom'),
  makePhraseRule('Dormitorio secundario', 'Secondary bedroom'),
  makePhraseRule('Dormitorio de hu[eé]spedes', 'Guest bedroom'),
  makePhraseRule('Cuarto principal', 'Master bedroom'),
  makePhraseRule('Cuarto secundario', 'Secondary bedroom'),
  makePhraseRule('Cuarto de pilas', 'Laundry room'),
  makePhraseRule('Cuarto de lavado', 'Laundry room'),
  makePhraseRule('Cuarto de servicio', 'Service quarters'),
  makePhraseRule('Cuarto de m[aá]quinas', 'Mechanical room'),
  makePhraseRule('Cuarto [uú]til', 'Utility room'),
  makePhraseRule('Ba[ñn]o principal', 'Master bathroom'),
  makePhraseRule('Ba[ñn]o secundario', 'Secondary bathroom'),
  makePhraseRule('Ba[ñn]o compartido', 'Shared bathroom'),
  makePhraseRule('Ba[ñn]o de visitas', 'Powder room'),
  makePhraseRule('Medio ba[ñn]o', 'Half bath / Powder room'),
  makePhraseRule('Ba[ñn]o de servicio', 'Service bathroom'),
  makePhraseRule('Sala de estar', 'Living room'),
  makePhraseRule('Sala principal', 'Main living room'),
  makePhraseRule('Sala de TV', 'TV room'),
  makePhraseRule('Sala familiar', 'Family room'),
  makePhraseRule('Sala de juntas', 'Conference room'),
  makePhraseRule('Sala de reuniones', 'Meeting room'),
  makePhraseRule('Sala de espera', 'Waiting area'),
  makePhraseRule('Sala comedor', 'Living & dining room'),
  makePhraseRule('Vest[ií]bulo principal', 'Main lobby'),
  makePhraseRule('Primer nivel', 'First level'),
  makePhraseRule('Segundo nivel', 'Second level'),
  makePhraseRule('Tercer nivel', 'Third level'),
  makePhraseRule('Planta baja', 'Ground floor'),
  makePhraseRule('Planta alta', 'Upper floor'),
  makePhraseRule('Primer piso', 'First floor'),
  makePhraseRule('Segundo piso', 'Second floor'),
  makePhraseRule('Tercer piso', 'Third floor'),
  makePhraseRule('De piso a techo', 'Floor-to-ceiling'),
  makePhraseRule('De pared a pared', 'Wall-to-wall'),

  // Scope, installation & commercial notes inside descriptions
  makePhraseRule('Suministro, transporte e instalaci[oó]n', 'Supply, delivery, and installation'),
  makePhraseRule('Fabricaci[oó]n, transporte e instalaci[oó]n', 'Manufacturing, delivery, and installation'),
  makePhraseRule('Suministro e instalaci[oó]n', 'Supply and installation'),
  makePhraseRule('Fabricaci[oó]n e instalaci[oó]n', 'Manufacturing and installation'),
  makePhraseRule('Instalaci[oó]n en sitio', 'On-site installation'),
  makePhraseRule('Armado en sitio', 'On-site assembly'),
  makePhraseRule('En sitio', 'On site'),
  makePhraseRule('En obra', 'On site'),
  makePhraseRule('Transporte e instalaci[oó]n incluidos', 'Delivery and installation included'),
  makePhraseRule('Transporte e instalaci[oó]n', 'Delivery and installation'),
  makePhraseRule('Instalaci[oó]n incluida', 'Installation included'),
  makePhraseRule('No incluye instalaci[oó]n', 'Installation not included'),
  makePhraseRule('Transporte incluido', 'Delivery included'),
  makePhraseRule('Solo suministro', 'Supply only'),
  makePhraseRule('No incluye electrodom[eé]sticos', 'Appliances not included'),
  makePhraseRule('No incluye grifer[ií]a ni fregadero', 'Faucets and sink not included'),
  makePhraseRule('No incluye sobres', 'Countertops not included'),
  makePhraseRule('No incluye sobre', 'Countertop not included'),
  makePhraseRule('No incluye iluminaci[oó]n', 'Lighting not included'),
  makePhraseRule('No incluye obra civil', 'Civil work not included'),
  makePhraseRule('No incluye', 'Does not include'),
  makePhraseRule('No cuenta con', 'Does not feature'),
  makePhraseRule('No posee', 'Does not feature'),
  makePhraseRule('No requiere', 'Does not require'),
  makePhraseRule('No aplica', 'Not applicable'),
  makePhraseRule('No disponible', 'Not available'),
  makePhraseRule('No incluido', 'Not included'),
  makePhraseRule('No incluida', 'Not included'),
  makePhraseRule('No incluidos', 'Not included'),
  makePhraseRule('No incluidas', 'Not included'),
  makePhraseRule('Incluye instalaci[oó]n', 'Includes installation'),
  makePhraseRule('Incluye transporte', 'Includes delivery'),
  makePhraseRule('Incluye sobre', 'Includes countertop'),
  makePhraseRule('Incluye', 'Includes'),
  makePhraseRule('Cuenta con', 'Features'),
  makePhraseRule('De acuerdo con', 'According to'),
  makePhraseRule('De acuerdo a', 'According to'),
  makePhraseRule('As[ií] como', 'As well as'),
  makePhraseRule('Junto con', 'Together with'),
  makePhraseRule('A trav[eé]s de', 'Through'),
  makePhraseRule('Libre de', 'Free of'),
  makePhraseRule('Resistente a', 'Resistant to'),
  makePhraseRule('Apto para', 'Suitable for'),
  makePhraseRule('Apta para', 'Suitable for'),
  makePhraseRule('Listo para', 'Ready for'),
  makePhraseRule('Lista para', 'Ready for'),
  makePhraseRule('Para uso comercial', 'For commercial use'),
  makePhraseRule('Para uso residencial', 'For residential use'),
  makePhraseRule('Para uso interior', 'For interior use'),
  makePhraseRule('Para uso exterior', 'For exterior use'),
  makePhraseRule('Para uso rudo', 'Heavy-duty'),
  makePhraseRule('Seg[uú]n dise[ñn]o aprobado', 'Per approved design'),
  makePhraseRule('Seg[uú]n planos aprobados', 'Per approved drawings'),
  makePhraseRule('Seg[uú]n plano', 'Per architectural drawing'),
  makePhraseRule('Seg[uú]n selecci[oó]n del cliente', 'Per client selection'),
  makePhraseRule('Seg[uú]n muestra aprobada', 'Per approved sample'),
  makePhraseRule('Color a definir por el cliente', 'Color to be defined by client'),
  makePhraseRule('Color a definir', 'Color to be defined'),
  makePhraseRule('Acabado a definir', 'Finish to be defined'),
  makePhraseRule('Por definir', 'To be defined'),
  makePhraseRule('A definir', 'To be defined'),
  makePhraseRule('A elegir', 'To be selected'),
  makePhraseRule('A confirmar', 'To be confirmed'),
  makePhraseRule('A la medida', 'Custom-sized'),
  makePhraseRule('A medida', 'Custom-sized'),
  makePhraseRule('Rectificaci[oó]n de medidas en sitio', 'On-site measurement verification'),
  makePhraseRule('Medidas aproximadas', 'Approximate dimensions'),
  makePhraseRule('Entre otros', 'Among others'),
  makePhraseRule('En caso de aplicar', 'If applicable'),
  makePhraseRule('Si aplica', 'If applicable'),
  makePhraseRule('Opcional', 'Optional'),
];

// Structural Spanish "Noun de/en Material/Room" patterns that sound unnatural if translated
// literally with "of"/"in". Applied safely before generic word replacement.
const STRUCTURAL_NOUN_DE_MODIFIER_RULES: PhraseRule[] = [
  // Drop redundant "de" / "en" directly before measurements like "de 18 mm", "de 2.40 m"
  makePhraseRule(
    '(?:de|con|en)\\s+(\\d+(?:[.,]\\d+)?\\s*(?:x\\s*\\d+(?:[.,]\\d+)?\\s*)*(?:mm|cm|m|ml|m2|m²|kg|lb|w|k|v|°|pulgadas|"))',
    (_m, measure) => measure
  ),
  // Ranges like "1.0 mm a 2.0 mm" or "6 a 8"
  makePhraseRule(
    '(\\d+(?:[.,]\\d+)?(?:\\s*(?:mm|cm|m|ml|m2|m²|kg|lb))?)\\s+a\\s+(\\d+(?:[.,]\\d+)?(?:\\s*(?:mm|cm|m|ml|m2|m²|kg|lb))?)',
    (_m, left, right) => `${left} to ${right}`
  ),
  // "18 mm de espesor" / "2.40 m de alto" / "60 cm de fondo"
  makePhraseRule(
    '(\\d+(?:[.,]\\d+)?\\s*(?:mm|cm|m|ml|pulgadas|")?)\\s+de\\s+(espesor|grosor|alto|altura|ancho|fondo|profundidad|largo|di[aá]metro)',
    (m, val, dim) => {
      const d = stripDiacritics(dim.toLowerCase());
      const dimEn =
        d === 'espesor' || d === 'grosor'
          ? 'thick'
          : d === 'alto' || d === 'altura'
            ? 'high'
            : d === 'ancho'
              ? 'wide'
              : d === 'fondo' || d === 'profundidad'
                ? 'deep'
                : d === 'largo'
                  ? 'long'
                  : 'diameter';
      return preserveCase(m, `${val} ${dimEn}`);
    }
  ),
  // "en color blanco" -> "in white", "color gris antracita" -> "anthracite gray"
  makePhraseRule('en\\s+color', 'in'),
  makePhraseRule(
    'color\\s+(blanco|blanca|negro|negra|gris|antracita|beige|arena|crema|marfil|hueso|roble|nogal|teca|ceniza|cedro|pino|wengu[eé]|champ[aá]n|grafito|carb[oó]n|plata|dorado|caf[eé]|marr[oó]n|azul|verde|rojo|terracota|taupe|topo|cromo|n[ií]quel|oro|bronce|anthracite|white|black|gray|light|dark|matte|natural)',
    (m, col) => preserveCase(m, col)
  ),
  makePhraseRule('en\\s+tono', 'in'),
  makePhraseRule(
    'tono\\s+(roble|nogal|teca|ceniza|cedro|pino|madera|natural|claro|oscuro|c[aá]lido|fr[ií]o|neutro|light|dark|natural)',
    (m, tone) => preserveCase(m, tone)
  ),
  // Preposition + unit expressions
  makePhraseRule('por\\s+unidad', 'per unit'),
  makePhraseRule('por\\s+m[²2]', 'per m²'),
  makePhraseRule('por\\s+metro\\s+lineal', 'per linear meter'),
  makePhraseRule('por\\s+metro', 'per meter'),
  makePhraseRule('por\\s+lado', 'per side'),
  makePhraseRule('por\\s+hoja', 'per leaf'),
  makePhraseRule('por\\s+puerta', 'per door'),
  makePhraseRule('por\\s+gaveta', 'per drawer'),
  makePhraseRule('por\\s+caj[oó]n', 'per drawer'),
  makePhraseRule('por\\s+m[oó]dulo', 'per module'),
  makePhraseRule('en\\s+ambos\\s+lados', 'on both sides'),
  makePhraseRule('en\\s+dos\\s+caras', 'on both faces'),
  makePhraseRule('de\\s+un\\s+lado', 'on one side'),
];

const WORD_GLOSSARY_RAW: Record<string, string> = {
  // Furniture & architectural cabinetry
  mueble: 'cabinet',
  muebles: 'cabinetry',
  mobiliario: 'furniture',
  gabinete: 'cabinet',
  gabinetes: 'cabinets',
  modulo: 'module',
  modulos: 'modules',
  módulo: 'module',
  módulos: 'modules',
  casco: 'carcass',
  cascos: 'carcasses',
  estructura: 'structure',
  estructuras: 'structures',
  armazon: 'frame',
  armazón: 'frame',
  frente: 'front',
  frentes: 'fronts',
  tapa: 'top',
  tapas: 'tops',
  costado: 'side panel',
  costados: 'side panels',
  lateral: 'side',
  laterales: 'sides',
  trasera: 'back panel',
  traseras: 'back panels',
  respaldo: 'back panel',
  respaldos: 'back panels',
  fondo: 'depth',
  fondos: 'back panels',
  division: 'divider',
  división: 'divider',
  divisiones: 'dividers',
  divisor: 'divider',
  divisores: 'dividers',
  repisa: 'shelf',
  repisas: 'shelves',
  entrepano: 'shelf',
  entrepaño: 'shelf',
  entrepanos: 'shelves',
  entrepaños: 'shelves',
  estante: 'shelf',
  estantes: 'shelves',
  estanteria: 'shelving',
  estantería: 'shelving',
  librero: 'bookcase',
  vitrina: 'display cabinet',
  credenza: 'credenza',
  consola: 'console',
  escritorio: 'desk',
  mesa: 'table',
  mesas: 'tables',
  mesita: 'side table',
  banca: 'bench',
  banqueta: 'bench',
  taburete: 'stool',
  silla: 'chair',
  sillas: 'chairs',
  sillon: 'armchair',
  sillón: 'armchair',
  sofa: 'sofa',
  sofá: 'sofa',
  isla: 'island',
  peninsula: 'peninsula',
  península: 'peninsula',
  barra: 'bar counter',
  desayunador: 'breakfast bar',
  despensa: 'pantry',
  alacena: 'pantry cabinet',
  gaveta: 'drawer',
  gavetas: 'drawers',
  cajon: 'drawer',
  cajón: 'drawer',
  cajones: 'drawers',
  cajonera: 'drawer bank',
  cajoneras: 'drawer banks',
  closet: 'closet',
  clóset: 'closet',
  closets: 'closets',
  vestidor: 'dressing room',
  tocador: 'vanity table',
  velador: 'nightstand',
  cabecera: 'headboard',
  cama: 'bed',
  cama_base: 'bed base',
  zocalo: 'toe-kick',
  zócalo: 'toe-kick',
  zocalos: 'toe-kicks',
  zócalos: 'toe-kicks',
  cenefa: 'valance',
  cornisa: 'crown molding',
  moldura: 'molding',
  molduras: 'moldings',
  tapacanto: 'edge banding',
  tapacantos: 'edge banding',
  canto: 'edge',
  cantos: 'edges',
  pata: 'leg',
  patas: 'legs',
  nivelador: 'leveler',
  niveladores: 'levelers',
  empaque: 'gasket',
  guardapolvo: 'dust seal',

  // Doors, windows & architectural hardware
  puerta: 'door',
  puertas: 'doors',
  hoja: 'door leaf',
  hojas: 'door leaves',
  marco: 'frame',
  marcos: 'frames',
  jamba: 'jamb',
  jambas: 'jambs',
  contramarco: 'casing trim',
  contramarcos: 'casing trims',
  chambrana: 'door casing',
  chambranas: 'door casings',
  dintel: 'header',
  umbral: 'threshold',
  cerradura: 'lockset',
  cerraduras: 'locksets',
  chapa: 'lock',
  manija: 'lever handle',
  manijas: 'lever handles',
  haladera: 'pull handle',
  haladeras: 'pull handles',
  tirador: 'pull handle',
  tiradores: 'pull handles',
  jaladera: 'pull handle',
  jaladeras: 'pull handles',
  pomo: 'knob',
  pomos: 'knobs',
  perilla: 'knob',
  perillas: 'knobs',
  bisagra: 'hinge',
  bisagras: 'hinges',
  cazoleta: 'cup',
  corredera: 'drawer slide',
  correderas: 'drawer slides',
  riel: 'track',
  rieles: 'tracks',
  guia: 'guide',
  guía: 'guide',
  guias: 'guides',
  guías: 'guides',
  herraje: 'hardware',
  herrajes: 'hardware',
  accesorio: 'accessory',
  accesorios: 'accessories',
  tope: 'stop',
  topes: 'stops',
  amortiguador: 'damper',
  amortiguacion: 'damping',
  amortiguación: 'damping',
  brazo: 'arm',
  piston: 'gas strut',
  pistón: 'gas strut',
  pistones: 'gas struts',
  cerrador: 'closer',
  pasador: 'bolt latch',
  picaporte: 'latch',
  celosia: 'louver',
  celosía: 'louver',
  celosias: 'louvers',
  celosías: 'louvers',
  ventilacion: 'ventilation',
  ventilación: 'ventilation',
  rejilla: 'grille',
  rejillas: 'grilles',

  // Faucets & sanitaryware
  griferia: 'faucets',
  grifería: 'faucets',
  grifo: 'faucet',
  grifos: 'faucets',
  llave: 'key',
  llaves: 'keys',
  mezcladora: 'mixer',
  mezcladoras: 'mixers',
  monomando: 'single-handle mixer',
  bimando: 'two-handle mixer',
  inodoro: 'toilet',
  inodoros: 'toilets',
  sanitario: 'sanitary',
  sanitaria: 'sanitary',
  tanque: 'tank',
  taza: 'bowl',
  asiento: 'seat',
  tapa_inodoro: 'lid',
  lavatorio: 'bathroom sink',
  lavatorios: 'bathroom sinks',
  lavamanos: 'bathroom sink',
  fregadero: 'kitchen sink',
  fregaderos: 'kitchen sinks',
  tarja: 'sink',
  tina: 'tub',
  banera: 'bathtub',
  bañera: 'bathtub',
  ducha: 'shower',
  duchas: 'showers',
  regadera: 'showerhead',
  rociador: 'showerhead',
  valvula: 'valve',
  válvula: 'valve',
  valvulas: 'valves',
  válvulas: 'valves',
  desague: 'drain',
  desagüe: 'drain',
  desagues: 'drains',
  desagües: 'drains',
  sifon: 'P-trap',
  sifón: 'P-trap',
  canasta: 'strainer basket',
  rebalse: 'overflow',
  aireador: 'aerator',
  cartucho: 'cartridge',
  manguera: 'supply hose',
  mangueras: 'supply hoses',
  toallero: 'towel bar',
  toalleros: 'towel bars',
  jabonera: 'soap dish',
  dispensador: 'dispenser',
  portarrollo: 'toilet paper holder',
  gancho: 'hook',
  ganchos: 'hooks',
  escobillero: 'toilet brush holder',
  bidet: 'bidet',
  mingitorio: 'urinal',
  orinal: 'urinal',
  triturador: 'garbage disposal',
  campana: 'range hood',
  extractor: 'exhaust fan',
  extractora: 'exhaust hood',

  // Ceilings, floors & cladding
  cielo: 'ceiling',
  cielos: 'ceilings',
  piso: 'flooring',
  pisos: 'flooring',
  suelo: 'floor',
  rodapie: 'baseboard',
  rodapié: 'baseboard',
  rodapies: 'baseboards',
  rodapiés: 'baseboards',
  zoclo: 'baseboard',
  tablilla: 'slat',
  tablillas: 'slats',
  liston: 'batten',
  listón: 'batten',
  listones: 'battens',
  duela: 'plank',
  duelas: 'planks',
  lamina: 'sheet',
  lámina: 'sheet',
  laminas: 'sheets',
  láminas: 'sheets',
  placa: 'plate',
  placas: 'plates',
  loseta: 'tile',
  losetas: 'tiles',
  azulejo: 'wall tile',
  enchape: 'veneer',
  revestimiento: 'cladding',
  forro: 'cladding',
  forrado: 'clad',
  forrada: 'clad',
  muro: 'wall',
  muros: 'walls',
  pared: 'wall',
  paredes: 'walls',
  techo: 'ceiling',
  techos: 'ceilings',
  columna: 'column',
  columnas: 'columns',
  viga: 'beam',
  vigas: 'beams',
  grada: 'stair',
  gradas: 'stairs',
  escalera: 'staircase',
  peldaño: 'step tread',
  peldano: 'step tread',
  huella: 'tread',
  contrahuella: 'riser',
  pergolado: 'pergola',
  pergola: 'pergola',
  pérgola: 'pergola',

  // Materials, boards, stones & metals
  tablero: 'panel',
  tableros: 'panels',
  panel: 'panel',
  paneles: 'panels',
  melamina: 'melamine',
  aglomerado: 'particleboard',
  contrachapado: 'plywood',
  triplay: 'plywood',
  madera: 'wood',
  roble: 'oak',
  nogal: 'walnut',
  teca: 'teak',
  ceniza: 'ash',
  fresno: 'ash',
  cedro: 'cedar',
  caoba: 'mahogany',
  pino: 'pine',
  guanacaste: 'guanacaste wood',
  cenizaro: 'cenizaro wood',
  cenízaro: 'cenizaro wood',
  almendro: 'almendro wood',
  toscano: 'toscano',
  enchapado: 'veneered',
  enchapada: 'veneered',
  enchapados: 'veneered',
  enchapadas: 'veneered',
  laminado: 'laminate',
  laminada: 'laminated',
  lacado: 'lacquered',
  lacada: 'lacquered',
  lacados: 'lacquered',
  lacadas: 'lacquered',
  laca: 'lacquer',
  pintado: 'painted',
  pintada: 'painted',
  pintura: 'paint',
  barniz: 'varnish',
  barnizado: 'varnished',
  sellado: 'sealed',
  sellador: 'sealer',
  silicona: 'silicone',
  termoformado: 'thermofoil',
  termoforrado: 'thermofoil',
  termo_fusion: 'heat-fused',
  hidrofugo: 'moisture-resistant',
  hidrófugo: 'moisture-resistant',
  hidrofuga: 'moisture-resistant',
  hidrófuga: 'moisture-resistant',
  ignifugo: 'fire-retardant',
  ignífugo: 'fire-retardant',
  ignifuga: 'fire-retardant',
  ignífuga: 'fire-retardant',
  acustico: 'acoustic',
  acústico: 'acoustic',
  acustica: 'acoustic',
  acústica: 'acoustic',
  solido: 'solid',
  sólido: 'solid',
  solida: 'solid',
  sólida: 'solid',
  semisolido: 'semi-solid',
  semisólido: 'semi-solid',
  semisolida: 'semi-solid',
  semisólida: 'semi-solid',
  hueco: 'hollow',
  hueca: 'hollow',
  tambor: 'hollow-core',
  cuarzo: 'quartz',
  granito: 'granite',
  marmol: 'marble',
  mármol: 'marble',
  porcelanato: 'porcelain tile',
  porcelanico: 'porcelain',
  porcelánico: 'porcelain',
  ceramica: 'ceramic',
  cerámica: 'ceramic',
  piedra: 'stone',
  terrazo: 'terrazzo',
  concreto: 'concrete',
  cemento: 'cement',
  fibrocemento: 'fiber cement',
  yeso: 'gypsum',
  vinil: 'vinyl',
  vinilo: 'vinyl',
  vinilico: 'vinyl',
  vinílico: 'vinyl',
  acero: 'steel',
  hierro: 'iron',
  aluminio: 'aluminum',
  bronce: 'bronze',
  cobre: 'copper',
  laton: 'brass',
  latón: 'brass',
  cromado: 'chrome',
  cromada: 'chrome',
  cromo: 'chrome',
  niquel: 'nickel',
  níquel: 'nickel',
  titanio: 'titanium',
  inoxidable: 'stainless',
  anodizado: 'anodized',
  anodizada: 'anodized',
  electrostatico: 'powder-coated',
  electrostático: 'powder-coated',
  electrostatica: 'powder-coated',
  electrostática: 'powder-coated',
  vidrio: 'glass',
  cristal: 'glass',
  temperado: 'tempered',
  temperada: 'tempered',
  templado: 'tempered',
  templada: 'tempered',
  esmerilado: 'frosted',
  esmerilada: 'frosted',
  sandblasting: 'sandblasted',
  ahumado: 'smoked',
  ahumada: 'smoked',
  espejo: 'mirror',
  espejos: 'mirrors',
  acrilico: 'acrylic',
  acrílico: 'acrylic',
  policarbonato: 'polycarbonate',

  // Colors & visual tones
  blanco: 'white',
  blanca: 'white',
  blancos: 'white',
  blancas: 'white',
  negro: 'black',
  negra: 'black',
  negros: 'black',
  negras: 'black',
  gris: 'gray',
  grises: 'gray',
  antracita: 'anthracite',
  grafito: 'graphite',
  carbón: 'charcoal',
  carbon: 'charcoal',
  plata: 'silver',
  plateado: 'silver',
  dorado: 'gold',
  champan: 'champagne',
  champán: 'champagne',
  beige: 'beige',
  arena: 'sand',
  crema: 'cream',
  marfil: 'ivory',
  hueso: 'off-white',
  cafe: 'brown',
  café: 'brown',
  marron: 'brown',
  marrón: 'brown',
  taupe: 'taupe',
  topo: 'taupe',
  azul: 'blue',
  verde: 'green',
  rojo: 'red',
  terracota: 'terracotta',
  oscuro: 'dark',
  oscura: 'dark',
  claro: 'light',
  clara: 'light',
  calido: 'warm',
  cálido: 'warm',
  calida: 'warm',
  cálida: 'warm',
  frio: 'cool',
  frío: 'cool',
  fria: 'cool',
  fría: 'cool',
  neutro: 'neutral',
  neutra: 'neutral',
  natural: 'natural',
  mate: 'matte',
  satinado: 'satin',
  satinada: 'satin',
  brillante: 'gloss',
  brillo: 'gloss',
  antihuella: 'anti-fingerprint',
  texturizado: 'textured',
  texturizada: 'textured',
  liso: 'smooth',
  lisa: 'smooth',
  ranurado: 'grooved',
  ranurada: 'grooved',
  acanalado: 'fluted',
  acanalada: 'fluted',
  vetas: 'woodgrain',
  veta: 'grain',

  // Lighting & electrical
  iluminacion: 'lighting',
  iluminación: 'lighting',
  luz: 'light',
  luces: 'lights',
  luminaria: 'light fixture',
  luminarias: 'light fixtures',
  lampara: 'lamp',
  lámpara: 'lamp',
  tira: 'strip',
  tiras: 'strips',
  difusor: 'diffuser',
  transformador: 'power supply',
  fuente: 'power supply',
  sensor: 'sensor',
  sensores: 'sensors',
  interruptor: 'switch',
  apagador: 'switch',
  tomacorriente: 'electrical outlet',
  toma: 'outlet',
  cableado: 'wiring',
  electrico: 'electrical',
  eléctrico: 'electrical',
  electrica: 'electrical',
  eléctrica: 'electrical',
  hidraulico: 'plumbing',
  hidráulico: 'plumbing',
  hidraulica: 'plumbing',
  hidráulica: 'plumbing',
  empotrado: 'recessed',
  empotrada: 'recessed',
  empotrados: 'recessed',
  empotradas: 'recessed',
  sobreponer: 'surface-mount',
  superficial: 'surface-mount',
  suspendido: 'suspended',
  suspendida: 'suspended',

  // Rooms, areas & spaces
  area: 'area',
  área: 'area',
  areas: 'areas',
  áreas: 'areas',
  zona: 'zone',
  zonas: 'zones',
  espacio: 'space',
  espacios: 'spaces',
  sector: 'sector',
  ambiente: 'room',
  ambientes: 'rooms',
  ubicacion: 'location',
  ubicación: 'location',
  cocina: 'kitchen',
  cocinas: 'kitchens',
  bano: 'bathroom',
  baño: 'bathroom',
  banos: 'bathrooms',
  baños: 'bathrooms',
  habitacion: 'bedroom',
  habitación: 'bedroom',
  habitaciones: 'bedrooms',
  dormitorio: 'bedroom',
  dormitorios: 'bedrooms',
  cuarto: 'room',
  cuartos: 'rooms',
  recamara: 'bedroom',
  recámara: 'bedroom',
  sala: 'living room',
  salas: 'living rooms',
  comedor: 'dining area',
  terraza: 'terrace',
  terrazas: 'terraces',
  balcon: 'balcony',
  balcón: 'balcony',
  jardin: 'garden',
  jardín: 'garden',
  patio: 'patio',
  lavanderia: 'laundry',
  lavandería: 'laundry',
  pilas: 'laundry',
  oficina: 'office',
  oficinas: 'offices',
  estudio: 'study',
  despacho: 'office',
  recepcion: 'reception',
  recepción: 'reception',
  vestibulo: 'lobby',
  vestíbulo: 'lobby',
  recibidor: 'foyer',
  pasillo: 'hallway',
  corredor: 'corridor',
  bodega: 'storage room',
  garaje: 'garage',
  cochera: 'garage',
  sotano: 'basement',
  sótano: 'basement',
  atico: 'attic',
  ático: 'attic',
  azotea: 'rooftop',
  gimnasio: 'gym',
  cine: 'home theater',
  bar: 'bar',
  cava: 'wine cellar',
  proyecto: 'project',
  residencia: 'residence',
  residencial: 'residential',
  comercial: 'commercial',
  casa: 'house',
  vivienda: 'residence',
  apartamento: 'apartment',
  condominio: 'condominium',
  edificio: 'building',
  torre: 'tower',
  bloque: 'block',
  nivel: 'level',
  planta: 'floor',
  lote: 'lot',

  // Dimensions, positions & mechanics
  medida: 'dimension',
  medidas: 'dimensions',
  dimension: 'dimension',
  dimensión: 'dimension',
  dimensiones: 'dimensions',
  espesor: 'thickness',
  grosor: 'thickness',
  altura: 'height',
  alto: 'high',
  ancho: 'width',
  largo: 'length',
  profundidad: 'depth',
  diametro: 'diameter',
  diámetro: 'diameter',
  radio: 'radius',
  aproximado: 'approximate',
  aproximada: 'approximate',
  aproximados: 'approximate',
  aproximadas: 'approximate',
  aprox: 'approx.',
  estimado: 'estimated',
  estimada: 'estimated',
  superior: 'upper',
  superiores: 'upper',
  inferior: 'lower',
  inferiores: 'lower',
  alta: 'upper',
  altas: 'upper',
  altos: 'upper',
  baja: 'lower',
  bajo: 'under',
  bajas: 'lower',
  bajos: 'lower',
  central: 'central',
  esquina: 'corner',
  esquinero: 'corner',
  izquierda: 'left',
  izquierdo: 'left',
  derecha: 'right',
  derecho: 'right',
  frontal: 'front',
  posterior: 'rear',
  trasero: 'rear',
  interior: 'interior',
  interiores: 'interior',
  exterior: 'exterior',
  exteriores: 'exterior',
  interno: 'internal',
  interna: 'internal',
  internos: 'internal',
  internas: 'internal',
  externo: 'external',
  externa: 'external',
  doble: 'double',
  triple: 'triple',
  sencilla: 'single',
  sencillo: 'single',
  simple: 'single',
  principal: 'main',
  principales: 'main',
  secundaria: 'secondary',
  secundario: 'secondary',
  secundarios: 'secondary',
  secundarias: 'secondary',
  auxiliar: 'auxiliary',
  visitas: 'guest',
  huespedes: 'guest',
  huéspedes: 'guest',
  servicio: 'service',
  flotante: 'floating',
  colgante: 'hanging',
  aereo: 'upper',
  aéreo: 'upper',
  aereos: 'upper',
  aéreos: 'upper',
  abatible: 'hinged',
  abatibles: 'hinged',
  batiente: 'swing',
  batientes: 'swing',
  corrediza: 'sliding',
  corredizo: 'sliding',
  corredizas: 'sliding',
  corredizos: 'sliding',
  pivotante: 'pivot',
  plegable: 'folding',
  extraible: 'pull-out',
  extraíble: 'pull-out',
  extraibles: 'pull-out',
  extraíbles: 'pull-out',
  extraccion: 'extension',
  extracción: 'extension',
  telescopica: 'telescopic',
  telescópica: 'telescopic',
  telescopicas: 'telescopic',
  telescópicas: 'telescopic',
  oculta: 'concealed',
  oculto: 'concealed',
  ocultas: 'concealed',
  ocultos: 'concealed',
  integrado: 'integrated',
  integrada: 'integrated',
  integrados: 'integrated',
  integradas: 'integrated',
  regulable: 'adjustable',
  regulables: 'adjustable',
  ajustable: 'adjustable',
  ajustables: 'adjustable',
  desmontable: 'removable',
  removible: 'removable',
  fijo: 'fixed',
  fija: 'fixed',
  fijos: 'fixed',
  fijas: 'fixed',
  abierto: 'open',
  abierta: 'open',
  abiertos: 'open',
  abiertas: 'open',
  cerrado: 'closed',
  cerrada: 'closed',
  modular: 'modular',
  lineal: 'linear',
  curvo: 'curved',
  curva: 'curved',
  redondo: 'round',
  redonda: 'round',
  cuadrado: 'square',
  cuadrada: 'square',
  rectangular: 'rectangular',
  ovalado: 'oval',
  ovalada: 'oval',
  horizontal: 'horizontal',
  vertical: 'vertical',
  diagonal: 'diagonal',
  inclinado: 'angled',
  inclinada: 'angled',
  biselado: 'beveled',
  biselada: 'beveled',

  // Verbs, scope & commercial terms
  incluye: 'includes',
  incluido: 'included',
  incluida: 'included',
  incluidos: 'included',
  incluidas: 'included',
  exclusiones: 'exclusions',
  exclusion: 'exclusion',
  exclusión: 'exclusion',
  excluye: 'excludes',
  instalacion: 'installation',
  instalación: 'installation',
  instalado: 'installed',
  instalada: 'installed',
  instalados: 'installed',
  instaladas: 'installed',
  montaje: 'installation',
  fabricacion: 'manufacturing',
  fabricación: 'manufacturing',
  fabricado: 'manufactured',
  fabricada: 'manufactured',
  fabricados: 'manufactured',
  fabricadas: 'manufactured',
  elaborado: 'crafted',
  elaborada: 'crafted',
  elaborados: 'crafted',
  elaboradas: 'crafted',
  confeccionado: 'crafted',
  confeccionada: 'crafted',
  construido: 'built',
  construida: 'built',
  transporte: 'delivery',
  flete: 'freight',
  acarreo: 'handling',
  envio: 'shipping',
  envío: 'shipping',
  suministro: 'supply',
  suministrado: 'supplied',
  suministrada: 'supplied',
  diseno: 'design',
  diseño: 'design',
  disenado: 'designed',
  diseñado: 'designed',
  disenada: 'designed',
  diseñada: 'designed',
  acabado: 'finish',
  acabados: 'finishes',
  material: 'material',
  materiales: 'materials',
  sistema: 'system',
  sistemas: 'systems',
  linea: 'line',
  línea: 'line',
  serie: 'series',
  modelo: 'model',
  codigo: 'code',
  código: 'code',
  marca: 'brand',
  referencia: 'reference',
  vista: 'view',
  detalle: 'detail',
  detalles: 'details',
  descripcion: 'description',
  descripción: 'description',
  especificacion: 'specification',
  especificación: 'specification',
  especificaciones: 'specifications',
  general: 'general',
  tecnica: 'technical',
  técnica: 'technical',
  tecnico: 'technical',
  técnico: 'technical',
  opcional: 'optional',
  adicional: 'additional',
  adicionales: 'additional',
  extra: 'extra',
  extras: 'extras',
  ajuste: 'adjustment',
  ajustes: 'adjustments',
  garantia: 'warranty',
  garantía: 'warranty',
  entrega: 'delivery',
  pago: 'payment',
  pagos: 'payments',
  adelanto: 'advance',
  saldo: 'balance',
  contra: 'upon',
  firma: 'signature',
  orden: 'order',
  produccion: 'production',
  producción: 'production',
  aprobacion: 'approval',
  aprobación: 'approval',
  aprobado: 'approved',
  aprobada: 'approved',
  plano: 'drawing',
  planos: 'drawings',
  sitio: 'site',
  obra: 'work',
  color: 'color',
  colores: 'colors',
  tono: 'tone',
  tonos: 'tones',
  textura: 'texture',
  cantidad: 'quantity',
  unidad: 'unit',
  unidades: 'units',
  pieza: 'piece',
  piezas: 'pieces',
  juego: 'set',
  juegos: 'sets',
  par: 'pair',
  pares: 'pairs',
  completo: 'complete',
  completa: 'complete',
  completos: 'complete',
  completas: 'complete',
  integral: 'complete',
  basico: 'basic',
  básico: 'basic',
  basica: 'basic',
  básica: 'basic',
  estandar: 'standard',
  estándar: 'standard',
  especial: 'custom',
  especiales: 'custom',
  importado: 'imported',
  importada: 'imported',
  nacional: 'local',
  europeo: 'European',
  europea: 'European',
  europeos: 'European',
  europeas: 'European',
  italiano: 'Italian',
  italiana: 'Italian',
  limpieza: 'cleaning',
  nivelacion: 'leveling',
  nivelación: 'leveling',
  alineacion: 'alignment',
  alineación: 'alignment',
  rectificacion: 'verification',
  rectificación: 'verification',
  proteccion: 'protection',
  protección: 'protection',
  perimetral: 'perimeter',
  perimetro: 'perimeter',
  perímetro: 'perimeter',
  densidad: 'density',
  capacidad: 'capacity',
  resistente: 'resistant',
  humedad: 'moisture',
  agua: 'water',
  energia: 'power',
  energía: 'power',
  drenaje: 'drainage',
  ducto: 'duct',
  electrodomesticos: 'appliances',
  electrodomésticos: 'appliances',
  horno: 'oven',
  hornos: 'ovens',
  microondas: 'microwave',
  refrigeradora: 'refrigerator',
  refrigerador: 'refrigerator',
  nevera: 'refrigerator',
  lavaplatos: 'dishwasher',
  lavavajillas: 'dishwasher',
  lavadora: 'washer',
  secadora: 'dryer',
  plantilla: 'cooktop',
  cocina_gas: 'range',
  vinera: 'wine cooler',
  nota: 'note',
  notas: 'notes',
  observacion: 'observation',
  observación: 'observation',
  observaciones: 'observations',
  alcance: 'scope',
  terminos: 'terms',
  términos: 'terms',
  condiciones: 'conditions',
  precio: 'price',
  precios: 'prices',
  costo: 'cost',
  costos: 'costs',
  valor: 'value',
  descuento: 'discount',
  validez: 'validity',
  disponibilidad: 'availability',
  cliente: 'client',
  clientes: 'clients',
  mismo: 'same',
  misma: 'same',
  unico: 'single',
  único: 'single',
  unica: 'single',
  única: 'single',
  otro: 'other',
  otra: 'other',
  otros: 'others',
  otras: 'others',
  tipo: 'type',
  forma: 'shape',
  uso: 'use',
  aplicacion: 'application',
  aplicación: 'application',
  carga: 'load',
  peso: 'weight',
  personas: 'people',
  calidad: 'quality',
  suave: 'soft',
  suaves: 'soft',
  duro: 'hard',
  dura: 'hard',
  ligero: 'lightweight',
  ligera: 'lightweight',
  pesado: 'heavy-duty',
  pesada: 'heavy-duty',
  reforzado: 'reinforced',
  reforzada: 'reinforced',
  reforzados: 'reinforced',
  reforzadas: 'reinforced',
  antideslizante: 'non-slip',
  impermeable: 'waterproof',
  lavable: 'washable',
  ecologico: 'eco-friendly',
  ecológico: 'eco-friendly',
  ecologica: 'eco-friendly',
  ecológica: 'eco-friendly',
  nuevo: 'new',
  nueva: 'new',
  nuevos: 'new',
  nuevas: 'new',
  existente: 'existing',
  existentes: 'existing',
  previo: 'prior',
  previa: 'prior',
  final: 'final',
  finales: 'final',
  inicial: 'initial',
  parcial: 'partial',
  total: 'total',
  solo: 'only',
  solamente: 'only',
  unicamente: 'only',
  únicamente: 'only',
  tambien: 'also',
  también: 'also',
  ademas: 'in addition',
  además: 'in addition',
  mientras: 'while',
  durante: 'during',
  antes: 'before',
  despues: 'after',
  después: 'after',
  segun: 'per',
  según: 'per',
  mediante: 'via',
  hacia: 'toward',
  desde: 'from',
  hasta: 'up to',
  sobre: 'countertop',
  sobres: 'countertops',
  encimera: 'countertop',
  encimeras: 'countertops',
  mesada: 'countertop',
  mesadas: 'countertops',
  salpicadero: 'backsplash',
  salpicaderos: 'backsplashes',
  zocalo_salpicadero: 'upstand',
  primer: 'first',
  primero: 'first',
  primera: 'first',
  segundo: 'second',
  segunda: 'second',
  tercer: 'third',
  tercero: 'third',
  tercera: 'third',
  cuarta: 'fourth',
  uno: 'one',
  dos: 'two',
  tres: 'three',
  cuatro: 'four',
  cinco: 'five',
  seis: 'six',
  siete: 'seven',
  ocho: 'eight',
  nueve: 'nine',
  diez: 'ten',
  once: 'eleven',
  doce: 'twelve',

  // Office, commercial, general nouns, adjectives & verbs for free-form descriptions
  trabajo: 'work',
  trabajos: 'works',
  estacion: 'workstation',
  estación: 'workstation',
  estaciones: 'workstations',
  puesto: 'station',
  puestos: 'stations',
  cubiculo: 'cubicle',
  cubículo: 'cubicle',
  cubiculos: 'cubicles',
  cubículos: 'cubicles',
  archivero: 'file cabinet',
  archiveros: 'file cabinets',
  archivador: 'file cabinet',
  archivadores: 'file cabinets',
  mostrador: 'counter',
  mostradores: 'counters',
  mampara: 'partition',
  mamparas: 'partitions',
  tabique: 'partition',
  tabiques: 'partitions',
  pasacable: 'cable grommet',
  pasacables: 'cable grommets',
  bandeja: 'tray',
  bandejas: 'trays',
  teclado: 'keyboard',
  faldon: 'modesty panel',
  faldón: 'modesty panel',
  faldones: 'modesty panels',
  casillero: 'locker',
  casilleros: 'lockers',
  locker: 'locker',
  lockers: 'lockers',
  papelera: 'waste bin',
  basurero: 'waste bin',
  carpeta: 'folder',
  carpetas: 'folders',
  archivo: 'file',
  archivos: 'files',
  ejecutivo: 'executive',
  ejecutiva: 'executive',
  operativo: 'operational',
  operativa: 'operational',
  gerencial: 'managerial',
  cocineta: 'kitchenette',
  cafeteria: 'breakroom',
  cafetería: 'breakroom',
  colaborador: 'staff member',
  colaboradores: 'staff',
  empleado: 'employee',
  empleados: 'employees',
  persona: 'person',
  movil: 'mobile',
  móvil: 'mobile',
  moviles: 'mobile',
  móviles: 'mobile',
  metal: 'metal',
  metalico: 'metal',
  metálico: 'metal',
  metalica: 'metal',
  metálica: 'metal',
  metalicos: 'metal',
  metálicos: 'metal',
  metalicas: 'metal',
  metálicas: 'metal',
  plastico: 'plastic',
  plástico: 'plastic',
  plastica: 'plastic',
  plástica: 'plastic',
  plasticos: 'plastic',
  plásticos: 'plastic',
  plasticas: 'plastic',
  plásticas: 'plastic',
  ergonomico: 'ergonomic',
  ergonómico: 'ergonomic',
  ergonomica: 'ergonomic',
  ergonómica: 'ergonomic',
  tubo: 'tube',
  tubos: 'tubes',
  tubular: 'tubular',
  perfil: 'profile',
  perfiles: 'profiles',
  canal: 'channel',
  canales: 'channels',
  canaleta: 'raceway',
  regleta: 'power strip',
  datos: 'data',
  red: 'network',
  voz: 'voice',
  rueda: 'caster',
  ruedas: 'casters',
  freno: 'brake',
  giratorio: 'swivel',
  giratoria: 'swivel',
  giratorios: 'swivel',
  giratorias: 'swivel',
  deslizable: 'sliding',
  deslizante: 'sliding',
  retractil: 'retractable',
  retráctil: 'retractable',
  extensible: 'extendable',
  elevable: 'lift-up',
  rebatible: 'flip-up',
  terminacion: 'finish',
  terminación: 'finish',
  terminaciones: 'finishes',
  elemento: 'element',
  elementos: 'elements',
  componente: 'component',
  componentes: 'components',
  paquete: 'package',
  opcion: 'option',
  opción: 'option',
  opciones: 'options',
  tamano: 'size',
  tamaño: 'size',
  tamanos: 'sizes',
  tamaños: 'sizes',
  distribucion: 'layout',
  distribución: 'layout',
  configuracion: 'configuration',
  configuración: 'configuration',
  elevacion: 'elevation',
  elevación: 'elevation',
  corte: 'cut',
  cortes: 'cuts',
  perforacion: 'hole',
  perforación: 'hole',
  orificio: 'hole',
  orificios: 'holes',
  calado: 'cutout',
  union: 'joint',
  unión: 'joint',
  uniones: 'joints',
  ensamble: 'assembly',
  tornillo: 'screw',
  tornillos: 'screws',
  tornilleria: 'fasteners',
  tornillería: 'fasteners',
  anclaje: 'anchoring',
  anclajes: 'anchors',
  escuadra: 'bracket',
  escuadras: 'brackets',
  soporte: 'support',
  soportes: 'supports',
  apoyo: 'support',
  base: 'base',
  bases: 'bases',
  parte: 'part',
  partes: 'parts',
  seccion: 'section',
  sección: 'section',
  secciones: 'sections',
  tramo: 'section',
  tramos: 'sections',
  lado: 'side',
  lados: 'sides',
  cara: 'face',
  caras: 'faces',
  borde: 'edge',
  bordes: 'edges',
  esquinas: 'corners',
  angulo: 'angle',
  ángulo: 'angle',
  angulos: 'angles',
  ángulos: 'angles',
  extremo: 'end',
  extremos: 'ends',
  centro: 'center',
  medio: 'middle',
  media: 'middle',
  hule: 'rubber',
  goma: 'rubber',
  fieltro: 'felt',
  tela: 'fabric',
  tapiz: 'upholstery',
  tapizado: 'upholstered',
  tapizada: 'upholstered',
  cuero: 'leather',
  espuma: 'foam',
  malla: 'mesh',
  pulido: 'polished',
  pulida: 'polished',
  cepillado: 'brushed',
  cepillada: 'brushed',
  galvanizado: 'galvanized',
  galvanizada: 'galvanized',
  soldado: 'welded',
  soldada: 'welded',
  atornillado: 'screwed',
  atornillada: 'screwed',
  fijado: 'secured',
  fijada: 'secured',
  anclado: 'anchored',
  anclada: 'anchored',
  colgado: 'hung',
  colgada: 'hung',
  apoyado: 'supported',
  apoyada: 'supported',
  montado: 'mounted',
  montada: 'mounted',
  colocado: 'placed',
  colocada: 'placed',
  ubicado: 'located',
  ubicada: 'located',
  distribuido: 'distributed',
  distribuida: 'distributed',
  dividido: 'divided',
  dividida: 'divided',
  separado: 'separated',
  separada: 'separated',
  protegido: 'protected',
  protegida: 'protected',
  equipado: 'equipped',
  equipada: 'equipped',
  compuesto: 'composed',
  compuesta: 'composed',
  conformado: 'formed',
  conformada: 'formed',
  adaptado: 'adapted',
  adaptada: 'adapted',
  ajustado: 'adjusted',
  ajustada: 'adjusted',
  nivelado: 'leveled',
  nivelada: 'leveled',
  alineado: 'aligned',
  alineada: 'aligned',
  terminado: 'finished',
  terminada: 'finished',
  entregado: 'delivered',
  entregada: 'delivered',
  requerido: 'required',
  requerida: 'required',
  solicitado: 'requested',
  solicitada: 'requested',
  confirmado: 'confirmed',
  confirmada: 'confirmed',
  verificado: 'verified',
  verificada: 'verified',
  definido: 'defined',
  definida: 'defined',
  seleccionado: 'selected',
  seleccionada: 'selected',
  especificado: 'specified',
  especificada: 'specified',
  cotizado: 'quoted',
  cotizada: 'quoted',
  indicado: 'indicated',
  indicada: 'indicated',
  tiene: 'has',
  tienen: 'have',
  lleva: 'features',
  llevan: 'feature',
  posee: 'features',
  contiene: 'contains',
  consta: 'consists',
  comprende: 'comprises',
  permite: 'allows',
  ofrece: 'offers',
  brinda: 'provides',
  soporta: 'supports',
  resiste: 'resists',
  requiere: 'requires',
  requieren: 'require',
  aplica: 'applies',
  incluyen: 'include',
  excluyen: 'exclude',
  fabricar: 'manufacture',
  instalar: 'install',
  entregar: 'deliver',
  colocar: 'place',
  suministrar: 'supply',
  ajustar: 'adjust',
  nivelar: 'level',
  sellar: 'seal',
  limpiar: 'clean',
  verificar: 'verify',
  definir: 'define',
  confirmar: 'confirm',
  aprobar: 'approve',
  elegir: 'select',
  seleccionar: 'select',
  recto: 'straight',
  recta: 'straight',
  rectos: 'straight',
  rectas: 'straight',
  curvos: 'curved',
  curvas: 'curved',
  redondeado: 'rounded',
  redondeada: 'rounded',
  perforado: 'perforated',
  perforada: 'perforated',
  ancho_adj: 'wide',
  ancha: 'wide',
  anchos: 'wide',
  anchas: 'wide',
  angosto: 'narrow',
  angosta: 'narrow',
  profundo: 'deep',
  profunda: 'deep',
  grueso: 'thick',
  gruesa: 'thick',
  delgado: 'thin',
  delgada: 'thin',
  larga: 'long',
  largos: 'long',
  largas: 'long',
  corto: 'short',
  corta: 'short',
  cortos: 'short',
  cortas: 'short',
  pequeno: 'small',
  pequeño: 'small',
  pequena: 'small',
  pequeña: 'small',
  pequenos: 'small',
  pequeños: 'small',
  pequenas: 'small',
  pequeñas: 'small',
  mediano: 'medium',
  mediana: 'medium',
  medianos: 'medium',
  medianas: 'medium',
  grande: 'large',
  grandes: 'large',
  mayor: 'greater',
  menor: 'smaller',
  maximo: 'maximum',
  máximo: 'maximum',
  maxima: 'maximum',
  máxima: 'maximum',
  minimo: 'minimum',
  mínimo: 'minimum',
  minima: 'minimum',
  mínima: 'minimum',
  promedio: 'average',
  exacto: 'exact',
  exacta: 'exact',
  disponible: 'available',
  disponibles: 'available',
  necesario: 'necessary',
  necesaria: 'necessary',
  adecuado: 'suitable',
  adecuada: 'suitable',
  correspondiente: 'corresponding',
  respectivo: 'respective',
  respectiva: 'respective',
  siguiente: 'following',
  siguientes: 'following',
  anterior: 'previous',
  anteriores: 'previous',
  actual: 'current',
  tipico: 'typical',
  típico: 'typical',
  tipica: 'typical',
  típica: 'typical',
  comun: 'common',
  común: 'common',
  comunes: 'common',
  generales: 'general',
  especifico: 'specific',
  específico: 'specific',
  especifica: 'specific',
  específica: 'specific',
  varios: 'several',
  varias: 'several',
  multiples: 'multiple',
  múltiples: 'multiple',
  diversos: 'various',
  diversas: 'various',
  diferentes: 'different',
  distintos: 'distinct',
  distintas: 'distinct',
  iguales: 'equal',
  similar: 'similar',
  similares: 'similar',
  equivalente: 'equivalent',
  equivalentes: 'equivalent',
  libre: 'free',
  libres: 'free',
  limpio: 'clean',
  limpia: 'clean',
  seco: 'dry',
  seca: 'dry',
  listo: 'ready',
  lista: 'ready',
  visibles: 'visible',
  visible: 'visible',
};

// Build accent-insensitive lookup maps (keep-ñ first, then full ASCII fallback)
const WORD_GLOSSARY_EXACT: Record<string, string> = {};
const WORD_GLOSSARY_NO_ACCENTS: Record<string, string> = {};
const WORD_GLOSSARY_ASCII: Record<string, string> = {};

for (const [key, val] of Object.entries(WORD_GLOSSARY_RAW)) {
  const lower = key.toLowerCase();
  WORD_GLOSSARY_EXACT[lower] = val;
  const noAcc = stripAccentsKeepN(lower);
  if (!WORD_GLOSSARY_NO_ACCENTS[noAcc]) {
    WORD_GLOSSARY_NO_ACCENTS[noAcc] = val;
  }
  const ascii = stripDiacritics(lower);
  if (!WORD_GLOSSARY_ASCII[ascii]) {
    WORD_GLOSSARY_ASCII[ascii] = val;
  }
}

const CONNECTOR_GLOSSARY: Record<string, string> = {
  de: 'of',
  del: 'of the',
  en: 'in',
  con: 'with',
  sin: 'without',
  para: 'for',
  por: 'by',
  y: 'and',
  e: 'and',
  o: 'or',
  u: 'or',
  ni: 'or',
  segun: 'per',
  según: 'per',
  hasta: 'up to',
  entre: 'between',
  todo: 'all',
  toda: 'all',
  todos: 'all',
  todas: 'all',
  cada: 'each',
  ambos: 'both',
  ambas: 'both',
  los: 'the',
  las: 'the',
  el: 'the',
  la: 'the',
  al: 'to the',
  un: 'a',
  una: 'a',
  unos: 'some',
  unas: 'some',
  su: 'its',
  sus: 'their',
  este: 'this',
  estos: 'these',
  estas: 'these',
  ese: 'that',
  esa: 'that',
  esos: 'those',
  esas: 'those',
  que: 'that',
  cual: 'which',
  cuales: 'which',
  como: 'such as',
  donde: 'where',
  cuando: 'when',
  mas: 'more',
  más: 'more',
  menos: 'less',
  muy: 'very',
  dentro: 'inside',
  fuera: 'outside',
  encima: 'above',
  debajo: 'below',
  junto: 'alongside',
  incluso: 'including',
  excepto: 'except',
  salvo: 'except',
  pero: 'but',
  es: 'is',
  son: 'are',
  esta: 'is',
  está: 'is',
  estan: 'are',
  están: 'are',
  sera: 'will be',
  será: 'will be',
  seran: 'will be',
  serán: 'will be',
};

const IDENTIFIER_HEAD_NOUNS = new Set([
  'torre',
  'bloque',
  'lote',
  'nivel',
  'piso',
  'linea',
  'línea',
  'serie',
  'modelo',
  'tipo',
  'seccion',
  'sección',
  'modulo',
  'módulo',
  'puerta',
  'casa',
  'apartamento',
  'edificio',
  'fase',
  'etapa',
  'opcion',
  'opción',
  'zona',
  'area',
  'área',
  'bano',
  'baño',
  'habitacion',
  'habitación',
  'dormitorio',
  'tower',
  'block',
  'lot',
  'level',
  'floor',
  'line',
  'series',
  'model',
  'type',
  'section',
  'module',
  'door',
  'house',
  'apartment',
  'building',
  'phase',
  'stage',
  'option',
  'zone',
  'area',
  'bathroom',
  'bedroom',
]);

// Tokens that are valid technical units / acronyms and should remain lowercase or as-is
const UNIT_TOKENS = new Set(['mm', 'cm', 'm', 'ml', 'm²', 'm2', 'kg', 'lb', 'lm', 'und', 'unds', 'k', 'w', 'v', 'a']);

function lookupWordGlossary(token: string): string | undefined {
  const lower = token.toLowerCase();
  return (
    WORD_GLOSSARY_EXACT[lower] ??
    WORD_GLOSSARY_NO_ACCENTS[stripAccentsKeepN(lower)] ??
    WORD_GLOSSARY_ASCII[stripDiacritics(lower)]
  );
}

function translateSingleLine(line: string, lineIsAllCaps: boolean): string {
  if (!line || !line.trim()) return line;

  // Preserve leading whitespace and list bullet/numbering markers cleanly
  const bulletMatch = line.match(
    /^(\s*(?:[•●▪▫‣◦\*·\-–—]|(?:\d{1,3}|[a-zA-Z])[.)])\s+)(.*)$/
  );
  if (bulletMatch) {
    const [, prefix, body] = bulletMatch;
    return `${prefix}${translateSingleLine(body, lineIsAllCaps)}`;
  }

  // Handle section / area label prefixes like "Área: Cocina Principal" or "Incluye: ..."
  // Avoid matching URLs (`http://`, `https://`) or clock times (`10:30`).
  const colonIdx = line.indexOf(':');
  if (colonIdx > 0 && colonIdx <= 60) {
    const beforeColon = line.slice(0, colonIdx);
    const afterColon = line.slice(colonIdx + 1);
    const isUrlOrTime =
      /https?$/i.test(beforeColon.trim()) || /\d$/.test(beforeColon) && /^\d/.test(afterColon);
    if (!isUrlOrTime) {
      const translatedLeft = translateLineBody(beforeColon, lineIsAllCaps);
      const translatedRight = afterColon.trim()
        ? translateLineBody(afterColon, lineIsAllCaps)
        : afterColon;
      return `${translatedLeft}:${translatedRight}`;
    }
  }

  return translateLineBody(line, lineIsAllCaps);
}

function translateLineBody(text: string, lineIsAllCaps: boolean): string {
  if (!text || !text.trim()) return text;
  let result = text;

  // 1. Apply exact multi-word & domain phrases (accent-insensitive, case-preserving)
  for (const rule of EXACT_PHRASE_RULES) {
    result = result.replace(rule.regex, (match, ...args) => {
      if (typeof rule.replace === 'function') {
        const groups = args.slice(0, -2).map((g) => String(g ?? ''));
        return rule.replace(match, ...groups);
      }
      return preserveCase(match, rule.replace);
    });
  }

  // 2. Apply structural Spanish "measurement / de+dim / color / per unit" rules
  for (const rule of STRUCTURAL_NOUN_DE_MODIFIER_RULES) {
    result = result.replace(rule.regex, (match, ...args) => {
      if (typeof rule.replace === 'function') {
        const groups = args.slice(0, -2).map((g) => String(g ?? ''));
        return rule.replace(match, ...groups);
      }
      return preserveCase(match, rule.replace);
    });
  }

  // 3. Context-sensitive "sobre" when it functions as preposition ("installed on...", "on the...")
  // vs noun ("countertop"). If followed by an article/surface noun or preceded by placement participle -> "on".
  result = result.replace(
    new RegExp(
      `${WB_START}(?:(instalad[oa]s?|montad[oa]s?|colocad[oa]s?|fijad[oa]s?|apoyad[oa]s?|aplicad[oa]s?)\\s+)?sobre\\s+(el|la|los|las|un|una|nivel|piso|pared|techo|muro|estructura|mueble|isla|superficie)${WB_END}`,
      'gi'
    ),
    (match, verb, nextWord) => {
      const prefix = verb ? `${verb} ` : '';
      return preserveCase(match, `${prefix}on ${nextWord}`);
    }
  );

  // 4. Token-level glossary & connector translation with identifier protection
  const tokens = result.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+|[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/g);
  if (!tokens) return result;

  let prevWordLower = '';
  const translatedTokens = tokens.map((token) => {
    if (!/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+$/.test(token)) {
      return token;
    }

    const lower = token.toLowerCase();
    const asciiLower = stripDiacritics(lower);

    // Protect single-letter identifiers (e.g. "Torre A", "Modelo E", "Tipo U", "Bloque O")
    if (token.length === 1 && IDENTIFIER_HEAD_NOUNS.has(prevWordLower)) {
      prevWordLower = lower;
      return token;
    }

    // Protect isolated single uppercase letters like "L", "U", "T", "O", "E" when NOT inside an ALL-CAPS sentence
    if (
      token.length === 1 &&
      !lineIsAllCaps &&
      token === token.toUpperCase() &&
      ['y', 'e', 'o', 'u'].includes(lower)
    ) {
      prevWordLower = lower;
      return token;
    }

    // Protect technical unit tokens (mm, cm, ml, kg, k, w, v)
    if (UNIT_TOKENS.has(lower)) {
      prevWordLower = lower;
      return token;
    }

    const glossaryHit = lookupWordGlossary(token);
    if (glossaryHit) {
      prevWordLower = lower;
      const out = preserveCase(token, glossaryHit);
      return lineIsAllCaps ? out.toUpperCase() : out;
    }

    const connectorHit =
      CONNECTOR_GLOSSARY[lower] ?? CONNECTOR_GLOSSARY[asciiLower];
    if (connectorHit) {
      prevWordLower = lower;
      const out = preserveCase(token, connectorHit);
      return lineIsAllCaps ? out.toUpperCase() : out;
    }

    prevWordLower = lower;
    return token;
  });

  let joined = translatedTokens.join('');

  // 5. Light English article / preposition polish
  joined = joined.replace(
    /\b(a)\s+(interior|exterior|upper|under|oven|island|aluminum|acrylic|anodized|adjustable|automatic|electric|electrical|electronic|integrated|embedded|oak|ash|espresso|open|extra|angled|arched|LED)\b/gi,
    (m, art, word) => {
      const nArt = art === 'A' ? 'An' : 'an';
      return m === m.toUpperCase() ? `${nArt.toUpperCase()} ${word}` : `${nArt} ${word}`;
    }
  );

  return joined;
}

export function translateSpanishTextToEnglish(
  text: string,
  _aggressive = true
): string {
  if (!text || !text.trim()) return text;

  const lines = text.split(/\r?\n/);
  return lines
    .map((line) => {
      const lettersOnly = line.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '');
      const lineIsAllCaps =
        lettersOnly.length >= 3 &&
        lettersOnly === lettersOnly.toUpperCase() &&
        !/\b(?:mm|cm|ml|kg|und)\b/.test(line);
      return translateSingleLine(line, lineIsAllCaps);
    })
    .join('\n');
}

export function translateUnitForDocument(
  unidad: string | undefined,
  options?: DocumentTranslationOptions
): string {
  const raw = (unidad ?? 'und(s)').trim();
  if (!isEnglishDocument(options)) return raw || 'und(s)';
  const lower = stripDiacritics(raw.toLowerCase()).replace(/\s+/g, ' ');
  if (lower === 'und(s)' || lower === 'und (s)' || lower === 'unds' || lower === 'unidades') {
    return 'unit(s)';
  }
  if (lower === 'und' || lower === 'unidad' || lower === 'u') {
    return 'unit';
  }
  if (lower === 'm²' || lower === 'm2') {
    return 'm²';
  }
  if (lower === 'ml') {
    return 'lm';
  }
  if (lower === 'glb' || lower === 'global') {
    return 'lump sum';
  }
  if (lower === 'jgo' || lower === 'juego') {
    return 'set';
  }
  if (lower === 'pza' || lower === 'pieza') {
    return 'pc';
  }
  if (lower === 'pzas' || lower === 'piezas') {
    return 'pcs';
  }
  if (lower === 'par' || lower === 'pares') {
    return lower === 'par' ? 'pair' : 'pairs';
  }
  if (lower === 'paq' || lower === 'paquete' || lower === 'paquetes') {
    return lower === 'paquetes' ? 'packs' : 'pack';
  }
  if (lower === 'caja' || lower === 'cajas') {
    return lower === 'cajas' ? 'boxes' : 'box';
  }
  if (lower === 'rollo' || lower === 'rollos') {
    return lower === 'rollos' ? 'rolls' : 'roll';
  }
  return translateSpanishTextToEnglish(raw, true);
}

export function translateUnitSummaryForDocument(
  unidadResumen: string | undefined,
  options?: DocumentTranslationOptions
): string {
  const raw = (unidadResumen ?? '').trim();
  if (!raw || !isEnglishDocument(options)) return raw;

  const match = raw.match(/^(-?\d+(?:[.,]\d+)?)\s+(.+)$/);
  if (!match) {
    return translateUnitForDocument(raw, options);
  }
  const [, qtyPart, unitPart] = match;
  return `${qtyPart} ${translateUnitForDocument(unitPart, options)}`;
}

export function formatDateForDocument(
  iso: string | undefined,
  options?: DocumentTranslationOptions
): string {
  if (!iso) return '';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const day = parts[2];

  if (!isEnglishDocument(options)) {
    return `${day}/${parts[1]}/${year}`;
  }

  const monthsEn = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const monthName = monthsEn[monthIdx] ?? parts[1];
  return `${monthName} ${Number(day)}, ${year}`;
}

function translateTerminos(raw: string, forceEnglishAll: boolean): string {
  if (raw.trim() === DEFAULT_TERMINOS_CONDICIONES.trim()) {
    return DEFAULT_TERMINOS_EN;
  }
  return translateSpanishTextToEnglish(raw, forceEnglishAll);
}

function translateNotasFinales(raw: string, forceEnglishAll: boolean): string {
  if (raw.trim() === DEFAULT_NOTAS_FINALES.trim()) {
    return DEFAULT_NOTAS_FINALES_EN;
  }
  return translateSpanishTextToEnglish(raw, forceEnglishAll);
}

function translateSpecBlock(
  block: ProformaData['specBlocks'][number],
  forceEnglishAll: boolean
): ProformaData['specBlocks'][number] {
  const exactDefault = DEFAULT_SPEC_BLOCKS_EN[block.titulo];
  if (exactDefault) {
    return {
      ...block,
      titulo: exactDefault.titulo,
      subtitulo:
        block.subtitulo.trim() ===
        (DEFAULT_SPEC_BLOCKS.find((d) => d.titulo === block.titulo)?.subtitulo ?? '')
          ? exactDefault.subtitulo
          : translateSpanishTextToEnglish(block.subtitulo, forceEnglishAll),
      contenido:
        block.contenido.trim() ===
        (DEFAULT_SPEC_BLOCKS.find((d) => d.titulo === block.titulo)?.contenido ?? '').trim()
          ? exactDefault.contenido
          : translateSpanishTextToEnglish(block.contenido, forceEnglishAll),
    };
  }
  return {
    ...block,
    titulo: translateSpanishTextToEnglish(block.titulo, forceEnglishAll),
    subtitulo: translateSpanishTextToEnglish(block.subtitulo, forceEnglishAll),
    contenido: translateSpanishTextToEnglish(block.contenido, forceEnglishAll),
  };
}

function translateTerminoBlock(
  block: NonNullable<ProformaData['terminosBlocks']>[number],
  forceEnglishAll: boolean
): NonNullable<ProformaData['terminosBlocks']>[number] {
  return {
    ...block,
    titulo: block.titulo
      ? translateSpanishTextToEnglish(block.titulo, forceEnglishAll)
      : '',
    subtitulo: block.subtitulo
      ? translateSpanishTextToEnglish(block.subtitulo, forceEnglishAll)
      : '',
    contenido: translateTerminos(block.contenido, forceEnglishAll),
  };
}

export function translateDocumentItemText(
  value: string | undefined,
  options?: DocumentTranslationOptions
): string {
  const raw = value ?? '';
  if (!raw.trim() || !isEnglishDocument(options)) return raw;
  return translateSpanishTextToEnglish(raw, true);
}

export function getTranslatedProformaForDocument(
  data: ProformaData,
  totals: ComputedTotals,
  options?: DocumentTranslationOptions
): {
  data: ProformaData;
  totals: ComputedTotals;
  isEnglish: boolean;
} {
  if (!isEnglishDocument(options)) {
    return { data, totals, isEnglish: false };
  }

  const fullTranslate = true;

  const translatedItems = data.items.map((item) => ({
    ...item,
    producto: translateDocumentItemText(item.producto, options),
    descripcion: translateDocumentItemText(item.descripcion, options),
    unidad: translateUnitForDocument(item.unidad, options),
  }));

  const translatedPaymentSchedule = data.paymentSchedule.map((p) => {
    const mapped =
      DEFAULT_PAYMENT_EN[p.concepto] ??
      translateSpanishTextToEnglish(p.concepto, fullTranslate);
    return {
      ...p,
      concepto: mapped,
    };
  });

  const translatedPaymentRows = totals.paymentRows.map((row) => ({
    ...row,
    concepto:
      DEFAULT_PAYMENT_EN[row.concepto] ??
      translateSpanishTextToEnglish(row.concepto, fullTranslate),
  }));

  const translatedVisualReferences = (data.visualReferences ?? []).map((ref) => ({
    ...ref,
    caption: ref.caption
      ? translateSpanishTextToEnglish(ref.caption, fullTranslate)
      : ref.caption,
  }));

  const translatedData: ProformaData = {
    ...data,
    company: {
      ...data.company,
      direccion: translateSpanishTextToEnglish(data.company.direccion, fullTranslate),
    },
    clientProject: {
      ...data.clientProject,
      proyecto: translateSpanishTextToEnglish(data.clientProject.proyecto, fullTranslate),
      ubicacion: translateSpanishTextToEnglish(data.clientProject.ubicacion, fullTranslate),
      validez: translateSpanishTextToEnglish(data.clientProject.validez, fullTranslate),
    },
    items: translatedItems,
    visualReferences: translatedVisualReferences,
    terminosCondiciones: translateTerminos(data.terminosCondiciones, fullTranslate),
    ...(Array.isArray(data.terminosBlocks)
      ? {
          terminosBlocks: data.terminosBlocks.map((b) =>
            translateTerminoBlock(b, fullTranslate)
          ),
        }
      : {}),
    specBlocks: data.specBlocks.map((b) => translateSpecBlock(b, fullTranslate)),
    bankAccount: {
      ...data.bankAccount,
      moneda: translateSpanishTextToEnglish(data.bankAccount.moneda, fullTranslate),
    },
    paymentSchedule: translatedPaymentSchedule,
    signatures: {
      ...data.signatures,
      representanteTitulo: translateSpanishTextToEnglish(
        data.signatures.representanteTitulo,
        fullTranslate
      ),
      representanteNombre: translateSpanishTextToEnglish(
        data.signatures.representanteNombre,
        fullTranslate
      ),
      clienteTitulo: translateSpanishTextToEnglish(
        data.signatures.clienteTitulo,
        fullTranslate
      ),
      clienteNombre: data.signatures.clienteNombre,
    },
    notasFinales: translateNotasFinales(data.notasFinales, fullTranslate),
  };

  const translatedTotals: ComputedTotals = {
    ...totals,
    unidadResumen: translateUnitSummaryForDocument(totals.unidadResumen, options),
    paymentRows: translatedPaymentRows,
  };

  return {
    data: translatedData,
    totals: translatedTotals,
    isEnglish: true,
  };
}
