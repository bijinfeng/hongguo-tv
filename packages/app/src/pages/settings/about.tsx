import { appInfo, type JSX } from 'nsh';
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from 'nsh-longbridge';
import { SettingsRow, SettingsSection } from '@hongguo/ui';

import type { Updates } from '../../updates';

/** Build metadata is real; the product has no payment or promotion channels to point at. */
export function SettingsAbout(props: {
  updates?: Updates;
  versionText?: string;
  updateAction?: JSX.Element;
  children?: JSX.Element;
}) {
  return (
    <SettingsSection title="关于" testID="settings-about">
      <SettingsRow
        label={appInfo().name || '红果短剧'}
        value={
          props.versionText || props.updates?.version() || appInfo().version || '版本信息不可用'
        }
      >
        {props.updateAction}
      </SettingsRow>
      {props.children}
      <DescriptionList accessibilityLabel="应用构建信息" class="py-3">
        <If when={appInfo().build !== null}>
          <DescriptionItem>
            <DescriptionTerm>构建版本</DescriptionTerm>
            <DescriptionDetails>{String(appInfo().build)}</DescriptionDetails>
          </DescriptionItem>
        </If>
        <DescriptionItem>
          <DescriptionTerm>开源许可</DescriptionTerm>
          <DescriptionDetails>MIT</DescriptionDetails>
        </DescriptionItem>
      </DescriptionList>
    </SettingsSection>
  );
}
