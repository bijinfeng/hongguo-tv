import { Icon } from 'nsh-icon';
import {
  createMotion,
  type JSX,
  Overlay,
  reduceMotion,
  Scroll,
  Text,
  View,
  type ViewRef,
} from 'nsh';
import { t } from 'nsh/i18n';
import { Button } from 'nsh-longbridge';
import { CardControls, useCardControl } from './card-controls';

import { border, controlMetrics, focusClass, focusTextClass, radius, space } from './foundation';
import { motionTokens } from './motion';

/** Enough rows to scan before the list itself scrolls. */
const SUGGESTION_MAX_HEIGHT = 360;

/** Anchored, nonmodal: editing remains in the input until the user moves to a row. */
export function SearchPicker(props: {
  anchor?: ViewRef;
  width: number;
  onDismiss: () => void;
  onCancel: () => void;
  onNavigate: () => void;
  onInput: () => void;
  children?: JSX.Element;
}) {
  const motion = createMotion({
    enter: {
      keyframes: { opacity: [0, 1] },
      duration: reduceMotion() ? 0 : motionTokens.fast,
      easing: 'easeOut',
    },
  });
  return (
    <Overlay
      anchor={props.anchor}
      placement='bottom'
      align='start'
      offset={8}
      margin={12}
      onPressOutside={props.onDismiss}
      onCancel={props.onCancel}
    >
      <View
        testID='search-suggestions'
        style={{
          ...motion.style,
          width: props.width,
          maxHeight: SUGGESTION_MAX_HEIGHT,
          padding: space('xxs'),
          borderRadius: radius('xl'),
          borderWidth: border,
        }}
        class='border-border bg-card'
      >
        <Scroll
          testID='focus-surface-search-suggestions'
          class='shrink'
          contentStyle={{ width: '100%' }}
        >
          <CardControls
            label={t('ui.search.suggestionsGroup')}
            onNavigate={props.onNavigate}
            vertical
            gap={space('xxs')}
            onPreviousFromFirst={props.onInput}
          >
            {props.children}
          </CardControls>
        </Scroll>
      </View>
    </Overlay>
  );
}
export function SearchSuggestionRow(props: {
  label: string;
  meta?: string;
  icon: string;
  testID: string;
  rowRef: (ref: ViewRef) => void;
  onFocus: () => void;
  onBlur: () => void;
  onPress: () => void;
}) {
  const member = useCardControl(() => true);
  return (
    <Button
      variant='ghost'
      ref={(ref) => {
        if (member) member.ref = ref;
        props.rowRef(ref);
      }}
      testID={props.testID}
      accessibilityLabel={props.label}
      style={{ paddingHorizontal: space('sm') }}
      onFocus={() => {
        member?.focus();
        props.onFocus();
      }}
      onBlur={() => {
        member?.blur();
        props.onBlur();
      }}
      onPress={props.onPress}
      class={`w-full ${focusClass('row')}`}
    >
      <Icon icon={props.icon} size={controlMetrics().iconSize} />
      <View class='flex-1 min-w-0 flex-row items-center' style={{ gap: space('xs') }}>
        <Text class='flex-1' style={{ numberOfLines: 1 }}>
          {props.label}
        </Text>
        <If when={props.meta}>
          <Text
            class={`text-xs text-muted-foreground ${focusTextClass()}`}
            style={{ numberOfLines: 1 }}
          >
            {props.meta}
          </Text>
        </If>
      </View>
    </Button>
  );
}
