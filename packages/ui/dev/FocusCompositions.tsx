import { Scroll, signal, View, type ViewRef } from 'nsh';
import { Button } from 'nsh-ui';
import { CardControls, type ProductTarget, UiText } from '../src';
import * as Desktop from '../src/desktop';
import * as TV from '../src/tv';

/** The gallery selects a concrete owner; no production control receives a product flag. */
export function FocusCompositions(props: { target: ProductTarget }) {
  return (
    <If when={props.target === 'tv'} else={<DesktopFocusCompositions />}>
      <TvFocusCompositions />
    </If>
  );
}

function DesktopFocusCompositions() {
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
    <Scroll class='flex-1 bg-background' contentStyle={{ padding: 24 }}>
      <View class='gap-6 bg-background' testID='focus-compositions'>
        <UiText role='section'>遥控焦点组合</UiText>
        <CardControls label='主导航'>
          <Desktop.NavigationItem
            presentation='bar'
            label='精选'
            current={destination() === 'featured'}
            onPress={() => destination.set('featured')}
            buttonRef={(ref) => (featured = ref)}
            testID='focus-nav-featured'
          />
          <Desktop.NavigationItem
            presentation='bar'
            label='找剧'
            current={destination() === 'browse'}
            onPress={() => destination.set('browse')}
            testID='focus-nav-browse'
          />
          <Desktop.NavigationItem
            presentation='bar'
            label='榜单'
            current={destination() === 'rankings'}
            onPress={() => destination.set('rankings')}
            testID='focus-nav-rankings'
          />
          <Desktop.NavigationItem
            presentation='bar'
            label='我的'
            current={destination() === 'mine'}
            onPress={() => destination.set('mine')}
            testID='focus-nav-mine'
          />
        </CardControls>
        <Desktop.NavigationItem
          presentation='rail'
          label='发现'
          current={destination() === 'featured'}
          onPress={() => destination.set('featured')}
          testID='focus-nav-discover'
        />
        <Button class={''} testID='focus-reset-nav' onPress={() => featured?.focus()}>
          回到频道
        </Button>
        <Button
          class={''}
          testID='focus-reset'
          onPress={() => choices.get('one')?.focus()}
        >
          回到分类
        </Button>
        <Desktop.ChoiceList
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
        <Desktop.ActionRow
          testID='focus-row'
          label='观看记录'
          onPress={() => opened.set(opened() + 1)}
        />
        <Button class={''} testID='focus-reset-resume' onPress={() => resume?.focus()}>
          回到续播
        </Button>
        <Desktop.ContinueCard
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
        <Desktop.SettingsToggleRow
          label='自动连播'
          checked={enabled()}
          onChange={enabled.set}
          testID='focus-switch'
        />
        <Desktop.RemoteTextEntry
          label='短剧名称'
          value='春山不负'
          onChange={() => {}}
          readonly
          testID='focus-readonly'
        />
        <Desktop.RemoteTextEntry
          label='验证码'
          value='123'
          invalid
          description='请输入完整验证码'
          onChange={() => {}}
          testID='focus-invalid'
        />
        <Desktop.RemoteSlider
          label='音量'
          value={volume()}
          max={100}
          onChange={({ value }) => volume.set(value)}
          testID='focus-slider'
        />
        <View class='flex-row gap-6 items-start'>
          <View class='w-32'>
            <Desktop.PosterCard
              title='春山不负'
              testID='focus-poster'
              caption='24 集'
              onPress={() => opened.set(opened() + 1)}
            />
          </View>
          <View class='gap-3 items-start'>
            <Button
              class={''}
              testID='focus-dialog-open'
              ref={(ref) => (source = ref)}
              onPress={() => dialog.set(true)}
            >
              清空记录
            </Button>
            <Button class={''} disabled testID='focus-disabled'>
              暂不可用
            </Button>
            <UiText testID='focus-state'>{`${choice()} · ${enabled()} · ${opened()}`}</UiText>
          </View>
        </View>
        <Desktop.ProviderFilter
          value='single'
          items={[{ value: 'single', title: '单一来源' }]}
          onChange={() => {}}
          testID='focus-provider-single'
        />
        <Desktop.ProviderFilter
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
        <Desktop.ConfirmDialog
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
  );
}

