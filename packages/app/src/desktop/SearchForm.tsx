import { t } from 'nsh/i18n';
import { cleanup, effect, keymap, signal, Text, View, type ViewRef } from 'nsh';
import { InputGroup, InputGroupAddon, InputGroupButton, type InputRef, Kbd } from 'nsh-ui';
import { SearchInput } from '../../../ui/src/desktop';
import {
  SearchPicker,
  SearchSuggestionRow,
  space,
  textLineHeight,
  textSize,
  useErrorToast,
} from '../../../ui/src/index';
import {
  suggestionAction,
  suggestionIdentity,
  suggestionMeta,
  suggestionTestID,
} from '../search-suggestions';
import { Play, Search, User } from 'nsh-icon-lucide';
import type { SearchSuggestion } from '../../../core-client/src/index';
import type { Store } from '../store';
import { useDesktopPresentation } from './presentation';

export function SearchForm(props: {
  store: Store;
}) {
  const presentation = useDesktopPresentation();
  const suggestions = props.store.suggestions;
  const toastErrors = useErrorToast(() =>
    suggestions.open() && suggestions.error() ? t('search.suggestions.loadError') : undefined
  );
  const focused = signal(false);
  const editing = signal(false);
  let keepDismissed = false;
  const width = signal(520);
  const rows = new Map<string, ViewRef>();
  let input: InputRef | undefined;
  let releaseInput: (() => void) | undefined;
  let releasePrimary: (() => void) | undefined;
  let anchor: ViewRef | undefined;
  let blurFrame = 0;
  let frame = 0;
  let disposed = false;
  // A native Input may report Blur after the next row's Focus; only its owner can dismiss.
  let focusOwner: string | undefined;
  const ownFocus = (id = 'search-input') => {
    focusOwner = id;
    editing.set(id === 'search-input');

    cancelAnimationFrame(blurFrame);
    focused.set(true);
  };
  const blur = (id = 'search-input') => {
    if (focusOwner !== id) return;
    focusOwner = undefined;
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
    releasePrimary?.();
    releaseInput?.();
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
        if (suggestions.open() && first) rows.get(suggestionTestID(first))?.focus();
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
  const activate = (item: SearchSuggestion) => {
    if (!suggestions.owns(item)) return;
    const raw = props.store.draft();
    const restore = () => {
      if (disposed || props.store.draft() !== raw) return;
      const ownsFocus = props.store.focusGuard();
      if (!ownsFocus()) return;
      focusInput();
      frame = requestAnimationFrame(() => {
        if (!disposed && ownsFocus() && props.store.draft() === raw && suggestions.open()) {
          rows.get(suggestionTestID(item))?.focus();
        }
      });
    };
    const action = suggestionAction(item);
    if (action !== 'query') input?.blur();
    if (action === 'actor') {
      props.store.openActor(item.actor_id!, item.name, restore, item.provider_id ?? 'hongguo');
    } else if (action === 'drama') props.store.open(item.drama!, restore);
    else {
      dismiss();
      props.store.setSearchDraft(item.name);
      submit();
    }
  };
  const field = (
    <InputGroup testID='search-field' size='md' class='flex-1 min-w-0'>
      <InputGroupAddon align='inlineStart'>
        <InputGroupButton
          testID='nav-search'
          ref={(ref) => {
            releasePrimary?.();
            releasePrimary = presentation.primaryRef('search', ref);
          }}
          onPress={props.store.openSearch}
          iconOnly
          icon='search'
          accessibilityLabel={t('shell.openSearch')}
        />
      </InputGroupAddon>

      <SearchInput
        inputRef={(ref) => {
          releaseInput?.();
          input = ref;
          releaseInput = presentation.searchInputRef(ref);
        }}
        value={props.store.draft()}
        onChange={(value) => {
          keepDismissed = false;
          props.store.setSearchDraft(value);
          suggestions.focus();
        }}
        onSubmit={submit}
        onFocus={inputFocus}
        onBlur={() => blur()}
        onCompositionChange={({ composing }) => suggestions.composition(composing)}
        expanded={suggestions.open()}
        invalid={!!props.store.searchError()}
        description={props.store.searchError() || undefined}
      />

      <If when={!props.store.draft().trim()}>
        <InputGroupAddon align='inlineEnd' accessibilityElementsHidden>
          <Kbd>{keymap.label('mod+k')}</Kbd>
        </InputGroupAddon>
      </If>
    </InputGroup>
  );
  return (
    <View class='gap-2'>
      <View
        ref={(ref) => {
          anchor = ref;
        }}
        onLayout={({ bounds }) => {
          if (bounds.size.width) width.set(bounds.size.width);
        }}
        class='flex-row items-center min-w-0'
        style={{ gap: space('xs') }}
      >
        {field}
      </View>
      <If when={props.store.searchError()}>
        <Text
          testID='search-validation'
          role='alert'
          class='text-destructive'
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
            <Text class='px-3 py-2 text-sm text-muted-foreground'>
              {t('search.suggestions.loading')}
            </Text>
          </If>
          <If when={suggestions.error()}>
            <If when={!toastErrors}>
              <Text class='px-3 py-2 text-sm text-muted-foreground'>
                {t('search.suggestions.loadError')}
              </Text>
            </If>
            <SearchSuggestionRow
              label={t('search.retry')}
              icon={Search}
              testID='suggestions-retry'
              rowRef={(ref) => rows.set('retry', ref)}
              onFocus={() => ownFocus('suggestions-retry')}
              onBlur={() => blur('suggestions-retry')}
              onPress={() => {
                focusInput();
                suggestions.retry();
              }}
            />
          </If>
          <If when={!suggestions.loading() && !suggestions.error() && !suggestions.items().length}>
            <Text class='px-3 py-2 text-sm text-muted-foreground'>
              {t('search.suggestions.empty')}
            </Text>
          </If>
          <Each of={suggestions.items()} key={suggestionIdentity}>
            {(item) => {
              const row = suggestionTestID(item());
              cleanup(() => rows.delete(row));
              return (
                <SearchSuggestionRow
                  label={item().name}
                  meta={suggestionMeta(item())}
                  icon={suggestionAction(item()) === 'actor'
                    ? User
                    : suggestionAction(item()) === 'drama'
                    ? Play
                    : Search}
                  testID={row}
                  rowRef={(ref) => rows.set(row, ref)}
                  onFocus={() => ownFocus(row)}
                  onBlur={() => blur(row)}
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
