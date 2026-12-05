import { View, context, type JSX } from 'nsh';
import { space } from './foundation';
import { UiText } from './display';

/** Selects the appearance of desktop section surfaces and their rows. */
export const SettingsPanels = context(false);

/** A settings section owns its title and the rhythm between the rows below it. */
export interface SettingsSectionProps {
  title: string;
  /** `divided` rows share hairlines; `card` rows stand apart. */
  variant?: 'divided' | 'card';
  children?: JSX.Element;
  testID?: string;
}

/** @description Groups setting rows under one heading without prescribing row content. */
export function SettingsSection(props: SettingsSectionProps) {
  const panel = SettingsPanels();
  const divided = () => props.variant !== 'card';
  return (
    <View testID={props.testID} style={{ gap: space('sm') }}>
      <UiText role="section">{props.title}</UiText>
      <View
        class={panel ? 'rounded-xl bg-muted/30' : undefined}
        style={{
          gap: divided() ? space('none') : space('xs'),
          paddingHorizontal: panel ? space('md') : undefined,
          paddingVertical: panel ? space('xxs') : undefined,
        }}
      >
        {props.children}
      </View>
    </View>
  );
}
