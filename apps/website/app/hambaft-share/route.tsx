import { ImageResponse } from 'next/og';

export const runtime = 'nodejs';

const ink = '#182642';
const blue = '#4169A1';
const orange = '#DC786A';
const markBackground = '#F7F8FA';
const tint = '#D9E7F2';
const rows = [
  [112, 171],
  [160, 110],
  [139, 182],
];

export function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          display: 'flex',
          width: '100%',
          height: '100%',
          background: ink,
          color: '#FFFFFF',
          padding: '72px',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 38 }}>
          <svg width='128' height='128' viewBox='0 0 256 256'>
            <rect width='256' height='256' fill={markBackground} />
            <g shapeRendering='geometricPrecision'>
              <rect x='79' y='19' width='15' height='106' fill={ink} />
              <rect x='135' y='119' width='15' height='106' fill={ink} />
              <rect x='120' y='81' width='105' height='15' fill={blue} />
              <rect x='19' y='135' width='106' height='15' fill={blue} />
              <rect x='135' y='39' width='15' height='15' fill={orange} />
              <rect x='37' y='81' width='16' height='15' fill={orange} />
              <rect x='175' y='135' width='16' height='15' fill={orange} />
              <rect x='79' y='175' width='16' height='16' fill={orange} />
            </g>
          </svg>
          <span style={{ fontSize: 91, lineHeight: 1.04, letterSpacing: -4 }}>Hambaft</span>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 23,
            width: 515,
            padding: '34px',
            border: '2px solid #7189A8',
            borderRadius: 40,
            background: '#263B5B',
          }}
        >
          <div style={{ display: 'flex', height: 12, width: 150, borderRadius: 6, background: tint }} />
          {rows.map(([short, long], index) => (
            <div
              key={index}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                height: 93,
                padding: '0 25px',
                background: index === 1 ? '#4169A1' : '#344C6D',
                borderRadius: 19,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ width: long, height: 10, borderRadius: 5, background: '#F7F8FA' }} />
                <div style={{ width: short, height: 8, borderRadius: 4, background: '#A8BBD3' }} />
              </div>
              <div
                style={{
                  width: 24,
                  height: 24,
                  border: '3px solid #D9E7F2',
                  borderRadius: 7,
                  background: index === 0 ? tint : 'transparent',
                }}
              />
            </div>
          ))}
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: { 'Cache-Control': 'public, max-age=86400' },
    }
  );
}
