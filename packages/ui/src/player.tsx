import { context, Image, type JSX, linkedSignal, Text, token, View } from 'nsh';
import { t } from 'nsh/i18n';
import { radius, space } from './foundation';
import { textLineHeight, textSize, textWeight } from './typography';

/** Controlled visibility value shared by cinema controls, never a product identity. */
export const CinemaEnabled = context<() => boolean>(() => true);
const EPISODE_SETTING_LABEL_WIDTH = 80;

export function CinemaText(props: {
  children?: JSX.Element;
  variant?: 'title' | 'stage' | 'stage-info' | 'tag' | 'time' | 'preview';
  appearance?: 'cinema' | 'page';
  /** Centered copy for a stage-level state sitting on the picture, such as a playback failure. */
  align?: 'start' | 'center' | 'end';
  testID?: string;
  lines?: number;
  headingLevel?: number;
}) {
  /** The type role each cinema context reads at, so the size and its line height stay paired. */
  const role = () =>
    props.variant === 'stage'
      ? 'page'
      : props.variant === 'stage-info'
      ? 'body'
      : props.variant === 'tag'
      ? 'caption'
      : props.variant === 'title'
      ? 'title'
      : props.variant === 'preview'
      ? 'body'
      : 'meta';
  const roleSize = () => textSize(role());
  return (
    <Text
      testID={props.testID}
      role={props.variant === 'stage' || props.headingLevel ? 'header' : undefined}
      accessibilityLevel={props.headingLevel ?? (props.variant === 'stage' ? 1 : undefined)}
      class={props.variant === 'title' ? 'line-clamp-2' : ''}
      style={{
        fontSize: roleSize(),
        lineHeight: textLineHeight(role()),
        numberOfLines: props.lines,
        textAlign: props.align,
        fontWeight: props.variant === 'stage' || props.variant === 'title'
          ? textWeight('section')
          : props.variant === 'stage-info'
          ? textWeight('display')
          : textWeight('meta'),
        color: props.appearance === 'page'
          ? token(props.variant === 'time' ? 'muted-foreground' : 'foreground')
          : token(
            props.variant === 'time' || props.variant === 'tag'
              ? 'cinema-muted'
              : 'cinema-foreground',
          ),
      }}
    >
      {props.children}
    </Text>
  );
}

export function CinemaSettingRow(props: {
  label: string;
  children?: JSX.Element;
  cinema?: boolean;
}) {
  const cinema = () => props.cinema !== false;
  return (
    <View class='flex-row items-center' style={{ gap: space('md') }}>
      <View style={{ minWidth: EPISODE_SETTING_LABEL_WIDTH }}>
        <If
          when={cinema()}
          else={
            <Text
              style={{
                fontSize: textSize('body'),
                lineHeight: textLineHeight('body'),
                color: token('foreground'),
              }}
            >
              {props.label}
            </Text>
          }
        >
          <CinemaText variant='preview'>{props.label}</CinemaText>
        </If>
      </View>
      <View class='flex-1'>{props.children}</View>
    </View>
  );
}

/** The page scrolls the rail with the picture, so its height follows the visible episodes. */
export function EpisodeRail(props: {
  children?: JSX.Element;
  width: number;
  /** A bounded desktop panel; compact footers leave the height to their content. */
  height?: number;
  inline?: boolean;
  cinema?: boolean;
  /** Shared edge when the rail is joined to the picture inside one surface. */
  joined?: 'left' | 'top';
}) {
  const cinema = () => props.cinema !== false;
  return (
    <View
      testID='player-episode-rail'
      class={props.inline
        ? 'shrink-0'
        : `shrink-0 overflow-hidden ${cinema() ? 'bg-cinema-control' : 'bg-card'} ${
          props.joined === 'left'
            ? 'border-l'
            : props.joined === 'top'
            ? 'border-t'
            : !cinema()
            ? 'border border-border'
            : ''
        }`}
      style={{
        width: props.width,
        ...(props.height ? { height: props.height } : {}),
        ...(props.inline
          ? { borderRadius: 0 }
          : props.joined === 'left'
          ? {
            borderLeftColor: cinema() ? token('cinema-active') : token('border'),
            borderTopRightRadius: radius('xl'),
            borderBottomRightRadius: radius('xl'),
          }
          : props.joined === 'top'
          ? {
            borderTopColor: cinema() ? token('cinema-active') : token('border'),
            borderBottomLeftRadius: radius('xl'),
            borderBottomRightRadius: radius('xl'),
          }
          : { borderRadius: radius('xl') }),
      }}
    >
      {props.children}
    </View>
  );
}

/**
 * The picture's resting composition. The poster fills its portrait frame, which fits the stage's
 * height. The side space takes a blurred, dimmed copy of the same poster rather than a second
 * image or a bare black field. Without a poster (or after it fails) the stage keeps only the dark
 * surface: a placeholder picture would be a claim the service did not make.
 */
export function CinemaStage(props: {
  image?: string;
  imageTitle: string;
  /** Show the readable poster while the video is preparing. */
  posterVisible?: boolean;
  /** Height of the picture area; the stage owns no aspect of its own. */
  height: number;
  /** Outer corners that follow the surrounding frame; joined edges stay square. */
  corners?: 'all' | 'left' | 'top' | 'none';
  children?: JSX.Element;
}) {
  const failed = linkedSignal(() => {
    void props.image;
    return false;
  });
  const showImage = () => !!props.image && !failed();
  return (
    <View
      class='relative overflow-hidden bg-cinema justify-center items-center'
      style={{
        height: props.height,
        ...(props.corners === 'none'
          ? { borderRadius: 0 }
          : props.corners === 'left'
          ? { borderTopLeftRadius: radius('xl'), borderBottomLeftRadius: radius('xl') }
          : props.corners === 'top'
          ? { borderTopLeftRadius: radius('xl'), borderTopRightRadius: radius('xl') }
          : { borderRadius: radius('xl') }),
      }}
    >
      <If when={showImage()}>
        <View
          accessibilityElementsHidden
          class='absolute inset-0'
          style={{
            opacity: 0.62,
            filter: 'blur(46px) saturate(1.2) brightness(0.42)',
            scale: 1.25,
          }}
        >
          <Image
            src={props.image!}
            onError={() => failed.set(true)}
            class='w-full h-full'
            style={{ objectFit: 'cover' }}
          />
        </View>
        <If when={props.posterVisible !== false}>
          <View
            class='h-full max-w-full overflow-hidden'
            style={{ aspectRatio: '2/3', borderRadius: radius('sm') }}
          >
            <Image
              src={props.image!}
              onError={() => failed.set(true)}
              accessibilityLabel={t('ui.player.stageCover', { title: props.imageTitle })}
              class='w-full h-full'
              style={{ objectFit: 'cover' }}
            />
          </View>
        </If>
      </If>
      <View
        accessibilityElementsHidden
        class='absolute inset-0'
        style={{
          backgroundImage:
            `radial-gradient(ellipse at 50% 45%, transparent 40%, color-mix(in srgb, ${
              token('cinema')
            } 45%, transparent))`,
        }}
      />
      {props.children}
    </View>
  );
}
