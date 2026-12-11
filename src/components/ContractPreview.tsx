import {
  ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  computeContractPaymentSummary,
  formatUsdAmount,
} from '../data/contractDefaults';
import { DEFAULT_OLMO_MAIN_LOGO } from '../data/defaults';
import { ContractData, LogoAsset } from '../types/proforma';
import { getFooterLogoDimensionsPx } from '../utils/formatters';
import {
  clampPreviewZoom,
  CtrlWheelZoomBox,
  PreviewZoomControls,
} from './PreviewZoomControls';
import { ResilientImage } from './ResilientImage';

export type ContractEditorSectionId =
  | 'clausula1'
  | 'clausula2'
  | 'clausula3'
  | 'clausula4'
  | 'clausula5'
  | 'clausula6'
  | 'firmas';

interface ContractPreviewProps {
  contract: ContractData;
  mainLogo: LogoAsset;
  footerLogos: Array<LogoAsset | null>;
  onFocusClause?: (section: ContractEditorSectionId) => void;
}

interface ContractDocBlock {
  id: string;
  section: ContractEditorSectionId;
  keepWithNext?: boolean;
  spacingTopClass?: string;
  render: () => ReactNode;
}

const SHEET_BASE_WIDTH_PX = 816;
const SHEET_BASE_HEIGHT_PX = 1056;
const SHEET_PADDING_VERTICAL_PX = 88; // p-11 => 44px top + 44px bottom

