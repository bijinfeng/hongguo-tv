import { type JSX, Scroll, signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  Ellipsis,
  House,
  Library,
  MoreHorizontal,
  Play,
  RefreshCw,
  Search,
  Settings,
  Shield,
  UserRound,
} from 'nsh-icon-lucide';
import {
  MOBILE_RADIUS,
  MobileBrand,
  MobileButton,
  MobileCardGroup,
  mobileCardStyle,
  MobileChoiceChips,
  mobileColor,
  MobileContinueCard,
  MobileEmpty,
  MobileEpisodeButton,
  mobileGlassStyle,
  MobileHeroCard,
  MobileIconButton,
  MobileListRow,
  MobileMenuRow,
  MobileNavBar,
  MobilePlayerGlassButton,
  MobilePosterCard,
  MobileProgressBar,
  MobileSearchPill,
  MobileSectionHeading,
  MobileSectionTabs,
  MobileSegmented,
  MobileSettingRow,
  MobileSheet,
  MobileSwitchRow,
  MobileTag,
  MobileText,
  MobileTextButton,
} from '../src/mobile';

const COVERS = {
  xu:
    'https://p3-novel.byteimg.com/novel-pic/5b4776a9056112998ed1b1184542c0f2~tplv-shrink:640:0.image',
  bushu:
    'https://p3-novel.byteimg.com/novel-pic/8695601c0c56a22d93f0909bf28ee624~tplv-shrink:640:0.image',
  yuexin:
    'https://p3-novel.byteimg.com/novel-pic/633f12f05963529b254369b79e5b1899~tplv-shrink:640:0.image',
  zhaocai:
    'https://p6-novel.byteimg.com/novel-pic/add96a95c993c41811adbea7f710fa41~tplv-shrink:640:0.image',
  kaoshan:
    'https://p3-novel.byteimg.com/novel-pic/b79b50fcc5ee1afb9fbfcf147e09d12b~tplv-shrink:640:0.image',
};

