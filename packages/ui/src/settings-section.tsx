import { context, type JSX, token, View } from 'nsh';
import { ItemGroup, Separator } from 'nsh-longbridge';
import { space, tvSpace, UiTarget } from './foundation';
import { UiText } from './display';

/** Selects the appearance of desktop section surfaces and their rows. */
export const SettingsPanels = context(false);

/** Whether a section draws its own heading; a tab that already names it can leave it out. */
export const SettingsSectionHeadings = context(true);

/** A square divider placed directly between settings rows. */
export function SettingsDivider(props: { testID?: string }) {
  const panel = SettingsPanels();
  return (
    <Separator
      testID={props.testID}
      style={panel
        ? {
          backgroundColor: token('divider-subtle'),
          marginHorizontal: space('md'),
        }
        : undefined}
    />
  );
}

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
  const headings = SettingsSectionHeadings();
  const target = UiTarget();
  const divided = () => props.variant !== 'card';
  return (
    <View
      testID={props.testID}
      style={{ gap: target() === 'tv' ? tvSpace('heading') : space('sm') }}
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
