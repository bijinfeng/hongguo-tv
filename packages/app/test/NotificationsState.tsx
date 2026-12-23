import { signal, View } from 'nsh';
import { Button } from 'nsh-longbridge';
import { UiText } from '../../ui/src/index';
import {
  type Account,
  captureRequest,
  configureTransport,
  type NotificationItem,
  type NotificationMarkReadRequest,
  type NotificationQuery,
  type NotificationSnapshot,
} from '../../core-client/src/index';
import { createNotificationsState } from '../src/notifications-state';
import { createNotificationsPageState } from '../src/pages/Notifications';

const owner = '9007199254740993';
const itemId = 'follow:9007199254740993:2';
const account = (epoch: string): Account => ({
  logged_in: true,
  owner_id: owner,
  owner_epoch: epoch.repeat(32),
  profile: { uid: owner, name: '通知合成账号' },
  sync: { state: 'idle', pending: 0 },
  qr_login_available: true,
  phone_login_available: true,
});
const item = (read = false): NotificationItem => ({
  id: itemId,
  kind: 'follow_update',
  series_id: '123',
  title: '合成追更作品',
  episode: 2,
  message: '更新至第 2 集',
  created_at: 1,
  read,
});

/** Deferred replies exercise the production notification controller, not real account acceptance. */
export function NotificationsStateFixture() {
  const current = signal<Account>(account('a'));
  const active = signal(true);
  const visible = signal(true);
  const reads = signal(0);
  const writes = signal<string[]>([]);
  const pendingReads: {
    scope: NotificationQuery;
    resolve: (value: NotificationSnapshot) => void;
    reject: (error: Error) => void;
  }[] = [];
  const pendingWrites: {
    input: NotificationMarkReadRequest;
    resolve: (value: NotificationSnapshot) => void;
    reject: (error: Error) => void;
  }[] = [];
  let rowRead = false;
  let failRead = false;
  const snapshot = (scope: NotificationQuery): NotificationSnapshot => ({
    ...scope,
    items: rowRead ? [item(true)] : [item(false)],
    unread_count: rowRead ? 0 : 1,
    stale: false,
  });
  configureTransport({
    mediaOrigin: 'http://127.0.0.1:18765',
    request(path, _abort, body) {
      const url = new URL(path, 'http://127.0.0.1:18765');
      if (body !== undefined) {
        const input = body as NotificationMarkReadRequest;
        writes.update((all) => [...all, input.all === true ? 'all' : (input.id ?? 'none')]);
        return new Promise<NotificationSnapshot>((resolve, reject) => {
          pendingWrites.push({ input, resolve, reject });
        });
      }
      if (url.pathname !== '/api/v1/notifications') {
        return Promise.reject(new Error('Unexpected notification fixture request'));
      }
      reads.update((value) => value + 1);
      const scope = {
        owner_id: url.searchParams.get('owner_id')!,
        owner_epoch: url.searchParams.get('owner_epoch')!,
      };
      return new Promise<NotificationSnapshot>((resolve, reject) =>
        pendingReads.push({ scope, resolve, reject })
      );
    },
  });
  const state = createNotificationsState(captureRequest(), current, active, visible);
  const recoveryFocuses = signal(0);
  let focusIntent = 0;
  const page = createNotificationsPageState({
    store: {
      account: current,
      notifications: state,
      activePage: active,
      noteFocusIntent: () => {
        focusIntent++;
      },
      focusGuard: () => {
        const owned = focusIntent;
        return () => owned === focusIntent;
      },
      open: () => {
        throw new Error('This fixture has no notification details');
      },
    },
  });
  const finishRead = (latest = false) => {
    const read = latest ? pendingReads.pop() : pendingReads.shift();
    if (!read) return;
    if (failRead) read.reject(new Error('Synthetic notification read unavailable'));
    else read.resolve(snapshot(read.scope));
  };
  const finishWrite = () => {
    const write = pendingWrites.shift();
    if (!write) return;
    rowRead = true;
    write.resolve(
      snapshot({ owner_id: write.input.owner_id, owner_epoch: write.input.owner_epoch }),
    );
  };
  return (
    <View class='flex-1 bg-background p-6 gap-3'>
      <UiText>{`reads:${reads()}`}</UiText>
      <UiText>{`writes:${writes().join(',') || 'none'}`}</UiText>
      <UiText>{`loading:${state.loading()}`}</UiText>
      <UiText>{`stale:${state.stale()}`}</UiText>
      <UiText>{`error:${state.error() || 'none'}`}</UiText>
      <UiText>{`snapshot:${state.snapshot()?.owner_epoch ?? 'none'}`}</UiText>
      <UiText>{`unread:${state.unreadCount() ?? 'none'}`}</UiText>
      <UiText>
        {`row:${
          state.snapshot()?.items[0]?.read === true ? 'read' : state.snapshot() ? 'unread' : 'none'
        }`}
      </UiText>
      <UiText>{`mutation:${state.mutation()?.state ?? 'none'}`}</UiText>
      <UiText>{`recovery-focuses:${recoveryFocuses()}`}</UiText>
      <View class='flex-row flex-wrap gap-3'>
        <Button
          variant='outline'
          testID='notifications-fixture-page-read'
          onPress={() => {
            const row = page.items()[0];
            if (row) void page.markRead(row);
          }}
        >
          {'通过页面标为已读'}
        </Button>
        <Button
          variant='outline'
          ref={page.refreshRef}
          testID='notifications-fixture-recovery'
          onFocus={() => recoveryFocuses.update((count) => count + 1)}
        >
          {'页面恢复焦点'}
        </Button>
        <Button variant='outline' onPress={() => visible.set(false)} accessibilityLabel='后台'>
          {'后台'}
        </Button>
        <Button variant='outline' onPress={() => visible.set(true)} accessibilityLabel='恢复'>
          {'恢复'}
        </Button>
        <Button variant='outline' onPress={() => active.set(false)} accessibilityLabel='离页'>
          {'离页'}
        </Button>
        <Button variant='outline' onPress={() => active.set(true)} accessibilityLabel='回页'>
          {'回页'}
        </Button>
        <Button
          variant='outline'
          onPress={() => current.set(account('b'))}
          accessibilityLabel='切换账号代次'
        >
          {'切换账号代次'}
        </Button>
        <Button variant='outline' onPress={() => (failRead = true)} accessibilityLabel='读取失败'>
          {'读取失败'}
        </Button>
        <Button variant='outline' onPress={() => (failRead = false)} accessibilityLabel='读取恢复'>
          {'读取恢复'}
        </Button>
        <Button variant='outline' onPress={() => finishRead()} accessibilityLabel='完成读取'>
          {'完成读取'}
        </Button>
        <Button
          variant='outline'
          onPress={() => finishRead(true)}
          accessibilityLabel='完成最新读取'
        >
          {'完成最新读取'}
        </Button>
        <Button
          variant='outline'
          onPress={() => void state.markRead(itemId)}
          accessibilityLabel='标为已读'
        >
          {'标为已读'}
        </Button>
        <Button
          variant='outline'
          onPress={() => void state.markAllRead()}
          accessibilityLabel='全部已读'
        >
          {'全部已读'}
        </Button>
        <Button variant='outline' onPress={finishWrite} accessibilityLabel='完成已读写入'>
          {'完成已读写入'}
        </Button>
        <Button
          variant='outline'
          onPress={() => pendingWrites.shift()?.reject(new Error('Synthetic lost reply'))}
          accessibilityLabel='丢失已读响应'
        >
          {'丢失已读响应'}
        </Button>
        <Button variant='outline' onPress={() => void state.refresh()} accessibilityLabel='刷新'>
          {'刷新'}
        </Button>
        <Button variant='outline' onPress={() => void state.retry()} accessibilityLabel='重试'>
          {'重试'}
        </Button>
        <Button variant='outline' onPress={state.dispose} accessibilityLabel='销毁'>
          {'销毁'}
        </Button>
      </View>
    </View>
  );
}
