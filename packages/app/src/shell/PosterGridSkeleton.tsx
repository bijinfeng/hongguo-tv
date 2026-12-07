import { View } from 'nsh';
import { PosterCardSkeleton, SkeletonRegion, space } from '@hongguo/ui';
import { POSTER_ROW_INSET, posterGap, posterGrid } from './poster-grid';

/** The first two rows of the desktop page's regular poster grid. */
export function PosterGridSkeleton(props: { testID: string; label: string; rowGap: number }) {
  const grid = () => posterGrid();
  return (
    <SkeletonRegion testID={props.testID} label={props.label} style={{ gap: props.rowGap }}>
      <Each of={[0, 1]}>
        {(row) => (
          <View
            class="flex-row"
            style={{
              gap: posterGap(),
              paddingVertical: space('xs'),
              paddingHorizontal: POSTER_ROW_INSET,
            }}
          >
            <Each of={Array.from({ length: grid().columns }, (_, index) => index)}>
              {(column) => (
                <PosterCardSkeleton
                  width={grid().cardWidth}
                  testID={`${props.testID}-${row()}-${column()}`}
                />
              )}
            </Each>
          </View>
        )}
      </Each>
    </SkeletonRegion>
  );
}
