import { tvFocusClass } from './foundation';
import { SourceFocus } from '../source-focus';
import { Button } from 'nsh-ui';

import { cleanup, effect, signal, Text, type TextStyle, token, View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { controlMetrics, focusRingClass, radius, space } from '../foundation';
import { UiText } from '../display';
import { textLineHeight, textSize, textWeight } from '../typography';

/** Text stays with the caller; an optional expanded value makes disclosure controlled. */
export interface ExpandableTextProps {
  text: string;
  collapsedLines?: number;
  tone?: 'muted';
  expanded?: boolean;
  expandLabel?: string;
  collapseLabel?: string;
  /** Target-tuned look of the disclosure control; behaviour and measurement stay shared. */
  actionClass?: string;
  actionStyle?: TextStyle;
  onExpandedChange?: (event: { expanded: boolean }) => void;
  testID?: string;
}

/** Expands long copy in place; native line measurement leaves short copy without a trigger. */
export function ExpandableText(props: ExpandableTextProps) {
  const expanded = signal(false);
  const overflowing = signal(false);
  const isExpanded = () => props.expanded ?? expanded();
  const lines = () => Math.max(1, props.collapsedLines ?? 2);
  const font = () => ({
    fontSize: textSize('body'),
    lineHeight: textLineHeight('body'),
    fontWeight: textWeight('body'),
    color: token(props.tone === 'muted' ? 'muted-foreground' : 'foreground'),
  });
  const toggle = () => {
    const next = !isExpanded();
    if (props.expanded === undefined) expanded.set(next);
    props.onExpandedChange?.({ expanded: next });
  };
  return (
    <View testID={props.testID} class='relative items-start' style={{ gap: space('xs') }}>
      <Text
        accessibilityElementsHidden
        onTextLayout={({ lines: measured }) => overflowing.set(measured.length > lines())}
        style={{
          ...font(),
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          opacity: 0,
          pointerEvents: 'none',
        }}
      >
        {props.text}
      </Text>
      <View selectable class='self-stretch'>
        <Text
          style={{
            ...font(),
            numberOfLines: isExpanded() ? 0 : lines(),
            selectionColor: token('accent'),
          }}
          class='self-stretch'
        >
          {props.text}
        </Text>
      </View>
      <If when={overflowing()}>
        <Button
          class={`${tvFocusClass('back')} ${props.actionClass ?? ''}`}
          labelStyle={props.actionStyle}
          expandable
          expanded={isExpanded()}
          onPress={toggle}
          variant='ghost'
          testID={props.testID ? `${props.testID}-toggle` : undefined}
          accessibilityLabel={isExpanded()
            ? (props.collapseLabel ?? t('ui.synopsis.collapse'))
            : (props.expandLabel ?? t('ui.synopsis.expand'))}
        >
          {isExpanded()
            ? (props.collapseLabel ?? t('ui.synopsis.collapse'))
            : (props.expandLabel ?? t('ui.synopsis.expand'))}
        </Button>
      </If>
    </View>
  );
}

/** Stable identity is independent of labels and their order. */
export interface RemovableChip {
  id: string;
  label: string;
}

/** Values remain controlled; callbacks report removal intent and never mutate the array. */
export interface RemovableChipGroupProps {
  label: string;
  values: RemovableChip[];
  onRemove: (event: { id: string }) => void;
  onClear?: () => void;
  clearLabel?: string;
  emptyLabel?: string;
  emptyAction?: { label: string; onPress: () => void };
  testID?: string;
}

/** Removes conditions with next/previous/empty focus handoff, shared by keyboard and remote input. */
export function RemovableChipGroup(props: RemovableChipGroupProps) {
  const refs = new Map<string, ViewRef>();
  let emptyRef: ViewRef | undefined;
  let groupRef: ViewRef | undefined;
  let focusedIndex = 0;
  let clearing = false;
  let frame: number | undefined;
  let focusEpoch = 0;
  let disposed = false;
  cleanup(() => {
    disposed = true;
    if (frame !== undefined) cancelAnimationFrame(frame);
  });
  const handoff = (focus: () => void) => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    const epoch = focusEpoch;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (!disposed && epoch === focusEpoch) focus();
    });
  };
  const focusAfterRemoval = (id: string) => {
    const index = focusedIndex;
    handoff(() => {
      if (props.values.some((value) => value.id === id)) return;
      const values = props.values.filter((value) => value.id !== id);
      const next = values[Math.min(index, values.length - 1)];
      if (next) refs.get(next.id)?.focus();
      else (emptyRef ?? groupRef)?.focus();
    });
  };
  effect(() => {
    const values = props.values;
    for (const id of refs.keys()) if (!values.some((value) => value.id === id)) refs.delete(id);
    if (clearing && !values.length) {
      clearing = false;
      handoff(() => (emptyRef ?? groupRef)?.focus());
    }
  });
  return (
    <View testID={props.testID} style={{ gap: space('md') }}>
      <View
        ref={(ref) => (groupRef = ref)}
        role='group'
        accessibilityLabel={props.label}
        focusable={!props.values.length && !props.emptyAction}
        style={{ gap: space('sm'), minHeight: controlMetrics().height, borderRadius: radius('xl') }}
        class={`flex-row flex-wrap items-center ${focusRingClass()}`}
      >
        <Each of={props.values} key={(value) => value.id}>
          {(value) => (
            <SourceFocus
              onRemoved={() => (() => focusAfterRemoval(value().id))?.()}
              render={(source) => (
                <Button
                  class={tvFocusClass('chip')}
                  variant='outline'
                  onPress={() => {
                    const id = value().id;
                    focusedIndex = props.values.findIndex((entry) => entry.id === id);
                    props.onRemove({ id });
                    focusAfterRemoval(id);
                  }}
                  ref={(ref) => refs.set(value().id, ref)}
                  testID={props.testID ? `${props.testID}-${value().id}` : undefined}
                  accessibilityLabel={t('ui.filter.removeChip', { label: value().label })}
                  onFocus={() => {
                    source.onFocus();
                    (() => {
                      focusEpoch += 1;
                      focusedIndex = props.values.findIndex((entry) => entry.id === value().id);
                    })?.();
                  }}
                  onBlur={() => {
                    source.onBlur();
                    (() => {
                      if (props.values.some((entry) => entry.id === value().id)) focusEpoch += 1;
                    })?.();
                  }}
                  icon='x'
                >
                  {value().label ?? t('ui.filter.removeChip', { label: value().label })}
                </Button>
              )}
            />
          )}
        </Each>
        <If when={!props.values.length}>
          <UiText>{props.emptyLabel ?? t('ui.filter.empty')}</UiText>
        </If>
      </View>
      <View class='flex-row flex-wrap items-center' style={{ gap: space('md') }}>
        <If when={props.onClear}>
          <Button
            class={tvFocusClass()}
            variant='ghost'
            disabled={!props.values.length}
            onBlur={() => {
              clearing = false;
            }}
            onPress={() => {
              clearing = true;
              props.onClear?.();
            }}
            accessibilityLabel={props.clearLabel ?? t('ui.filter.clear')}
          >
            {props.clearLabel ?? t('ui.filter.clear')}
          </Button>
        </If>
        <If when={props.emptyAction}>
          <Button
            class={tvFocusClass()}
            variant='ghost'
            ref={(ref) => (emptyRef = ref)}
            onFocus={() => {
              focusEpoch += 1;
            }}
            onPress={() => props.emptyAction?.onPress()}
            testID={props.testID ? `${props.testID}-empty-action` : undefined}
            accessibilityLabel={props.emptyAction!.label}
          >
            {props.emptyAction!.label}
          </Button>
        </If>
      </View>
    </View>
  );
}
