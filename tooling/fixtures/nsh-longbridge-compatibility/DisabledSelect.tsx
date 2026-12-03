import { mount, signal, Text, View } from 'nsh';
import { Select } from 'nsh-longbridge';

function App() {
  const disabled = signal(false);
  const value = signal<string | null>('all');
  return (
    <View>
      <Select
        testID="select"
        accessibilityLabel="Genre"
        value={value()}
        disabled={disabled()}
        items={[
          { value: 'all', title: 'All' },
          { value: 'period', title: 'Period' },
        ]}
        onOpen={() => disabled.set(true)}
        onChange={({ value: next }) => value.set(next)}
      />
      <Text>{disabled() ? 'Disabled' : 'Enabled'}</Text>
      <Text>{`Selected: ${value()}`}</Text>
    </View>
  );
}
mount(App);
