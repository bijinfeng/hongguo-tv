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
} from '@hongguo/ui';
import { Skeleton } from '@hongguo/ui';
import { ArrowUpRight, Play } from 'nsh-icon-lucide';
import { Image, Text, View, token, windowSize, fontScale } from 'nsh';

import type { Drama } from '@hongguo/core-client';
import type { Store } from '../../store';

/** Keep the featured posters legible without pushing the continue-watching shelf out of view. */
function desktopHero() {
  const width = windowSize().width;
  if (width >= 1600)
    return { minHeight: 336, poster: 205, back: 178, shift: -126, padLeft: space('2xl') };
  if (width <= 1190)
    return { minHeight: 256, poster: 145, back: 124, shift: -80, padLeft: space('lg') };
  return { minHeight: 288, poster: 170, back: 143, shift: -109, padLeft: space('xl') };
}

/** Draft hero word: `clamp(110px, 14vw, 215px)` on desktop, 330 units on TV. */
const desktopWordSize = () => Math.min(215, Math.max(110, windowSize().width * 0.14));

function Poster(props: {
  drama?: Drama;
  width: number;
  shift: number;
  offsetY: number;
  rotate: string;
  opacity?: number;
  shadow?: string;
}) {
  const source = () => props.drama?.cover_fallback || props.drama?.cover;
  if (!source()) return null;
  return (
    <Image
      src={source()}
      class="object-cover"
      style={{
        position: 'absolute',
        left: '50%',
        top: '50%',
        width: props.width,
        height: props.width * 1.5,
        marginLeft: -props.width / 2 + props.shift,
        marginTop: -(props.width * 1.5) / 2 + props.offsetY,
        borderRadius: radius('sm'),
        opacity: props.opacity,
        rotate: props.rotate,
        boxShadow: props.shadow,
      }}
    />
  );
}

/**
 * Hero art as the draft composes it: stacked posters over a scored column word,
 * with the panel fading out of the card surface on the left.
 */
function DesktopArt(props: { drama: Drama; second?: Drama }) {
  const word = () => Array.from(props.drama.title)[0] ?? '';
  const size = () => desktopHero();
  return (
    <View
      accessibilityElementsHidden
      style={{
        flex: 7,
        position: 'relative',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundImage: `linear-gradient(90deg, ${token('card')}, transparent 55%), radial-gradient(ellipse at 65% 75%, ${token('accent')}, transparent 65%), linear-gradient(140deg, ${token('muted')}, ${token('background')})`,
      }}
    >
      <Text
        style={{
          position: 'absolute',
          right: '9%',
          top: 0,
          fontSize: desktopWordSize(),
          lineHeight: desktopWordSize() * 1.4,
          letterSpacing: desktopWordSize() * 0.1,
          fontWeight: 'normal',
          color: `color-mix(in srgb, ${token('foreground')} 7%, transparent)`,
        }}
      >
        {word()}
      </Text>
      <Poster
        drama={props.second}
        width={size().back}
        shift={size().shift}
        offsetY={5}
        rotate="-10deg"
        opacity={0.8}
      />
      <Poster
        drama={props.drama}
        width={size().poster}
        shift={12}
        offsetY={0}
        rotate="8deg"
        shadow={`12px 18px 35px color-mix(in srgb, ${token('shadow')} 42%, transparent)`}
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
      class={props.tv ? '' : 'overflow-hidden bg-card flex-row'}
      style={{
        borderRadius: props.tv ? undefined : radius('lg'),
        minHeight: props.tv ? 128 : size().minHeight,
        marginBottom: props.tv ? 12 : 0,
        flexDirection: 'row',
        alignItems: props.tv ? 'center' : 'stretch',
        justifyContent: props.tv ? 'center' : undefined,
      }}
    >
      <View
        class="justify-center"
        style={
          props.tv
            ? { flex: 1, paddingBottom: space('xxs') }
            : {
                flex: 5,
                paddingTop: space('lg'),
                paddingBottom: space('lg'),
                paddingLeft: size().padLeft,
                gap: space('sm'),
              }
        }
      >
        <If
          when={!props.tv}
          else={
            <View style={{ gap: space('sm') }}>
              <Skeleton style={{ width: '70%', height: 39 * fontScale() }} />
              <Skeleton style={{ width: 100, height: 18 * fontScale() }} />
              <View class="flex-row" style={{ gap: space('sm') }}>
                <Skeleton style={{ width: 132, height: 40 * fontScale() }} />
                <Skeleton style={{ width: 104, height: 36 * fontScale() }} />
              </View>
            </View>
          }
        >
          <Skeleton style={{ width: 108, height: 12 }} />
          <Skeleton style={{ width: '62%', height: 44 }} />
          <Skeleton style={{ width: '82%', height: 12 }} />
          <View class="flex-row" style={{ gap: space('sm') }}>
            <Skeleton style={{ width: 140, height: controlMetrics().height }} />
            <Skeleton style={{ width: 104, height: controlMetrics().height }} />
          </View>
        </If>
      </View>
      <If when={props.tv && fontScale() < 1.25}>
        <Skeleton style={{ width: 84, height: 112 }} />
      </If>
      <If when={!props.tv}>
        {/* The loaded hero's art panel fades out of the card on its leading edge, so the skeleton
            follows the same ramp instead of butting a grey block against the white copy column: the
            card's own surface holds the copy, and the art panel deepens toward its trailing edge. */}
        <View
          accessibilityElementsHidden
          class="items-center justify-center"
          style={{
            flex: 7,
            // Same left-to-right ramp as the loaded panel: the card surface carries the join with
            // the copy column, and the panel deepens toward the poster it will hold.
            backgroundImage: `linear-gradient(90deg, ${token('card')} 0%, ${token('skeleton-surface')} 38%, ${token('skeleton')} 100%)`,
          }}
        >
          <Skeleton style={{ width: size().poster, height: size().poster * 1.5 }} />
        </View>
      </If>
    </SkeletonRegion>
  );
}

