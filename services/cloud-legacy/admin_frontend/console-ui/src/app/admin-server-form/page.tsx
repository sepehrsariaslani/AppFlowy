import { useEffect } from 'react';

import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Field } from '@astryxdesign/core/Field';
import { Heading, Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/Stack';
import { KeyRound, ShieldPlus, UserRoundPlus } from 'lucide-react';

import { AdminI18n } from '../admin-i18n';
import { enhanceLegacyActionIcons } from '../legacy-actions';

type AdminServerFormOption = { value: string; label: string; lang: string };
type AdminServerFormField = {
  id: string;
  name: string;
  label: string;
  control: 'input' | 'select';
  inputType: string;
  required: boolean;
  placeholder: string;
  direction: string;
  inputMode: React.InputHTMLAttributes<HTMLInputElement>['inputMode'];
  autoComplete: string;
  describedBy: string;
  requiredErrorId: string;
  value: string;
  descriptionHtml: string;
  errorHtml: string;
  options: AdminServerFormOption[];
};
type AdminServerFormHiddenInput = { name: string; value: string };

export type AdminServerFormModel = {
  section: string;
  title: string;
  description: string;
  formAttributes: Record<string, string>;
  fields: AdminServerFormField[];
  hiddenInputs: AdminServerFormHiddenInput[];
  submitLabel: string;
};

const supportedSections = new Set(['change-password', 'create-user', 'create-sso']);

function readFormField(control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): AdminServerFormField | null {
  if (!control.name) return null;
  const id = control.id || `admin-server-${control.name.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  const label = [...(control.form?.querySelectorAll<HTMLLabelElement>('label[for]') ?? [])]
    .find((candidate) => candidate.htmlFor === control.id)?.textContent?.trim()
    || control.closest('label')?.textContent?.trim()
    || control.getAttribute('aria-label')?.trim();
  if (!label) return null;

  const field = control.closest<HTMLElement>('.admin-user-form-field');
  const help = field?.querySelector<HTMLElement>('small:not(.admin-field-error)');
  const error = field?.querySelector<HTMLElement>('.admin-field-error');
  const options = control instanceof HTMLSelectElement
    ? [...control.options].map((option) => ({
        value: option.value,
        label: option.textContent?.trim() ?? '',
        lang: option.lang,
      }))
    : [];

  return {
    id,
    name: control.name,
    label,
    control: control instanceof HTMLSelectElement ? 'select' : 'input',
    inputType: control instanceof HTMLInputElement ? control.type : control instanceof HTMLTextAreaElement ? 'textarea' : 'text',
    required: control.required,
    placeholder: control.getAttribute('placeholder') ?? '',
    direction: control.getAttribute('dir') ?? '',
    inputMode: (control.getAttribute('inputmode') ?? undefined) as React.InputHTMLAttributes<HTMLInputElement>['inputMode'],
    autoComplete: control.getAttribute('autocomplete') ?? '',
    describedBy: control.getAttribute('aria-describedby') ?? '',
    requiredErrorId: control.getAttribute('data-console-required-error') ?? '',
    value: control.value,
    descriptionHtml: help?.innerHTML ?? '',
    errorHtml: error?.innerHTML ?? '',
    options,
  };
}

export function readAdminServerForm(section: HTMLElement): AdminServerFormModel | null {
  const sectionName = section.dataset.consoleSection;
  if (!sectionName || !supportedSections.has(sectionName)) return null;
  const heading = section.querySelector<HTMLElement>(':scope > h2');
  const form = section.querySelector<HTMLFormElement>(':scope > form');
  const submitButtons = [...(form?.querySelectorAll<HTMLButtonElement>('button[type="submit"]') ?? [])];
  if (!heading || !form || submitButtons.length !== 1) return null;

  const controls = [...form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea')];
  const hiddenInputs = controls
    .filter((control): control is HTMLInputElement => control instanceof HTMLInputElement && control.type === 'hidden')
    .map((control) => ({ name: control.name, value: control.value }));
  const visibleControls = controls.filter((control) => !(control instanceof HTMLInputElement && control.type === 'hidden'));
  const fields = visibleControls.map(readFormField);
  if (fields.some((field) => !field) || fields.length === 0) return null;

  const formAttributes = Object.fromEntries([...form.attributes]
    .filter((attribute) => attribute.name.startsWith('hx-'))
    .map((attribute) => [attribute.name, attribute.value]));
  const descriptionElement = [...section.children].find((child) => child.tagName === 'P');

  return {
    section: sectionName,
    title: heading.textContent?.trim() ?? '',
    description: descriptionElement?.textContent?.trim() ?? '',
    formAttributes,
    fields: fields as AdminServerFormField[],
    hiddenInputs,
    submitLabel: submitButtons[0]?.textContent?.trim() ?? '',
  };
}

function FormField({ field }: { field: AdminServerFormField }) {
  const describedBy = field.describedBy || undefined;
  return (
    <div className="admin-user-form-field">
      <Field inputID={field.id} isRequired={field.required} label={field.label}>
        {field.control === 'select' ? (
          <select
            aria-describedby={describedBy}
            className="input"
            defaultValue={field.value}
            dir={field.direction || undefined}
            id={field.id}
            name={field.name}
            required={field.required}
          >
            {field.options.map((option, index) => <option key={`${option.value}-${index}`} lang={option.lang || undefined} value={option.value}>{option.label}</option>)}
          </select>
        ) : (
          <input
            aria-describedby={describedBy}
            autoComplete={field.autoComplete || undefined}
            data-console-required-error={field.requiredErrorId || undefined}
            dir={field.direction || undefined}
            id={field.id}
            inputMode={field.inputMode || undefined}
            className="input"
            name={field.name}
            placeholder={field.placeholder || undefined}
            required={field.required}
            type={field.inputType as React.HTMLInputTypeAttribute}
            defaultValue={field.value}
          />
        )}
      </Field>
      {field.descriptionHtml && <small id={field.describedBy.split(/\s+/)[0]} dangerouslySetInnerHTML={{ __html: field.descriptionHtml }} />}
      {field.errorHtml && <small className="admin-field-error" id={field.requiredErrorId} role="alert" hidden dangerouslySetInnerHTML={{ __html: field.errorHtml }} />}
    </div>
  );
}

export function AdminServerForm({ model, requiredText }: { model: AdminServerFormModel; requiredText: string }) {
  useEffect(() => {
    const htmx = (window as Window & { htmx?: { process: (element: Element) => void } }).htmx;
    const root = document.getElementById(`admin-server-form-${model.section}`);
    if (!root) return;
    htmx?.process(root);
    return enhanceLegacyActionIcons(root);
  }, [model]);

  const Icon = model.section === 'create-user' ? UserRoundPlus : model.section === 'create-sso' ? ShieldPlus : KeyRound;

  return (
    <AdminI18n requiredText={requiredText}>
      <section
        aria-labelledby={`admin-server-form-${model.section}-heading`}
        className="console-server-form"
        data-console-section={model.section}
        id={`admin-server-form-${model.section}`}
      >
        <VStack gap={4}>
          <div className="console-server-form-intro">
            <Heading accessibilityLevel={1} id={`admin-server-form-${model.section}-heading`} level={2}>{model.title}</Heading>
            {model.description && <Text color="secondary" type="body">{model.description}</Text>}
          </div>
          <Card className="console-server-form-card" padding={4}>
            <div className="console-server-form-content">
              <form className="admin-user-form" {...model.formAttributes}>
                {model.hiddenInputs.map((input, index) => <input key={`${input.name}-${index}`} type="hidden" name={input.name} value={input.value} />)}
                {model.fields.map((field) => <FormField field={field} key={field.id} />)}
                <div className="admin-user-form-actions">
                  <Button icon={<Icon aria-hidden="true" size={16} />} label={model.submitLabel} type="submit" variant="primary" />
                </div>
              </form>
            </div>
          </Card>
        </VStack>
      </section>
    </AdminI18n>
  );
}
