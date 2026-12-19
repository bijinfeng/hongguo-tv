import { Button } from 'nsh-longbridge';
import { Scroll, signal, View, type ViewRef } from 'nsh';
import {
  type ProductTarget,
  RemoteSlider,
  RemoteTextEntry,
  SearchField,
  space,
  UiText,
} from '../src/index';

/** Caller-owned input compositions; no official base-component catalog. */
export function RemoteCompositions(props: { target: ProductTarget }) {
  const activation = props.target === 'tv' ? 'confirm' : 'direct';
  const query = signal('');
  const submitted = signal('');
  const submits = signal(0);
  const pending = signal(false);
  const error = signal(false);
  const title = signal('春山不负');
  const titleChanges = signal(0);
  const titleDisabled = signal(false);
  const slider = signal(35);
  const committed = signal(35);
  const previews = signal(0);
  const commits = signal(0);
  const cancels = signal(0);
  const sliderDisabled = signal(false);
  let sliderReset: ViewRef | undefined;
  const submit = () => {
    if (pending()) return;
    if (!query().trim()) {
      error.set(true);
      return;
    }
    error.set(false);
    submitted.set(query().trim());
    submits.set(submits() + 1);
  };
  return (
    <Scroll class='flex-1 min-h-0' contentStyle={{ padding: space('md') }}>
      <View class='gap-6' testID='remote-compositions'>
        <UiText role='section'>业务输入与遥控调整</UiText>
        <View class='gap-3'>
          <SearchField
            activation={activation}
            label='搜索短剧、演员'
            placeholder='短剧、演员'
            value={query()}
            onChange={({ value }) => {
              query.set(value);
              if (value.trim()) error.set(false);
            }}
            onSubmit={submit}
            onClear={() => {
              query.set('');
              error.set(false);
            }}
            pending={pending()}
            error={error() ? '请输入搜索内容' : undefined}
            testID='remote-search'
          />
          <View class='flex-row flex-wrap gap-2'>
            <Button
              variant='ghost'
              testID='remote-search-pending-toggle'
              onPress={() => pending.set(!pending())}
              accessibilityLabel='切换搜索等待'
            >
              {'切换搜索等待'}
            </Button>
          </View>
          <UiText testID='remote-search-state'>
            {`query:${query()} · submitted:${submitted() || 'none'} · submits:${submits()}`}
          </UiText>
        </View>
        <View class='gap-3'>
          <RemoteTextEntry
            activation={activation}
            label='短剧名称'
            value={title()}
            onChange={({ value }) => {
              title.set(value);
              titleChanges.set(titleChanges() + 1);
            }}
            disabled={titleDisabled()}
            testID='remote-title'
          />
          <View class='flex-row flex-wrap gap-2'>
            <Button
              variant='ghost'
              testID='remote-title-external'
              onPress={() => {
                title.set('外部更新');
                titleChanges.set(titleChanges() + 1);
              }}
              accessibilityLabel='外部更新短剧名称'
            >
              {'外部更新'}
            </Button>
            <Button
              variant='ghost'
              testID='remote-title-disable-toggle'
              onPress={() => titleDisabled.set(!titleDisabled())}
              accessibilityLabel='切换短剧名称可用性'
            >
              {'切换可用性'}
            </Button>
          </View>
          <UiText testID='remote-title-state'>
            {`title:${title()} · changes:${titleChanges()}`}
          </UiText>
        </View>
        <View class='gap-3'>
          <RemoteSlider
            value={slider()}
            min={0}
            max={100}
            disabled={sliderDisabled()}
            onChange={({ value }) => {
              slider.set(Number(value));
              previews.set(previews() + 1);
            }}
            onChangeEnd={({ value }) => {
              committed.set(value);
              commits.set(commits() + 1);
            }}
            onCancel={() => cancels.set(cancels() + 1)}
            testID='remote-slider'
            label='音量'
          />
          <View class='flex-row flex-wrap gap-2'>
            <Button
              variant='ghost'
              testID='remote-slider-reset'
              ref={(ref) => (sliderReset = ref)}
              onPress={() => {
                slider.set(35);
                committed.set(35);
                previews.set(0);
                commits.set(0);
                cancels.set(0);
                sliderReset?.focus();
              }}
              accessibilityLabel='重置音量'
            >
              {'重置音量'}
            </Button>
            <Button
              variant='ghost'
              testID='remote-slider-disable-after-edit'
              onPress={() => setTimeout(() => sliderDisabled.set(true), 400)}
              accessibilityLabel='调整中禁用音量'
            >
              {'调整中禁用音量'}
            </Button>
          </View>
          <UiText testID='remote-slider-state'>{`当前 ${slider()} · 已确认 ${committed()}`}</UiText>
          <UiText testID='remote-slider-events'>
            {`调整 ${previews()} 次 · 确认 ${commits()} 次 · 取消 ${cancels()} 次`}
          </UiText>
        </View>
      </View>
    </Scroll>
  );
}
