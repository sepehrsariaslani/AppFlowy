import { FileText, LayoutTemplate } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { PrintSubtableSource } from '@/app/canvas-editor/contracts';
import {
  canBindPrintPresetField, createDatabasePrintPreset, createPrintPresetSample, matchPrintPresetFields,
  PRESET_FIELDS, PRINT_PRESETS, type PresetBindings, type PresetLabels, type PrintPreset,
} from '@/application/database-print-presets';
import { buildDatabasePrintInput, type DatabasePrintField } from '@/application/database-print-templates';
import { Button } from '@/components/ui/button';

import type { Template } from '@pdfme/common';

const labelKeys = [
  ...PRINT_PRESETS, ...PRESET_FIELDS, 'customer', 'supplier', 'item', 'quantity', 'price', 'amount',
  ...PRESET_FIELDS.map((key) => `sample_${key}`),
  'sample_item', 'sample_quantity', 'sample_price', 'sample_amount',
  'sample_item2', 'sample_quantity2', 'sample_price2', 'sample_amount2',
];

const usePrintTranslation = useTranslation as unknown as () => { t: (key: string) => string };

function PresetPreview({ template, values, label }: { template: Template; values: Record<string, string>; label: string }) {
  const id = useId().replace(/:/g, '');
  const input = buildDatabasePrintInput(template, values);

  return (
    <svg aria-label={label} role='img' viewBox='0 0 210 297' className='mx-auto block max-h-[440px] w-full max-w-[312px] rounded-sm shadow-sm'>
      <rect width='210' height='297' fill='white' />
      {template.schemas[0].map((schema, index) => {
        const { x, y } = schema.position;
        const clip = `${id}-${index}`;

        if (schema.type === 'table') {
          const table = schema as typeof schema & { head?: string[] };
          const head = Array.isArray(table.head) ? table.head : [];
          let rows: string[][] = [];

          try { rows = JSON.parse(input[schema.name] || '[]') as string[][]; } catch { /* empty table */ }

          if (!Array.isArray(rows) || !head.length) return null;
          const width = schema.width / head.length;

          return <g key={schema.name}>
            {[head, ...rows.filter(Array.isArray).slice(0, 3)].map((row, rowIndex) => row.map((cell, column) =>
              <g key={`${rowIndex}-${column}`}>
                <rect x={x + column * width} y={y + rowIndex * 12} width={width} height={12}
                  fill={rowIndex === 0 ? '#E8EDF2' : 'white'} stroke='#B9C1CA' strokeWidth='.25' />
                <text x={x + (column + 1) * width - 2} y={y + rowIndex * 12 + 7.5} direction='rtl'
                  textAnchor='start' fontSize='3.2' fill='#222222'>{String(cell)}</text>
              </g>))}
          </g>;
        }

        return <g key={schema.name}>
          <defs><clipPath id={clip}><rect x={x} y={y} width={schema.width} height={schema.height} /></clipPath></defs>
          <text clipPath={`url(#${clip})`} x={x + schema.width} y={y + schema.height / 2} dominantBaseline='middle'
            direction='rtl' textAnchor='start' fontSize={Number(schema.fontSize || 10) * 0.3528} fill='#222222'>
            {input[schema.name] || ''}
          </text>
        </g>;
      })}
    </svg>
  );
}

