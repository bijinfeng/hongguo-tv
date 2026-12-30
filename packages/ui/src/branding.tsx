import { Image, type ImageAsset, Text, token, View } from 'nsh';
import { space } from './foundation';
import { textWeight } from './typography';

/**
 * The mark is a bitmap; the wordmark keeps the platform's natural line box instead of a fixed
 * pixel height, so each platform handles its own vertical centering.
 */
const MARK_SIZE = 28;
const MARK_SIZE_COMPACT = 24;
const MARK_SIZE_LAUNCH = 64;
const WORDMARK_SIZE = 26;
const WORDMARK_SIZE_COMPACT = 20;
const WORDMARK_SIZE_LAUNCH = 36;

/** The caller supplies the approved brand bitmap; its accessible name stays stable. */
export function Logo(
  props: {
    mark: ImageAsset;
    class?: string;
    size?: 'default' | 'compact' | 'launch';
    testID?: string;
  },
) {
  const compact = () => props.size === 'compact';
  const launch = () => props.size === 'launch';
  const markSize = () => launch() ? MARK_SIZE_LAUNCH : compact() ? MARK_SIZE_COMPACT : MARK_SIZE;
  const wordmarkSize = () =>
    launch() ? WORDMARK_SIZE_LAUNCH : compact() ? WORDMARK_SIZE_COMPACT : WORDMARK_SIZE;
  return (
    <View
      accessibilityLabel='红果短剧'
      class={`flex-row items-center ${props.class ?? ''}`}
      style={{ gap: launch() ? space('md') : space('xs') }}
    >
      <Image
        testID={props.testID}
        src={props.mark}
        style={{ width: markSize(), height: markSize() }}
      />
      <Text
        style={{
          fontSize: wordmarkSize(),
          lineHeight: undefined,
          fontWeight: textWeight('title'),
          color: token('foreground'),
        }}
      >
        红果短剧
      </Text>
    </View>
  );
}
