import { Image, type ImageAsset, Text, token, View } from 'nsh';
import { space } from './foundation';
import { textWeight } from './typography';

/**
 * The mark is a bitmap; the wordmark keeps the platform's natural line box instead of a fixed
 * pixel height, so each platform handles its own vertical centering.
 */
const MARK_SIZE = 28;
const MARK_SIZE_COMPACT = 24;
const WORDMARK_SIZE = 26;
const WORDMARK_SIZE_COMPACT = 20;

/** The caller supplies the approved brand bitmap; its accessible name stays stable. */
export function Logo(
  props: { mark: ImageAsset; class?: string; size?: 'default' | 'compact'; testID?: string },
) {
  const compact = () => props.size === 'compact';
  return (
    <View
      accessibilityLabel='红果短剧'
      class={`flex-row items-center ${props.class ?? ''}`}
      style={{ gap: space('xs') }}
    >
      <Image
        testID={props.testID}
        src={props.mark}
        style={{
          width: compact() ? MARK_SIZE_COMPACT : MARK_SIZE,
          height: compact() ? MARK_SIZE_COMPACT : MARK_SIZE,
        }}
      />
      <Text
        style={{
          fontSize: compact() ? WORDMARK_SIZE_COMPACT : WORDMARK_SIZE,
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
