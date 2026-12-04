import { Skeleton } from '@hongguo/ui';
import { View, token } from 'nsh';
import { Cover, SkeletonRegion, UiText, radius, space, type ProductTarget } from '@hongguo/ui';

/** A compact identity band leaves the ranking entries the main share of the page. */
function heroMetrics(target: ProductTarget) {
  return target === 'tv'
    ? {
        // The 540dp TV window spends 66 on the header and 37.5 on the help line; the hero keeps
        // the ranking name and its poster in 112dp so two entries still clear the first screen.
        minHeight: 112,
        padding: 16,
        copyGap: 6,
        artRight: 16,
        artWidth: 80,
        coverWidth: 62,
        coverHeight: 86,
        coverRadius: 8,
        radius: 8,
      }
    : {
        minHeight: 128,
        padding: space('md'),
        copyGap: space('sm'),
        artRight: space('md'),
        artWidth: 128,
        coverWidth: 74,
        coverHeight: 102,
        coverRadius: radius('sm'),
        radius: radius('lg'),
      };
}

/**
 * Rank header with official surfaces and their paired foreground, alongside one rotated cover.
 */
export function RankingsHero(props: {
  target: ProductTarget;
  title: string;
  cover?: string;
  coverTitle?: string;
  /** Board-specific context; never a caption shared by every board. */
  subtitle?: string;
}) {
  const metrics = () => heroMetrics(props.target);
  return (
    <View
      testID="ranking-hero"
      class="shrink-0 overflow-hidden"
      style={{
        position: 'relative',
        minHeight: metrics().minHeight,
        borderRadius: metrics().radius,
        backgroundImage: `linear-gradient(108deg, ${token('muted')} 0%, ${token('card')} 55%, ${token('background')} 100%)`,
      }}
    >
      <View
        class="flex-1 justify-center"
        style={{
          minHeight: metrics().minHeight,
          padding: metrics().padding,
          paddingRight: metrics().artWidth + metrics().padding,
          gap: metrics().copyGap,
        }}
      >
        {/* The ranking name is the page's one level-1 heading on every surface. */}
        <UiText role="page">{props.title}</UiText>
        {/* The ranking name is the band's whole message; a caption repeated under every board
            said nothing about the one on screen. */}
        <If when={props.subtitle}>
          <UiText role="meta" tone="muted" lines={2}>
            {props.subtitle}
          </UiText>
        </If>
      </View>
      <If when={props.cover}>
        <View
          accessibilityElementsHidden
          style={{
            position: 'absolute',
            right: metrics().artRight,
            top: 0,
            bottom: 0,
            width: metrics().artWidth,
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}
        >
          <View
            style={{
              width: metrics().coverWidth,
              height: metrics().coverHeight,
              rotate: '3deg',
              borderRadius: metrics().coverRadius,
              overflow: 'hidden',
            }}
          >
            <Cover
              src={props.cover}
              title={props.coverTitle ?? props.title}
              height={metrics().coverHeight}
              class="w-full"
            />
          </View>
        </View>
      </If>
    </View>
  );
}

/** First-paint shape of the hero; static skeleton without entrance motion. */
export function RankingsHeroSkeleton(props: { target: ProductTarget }) {
  const metrics = () => heroMetrics(props.target);
  return (
    <SkeletonRegion
      label="正在加载榜单"
      testID="ranking-hero-pending"
      class="shrink-0 overflow-hidden"
      style={{
        position: 'relative',
        minHeight: metrics().minHeight,
        borderRadius: metrics().radius,
        backgroundImage: `linear-gradient(108deg, ${token('muted')} 0%, ${token('card')} 55%, ${token('background')} 100%)`,
      }}
    >
      <View style={{ flex: 1, position: 'relative' }}>
        <View
          class="flex-1 justify-center"
          style={{
            padding: metrics().padding,
            paddingRight: metrics().artWidth + metrics().padding,
            gap: metrics().copyGap,
          }}
        >
          <Skeleton
            style={{
              width: props.target === 'tv' ? 210 : 280,
              height: props.target === 'tv' ? 36 : 44,
            }}
          />
          {/* No second bar: the real hero draws one heading line, so a caption placeholder would
              make the title jump vertically when the board arrives. */}
        </View>
        <View
          style={{
            position: 'absolute',
            right: metrics().artRight,
            top: 0,
            bottom: 0,
            width: metrics().artWidth,
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}
        >
          <Skeleton style={{ width: metrics().coverWidth, height: metrics().coverHeight }} />
        </View>
      </View>
    </SkeletonRegion>
  );
}
