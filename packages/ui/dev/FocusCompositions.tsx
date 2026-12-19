import { Scroll, signal, View, type ViewRef } from 'nsh';
import { Button } from 'nsh-longbridge';
import {
  ActionRow,
  CardControls,
  ChoiceList,
  ConfirmDialog,
  ContinueCard,
  focusClass,
  NavigationItem,
  PosterCard,
  type ProductTarget,
  ProviderFilter,
  RemoteSlider,
  RemoteTextEntry,
  SettingsToggleRow,
  UiTarget,
  UiText,
} from '../src';

export function FocusCompositions(props: { target: ProductTarget }) {
  const choice = signal('one');
  const enabled = signal(true);
  const volume = signal(35);
  const dialog = signal(false);
  const opened = signal(0);
  const destination = signal('featured');
  const provider = signal('all');
  let featured: ViewRef | undefined;
  let source: ViewRef | undefined;
  let resume: ViewRef | undefined;
  const choices = new Map<string, ViewRef>();
  return (
    <UiTarget.Provider value={() => props.target}>
      <Scroll class='flex-1 bg-background' contentStyle={{ padding: 24 }}>
        <View class='gap-6 bg-background' testID='focus-compositions'>
          <UiText role='section'>遥控焦点组合</UiText>
          <CardControls label='主导航'>
            <NavigationItem
              presentation='bar'
              label='精选'
              current={destination() === 'featured'}
              onPress={() => destination.set('featured')}
              buttonRef={(ref) => (featured = ref)}
              testID='focus-nav-featured'
            />
            <NavigationItem
              presentation='bar'
              label='找剧'
              current={destination() === 'browse'}
              onPress={() => destination.set('browse')}
              testID='focus-nav-browse'
            />
            <NavigationItem
              presentation='bar'
              label='榜单'
              current={destination() === 'rankings'}
              onPress={() => destination.set('rankings')}
              testID='focus-nav-rankings'
            />
            <NavigationItem
              presentation='bar'
              label='我的'
              current={destination() === 'mine'}
              onPress={() => destination.set('mine')}
              testID='focus-nav-mine'
            />
          </CardControls>
          <NavigationItem
            presentation='rail'
            label='发现'
            current={destination() === 'featured'}
            onPress={() => destination.set('featured')}
            testID='focus-nav-discover'
          />
          <Button class={focusClass()} testID='focus-reset-nav' onPress={() => featured?.focus()}>
            回到频道
          </Button>
          <Button
            class={focusClass()}
            testID='focus-reset'
            onPress={() => choices.get('one')?.focus()}
          >
            回到分类
          </Button>
          <ChoiceList
            target={props.target === 'tv' ? 'tv' : undefined}
            label='分类'
            value={choice()}
            items={[
              { value: 'one', title: '都市' },
              { value: 'two', title: '古装' },
              { value: 'three', title: '待上线', disabled: true },
            ]}
            onChange={choice.set}
            onOptionRef={(value, ref) => choices.set(value, ref)}
            testID='focus-choice'
          />
          <ActionRow
            target={props.target}
            testID='focus-row'
            label='观看记录'
            onPress={() => opened.set(opened() + 1)}
          />
          <Button class={focusClass()} testID='focus-reset-resume' onPress={() => resume?.focus()}>
            回到续播
          </Button>
          <ContinueCard
            density='compact'
            title='续播标题'
            subtitle='第 12 集'
            position={35}
            duration={100}
            label='继续观看'
            accessibilityLabel='继续观看续播标题'
            onPress={() => opened.set(opened() + 1)}
            onDetail={() => opened.set(opened() + 1)}
            buttonRef={(ref) => (resume = ref)}
            testID='focus-resume'
          />
          <SettingsToggleRow
            tv={props.target === 'tv'}
            label='自动连播'
            checked={enabled()}
            onChange={enabled.set}
            testID='focus-switch'
          />
          <RemoteTextEntry
            label='短剧名称'
            value='春山不负'
            onChange={() => {}}
            readonly
            testID='focus-readonly'
          />
          <RemoteTextEntry
            label='验证码'
            value='123'
            invalid
            description='请输入完整验证码'
            onChange={() => {}}
            testID='focus-invalid'
          />
          <RemoteSlider
            label='音量'
            value={volume()}
            max={100}
            onChange={({ value }) => volume.set(value)}
            testID='focus-slider'
          />
          <View class='flex-row gap-6 items-start'>
            <View class='w-32'>
              <PosterCard
                title='春山不负'
                testID='focus-poster'
                caption='24 集'
                onPress={() => opened.set(opened() + 1)}
              />
            </View>
            <View class='gap-3 items-start'>
              <Button
                class={focusClass('primary')}
                testID='focus-dialog-open'
                ref={(ref) => (source = ref)}
                onPress={() => dialog.set(true)}
              >
                清空记录
              </Button>
              <Button class={focusClass()} disabled testID='focus-disabled'>
                暂不可用
              </Button>
              <UiText testID='focus-state'>{`${choice()} · ${enabled()} · ${opened()}`}</UiText>
            </View>
          </View>
          <ProviderFilter
            value='single'
            items={[{ value: 'single', title: '单一来源' }]}
            onChange={() => {}}
            testID='focus-provider-single'
          />
          <ProviderFilter
            value={provider()}
            items={[
              { value: 'all', title: '全部来源' },
              { value: 'hongguo', title: '红果' },
              { value: 'xifan', title: '西饭' },
            ]}
            onChange={provider.set}
            testID='focus-provider'
          />
          <UiText testID='focus-provider-state'>{provider()}</UiText>
          <ConfirmDialog
            open={dialog()}
            title='清空观看记录？'
            description='删除本机的观看记录。'
            confirmLabel='清空'
            destructive
            onOpenChange={({ open }) => dialog.set(open)}
            onConfirm={() => dialog.set(false)}
            returnFocus={() => source?.focus()}
            testID='focus-dialog'
          />
        </View>
      </Scroll>
    </UiTarget.Provider>
  );
}
