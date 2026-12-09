import { Icon } from 'nsh-icon';
import {
  CardControl,
  Button,
  CardControls,
  Cover,
  SkeletonRegion,
  UiText,
  controlMetrics,
  radius,
  space,
  textLineHeight,
  tvFocusClass,
} from '@hongguo/ui';
import { Skeleton } from '@hongguo/ui';
import { ArrowUpRight, Play } from 'nsh-icon-lucide';
import { View, windowSize, fontScale, type ViewRef } from 'nsh';

import type { Drama } from '@hongguo/core-client';
import type { Store } from '../../store';

/** The copy determines the height above this floor when titles or system text grow. */
function desktopHero() {
  const wide = windowSize().width >= 1200;
  return { minHeight: wide ? 272 : 252, inset: space(wide ? '2xl' : 'xl') };
}

// Keep copy outside the image on hosts that do not render the art mask.
const desktopCopyWidth = '53%' as const;
const desktopArtClass = 'absolute inset-y-0 right-0 w-[47%]';
const desktopArtMask = 'linear-gradient(to right, transparent, black 32%)';

const tvCoverWidth = 96;
const tvCoverHeight = 128;
const tvHeroStyle = () => ({
  padding: space('md'),
  gap: space('lg'),
  minHeight: tvCoverHeight + space('md') * 2,
});
const showTvCover = () => fontScale() < 1.25;

function DesktopArt(props: { drama: Drama }) {
  return (
    <View
      testID="home-hero-art"
      accessibilityElementsHidden
      class={desktopArtClass}
      style={{
        pointerEvents: 'none',
        maskImage: desktopArtMask,
      }}
    >
      <Cover
        src={props.drama.cover_fallback || props.drama.cover}
        title={props.drama.title}
        variant="feature"
        class="w-full h-full"
      />
    </View>
  );
}

/**
 * Pending hero: the card, copy column and art panel keep the loaded geometry, so the
 * featured drama lands without a reflow. Same announcement as the grid region.
 */
function HeroSkeleton(props: { tv: boolean }) {
  const size = () => desktopHero();
  return (
    <SkeletonRegion
      label="正在加载精选内容"
      testID="home-hero-pending"
      class={props.tv ? 'bg-muted/50' : 'overflow-hidden bg-discovery-art flex-row'}
      style={{
        borderRadius: radius('xl'),
        ...(props.tv ? tvHeroStyle() : { minHeight: size().minHeight }),
        flexDirection: 'row',
        alignItems: props.tv ? 'center' : 'stretch',
        justifyContent: props.tv ? 'center' : undefined,
      }}
    >
      <View
        class="justify-center"
        style={
          props.tv
            ? { flex: 1, minWidth: 0 }
            : {
                width: desktopCopyWidth,
                paddingTop: space('lg'),
                paddingBottom: space('lg'),
                paddingLeft: size().inset,
                gap: space('sm'),
              }
        }
      >
        <If
          when={!props.tv}
          else={
            <View style={{ gap: space('sm') }}>
              <Skeleton style={{ width: '62%', height: textLineHeight('display') * fontScale() }} />
              <Skeleton style={{ width: 108, height: textLineHeight('meta') * fontScale() }} />
              <View class="flex-row" style={{ gap: space('sm') }}>
                <Skeleton style={{ width: 132, height: controlMetrics('lg').height }} />
                <Skeleton style={{ width: 104, height: controlMetrics('lg').height }} />
              </View>
            </View>
          }
        >
          <Skeleton style={{ width: '62%', height: textLineHeight('display') * fontScale() }} />
          <Skeleton style={{ width: 108, height: textLineHeight('meta') * fontScale() }} />
          <Skeleton style={{ width: '82%', height: textLineHeight('meta') * fontScale() * 2 }} />
          <View class="flex-row" style={{ gap: space('sm') }}>
            <Skeleton style={{ width: 155, height: controlMetrics('lg').height }} />
            <Skeleton style={{ width: 112, height: controlMetrics('lg').height }} />
          </View>
        </If>
      </View>
      <If when={props.tv && showTvCover()}>
        <Skeleton class="shrink-0" style={{ width: tvCoverWidth, height: tvCoverHeight }} />
      </If>
      <If when={!props.tv}>
        <View
          accessibilityElementsHidden
          class={desktopArtClass}
          style={{ maskImage: desktopArtMask }}
        >
          <Skeleton class="w-full h-full" style={{ opacity: 0.35 }} />
        </View>
      </If>
    </SkeletonRegion>
  );
}

