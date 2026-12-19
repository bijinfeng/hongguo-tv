import { Button, type InputRef } from 'nsh-longbridge';
import {
  CinemaButton,
  CinemaControls,
  CinemaSelect,
  CinemaSlider,
  CinemaText,
  Controls,
  Cover,
  EpisodePanel,
  EpisodeRange,
  Notice,
  PosterCard,
  type ProductTarget,
  SearchInput,
} from '../../ui/src/index';
import { Scroll, signal, Text, View, type ViewRef } from 'nsh';
import { List, Maximize, Play, SkipForward, Volume2 } from 'nsh-icon-lucide';

/** Internal controls fixture: never mounted by a product entry. */
export function ControlPreview() {
  const value = signal('');
  const selected = signal(0);
  let input: InputRef | undefined;
  return (
    <>
      <Scroll class='flex-1 bg-background' contentStyle={{ padding: 24, gap: 24 }}>
        <View class='gap-5'>
          <Text class='text-3xl font-semibold text-foreground'>控件预览</Text>
          <Controls label='主导航预览'>
            <Button
              variant='ghost'
              selected
              onPress={() => selected.set(0)}
              accessibilityLabel='首页'
            >
              {'首页'}
            </Button>
            <Button variant='ghost' onPress={() => input?.focus()} accessibilityLabel='找剧'>
              {'找剧'}
            </Button>
          </Controls>
          <View class='flex-row gap-3'>
            <SearchInput
              inputRef={(ref) => {
                input = ref;
              }}
              value={value()}
              onChange={value.set}
              onSubmit={() => selected.set(1)}
            />
            <Button
              variant='default'
              disabled={!value().trim()}
              onPress={() => selected.set(1)}
              accessibilityLabel='搜索'
            >
              {'搜索'}
            </Button>
          </View>
          <Controls label='选集区间'>
            <Button
              variant='outline'
              selected={selected() === 0}
              onPress={() => selected.set(0)}
              accessibilityLabel='1–24'
            >
              {'1–24'}
            </Button>
            <Button
              variant='outline'
              selected={selected() === 1}
              onPress={() => selected.set(1)}
              accessibilityLabel='25–48'
            >
              {'25–48'}
            </Button>
            <Button variant='outline' disabled onPress={() => {}} accessibilityLabel='未开放'>
              {'未开放'}
            </Button>
          </Controls>
          <View class='flex-row gap-4'>
            <View class='w-40'>
              <PosterCard
                testID='preview-poster'
                title='封面加载失败仍可阅读长标题'
                cover='http://127.0.0.1:1/missing.jpg'
                caption='48 集'
                onPress={() => selected.set(1)}
              />
            </View>
            <Cover title='无封面' class='w-24 h-36' />
          </View>
          <Notice message='正在找剧…' />
          <Notice error message='搜索失败，请稍后重试。' retry={() => selected.set(0)} />
        </View>
      </Scroll>
    </>
  );
}

/** Isolated synthetic UI fixture; never implies that media has loaded or played. */
export function PlayerControlPreview(props: { target: ProductTarget }) {
  const position = signal(24);
  const rate = signal('1');
  const panel = signal(false);
  const hidden = signal(false);
  const volume = signal(0.8);
  const committed = signal(24);
  const exits = signal(0);
  const range = signal(0);
  let panelTrigger: ViewRef | undefined;
  const closePanel = () => {
    panel.set(false);
    requestAnimationFrame(() => panelTrigger?.focus());
  };
  return (
    <>
      <View class='flex-1 bg-background'>
        <View class='p-4 items-start'>
          <Button
            variant='outline'
            onPress={() => hidden.update((value) => !value)}
            accessibilityLabel='控件预览'
          >
            {'控件预览'}
          </Button>
        </View>
        <View class='flex-1 justify-end bg-cinema relative'>
          <CinemaControls visible={!hidden()}>
            <CinemaText variant='title'>播放器控件预览</CinemaText>
            <CinemaSlider
              label='播放进度'
              value={position()}
              max={102}
              onChange={position.set}
              onCommit={committed.set}
            />
            <View class='flex-row gap-2 items-center'>
              <CinemaButton label='播放' icon={Play} onPress={() => position.set(25)} />
              <CinemaButton
                label='下一集'
                icon={SkipForward}
                disabled
                onPress={() => position.set(0)}
              />
              <CinemaText variant='time'>{position()} / 102</CinemaText>
              <View class='flex-1' />
              <CinemaButton
                label='静音'
                icon={Volume2}
                iconOnly
                selected
                onPress={() => volume.set(0)}
              />
              <View class='w-16'>
                <CinemaSlider label='音量' compact value={volume()} max={1} onChange={volume.set} />
              </View>
              <CinemaSelect
                label='播放速度'
                value={rate()}
                items={[
                  { value: '1', title: '1×' },
                  { value: '1.5', title: '1.5×' },
                ]}
                onChange={rate.set}
              />
              <CinemaButton
                label='选集'
                icon={List}
                buttonRef={(ref) => {
                  panelTrigger = ref;
                }}
                onPress={() => panel.set(true)}
              />
              <CinemaButton label='全屏' icon={Maximize} iconOnly disabled onPress={() => {}} />
            </View>
            <CinemaText variant='preview'>定位到 00:24 · 确认键应用，返回键取消</CinemaText>
            <CinemaText>
              提交 {committed()} · 音量 {Math.round(volume() * 100)} · 速度 {rate()}
            </CinemaText>
          </CinemaControls>
        </View>
        <View class='p-4 items-start'>
          <Button
            variant='outline'
            onPress={() => exits.update((value) => value + 1)}
            accessibilityLabel={`预览结束 ${exits()}`}
          >
            {`预览结束 ${exits()}`}
          </Button>
        </View>
        <EpisodePanel open={panel()} onClose={closePanel} label='选集'>
          <Text class='text-xl font-semibold text-foreground'>选集</Text>
          <EpisodeRange
            value={range()}
            count={60}
            pageSize={props.target === 'tv' ? 12 : 24}
            onChange={range.set}
          />
          <View class='flex-row gap-3'>
            <Button
              variant='outline'
              selected
              size='lg'
              onPress={closePanel}
              accessibilityLabel='第 1 集'
            >
              {'第 1 集'}
            </Button>
            <Button
              variant='outline'
              disabled
              size='lg'
              onPress={() => {}}
              accessibilityLabel='第 2 集 · 未开放'
            >
              {'第 2 集 · 未开放'}
            </Button>
          </View>
          <Notice error message='播放失败，请重试。' retry={closePanel} />
        </EpisodePanel>
      </View>
    </>
  );
}