function TvFocusCompositions() {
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
    <Scroll class='flex-1 bg-background' contentStyle={{ padding: 24 }}>
      <View class='gap-6 bg-background' testID='focus-compositions'>
        <UiText role='section'>遥控焦点组合</UiText>
        <CardControls label='主导航'>
          <TV.NavigationItem
            presentation='bar'
            label='精选'
            current={destination() === 'featured'}
            onPress={() => destination.set('featured')}
            buttonRef={(ref) => (featured = ref)}
            testID='focus-nav-featured'
          />
          <TV.NavigationItem
            presentation='bar'
            label='找剧'
            current={destination() === 'browse'}
            onPress={() => destination.set('browse')}
            testID='focus-nav-browse'
          />
          <TV.NavigationItem
            presentation='bar'
            label='榜单'
            current={destination() === 'rankings'}
            onPress={() => destination.set('rankings')}
            testID='focus-nav-rankings'
          />
          <TV.NavigationItem
            presentation='bar'
            label='我的'
            current={destination() === 'mine'}
            onPress={() => destination.set('mine')}
            testID='focus-nav-mine'
          />
        </CardControls>
        <TV.NavigationItem
          presentation='rail'
          label='发现'
          current={destination() === 'featured'}
          onPress={() => destination.set('featured')}
          testID='focus-nav-discover'
        />
        <Button
          class={TV.tvFocusClass()}
          testID='focus-reset-nav'
          onPress={() => featured?.focus()}
        >
          回到频道
        </Button>
        <Button
          class={TV.tvFocusClass()}
          testID='focus-reset'
          onPress={() => choices.get('one')?.focus()}
        >
          回到分类
        </Button>
        <TV.ChoiceList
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
        <TV.ActionRow
          testID='focus-row'
          label='观看记录'
          onPress={() => opened.set(opened() + 1)}
        />
        <Button
          class={TV.tvFocusClass()}
          testID='focus-reset-resume'
          onPress={() => resume?.focus()}
        >
          回到续播
        </Button>
        <TV.ContinueCard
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
        <TV.SettingsToggleRow
          label='自动连播'
          checked={enabled()}
          onChange={enabled.set}
          testID='focus-switch'
        />
        <TV.RemoteTextEntry
          label='短剧名称'
          value='春山不负'
          onChange={() => {}}
          readonly
          testID='focus-readonly'
        />
        <TV.RemoteTextEntry
          activation='direct'
          label='验证码'
          value='123'
          invalid
          description='请输入完整验证码'
          onChange={() => {}}
          testID='focus-invalid'
        />
        <TV.RemoteSlider
          label='音量'
          value={volume()}
          max={100}
          onChange={({ value }) => volume.set(value)}
          testID='focus-slider'
        />
        <View class='flex-row gap-6 items-start'>
          <View class='w-32'>
            <TV.PosterCard
              title='春山不负'
              testID='focus-poster'
              caption='24 集'
              onPress={() => opened.set(opened() + 1)}
            />
          </View>
          <View class='gap-3 items-start'>
            <Button
              class={TV.tvFocusClass('primary')}
              testID='focus-dialog-open'
              ref={(ref) => (source = ref)}
              onPress={() => dialog.set(true)}
            >
              清空记录
            </Button>
            <Button class={TV.tvFocusClass()} disabled testID='focus-disabled'>
              暂不可用
            </Button>
            <UiText testID='focus-state'>{`${choice()} · ${enabled()} · ${opened()}`}</UiText>
          </View>
        </View>
        <TV.ProviderFilter
          value='single'
          items={[{ value: 'single', title: '单一来源' }]}
          onChange={() => {}}
          testID='focus-provider-single'
        />
        <TV.ProviderFilter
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
        <TV.ConfirmDialog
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
  );
}