/** Featured drama from the home catalog: draft copy/art pair with the resume-aware primary action. */
export function HomeHero(props: { store: Store }) {
  const tv = () => props.store.target === 'tv';
  const catalog = props.store.homeCatalog;
  const items = () => catalog.data()?.items ?? [];
  const featured = () => items()[0];
  const second = () => items()[1];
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
  const introWidth = () => 392;
  const copyStyle = () => {
    return tv()
      ? // The copy column takes the space its own content needs, so the cover can sit beside it
        // instead of being pushed to the far edge by a column that claims the whole row.
        { flexGrow: 0, flexShrink: 1, flexBasis: 'auto' as const, paddingBottom: space('xxs') }
      : {
          flex: 5,
          paddingTop: space('lg'),
          paddingBottom: space('lg'),
          paddingLeft: desktopHero().padLeft,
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
          // The TV draft's hero is not a card: copy floats on the page background and the art
          // bleeds past the column, so a band surface here only gave the flush copy an edge.
          class={tv() ? '' : 'overflow-hidden bg-card'}
          style={{
            borderRadius: tv() ? undefined : radius('lg'),
            position: 'relative',
            flexDirection: 'row',
            gap: tv() ? 24 : 0,
            alignItems: tv() ? 'center' : 'stretch',
            // TV's hero is a compact row, not a band with two justified ends: centring it pushed
            // the 84-wide cover to the far edge and left ~600 units of nothing between it and the
            // copy it belongs to, so the cover read as a stray thumbnail rather than this title's
            // art. It now sits beside its own title.
            justifyContent: tv() ? 'flex-start' : undefined,
            minHeight: tv() ? 128 : desktopHero().minHeight,
            marginBottom: tv() ? 12 : 0,
          }}
        >
          <View class="justify-center" style={{ ...copyStyle(), position: 'relative', zIndex: 1 }}>
            <If when={!tv()}>
              <View style={{ marginBottom: space('xs') }}>
                <UiText role="meta">{meta()}</UiText>
              </View>
            </If>
            <View style={{ marginBottom: tv() ? space('xs') : space('md') }}>
              {/* The TV draft marks this title h1; the desktop page keeps its greeting heading. */}
              <UiText role="display" lines={2} accessibilityLevel={tv() ? 1 : undefined}>
                {drama().title}
              </UiText>
            </View>
            <If when={tv() && meta()}>
              <View style={{ marginBottom: space('xs') }}>
                <UiText role="meta">{meta()}</UiText>
              </View>
            </If>
            {/* Desktop only: the TV band keeps its 128dp height for title, meta and the two
                actions, so an intro here would push the actions below the fold. */}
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
              gap={12}
              class="flex-wrap"
            >
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant="default"
                    size={tv() ? 'lg' : undefined}

                    testID="home-hero-watch"
                    onPress={() => props.store.watch(drama(), () => props.store.restoreFocus())}
                    accessibilityLabel={watchLabel()}
                    ref={(controlNode) => {
                      control.ref(controlNode);
                    }}
                    onFocus={() => {
                      control.onFocus();
                    }}
                    onBlur={() => {
                      control.onBlur();
                    }}
                  >
                    <Icon icon={Play} />
                    {watchLabel()}
                  </Button>
                )}
              />
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant="ghost"

                    testID="home-hero-detail"
                    onPress={() => props.store.open(drama(), () => props.store.restoreFocus())}
                    accessibilityLabel="查看详情"
                    ref={(controlNode) => {
                      control.ref(controlNode);
                    }}
                    onFocus={() => {
                      control.onFocus();
                    }}
                    onBlur={() => {
                      control.onBlur();
                    }}
                  >
                    <Icon icon={ArrowUpRight} />
                    {'查看详情'}
                  </Button>
                )}
              />
            </CardControls>
          </View>
          <If when={tv()} else={<DesktopArt drama={drama()} second={second()} />}>
            <If when={fontScale() < 1.25}>
              <View accessibilityElementsHidden style={{ width: 84 }}>
                <Cover
                  src={drama().cover_fallback || drama().cover}
                  title={drama().title}
                  height={112}
                  variant="compact-poster"
                  fit="contain"
                />
              </View>
            </If>
          </If>
        </View>
      )}
    </If>
  );
}
