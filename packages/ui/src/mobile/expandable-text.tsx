import { Button } from 'nsh-ui';
import { signal, Text, type TextStyle, token, View } from 'nsh';
import { t } from 'nsh/i18n';
import { space } from '../foundation';
import { textLineHeight, textSize, textWeight } from '../typography';
import { mobileActionStyle } from './control-metrics';

/** Text stays with the caller; an optional expanded value makes disclosure controlled. */
export interface ExpandableTextProps {
  text: string;
  collapsedLines?: number;
  tone?: 'muted';
  expanded?: boolean;
  expandLabel?: string;
  collapseLabel?: string;
  /** Optional presentation within the mobile synopsis. */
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
          class={props.actionClass}
          style={mobileActionStyle()}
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
