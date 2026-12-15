import { fireEvent, render, screen } from '@testing-library/react';
import type { FormEvent } from 'react';

import { Error as WriterError } from '../error';

const mockUseWriterContext = jest.fn();
const mockRewrite = jest.fn();
const mockHosted = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/app.hooks', () => ({ useIsOfficialHosted: () => mockHosted() }));
jest.mock('@/components/chat/writer/context', () => ({ useWriterContext: () => mockUseWriterContext() }));
jest.mock('@/components/main/hooks/useServerErrorCatalog', () => ({ useErrorCatalogRevision: jest.fn() }));
jest.mock('@/components/chat/lib/const', () => ({ ERROR_CODE_NO_LIMIT: 42 }));
jest.mock('@/utils/errors', () => ({ getErrorMessage: () => 'synthetic server error' }));

it('lets a keyboard user focus the connection retry without submitting or automatically requesting anything', () => {
  mockRewrite.mockClear();
  mockHosted.mockReturnValue(true);
  mockUseWriterContext.mockReturnValue({ error: {}, rewrite: mockRewrite });
  const submit = jest.fn((event: FormEvent) => event.preventDefault());

  render(<form onSubmit={submit}><WriterError /></form>);
  const retry = screen.getByRole('button', { name: 'chat.writer.button.retry' });
  expect(retry.getAttribute('type')).toBe('button');
  retry.focus();
  expect(document.activeElement).toBe(retry);
  expect(mockRewrite).not.toHaveBeenCalled();
  fireEvent.click(retry);
  expect(mockRewrite).toHaveBeenCalledTimes(1);
  expect(submit).not.toHaveBeenCalled();
});

it('does not add retry to a hosted response limit or a coded server error', () => {
  mockHosted.mockReturnValue(true);
  mockUseWriterContext.mockReturnValue({ error: { code: 42 }, rewrite: mockRewrite });
  const { rerender } = render(<WriterError />);
  expect(screen.getByText('chat.writer.errors.responseLimit')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();

  mockUseWriterContext.mockReturnValue({ error: { code: 123 }, rewrite: mockRewrite });
  rerender(<WriterError />);
  expect(screen.getByText('synthetic server error')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});
