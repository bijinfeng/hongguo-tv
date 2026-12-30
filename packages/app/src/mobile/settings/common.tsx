import { type JSX, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { ChevronLeft, ChevronRight } from 'nsh-icon-lucide';
import {
  MobileCardGroup,
  MobileIconButton,
  MobileSettingRow,
  MobileText,
} from '../../../../ui/src/mobile';

/** Vertical rhythm between sibling settings groups on every mobile settings surface. */
export const SETTINGS_GROUP_GAP = 20;

/** Owns the vertical gap between sibling settings groups; group-internal rhythm stays inside. */
export function SettingsGroupStack(props: { testID?: string; children?: JSX.Element }) {
  return (
    <View testID={props.testID} style={{ gap: SETTINGS_GROUP_GAP }}>
      {props.children}
    </View>
  );
}

/** Shared mobile settings section chrome: heading + opaque grouped card. */
export function GroupLabel(props: { children?: JSX.Element; testID?: string }) {
  return (
    <View testID={props.testID} style={{ paddingHorizontal: 4 }}>
      <MobileText role='caption' tone='muted' weight='semibold'>{props.children}</MobileText>
    </View>
  );
}

export function SettingsGroup(props: {
  label?: string;
  testID?: string;
  children?: JSX.Element;
}) {
  return (
    <View style={{ gap: 8 }} testID={props.testID}>
      <If when={!!props.label}>
        <GroupLabel>{props.label}</GroupLabel>
      </If>
      <MobileCardGroup>{props.children}</MobileCardGroup>
    </View>
  );
}

/** Opaque settings row with a right chevron and optional muted value. */
export function NavRow(props: {
  label: string;
  value?: string;
  description?: string;
  divided?: boolean;
  testID?: string;
  onPress: () => void;
}) {
  return (
    <MobileSettingRow
      label={props.label}
      description={props.description}
      value={props.value}
      divided={props.divided}
      testID={props.testID}
      onPress={props.onPress}
      trailing={<Icon icon={ChevronRight} size={16} class='text-muted-foreground' />}
    />
  );
}

export function SubpageHeader(props: { title: string; onBack: () => void }) {
  return (
    <View
      testID='settings-subpage-header'
      class='flex-row items-center'
      style={{ gap: 4, marginLeft: -12 }}
    >
      <MobileIconButton
        icon={ChevronLeft}
        label={t('mobile.settings.back')}
        variant='plain'
        size='md'
        testID='settings-sub-back'
        onPress={props.onBack}
      />
      <MobileText role='section' lines={1}>{props.title}</MobileText>
    </View>
  );
}