/** Featured drama from the home catalog: draft copy/art pair with the resume-aware primary action. */
export function HomeHero(props: { store: Store }) {
  let watchRef: ViewRef | undefined;
  let detailRef: ViewRef | undefined;
  const tv = () => props.store.target === 'tv';
  const catalog = props.store.homeCatalog;
  const items = () => catalog.data()?.items ?? [];
  const featured = () => items()[0];
  /** No data yet and no failure: the only state that owns a hero skeleton. */
  const unresolved = () => catalog.data() === undefined && !catalog.error();
  const resume = () => {
    const drama = featured();
    return drama ? props.store.resume(drama) : undefined;
  };
  const watchLabel = () => {
    const entry = resume();
    return entry?.episode ? `继续第 ${entry.episode} 集` : '立即观看';
  };
  const meta = () => {
    const drama = featured();
    if (!drama) return '红果精选';
    const kind = drama.tags?.slice(0, 2).join(' · ');
    const count = drama.episode_count ? `全 ${drama.episode_count} 集` : '';
    return [kind, count].filter(Boolean).join(' · ');
  };
  // The intro is body copy, not fine print: the shared meta role sets its size on both hosts.
  const introWidth = () => 440;
  const copyStyle = () => {
    return tv()
      ? { flex: 1 }
      : {
          width: desktopCopyWidth,
          paddingTop: space('lg'),
          paddingBottom: space('lg'),
          paddingLeft: desktopHero().inset,
          paddingRight: space('md'),
        };
  };
  return (
    <If
      when={featured()}
      else={
        <If when={unresolved()}>
          <HeroSkeleton tv={tv()} />
        </If>
      }
    >
      {(drama) => (
        <View
          class={tv() ? 'bg-muted/50' : 'overflow-hidden bg-discovery-art'}
          style={{
            borderRadius: radius('xl'),
            position: 'relative',
            flexDirection: 'row',
            alignItems: tv() ? 'center' : 'stretch',
            ...(tv() ? tvHeroStyle() : { minHeight: desktopHero().minHeight }),
          }}
        >
          <View
            class="min-w-0 justify-center"
            style={{ ...copyStyle(), position: 'relative', zIndex: 1 }}
          >
            <View style={{ marginBottom: space('xs') }}>
              {/* The TV draft marks this title h1; the desktop page keeps its greeting heading. */}
              <UiText
                role="display"
                weight={tv() ? undefined : 'strong'}
                lines={2}
                accessibilityLevel={tv() ? 1 : undefined}
              >
                {drama().title}
              </UiText>
            </View>
            <If when={meta()}>
              <View style={{ marginBottom: tv() ? space('xs') : space('sm') }}>
                <UiText role="meta">{meta()}</UiText>
              </View>
            </If>
            {/* Keep the TV recommendation compact so its actions stay in the first viewport. */}
            <If when={!tv() && drama().intro}>
              <View style={{ marginBottom: space('md'), maxWidth: introWidth() }}>
                <UiText role="meta" tone="muted" lines={2}>
                  {drama().intro}
                </UiText>
              </View>
            </If>
            <CardControls
              label="精选"
              onNavigate={props.store.noteFocusIntent}
              gap={space('sm')}
              class="flex-wrap"
            >
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant="default"
                    size="lg"
                    class={tv() ? tvFocusClass() : undefined}
                    // Play is a custom Lucide child, so the built-in icon slot cannot apply its inset.
                    style={
                      tv()
                        ? undefined
                        : { paddingHorizontal: controlMetrics('lg').iconPaddingHorizontal }
                    }

                    testID="home-hero-watch"
                    onPress={() => props.store.watch(drama(), () => watchRef?.focus())}
                    accessibilityLabel={watchLabel()}
                    ref={(controlNode) => {
                      control.ref(controlNode);
                      watchRef = controlNode;
                    }}
                    onFocus={() => {
                      control.onFocus();
                    }}
                    onBlur={() => {
                      control.onBlur();
                    }}
                  >
                    <Icon icon={Play} size={controlMetrics('lg').iconSize} />
                    {watchLabel()}
                  </Button>
                )}
              />
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant="ghost"
                    size="lg"
                    class={tv() ? tvFocusClass() : undefined}
                    style={
                      tv()
                        ? undefined
                        : { paddingHorizontal: controlMetrics('lg').iconPaddingHorizontal }
                    }

                    testID="home-hero-detail"
                    onPress={() => props.store.open(drama(), () => detailRef?.focus())}
                    accessibilityLabel="查看详情"
                    ref={(controlNode) => {
                      control.ref(controlNode);
                      detailRef = controlNode;
                    }}
                    onFocus={() => {
                      control.onFocus();
                    }}
                    onBlur={() => {
                      control.onBlur();
                    }}
                  >
                    <Icon icon={ArrowUpRight} size={controlMetrics('lg').iconSize} />
                    {'查看详情'}
                  </Button>
                )}
              />
            </CardControls>
          </View>
          <If when={tv()} else={<DesktopArt drama={drama()} />}>
            <If when={showTvCover()}>
              <View accessibilityElementsHidden class="shrink-0" style={{ width: tvCoverWidth }}>
                <Cover
                  src={drama().cover_fallback || drama().cover}
                  title={drama().title}
                  height={tvCoverHeight}
                  variant="compact-poster"
                />
              </View>
            </If>
          </If>
        </View>
      )}
    </If>
  );
}
