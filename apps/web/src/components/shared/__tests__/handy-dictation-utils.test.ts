import {
  audioFileExtension,
  normalizeHandyApiOrigin,
  transcriptInsertion,
} from '../handy-dictation-utils';

describe('Handy dictation URL validation', () => {
  it('accepts only local HTTP origins and removes a trailing slash', () => {
    expect(normalizeHandyApiOrigin('http://localhost:8765/')).toBe('http://localhost:8765');
    expect(normalizeHandyApiOrigin('http://127.0.0.1:8765')).toBe('http://127.0.0.1:8765');
    expect(normalizeHandyApiOrigin('http://[::1]:8765')).toBe('http://[::1]:8765');
  });

  it.each([
    'https://example.com',
    'http://example.com:8765',
    'https://localhost:8765',
    'http://localhost:8765/api',
    'http://user:secret@localhost:8765',
  ])('rejects a non-loopback or non-origin URL: %s', (value) => {
    expect(() => normalizeHandyApiOrigin(value)).toThrow('invalid-address');
  });
});

describe('Handy transcript insertion', () => {
  it('replaces the selected text and returns the caret after the transcript', () => {
    expect(transcriptInsertion('hello world', 6, 11, 'سلام')).toEqual({ text: 'hello سلام', caret: 10 });
  });

  it('adds spacing around text when inserting between words', () => {
    expect(transcriptInsertion('helloworld', 5, 5, 'there')).toEqual({ text: 'hello there world', caret: 12 });
  });

  it('keeps an empty draft free of leading or trailing spaces', () => {
    expect(transcriptInsertion('', 0, 0, '  سلام  ')).toEqual({ text: 'سلام', caret: 4 });
  });
});

describe('Handy audio file extension', () => {
  it.each([
    ['audio/webm;codecs=opus', 'webm'],
    ['audio/mp4', 'mp4'],
    ['audio/ogg;codecs=opus', 'ogg'],
  ])('maps %s to .%s', (mimeType, extension) => {
    expect(audioFileExtension(mimeType)).toBe(extension);
  });
});
