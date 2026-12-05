import type { RowMeta } from '@/application/database-yjs';
import { RowCoverType } from '@/application/types';
import { colorMap, gradientMap } from '@/utils/color';
import { coverOffsetToObjectPosition } from '@/utils/cover';

const BUILT_IN_COVERS = new Map([
  ['1', '/covers/m_cover_image_1.png'],
  ['2', '/covers/m_cover_image_2.png'],
  ['3', '/covers/m_cover_image_3.png'],
  ['4', '/covers/m_cover_image_4.png'],
  ['5', '/covers/m_cover_image_5.png'],
  ['6', '/covers/m_cover_image_6.png'],
]);

/** Reuse the installed Board's known cover kinds without requesting uploaded or external URLs. */
export function SubgroupBoardCover({ cover }: { cover: RowMeta['cover'] }) {
  if (!cover?.data) return null;
  if (cover.cover_type === RowCoverType.AssetCover) {
    const src = BUILT_IN_COVERS.get(cover.data);

    if (!src) return null;

    return (
      <img
        alt=''
        aria-hidden='true'
        className='mb-2 h-[100px] w-full rounded-md object-cover'
        data-testid='board-subgroup-cover-image'
        draggable={false}
        loading='lazy'
        src={src}
        style={{ objectPosition: coverOffsetToObjectPosition(cover.offset) }}
      />
    );
  }

  const palette = cover.cover_type === RowCoverType.ColorCover ? colorMap
    : cover.cover_type === RowCoverType.GradientCover ? gradientMap : null;

  if (!palette || !Object.prototype.hasOwnProperty.call(palette, cover.data)) return null;

  return (
    <span
      aria-hidden='true'
      className='mb-2 block h-[100px] w-full rounded-md'
      data-testid='board-subgroup-cover-paint'
      style={{ background: (palette as Record<string, string>)[cover.data] }}
    />
  );
}
