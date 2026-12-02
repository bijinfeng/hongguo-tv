import {
  View,
  Text,
  signal,
  effect,
  cleanup,
  keymap,
  fontScale,
  token,
  type InputRef,
  type ViewRef,
} from 'nsh';
import {
  Button,
  KeyHint,
  RemoteKeyboard,
  SearchInput,
  SearchPicker,
  SearchSuggestionRow,
  controlMetrics,
  radius,
  space,
  textLineHeight,
  textSize,
} from '@hongguo/ui';
import type { SearchSuggestion } from '@hongguo/core-client';
import { suggestionAction, suggestionIdentity } from './search-suggestions';
import type { Store } from './store';
import { Play, Search, User } from 'nsh-icon-lucide';

export function SearchForm(props: { store: Store }) {
  const suggestions = props.store.suggestions;
  const focused = signal(false);
  const editing = signal(false);
  let keepDismissed = false;
  const width = signal(520);
  const rows = new Map<string, ViewRef>();
  let input: InputRef | undefined;
  let anchor: ViewRef | undefined;
  let blurFrame = 0;
  let frame = 0;
  let disposed = false;
  const ownFocus = () => {
    cancelAnimationFrame(blurFrame);
    focused.set(true);
  };
  const blur = () => {
    if (props.store.hostOwnsFocus) return;
    focused.set(false);
    editing.set(false);
    cancelAnimationFrame(blurFrame);
    blurFrame = requestAnimationFrame(() => {
      if (!focused()) {
        keepDismissed = false;
        suggestions.dismiss();
      }
    });
  };
  const dismiss = () => {
    cancelAnimationFrame(blurFrame);
    suggestions.dismiss();
  };
  const inputFocus = () => {
    ownFocus();
    editing.set(true);
    if (!keepDismissed && !props.store.searchError()) suggestions.focus();
    keepDismissed = false;
  };
  const focusInput = () => {
    ownFocus();
    editing.set(true);
    input?.focus();
    suggestions.focus();
  };
  cleanup(() => {
    disposed = true;
    cancelAnimationFrame(blurFrame);
    cancelAnimationFrame(frame);
  });
  const submit = () => {
    if (props.store.submit()) input?.blur();
  };
  // `mod+k` reaches the field from anywhere on the page, which is what the hint inside the field
  // promises. Inside an `effect` it is registered once and released on disposal; at the top level
  // of the render body it would rebind on every render.
  effect(() => {
    const unbind = keymap.bind('mod+k', () => {
      props.store.noteFocusIntent();
      focusInput();
    });
    cleanup(unbind);
  });
  effect(() => {
    if (!editing() || suggestions.composing()) return;
    const unbind = keymap.bind(
      'down',
      () => {
        props.store.noteFocusIntent();
        if (suggestions.open() && suggestions.error()) {
          rows.get('retry')?.focus();
          return;
        }
        const first = suggestions.items()[0];
        if (suggestions.open() && first) rows.get(suggestionIdentity(first))?.focus();
      },
      { when: 'always' },
    );
    // A row's CardControls binds later and owns its own arrows.
    cleanup(unbind);
  });
  effect(() => {
    if (!suggestions.open() || suggestions.composing()) return;
    const unbind = keymap.bind(
      {
        tab: () => {
          props.store.noteFocusIntent();
          dismiss();
        },
        'shift+tab': () => {
          props.store.noteFocusIntent();
          dismiss();
        },
      },
      { when: 'always', passThrough: true },
    );
    cleanup(unbind);
  });
  effect(() => {
    const id = props.store.hostFocus();
    if (!id) return;
    if (id === 'search-input' || id.startsWith('suggestion-') || id === 'suggestions-retry') {
      ownFocus();
      editing.set(id === 'search-input');
    } else {
      keepDismissed = false;
      focused.set(false);
      editing.set(false);
      dismiss();
    }
  });
  const activate = (item: SearchSuggestion) => {
    if (!suggestions.owns(item)) return;
    const raw = props.store.draft();
    const restore = () => {
      if (disposed || props.store.draft() !== raw) return;
      focusInput();
      const ownsFocus = props.store.focusGuard();
      frame = requestAnimationFrame(() => {
        if (!disposed && ownsFocus() && props.store.draft() === raw && suggestions.open())
          rows.get(suggestionIdentity(item))?.focus();
      });
    };
    const action = suggestionAction(item);
    if (action !== 'query') input?.blur();
    if (action === 'actor') props.store.openActor(item.actor_id!, item.name, restore);
    else if (action === 'drama') props.store.open(item.drama!, restore);
    else {
      dismiss();
      props.store.setSearchDraft(item.name);
      submit();
    }
  };
  return (
    <View class="gap-2">
      <View
        ref={(ref) => {
          anchor = ref;
        }}
        onLayout={({ bounds }) => {
          if (bounds.size.width) width.set(bounds.size.width);
        }}
        class={
          props.store.target === 'desktop'
            ? 'flex-row items-center gap-2 bg-muted'
            : 'flex-row gap-3'
        }
        style={
          props.store.target === 'desktop'
            ? {
                // `sm`, not `md`: this is a toolbar row inside a 48-point bar, and the `md` frame
                // plus its border drew a 42-point slab that read as the tallest thing in the bar.
                // `sm` is the step the theme defines for a quiet tool (14-point text, 4×2 padding,
                // 3 points of headroom), and the magnifier and keycap inside were already `sm`.
                minHeight: controlMetrics('sm').height,
                paddingHorizontal: space('sm'),
                borderWidth: 1,
                borderRadius: radius('lg'),
                // A field boundary, not a divider: `input` is the token inputs, selects and
                // buttons share, and it reads at 1.63:1 where the decorative `border` sits at 1.16.
                borderColor: token(focused() ? 'ring' : 'input'),
              }
            : undefined
        }
      >
        <If when={props.store.target === 'desktop'}>
          {/* The action opens the search page. The visible label is the icon, so the accessible name
              has to say where it goes rather than name a records list. */}
          <Button
            testID="nav-search"
            buttonRef={(ref) => props.store.primaryRef('search', ref)}
            label="打开搜索"
            icon={Search}
            iconOnly
            compact
            variant="quiet"
            onPress={props.store.openSearch}
          />
        </If>
        <SearchInput
          embedded={props.store.target === 'desktop'}
          // The frame is `sm`, so the field inside it is too: an `md` field would take its own
          // 40-point floor and hand the bar back the height the smaller frame just removed.
          size={props.store.target === 'desktop' ? 'sm' : undefined}
          inputRef={(ref) => {
            input = ref;
            props.store.searchInputRef(ref);
          }}
          value={props.store.draft()}
          onChange={(value) => {
            keepDismissed = false;
            props.store.setSearchDraft(value);
            suggestions.focus();
          }}
          onSubmit={submit}
          onFocus={inputFocus}
          onBlur={blur}
          onCompositionChange={({ composing }) => suggestions.composition(composing)}
          expanded={suggestions.open()}
          invalid={!!props.store.searchError()}
          description={props.store.searchError() || undefined}
        />
        {/* Desktop has no submit button: Enter, the IME's own confirm, and the shortcut all submit,
            and the keycap says so. A button beside the keycap repeated the same instruction twice
            and sat disabled in an empty field. The TV remote needs a visible target, so that field
            keeps one. */}
        <If when={props.store.target !== 'desktop'}>
          <Button testID="search-submit" label="搜索" primary onPress={submit} />
        </If>
        <If when={props.store.target === 'desktop'}>
          <If when={!props.store.draft().trim()}>
            <View accessibilityElementsHidden>
              <KeyHint keyLabel={keymap.label('mod+k')} remoteLabel="确认" />
            </View>
          </If>
        </If>
      </View>
      <If when={props.store.searchError()}>
        <Text
          testID="search-validation"
          role="alert"
          class="text-destructive"
          style={{ fontSize: textSize('meta'), lineHeight: textLineHeight('meta') }}
        >
          {props.store.searchError()}
        </Text>
      </If>
      <If when={suggestions.open()}>
        <SearchPicker
          onNavigate={props.store.noteFocusIntent}
          anchor={anchor}
          width={width()}
          onDismiss={dismiss}
          onCancel={() => {
            keepDismissed = true;
            dismiss();
            input?.focus();
          }}
          onInput={focusInput}
        >
          <If when={suggestions.loading()}>
            <Text class="px-3 py-2 text-sm text-muted-foreground">正在加载建议…</Text>
          </If>
          <If when={suggestions.error()}>
            <Text class="px-3 py-2 text-sm text-muted-foreground">建议未能加载</Text>
            <SearchSuggestionRow
              label="重试"
              icon={Search}
              testID="suggestions-retry"
              rowRef={(ref) => rows.set('retry', ref)}
              onFocus={ownFocus}
              onBlur={blur}
              onPress={() => {
                focusInput();
                suggestions.retry();
              }}
            />
          </If>
          <If when={!suggestions.loading() && !suggestions.error() && !suggestions.items().length}>
            <Text class="px-3 py-2 text-sm text-muted-foreground">暂无建议，可直接搜索</Text>
          </If>
          <Each of={suggestions.items()} key={suggestionIdentity}>
            {(item) => {
              const identity = suggestionIdentity(item());
              cleanup(() => rows.delete(identity));
              return (
                <SearchSuggestionRow
                  label={item().name}
                  meta={item().meta}
                  icon={
                    suggestionAction(item()) === 'actor'
                      ? User
                      : suggestionAction(item()) === 'drama'
                        ? Play
                        : Search
                  }
                  testID={`suggestion-${identity}`}
                  rowRef={(ref) => rows.set(identity, ref)}
                  onFocus={ownFocus}
                  onBlur={blur}
                  onPress={() => activate(item())}
                />
              );
            }}
          </Each>
        </SearchPicker>
      </If>
    </View>
  );
}

/** The editor and keyboard share the existing draft; only SearchForm submits it. */
export function SearchKeyboard(props: { store: Store }) {
  return (
    <RemoteKeyboard
      testID="search-keyboard"
      columns={fontScale() >= 1.75 ? 5 : 6}
      value={props.store.draft()}
      onInput={(value) => props.store.setSearchDraft(value)}
      onBackspace={() =>
        props.store.setSearchDraft(Array.from(props.store.draft()).slice(0, -1).join(''))
      }
      onClear={() => props.store.setSearchDraft('')}
    />
  );
}
