import { ImageResponse } from 'next/og';

export const runtime = 'nodejs';

const ink = '#211935';
const tint = '#D0C4FF';
const rows = [[112, 171], [160, 110], [139, 182]];

export function GET() {
  return new ImageResponse(
    (
      <div style={{
        display: 'flex',
        width: '100%',
        height: '100%',
        background: ink,
        color: '#FFFFFF',
        padding: '72px',
        justifyContent: 'space-between',
        alignItems: 'center',
      }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 38 }}>
          <svg width="128" height="128" viewBox="0 0 64 64">
            <rect x="2" y="2" width="60" height="60" rx="14" fill="#FFFFFF" />
            <path d="M17 18h8v28h-8zm22 0h8v28h-8z" fill={ink} />
            <path d="M25 29h14v6H25z" fill="#7756B5" />
          </svg>
          <span style={{ fontSize: 91, lineHeight: 1.04, letterSpacing: -4 }}>Hambaft</span>
        </div>

        <div style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 23,
          width: 515,
          padding: '34px',
          border: '2px solid #564770',
          borderRadius: 40,
          background: '#2D2243',
        }}>
          <div style={{ display: 'flex', height: 12, width: 150, borderRadius: 6, background: tint }} />
          {rows.map(([short, long], index) => (
            <div key={index} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              height: 93, padding: '0 25px', background: index === 1 ? '#4B3A67' : '#3B2D52', borderRadius: 19,
            }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ width: long, height: 10, borderRadius: 5, background: '#F5F0FF' }} />
                <div style={{ width: short, height: 8, borderRadius: 4, background: '#8F7BB1' }} />
              </div>
              <div style={{ width: 24, height: 24, border: '3px solid #D0C4FF', borderRadius: 7, background: index === 0 ? tint : 'transparent' }} />
            </div>
          ))}
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: { 'Cache-Control': 'public, max-age=86400' },
    },
  );
}