export default function DatabasePrintPresetGallery({ fields, subtables, disabled, onUse }: {
  fields: DatabasePrintField[];
  subtables: PrintSubtableSource[];
  disabled: boolean;
  onUse: (name: string, template: Template) => void;
}) {
  const { t } = usePrintTranslation();
  const labels = useMemo(() => Object.fromEntries(labelKeys.map((key) => [key, t(`databasePrint.presets.labels.${key}`)])), [t]);
  const [selected, setSelected] = useState<PrintPreset>('salesInvoice');
  const [bindings, setBindings] = useState<PresetBindings>(() => matchPrintPresetFields(fields));
  const [relationId, setRelationId] = useState('');
  const [columnIds, setColumnIds] = useState<string[]>([]);
  const [pdfUrl, setPdfUrl] = useState('');
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState(false);
  const pdfRequest = useRef(0);
  const objectUrl = useRef('');
  const presetLabels: PresetLabels = useMemo(() => ({ ...labels, party: selected === 'purchaseInvoice' ? labels.supplier : labels.customer }), [labels, selected]);
  const sample = useMemo(() => createPrintPresetSample(selected, presetLabels), [selected, presetLabels]);
  const relation = subtables.find((source) => source.relationFieldId === relationId);
  const boundSource = relation && columnIds.length ? { ...relation, fields: relation.fields.filter((field) => columnIds.includes(field.id)) } : undefined;

  useEffect(() => {
    const request = pdfRequest;

    setPdfUrl(''); setPdfLoading(false); setPdfError(false);
    return () => {
      request.current++;
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = '';
    };
  }, [sample]);

  const previewPdf = async () => {
    const request = ++pdfRequest.current;

    setPdfLoading(true); setPdfError(false);
    try {
      const { generateDatabaseRowPdf, createPdfObjectUrl } = await import('@/application/database-print-pdf');
      const bytes = await generateDatabaseRowPdf(sample.template, sample.values);

      if (request !== pdfRequest.current) return;
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = createPdfObjectUrl(bytes);
      setPdfUrl(objectUrl.current);
    } catch { if (request === pdfRequest.current) setPdfError(true); }
    finally { if (request === pdfRequest.current) setPdfLoading(false); }
  };

  const usePreset = () => {
    // Do not save stale or duplicate bindings after the database schema changes.
    const valid = Object.fromEntries(PRESET_FIELDS.flatMap((key) => {
      const field = fields.find((candidate) => candidate.id === bindings[key]);

      return field && canBindPrintPresetField(key, field) ? [[key, field.id]] : [];
    }));

    onUse(labels[selected], createDatabasePrintPreset(selected, presetLabels, valid, boundSource));
  };

  return <div className='grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'>
    <section className='min-w-0 space-y-3'>
      <p className='text-sm text-text-secondary'>{t('databasePrint.presets.help')}</p>
      <div className='grid gap-2 sm:grid-cols-2 lg:grid-cols-1'>
        {PRINT_PRESETS.map((preset) => <Button key={preset} type='button' variant='outline' aria-pressed={selected === preset}
          className='min-h-11 justify-start gap-3 px-3 text-start aria-pressed:border-border-theme-thick aria-pressed:bg-fill-theme-select'
          onClick={() => { setSelected(preset); setBindings(matchPrintPresetFields(fields, preset)); setRelationId(''); setColumnIds([]); }}>
          <LayoutTemplate aria-hidden='true' className='h-4 w-4 shrink-0 text-icon-primary' />{labels[preset]}
        </Button>)}
      </div>
      <div className='space-y-3 rounded-xl border border-line-divider p-3'>
        <h3 className='text-sm font-semibold text-text-primary'>{t('databasePrint.presets.bindings')}</h3>
        <p className='text-xs text-text-secondary'>{t('databasePrint.presets.bindingHelp')}</p>
        {PRESET_FIELDS.map((key) => <label key={key} className='block space-y-1 text-sm text-text-primary'>
          <span>{labels[key]}</span>
          <select className='min-h-10 w-full rounded-md border border-line-divider bg-surface-primary px-2'
            value={fields.some((field) => field.id === bindings[key]) ? bindings[key] : ''}
            onChange={(event) => setBindings((previous) => ({ ...previous, [key]: event.target.value }))}>
            <option value=''>{t('databasePrint.presets.noBinding')}</option>
            {fields.filter((field) => canBindPrintPresetField(key, field)).map((field) => <option key={field.id} value={field.id}
              disabled={PRESET_FIELDS.some((other) => other !== key && bindings[other] === field.id)}>{field.name}</option>)}
          </select>
        </label>)}
        {selected !== 'receipt' && <>
          <label className='block space-y-1 text-sm text-text-primary'>
            <span>{t('databasePrint.presets.itemsTable')}</span>
            <select className='min-h-10 w-full rounded-md border border-line-divider bg-surface-primary px-2'
              value={relationId} onChange={(event) => {
                setRelationId(event.target.value);
                setColumnIds(subtables.find((source) => source.relationFieldId === event.target.value)?.fields.slice(0, 6).map((field) => field.id) ?? []);
              }}>
              <option value=''>{t('databasePrint.presets.noBinding')}</option>
              {subtables.filter((source) => source.fields.length).map((source) => <option key={source.relationFieldId} value={source.relationFieldId}>{source.name}</option>)}
            </select>
          </label>
          {relation && <fieldset className='space-y-2 text-sm'>
            <legend>{t('databasePrint.presets.tableColumns')}</legend>
            {relation.fields.map((field) => <label key={field.id} className='flex min-h-9 items-center gap-2'>
              <input type='checkbox' checked={columnIds.includes(field.id)} disabled={!columnIds.includes(field.id) && columnIds.length >= 6}
                onChange={(event) => setColumnIds((previous) => event.target.checked ? [...previous, field.id] : previous.filter((id) => id !== field.id))} />
              {field.name}
            </label>)}
          </fieldset>}
        </>}
      </div>
    </section>
    <section className='min-w-0 space-y-3'>
      <h3 className='flex items-center gap-2 text-sm font-semibold text-text-primary'><FileText aria-hidden='true' className='h-4 w-4' />{t('databasePrint.presets.preview')}</h3>
      <p className='text-xs text-text-secondary'>{t('databasePrint.presets.sampleNotice')}</p>
      <div className='rounded-xl bg-surface-layer-01 p-4'><PresetPreview template={sample.template} values={sample.values} label={labels[selected]} /></div>
      <Button className='min-h-10 w-full' variant='outline' disabled={pdfLoading} onClick={() => void previewPdf()}>
        {t(pdfLoading ? 'databasePrint.generatingPdf' : 'databasePrint.presets.previewPdf')}
      </Button>
      {pdfError && <p role='alert' className='text-sm text-text-error'>{t('databasePrint.generateFailed')}</p>}
      {pdfUrl && <iframe title={t('databasePrint.presets.previewPdf')} src={pdfUrl} className='h-[min(60vh,600px)] w-full rounded-md border border-line-divider' />}
      <Button className='min-h-11 w-full' disabled={disabled || Boolean(relation && !columnIds.length && selected !== 'receipt')} onClick={usePreset}>
        {t('databasePrint.presets.use')}
      </Button>
    </section>
  </div>;
}
