import { Button } from 'nsh-ui';
import { signal, Text, View, type ViewRef } from 'nsh';
import { CardControls } from '../src/card-controls';

import { type ProductTarget } from '../src';
import * as Desktop from '../src/desktop';
import * as TV from '../src/tv';

export function CalendarChoices(props: { target?: ProductTarget }) {
  return (
    <If when={props.target === 'tv'} else={<DesktopCalendarChoices />}>
      <TvCalendarChoices />
    </If>
  );
}

/** Isolated controlled-date acceptance; no calendar service, inferred dates or business state. */
function DesktopCalendarChoices() {
  const selected = signal('20240228');
  const requested = signal('none');
  const focused = signal('none');
  const accepted = signal(true);
  const presses = signal(0);
  let first: ViewRef | undefined;
  const choose = (value: string) => {
    requested.set(value);
    presses.set(presses() + 1);
    if (accepted()) selected.set(value);
  };
  return (
    <>
      <View class='flex-1 bg-background p-8 gap-6'>
        <Text class='text-xl text-foreground'>日期选择业务组合验收</Text>
        <CardControls label='示例日期' class='items-start'>
          <Each of={['20240228', '20240229', '20240301']}>
            {(value) => (
              <Desktop.DateChoice
                value={value()}
                label={value() === '20240301' ? '周五' : value() === '20240229' ? '周四' : '周三'}
                selected={selected() === value()}
                testID={`date-choice-${value()}`}
                buttonRef={(ref) => {
                  if (value() === '20240228') first = ref;
                }}
                onFocus={() => focused.set(value())}
                onPress={() => choose(value())}
              />
            )}
          </Each>
        </CardControls>
        <Desktop.DateChoice
          value='20240301'
          label='周五'
          selected={selected() === '20240301'}
          testID='date-choice-inline'
          onPress={() => choose('20240301')}
        />
        <View class='flex-row items-start' style={{ height: 108 }}>
          <Desktop.DateChoice
            value='20000229'
            label='周二'
            selected={selected() === '20000229'}
            testID='date-choice-century-leap'
            onPress={() => choose('20000229')}
          />
          <Each
            of={[
              '19000229',
              '20230229',
              '20240431',
              '00000101',
              '20241301',
              '20240001',
              '20240100',
              '2024-02-29',
            ]}
          >
            {(value) => (
              <Desktop.DateChoice
                value={value()}
                label='无效日期'
                selected={false}
                testID={`date-choice-invalid-${value()}`}
                onPress={() => choose(value())}
              />
            )}
          </Each>
        </View>
        <View class='flex-row gap-3'>
          <Button
            variant='outline'
            testID='date-choice-hold'
            onPress={() => accepted.set(false)}
            accessibilityLabel='暂停接受选择'
          >
            {'暂停接受选择'}
          </Button>
          <Button
            variant='outline'
            testID='date-choice-external'
            onPress={() => selected.set('20240229')}
            accessibilityLabel='外部选择闰日'
          >
            {'外部选择闰日'}
          </Button>
          <Button
            variant='outline'
            testID='date-choice-reset'
            onPress={() => {
              selected.set('20240228');
              requested.set('none');
              presses.set(0);
              accepted.set(true);
              first?.focus();
            }}
            accessibilityLabel='重置并聚焦日期'
          >
            {'重置并聚焦日期'}
          </Button>
        </View>
        <Text class='text-base text-foreground'>{`selected:${selected()}`}</Text>
        <Text class='text-base text-foreground'>
          {`requested:${requested()} · presses:${presses()}`}
        </Text>
        <Text class='text-base text-foreground'>{`focused:${focused()}`}</Text>
      </View>
    </>
  );
}

/** Isolated controlled-date acceptance; no calendar service, inferred dates or business state. */
function TvCalendarChoices() {
  const selected = signal('20240228');
  const requested = signal('none');
  const focused = signal('none');
  const accepted = signal(true);
  const presses = signal(0);
  let first: ViewRef | undefined;
  const choose = (value: string) => {
    requested.set(value);
    presses.set(presses() + 1);
    if (accepted()) selected.set(value);
  };
  return (
    <>
      <View class='flex-1 bg-background p-8 gap-6'>
        <Text class='text-xl text-foreground'>日期选择业务组合验收</Text>
        <CardControls label='示例日期' class='items-start'>
          <Each of={['20240228', '20240229', '20240301']}>
            {(value) => (
              <TV.DateChoice
                value={value()}
                label={value() === '20240301' ? '周五' : value() === '20240229' ? '周四' : '周三'}
                selected={selected() === value()}
                testID={`date-choice-${value()}`}
                buttonRef={(ref) => {
                  if (value() === '20240228') first = ref;
                }}
                onFocus={() => focused.set(value())}
                onPress={() => choose(value())}
              />
            )}
          </Each>
        </CardControls>
        <TV.DateChoice
          value='20240301'
          label='周五'
          selected={selected() === '20240301'}
          testID='date-choice-inline'
          onPress={() => choose('20240301')}
        />
        <View class='flex-row items-start' style={{ height: 108 }}>
          <TV.DateChoice
            value='20000229'
            label='周二'
            selected={selected() === '20000229'}
            testID='date-choice-century-leap'
            onPress={() => choose('20000229')}
          />
          <Each
            of={[
              '19000229',
              '20230229',
              '20240431',
              '00000101',
              '20241301',
              '20240001',
              '20240100',
              '2024-02-29',
            ]}
          >
            {(value) => (
              <TV.DateChoice
                value={value()}
                label='无效日期'
                selected={false}
                testID={`date-choice-invalid-${value()}`}
                onPress={() => choose(value())}
              />
            )}
          </Each>
        </View>
        <View class='flex-row gap-3'>
          <Button
            variant='outline'
            testID='date-choice-hold'
            onPress={() => accepted.set(false)}
            accessibilityLabel='暂停接受选择'
          >
            {'暂停接受选择'}
          </Button>
          <Button
            variant='outline'
            testID='date-choice-external'
            onPress={() => selected.set('20240229')}
            accessibilityLabel='外部选择闰日'
          >
            {'外部选择闰日'}
          </Button>
          <Button
            variant='outline'
            testID='date-choice-reset'
            onPress={() => {
              selected.set('20240228');
              requested.set('none');
              presses.set(0);
              accepted.set(true);
              first?.focus();
            }}
            accessibilityLabel='重置并聚焦日期'
          >
            {'重置并聚焦日期'}
          </Button>
        </View>
        <Text class='text-base text-foreground'>{`selected:${selected()}`}</Text>
        <Text class='text-base text-foreground'>
          {`requested:${requested()} · presses:${presses()}`}
        </Text>
        <Text class='text-base text-foreground'>{`focused:${focused()}`}</Text>
      </View>
    </>
  );
}
