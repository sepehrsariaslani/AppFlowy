import { ImageResponse } from 'next/og';

export const runtime = 'nodejs';

const ink = '#182642';
const tint = '#D9E7F2';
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
          <svg width="128" height="128" viewBox="-160 -160 320 320">
            <circle r="158" fill="#FFFFFF" />
            <g transform="rotate(-45)" fill="none" strokeLinecap="round" strokeLinejoin="round">
              <rect x="-125" y="-42" width="174" height="84" rx="42" stroke={ink} strokeWidth="24" />
              <rect x="-49" y="-42" width="174" height="84" rx="42" stroke="#4169A1" strokeWidth="24" />
              <path d="M-48 -42 H-6" stroke="#FFFFFF" strokeWidth="34" />
              <path d="M-48 -42 H-6" stroke={ink} strokeWidth="24" />
              <circle cx="110" cy="0" r="8" fill="#DC786A" stroke="none" />
            </g>
          </svg>
          <span style={{ fontSize: 91, lineHeight: 1.04, letterSpacing: -4 }}>Hambaft</span>
        </div>

        <div style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 23,
          width: 515,
          padding: '34px',
          border: '2px solid #7189A8',
          borderRadius: 40,
          background: '#263B5B',
        }}>
          <div style={{ display: 'flex', height: 12, width: 150, borderRadius: 6, background: tint }} />
          {rows.map(([short, long], index) => (
            <div key={index} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              height: 93, padding: '0 25px', background: index === 1 ? '#4169A1' : '#344C6D', borderRadius: 19,
            }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ width: long, height: 10, borderRadius: 5, background: '#F7F8FA' }} />
                <div style={{ width: short, height: 8, borderRadius: 4, background: '#A8BBD3' }} />
              </div>
              <div style={{ width: 24, height: 24, border: '3px solid #D9E7F2', borderRadius: 7, background: index === 0 ? tint : 'transparent' }} />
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
