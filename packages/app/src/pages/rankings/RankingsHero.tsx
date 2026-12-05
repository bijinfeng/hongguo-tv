import { Skeleton, SkeletonRegion } from '@hongguo/ui';
import { View, token } from 'nsh';

/** First-paint shape of the hero; static skeleton without entrance motion. */
export function RankingsHeroSkeleton() {
  return (
    <SkeletonRegion
      label="正在加载榜单"
      testID="ranking-hero-pending"
      class="shrink-0 overflow-hidden"
      style={{
        position: 'relative',
        minHeight: 112,
        borderRadius: 8,
        backgroundImage: `linear-gradient(108deg, ${token('muted')} 0%, ${token('card')} 55%, ${token('background')} 100%)`,
      }}
    >
      <View style={{ flex: 1, position: 'relative' }}>
        <View
          class="flex-1 justify-center"
          style={{
            padding: 16,
            paddingRight: 80 + 16,
            gap: 6,
          }}
        >
          <Skeleton
            style={{
              width: 210,
              height: 36,
            }}
          />
          {/* No second bar: the real hero draws one heading line, so a caption placeholder would
              make the title jump vertically when the board arrives. */}
        </View>
        <View
          style={{
            position: 'absolute',
            right: 16,
            top: 0,
            bottom: 0,
            width: 80,
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}
        >
          <Skeleton style={{ width: 62, height: 86 }} />
        </View>
      </View>
    </SkeletonRegion>
  );
}
