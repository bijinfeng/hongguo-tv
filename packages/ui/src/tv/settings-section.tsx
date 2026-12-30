import { type JSX, token, View } from 'nsh';
import { ItemGroup } from 'nsh-ui';
import { space } from '../foundation';
import { UiText } from '../display';
import { SettingsPanels, SettingsSectionHeadings } from '../settings-section';
import { tvSpace } from './foundation';

/** A settings section owns its title and the rhythm between the rows below it. */
export interface SettingsSectionProps {
  title: string;
  /** `divided` rows share hairlines; `card` rows stand apart. */
  variant?: 'divided' | 'card';
  children?: JSX.Element;
  testID?: string;
}

/** Owns the vertical rhythm between sibling settings sections. */
export function SettingsSectionStack(props: { children?: JSX.Element; testID?: string }) {
  return (
    <View testID={props.testID} style={{ gap: tvSpace('section') }}>
      {props.children}
    </View>
  );
}

/** @description Groups setting rows under one heading without prescribing row content. */
export function SettingsSection(props: SettingsSectionProps) {
  const panel = SettingsPanels();
  const headings = SettingsSectionHeadings();
  const divided = () => props.variant !== 'card';
  return (
    <View
      testID={props.testID}
      style={{ gap: tvSpace('heading') }}
    >
      <If when={headings}>
        <UiText role='section'>{props.title}</UiText>
      </If>
      <ItemGroup
        class={panel ? 'rounded-xl' : undefined}
        style={{
          backgroundColor: panel ? token('surface-subtle') : undefined,
          gap: divided() ? space('none') : space('xs'),
          paddingHorizontal: panel ? 0 : undefined,
          paddingVertical: panel ? space('xxs') : undefined,
        }}
      >
        {props.children}
      </ItemGroup>
    </View>
  );
}