function formatIsoDateEs(isoDate: string): string {
  const clean = String(isoDate ?? '').trim();
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return clean || '—';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function ContractPreview({
  contract,
  mainLogo,
  footerLogos,
  onFocusClause,
}: ContractPreviewProps) {
  const [zoom, setZoom] = useState<number>(100);
  const [containerWidthPx, setContainerWidthPx] = useState<number>(0);
  const [unscaledHeightPx, setUnscaledHeightPx] = useState<number>(0);
  const [measureRevision, setMeasureRevision] = useState<number>(0);

  const previewViewportRef = useRef<HTMLDivElement | null>(null);
  const zoomRootRef = useRef<HTMLDivElement | null>(null);
  const measureRootRef = useRef<HTMLDivElement | null>(null);

  const effectiveMainLogo = mainLogo?.dataUrl ? mainLogo : DEFAULT_OLMO_MAIN_LOGO;
  const activeFooterLogos = useMemo(
    () =>
      [...(contract.additionalLogos ?? []), ...footerLogos].filter(
        (logo, idx, arr): logo is LogoAsset =>
          Boolean(logo && logo.dataUrl) &&
          arr.findIndex((other) => other?.id === logo?.id) === idx
      ),
    [contract.additionalLogos, footerLogos]
  );

  const paymentSummary = useMemo(
    () => computeContractPaymentSummary(contract),
    [contract]
  );

  const companyLines = useMemo(
    () =>
      [
        contract.empresaRazonSocial.trim(),
        contract.empresaCedulaJuridica.trim()
          ? `Céd. Jurídica: ${contract.empresaCedulaJuridica.trim()}`
          : '',
        contract.empresaDireccion.trim(),
        [
          contract.empresaTelefono.trim()
            ? `Tel. ${contract.empresaTelefono.trim()}`
            : '',
          contract.empresaCorreo.trim(),
        ]
          .filter(Boolean)
          .join(' · '),
      ].filter(Boolean),
    [
      contract.empresaRazonSocial,
      contract.empresaCedulaJuridica,
      contract.empresaDireccion,
      contract.empresaTelefono,
      contract.empresaCorreo,
    ]
  );

  const clickableClass = onFocusClause
    ? 'cursor-pointer rounded-sm transition-colors hover:bg-zinc-50'
    : '';

  const renderClauseHeading = (
    title: string,
    section: ContractEditorSectionId
  ) => (
    <div
      onClick={() => onFocusClause?.(section)}
      title={onFocusClause ? `Clic para editar ${title}` : undefined}
      className={`break-inside-avoid pt-1 ${clickableClass}`}
    >
      <h2 className="border-b border-[#D1D5DB] pb-1.5 text-xs font-bold uppercase tracking-wider text-zinc-900">
        <span className="border-b-2 border-[#374151] pb-1.5">{title}</span>
      </h2>
    </div>
  );

  const blocks = useMemo<ContractDocBlock[]>(() => {
    const list: ContractDocBlock[] = [];

    // Título principal
    list.push({
      id: 'doc-title',
      section: 'clausula1',
      keepWithNext: true,
      spacingTopClass: 'mt-4',
      render: () => (
        <div
          onClick={() => onFocusClause?.('clausula1')}
          className={`break-inside-avoid text-center ${clickableClass}`}
        >
          <h1 className="font-display text-lg font-bold tracking-tight text-zinc-900">
            CONTRATO DE DISEÑO, FABRICACIÓN E INSTALACIÓN
          </h1>
          {contract.proyectoNombre.trim() && (
            <p className="mt-1 text-xs font-semibold text-[#374151]">
              Proyecto: {contract.proyectoNombre.trim()}
            </p>
          )}
        </div>
      ),
    });

    // 1. CLÁUSULA PRIMERA
    list.push({
      id: 'c1-head',
      section: 'clausula1',
      keepWithNext: true,
      spacingTopClass: 'mt-5',
      render: () =>
        renderClauseHeading(
          '1. CLÁUSULA PRIMERA: COMPARECENCIA Y OBJETO',
          'clausula1'
        ),
    });

    list.push({
      id: 'c1-comparecencia',
      section: 'clausula1',
      spacingTopClass: 'mt-2.5',
      render: () => (
        <p
          onClick={() => onFocusClause?.('clausula1')}
          className={`break-inside-avoid text-justify text-[11.5px] leading-relaxed text-zinc-700 ${clickableClass}`}
        >
          Entre nosotros:{' '}
          <strong className="text-zinc-900">
            {contract.empresaRazonSocial.trim() || 'G FIVE CO SRL'}
          </strong>
          , cédula jurídica número{' '}
          <strong className="font-mono text-zinc-900 tabular-nums">
            {contract.empresaCedulaJuridica.trim() || '3-102-911183'}
          </strong>
          , operando comercialmente bajo el nombre{' '}
          <strong className="text-zinc-900">
            “{contract.empresaNombreComercial.trim() || 'OLMO'}”
          </strong>
          , representada en este acto por{' '}
          <strong className="text-zinc-900">
            {contract.representanteNombre.trim() || '[Representante Legal]'}
          </strong>
          , cédula de identidad número{' '}
          <strong className="font-mono text-zinc-900 tabular-nums">
            {contract.representanteCedula.trim() || '[Cédula Representante]'}
          </strong>
          , con domicilio en{' '}
          <span className="font-medium text-zinc-900">
            {contract.representanteDomicilio.trim() ||
              '[Domicilio Representante]'}
          </span>
          , en adelante denominada{' '}
          <strong>“{contract.empresaNombreComercial.trim() || 'OLMO'}”</strong>
          ; y por otra parte,{' '}
          <strong className="text-zinc-900">
            {contract.clienteNombre.trim() || '[Nombre del Cliente]'}
          </strong>
          , identificación número{' '}
          <strong className="font-mono text-zinc-900 tabular-nums">
            {contract.clienteIdentificacion.trim() || '[Cédula / Pasaporte]'}
          </strong>
          , vecino(a) de{' '}
          <span className="font-medium text-zinc-900">
            {contract.clienteDireccion.trim() || '[Dirección del Cliente]'}
          </span>
          , en adelante denominado(a) <strong>“EL CLIENTE”</strong>, convenimos
          celebrar el presente contrato.
        </p>
      ),
    });

    if (contract.clausulaPrimeraObjeto.trim()) {
      list.push({
        id: 'c1-objeto',
        section: 'clausula1',
        spacingTopClass: 'mt-2',
        render: () => (
          <p
            onClick={() => onFocusClause?.('clausula1')}
            className={`break-inside-avoid whitespace-pre-line text-justify text-[11.5px] leading-relaxed text-zinc-700 ${clickableClass}`}
          >
            {contract.clausulaPrimeraObjeto}
          </p>
        ),
      });
    }

    // 2. CLÁUSULA SEGUNDA
    list.push({
      id: 'c2-head',
      section: 'clausula2',
      keepWithNext: true,
      spacingTopClass: 'mt-5',
      render: () =>
        renderClauseHeading(
          '2. CLÁUSULA SEGUNDA: ESPECIFICACIONES TÉCNICAS DEL MOBILIARIO',
          'clausula2'
        ),
    });

    if (contract.clausulaSegundaIntro.trim()) {
      list.push({
        id: 'c2-intro',
        section: 'clausula2',
        spacingTopClass: 'mt-2.5',
        render: () => (
          <p
            onClick={() => onFocusClause?.('clausula2')}
            className={`break-inside-avoid whitespace-pre-line text-justify text-[11.5px] leading-relaxed text-zinc-700 ${clickableClass}`}
          >
            {contract.clausulaSegundaIntro}
          </p>
        ),
      });
    }

    (contract.muebles ?? []).forEach((block, bIdx) => {
      const visibleAccs = (block.accesorios ?? []).filter(
        (acc) => acc.visible !== false
      );
      const includeAcc =
        block.incluirAccesorios !== false && visibleAccs.length > 0;

      list.push({
        id: `c2-prod-${block.id}-head`,
        section: 'clausula2',
        keepWithNext: includeAcc,
        spacingTopClass: 'mt-4',
        render: () => (
          <div
            onClick={() => onFocusClause?.('clausula2')}
            className={`break-inside-avoid bg-white ${clickableClass}`}
          >
            <h3 className="text-[12px] font-bold leading-snug text-zinc-900">
              2.{bIdx + 1} {block.titulo.trim() || `Mobiliario ${bIdx + 1}`}
            </h3>
            {block.descripcion.trim() && (
              <p className="mt-1.5 whitespace-pre-line text-justify text-[11.2px] leading-relaxed text-zinc-700">
                {block.descripcion}
              </p>
            )}
          </div>
        ),
      });

      if (includeAcc) {
        list.push({
          id: `c2-prod-${block.id}-acc`,
          section: 'clausula2',
          spacingTopClass: 'mt-2.5',
          render: () => (
            <div
              onClick={() => onFocusClause?.('clausula2')}
              className={`break-inside-avoid overflow-hidden rounded border border-[#E5E4DF] bg-white ${clickableClass}`}
            >
              <table className="w-full border-collapse text-left text-[11px]">
                <thead>
                  <tr className="bg-[#27272a] text-[10px] font-semibold uppercase tracking-wide text-white">
                    <th className="w-[48%] px-3 py-1.5">
                      Artículos / Accesorios
                    </th>
                    <th className="w-[18%] px-3 py-1.5 text-center">Incluye</th>
                    <th className="w-[34%] px-3 py-1.5">
                      Cantidad / Referencia
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleAccs.map((acc, aIdx) => (
                    <tr
                      key={acc.id}
                      className={
                        aIdx % 2 === 1
                          ? 'border-t border-[#ECEAE3] bg-[#FAF9F6]/60'
                          : 'border-t border-[#ECEAE3] bg-white'
                      }
                    >
                      <td className="px-3 py-1.5 font-medium text-zinc-800">
                        {acc.articulo || '—'}
                      </td>
                      <td className="px-3 py-1.5 text-center font-semibold text-zinc-900">
                        {acc.incluye}
                      </td>
                      <td className="px-3 py-1.5 text-zinc-600">
                        {acc.cantidadReferencia?.trim() || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ),
        });
      }
    });

    // 3. CLÁUSULA TERCERA
    list.push({
      id: 'c3-head',
      section: 'clausula3',
      keepWithNext: true,
      spacingTopClass: 'mt-5',
      render: () =>
        renderClauseHeading(
          '3. CLÁUSULA TERCERA: DISEÑO, APROBACIÓN Y CONDICIONES DE OBRA',
          'clausula3'
        ),
    });

    const clause3Subpoints: Array<[string, string, string]> = [
      ['c3-1', '3.1 Diseño:', contract.clausulaTerceraDiseno],
      ['c3-2', '3.2 Detalles de la obra:', contract.clausulaTerceraDetallesObra],
      [
        'c3-3',
        '3.3 Visitas al inmueble:',
        contract.clausulaTerceraVisitasInmueble,
      ],
      [
        'c3-4',
        '3.4 Aceptación de diseño:',
        contract.clausulaTerceraAceptacionDiseno,
      ],
      [
        'c3-5',
        '3.5 Modificaciones posteriores:',
        contract.clausulaTerceraModificaciones,
      ],
      [
        'c3-6',
        '3.6 Disponibilidad de materiales:',
        contract.clausulaTerceraDisponibilidadMateriales,
      ],
    ];

    clause3Subpoints.forEach(([id, label, body], idx) => {
      if (!body.trim()) return;
      list.push({
        id,
        section: 'clausula3',
        spacingTopClass: idx === 0 ? 'mt-2.5' : 'mt-2',
        render: () => (
          <p
            onClick={() => onFocusClause?.('clausula3')}
            className={`break-inside-avoid whitespace-pre-line text-justify text-[11.5px] leading-relaxed text-zinc-700 ${clickableClass}`}
          >
            <strong className="text-zinc-900">{label}</strong> {body}
          </p>
        ),
      });
    });

    // 4. CLÁUSULA CUARTA
    list.push({
      id: 'c4-head',
      section: 'clausula4',
      keepWithNext: true,
      spacingTopClass: 'mt-5',
      render: () =>
        renderClauseHeading(
          '4. CLÁUSULA CUARTA: PRECIO, MONEDA Y FORMA DE PAGO',
          'clausula4'
        ),
    });

    list.push({
      id: 'c4-1',
      section: 'clausula4',
      keepWithNext: true,
      spacingTopClass: 'mt-3',
      render: () => (
        <div
          onClick={() => onFocusClause?.('clausula4')}
          className={`break-inside-avoid flex flex-wrap items-baseline justify-between gap-2 bg-white py-1 ${clickableClass}`}
        >
          <span className="text-[11.5px] font-bold text-zinc-900">
            4.1 Precio total:
          </span>
          <span className="font-mono text-sm font-bold tabular-nums text-zinc-900">
            USD {formatUsdAmount(contract.montoTotalUsd)}
          </span>
        </div>
      ),
    });

    list.push({
      id: 'c4-2',
      section: 'clausula4',
      spacingTopClass: 'mt-2.5',
      render: () => (
        <div
          onClick={() => onFocusClause?.('clausula4')}
          className={`break-inside-avoid ${clickableClass}`}
        >
          <p className="mb-2 text-[11.5px] leading-relaxed text-zinc-700">
            <strong className="text-zinc-900">4.2 Cronograma de pagos:</strong>{' '}
            El monto total pactado se cancelará conforme al siguiente desglose de
            tractos:
          </p>
          <div className="overflow-hidden rounded border border-[#E5E4DF]">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead>
                <tr className="bg-[#27272a] text-[10px] font-semibold uppercase tracking-wide text-white">
                  <th className="w-[20%] px-3 py-1.5">Tracto</th>
                  <th className="w-[12%] px-3 py-1.5 text-right">%</th>
                  <th className="w-[46%] px-3 py-1.5">Condición de Pago</th>
                  <th className="w-[22%] px-3 py-1.5 text-right">
                    Monto (USD)
                  </th>
                </tr>
              </thead>
              <tbody>
                {paymentSummary.rows.map((row, idx) => (
                  <tr
                    key={row.id}
                    className={
                      idx % 2 === 1
                        ? 'border-t border-[#ECEAE3] bg-[#FAF9F6]/60'
                        : 'border-t border-[#ECEAE3] bg-white'
                    }
                  >
                    <td className="px-3 py-1.5 font-semibold text-zinc-900">
                      {row.concepto || 'Tracto'}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums text-zinc-700">
                      {row.porcentaje}%
                    </td>
                    <td className="px-3 py-1.5 text-zinc-700">
                      {row.condicion || '—'}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono font-semibold tabular-nums text-zinc-900">
                      {formatUsdAmount(row.montoUsd)}
                    </td>
                  </tr>
                ))}
                <tr className="border-t-2 border-[#DCDAD3] bg-[#FAF9F6] font-bold text-zinc-900">
                  <td className="px-3 py-1.5">TOTAL</td>
                  <td className="px-3 py-1.5 text-right font-mono tabular-nums">
                    {paymentSummary.totalPorcentaje}%
                  </td>
                  <td className="px-3 py-1.5 text-[10.5px] font-medium text-zinc-500">
                    Total contractual pactado
                  </td>
                  <td className="px-3 py-1.5 text-right font-mono tabular-nums text-zinc-900">
                    {formatUsdAmount(paymentSummary.totalUsd)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      ),
    });

    list.push({
      id: 'c4-3',
      section: 'clausula4',
      spacingTopClass: 'mt-3',
      render: () => (
        <p
          onClick={() => onFocusClause?.('clausula4')}
          className={`break-inside-avoid whitespace-pre-line text-justify text-[11.5px] leading-relaxed text-zinc-700 ${clickableClass}`}
        >
          <strong className="text-zinc-900">
            4.3 Moneda y tipo de cambio (BCCR):
          </strong>{' '}
          {contract.clausulaCuartaMonedaTipoCambio}
        </p>
      ),
    });

    list.push({
      id: 'c4-4',
      section: 'clausula4',
      spacingTopClass: 'mt-2',
      render: () => (
        <p
          onClick={() => onFocusClause?.('clausula4')}
          className={`break-inside-avoid whitespace-pre-line text-justify text-[11.5px] leading-relaxed text-zinc-700 ${clickableClass}`}
        >
          <strong className="text-zinc-900">
            4.4 Intereses moratorios ({contract.interesMoratorioPorcentaje}% /{' '}
            {contract.horasGraciaMora}h):
          </strong>{' '}
          {contract.clausulaCuartaInteresesMoratorios}
        </p>
      ),
    });

    list.push({
      id: 'c4-5',
      section: 'clausula4',
      spacingTopClass: 'mt-2',
      render: () => (
        <p
          onClick={() => onFocusClause?.('clausula4')}
          className={`break-inside-avoid whitespace-pre-line text-justify text-[11.5px] leading-relaxed text-zinc-700 ${clickableClass}`}
        >
          <strong className="text-zinc-900">
            4.5 Política de no reembolso:
          </strong>{' '}
          {contract.clausulaCuartaPoliticaNoReembolso}
        </p>
      ),
    });

    // 5. CLÁUSULA QUINTA
    list.push({
      id: 'c5-head',
      section: 'clausula5',
      keepWithNext: true,
      spacingTopClass: 'mt-5',
      render: () =>
        renderClauseHeading(
          '5. CLÁUSULA QUINTA: PLAZOS DE FABRICACIÓN, TRANSPORTE Y ENTREGA',
          'clausula5'
        ),
    });

    list.push({
      id: 'c5-1',
      section: 'clausula5',
      spacingTopClass: 'mt-2.5',
      render: () => (
        <p
          onClick={() => onFocusClause?.('clausula5')}
          className={`break-inside-avoid text-justify text-[11.5px] leading-relaxed text-zinc-700 ${clickableClass}`}
        >
          <strong className="text-zinc-900">
            5.1 Plazo de fabricación y entrega:
          </strong>{' '}
          El plazo estimado de fabricación e instalación es de{' '}
          <strong className="text-zinc-900">
            {contract.plazoFabricacion.trim() || '12 a 16 semanas'}
          </strong>{' '}
          contadas a partir de la confirmación del primer tracto de pago,
          rectificación final de medidas y aprobación escrita de planos. La
          entrega e instalación se realizará en:{' '}
          <strong className="text-zinc-900">
            {contract.ubicacionEntrega.trim() ||
              contract.clienteDireccion.trim() ||
              '[Ubicación de entrega]'}
          </strong>
          , coordinando previamente con al menos{' '}
          <strong className="font-mono text-zinc-900 tabular-nums">
            {Number.isFinite(contract.diasAntelacionAviso)
              ? contract.diasAntelacionAviso
              : 2}
          </strong>{' '}
          días hábiles de antelación.
        </p>
      ),
    });

    list.push({
      id: 'c5-2',
      section: 'clausula5',
      spacingTopClass: 'mt-2',
      render: () => (
        <p
          onClick={() => onFocusClause?.('clausula5')}
          className={`break-inside-avoid whitespace-pre-line text-justify text-[11.5px] leading-relaxed text-zinc-700 ${clickableClass}`}
        >
          <strong className="text-zinc-900">
            5.2 Fuerza mayor y eximentes:
          </strong>{' '}
          {contract.clausulaQuintaFuerzaMayor}
        </p>
      ),
    });

    list.push({
      id: 'c5-3',
      section: 'clausula5',
      spacingTopClass: 'mt-2',
      render: () => (
        <p
          onClick={() => onFocusClause?.('clausula5')}
          className={`break-inside-avoid whitespace-pre-line text-justify text-[11.5px] leading-relaxed text-zinc-700 ${clickableClass}`}
        >
          <strong className="text-zinc-900">5.3 Transporte y acceso:</strong>{' '}
          {contract.clausulaQuintaTransporteAcceso}
        </p>
      ),
    });

    list.push({
      id: 'c5-4',
      section: 'clausula5',
      spacingTopClass: 'mt-2',
      render: () => (
        <p
          onClick={() => onFocusClause?.('clausula5')}
          className={`break-inside-avoid whitespace-pre-line text-justify text-[11.5px] leading-relaxed text-zinc-700 ${clickableClass}`}
        >
          <strong className="text-zinc-900">
            5.4 Condiciones del sitio y clima:
          </strong>{' '}
          {contract.clausulaQuintaCondicionesSitioClima}
        </p>
      ),
    });

    // 6. CLÁUSULA SEXTA
    list.push({
      id: 'c6-head',
      section: 'clausula6',
      keepWithNext: true,
      spacingTopClass: 'mt-5',
      render: () =>
        renderClauseHeading(
          '6. CLÁUSULA SEXTA: INSTALACIÓN, RECEPCIÓN Y GARANTÍA',
          'clausula6'
        ),
    });

    list.push({
      id: 'c6-1',
      section: 'clausula6',
      spacingTopClass: 'mt-2.5',
      render: () => (
        <p
          onClick={() => onFocusClause?.('clausula6')}
          className={`break-inside-avoid whitespace-pre-line text-justify text-[11.5px] leading-relaxed text-zinc-700 ${clickableClass}`}
        >
          <strong className="text-zinc-900">6.1 Alteración de muebles:</strong>{' '}
          {contract.clausulaSextaAlteracionMuebles}
        </p>
      ),
    });

    list.push({
      id: 'c6-2',
      section: 'clausula6',
      spacingTopClass: 'mt-2',
      render: () => (
        <p
          onClick={() => onFocusClause?.('clausula6')}
          className={`break-inside-avoid whitespace-pre-line text-justify text-[11.5px] leading-relaxed text-zinc-700 ${clickableClass}`}
        >
          <strong className="text-zinc-900">
            6.2 Duración de instalación:
          </strong>{' '}
          {contract.clausulaSextaDuracionInstalacion}
        </p>
      ),
    });

    list.push({
      id: 'c6-3',
      section: 'clausula6',
      spacingTopClass: 'mt-2',
      render: () => (
        <p
          onClick={() => onFocusClause?.('clausula6')}
          className={`break-inside-avoid whitespace-pre-line text-justify text-[11.5px] leading-relaxed text-zinc-700 ${clickableClass}`}
        >
          <strong className="text-zinc-900">
            6.3 Accesorios y exclusiones:
          </strong>{' '}
          {contract.clausulaSextaAccesoriosExclusiones}
        </p>
      ),
    });

    list.push({
      id: 'c6-4',
      section: 'clausula6',
      spacingTopClass: 'mt-2',
      render: () => (
        <p
          onClick={() => onFocusClause?.('clausula6')}
          className={`break-inside-avoid whitespace-pre-line text-justify text-[11.5px] leading-relaxed text-zinc-700 ${clickableClass}`}
        >
          <strong className="text-zinc-900">
            6.4 Revisión final y recepción:
          </strong>{' '}
          {contract.clausulaSextaRevisionFinal}
        </p>
      ),
    });

    list.push({
      id: 'c6-5',
      section: 'clausula6',
      spacingTopClass: 'mt-2.5',
      render: () => (
        <div
          onClick={() => onFocusClause?.('clausula6')}
          className={`break-inside-avoid ${clickableClass}`}
        >
          <p className="mb-2 text-[11.5px] leading-relaxed text-zinc-700">
            <strong className="text-zinc-900">
              6.5 Términos de la garantía:
            </strong>{' '}
            OLMO otorga la siguiente cobertura de garantía limitada por defectos
            de fabricación e instalación bajo uso residencial normal:
          </p>
          {(contract.garantias ?? []).length > 0 && (
            <div className="overflow-hidden rounded border border-[#E5E4DF]">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead>
                  <tr className="bg-[#27272a] text-[10px] font-semibold uppercase tracking-wide text-white">
                    <th className="w-[65%] px-3 py-1.5">Elemento Cubierto</th>
                    <th className="w-[35%] px-3 py-1.5">Período de Garantía</th>
                  </tr>
                </thead>
                <tbody>
                  {contract.garantias.map((g, idx) => (
                    <tr
                      key={g.id}
                      className={
                        idx % 2 === 1
                          ? 'border-t border-[#ECEAE3] bg-[#FAF9F6]/60'
                          : 'border-t border-[#ECEAE3] bg-white'
                      }
                    >
                      <td className="px-3 py-1.5 font-semibold text-zinc-900">
                        {g.elemento || '—'}
                      </td>
                      <td className="px-3 py-1.5 text-zinc-700">
                        {g.periodo || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ),
    });

    // CIERRE Y FIRMAS
    list.push({
      id: 'firmas-block',
      section: 'firmas',
      spacingTopClass: 'mt-6',
      render: () => (
        <section
          onClick={() => onFocusClause?.('firmas')}
          title={onFocusClause ? 'Clic para editar Cierre y Firmas' : undefined}
          className={`break-inside-avoid pt-1 ${clickableClass}`}
        >
          <p className="text-justify text-[11.5px] leading-relaxed text-zinc-700">
            En fe de lo anterior y conformes con el alcance, términos y
            condiciones de este documento, suscribimos el presente contrato en{' '}
            <strong className="text-zinc-900">
              {contract.lugarFirma.trim() || 'San José, Costa Rica'}
            </strong>
            , a los{' '}
            <strong className="font-mono text-zinc-900 tabular-nums">
              {contract.diaFirma.trim() || '__'}
            </strong>{' '}
            días del mes de{' '}
            <strong className="text-zinc-900">
              {contract.mesFirma.trim() || '________'}
            </strong>{' '}
            del año{' '}
            <strong className="font-mono text-zinc-900 tabular-nums">
              {contract.anioFirma.trim() || '____'}
            </strong>
            .
          </p>

          <div className="mt-10 grid grid-cols-1 gap-8 sm:grid-cols-2">
            <div className="pt-4 text-center">
              <div className="mx-auto w-full max-w-[260px] border-t border-zinc-800 pt-2">
                <p className="text-[11px] font-bold uppercase text-zinc-900">
                  POR OLMO /{' '}
                  {contract.empresaRazonSocial.trim() || 'G FIVE CO SRL'}
                </p>
                <p className="mt-0.5 text-[10.5px] text-zinc-600">
                  {contract.representanteNombre.trim() || 'Representante Legal'}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-zinc-500 tabular-nums">
                  Céd. Jurídica:{' '}
                  {contract.empresaCedulaJuridica.trim() || '3-102-911183'}
                </p>
              </div>
            </div>

            <div className="pt-4 text-center">
              <div className="mx-auto w-full max-w-[260px] border-t border-zinc-800 pt-2">
                <p className="text-[11px] font-bold uppercase text-zinc-900">
                  POR EL CLIENTE
                </p>
                <p className="mt-0.5 text-[10.5px] text-zinc-600">
                  {contract.clienteNombre.trim() ||
                    'Nombre completo del cliente'}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-zinc-500 tabular-nums">
                  Identificación:{' '}
                  {contract.clienteIdentificacion.trim() || '________________'}
                </p>
              </div>
            </div>
          </div>
        </section>
      ),
    });

    return list;
  }, [contract, paymentSummary, onFocusClause, clickableClass]);

  const [pages, setPages] = useState<number[][]>(() => [
    blocks.map((_, i) => i),
  ]);

  useEffect(() => {
    const viewportEl = previewViewportRef.current;
    if (!viewportEl || typeof ResizeObserver === 'undefined') return;
    const updateWidth = () => {
      const next = Math.round(viewportEl.clientWidth);
      if (next > 0) setContainerWidthPx(next);
    };
    updateWidth();
    const obs = new ResizeObserver(updateWidth);
    obs.observe(viewportEl);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const measureEl = measureRootRef.current;
    if (!measureEl || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => {
      setMeasureRevision((r) => r + 1);
    });
    obs.observe(measureEl);
    return () => obs.disconnect();
  }, []);

  useLayoutEffect(() => {
    const measureEl = measureRootRef.current;
    if (!measureEl) {
      setPages([blocks.map((_, i) => i)]);
      return;
    }

    const header1El = measureEl.querySelector(
      '[data-measure="header-1"]'
    ) as HTMLElement | null;
    const headerContEl = measureEl.querySelector(
      '[data-measure="header-cont"]'
    ) as HTMLElement | null;
    const footerEl = measureEl.querySelector(
      '[data-measure="footer"]'
    ) as HTMLElement | null;

    const h1 = header1El ? header1El.offsetHeight : 130;
    const hCont = headerContEl ? headerContEl.offsetHeight : 64;
    const hFoot = footerEl ? footerEl.offsetHeight : 56;

    const innerTotalH = SHEET_BASE_HEIGHT_PX - SHEET_PADDING_VERTICAL_PX;
    const maxBodyPage1 = Math.max(240, innerTotalH - h1 - hFoot - 20);
    const maxBodyPageCont = Math.max(240, innerTotalH - hCont - hFoot - 20);

    const blockHeights: number[] = blocks.map((_, idx) => {
      const el = measureEl.querySelector(
        `[data-block-idx="${idx}"]`
      ) as HTMLElement | null;
      if (!el) return 40;
      const style = window.getComputedStyle(el);
      const mt = parseFloat(style.marginTop || '0') || 0;
      return el.offsetHeight + mt;
    });

    const computedPages: number[][] = [];
    let currentPage: number[] = [];
    let currentUsedH = 0;

    const getLimit = (pageIndex: number) =>
      pageIndex === 0 ? maxBodyPage1 : maxBodyPageCont;

    let i = 0;
    while (i < blocks.length) {
      const limit = getLimit(computedPages.length);
      const blockH = blockHeights[i] ?? 40;

      if (currentPage.length === 0) {
        currentPage.push(i);
        currentUsedH = blockH;
        i++;
        continue;
      }

      if (currentUsedH + blockH <= limit) {
        currentPage.push(i);
        currentUsedH += blockH;
        i++;
      } else {
        // Evitar dejar títulos huérfanos al final de la página
        let rewindCount = 0;
        while (
          currentPage.length > 1 &&
          blocks[currentPage[currentPage.length - 1]]?.keepWithNext
        ) {
          currentPage.pop();
          rewindCount++;
        }
        computedPages.push(currentPage);
        currentPage = [];
        currentUsedH = 0;
        i = i - rewindCount;
      }
    }

    if (currentPage.length > 0) {
      computedPages.push(currentPage);
    }

    if (computedPages.length === 0) {
      computedPages.push([]);
    }

    setPages(computedPages);
  }, [blocks, companyLines, activeFooterLogos, effectiveMainLogo, measureRevision]);

  useEffect(() => {
    const rootEl = zoomRootRef.current;
    if (!rootEl || typeof ResizeObserver === 'undefined') return;
    const updateHeight = () => {
      const next = Math.round(rootEl.scrollHeight);
      if (next > 0) setUnscaledHeightPx(next);
    };
    updateHeight();
    const obs = new ResizeObserver(updateHeight);
    obs.observe(rootEl);
    return () => obs.disconnect();
  }, [pages, contract]);

  const effectiveScale = (() => {
    const userScale = zoom / 100;
    if (containerWidthPx <= 0) return userScale;
    const fitScale = Math.min(1, (containerWidthPx - 8) / SHEET_BASE_WIDTH_PX);
    return Math.max(0.35, Math.min(1.5, fitScale * userScale));
  })();

  const renderPage1Header = () => (
    <div className="flex flex-col justify-between gap-6 border-b-2 border-[#27272a] pb-5 sm:flex-row sm:items-start">
      <div className="min-w-0 flex-1">
        <div className="flex h-14 max-w-[210px] items-center">
          <ResilientImage
            src={effectiveMainLogo.dataUrl}
            alt={effectiveMainLogo.name || 'OLMO B.N.'}
            crossOrigin="anonymous"
            className="h-auto max-h-14 w-auto max-w-[210px] object-contain object-left"
            fallback={
              <img
                src={DEFAULT_OLMO_MAIN_LOGO.dataUrl}
                alt="OLMO B.N."
                crossOrigin="anonymous"
                className="h-auto max-h-14 w-auto max-w-[210px] object-contain object-left"
              />
            }
          />
        </div>

        {companyLines.length > 0 && (
          <div className="mt-2.5 space-y-0.5 text-[11.5px] leading-relaxed text-zinc-600">
            {companyLines.map((line, idx) => (
              <p
                key={idx}
                className={
                  idx === 0 ? 'font-semibold text-zinc-800' : 'text-zinc-600'
                }
              >
                {line}
              </p>
            ))}
          </div>
        )}
      </div>

      <div className="min-w-[220px] shrink-0 rounded border border-[#E5E4DF] bg-[#FAF9F6] px-4 py-3 text-center">
        <div className="text-[10px] font-semibold tracking-wider text-zinc-500">
          CONTRATO DE MOBILIARIO
        </div>
        <div className="mt-1 font-mono text-2xl font-bold text-zinc-900 tabular-nums">
          {contract.codigoContrato || 'CTO-001'}
        </div>
        <div className="mt-2.5 space-y-1 border-t border-[#E5E4DF] pt-2 text-left text-[11px] text-zinc-600">
          <div className="flex justify-between gap-3">
            <span className="text-zinc-500">Emisión:</span>
            <span className="font-medium text-zinc-800 tabular-nums">
              {formatIsoDateEs(contract.fechaEmision)}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-zinc-500">Moneda:</span>
            <span className="font-medium text-zinc-800">USD ($)</span>
          </div>
        </div>
      </div>
    </div>
  );

  const renderContinuationHeader = (pageNumber: number, totalPages: number) => (
    <div className="flex items-center justify-between gap-4 border-b-2 border-[#27272a] pb-3">
      <div className="flex items-center gap-3">
        <ResilientImage
          src={effectiveMainLogo.dataUrl}
          alt={effectiveMainLogo.name || 'OLMO B.N.'}
          crossOrigin="anonymous"
          className="h-auto max-h-9 w-auto max-w-[140px] object-contain object-left"
          fallback={
            <img
              src={DEFAULT_OLMO_MAIN_LOGO.dataUrl}
              alt="OLMO B.N."
              crossOrigin="anonymous"
              className="h-auto max-h-9 w-auto max-w-[140px] object-contain object-left"
            />
          }
        />
        <span className="font-mono text-xs font-bold text-zinc-900 tabular-nums">
          CONTRATO {contract.codigoContrato || 'CTO-001'}
        </span>
      </div>
      <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
        {contract.clienteNombre.trim()
          ? `${contract.clienteNombre.trim()} · `
          : ''}
        Página {pageNumber} de {totalPages}
      </span>
    </div>
  );

  const renderFooter = (pageNumber: number, totalPages: number) => (
    <footer className="mt-4 border-t border-[#E5E4DF] pt-3">
      {activeFooterLogos.length > 0 && (
        <div className="mb-2.5 flex flex-wrap items-center gap-4">
          {activeFooterLogos.map((logo) => {
            const dims = getFooterLogoDimensionsPx(logo);
            return (
              <ResilientImage
                key={logo.id}
                src={logo.dataUrl}
                alt={logo.name || 'Logo aliado'}
                crossOrigin="anonymous"
                style={{
                  maxWidth: `${dims.widthPx}px`,
                  maxHeight: `${dims.heightPx}px`,
                }}
                className="h-auto w-auto select-none object-contain object-left"
              />
            );
          })}
        </div>
      )}
      <div className="flex items-center justify-between text-[10px] text-zinc-500">
        <span>
          {contract.empresaRazonSocial.trim() || 'G FIVE CO SRL'} ·{' '}
          {contract.empresaCedulaJuridica.trim() || '3-102-911183'} ·{' '}
          {contract.empresaNombreComercial.trim() || 'OLMO'}
        </span>
        <span className="font-mono tabular-nums">
          Contrato {contract.codigoContrato || 'CTO-001'} · Página{' '}
          {pageNumber} de {totalPages}
        </span>
      </div>
    </footer>
  );

  return (
    <div className="flex flex-col">
      {/* Contenedor oculto para medición real de altura de bloques a ancho Carta */}
      <div
        ref={measureRootRef}
        aria-hidden="true"
        className="no-print pointer-events-none fixed left-[-9999px] top-0 w-[816px] p-11 opacity-0"
      >
        <div data-measure="header-1">{renderPage1Header()}</div>
        <div data-measure="header-cont">
          {renderContinuationHeader(2, 2)}
        </div>
        <div>
          {blocks.map((block, idx) => (
            <div
              key={block.id}
              data-block-idx={idx}
              className={block.spacingTopClass ?? ''}
            >
              {block.render()}
            </div>
          ))}
        </div>
        <div data-measure="footer">{renderFooter(1, 1)}</div>
      </div>

      {/* Barra superior de zoom y resumen de páginas */}
      <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E3E1DA] bg-white px-3 py-2 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
            Vista previa del contrato
          </span>
          <span className="text-zinc-400">·</span>
          <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
            {contract.codigoContrato || 'CTO-001'}
          </span>
          <span className="text-zinc-400">·</span>
          <span className="font-mono text-[11px] font-semibold tabular-nums text-zinc-700 dark:text-zinc-300">
            {pages.length} {pages.length === 1 ? 'hoja Carta' : 'hojas Carta'}
          </span>
        </div>

        <PreviewZoomControls
          zoom={zoom / 100}
          defaultZoom={1}
          minZoom={0.5}
          maxZoom={1.5}
          step={0.1}
          contextLabel="Vista previa de contrato"
          onChangeZoom={(next) => setZoom(Math.round(next * 100))}
        />
      </div>

      <CtrlWheelZoomBox
        enabled
        onZoomStep={(dir) =>
          setZoom((prev) =>
            Math.round(clampPreviewZoom(prev / 100 + dir * 0.1, 0.5, 1.5) * 100)
          )
        }
        className="print-only-container flex w-full flex-col items-center overflow-x-auto pb-6"
      >
        <div
          ref={previewViewportRef}
          className="flex w-full min-w-0 flex-col items-center"
        >
          <div
            className="proforma-preview-zoom-wrapper mx-auto shrink-0"
            style={{
              width: `${Math.round(SHEET_BASE_WIDTH_PX * effectiveScale)}px`,
              height:
                unscaledHeightPx > 0
                  ? `${Math.round(unscaledHeightPx * effectiveScale)}px`
                  : undefined,
            }}
          >
            <div
              ref={zoomRootRef}
              className="proforma-preview-zoom-root flex w-[816px] origin-top-left flex-col items-center gap-6"
              style={
                effectiveScale !== 1
                  ? { transform: `scale(${effectiveScale})` }
                  : undefined
              }
            >
              {pages.map((blockIndices, pageIdx) => {
                const pageNum = pageIdx + 1;
                const totalPages = pages.length;
                return (
                  <article
                    key={`contract-sheet-${pageNum}`}
                    className="proforma-sheet flex min-h-[1056px] w-[816px] shrink-0 flex-col justify-between border border-[#E5E4DF] bg-white p-11 text-zinc-900 shadow-sm print:min-h-0"
                  >
                    <div className="flex-1">
                      {pageIdx === 0
                        ? renderPage1Header()
                        : renderContinuationHeader(pageNum, totalPages)}

                      <div className={pageIdx > 0 ? 'pt-2' : ''}>
                        {blockIndices.map((blockIdx) => {
                          const block = blocks[blockIdx];
                          if (!block) return null;
                          return (
                            <div
                              key={block.id}
                              className={block.spacingTopClass ?? ''}
                            >
                              {block.render()}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {renderFooter(pageNum, totalPages)}
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </CtrlWheelZoomBox>
    </div>
  );
}
