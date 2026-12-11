import { ArrowRight, FileSignature, Wrench } from 'lucide-react';
import { useState } from 'react';
import {
  CompanyInfo,
  LogoAsset,
  ProformaData,
  SavedProformaRecord,
} from '../types/proforma';
import { ContractsWorkspace } from './ContractsWorkspace';

export type ActiveToolModule = 'hub' | 'contracts';

export interface ToolsHubViewProps {
  proforma: ProformaData;
  isProformaConfirmed: boolean;
  history: SavedProformaRecord[];
  remoteHistory: SavedProformaRecord[];
  companyDefaults: CompanyInfo;
  mainLogo: LogoAsset;
  defaultFooterLogos: Array<LogoAsset | null>;
  onNotify: (text: string, isError?: boolean) => void;
}

export function ToolsHubView(props: ToolsHubViewProps) {
  const [activeTool, setActiveTool] = useState<ActiveToolModule>('hub');

  if (activeTool === 'contracts') {
    return (
      <ContractsWorkspace
        onBackToHub={() => setActiveTool('hub')}
        {...props}
      />
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#E3E1DA] bg-white p-6 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col gap-2 border-b border-[#ECEAE3] pb-4 dark:border-zinc-800">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#8C5A32] dark:text-[#D59B69]">
            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Módulo de Herramientas</span>
          </div>
          <h1 className="font-display text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Herramientas de Gestión Comercial
          </h1>
          <p className="max-w-2xl text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
            Accede a utilidades complementarias para formalizar proyectos sin
            alterar ni recargar los datos de tus proformas.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <button
            type="button"
            onClick={() => setActiveTool('contracts')}
            className="group flex flex-col justify-between rounded-xl border border-[#DCDAD3] bg-[#FAF9F6] p-5 text-left transition-all hover:border-[#8C5A32] hover:bg-white hover:shadow-sm cursor-pointer dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-[#C68B59] dark:hover:bg-zinc-900"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5E4DF] bg-white text-[#8C5A32] dark:border-zinc-800 dark:bg-zinc-900 dark:text-[#D59B69]">
                  <FileSignature className="h-5 w-5" aria-hidden="true" />
                </span>
                <ArrowRight
                  className="h-4 w-4 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#8C5A32] dark:group-hover:text-[#D59B69]"
                  aria-hidden="true"
                />
              </div>

              <h2 className="mt-4 font-display text-base font-bold text-zinc-900 dark:text-zinc-100">
                Contratos
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                Redacta contratos de diseño, fabricación e instalación con
                editor dividido, importación desde proformas, plantillas de
                mobiliario y exportación a PDF.
              </p>
            </div>

            <div className="mt-4 border-t border-[#ECEAE3] pt-3 text-[11px] font-semibold text-[#8C5A32] dark:border-zinc-800 dark:text-[#D59B69]">
              Abrir módulo de Contratos →
            </div>
          </button>
        </div>
      </section>
    </div>
  );
}
