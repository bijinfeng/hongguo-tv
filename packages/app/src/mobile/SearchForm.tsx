import { cleanup, signal, Text, token, View } from 'nsh';
import { t } from 'nsh/i18n';
import { InputGroup, InputGroupAddon, InputGroupButton, type InputRef } from 'nsh-ui';
import { SearchInput, textLineHeight, textSize } from '../../../ui/src/index';
import { MobileButton } from '../../../ui/src/mobile';
import type { Store } from '../store';
import { useMobilePresentation } from './presentation';

/** Touch search owns its field and cancellation; suggestions stay in the page's scroll flow. */
export function SearchForm(props: { store: Store; onCancel?: () => void }) {
  const focused = signal(false);
  let input: InputRef | undefined;
  let releaseInput: (() => void) | undefined;
  let blurFrame = 0;
  const presentation = useMobilePresentation();
  const suggestions = props.store.suggestions;
  const focusInput = () => {
    cancelAnimationFrame(blurFrame);
    focused.set(true);
    if (!props.store.searchError()) suggestions.focus();
  };
  const blur = () => {
    focused.set(false);
    cancelAnimationFrame(blurFrame);
    // The touched suggestion must receive its press before a native field blur dismisses it.
    blurFrame = requestAnimationFrame(() => {
      if (!focused()) suggestions.dismiss();
    });
  };
  const submit = () => {
    if (props.store.submit()) input?.blur();
  };
  cleanup(() => {
    releaseInput?.();
    cancelAnimationFrame(blurFrame);
    suggestions.dismiss();
  });
  return (
    <View class='gap-2'>
      <View class='flex-row items-center min-w-0' style={{ gap: 8 }}>
        <InputGroup
          testID='search-field'
          size='md'
          class='flex-1 min-w-0 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20'
          style={{
            height: 46,
            borderRadius: 9999,
            backgroundColor: token('secondary'),
            borderWidth: 1,
            borderColor: focused() ? token('primary') : token('border'),
            boxShadow: focused()
              ? [{ x: 0, y: 0, blur: 0, spread: 2, color: token('accent') }]
              : undefined,
          }}
        >
          <InputGroupAddon align='inlineStart'>
            <InputGroupButton
              testID='search-submit'
              onPress={submit}
              iconOnly
              icon='search'
              accessibilityLabel={t('search.submit')}
            />
          </InputGroupAddon>
          <SearchInput
            inputRef={(ref) => {
              releaseInput?.();
              input = ref;
              releaseInput = presentation.searchInputRef(ref);
            }}
            value={props.store.draft()}
            placeholder={t('mobile.search.fieldPlaceholder')}
            onChange={(value) => {
              props.store.setSearchDraft(value);
              suggestions.focus();
            }}
            onSubmit={submit}
            onFocus={focusInput}
            onBlur={blur}
            onCompositionChange={({ composing }) => suggestions.composition(composing)}
            expanded={false}
            invalid={!!props.store.searchError()}
            description={props.store.searchError() || undefined}
          />
          <If when={props.store.draft().length > 0}>
            <InputGroupAddon align='inlineEnd'>
              <InputGroupButton
                testID='search-clear'
                iconOnly
                icon='x'
                accessibilityLabel={t('mobile.search.clear')}
                onPress={() => {
                  props.store.setSearchDraft('');
                  suggestions.dismiss();
                  input?.focus();
                }}
              />
            </InputGroupAddon>
          </If>
        </InputGroup>
        <MobileButton
          variant='ghost'
          size='sm'
          class='text-muted-foreground'
          testID='search-cancel'
          label={t('mobile.search.cancel')}
          onPress={props.onCancel ?? (() => {
            if (props.store.draft()) props.store.clearQuery();
            else props.store.back();
          })}
        />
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
    </View>
  );
}