/** Only app-owned mobile base components on the approved warm-paper palette. */
export function MobileBoard() {
  const chip = signal('全部');
  const segment = signal('light');
  const tab = signal('history');
  const nav = signal('home');
  const classicNav = signal('discover');
  const episode = signal(2);
  const autoNext = signal(true);
  const preload = signal(true);
  const sheetOpen = signal(false);

  const section = (title: string, testID?: string, children?: JSX.Element) => (
    <View testID={testID} style={{ gap: 10 }}>
      <MobileSectionHeading title={title} />
      {children}
    </View>
  );

  return (
    <Scroll
      testID='mobile-board'
      class='flex-1 min-h-0'
      keyboardDismissMode='on-drag'
      contentStyle={{ padding: 20, paddingBottom: 120, gap: 22 }}
    >
      <MobileBrand name='红果剧场' testID='mobile-board-brand' />

      {section(
        '按钮',
        'mobile-board-buttons',
        <View style={{ gap: 10 }}>
          <View class='flex-row flex-wrap items-center' style={{ gap: 8 }}>
            <MobileButton
              label='立即播放'
              icon={Play}
              testID='mobile-board-button-accent'
              onPress={() => {}}
            />
            <MobileButton label='继续观看' variant='soft' onPress={() => {}} />
            <MobileButton label='重置' variant='outline' onPress={() => {}} />
          </View>
          <View class='flex-row flex-wrap items-center' style={{ gap: 8 }}>
            <MobileButton label='取消' variant='ghost' size='sm' onPress={() => {}} />
            <MobileTextButton label='全部' tone='muted' onPress={() => {}} />
            <MobileTextButton label='管理' onPress={() => {}} testID='mobile-board-text-button' />
            <MobileIconButton
              icon={RefreshCw}
              label='换一批'
              variant='soft'
              onPress={() => {}}
              testID='mobile-board-icon-soft'
            />
            <MobileIconButton icon={MoreHorizontal} label='更多' onPress={() => {}} />
          </View>
          <View
            style={{
              borderRadius: MOBILE_RADIUS.cardLarge,
              overflow: 'hidden',
              height: 156,
              backgroundColor: mobileColor('cinema-control'),
            }}
          >
            <View
              style={{
                flex: 1,
                padding: 14,
                justifyContent: 'flex-end',
                backgroundImage: `linear-gradient(180deg, ${
                  mobileColor('mobile-media-overlay')
                } 0%, transparent 40%, ${mobileColor('mobile-media-overlay')} 100%)`,
              }}
            >
              <View class='flex-row items-center' style={{ gap: 8 }}>
                <MobileButton label='立即播放' variant='cream' size='sm' onPress={() => {}} />
                <MobileButton label='查看详情' variant='glass' size='sm' onPress={() => {}} />
                <View class='flex-1' />
                <MobilePlayerGlassButton icon={ChevronLeft} label='返回' onPress={() => {}} />
                <MobilePlayerGlassButton icon={Ellipsis} label='更多设置' onPress={() => {}} />
              </View>
            </View>
          </View>
        </View>,
      )}

      {section(
        '搜索 · 筛选项 · 标签',
        'mobile-board-filters',
        <View style={{ gap: 12 }}>
          <MobileSearchPill
            placeholder='搜索剧名，发现好故事'
            onPress={() => {}}
            testID='mobile-board-search'
          />
          <MobileChoiceChips
            label='题材'
            value={chip()}
            onChange={(value) => chip.set(value)}
            testID='mobile-board-chips'
            options={[
              { value: '全部', label: '全部', testID: 'mobile-board-chip-all' },
              { value: '都市', label: '都市', testID: 'mobile-board-chip-city' },
              { value: '古装', label: '古装' },
              { value: '悬疑', label: '悬疑' },
              { value: '奇幻', label: '奇幻' },
            ]}
          />
          <View class='flex-row items-center' style={{ gap: 6 }}>
            <MobileTag label='现代言情' />
            <MobileTag label='甜宠' tone='accent' />
            <MobileTag label='今日推荐' tone='onMedia' />
          </View>
        </View>,
      )}

      {section(
        '海报卡 · 继续观看',
        'mobile-board-cards',
        <View style={{ gap: 14 }}>
          <View class='flex-row' style={{ gap: 10 }}>
            <View class='flex-1 min-w-0'>
              <MobilePosterCard
                title='许你星河'
                cover={COVERS.xu}
                caption='全 80 集'
                favorite
                onPress={() => {}}
                testID='mobile-board-poster-grid'
              />
            </View>
            <View class='flex-1 min-w-0'>
              <MobilePosterCard
                title='不熟又怎样'
                cover={COVERS.bushu}
                caption='全 60 集'
                onPress={() => {}}
                testID='mobile-board-poster-grid-2'
              />
            </View>
            <View class='flex-1 min-w-0'>
              <MobilePosterCard
                title='月薪八千被嫌弃'
                cover={COVERS.yuexin}
                caption='全 72 集'
                onPress={() => {}}
                testID='mobile-board-poster-grid-3'
              />
            </View>
          </View>
          <View class='flex-row' style={{ gap: 12 }}>
            <View class='flex-1 min-w-0'>
              <MobilePosterCard
                title='她的靠山回来了'
                cover={COVERS.kaoshan}
                caption='全 86 集 · 古装'
                density='wide'
                onPress={() => {}}
                testID='mobile-board-poster-wide'
              />
            </View>
            <View class='flex-1 min-w-0'>
              <MobilePosterCard
                title='招财的我，谁也不惯'
                cover={COVERS.zhaocai}
                caption='全 58 集 · 都市'
                density='wide'
                onPress={() => {}}
                testID='mobile-board-poster-wide-2'
              />
            </View>
          </View>
          <MobileContinueCard
            title='许你星河'
            cover={COVERS.xu}
            meta='看到第 3 集 · 01:32'
            progress={71}
            onPress={() => {}}
            testID='mobile-board-continue'
          />
        </View>,
      )}

      {section(
        '页签 · 分段',
        'mobile-board-tabs',
        <View style={{ gap: 12 }}>
          <MobileSectionTabs
            accessibilityLabel='首页频道'
            value={tab()}
            onChange={(value) => tab.set(value)}
            testID='mobile-board-tabs-row'
            items={[
              { value: 'history', label: '历史', count: '3', testID: 'mobile-board-tab-history' },
              { value: 'favorites', label: '收藏', count: '8' },
              { value: 'following', label: '追更', count: '5' },
              { value: 'reservations', label: '预约', count: '2' },
            ]}
          />
          <MobileSegmented
            accessibilityLabel='外观模式'
            value={segment()}
            onChange={(value) => segment.set(value)}
            testID='mobile-board-segmented'
            options={[
              { value: 'system', label: '跟随系统', testID: 'mobile-board-seg-system' },
              { value: 'light', label: '浅色', testID: 'mobile-board-seg-light' },
              { value: 'dark', label: '深色', testID: 'mobile-board-seg-dark' },
            ]}
          />
        </View>,
      )}

      {section(
        '列表行 · 菜单 · 设置',
        'mobile-board-rows',
        <View style={{ gap: 14 }}>
          <MobileCardGroup testID='mobile-board-list'>
            <MobileListRow
              title='许你星河'
              meta='看到第 3 集 · 01:32 / 02:10'
              cover={COVERS.xu}
              progress={71}
              onPress={() => {}}
              testID='mobile-board-list-row'
            />
            <MobileListRow
              title='不熟又怎样'
              meta='看到第 8 集 · 00:46 / 02:10'
              cover={COVERS.bushu}
              progress={35}
              divided
              onPress={() => {}}
              testID='mobile-board-list-row-2'
            />
          </MobileCardGroup>
          <MobileCardGroup>
            <MobileMenuRow
              icon={Calendar}
              title='我的预约'
              subtitle='待上线作品的排期与提醒'
              onPress={() => {}}
              testID='mobile-board-menu-row'
            />
            <MobileMenuRow
              icon={Settings}
              title='设置'
              subtitle='外观、底栏样式与播放偏好'
              divided
              onPress={() => {}}
            />
          </MobileCardGroup>
          <MobileCardGroup testID='mobile-board-settings'>
            <MobileSettingRow
              label='默认画面比例'
              value='原始比例'
              trailing={<Icon icon={ChevronRight} size={16} class='text-muted-foreground' />}
              onPress={() => {}}
            />
            <MobileSwitchRow
              label='自动连播'
              checked={autoNext()}
              onChange={(checked) => autoNext.set(checked)}
              divided
              testID='mobile-board-switch-autonext'
            />
            <MobileSwitchRow
              label='下一集预加载'
              description='提前准备下一集，切换时更快开始'
              checked={preload()}
              onChange={(checked) => preload.set(checked)}
              divided
              testID='mobile-board-switch-preload'
            />
          </MobileCardGroup>
        </View>,
      )}

      {section(
        '选集按钮 · 进度 · 空态',
        'mobile-board-episodes',
        <View style={{ gap: 12 }}>
          <View class='flex-row' style={{ gap: 8 }}>
            <Each of={[1, 2, 3, 4, 5]} key={(n) => n}>
              {(n) => (
                <View class='flex-1'>
                  <MobileEpisodeButton
                    index={n()}
                    label={`第 ${n()} 集`}
                    selected={episode() === n()}
                    onPress={() => episode.set(n())}
                    testID={`mobile-board-episode-${n()}`}
                  />
                </View>
              )}
            </Each>
          </View>
          <View style={{ gap: 6 }}>
            <MobileProgressBar value={35} accessibilityLabel='观看进度' />
            <MobileText role='caption' tone='muted'>35% · 01:32 / 02:10</MobileText>
          </View>
          <View
            style={{
              ...mobileCardStyle({ radius: MOBILE_RADIUS.card }),
              paddingVertical: 8,
            }}
          >
            <MobileEmpty
              icon={Calendar}
              title='还没有预约'
              description='去发现页看看近期即将上线的短剧。'
              actionLabel='去发现'
              onAction={() => {}}
              testID='mobile-board-empty'
            />
          </View>
        </View>,
      )}

      {section(
        '底部玻璃导航',
        'mobile-board-nav',
        <View style={{ gap: 12 }}>
          <View
            style={{
              height: 168,
              borderRadius: MOBILE_RADIUS.cardLarge,
              overflow: 'hidden',
              backgroundColor: mobileColor('secondary'),
            }}
          >
            <View class='flex-row' style={{ gap: 6, padding: 8 }}>
              <Each of={[COVERS.xu, COVERS.bushu, COVERS.yuexin]} key={(src) => src}>
                {(src) => (
                  <View class='flex-1' style={{ width: 110, height: 150 }}>
                    <View
                      style={{
                        flex: 1,
                        borderRadius: 12,
                        backgroundColor: mobileColor('accent'),
                        opacity: 0.28,
                      }}
                    />
                  </View>
                )}
              </Each>
            </View>
            <View
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 8,
                alignItems: 'center',
                paddingHorizontal: 10,
              }}
            >
              <MobileNavBar
                accessibilityLabel='主导航'
                value={nav()}
                onChange={(value) => nav.set(value)}
                testID='mobile-board-nav-glass'
                itemTestID={(value) => `mobile-board-nav-${value}`}
                items={[
                  { value: 'home', label: '首页', icon: House },
                  { value: 'discover', label: '发现', icon: Compass },
                  { value: 'library', label: '片单', icon: Library },
                  { value: 'mine', label: '我的', icon: UserRound },
                ]}
              />
            </View>
          </View>
          <View
            style={{
              borderRadius: MOBILE_RADIUS.cardLarge,
              overflow: 'hidden',
              paddingHorizontal: 10,
              paddingVertical: 18,
              backgroundColor: mobileColor('secondary'),
              alignItems: 'center',
            }}
          >
            <MobileNavBar
              accessibilityLabel='主导航（经典）'
              style='classic'
              value={classicNav()}
              onChange={(value) => classicNav.set(value)}
              testID='mobile-board-nav-classic'
              itemTestID={(value) => `mobile-board-classic-${value}`}
              items={[
                { value: 'home', label: '首页', icon: House },
                { value: 'discover', label: '发现', icon: Compass },
                { value: 'library', label: '片单', icon: Library },
                { value: 'mine', label: '我的', icon: UserRound },
              ]}
            />
          </View>
        </View>,
      )}

      {section(
        '播放器玻璃层 · Sheet',
        'mobile-board-overlays',
        <View style={{ gap: 12 }}>
          <View
            style={{
              ...mobileGlassStyle({ tone: 'cinema', radius: 28 }),
              padding: 12,
              gap: 10,
            }}
          >
            <View class='flex-row items-center justify-between' style={{ paddingHorizontal: 4 }}>
              <MobileText role='caption' tone='onMediaMuted'>01:32</MobileText>
              <View class='flex-1' style={{ marginHorizontal: 10 }}>
                <MobileProgressBar value={71} tone='cinema' />
              </View>
              <MobileText role='caption' tone='onMediaMuted'>02:10</MobileText>
            </View>
            <View class='flex-row items-center justify-around'>
              <MobilePlayerGlassButton icon={Library} label='选集' onPress={() => {}} />
              <MobilePlayerGlassButton icon={Download} label='倍速' onPress={() => {}} />
              <MobilePlayerGlassButton icon={Shield} label='锁定' onPress={() => {}} />
              <MobilePlayerGlassButton icon={Search} label='画幅' onPress={() => {}} />
            </View>
          </View>
          <View class='flex-row items-center' style={{ gap: 8 }}>
            <MobileButton
              label='打开选集 Sheet'
              variant='soft'
              onPress={() => sheetOpen.set(true)}
              testID='mobile-board-open-sheet'
            />
          </View>
          <MobileHeroCard
            title='许你星河'
            cover={COVERS.xu}
            kicker='今日推荐'
            count='全 80 集'
            meta='现代言情 · 甜宠'
            primaryLabel='立即播放'
            detailLabel='查看详情'
            dots={3}
            activeDot={0}
            onPrimary={() => {}}
            onDetail={() => {}}
            testID='mobile-board-hero'
          />
        </View>,
      )}

      <MobileSheet
        open={sheetOpen()}
        onOpenChange={(open) => sheetOpen.set(open)}
        title='选集'
        subtitle='许你星河 · 全 80 集'
        closeLabel={t('ui.action.close')}
        testID='mobile-board-sheet'
      >
        <MobileChoiceChips
          label='选集区间'
          value='1'
          onChange={() => {}}
          options={[
            { value: '1', label: '1-30' },
            { value: '2', label: '31-60' },
            { value: '3', label: '61-80' },
          ]}
        />
        <MobileText role='body' tone='muted'>
          选集面板使用底部玻璃 Sheet；真实内容由页面接入。
        </MobileText>
      </MobileSheet>
    </Scroll>
  );
}
